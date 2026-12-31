"""API مدیریت هوش مصنوعی داشبورد (/api/ai/...) و اندپوینت عمومی چت (/api/ai/v1/chat)."""

import ipaddress
import json
import re
from datetime import timedelta
from urllib.parse import urlparse

from django.conf import settings
from django.db.models import Avg, Count, F, Q, Sum
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .client import test_provider_connection
from .crypto import generate_api_key, generate_signing_secret, mask_secret
from .defaults import AVALAI_BASE_URL, DEFAULT_AUDIO_MODEL_CHAIN, DEFAULT_BASE_URL, DEFAULT_MODELS, PROVIDER_IDS
from .models import AIApiKey, AIChatLog, AIConversation, AIConversationMessage, AIKnowledgeArticle, AISettings
from .security import authenticate_public_request, hash_visitor_ip
from .service import (
    ensure_default_knowledge,
    execute_chat,
    get_conversation_history_payload,
    resolve_or_create_conversation,
    seed_missing_default_knowledge,
    serialize_public_message,
)

_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,78}$")
MAX_PUBLIC_BODY = 3 * 1024 * 1024  # 3 MB


def _clean_str_list(raw, *, max_items: int = 50, max_len: int = 160) -> list[str]:
    if isinstance(raw, str):
        items = re.split(r"[,،\n]+", raw)
    elif isinstance(raw, list):
        items = raw
    else:
        return []
    out: list[str] = []
    seen: set[str] = set()
    for x in items:
        s = str(x or "").strip()[:max_len]
        if s and s.lower() not in seen:
            seen.add(s.lower())
            out.append(s)
        if len(out) >= max_items:
            break
    return out


def _validate_ip_list(entries: list[str]) -> tuple[list[str], str | None]:
    cleaned: list[str] = []
    for entry in entries:
        try:
            if "/" in entry:
                net = ipaddress.ip_network(entry, strict=False)
                cleaned.append(str(net))
            else:
                addr = ipaddress.ip_address(entry)
                cleaned.append(str(addr))
        except ValueError:
            return [], f"آدرس IP یا CIDR نامعتبر است: {entry}"
    return cleaned, None


def _validate_origin_list(entries: list[str]) -> tuple[list[str], str | None]:
    cleaned: list[str] = []
    for entry in entries:
        low = entry.strip().lower().rstrip("/")
        if not low:
            continue
        if low == "*":
            cleaned.append("*")
            continue
        if "://" in low:
            parsed = urlparse(low)
            if parsed.scheme not in ("http", "https") or not parsed.hostname:
                return [], f"دامنه/Origin نامعتبر است: {entry}"
            port = f":{parsed.port}" if parsed.port and parsed.port not in (80, 443) else ""
            cleaned.append(f"{parsed.scheme}://{parsed.hostname}{port}")
        else:
            host = low.lstrip("*.")
            if not host or "/" in low or " " in low or "." not in host:
                return [], f"نام دامنه نامعتبر است: {entry}"
            cleaned.append(low)
    return cleaned, None


def _serialize_provider_profile(cfg: AISettings, pid: str) -> dict:
    prof = cfg.get_profile(pid)
    db_has_key = bool(prof.get("api_key_enc"))
    env_var = "AI_AVALAI_API_KEY" if pid == "avalai" else "AI_PROVIDER_API_KEY"
    env_key = (getattr(settings, env_var, "") or "").strip()
    if db_has_key:
        key_source = "database"
        key_hint = prof.get("api_key_hint") or "••••••"
    elif env_key:
        key_source = "env"
        key_hint = mask_secret(env_key)
    else:
        key_source = "none"
        key_hint = ""
    catalog = prof.get("models_catalog") or []
    active_count = sum(1 for m in catalog if isinstance(m, dict) and m.get("id") and m.get("enabled", True))
    return {
        "id": pid,
        "name": prof.get("name") or ("AvalAI (اول ای‌آی)" if pid == "avalai" else "Paasta Cloud"),
        "base_url": cfg.effective_base_url(pid),
        "has_api_key": bool(db_has_key or env_key),
        "api_key_hint": key_hint,
        "key_source": key_source,
        "models_catalog": catalog,
        "audio_model_chain": prof.get("audio_model_chain") or [],
        "active_models_count": active_count,
        "is_active": cfg.active_provider == pid,
    }


