"""سرویس مرکزی اجرای چت هوشمند (دانشنامه آفلاین RAG + گارد امنیتی + زنجیره مدل‌ها + ثبت گزارش)."""

import base64
import binascii
import logging
import re
import secrets

from django.db.models import F
from django.utils import timezone

from .client import AIProviderError, call_chat_with_failover, transcribe_audio_with_failover
from .defaults import DEFAULT_KNOWLEDGE_ARTICLES
from .guardrails import analyze_security_intent, build_system_message, sanitize_assistant_reply
from .models import AIApiKey, AIChatLog, AIConversation, AIConversationMessage, AIKnowledgeArticle, AISettings
from .retriever import retrieve_knowledge
from .security import hash_visitor_ip

log = logging.getLogger(__name__)

_IMG_DATA_URL_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$", re.IGNORECASE)
MAX_IMAGE_BYTES = 2 * 1024 * 1024
MAX_WAV_BYTES = 1_450_000

_DIGITS_MAP = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


def normalize_visitor_phone(raw: str) -> tuple[str, str | None]:
    """نرمال‌سازی شماره موبایل بازدیدکننده (اعداد فارسی/عربی -> انگلیسی، +98 -> 09)."""
    s = str(raw or "").translate(_DIGITS_MAP)
    s = re.sub(r"[\s\-().]+", "", s).strip()
    if not s:
        return "", "لطفاً شماره موبایل خود را وارد کنید."
    if s.startswith("0098") and len(s) >= 13:
        s = "0" + s[4:]
    elif s.startswith("+98") and len(s) >= 12:
        s = "0" + s[3:]
    elif s.startswith("98") and len(s) == 12 and s[2] == "9":
        s = "0" + s[2:]
    elif len(s) == 10 and s.startswith("9"):
        s = "0" + s
    if re.match(r"^09\d{9}$", s):
        return s, None
    if re.match(r"^\+\d{8,15}$", s):
        return s, None
    return "", "شماره موبایل معتبر نیست؛ لطفاً مانند 09123456789 وارد کنید."


def serialize_public_message(m: AIConversationMessage) -> dict:
    return {
        "id": m.pk,
        "role": m.role,
        "text": m.text,
        "staffName": m.staff_name or None,
        "createdAt": m.created_at.isoformat(),
    }


def resolve_or_create_conversation(
    *,
    body: dict,
    api_key: AIApiKey | None,
    origin: str = "",
    require_identity: bool = False,
) -> tuple[AIConversation | None, bool, str | None]:
    """پیدا کردن یا ساخت گفت‌وگوی ماندگار بر اساس شماره موبایل یا sessionToken.
    خروجی: (conversation, returning, error_message)
    """
    token = str(body.get("sessionToken") or "").strip()[:64]
    raw_phone = str(body.get("phone") or "").strip()
    raw_name = str(body.get("name") or body.get("visitorName") or "").strip()[:120]
    page = str(body.get("page") or "")[:200]

    conv: AIConversation | None = None
    returning = False

    if raw_phone:
        phone, err = normalize_visitor_phone(raw_phone)
        if err:
            return None, False, err
        conv = AIConversation.objects.filter(phone=phone).first()
        if conv:
            returning = True
            updated_fields: list[str] = []
            if raw_name and len(raw_name) >= 2 and raw_name != conv.visitor_name:
                conv.visitor_name = raw_name
                updated_fields.append("visitor_name")
            if page and page != conv.last_page:
                conv.last_page = page
                updated_fields.append("last_page")
            if origin and origin != conv.last_origin:
                conv.last_origin = origin[:200]
                updated_fields.append("last_origin")
            if updated_fields:
                updated_fields.append("updated_at")
                conv.save(update_fields=updated_fields)
            return conv, returning, None

        if len(raw_name) < 2:
            return None, False, "لطفاً نام خود را (حداقل ۲ کاراکتر) وارد کنید."

        conv = AIConversation.objects.create(
            phone=phone,
            visitor_name=raw_name,
            session_token=secrets.token_urlsafe(32)[:64],
            api_key=api_key,
            last_page=page,
            last_origin=origin[:200],
        )
        return conv, False, None

    if token:
        conv = AIConversation.objects.filter(session_token=token).first()
        if conv:
            return conv, True, None
        if require_identity:
            return None, False, "نشست قبلی پیدا نشد؛ لطفاً نام و شماره موبایل خود را دوباره وارد کنید."

    if require_identity:
        return None, False, "برای شروع گفت‌وگو لطفاً نام و شماره موبایل خود را وارد کنید."
    return None, False, None


