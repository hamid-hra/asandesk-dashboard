"""کلاینت سمت سرور برای اتصال به سرویس‌دهنده هوش مصنوعی (Paasta Cloud / OpenAI-Compatible)
با قابلیت:
- تلاش مجدد خودکار هنگام خطاهای موقت CDN / 5xx / پاسخ غیر JSON
- زنجیره جایگزینی خودکار مدل‌ها (Model 1 -> Model 2 -> Model 3 ...)
- تبدیل صوت به متن (/audio/transcriptions) با زنجیره پشتیبان
- تست سریع اتصال سرویس‌دهنده از داخل داشبورد
"""

import json
import logging
import time
import urllib.error
import urllib.request
import uuid

from .defaults import DEFAULT_BASE_URL, calculate_estimated_toman, find_model_meta

log = logging.getLogger(__name__)


class AIProviderError(Exception):
    def __init__(self, message: str, status_code: int = 503, attempts: list[dict] | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.attempts = attempts or []


def _normalize_endpoint(base_url: str, suffix: str) -> str:
    trimmed = (base_url or DEFAULT_BASE_URL).strip().rstrip("/")
    if trimmed.endswith(suffix):
        return trimmed
    return f"{trimmed}{suffix}"


def _is_transient(raw_text: str, status_code: int) -> bool:
    if status_code >= 500 or status_code in (408, 429):
        return True
    low = (raw_text or "").strip().lower()
    if not low:
        return True
    if low.startswith("<!doctype") or low.startswith("<html") or "no available server" in low:
        return True
    return False


def _build_openai_messages(system_prompt: str, history: list[dict]) -> list[dict]:
    out: list[dict] = [{"role": "system", "content": system_prompt}]
    for msg in history:
        if not isinstance(msg, dict):
            continue
        role = msg.get("role")
        if role not in ("user", "assistant"):
            continue
        img = (msg.get("imageDataUrl") or "").strip() if role == "user" else ""
        text = (msg.get("text") or "").strip()
        if role == "user" and img:
            prompt_text = text or "لطفاً این اسکرین‌شات را بررسی کرده و راهنمایی لازم را ارائه دهید."
            out.append({
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt_text},
                    {"type": "image_url", "image_url": {"url": img}},
                ],
            })
        elif text:
            out.append({"role": role, "content": text})
    return out


def _http_post_json(url: str, payload: dict, api_key: str, timeout: int = 45) -> tuple[int, str]:
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Authorization": f"Bearer {api_key}",
            "User-Agent": "AsanDesk-AI-Backend/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace") if exc.fp else ""
        return exc.code, body