def _serialize_settings(cfg: AISettings) -> dict:
    cfg.ensure_provider_profiles()
    providers = [_serialize_provider_profile(cfg, pid) for pid in PROVIDER_IDS]
    active_prof = next((p for p in providers if p["id"] == cfg.active_provider), providers[0])

    return {
        "enabled": cfg.enabled,
        "active_provider": cfg.active_provider,
        "providers": providers,
        "provider_name": active_prof["name"],
        "provider_base_url": active_prof["base_url"],
        "has_api_key": active_prof["has_api_key"],
        "provider_api_key_hint": active_prof["api_key_hint"],
        "key_source": active_prof["key_source"],
        "models_catalog": active_prof["models_catalog"] or [dict(m) for m in DEFAULT_MODELS],
        "audio_model_chain": active_prof["audio_model_chain"] or list(DEFAULT_AUDIO_MODEL_CHAIN),
        "temperature": cfg.temperature,
        "max_tokens": cfg.max_tokens,
        "max_history_messages": cfg.max_history_messages,
        "max_kb_docs": cfg.max_kb_docs,
        "strict_guardrails": cfg.strict_guardrails,
        "block_external_access": cfg.block_external_access,
        "custom_system_prompt": cfg.custom_system_prompt,
        "extra_forbidden_terms": cfg.extra_forbidden_terms or [],
        "fallback_error_message": cfg.fallback_error_message,
        "support_link": cfg.support_link,
        "global_daily_budget_toman": cfg.global_daily_budget_toman,
        "global_rate_limit_per_ip_min": cfg.global_rate_limit_per_ip_min,
        "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
    }


def _serialize_key(k: AIApiKey) -> dict:
    return {
        "id": k.pk,
        "name": k.name,
        "description": k.description,
        "key_prefix": k.key_prefix,
        "has_signing_secret": bool(k.signing_secret_enc),
        "require_hmac": k.require_hmac,
        "allow_browser_direct": k.allow_browser_direct,
        "allowed_origins": k.allowed_origins or [],
        "allowed_ips": k.allowed_ips or [],
        "allow_vision": k.allow_vision,
        "allow_audio": k.allow_audio,
        "rate_limit_per_ip_min": k.rate_limit_per_ip_min,
        "daily_request_limit": k.daily_request_limit,
        "daily_budget_toman": k.daily_budget_toman,
        "active": k.active,
        "total_requests": k.total_requests,
        "total_tokens": k.total_tokens,
        "total_cost_toman": k.total_cost_toman,
        "last_used_at": k.last_used_at.isoformat() if k.last_used_at else None,
        "last_used_ip": k.last_used_ip,
        "created_by": k.created_by.display_name if k.created_by else "",
        "created_at": k.created_at.isoformat(),
    }


def _serialize_article(a: AIKnowledgeArticle) -> dict:
    return {
        "id": a.pk,
        "slug": a.slug,
        "title": a.title,
        "category": a.category,
        "tags": a.tags or [],
        "content": a.content,
        "always_include": a.always_include,
        "enabled": a.enabled,
        "sort_order": a.sort_order,
        "is_core": a.is_core,
        "updated_at": a.updated_at.isoformat(),
    }


class AIOverviewView(APIView):
    section = "ai"

    def get(self, request):
        ensure_default_knowledge()
        cfg = AISettings.load()
        now = timezone.now()
        day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        d30 = now - timedelta(days=30)

        today_qs = AIChatLog.objects.filter(created_at__gte=day_start)
        m30_qs = AIChatLog.objects.filter(created_at__gte=d30)

        today_agg = today_qs.aggregate(
            total=Count("id"),
            ok=Count("id", filter=Q(status=AIChatLog.Status.OK)),
            errors=Count("id", filter=Q(status=AIChatLog.Status.ERROR)),
            blocked=Count("id", filter=Q(status=AIChatLog.Status.BLOCKED) | Q(leak_blocked=True)),
            cost=Sum("cost_toman"),
            tokens=Sum("total_tokens"),
        )
        m30_agg = m30_qs.aggregate(
            total=Count("id"),
            ok=Count("id", filter=Q(status=AIChatLog.Status.OK)),
            fallbacks=Count("id", filter=Q(used_fallback=True)),
            blocked=Count("id", filter=Q(status=AIChatLog.Status.BLOCKED) | Q(leak_blocked=True)),
            cost=Sum("cost_toman"),
            tokens=Sum("total_tokens"),
            avg_latency=Avg("latency_ms", filter=Q(status=AIChatLog.Status.OK)),
        )

        by_model = list(
            m30_qs.filter(status=AIChatLog.Status.OK)
            .exclude(model_id="")
            .values("model_id", "model_name")
            .annotate(requests=Count("id"), cost=Sum("cost_toman"), avg_ms=Avg("latency_ms"))
            .order_by("-requests")[:10]
        )

        return Response({
            "settings": _serialize_settings(cfg),
            "counts": {
                "knowledge_total": AIKnowledgeArticle.objects.count(),
                "knowledge_enabled": AIKnowledgeArticle.objects.filter(enabled=True).count(),
                "keys_total": AIApiKey.objects.count(),
                "keys_active": AIApiKey.objects.filter(active=True).count(),
                "models_active": len(cfg.active_model_chain()),
            },
            "stats": {
                "today": {
                    "requests": int(today_agg["total"] or 0),
                    "ok": int(today_agg["ok"] or 0),
                    "errors": int(today_agg["errors"] or 0),
                    "blocked": int(today_agg["blocked"] or 0),
                    "cost_toman": int(today_agg["cost"] or 0),
                    "tokens": int(today_agg["tokens"] or 0),
                },
                "days_30": {
                    "requests": int(m30_agg["total"] or 0),
                    "ok": int(m30_agg["ok"] or 0),
                    "fallbacks": int(m30_agg["fallbacks"] or 0),
                    "blocked": int(m30_agg["blocked"] or 0),
                    "cost_toman": int(m30_agg["cost"] or 0),
                    "tokens": int(m30_agg["tokens"] or 0),
                    "avg_latency_ms": int(round(m30_agg["avg_latency"] or 0)),
                },
                "by_model": [
                    {
                        "model_id": r["model_id"],
                        "model_name": r["model_name"] or r["model_id"],
                        "requests": int(r["requests"] or 0),
                        "cost_toman": int(r["cost"] or 0),
                        "avg_latency_ms": int(round(r["avg_ms"] or 0)),
                    }
                    for r in by_model
                ],
            },
            "public_endpoint": "https://api.asandesk.ir/api/ai/v1/chat",
        })