def get_conversation_history_payload(conv: AIConversation, limit: int = 50) -> dict:
    msgs = list(conv.messages.order_by("-created_at", "-id")[:limit])
    msgs.reverse()
    return {
        "ok": True,
        "sessionToken": conv.session_token,
        "conversationId": conv.pk,
        "visitor": {"name": conv.visitor_name, "phone": conv.phone},
        "messages": [serialize_public_message(m) for m in msgs],
    }


def ensure_default_knowledge() -> int:
    """در صورت خالی بودن دانشنامه، مقالات کامل پیش‌فرض را می‌سازد (تعداد ساخته‌شده را برمی‌گرداند)."""
    if AIKnowledgeArticle.objects.exists():
        return 0
    return seed_missing_default_knowledge()


def seed_missing_default_knowledge() -> int:
    """مقالات پیش‌فرضِ غایب را بدون دست زدن به مقالات سفارشی یا ویرایش‌شده اضافه می‌کند."""
    existing_slugs = set(AIKnowledgeArticle.objects.values_list("slug", flat=True))
    created = 0
    for art in DEFAULT_KNOWLEDGE_ARTICLES:
        if art["slug"] in existing_slugs:
            continue
        AIKnowledgeArticle.objects.create(
            slug=art["slug"],
            title=art["title"],
            category=art["category"],
            tags=list(art["tags"]),
            content=art["content"],
            always_include=bool(art.get("always_include", False)),
            is_core=bool(art.get("is_core", False)),
            sort_order=int(art.get("sort_order", 100)),
            enabled=True,
        )
        created += 1
    return created


def _validate_chat_image(raw: str) -> str:
    val = (raw or "").strip()
    if not val:
        return ""
    m = _IMG_DATA_URL_RE.match(val)
    if not m:
        return ""
    b64 = re.sub(r"\s+", "", m.group(2))
    try:
        decoded = base64.b64decode(b64, validate=True)
    except (binascii.Error, ValueError):
        return ""
    if not decoded or len(decoded) > MAX_IMAGE_BYTES:
        return ""
    # Check magic bytes
    if decoded[:8] == b"\x89PNG\r\n\x1a\n":
        mime = "image/png"
    elif decoded[:3] == b"\xff\xd8\xff":
        mime = "image/jpeg"
    elif decoded[:4] == b"RIFF" and decoded[8:12] == b"WEBP":
        mime = "image/webp"
    else:
        return ""
    return f"data:{mime};base64,{base64.b64encode(decoded).decode('ascii')}"


def normalize_incoming_messages(body: dict, *, allow_vision: bool = True, max_history: int = 12) -> list[dict]:
    """هر دو فرمت {messages: [...]} و {message: '...', history: [...]} را یکدست می‌کند."""
    raw_list = body.get("messages")
    items: list[dict] = []

    if isinstance(raw_list, list) and raw_list:
        for m in raw_list:
            if not isinstance(m, dict):
                continue
            role = "user" if m.get("role") == "user" else "assistant"
            text = str(m.get("text") or m.get("content") or "").strip()[:3000]
            img = _validate_chat_image(m.get("imageDataUrl") or "") if (allow_vision and role == "user") else ""
            if text or img:
                items.append({"role": role, "text": text, "imageDataUrl": img})
    else:
        hist = body.get("history")
        if isinstance(hist, list):
            for m in hist:
                if not isinstance(m, dict):
                    continue
                role = "user" if m.get("role") == "user" else "assistant"
                text = str(m.get("text") or m.get("content") or "").strip()[:3000]
                if text:
                    items.append({"role": role, "text": text, "imageDataUrl": ""})
        msg = str(body.get("message") or "").strip()[:3000]
        img = _validate_chat_image(body.get("imageDataUrl") or "") if allow_vision else ""
        if msg or img:
            # Avoid duplicating if history already ended with the same user message
            if not (items and items[-1]["role"] == "user" and items[-1]["text"] == msg and not img):
                items.append({"role": "user", "text": msg, "imageDataUrl": img})

    limit = max(2, min(20, int(max_history or 12)))
    return items[-limit:]