def _call_single_model(
    *,
    model: dict,
    messages: list[dict],
    api_key: str,
    base_url: str,
    temperature: float,
    max_tokens: int,
) -> dict:
    endpoint = _normalize_endpoint(base_url, "/chat/completions")
    minimal_reasoning = bool(model.get("minimalReasoning"))

    def make_payload(include_reasoning: bool) -> dict:
        p: dict = {
            "model": model["id"],
            "messages": messages,
            "max_tokens": max(256, min(8192, int(max_tokens or 2048))),
        }
        if minimal_reasoning:
            if include_reasoning:
                p["reasoning"] = {"effort": "low"}
        else:
            p["temperature"] = max(0.0, min(1.5, float(temperature)))
        return p

    started = time.monotonic()
    last_error = "Unknown error"

    for attempt in (1, 2):
        try:
            code, raw = _http_post_json(endpoint, make_payload(minimal_reasoning), api_key, timeout=45)

            if code in (400, 422) and minimal_reasoning and any(
                k in raw.lower() for k in ("reasoning", "unsupported", "unknown")
            ):
                code, raw = _http_post_json(endpoint, make_payload(False), api_key, timeout=45)

            try:
                parsed = json.loads(raw) if raw else None
            except json.JSONDecodeError:
                parsed = None

            if not (200 <= code < 300) or not isinstance(parsed, dict):
                err_msg = (
                    (parsed.get("error") or {}).get("message")
                    if isinstance(parsed, dict) and isinstance(parsed.get("error"), dict)
                    else ""
                ) or raw[:160] or f"HTTP {code}"
                last_error = f"HTTP {code}: {err_msg}"
                if attempt == 1 and _is_transient(raw, code):
                    time.sleep(0.65)
                    continue
                raise AIProviderError(last_error, status_code=code)

            choices = parsed.get("choices") or []
            choice = choices[0] if choices else {}
            content = (choice.get("message") or {}).get("content", "")
            if isinstance(content, list):
                content = "".join(
                    p if isinstance(p, str) else str(p.get("text", ""))
                    for p in content
                    if isinstance(p, (str, dict))
                )
            content = str(content or "").strip()

            if not content:
                last_error = "Empty completion content"
                if attempt == 1:
                    time.sleep(0.5)
                    continue
                raise AIProviderError(last_error, status_code=502)

            latency_ms = max(1, int((time.monotonic() - started) * 1000))
            usage = parsed.get("usage") or {}
            prompt_tokens = int(usage.get("prompt_tokens") or 0)
            completion_tokens = int(usage.get("completion_tokens") or 0)
            total_tokens = int(usage.get("total_tokens") or (prompt_tokens + completion_tokens))
            paasta = parsed.get("paasta") or {}
            from_billing = isinstance(paasta.get("charged_toman"), (int, float))
            cost_toman = (
                int(round(paasta["charged_toman"]))
                if from_billing
                else calculate_estimated_toman(model, prompt_tokens, completion_tokens)
            )

            return {
                "text": content,
                "modelId": model["id"],
                "modelName": model.get("shortName") or model.get("name") or model["id"],
                "metrics": {
                    "latencyMs": latency_ms,
                    "promptTokens": prompt_tokens,
                    "completionTokens": completion_tokens,
                    "totalTokens": total_tokens,
                    "costToman": cost_toman,
                    "fromPaastaBilling": from_billing,
                },
            }
        except AIProviderError:
            raise
        except Exception as exc:
            last_error = str(exc)
            if attempt == 1:
                time.sleep(0.65)
                continue
            break

    raise AIProviderError(last_error, status_code=503)


def call_chat_with_failover(
    *,
    model_chain_ids: list[str],
    catalog: list[dict],
    system_prompt: str,
    history: list[dict],
    api_key: str,
    base_url: str = DEFAULT_BASE_URL,
    temperature: float = 0.25,
    max_tokens: int = 2048,
) -> dict:
    key = (api_key or "").strip()
    if not key:
        raise AIProviderError("Provider API key is not configured", status_code=500)

    seen: set[str] = set()
    unique_ids: list[str] = []
    for mid in model_chain_ids or []:
        clean = str(mid or "").strip()
        if clean and clean not in seen:
            seen.add(clean)
            unique_ids.append(clean)

    if not unique_ids:
        raise AIProviderError("No active models configured in failover chain", status_code=400)

    messages = _build_openai_messages(system_prompt, history)
    attempts: list[dict] = []

    for idx, candidate_id in enumerate(unique_ids):
        model = find_model_meta(catalog, candidate_id)
        try:
            result = _call_single_model(
                model=model,
                messages=messages,
                api_key=key,
                base_url=base_url,
                temperature=temperature,
                max_tokens=max_tokens,
            )
            result["failover"] = {
                "usedFallback": idx > 0,
                "attemptIndex": idx + 1,
                "triedModels": [a["modelId"] for a in attempts] + [candidate_id],
                "skippedCount": idx,
            }
            return result
        except Exception as exc:
            reason = str(exc)
            log.warning("[AI Failover] Model #%d (%s) failed: %s", idx + 1, candidate_id, reason)
            attempts.append({"modelId": candidate_id, "reason": reason})

    log.error("[AI Failover] All models failed: %s", attempts)
    raise AIProviderError("All configured AI models failed to respond", status_code=503, attempts=attempts)


def _encode_multipart(fields: dict[str, str], file_field: str, filename: str, content_type: str, data: bytes) -> tuple[bytes, str]:
    boundary = f"----AsanDeskBoundary{uuid.uuid4().hex}"
    chunks: list[bytes] = []
    for k, v in fields.items():
        chunks.append(f"--{boundary}\r\n".encode("ascii"))
        chunks.append(f'Content-Disposition: form-data; name="{k}"\r\n\r\n'.encode("utf-8"))
        chunks.append(f"{v}\r\n".encode("utf-8"))
    chunks.append(f"--{boundary}\r\n".encode("ascii"))
    chunks.append(
        f'Content-Disposition: form-data; name="{file_field}"; filename="{filename}"\r\n'
        f"Content-Type: {content_type}\r\n\r\n".encode("utf-8")
    )
    chunks.append(data)
    chunks.append(f"\r\n--{boundary}--\r\n".encode("ascii"))
    return b"".join(chunks), f"multipart/form-data; boundary={boundary}"