class AISettingsView(APIView):
    section = "ai"

    def get(self, request):
        return Response(_serialize_settings(AISettings.load()))

    def patch(self, request):
        cfg = AISettings.load()
        data = request.data if isinstance(request.data, dict) else {}

        if "enabled" in data:
            cfg.enabled = bool(data["enabled"])

        # تغییر سرویس‌دهنده فعال (Paasta Cloud یا AvalAI)
        if "active_provider" in data:
            req_active = str(data["active_provider"] or "").strip().lower()
            if req_active not in PROVIDER_IDS:
                return Response({"active_provider": "سرویس‌دهنده انتخاب‌شده معتبر نیست."}, status=400)
            cfg.switch_active_provider(req_active)

        target_pid = str(data.get("provider_id") or cfg.active_provider).strip().lower()
        if target_pid not in PROVIDER_IDS:
            return Response({"provider_id": "شناسه سرویس‌دهنده معتبر نیست."}, status=400)

        prof_updates: dict = {}
        if "provider_name" in data:
            default_name = "AvalAI (اول ای‌آی)" if target_pid == "avalai" else "Paasta Cloud"
            prof_updates["name"] = str(data["provider_name"] or default_name).strip()[:80]
        if "provider_base_url" in data:
            url = str(data["provider_base_url"] or "").strip()
            if url:
                parsed = urlparse(url)
                if parsed.scheme not in ("https", "http") or not parsed.hostname:
                    return Response({"provider_base_url": "آدرس پایه سرویس‌دهنده معتبر نیست."}, status=400)
                prof_updates["base_url"] = url[:300]
            else:
                prof_updates["base_url"] = AVALAI_BASE_URL if target_pid == "avalai" else DEFAULT_BASE_URL

        if prof_updates:
            cfg.update_profile(target_pid, **prof_updates)

        if data.get("clear_provider_api_key"):
            cfg.set_provider_api_key("", provider_id=target_pid)
        elif isinstance(data.get("provider_api_key"), str) and data["provider_api_key"].strip():
            cfg.set_provider_api_key(data["provider_api_key"], provider_id=target_pid)

        if "temperature" in data:
            try:
                t = float(data["temperature"])
                cfg.temperature = max(0.0, min(1.5, round(t, 2)))
            except (TypeError, ValueError):
                return Response({"temperature": "مقدار دما نامعتبر است."}, status=400)

        if "max_tokens" in data:
            try:
                cfg.max_tokens = max(256, min(8192, int(data["max_tokens"])))
            except (TypeError, ValueError):
                return Response({"max_tokens": "حداکثر توکن نامعتبر است."}, status=400)

        if "max_history_messages" in data:
            try:
                cfg.max_history_messages = max(2, min(20, int(data["max_history_messages"])))
            except (TypeError, ValueError):
                return Response({"max_history_messages": "تعداد تاریخچه نامعتبر است."}, status=400)

        if "max_kb_docs" in data:
            try:
                cfg.max_kb_docs = max(1, min(8, int(data["max_kb_docs"])))
            except (TypeError, ValueError):
                return Response({"max_kb_docs": "تعداد مقالات دانشنامه نامعتبر است."}, status=400)

        if "strict_guardrails" in data:
            cfg.strict_guardrails = bool(data["strict_guardrails"])
        if "block_external_access" in data:
            cfg.block_external_access = bool(data["block_external_access"])
        if "custom_system_prompt" in data:
            cfg.custom_system_prompt = str(data["custom_system_prompt"] or "")[:4000]
        if "extra_forbidden_terms" in data:
            cfg.extra_forbidden_terms = _clean_str_list(data["extra_forbidden_terms"], max_items=100, max_len=80)
        if "fallback_error_message" in data:
            msg = str(data["fallback_error_message"] or "").strip()
            if msg:
                cfg.fallback_error_message = msg[:600]
        if "support_link" in data:
            cfg.support_link = str(data["support_link"] or "").strip()[:300]
        if "global_daily_budget_toman" in data:
            try:
                cfg.global_daily_budget_toman = max(0, min(500_000_000, int(data["global_daily_budget_toman"])))
            except (TypeError, ValueError):
                return Response({"global_daily_budget_toman": "بودجه روزانه نامعتبر است."}, status=400)
        if "global_rate_limit_per_ip_min" in data:
            try:
                cfg.global_rate_limit_per_ip_min = max(1, min(300, int(data["global_rate_limit_per_ip_min"])))
            except (TypeError, ValueError):
                return Response({"global_rate_limit_per_ip_min": "سقف درخواست نامعتبر است."}, status=400)

        cfg.save()
        return Response(_serialize_settings(cfg))