def execute_chat(
    *,
    body: dict,
    ai_settings: AISettings,
    source: str = "api",
    api_key: AIApiKey | None = None,
    conversation: AIConversation | None = None,
    visitor_ip: str = "",
    caller_ip: str = "",
    origin: str = "",
    preferred_model_id: str | None = None,
    allow_vision: bool = True,
    allow_audio: bool = False,
) -> tuple[int, dict]:
    """اجرای کامل یک نوبت چت (صوت -> RAG آفلاین -> گارد امنیتی -> Failover -> ذخیره گفت‌وگو -> لاگ)."""
    ensure_default_knowledge()

    session_id = str(body.get("sessionId") or (conversation.session_token if conversation else ""))[:80]
    page = str(body.get("page") or "")[:200]
    incoming = normalize_incoming_messages(
        body,
        allow_vision=allow_vision,
        max_history=ai_settings.max_history_messages,
    )

    # اگر کاربر با شماره موبایل سینک شده باشد، تاریخچه واقعی گفت‌وگوی قبلی از سرور خوانده می‌شود
    if conversation is not None:
        max_hist = max(2, min(20, int(ai_settings.max_history_messages or 12)))
        latest_in = next((m for m in reversed(incoming) if m["role"] == "user"), None)
        db_msgs = list(conversation.messages.order_by("-created_at", "-id")[: max(1, max_hist - 1)])
        db_msgs.reverse()
        history = [
            {
                "role": "user" if m.role == AIConversationMessage.Role.USER else "assistant",
                "text": m.text,
                "imageDataUrl": "",
            }
            for m in db_msgs
        ]
        if latest_in:
            history.append(latest_in)
    else:
        history = incoming

    # Optional voice transcription
    transcript_text = ""
    transcript_source = None
    audio_cost = 0
    has_audio = False
    audio_b64 = body.get("audioBase64")
    audio_fallback = str(body.get("audioFallbackTranscript") or "").strip()

    if allow_audio and isinstance(audio_b64, str) and audio_b64.strip():
        has_audio = True
        clean_b64 = audio_b64.split(",")[-1].strip()
        try:
            wav_bytes = base64.b64decode(clean_b64, validate=True)
        except (binascii.Error, ValueError):
            return 400, {"error": "فایل صوتی ارسال‌شده معتبر نیست."}
        if len(wav_bytes) > MAX_WAV_BYTES:
            return 400, {"error": "مدت پیام صوتی بیش از حد مجاز است (حداکثر حدود ۳۵ ثانیه)."}

        asr = transcribe_audio_with_failover(
            wav_bytes=wav_bytes,
            audio_model_chain=ai_settings.audio_model_chain or [],
            api_key=ai_settings.get_provider_api_key(),
            base_url=ai_settings.effective_base_url(),
        )
        if asr.get("ok"):
            transcript_text = asr["text"]
            transcript_source = asr.get("modelId")
            audio_cost = int(asr.get("costToman") or 0)
        elif audio_fallback:
            transcript_text = audio_fallback
            transcript_source = "browser-speech"
        else:
            return 200, {
                "reply": "متأسفانه صدای ضبط‌شده واضح نبود یا قابل تشخیص نشد. لطفاً دوباره ضبط کنید یا پیام خود را تایپ نمایید.",
                "sessionId": session_id,
                "transcript": "",
                "modelName": "سیستم صوتی",
                "metrics": {"latencyMs": 1, "promptTokens": 0, "completionTokens": 0, "totalTokens": 0, "costToman": 0},
                "retrievedDocs": [],
                "security": {"flags": [], "leakBlocked": False},
                "failover": {"usedFallback": False, "attemptIndex": 1, "triedModels": [], "skippedCount": 0},
            }

        if not history or history[-1]["role"] != "user":
            history.append({"role": "user", "text": transcript_text, "imageDataUrl": ""})
        else:
            existing = history[-1]["text"]
            history[-1]["text"] = (
                f"{existing}\n(متن ویس کاربر): {transcript_text}"
                if existing and existing != "[پیام صوتی]"
                else transcript_text
            )

    if not history or not any(m["role"] == "user" for m in history):
        return 400, {"error": "پیامی برای ارسال وجود ندارد."}

    latest_user = next(m for m in reversed(history) if m["role"] == "user")
    recent_user_text = " ".join(m["text"] for m in [x for x in history if x["role"] == "user"][-2:])
    has_image = bool(latest_user.get("imageDataUrl"))

    # 1. Offline RAG over Dashboard Knowledge Base ONLY (ZERO external HTTP requests)
    kb_rows = list(
        AIKnowledgeArticle.objects.filter(enabled=True).values(
            "id", "slug", "title", "tags", "content", "always_include", "enabled"
        )
    )
    retrieved_docs = retrieve_knowledge(
        kb_rows,
        recent_user_text,
        max_docs=max(1, min(8, int(ai_settings.max_kb_docs or 4))),
        has_image=has_image,
    )

    # 2. Input security analysis + hardened system prompt
    security_flags = analyze_security_intent(
        latest_user.get("text", ""),
        block_external=bool(ai_settings.block_external_access),
    )
    system_prompt = build_system_message(
        retrieved_docs,
        security_flags,
        custom_prompt=ai_settings.custom_system_prompt,
        support_link=ai_settings.support_link,
        strict_guardrails=bool(ai_settings.strict_guardrails),
    )

    # 3. Active model failover chain
    active_models = ai_settings.active_model_chain()
    chain_ids = [m["id"] for m in active_models]
    if preferred_model_id and preferred_model_id != "__auto__":
        pref = preferred_model_id.strip()
        chain_ids = [pref] + [mid for mid in chain_ids if mid != pref]

    ip_hash = hash_visitor_ip(visitor_ip)
    q_preview = (latest_user.get("text") or "")[:1000]

    try:
        result = call_chat_with_failover(
            model_chain_ids=chain_ids,
            catalog=ai_settings.models_catalog or [],
            system_prompt=system_prompt,
            history=history,
            api_key=ai_settings.get_provider_api_key(),
            base_url=ai_settings.effective_base_url(),
            temperature=ai_settings.temperature,
            max_tokens=ai_settings.max_tokens,
        )
    except AIProviderError as exc:
        AIChatLog.objects.create(
            api_key=api_key,
            source=source,
            session_id=session_id,
            client_ip_hash=ip_hash,
            origin=origin[:200],
            user_question=q_preview,
            has_image=has_image,
            has_audio=has_audio,
            retrieved_doc_ids=[d["id"] for d in retrieved_docs],
            security_flags=security_flags,
            status=AIChatLog.Status.ERROR,
            error_code=f"provider_{exc.status_code}",
        )
        return 503, {
            "error": ai_settings.fallback_error_message
            or "پاسخ‌گویی هوشمند در این لحظه موقتاً در دسترس نیست. لطفاً چند ثانیه دیگر دوباره تلاش کنید."
        }

    # 4. Post-response leak guard
    sanitized_text, leak_blocked = sanitize_assistant_reply(
        result["text"],
        security_flags,
        strict_guardrails=bool(ai_settings.strict_guardrails),
        extra_forbidden_terms=ai_settings.extra_forbidden_terms or [],
    )

    metrics = result["metrics"]
    total_cost = int(metrics.get("costToman") or 0) + audio_cost
    metrics["costToman"] = total_cost
    failover = result["failover"]

    # 5. Record usage log & atomic key counters
    AIChatLog.objects.create(
        api_key=api_key,
        source=source,
        session_id=session_id,
        client_ip_hash=ip_hash,
        origin=origin[:200],
        user_question=q_preview,
        reply_preview=sanitized_text[:1000],
        model_id=result["modelId"],
        model_name=result["modelName"],
        used_fallback=bool(failover.get("usedFallback")),
        attempt_index=int(failover.get("attemptIndex") or 1),
        latency_ms=int(metrics.get("latencyMs") or 0),
        prompt_tokens=int(metrics.get("promptTokens") or 0),
        completion_tokens=int(metrics.get("completionTokens") or 0),
        total_tokens=int(metrics.get("totalTokens") or 0),
        cost_toman=total_cost,
        has_image=has_image,
        has_audio=has_audio,
        retrieved_doc_ids=[d["id"] for d in retrieved_docs],
        security_flags=security_flags,
        leak_blocked=leak_blocked,
        status=AIChatLog.Status.BLOCKED if leak_blocked else AIChatLog.Status.OK,
    )

    if api_key is not None:
        AIApiKey.objects.filter(pk=api_key.pk).update(
            total_requests=F("total_requests") + 1,
            total_tokens=F("total_tokens") + int(metrics.get("totalTokens") or 0),
            total_cost_toman=F("total_cost_toman") + total_cost,
            last_used_at=timezone.now(),
            last_used_ip=(caller_ip or visitor_ip)[:64],
        )

    # ذخیره ماندگار پیام کاربر و پاسخ هوش مصنوعی در گفت‌وگوی کاربر (برای همگام‌سازی و نمایش در «ارتباط با کاربران»)
    user_msg_obj = None
    bot_msg_obj = None
    if conversation is not None:
        now_ts = timezone.now()
        user_msg_obj = AIConversationMessage.objects.create(
            conversation=conversation,
            role=AIConversationMessage.Role.USER,
            text=latest_user.get("text") or "",
            page=page,
            security_flags=security_flags,
        )
        bot_msg_obj = AIConversationMessage.objects.create(
            conversation=conversation,
            role=AIConversationMessage.Role.ASSISTANT,
            text=sanitized_text,
            model_name=result["modelName"],
            cost_toman=total_cost,
            latency_ms=int(metrics.get("latencyMs") or 0),
            security_flags=security_flags,
            leak_blocked=leak_blocked,
            page=page,
        )
        AIConversation.objects.filter(pk=conversation.pk).update(
            status=AIConversation.Status.OPEN,
            last_page=page or conversation.last_page,
            last_origin=(origin[:200] if origin else conversation.last_origin),
            last_message_preview=(latest_user.get("text") or sanitized_text)[:240],
            message_count=F("message_count") + 2,
            total_cost_toman=F("total_cost_toman") + total_cost,
            has_security_flag=bool(conversation.has_security_flag or leak_blocked or security_flags),
            last_message_at=now_ts,
            updated_at=now_ts,
        )

    payload: dict = {
        "reply": sanitized_text,
        "sessionId": session_id,
    }
    if conversation is not None:
        payload["sessionToken"] = conversation.session_token
        payload["conversationId"] = conversation.pk
        payload["visitor"] = {"name": conversation.visitor_name, "phone": conversation.phone}
        if user_msg_obj and bot_msg_obj:
            payload["appended"] = [
                serialize_public_message(user_msg_obj),
                serialize_public_message(bot_msg_obj),
            ]
    if source == "playground":
        payload.update({
            "transcript": transcript_text or None,
            "transcriptSource": transcript_source,
            "modelId": result["modelId"],
            "modelName": result["modelName"],
            "metrics": metrics,
            "failover": failover,
            "retrievedDocs": [{"id": d["id"], "title": d["title"], "score": d["score"]} for d in retrieved_docs],
            "security": {"flags": security_flags, "leakBlocked": leak_blocked},
        })
    return 200, payload
