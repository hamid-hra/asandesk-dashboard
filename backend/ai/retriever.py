"""بازیاب دانشنامه فارسی (RAG سبک و ۱۰۰٪ آفلاین روی دیتابیس داشبورد — بدون هیچ درخواست خارجی)."""

import re

_CHAR_MAP = str.maketrans({
    "ي": "ی",
    "ى": "ی",
    "ك": "ک",
    "ة": "ه",
    "أ": "ا",
    "إ": "ا",
    "آ": "ا",
    "ؤ": "و",
    "ئ": "ی",
    "\u200c": " ",
    "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
    "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
    "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
    "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
})
_DIACRITICS_RE = re.compile(r"[\u064b-\u065f\u0670]")
_NON_WORD_RE = re.compile(r"[^\u0600-\u06ffa-z0-9._\s]")
_SPACES_RE = re.compile(r"\s+")

STOPWORDS = frozenset({
    "از", "به", "در", "با", "برای", "که", "این", "آن", "را", "رو", "و", "یا", "هم",
    "من", "تو", "ما", "شما", "او", "می", "میشه", "میتونم", "چطور", "چطوری", "چگونه",
    "لطفا", "لطفاً", "سلام", "خوب", "یه", "یک", "هست", "است", "بود", "شد", "کنم",
    "بکنم", "بگیرم", "بده", "بهم", "داره", "نداره", "باید", "چرا", "ایا", "آیا",
    "the", "is", "to", "a", "an", "of", "in", "on", "for", "how", "can", "i", "do",
})

SYNONYM_EXPANSIONS = [
    (["کد", "رمز"], ["کد تایید", "بله", "کد اتصال", "رمز یکبارمصرف", "otp"]),
    (["بله", "پیامرسان"], ["بله", "کد تایید", "verification_code_bot", "احراز هویت", "asandesk_bot"]),
    (["کلید", "سرور", "پورت"], ["کلید اختصاصی", "rd.asandesk.ir", "21115", "21117", "فایروال"]),
    (["افلاین", "قطع", "وصل نمیشه", "کانکت"], ["افلاین", "offline", "فایروال", "vpn", "سرویس غیرفعال"]),
    (["اپدیت", "بروزرسانی", "به روزرسانی", "نسخه جدید"], ["اپدیت", "uac", "pkexec", "ادمین", "درباره"]),
    (["کسی نیست", "پشت سیستم", "خودکار", "دائمی", "ثابت"], ["دسترسی دائمی", "رمز دائمی", "unattended", "تنظیمات امنیت"]),
    (["فایل", "بفرستم", "ارسال"], ["انتقال فایل", "مدیر فایل"]),
    (["وب", "سایت", "مرورگر", "کروم", "گوشی", "موبایل"], ["وب", "web.asandesk.ir", "مرورگر", "اشتراک صفحه"]),
    (["پاک", "حذف", "اکانت", "حساب"], ["حذف حساب", "پاک کردن حساب", "14 روز"]),
    (["مک", "اندروید", "ایفون", "mac", "ios", "android"], ["پلتفرم", "macos", "android", "ios", "وب", "کلید اختصاصی"]),
    (["لینوکس", "اوبونتو", "دبیان", "ubuntu"], ["لینوکس", "deb", "appimage", "wayland", "libfuse2"]),
    (["قیمت", "پول", "رایگان", "خرید", "تبلیغ"], ["پلن", "تعرفه", "رایگان", "تبلیغات", "سازمانی"]),
    (["مسدود", "بلاک", "بن"], ["مسدود", "بارگذاری مجدد", "پشتیبانی"]),
    (["دانلود", "نصب"], ["دانلود", "ویندوز", "لینوکس", "install.exe"]),
]


def normalize_text(text: str = "") -> str:
    s = str(text or "").lower().translate(_CHAR_MAP)
    s = _DIACRITICS_RE.sub("", s)
    s = _NON_WORD_RE.sub(" ", s)
    return _SPACES_RE.sub(" ", s).strip()


def _tokenize(normalized: str) -> list[str]:
    return [t for t in normalized.split(" ") if len(t) >= 2 and t not in STOPWORDS]


def _expand_query(norm_query: str) -> list[str]:
    extras: list[str] = []
    for triggers, additions in SYNONYM_EXPANSIONS:
        if any(normalize_text(kw) in norm_query for kw in triggers):
            extras.extend(normalize_text(a) for a in additions)
    return extras


def retrieve_knowledge(
    articles: list[dict],
    query_text: str,
    *,
    max_docs: int = 4,
    has_image: bool = False,
) -> list[dict]:
    """بازیابی مرتبط‌ترین مقالات دانشنامه (کاملاً آفلاین از لیست مقالات دیتابیس)."""
    norm_query = normalize_text(query_text)
    query_tokens = _tokenize(norm_query)
    expanded_phrases = _expand_query(norm_query)

    always_docs: list[tuple[dict, int]] = []
    scored: list[tuple[dict, int]] = []

    for art in articles:
        if not art.get("enabled", True):
            continue
        if art.get("always_include"):
            always_docs.append((art, 1000))
            continue

        norm_title = normalize_text(art.get("title", ""))
        norm_tags = [normalize_text(t) for t in (art.get("tags") or []) if t]
        norm_content = normalize_text(art.get("content", ""))

        score = 0
        for tag in norm_tags:
            if tag and tag in norm_query:
                score += 14 if " " in tag else 9

        for phrase in expanded_phrases:
            if not phrase:
                continue
            if any(phrase in t or t in phrase for t in norm_tags):
                score += 5
            if phrase in norm_title:
                score += 4

        for token in query_tokens:
            if token in norm_title:
                score += 6
            if any(token in t for t in norm_tags):
                score += 5
            if token in norm_content:
                score += 2

        slug = art.get("slug", "")
        if has_image:
            if slug == "troubleshooting_offline_and_network":
                score += 10
            elif slug == "get_code_and_connect_desktop":
                score += 5
            elif slug == "common_errors_reference":
                score += 4

        scored.append((art, score))

    scored.sort(key=lambda item: item[1], reverse=True)

    selected = list(always_docs)
    for art, score in scored:
        if len(selected) >= max_docs:
            break
        if score > 0:
            selected.append((art, score))

    if len(selected) <= len(always_docs):
        for fallback_slug in ("get_code_and_connect_desktop", "web_bale_otp_and_auth", "website_downloads_and_key_setup"):
            for art, score in scored:
                if art.get("slug") == fallback_slug and len(selected) < max_docs:
                    selected.append((art, score))
                    break

    return [
        {
            "id": art.get("slug") or str(art.get("id", "")),
            "title": art.get("title", ""),
            "content": art.get("content", ""),
            "score": score,
        }
        for art, score in selected
    ]