class AIProviderTestView(APIView):
    section = "ai"

    def post(self, request):
        cfg = AISettings.load()
        data = request.data if isinstance(request.data, dict) else {}
        pid = str(data.get("provider_id") or cfg.active_provider).strip().lower()
        if pid not in PROVIDER_IDS:
            pid = cfg.active_provider
        api_key = str(data.get("provider_api_key") or "").strip() or cfg.get_provider_api_key(pid)
        base_url = str(data.get("provider_base_url") or "").strip() or cfg.effective_base_url(pid)
        active = cfg.active_model_chain(pid)
        fallback_model = "gpt-6.2-sol" if pid == "avalai" else DEFAULT_MODELS[0]["id"]
        model_id = str(data.get("model_id") or "").strip() or (active[0]["id"] if active else fallback_model)
        result = test_provider_connection(api_key=api_key, base_url=base_url, model_id=model_id)
        return Response(result, status=200 if result.get("ok") else 400)


class AIModelsView(APIView):
    section = "ai"

    def put(self, request):
        cfg = AISettings.load()
        data = request.data if isinstance(request.data, dict) else {}
        pid = str(data.get("provider_id") or cfg.active_provider).strip().lower()
        if pid not in PROVIDER_IDS:
            return Response({"provider_id": "شناسه سرویس‌دهنده معتبر نیست."}, status=400)
        raw_models = data.get("models_catalog")
        if not isinstance(raw_models, list) or not raw_models:
            return Response({"detail": "فهرست مدل‌ها نمی‌تواند خالی باشد."}, status=400)

        cleaned_models: list[dict] = []
        seen: set[str] = set()
        for idx, item in enumerate(raw_models):
            if not isinstance(item, dict):
                continue
            mid = str(item.get("id") or "").strip()[:120]
            if not mid or mid in seen:
                continue
            seen.add(mid)
            cleaned_models.append({
                "id": mid,
                "name": str(item.get("name") or mid).strip()[:120],
                "shortName": str(item.get("shortName") or item.get("name") or mid).strip()[:60],
                "badge": str(item.get("badge") or "سفارشی").strip()[:60],
                "provider": str(item.get("provider") or "Custom").strip()[:60],
                "inputCostPer1M": max(0, int(item.get("inputCostPer1M") or 0)),
                "outputCostPer1M": max(0, int(item.get("outputCostPer1M") or 0)),
                "minimalReasoning": bool(item.get("minimalReasoning", False)),
                "supportsVision": bool(item.get("supportsVision", True)),
                "recommended": bool(item.get("recommended", False)),
                "enabled": bool(item.get("enabled", True)),
                "priority": idx + 1,
            })

        if not cleaned_models or not any(m["enabled"] for m in cleaned_models):
            return Response({"detail": "حداقل یک مدل باید فعال باشد."}, status=400)

        updates: dict = {"models_catalog": cleaned_models}
        if "audio_model_chain" in data:
            audio = _clean_str_list(data["audio_model_chain"], max_items=12, max_len=120)
            if audio:
                updates["audio_model_chain"] = audio
        cfg.update_profile(pid, **updates)
        cfg.save()
        return Response(_serialize_settings(cfg))