def transcribe_audio_with_failover(
    *,
    wav_bytes: bytes,
    audio_model_chain: list[str],
    api_key: str,
    base_url: str = DEFAULT_BASE_URL,
) -> dict:
    key = (api_key or "").strip()
    if not key:
        return {"ok": False, "reason": "missing_key"}

    endpoint = _normalize_endpoint(base_url, "/audio/transcriptions")
    models = [str(m).strip() for m in (audio_model_chain or []) if str(m).strip()]
    if not models:
        models = ["qwen/qwen-audio-3.1-asr-flash", "openai/gpt-4o-mini-transcribe"]

    all_not_allowed = True
    errors: list[dict] = []

    for model_id in models:
        for attempt in (1, 2):
            try:
                body, ctype = _encode_multipart(
                    {"model": model_id, "language": "fa"},
                    "file",
                    "voice.wav",
                    "audio/wav",
                    wav_bytes,
                )
                req = urllib.request.Request(
                    endpoint,
                    data=body,
                    method="POST",
                    headers={
                        "Content-Type": ctype,
                        "Accept": "application/json",
                        "Authorization": f"Bearer {key}",
                        "User-Agent": "AsanDesk-AI-Backend/1.0",
                    },
                )
                try:
                    with urllib.request.urlopen(req, timeout=35) as resp:
                        code = resp.status
                        raw = resp.read().decode("utf-8", errors="replace")
                except urllib.error.HTTPError as exc:
                    code = exc.code
                    raw = exc.read().decode("utf-8", errors="replace") if exc.fp else ""

                try:
                    parsed = json.loads(raw) if raw else None
                except json.JSONDecodeError:
                    parsed = None

                err_code = (parsed.get("error") or {}).get("code") if isinstance(parsed, dict) and isinstance(parsed.get("error"), dict) else ""
                if code != 403 and err_code != "model_not_allowed":
                    all_not_allowed = False

                if not (200 <= code < 300) or not isinstance(parsed, dict):
                    if attempt == 1 and _is_transient(raw, code):
                        time.sleep(0.6)
                        continue
                    errors.append({"modelId": model_id, "status": code})
                    break

                text = (parsed.get("text") or parsed.get("transcript") or "").strip()
                if not text:
                    errors.append({"modelId": model_id, "status": 200, "reason": "empty"})
                    break

                paasta = parsed.get("paasta") or {}
                cost = int(round(paasta["charged_toman"])) if isinstance(paasta.get("charged_toman"), (int, float)) else 0
                return {"ok": True, "text": text, "modelId": model_id, "costToman": cost}
            except Exception as exc:
                all_not_allowed = False
                if attempt == 1:
                    time.sleep(0.6)
                    continue
                errors.append({"modelId": model_id, "reason": str(exc)[:120]})

    return {
        "ok": False,
        "reason": "model_not_allowed" if all_not_allowed else "transcription_failed",
        "errors": errors,
    }


def test_provider_connection(*, api_key: str, base_url: str, model_id: str) -> dict:
    """تست سریع اتصال به سرویس‌دهنده با کمترین مصرف توکن."""
    if not (api_key or "").strip():
        return {"ok": False, "error": "کلید API سرویس‌دهنده وارد نشده است."}
    started = time.monotonic()
    endpoint = _normalize_endpoint(base_url, "/chat/completions")
    payload = {
        "model": model_id,
        "messages": [{"role": "user", "content": "فقط بگو: OK"}],
        "max_tokens": 16,
    }
    try:
        code, raw = _http_post_json(endpoint, payload, api_key.strip(), timeout=20)
        latency_ms = max(1, int((time.monotonic() - started) * 1000))
        if 200 <= code < 300:
            return {"ok": True, "latencyMs": latency_ms, "modelId": model_id}
        try:
            parsed = json.loads(raw)
            msg = (parsed.get("error") or {}).get("message") or f"HTTP {code}"
        except Exception:
            msg = f"HTTP {code}"
        return {"ok": False, "status": code, "latencyMs": latency_ms, "error": str(msg)[:200]}
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:200]}
