"""API مدیریت تبلیغات پنل (/api/ads/...) و تحویل/ثبت رویداد واقعی کلاینت وب (/api/web/ads...)."""

import base64
import binascii
import json
import re
from datetime import date, datetime, time, timedelta
from urllib.parse import urlparse

from django.conf import settings
from django.db.models import Avg, Count, Q
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.throttles import request_ip, within_limit
from webusers.auth import session_from_request

from .antifraud import (
    ANTIFRAUD_STORE,
    MIN_CLICK_VIEW_SECONDS,
    REASON_LABELS,
    compute_hashes,
    dedup_window_for,
    is_bot_ua,
    mint_ad_token,
    origin_host_valid,
    verify_ad_token,
)
from .jalali import (
    FA_DAYS,
    format_jalali_full,
    format_jalali_short,
    format_jalali_ymd,
    parse_jalali_str,
    to_fa_digits,
)
from .models import AdBlockedEvent, AdCampaign, AdEvent, AdSlot, LANGUAGES, PLATFORMS, SLOT_IDS, SLOT_META, TONES

MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB decoded binary (supports animated GIFs)
MAX_IMAGE_DATA_URL_LEN = 7 * 1024 * 1024  # ~5 MB binary in base64
VALID_EVENTS = ("impression", "click", "dismiss")
WEB_CSRF_HEADER = "HTTP_X_ASAN_WEB"
_DATA_URL_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$", re.IGNORECASE)
_BAD_IMG_EXTS = (
    ".bat", ".cmd", ".exe", ".msi", ".ps1", ".sh", ".bash", ".js", ".mjs",
    ".html", ".htm", ".xhtml", ".svg", ".svgz", ".php", ".phtml", ".asp",
    ".aspx", ".jsp", ".vbs", ".vbe", ".scr", ".com", ".dll", ".jar", ".py",
)

HOUR_LABELS = tuple(f"{h:02d}-{h + 2:02d}" for h in range(0, 24, 2))
EN_DAYS = ("Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri")
SLOT_META_EN = {
    "slot-1": {"order": "Slot 1", "name": "Main Banner"},
    "slot-2": {"order": "Slot 2", "name": "Hero Side Card"},
    "slot-3": {"order": "Slot 3", "name": "Side Panel"},
    "slot-4": {"order": "Slot 4", "name": "Bottom Sticky Bar"},
    "slot-5": {"order": "Slot 5", "name": "Popup Modal"},
}
PLATFORM_LABELS = {
    "web": ("نسخه وب", "Web Client", "web.asandesk.ir", "#00C888"),
    "windows": ("ویندوز", "Windows", "Windows Desktop", "#38BDF8"),
    "linux": ("لینوکس", "Linux", "Linux Desktop", "#F59E0B"),
    "macos": ("مک", "macOS", "macOS Desktop", "#A78BFA"),
}
VERSION_COLORS = ("#00C888", "#38BDF8", "#F59E0B", "#A78BFA", "#94A3B8")