class AIApiKeyListView(APIView):
    section = "ai"

    def get(self, request):
        keys = AIApiKey.objects.select_related("created_by").all()
        return Response({"results": [_serialize_key(k) for k in keys]})

    def post(self, request):
        data = request.data if isinstance(request.data, dict) else {}
        name = str(data.get("name") or "").strip()[:120]
        if not name:
            return Response({"name": "نام کلید الزامی است."}, status=400)

        origins, err = _validate_origin_list(_clean_str_list(data.get("allowed_origins", []), max_items=20))
        if err:
            return Response({"allowed_origins": err}, status=400)

        ips, err = _validate_ip_list(_clean_str_list(data.get("allowed_ips", []), max_items=30))
        if err:
            return Response({"allowed_ips": err}, status=400)

        try:
            rl = max(1, min(300, int(data.get("rate_limit_per_ip_min", 12))))
            daily_req = max(0, min(1_000_000, int(data.get("daily_request_limit", 2000))))
            daily_budget = max(0, min(500_000_000, int(data.get("daily_budget_toman", 200000))))
        except (TypeError, ValueError):
            return Response({"detail": "مقادیر عددی محدودیت‌ها نامعتبر است."}, status=400)

        raw_key, key_prefix, key_hash = generate_api_key()
        signing_secret = generate_signing_secret()

        obj = AIApiKey(
            name=name,
            description=str(data.get("description") or "").strip()[:300],
            key_prefix=key_prefix,
            key_hash=key_hash,
            require_hmac=bool(data.get("require_hmac", True)),
            allow_browser_direct=bool(data.get("allow_browser_direct", False)),
            allowed_origins=origins,
            allowed_ips=ips,
            allow_vision=bool(data.get("allow_vision", True)),
            allow_audio=bool(data.get("allow_audio", False)),
            rate_limit_per_ip_min=rl,
            daily_request_limit=daily_req,
            daily_budget_toman=daily_budget,
            active=True,
            created_by=request.user,
        )
        obj.set_signing_secret(signing_secret)
        obj.save()

        # کلید اصلی و signing_secret فقط همین یک‌بار برگردانده می‌شوند!
        res = _serialize_key(obj)
        res["api_key"] = raw_key
        res["signing_secret"] = signing_secret
        return Response(res, status=status.HTTP_201_CREATED)


class AIApiKeyDetailView(APIView):
    section = "ai"

    def patch(self, request, pk: int):
        obj = AIApiKey.objects.filter(pk=pk).first()
        if not obj:
            return Response({"detail": "کلید یافت نشد."}, status=404)
        data = request.data if isinstance(request.data, dict) else {}

        if "name" in data:
            name = str(data["name"] or "").strip()[:120]
            if not name:
                return Response({"name": "نام کلید نمی‌تواند خالی باشد."}, status=400)
            obj.name = name
        if "description" in data:
            obj.description = str(data["description"] or "").strip()[:300]
        if "active" in data:
            obj.active = bool(data["active"])
        if "require_hmac" in data:
            obj.require_hmac = bool(data["require_hmac"])
        if "allow_browser_direct" in data:
            obj.allow_browser_direct = bool(data["allow_browser_direct"])
        if "allow_vision" in data:
            obj.allow_vision = bool(data["allow_vision"])
        if "allow_audio" in data:
            obj.allow_audio = bool(data["allow_audio"])
        if "allowed_origins" in data:
            origins, err = _validate_origin_list(_clean_str_list(data["allowed_origins"], max_items=20))
            if err:
                return Response({"allowed_origins": err}, status=400)
            obj.allowed_origins = origins
        if "allowed_ips" in data:
            ips, err = _validate_ip_list(_clean_str_list(data["allowed_ips"], max_items=30))
            if err:
                return Response({"allowed_ips": err}, status=400)
            obj.allowed_ips = ips
        try:
            if "rate_limit_per_ip_min" in data:
                obj.rate_limit_per_ip_min = max(1, min(300, int(data["rate_limit_per_ip_min"])))
            if "daily_request_limit" in data:
                obj.daily_request_limit = max(0, min(1_000_000, int(data["daily_request_limit"])))
            if "daily_budget_toman" in data:
                obj.daily_budget_toman = max(0, min(500_000_000, int(data["daily_budget_toman"])))
        except (TypeError, ValueError):
            return Response({"detail": "مقادیر عددی محدودیت‌ها نامعتبر است."}, status=400)

        obj.save()
        return Response(_serialize_key(obj))

    def delete(self, request, pk: int):
        obj = AIApiKey.objects.filter(pk=pk).first()
        if not obj:
            return Response({"detail": "کلید یافت نشد."}, status=404)
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AIApiKeyRotateView(APIView):
    section = "ai"

    def post(self, request, pk: int):
        obj = AIApiKey.objects.filter(pk=pk).first()
        if not obj:
            return Response({"detail": "کلید یافت نشد."}, status=404)
        raw_key, key_prefix, key_hash = generate_api_key()
        signing_secret = generate_signing_secret()
        obj.key_prefix = key_prefix
        obj.key_hash = key_hash
        obj.set_signing_secret(signing_secret)
        obj.save(update_fields=["key_prefix", "key_hash", "signing_secret_enc", "updated_at"])
        res = _serialize_key(obj)
        res["api_key"] = raw_key
        res["signing_secret"] = signing_secret
        return Response(res)


class AIKnowledgeListView(APIView):
    section = "ai"

    def get(self, request):
        ensure_default_knowledge()
        qs = AIKnowledgeArticle.objects.all()
        cat = (request.GET.get("category") or "").strip()
        if cat:
            qs = qs.filter(category=cat)
        q = (request.GET.get("q") or "").strip()
        if q:
            qs = qs.filter(Q(title__icontains=q) | Q(content__icontains=q) | Q(slug__icontains=q))
        return Response({"results": [_serialize_article(a) for a in qs]})

    def post(self, request):
        data = request.data if isinstance(request.data, dict) else {}
        title = str(data.get("title") or "").strip()[:200]
        content = str(data.get("content") or "").strip()
        if not title or not content:
            return Response({"detail": "عنوان و متن مقاله الزامی است."}, status=400)

        slug = str(data.get("slug") or "").strip().lower()
        if not slug:
            slug = f"custom_{int(timezone.now().timestamp() * 1000)}"
        if not _SLUG_RE.match(slug):
            return Response({"slug": "شناسه فقط می‌تواند حروف کوچک انگلیسی، عدد، خط تیره و زیرخط باشد."}, status=400)
        if AIKnowledgeArticle.objects.filter(slug=slug).exists():
            return Response({"slug": "این شناسه قبلاً ثبت شده است."}, status=400)

        cat = str(data.get("category") or AIKnowledgeArticle.Category.GENERAL)
        valid_cats = {c[0] for c in AIKnowledgeArticle.Category.choices}
        if cat not in valid_cats:
            cat = AIKnowledgeArticle.Category.GENERAL

        try:
            sort_order = max(0, min(9999, int(data.get("sort_order", 100))))
        except (TypeError, ValueError):
            sort_order = 100

        art = AIKnowledgeArticle.objects.create(
            slug=slug,
            title=title,
            category=cat,
            tags=_clean_str_list(data.get("tags", []), max_items=40, max_len=60),
            content=content,
            always_include=bool(data.get("always_include", False)),
            enabled=bool(data.get("enabled", True)),
            sort_order=sort_order,
        )
        return Response(_serialize_article(art), status=status.HTTP_201_CREATED)


class AIKnowledgeDetailView(APIView):
    section = "ai"

    def patch(self, request, pk: int):
        art = AIKnowledgeArticle.objects.filter(pk=pk).first()
        if not art:
            return Response({"detail": "مقاله یافت نشد."}, status=404)
        data = request.data if isinstance(request.data, dict) else {}

        if "title" in data:
            title = str(data["title"] or "").strip()[:200]
            if not title:
                return Response({"title": "عنوان نمی‌تواند خالی باشد."}, status=400)
            art.title = title
        if "content" in data:
            content = str(data["content"] or "").strip()
            if not content:
                return Response({"content": "متن مقاله نمی‌تواند خالی باشد."}, status=400)
            art.content = content
        if "category" in data:
            valid_cats = {c[0] for c in AIKnowledgeArticle.Category.choices}
            if data["category"] in valid_cats:
                art.category = data["category"]
        if "tags" in data:
            art.tags = _clean_str_list(data["tags"], max_items=40, max_len=60)
        if "always_include" in data:
            art.always_include = bool(data["always_include"])
        if "enabled" in data:
            art.enabled = bool(data["enabled"])
        if "sort_order" in data:
            try:
                art.sort_order = max(0, min(9999, int(data["sort_order"])))
            except (TypeError, ValueError):
                return Response({"sort_order": "ترتیب نمایش نامعتبر است."}, status=400)

        art.save()
        return Response(_serialize_article(art))

    def delete(self, request, pk: int):
        art = AIKnowledgeArticle.objects.filter(pk=pk).first()
        if not art:
            return Response({"detail": "مقاله یافت نشد."}, status=404)
        if art.is_core:
            return Response({"detail": "مقاله پایه قابل حذف نیست (می‌توانید ویرایشش کنید)."}, status=400)
        art.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AIKnowledgeResetDefaultsView(APIView):
    section = "ai"

    def post(self, request):
        added = seed_missing_default_knowledge()
        return Response({"added": added, "total": AIKnowledgeArticle.objects.count()})


class AITestChatView(APIView):
    section = "ai"

    def post(self, request):
        cfg = AISettings.load()
        data = request.data if isinstance(request.data, dict) else {}
        if not cfg.has_api_key():
            return Response(
                {"error": "ابتدا کلید API سرویس‌دهنده هوش مصنوعی (مثلاً Paasta Cloud) را در بخش «مدل‌ها و سرویس‌دهنده» وارد و ذخیره کنید."},
                status=400,
            )
        preferred = str(data.get("preferredModelId") or "__auto__").strip()
        code, payload = execute_chat(
            body=data,
            ai_settings=cfg,
            source="playground",
            preferred_model_id=preferred,
            allow_vision=True,
            allow_audio=True,
        )
        return Response(payload, status=code)