def _detect_image_mime(raw: bytes) -> str | None:
    """تشخیص نوع واقعی تصویر صرفاً از روی Magic Bytes (PNG, JPEG, WebP, GIF)."""
    n = len(raw)
    if n < 16:
        return None
    if n >= 24 and raw[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if raw[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp"
    if raw[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    return None


def validate_image_data_url(raw: str) -> tuple[str | None, str | None]:
    """اعتبارسنجی سخت‌گیرانهٔ تصویر آپلودشده (فقط PNG/JPG/WebP/GIF واقعی با Magic Bytes)."""
    val = (raw or "").strip()
    if not val:
        return "", None
    if len(val) > MAX_IMAGE_DATA_URL_LEN:
        return None, "حجم تصویر بیش از حد مجاز است (حداکثر ۵ مگابایت)."
    m = _DATA_URL_RE.match(val)
    if not m:
        return None, "فرمت فایل مجاز نیست. فقط تصاویر PNG، JPG، WebP و GIF قابل آپلود هستند."
    b64_payload = re.sub(r"\s+", "", m.group(2))
    try:
        decoded = base64.b64decode(b64_payload, validate=True)
    except (binascii.Error, ValueError):
        return None, "دادهٔ تصویر خراب یا نامعتبر است."
    if not decoded or len(decoded) > MAX_IMAGE_BYTES:
        return None, "حجم تصویر بیش از حد مجاز است (حداکثر ۵ مگابایت)."
    detected = _detect_image_mime(decoded)
    if not detected:
        return None, "محتوای فایل تصویر معتبر نیست. فقط فایل‌های واقعی PNG، JPG، WebP و GIF پذیرفته می‌شوند."
    canonical_b64 = base64.b64encode(decoded).decode("ascii")
    return f"data:{detected};base64,{canonical_b64}", None


def _safe_web_image(slot: AdSlot) -> str:
    """لایهٔ دفاعی اضافه هنگام تحویل تصویر به کلاینت وب تا دادهٔ غیرمجاز هرگز ارسال نشود."""
    if slot.image_data_url:
        cleaned, err = validate_image_data_url(slot.image_data_url)
        if not err and cleaned:
            return cleaned
    if slot.image_url:
        return _clean_url(slot.image_url, for_image=True)
    return ""


def empty_slot_dict(slot_id: str) -> dict:
    return {
        "slotId": slot_id,
        "enabled": False,
        "hasBanner": False,
        "title": "",
        "subtitle": "",
        "ctaText": "",
        "targetUrl": "",
        "openInNewTab": True,
        "imageDataUrl": "",
        "imageUrl": "",
        "tone": "emerald",
        "dismissible": slot_id in ("slot-1", "slot-4", "slot-5"),
        "startJalali": "",
        "endJalali": "",
        "platforms": ["web"],
        "languages": ["fa", "en"],
        "updatedAt": "",
    }


def serialize_slot(slot: AdSlot) -> dict:
    return {
        "slotId": slot.slot_id,
        "enabled": slot.enabled,
        "hasBanner": slot.has_banner,
        "title": slot.title,
        "subtitle": slot.subtitle,
        "ctaText": slot.cta_text,
        "targetUrl": slot.target_url,
        "openInNewTab": slot.open_in_new_tab,
        "imageDataUrl": slot.image_data_url,
        "imageUrl": slot.image_url,
        "tone": slot.tone if slot.tone in TONES else "emerald",
        "dismissible": slot.dismissible,
        "startJalali": slot.start_jalali,
        "endJalali": slot.end_jalali,
        "platforms": slot.platforms if isinstance(slot.platforms, list) and slot.platforms else ["web"],
        "languages": slot.languages if isinstance(slot.languages, list) and slot.languages else ["fa", "en"],
        "updatedAt": slot.updated_at.isoformat() if slot.updated_at else "",
    }


def serialize_web_ad(slot: AdSlot, *, token: str = "") -> dict:
    """ساختار سبک و عمومی برای رندر تبلیغ در web.asandesk.ir (همراه توکن امضاشده ضدتقلب)."""
    out = {
        "slotId": slot.slot_id,
        "title": slot.title,
        "subtitle": slot.subtitle,
        "ctaText": slot.cta_text,
        "targetUrl": _clean_url(slot.target_url),
        "openInNewTab": slot.open_in_new_tab,
        "image": _safe_web_image(slot),
        "tone": slot.tone if slot.tone in TONES else "emerald",
        "dismissible": slot.dismissible,
        "updatedAt": slot.updated_at.isoformat() if slot.updated_at else "",
    }
    if token:
        out["token"] = token
    return out


def _slot_is_live_today(slot: AdSlot, today: date) -> bool:
    if not (slot.has_banner and slot.enabled):
        return False
    if slot.start_date and today < slot.start_date:
        return False
    if slot.end_date and today > slot.end_date:
        return False
    return True


def _clean_url(raw: str, *, for_image: bool = False) -> str:
    val = (raw or "").strip()[:500]
    if not val:
        return ""
    if any(ch in val for ch in ("\r", "\n", "\x00", " ", "<", ">", '"', "'")):
        return ""
    parsed = urlparse(val)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return ""
    if for_image:
        path_low = (parsed.path or "").lower()
        if any(path_low.endswith(ext) for ext in _BAD_IMG_EXTS):
            return ""
    return val


def _parse_iso_date(raw: str | None) -> date | None:
    if not raw:
        return None
    try:
        return date.fromisoformat(raw.strip()[:10])
    except ValueError:
        return None


def _round1(val: float) -> float:
    return round(float(val), 1)


def _round2(val: float) -> float:
    return round(float(val), 2)


def _pct_delta(cur: float, prev: float) -> float:
    if prev <= 0:
        return 100.0 if cur > 0 else 0.0
    return _round1(((cur - prev) / prev) * 100.0)


# -------------------- API پنل مدیریت (/api/ads/...) --------------------


class AdSlotListView(APIView):
    section = "ads"

    def get(self, request):
        rows = {s.slot_id: serialize_slot(s) for s in AdSlot.objects.all()}
        out = {sid: rows.get(sid, empty_slot_dict(sid)) for sid in SLOT_IDS}
        return Response({"slots": out})


class AdSlotDetailView(APIView):
    section = "ads"

    def get(self, request, slot_id: str):
        if slot_id not in SLOT_IDS:
            return Response({"error": "جایگاه تبلیغاتی نامعتبر است."}, status=status.HTTP_404_NOT_FOUND)
        slot = AdSlot.objects.filter(pk=slot_id).first()
        return Response({"slot": serialize_slot(slot) if slot else empty_slot_dict(slot_id)})

    def put(self, request, slot_id: str):
        if slot_id not in SLOT_IDS:
            return Response({"error": "جایگاه تبلیغاتی نامعتبر است."}, status=status.HTTP_404_NOT_FOUND)
        d = request.data if isinstance(request.data, dict) else {}

        title = str(d.get("title", "")).strip()[:200]
        subtitle = str(d.get("subtitle", "")).strip()[:600]
        cta_text = str(d.get("ctaText", "")).strip()[:80]
        raw_target = str(d.get("targetUrl", "")).strip()
        target_url = _clean_url(raw_target)
        if raw_target and not target_url:
            return Response(
                {"error": "لینک مقصد باید با https:// یا http:// شروع شود."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        raw_image_data_url = str(d.get("imageDataUrl", "")).strip()
        image_data_url = ""
        if raw_image_data_url:
            validated_img, img_err = validate_image_data_url(raw_image_data_url)
            if img_err or not validated_img:
                return Response({"error": img_err or "فرمت تصویر آپلودشده معتبر نیست."}, status=status.HTTP_400_BAD_REQUEST)
            image_data_url = validated_img

        raw_img_url = str(d.get("imageUrl", "")).strip()
        image_url = _clean_url(raw_img_url, for_image=True)
        if raw_img_url and not image_url:
            return Response(
                {"error": "لینک تصویر نامعتبر است؛ باید با https:// یا http:// شروع شود و به فایل غیرتصویری اشاره نکند."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not title and not image_data_url and not image_url:
            return Response(
                {"error": "حداقل عنوان تبلیغ یا یک تصویر بنر باید وارد شود."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        tone = str(d.get("tone", "emerald")).strip()
        if tone not in TONES:
            tone = "emerald"

        enabled = bool(d.get("enabled", True))
        open_in_new_tab = bool(d.get("openInNewTab", True))
        dismissible = bool(d.get("dismissible", True))

        start_jalali = str(d.get("startJalali", "")).strip()[:16]
        end_jalali = str(d.get("endJalali", "")).strip()[:16]
        start_date = parse_jalali_str(start_jalali) if start_jalali else None
        end_date = parse_jalali_str(end_jalali) if end_jalali else None
        if start_jalali and not start_date:
            return Response({"error": "فرمت تاریخ شروع شمسی معتبر نیست (مثال: 1405/09/30)."}, status=status.HTTP_400_BAD_REQUEST)
        if end_jalali and not end_date:
            return Response({"error": "فرمت تاریخ پایان شمسی معتبر نیست (مثال: 1405/10/30)."}, status=status.HTTP_400_BAD_REQUEST)
        if start_date and end_date and end_date < start_date:
            return Response({"error": "تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد."}, status=status.HTTP_400_BAD_REQUEST)

        raw_platforms = d.get("platforms")
        platforms = [p for p in (raw_platforms if isinstance(raw_platforms, list) else ["web"]) if p in PLATFORMS] or ["web"]
        raw_langs = d.get("languages")
        languages = [lg for lg in (raw_langs if isinstance(raw_langs, list) else ["fa", "en"]) if lg in LANGUAGES] or ["fa"]

        slot, _ = AdSlot.objects.update_or_create(
            slot_id=slot_id,
            defaults={
                "enabled": enabled,
                "has_banner": True,
                "title": title,
                "subtitle": subtitle,
                "cta_text": cta_text,
                "target_url": target_url,
                "open_in_new_tab": open_in_new_tab,
                "image_data_url": image_data_url,
                "image_url": image_url,
                "tone": tone,
                "dismissible": dismissible,
                "start_jalali": start_jalali,
                "end_jalali": end_jalali,
                "start_date": start_date,
                "end_date": end_date,
                "platforms": platforms,
                "languages": languages,
            },
        )

        # به‌روزرسانی یا ثبت کمپین واقعی در تاریخچه
        today = timezone.localdate()
        now = timezone.now()
        camp_title = title or f"بنر تصویری {SLOT_META[slot_id]['name']}"
        if enabled:
            camp_status = "scheduled" if (start_date and today < start_date) else "active"
        else:
            camp_status = "ended"

        current_camp = (
            AdCampaign.objects.filter(slot_id=slot_id, status__in=("active", "scheduled"))
            .order_by("-created_at")
            .first()
        )
        if current_camp and current_camp.title == camp_title and camp_status != "ended":
            current_camp.subtitle = subtitle
            current_camp.target_url = target_url
            current_camp.tone = tone
            current_camp.status = camp_status
            current_camp.start_jalali = start_jalali or current_camp.start_jalali or format_jalali_ymd(today)
            current_camp.end_jalali = end_jalali
            current_camp.start_date = start_date
            current_camp.end_date = end_date
            current_camp.save()
        else:
            if current_camp:
                current_camp.status = "ended"
                current_camp.ended_at = now
                current_camp.save(update_fields=["status", "ended_at"])
            AdCampaign.objects.create(
                slot_id=slot_id,
                title=camp_title,
                subtitle=subtitle,
                target_url=target_url,
                tone=tone,
                status=camp_status,
                start_jalali=start_jalali or format_jalali_ymd(today),
                end_jalali=end_jalali,
                start_date=start_date,
                end_date=end_date,
                ended_at=now if camp_status == "ended" else None,
            )

        return Response({"slot": serialize_slot(slot)})

    def delete(self, request, slot_id: str):
        if slot_id not in SLOT_IDS:
            return Response({"error": "جایگاه تبلیغاتی نامعتبر است."}, status=status.HTTP_404_NOT_FOUND)
        now = timezone.now()
        slot, _ = AdSlot.objects.update_or_create(
            slot_id=slot_id,
            defaults={
                "enabled": False,
                "has_banner": False,
                "title": "",
                "subtitle": "",
                "cta_text": "",
                "target_url": "",
                "image_data_url": "",
                "image_url": "",
                "start_jalali": "",
                "end_jalali": "",
                "start_date": None,
                "end_date": None,
            },
        )
        AdCampaign.objects.filter(slot_id=slot_id, status__in=("active", "scheduled")).update(
            status="ended", ended_at=now
        )
        return Response({"slot": serialize_slot(slot)})


class AdAnalyticsView(APIView):
    section = "ads"

    def get(self, request):
        p = request.query_params
        scope = p.get("scope", "all").strip()
        if scope != "all" and scope not in SLOT_IDS:
            scope = "all"

        preset = p.get("preset", "7d").strip()
        if preset not in ("today", "7d", "30d", "custom"):
            preset = "7d"

        ui_lang = (p.get("lang") or "fa").strip().lower()
        is_en = ui_lang == "en"

        tz = timezone.get_current_timezone()
        today = timezone.localdate()

        from_d = _parse_iso_date(p.get("from"))
        to_d = _parse_iso_date(p.get("to"))
        if not from_d or not to_d:
            if preset == "today":
                from_d = to_d = today
            elif preset == "30d":
                from_d = today - timedelta(days=29)
                to_d = today
            else:
                from_d = today - timedelta(days=6)
                to_d = today
        if to_d < from_d:
            from_d, to_d = to_d, from_d
        span_days = min(365, max(1, (to_d - from_d).days + 1))
        from_d = to_d - timedelta(days=span_days - 1)

        start_dt = timezone.make_aware(datetime.combine(from_d, time.min), tz)
        end_dt = timezone.make_aware(datetime.combine(to_d + timedelta(days=1), time.min), tz)
        prev_start_dt = start_dt - timedelta(days=span_days)
        prev_end_dt = start_dt

        base_qs = AdEvent.objects.filter(created_at__gte=start_dt, created_at__lt=end_dt)
        prev_base_qs = AdEvent.objects.filter(created_at__gte=prev_start_dt, created_at__lt=prev_end_dt)

        scoped_qs = base_qs if scope == "all" else base_qs.filter(slot_id=scope)
        prev_scoped_qs = prev_base_qs if scope == "all" else prev_base_qs.filter(slot_id=scope)

        # شمارش کل و یکتا
        agg = scoped_qs.aggregate(
            impressions=Count("id", filter=Q(event_type="impression")),
            unique_impressions=Count("client_hash", distinct=True, filter=Q(event_type="impression")),
            clicks=Count("id", filter=Q(event_type="click")),
            unique_clicks=Count("client_hash", distinct=True, filter=Q(event_type="click")),
            dismisses=Count("id", filter=Q(event_type="dismiss")),
            avg_view=Avg("view_seconds", filter=Q(view_seconds__gt=0)),
        )
        prev_agg = prev_scoped_qs.aggregate(
            impressions=Count("id", filter=Q(event_type="impression")),
            clicks=Count("id", filter=Q(event_type="click")),
            avg_view=Avg("view_seconds", filter=Q(view_seconds__gt=0)),
        )
        all_agg = base_qs.aggregate(
            impressions=Count("id", filter=Q(event_type="impression")),
            clicks=Count("id", filter=Q(event_type="click")),
        )

        impressions = agg["impressions"] or 0
        unique_imp = agg["unique_impressions"] or 0
        clicks = agg["clicks"] or 0
        unique_clk = agg["unique_clicks"] or 0
        dismisses = agg["dismisses"] or 0
        avg_view = _round1(agg["avg_view"] or 0.0)

        prev_imp = prev_agg["impressions"] or 0
        prev_clk = prev_agg["clicks"] or 0
        prev_view = float(prev_agg["avg_view"] or 0.0)

        ctr = _round2((clicks / impressions) * 100.0) if impressions else 0.0
        all_imp = all_agg["impressions"] or 0
        all_clk = all_agg["clicks"] or 0
        overall_avg_ctr = _round2((all_clk / all_imp) * 100.0) if all_imp else 0.0
        ctr_delta_vs_avg = _round2(ctr - overall_avg_ctr)
        dismiss_rate = _round2((dismisses / impressions) * 100.0) if impressions else 0.0
        dismiss_severity = "low" if dismiss_rate < 12 else ("medium" if dismiss_rate < 24 else "high")

        # خواندن رویدادهای بازه برای ساخت روند زمانی، اسپارک‌لاین و نقشه حرارتی
        is_hourly = span_days == 1
        events = list(
            scoped_qs.values("event_type", "view_seconds", "platform", "lang", "theme", "client_version", "created_at")
        )

        # روند زمانی
        trend = []
        if is_hourly:
            buckets = {h: [0, 0, 0, 0.0, 0] for h in range(24)}  # imp, clk, dis, view_sum, view_cnt
            for ev in events:
                local_dt = timezone.localtime(ev["created_at"], tz)
                b = buckets[local_dt.hour]
                if ev["event_type"] == "impression":
                    b[0] += 1
                elif ev["event_type"] == "click":
                    b[1] += 1
                elif ev["event_type"] == "dismiss":
                    b[2] += 1
                if ev["view_seconds"] and ev["view_seconds"] > 0:
                    b[3] += float(ev["view_seconds"])
                    b[4] += 1
            for h in range(24):
                imp_h, clk_h, _, _, _ = buckets[h]
                lbl = f"{h:02d}:00"
                trend.append({
                    "key": f"h-{h}",
                    "label": lbl,
                    "fullLabel": f"{lbl} – {h:02d}:59" if is_en else f"ساعت {lbl} تا {h:02d}:59",
                    "impressions": imp_h,
                    "clicks": clk_h,
                    "ctr": _round2((clk_h / imp_h) * 100.0) if imp_h else 0.0,
                })
        else:
            day_keys = [from_d + timedelta(days=i) for i in range(span_days)]
            buckets = {d: [0, 0, 0, 0.0, 0] for d in day_keys}
            for ev in events:
                local_d = timezone.localtime(ev["created_at"], tz).date()
                b = buckets.get(local_d)
                if b is None:
                    continue
                if ev["event_type"] == "impression":
                    b[0] += 1
                elif ev["event_type"] == "click":
                    b[1] += 1
                elif ev["event_type"] == "dismiss":
                    b[2] += 1
                if ev["view_seconds"] and ev["view_seconds"] > 0:
                    b[3] += float(ev["view_seconds"])
                    b[4] += 1
            for d in day_keys:
                imp_d, clk_d, _, _, _ = buckets[d]
                trend.append({
                    "key": d.isoformat(),
                    "label": d.strftime("%b %d") if is_en else format_jalali_short(d),
                    "fullLabel": d.strftime("%b %d, %Y") if is_en else format_jalali_full(d),
                    "impressions": imp_d,
                    "clicks": clk_d,
                    "ctr": _round2((clk_d / imp_d) * 100.0) if imp_d else 0.0,
                })

        # اسپارک‌لاین ۱۲ نقطه‌ای واقعی از بازهٔ زمانی
        total_secs = max(1.0, (end_dt - start_dt).total_seconds())
        sp_imp = [0] * 12
        sp_clk = [0] * 12
        sp_dis = [0] * 12
        sp_vsum = [0.0] * 12
        sp_vcnt = [0] * 12
        for ev in events:
            frac = (ev["created_at"] - start_dt).total_seconds() / total_secs
            idx = min(11, max(0, int(frac * 12)))
            if ev["event_type"] == "impression":
                sp_imp[idx] += 1
            elif ev["event_type"] == "click":
                sp_clk[idx] += 1
            elif ev["event_type"] == "dismiss":
                sp_dis[idx] += 1
            if ev["view_seconds"] and ev["view_seconds"] > 0:
                sp_vsum[idx] += float(ev["view_seconds"])
                sp_vcnt[idx] += 1

        sp_ctr = [_round2((sp_clk[i] / sp_imp[i]) * 100.0) if sp_imp[i] else 0.0 for i in range(12)]
        sp_dis_rate = [_round2((sp_dis[i] / sp_imp[i]) * 100.0) if sp_imp[i] else 0.0 for i in range(12)]
        sp_view = [_round1(sp_vsum[i] / sp_vcnt[i]) if sp_vcnt[i] else 0.0 for i in range(12)]

        # مقایسهٔ ۵ جایگاه
        slots_map = {s.slot_id: s for s in AdSlot.objects.all()}
        slot_counts = {
            r["slot_id"]: r
            for r in base_qs.values("slot_id").annotate(
                imp=Count("id", filter=Q(event_type="impression")),
                clk=Count("id", filter=Q(event_type="click")),
                dis=Count("id", filter=Q(event_type="dismiss")),
            )
        }
        slot_comparison = []
        for sid in SLOT_IDS:
            meta = SLOT_META[sid]
            meta_en = SLOT_META_EN[sid]
            s_obj = slots_map.get(sid)
            is_active = bool(s_obj and _slot_is_live_today(s_obj, today))
            c = slot_counts.get(sid) or {}
            si = c.get("imp", 0) or 0
            sc = c.get("clk", 0) or 0
            sd = c.get("dis", 0) or 0
            slot_comparison.append({
                "slotId": sid,
                "orderFa": meta_en["order"] if is_en else meta["order_fa"],
                "name": meta_en["name"] if is_en else meta["name"],
                "size": meta["size"],
                "status": "active" if is_active else "inactive",
                "impressions": si,
                "clicks": sc,
                "ctr": _round2((sc / si) * 100.0) if si else 0.0,
                "dismissRate": _round2((sd / si) * 100.0) if si else 0.0,
            })

        # نقشه حرارتی ۷×۱۲ (شنبه = ۰ … جمعه = ۶ در تهران)
        hm_grid = {(d_idx, b_idx): [0, 0] for d_idx in range(7) for b_idx in range(12)}
        for ev in events:
            local_dt = timezone.localtime(ev["created_at"], tz)
            # weekday(): Mon=0..Sun=6 -> Sat=0, Sun=1, Mon=2..Fri=6
            fa_day = (local_dt.weekday() + 2) % 7
            b_idx = local_dt.hour // 2
            cell = hm_grid[(fa_day, b_idx)]
            if ev["event_type"] == "impression":
                cell[0] += 1
            elif ev["event_type"] == "click":
                cell[1] += 1

        max_clicks = max((v[1] for v in hm_grid.values()), default=0)
        heatmap = []
        peak_cell = None
        for d_idx in range(7):
            for b_idx in range(12):
                hi, hc = hm_grid[(d_idx, b_idx)]
                cell_obj = {
                    "dayIndex": d_idx,
                    "dayName": EN_DAYS[d_idx] if is_en else FA_DAYS[d_idx],
                    "bucketIndex": b_idx,
                    "hourLabel": HOUR_LABELS[b_idx],
                    "clicks": hc,
                    "impressions": hi,
                    "ctr": _round2((hc / hi) * 100.0) if hi else 0.0,
                    "intensity": round(hc / max_clicks, 3) if max_clicks > 0 else 0.0,
                }
                heatmap.append(cell_obj)
                if peak_cell is None or cell_obj["clicks"] > peak_cell["clicks"]:
                    peak_cell = cell_obj

        # تفکیک مخاطب از روی رویدادهای impression واقعی
        imp_events = [e for e in events if e["event_type"] == "impression"]
        imp_total_aud = len(imp_events)

        def _count_by(field: str) -> dict[str, int]:
            out: dict[str, int] = {}
            for ev in imp_events:
                k = (ev.get(field) or "").strip() or "unknown"
                out[k] = out.get(k, 0) + 1
            return out

        plat_c = _count_by("platform")
        platforms_slices = []
        for key, (lbl_fa, lbl_en, sub, color) in PLATFORM_LABELS.items():
            val = plat_c.get(key, 0)
            platforms_slices.append({
                "key": key,
                "label": lbl_en if is_en else lbl_fa,
                "sublabel": sub,
                "value": val,
                "pct": _round1((val / imp_total_aud) * 100.0) if imp_total_aud else 0.0,
                "color": color,
            })

        lang_c = _count_by("lang")
        languages_slices = [
            {
                "key": "fa",
                "label": "Persian (FA)" if is_en else "فارسی (FA)",
                "value": lang_c.get("fa", 0),
                "pct": _round1((lang_c.get("fa", 0) / imp_total_aud) * 100.0) if imp_total_aud else 0.0,
                "color": "#00C888",
            },
            {
                "key": "en",
                "label": "English (EN)" if is_en else "انگلیسی (EN)",
                "value": lang_c.get("en", 0),
                "pct": _round1((lang_c.get("en", 0) / imp_total_aud) * 100.0) if imp_total_aud else 0.0,
                "color": "#38BDF8",
            },
        ]

        theme_c = _count_by("theme")
        themes_slices = [
            {
                "key": "dark",
                "label": "Dark Theme" if is_en else "تم تاریک (Dark)",
                "value": theme_c.get("dark", 0),
                "pct": _round1((theme_c.get("dark", 0) / imp_total_aud) * 100.0) if imp_total_aud else 0.0,
                "color": "#00C888",
            },
            {
                "key": "light",
                "label": "Light Theme" if is_en else "تم روشن (Light)",
                "value": theme_c.get("light", 0),
                "pct": _round1((theme_c.get("light", 0) / imp_total_aud) * 100.0) if imp_total_aud else 0.0,
                "color": "#F59E0B",
            },
        ]

        ver_c = _count_by("client_version")
        sorted_vers = sorted(ver_c.items(), key=lambda kv: kv[1], reverse=True)
        versions_slices = []
        for idx, (ver, cnt) in enumerate(sorted_vers[:5]):
            lbl = ("Unknown" if is_en else "نامشخص") if ver == "unknown" else (f"v{ver}" if is_en else f"نسخه {ver}")
            versions_slices.append({
                "key": ver,
                "label": lbl,
                "value": cnt,
                "pct": _round1((cnt / imp_total_aud) * 100.0) if imp_total_aud else 0.0,
                "color": VERSION_COLORS[idx % len(VERSION_COLORS)],
            })

        # تاریخچهٔ کمپین‌های واقعی
        camp_qs = AdCampaign.objects.all() if scope == "all" else AdCampaign.objects.filter(slot_id=scope)
        camp_qs = camp_qs.annotate(
            imp=Count("events", filter=Q(events__event_type="impression")),
            clk=Count("events", filter=Q(events__event_type="click")),
            dis=Count("events", filter=Q(events__event_type="dismiss")),
        )[:40]

        campaigns = []
        for camp in camp_qs:
            meta = SLOT_META.get(camp.slot_id, {"order_fa": camp.slot_id, "name": "", "size": ""})
            meta_en = SLOT_META_EN.get(camp.slot_id, {"order": camp.slot_id, "name": ""})
            ci = camp.imp or 0
            cc = camp.clk or 0
            cd = camp.dis or 0
            start_disp = (
                (camp.start_date or timezone.localtime(camp.created_at, tz).date()).isoformat()
                if is_en
                else (camp.start_jalali or format_jalali_ymd(timezone.localtime(camp.created_at, tz).date()))
            )
            end_disp = (
                (camp.end_date.isoformat() if camp.end_date else ("Running" if camp.status == "active" else "—"))
                if is_en
                else (camp.end_jalali or ("در حال اجرا" if camp.status == "active" else "—"))
            )
            campaigns.append({
                "id": f"cmp-{camp.pk}",
                "slotId": camp.slot_id,
                "slotLabel": f"{meta_en['order']} · {meta_en['name']}" if is_en else f"{meta['order_fa']} · {meta['name']}",
                "title": camp.title or (f"{meta_en['name']} Campaign" if is_en else f"کمپین {meta['name']}"),
                "subtitle": camp.subtitle,
                "thumbTone": camp.tone if camp.tone in TONES else "emerald",
                "thumbTag": meta_en["order"] if is_en else meta["order_fa"],
                "status": camp.status if camp.status in ("active", "scheduled", "ended") else "ended",
                "startJalali": start_disp,
                "endJalali": end_disp,
                "impressions": ci,
                "clicks": cc,
                "ctr": _round2((cc / ci) * 100.0) if ci else 0.0,
                "dismissRate": _round2((cd / ci) * 100.0) if ci else 0.0,
                "targetUrl": _clean_url(camp.target_url),
            })

        # برچسب بازه و وضعیت جایگاه
        if preset == "today":
            range_label = f"Today ({today.strftime('%b %d, %Y')})" if is_en else f"امروز ({format_jalali_full(today)})"
        elif preset == "7d":
            range_label = "Last 7 days" if is_en else "۷ روز اخیر"
        elif preset == "30d":
            range_label = "Last 30 days" if is_en else "۳۰ روز اخیر"
        else:
            range_label = (
                f"{from_d.strftime('%b %d, %Y')} – {to_d.strftime('%b %d, %Y')} ({span_days}d)"
                if is_en
                else f"{format_jalali_short(from_d)} تا {format_jalali_short(to_d)} ({to_fa_digits(span_days)} روز)"
            )

        if scope == "all":
            scope_title = "All Ad Slots (1 to 5)" if is_en else "همهٔ جایگاه‌های تبلیغاتی (۱ تا ۵)"
            scope_status = "active" if any(_slot_is_live_today(s, today) for s in slots_map.values()) else "inactive"
            slot_meta_out = None
        else:
            m = SLOT_META[scope]
            m_en = SLOT_META_EN[scope]
            scope_title = f"{m_en['order']}: {m_en['name']} ({m['size']})" if is_en else f"{m['order_fa']}: {m['name']} ({m['size']})"
            s_obj = slots_map.get(scope)
            scope_status = "active" if (s_obj and _slot_is_live_today(s_obj, today)) else "inactive"
            slot_meta_out = {
                "id": scope,
                "orderFa": m_en["order"] if is_en else m["order_fa"],
                "name": m_en["name"] if is_en else m["name"],
                "size": m["size"],
                "badgeText": f"{m_en['order']} · {m_en['name']} · {m['size']}" if is_en else f"{m['order_fa']} · {m['name']} · {m['size']}",
                "editHref": f"/ads/{scope}/edit",
                "analyticsHref": f"/ads/{scope}/analytics",
            }

        # آمار سیستم ضدتقلب در همین بازه و جایگاه
        blocked_qs = AdBlockedEvent.objects.filter(created_at__gte=start_dt, created_at__lt=end_dt)
        if scope != "all":
            blocked_qs = blocked_qs.filter(slot_id=scope)
        blocked_agg = blocked_qs.aggregate(
            total=Count("id"),
            clicks=Count("id", filter=Q(event_type="click")),
            impressions=Count("id", filter=Q(event_type="impression")),
        )
        blocked_reasons_raw = list(
            blocked_qs.values("reason").annotate(cnt=Count("id")).order_by("-cnt")[:5]
        )
        blocked_reasons = [
            {
                "key": r["reason"],
                "label": (REASON_LABELS.get(r["reason"], (r["reason"], r["reason"]))[1 if is_en else 0]),
                "count": int(r["cnt"] or 0),
            }
            for r in blocked_reasons_raw
        ]

        return Response({
            "scope": scope,
            "scopeTitle": scope_title,
            "slotMeta": slot_meta_out,
            "status": scope_status,
            "preset": preset,
            "dateRange": {"from": from_d.isoformat(), "to": to_d.isoformat()},
            "rangeLabel": range_label,
            "isHourly": is_hourly,
            "kpi": {
                "impressions": impressions,
                "uniqueImpressions": unique_imp,
                "impressionsDelta": _pct_delta(impressions, prev_imp),
                "impressionsSpark": sp_imp,
                "clicks": clicks,
                "uniqueClicks": unique_clk,
                "clicksDelta": _pct_delta(clicks, prev_clk),
                "clicksSpark": sp_clk,
                "ctr": ctr,
                "overallAvgCtr": overall_avg_ctr,
                "ctrDeltaVsAvg": ctr_delta_vs_avg,
                "ctrSpark": sp_ctr,
                "dismissRate": dismiss_rate,
                "dismissSeverity": dismiss_severity,
                "dismissSpark": sp_dis_rate,
                "avgViewSeconds": avg_view,
                "avgViewDelta": _pct_delta(avg_view, prev_view),
                "avgViewSpark": sp_view,
                "popupFocusNote": (
                    ("Actual popup view duration until click or close" if is_en else "زمان واقعی ماندگاری پاپ‌آپ تا کلیک یا بستن")
                    if scope == "slot-5"
                    else None
                ),
                "antiFraud": {
                    "blockedTotal": int(blocked_agg["total"] or 0),
                    "blockedClicks": int(blocked_agg["clicks"] or 0),
                    "blockedImpressions": int(blocked_agg["impressions"] or 0),
                    "reasons": blocked_reasons,
                },
            },
            "trend": trend,
            "slotComparison": slot_comparison,
            "heatmap": heatmap,
            "peakCell": peak_cell,
            "audience": {
                "platforms": platforms_slices,
                "languages": languages_slices,
                "themes": themes_slices,
                "versions": versions_slices,
            },
            "campaigns": campaigns,
        })


# -------------------- API عمومی کلاینت وب (/api/web/ads...) --------------------


def _log_blocked(slot_id: str, event_type: str, reason: str, client_hash: str, ip_hash: str) -> None:
    """ثبت امن رویداد مسدودشده برای نمایش در گزارش ضدتقلب (با سقف ساعتی برای جلوگیری از پر شدن DB)."""
    if not ANTIFRAUD_STORE.allow_audit_log(ip_hash):
        return
    try:
        AdBlockedEvent.objects.create(
            slot_id=slot_id,
            event_type=event_type,
            reason=reason[:32],
            client_hash=client_hash[:64],
            ip_hash=ip_hash[:64],
        )
    except Exception:  # noqa: BLE001
        pass


@csrf_exempt
def web_active_ads(request):
    """برگرداندن فقط تبلیغ‌های فعال و معتبر برای نمایش روی web.asandesk.ir همراه توکن ضدتقلب."""
    if request.method != "GET":
        return JsonResponse({"error": "روش درخواست مجاز نیست."}, status=405)
    lang = (request.GET.get("lang") or "fa").strip().lower()
    if lang not in LANGUAGES:
        lang = "fa"
    today = timezone.localdate()
    ip = request_ip(request)
    ua = request.META.get("HTTP_USER_AGENT") or ""

    ads: dict[str, dict] = {}
    for slot in AdSlot.objects.filter(has_banner=True, enabled=True):
        if slot.slot_id not in SLOT_IDS:
            continue
        if not _slot_is_live_today(slot, today):
            continue
        plats = slot.platforms if isinstance(slot.platforms, list) else []
        if plats and "web" not in plats:
            continue
        langs = slot.languages if isinstance(slot.languages, list) else []
        if langs and lang not in langs:
            continue
        tok = mint_ad_token(slot.slot_id, ip, ua, settings.SECRET_KEY)
        ads[slot.slot_id] = serialize_web_ad(slot, token=tok)

    resp = JsonResponse({"ads": ads})
    resp["Cache-Control"] = "no-store"
    return resp


@csrf_exempt
def web_ad_event(request):
    """ثبت رویداد واقعی نمایش/کلیک/بستن از web.asandesk.ir با فیلتر چندلایه ضدتقلب."""
    if request.method != "POST":
        return JsonResponse({"error": "روش درخواست مجاز نیست."}, status=405)
    if request.META.get(WEB_CSRF_HEADER) != "1":
        return JsonResponse({"error": "درخواست نامعتبر است."}, status=403)
    if not within_limit("web_ad_ev", request, 120, 60):
        return JsonResponse({"error": "تعداد درخواست‌ها بیش از حد مجاز است."}, status=429)
    if request.body and len(request.body) > 4096:
        return JsonResponse({"error": "بدنهٔ درخواست بیش از حد بزرگ است."}, status=413)
    ip = request_ip(request)

    try:
        data = json.loads(request.body or b"{}")
    except (ValueError, UnicodeDecodeError):
        return JsonResponse({"error": "JSON نامعتبر است."}, status=400)
    if not isinstance(data, dict):
        return JsonResponse({"error": "JSON نامعتبر است."}, status=400)

    slot_id = str(data.get("slot_id", "")).strip()
    event_type = str(data.get("event_type", "")).strip()
    if slot_id not in SLOT_IDS or event_type not in VALID_EVENTS:
        return JsonResponse({"error": "شناسهٔ جایگاه یا نوع رویداد نامعتبر است."}, status=400)

    slot = AdSlot.objects.filter(pk=slot_id, has_banner=True, enabled=True).first()
    if not slot:
        return JsonResponse({"ok": True, "ignored": True, "counted": False})

    ua = request.META.get("HTTP_USER_AGENT") or ""
    web_session = session_from_request(request)
    user_id = web_session.user_id if web_session is not None else None
    client_hash, ip_hash = compute_hashes(ip, ua, user_id=user_id)

    # ۱) بررسی Origin / Referer برای جلوگیری از ارسال جعلی کراس‌سایت
    origin = request.META.get("HTTP_ORIGIN") or ""
    referer = request.META.get("HTTP_REFERER") or ""
    if not origin_host_valid(origin, referer, request.get_host()):
        _log_blocked(slot_id, event_type, "bad_origin", client_hash, ip_hash)
        return JsonResponse({"ok": True, "counted": False})

    # ۲) مسدودسازی ربات‌ها، اسکریپت‌ها و مرورگرهای Headless
    if is_bot_ua(ua):
        _log_blocked(slot_id, event_type, "bot_ua", client_hash, ip_hash)
        return JsonResponse({"ok": True, "counted": False})

    # ۳) اعتبارسنجی توکن امضاشده که هنگام دریافت تبلیغ صادر شده است
    tok_ok, tok_err = verify_ad_token(
        str(data.get("token") or ""),
        slot_id,
        ip,
        ua,
        settings.SECRET_KEY,
    )
    if not tok_ok:
        _log_blocked(slot_id, event_type, tok_err or "invalid_token", client_hash, ip_hash)
        return JsonResponse({"ok": True, "counted": False})

    try:
        view_seconds = float(data.get("view_seconds") or 0.0)
    except (TypeError, ValueError):
        view_seconds = 0.0
    view_seconds = max(0.0, min(view_seconds, 3600.0))

    # ۴) برای کلیک: تأیید کلیک واقعی انسان (isTrusted) و حداقل زمان دیده‌شدن (۰.۴ ثانیه)
    if event_type == "click":
        if data.get("trusted") is not True:
            _log_blocked(slot_id, event_type, "untrusted_click", client_hash, ip_hash)
            return JsonResponse({"ok": True, "counted": False})
        if view_seconds < MIN_CLICK_VIEW_SECONDS:
            _log_blocked(slot_id, event_type, "too_fast_click", client_hash, ip_hash)
            return JsonResponse({"ok": True, "counted": False})

    # ۵) حذف تکرار به‌ازای هر کاربر (کلیک: ۱ بار در ۲۴ ساعت | نمایش/بستن: ۱ بار در ۳۰ دقیقه)
    dup_reason = f"dup_{event_type}"
    if ANTIFRAUD_STORE.check_client_dup(slot_id, event_type, client_hash):
        _log_blocked(slot_id, event_type, dup_reason, client_hash, ip_hash)
        return JsonResponse({"ok": True, "counted": False})

    # بررسی دقیق دیتابیس برای هماهنگی بین ورکرهای متعدد Gunicorn و پس از ری‌استارت
    cutoff_dt = timezone.now() - timedelta(seconds=dedup_window_for(event_type))
    if AdEvent.objects.filter(
        slot_id=slot_id,
        event_type=event_type,
        client_hash=client_hash,
        created_at__gte=cutoff_dt,
    ).exists():
        ANTIFRAUD_STORE.mark_accepted(slot_id, event_type, client_hash, ip_hash)
        _log_blocked(slot_id, event_type, dup_reason, client_hash, ip_hash)
        return JsonResponse({"ok": True, "counted": False})

    # ۶) سقف ساعتی هر IP برای جلوگیری از تب‌های Incognito یا کلیک‌فارم
    if ANTIFRAUD_STORE.check_ip_burst(slot_id, event_type, ip_hash):
        burst_reason = "ip_click_burst" if event_type == "click" else "ip_imp_burst"
        _log_blocked(slot_id, event_type, burst_reason, client_hash, ip_hash)
        return JsonResponse({"ok": True, "counted": False})

    platform = str(data.get("platform") or "web").strip().lower()[:24]
    if platform not in PLATFORMS:
        platform = "web"
    lang = str(data.get("lang") or "fa").strip().lower()[:8]
    if lang not in LANGUAGES:
        lang = "fa"
    theme = str(data.get("theme") or "light").strip().lower()[:16]
    if theme not in ("light", "dark"):
        theme = "light"
    client_version = str(data.get("version") or "").strip()[:32]

    campaign = (
        AdCampaign.objects.filter(slot_id=slot_id, status="active")
        .order_by("-created_at")
        .first()
    )

    ANTIFRAUD_STORE.mark_accepted(slot_id, event_type, client_hash, ip_hash)
    AdEvent.objects.create(
        slot_id=slot_id,
        campaign=campaign,
        event_type=event_type,
        client_hash=client_hash,
        view_seconds=view_seconds,
        platform=platform,
        lang=lang,
        theme=theme,
        client_version=client_version,
    )
    return JsonResponse({"ok": True, "counted": True})