class AIChatLogListView(APIView):
    section = "ai"

    def get(self, request):
        qs = AIChatLog.objects.select_related("api_key").all()
        st = (request.GET.get("status") or "").strip()
        if st:
            qs = qs.filter(status=st)
        key_id = (request.GET.get("key_id") or "").strip()
        if key_id.isdigit():
            qs = qs.filter(api_key_id=int(key_id))
        if request.GET.get("flagged") == "1":
            qs = qs.filter(Q(leak_blocked=True) | ~Q(security_flags=[]))

        try:
            limit = max(10, min(100, int(request.GET.get("limit") or 50)))
        except (TypeError, ValueError):
            limit = 50
        rows = qs[:limit]
        return Response({
            "results": [
                {
                    "id": r.pk,
                    "source": r.source,
                    "api_key_name": r.api_key.name if r.api_key else ("تست پنل" if r.source == "playground" else "حذف‌شده"),
                    "session_id": r.session_id,
                    "origin": r.origin,
                    "user_question": r.user_question,
                    "reply_preview": r.reply_preview,
                    "model_id": r.model_id,
                    "model_name": r.model_name,
                    "used_fallback": r.used_fallback,
                    "attempt_index": r.attempt_index,
                    "latency_ms": r.latency_ms,
                    "total_tokens": r.total_tokens,
                    "cost_toman": r.cost_toman,
                    "has_image": r.has_image,
                    "has_audio": r.has_audio,
                    "security_flags": r.security_flags or [],
                    "leak_blocked": r.leak_blocked,
                    "status": r.status,
                    "error_code": r.error_code,
                    "created_at": r.created_at.isoformat(),
                }
                for r in rows
            ]
        })


@csrf_exempt
def public_health_view(request):
    if request.method != "GET":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)
    cfg = AISettings.load()
    return JsonResponse({"ok": True, "enabled": bool(cfg.enabled and cfg.has_api_key())})


@csrf_exempt
def public_chat_view(request):
    """اندپوینت عمومی چت (روی api.asandesk.ir/api/ai/v1/chat) با احراز هویت چندلایه کلید API."""
    if request.method != "POST":
        return JsonResponse({"error": "Method Not Allowed"}, status=405)

    raw_body = request.body or b""
    if len(raw_body) > MAX_PUBLIC_BODY:
        return JsonResponse({"error": "حجم درخواست بیش از حد مجاز است."}, status=413)

    cfg = AISettings.load()
    auth = authenticate_public_request(request, raw_body, cfg)
    if not auth.ok:
        if auth.error_code in ("rate_limited", "key_daily_limit", "key_budget_exceeded", "global_budget_exceeded"):
            log_status = (
                AIChatLog.Status.BUDGET_EXCEEDED
                if "budget" in auth.error_code
                else AIChatLog.Status.RATE_LIMITED
            )
            AIChatLog.objects.create(
                api_key=auth.api_key,
                source="api",
                client_ip_hash=hash_visitor_ip(auth.visitor_ip or auth.caller_ip),
                origin=auth.origin[:200],
                status=log_status,
                error_code=auth.error_code,
            )
        return JsonResponse({"error": auth.error}, status=auth.status_code)

    try:
        body = json.loads(raw_body.decode("utf-8")) if raw_body else {}
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JsonResponse({"error": "فرمت JSON درخواست نامعتبر است."}, status=400)
    if not isinstance(body, dict):
        return JsonResponse({"error": "بدنه درخواست باید شیء JSON باشد."}, status=400)

    assert auth.api_key is not None
    action = str(body.get("action") or "chat").strip().lower()

    # ۱. شروع نشست یا همگام‌سازی چت قبلی کاربر با نام + شماره موبایل (یا sessionToken)
    if action in ("session", "init", "history"):
        conv, returning, err = resolve_or_create_conversation(
            body=body,
            api_key=auth.api_key,
            origin=auth.origin,
            require_identity=True,
        )
        if err or conv is None:
            return JsonResponse({"error": err or "اطلاعات کاربر معتبر نیست."}, status=400)
        out = get_conversation_history_payload(conv, limit=60)
        out["returning"] = returning
        resp = JsonResponse(out, status=200)
        resp["Cache-Control"] = "no-store"
        return resp

    # ۲. ارسال پیام چت (در صورت ارسال phone یا sessionToken به گفت‌وگوی کاربر سینک می‌شود)
    conv = None
    if body.get("phone") or body.get("sessionToken"):
        conv, _, err = resolve_or_create_conversation(
            body=body,
            api_key=auth.api_key,
            origin=auth.origin,
            require_identity=False,
        )
        if err:
            return JsonResponse({"error": err}, status=400)

    code, payload = execute_chat(
        body=body,
        ai_settings=cfg,
        source="api",
        api_key=auth.api_key,
        conversation=conv,
        visitor_ip=auth.visitor_ip,
        caller_ip=auth.caller_ip,
        origin=auth.origin,
        preferred_model_id=None,  # کلاینت عمومی نمی‌تواند زنجیره مدل‌های سرور را دور بزند
        allow_vision=bool(auth.api_key.allow_vision),
        allow_audio=bool(auth.api_key.allow_audio),
    )
    resp = JsonResponse(payload, status=code)
    resp["Cache-Control"] = "no-store"
    return resp


# ---------------------------------------------------------------------------
# بخش «ارتباط با کاربران» ← «گفت‌وگوهای چت سایت» (دسترسی بخش tickets)
# ---------------------------------------------------------------------------

def _serialize_conversation_row(c: AIConversation) -> dict:
    return {
        "id": c.pk,
        "visitor_name": c.visitor_name,
        "phone": c.phone,
        "status": c.status,
        "last_page": c.last_page,
        "last_origin": c.last_origin,
        "last_message_preview": c.last_message_preview,
        "message_count": c.message_count,
        "total_cost_toman": c.total_cost_toman,
        "has_security_flag": c.has_security_flag,
        "admin_note": c.admin_note,
        "last_message_at": c.last_message_at.isoformat() if c.last_message_at else c.created_at.isoformat(),
        "created_at": c.created_at.isoformat(),
    }


class AIConversationStatsView(APIView):
    section = "tickets"

    def get(self, request):
        d7 = timezone.now() - timedelta(days=7)
        return Response({
            "open": AIConversation.objects.filter(status=AIConversation.Status.OPEN).count(),
            "closed": AIConversation.objects.filter(status=AIConversation.Status.CLOSED).count(),
            "total": AIConversation.objects.count(),
            "last_7d": AIConversation.objects.filter(last_message_at__gte=d7).count(),
            "flagged": AIConversation.objects.filter(has_security_flag=True).count(),
            "messages_7d": AIConversationMessage.objects.filter(created_at__gte=d7).count(),
        })


class AIConversationListView(APIView):
    section = "tickets"

    def get(self, request):
        qs = AIConversation.objects.all()
        st = (request.GET.get("status") or "all").strip()
        if st in (AIConversation.Status.OPEN, AIConversation.Status.CLOSED):
            qs = qs.filter(status=st)
        elif st == "flagged":
            qs = qs.filter(has_security_flag=True)

        q = (request.GET.get("q") or "").strip()
        if q:
            qs = qs.filter(
                Q(visitor_name__icontains=q)
                | Q(phone__icontains=q)
                | Q(last_message_preview__icontains=q)
                | Q(admin_note__icontains=q)
                | Q(messages__text__icontains=q)
            ).distinct()

        return Response([_serialize_conversation_row(c) for c in qs[:150]])


class AIConversationDetailView(APIView):
    section = "tickets"

    def get(self, request, pk: int):
        conv = AIConversation.objects.filter(pk=pk).first()
        if not conv:
            return Response({"detail": "گفت‌وگو پیدا نشد."}, status=404)
        msgs = list(conv.messages.order_by("created_at", "id")[:200])
        data = _serialize_conversation_row(conv)
        data["messages"] = [
            {
                "id": m.pk,
                "role": m.role,
                "text": m.text,
                "model_name": m.model_name,
                "cost_toman": m.cost_toman,
                "latency_ms": m.latency_ms,
                "security_flags": m.security_flags or [],
                "leak_blocked": m.leak_blocked,
                "staff_name": m.staff_name,
                "page": m.page,
                "created_at": m.created_at.isoformat(),
            }
            for m in msgs
        ]
        return Response(data)

    def patch(self, request, pk: int):
        conv = AIConversation.objects.filter(pk=pk).first()
        if not conv:
            return Response({"detail": "گفت‌وگو پیدا نشد."}, status=404)
        body = request.data if isinstance(request.data, dict) else {}
        if "status" in body:
            st = str(body["status"] or "").strip()
            if st not in (AIConversation.Status.OPEN, AIConversation.Status.CLOSED):
                return Response({"status": "وضعیت نامعتبر است."}, status=400)
            conv.status = st
        if "admin_note" in body:
            conv.admin_note = str(body["admin_note"] or "").strip()[:2000]
        conv.save()
        return self.get(request, pk)


class AIConversationReplyView(APIView):
    section = "tickets"

    def post(self, request, pk: int):
        conv = AIConversation.objects.filter(pk=pk).first()
        if not conv:
            return Response({"detail": "گفت‌وگو پیدا نشد."}, status=404)
        body = request.data if isinstance(request.data, dict) else {}
        text = str(body.get("text") or "").strip()[:3000]
        if not text:
            return Response({"text": "متن پاسخ نمی‌تواند خالی باشد."}, status=400)
        now_ts = timezone.now()
        msg = AIConversationMessage.objects.create(
            conversation=conv,
            role=AIConversationMessage.Role.STAFF,
            text=text,
            staff_name=request.user.display_name,
        )
        AIConversation.objects.filter(pk=conv.pk).update(
            message_count=F("message_count") + 1,
            last_message_preview=f"پشتیبان: {text}"[:240],
            last_message_at=now_ts,
            updated_at=now_ts,
        )
        return Response(
            {
                "id": msg.pk,
                "role": msg.role,
                "text": msg.text,
                "staff_name": msg.staff_name,
                "created_at": msg.created_at.isoformat(),
                "public": serialize_public_message(msg),
            },
            status=status.HTTP_201_CREATED,
        )
