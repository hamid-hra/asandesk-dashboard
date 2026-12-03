"""محاسبه آمار کلاینت‌ها و تیکت‌ها برای پنل."""

from collections import Counter
from datetime import datetime, time, timedelta

from django.conf import settings
from django.db import connection
from django.db.models import Count, Exists, F, OuterRef, Q, Subquery
from django.utils import timezone

from releases.models import Channel
from releases.services import latest_release

from .models import Client, ConnSession, Ticket, TicketStatus, platform_of


def close_stale_sessions():
    """اتصال‌های باز دستگاه‌هایی که دیگر گزارش نمی‌دهند در زمان آخرین تماس بسته می‌شوند."""
    cutoff = timezone.now() - timedelta(seconds=settings.CLIENT_OFFLINE_AFTER_SECONDS)
    last_seen = Client.objects.filter(pk=OuterRef("client_id")).values("last_seen")[:1]
    ConnSession.objects.filter(ended_at__isnull=True, client__last_seen__lt=cutoff).update(
        ended_at=Subquery(last_seen)
    )


def usage_by_client(
    since,
    client_ids: list[int] | None = None,
    rd_ids: list[str] | None = None,
) -> dict[int, tuple[int, float]]:
    """{client_id: (تعداد نشست، ثانیه اتصال)} — هر نشست برای هر دو طرف (کنترل‌شونده و کنترل‌کننده) شمرده می‌شود."""
    sess, cli = ConnSession._meta.db_table, Client._meta.db_table
    if client_ids is not None:
        if not client_ids:
            return {}
        cid_ph = ", ".join(["%s"] * len(client_ids))
        rid_list = [r for r in (rd_ids or []) if r]
        if rid_list:
            rid_ph = ", ".join(["%s"] * len(rid_list))
            peer_branch = f"""
                UNION ALL
                SELECT c.id, x.authorized_at, x.ended_at FROM {sess} x JOIN {cli} c ON c.rd_id = x.peer_id
                WHERE x.authorized_at >= %s AND x.peer_id IN ({rid_ph})
            """
            params = [since, *client_ids, since, *rid_list]
        else:
            peer_branch = ""
            params = [since, *client_ids]
        sql = f"""
            WITH s AS (
                SELECT client_id AS cid, authorized_at, ended_at FROM {sess}
                WHERE authorized_at >= %s AND client_id IN ({cid_ph})
                {peer_branch}
            )
            SELECT cid, count(*), coalesce(sum(extract(epoch FROM (coalesce(ended_at, now()) - authorized_at))), 0)
            FROM s GROUP BY cid
        """
    else:
        params = [since, since]
        sql = f"""
            WITH s AS (
                SELECT client_id AS cid, authorized_at, ended_at FROM {sess}
                WHERE authorized_at >= %s
                UNION ALL
                SELECT c.id, x.authorized_at, x.ended_at FROM {sess} x JOIN {cli} c ON c.rd_id = x.peer_id
                WHERE x.authorized_at >= %s AND x.peer_id <> ''
            )
            SELECT cid, count(*), coalesce(sum(extract(epoch FROM (coalesce(ended_at, now()) - authorized_at))), 0)
            FROM s GROUP BY cid
        """
    with connection.cursor() as cur:
        cur.execute(sql, params)
        return {cid: (n, max(0.0, float(secs))) for cid, n, secs in cur.fetchall()}


def client_sessions(client: Client):
    """نشست‌های یک کلاینت از هر دو سو."""
    return ConnSession.objects.filter(Q(client=client) | Q(peer_id=client.rd_id)).select_related("client")


def latest_stable_version() -> str | None:
    r = latest_release([Channel.STABLE])
    return r.version if r else None


def version_old(version: str, latest: str | None) -> bool:
    return bool(latest and version and "-" not in version and version != latest)


def _client_row_dict(c: Client, n: int, secs: float, latest: str | None, t_open: int, t_total: int) -> dict:
    return {
        "id": c.rd_id,
        "display": c.display_name,
        "hostname": c.hostname,
        "email": c.account.email if c.account_id else "",
        "logged": c.account_id is not None,
        "plan": c.account.plan if c.account_id else "free",
        "online": c.online,
        "last_seen": c.last_seen.isoformat() if c.last_seen else None,
        "os": c.os,
        "platform": c.platform,
        "version": c.version,
        "version_old": version_old(c.version, latest),
        "ip": c.ip,
        "mins_30d": round(secs / 60),
        "sessions_30d": n,
        "tickets_open": t_open,
        "tickets_total": t_total,
        "blocked": c.blocked,
    }


def _ticket_counts_for(client_ids: list[int]) -> dict[int, tuple[int, int]]:
    if not client_ids:
        return {}
    rows = (
        Ticket.objects.filter(client_id__in=client_ids)
        .values("client_id")
        .annotate(
            t_open=Count("id", filter=~Q(status=TicketStatus.CLOSED)),
            t_total=Count("id"),
        )
    )
    return {r["client_id"]: (r["t_open"], r["t_total"]) for r in rows}


def client_rows(filter_: str, sort: str, q: str, limit: int = 300):
    close_stale_sessions()
    now = timezone.now()
    since = now - timedelta(days=30)
    latest = latest_stable_version()
    qs = Client.objects.select_related("account")
    if q:
        digits = q.replace(" ", "")
        qs = qs.filter(
            Q(rd_id__icontains=digits) | Q(hostname__icontains=q) | Q(account__email__icontains=q)
            | Q(account__name__icontains=q) | Q(ip__startswith=q)
        )
    online_after = now - timedelta(seconds=settings.CLIENT_OFFLINE_AFTER_SECONDS)
    if filter_ == "online":
        qs = qs.filter(last_seen__gte=online_after)
    elif filter_ == "logged":
        qs = qs.filter(account__isnull=False)
    elif filter_ == "guest":
        qs = qs.filter(account__isnull=True)
    elif filter_ == "tickets":
        qs = qs.filter(
            Exists(
                Ticket.objects.filter(
                    client_id=OuterRef("pk"), status__in=[TicketStatus.OPEN, TicketStatus.PENDING]
                )
            )
        )
    elif filter_ == "blocked":
        qs = qs.filter(blocked=True)

    # در مرتب‌سازی‌های پیش‌فرض (recent/tickets) صفحه‌بندی در SQL انجام می‌شود تا ۱۵۰ هزار ردیف در پایتون نیاید
    if sort not in ("mins", "sessions"):
        total_count = qs.count()
        if sort == "tickets":
            page = list(
                qs.annotate(
                    t_open=Count("tickets", filter=~Q(tickets__status=TicketStatus.CLOSED)),
                    t_total=Count("tickets"),
                ).order_by("-t_open", "-t_total", F("last_seen").desc(nulls_last=True), "pk")[:limit]
            )
            t_counts = {c.pk: (c.t_open, c.t_total) for c in page}
        else:
            page = list(qs.order_by(F("last_seen").desc(nulls_last=True), "pk")[:limit])
            t_counts = _ticket_counts_for([c.pk for c in page])
        usage = usage_by_client(since, client_ids=[c.pk for c in page], rd_ids=[c.rd_id for c in page])
        results = [
            _client_row_dict(c, *usage.get(c.pk, (0, 0.0)), latest, *t_counts.get(c.pk, (0, 0)))
            for c in page
        ]
        return {"count": total_count, "results": results}

    usage = usage_by_client(since)
    qs = qs.annotate(
        t_open=Count("tickets", filter=~Q(tickets__status=TicketStatus.CLOSED)),
        t_total=Count("tickets"),
    )
    rows = [
        _client_row_dict(c, *usage.get(c.pk, (0, 0.0)), latest, c.t_open, c.t_total)
        for c in qs
    ]
    sorters = {
        "mins": lambda r: -r["mins_30d"],
        "sessions": lambda r: -r["sessions_30d"],
    }
    rows.sort(key=sorters[sort])
    return {"count": len(rows), "results": rows[:limit]}


def clients_summary():
    close_stale_sessions()
    now = timezone.now()
    since = now - timedelta(days=30)
    total = Client.objects.count()
    active = Client.objects.filter(last_seen__gte=since)
    agg = active.aggregate(
        active_n=Count("id"),
        logged_n=Count("id", filter=Q(account__isnull=False)),
    )
    active_n = agg["active_n"]
    logged_n = agg["logged_n"]
    usage = usage_by_client(since)
    total_secs = sum(secs for _, secs in usage.values())
    platforms = Counter()
    for os_name, n in active.values_list("os").annotate(n=Count("id")):
        platforms[platform_of(os_name) or "نامشخص"] += n
    return {
        "total": total,
        "new_7d": Client.objects.filter(first_seen__gte=now - timedelta(days=7)).count(),
        "online": Client.objects.filter(
            last_seen__gte=now - timedelta(seconds=settings.CLIENT_OFFLINE_AFTER_SECONDS)
        ).count(),
        "active_30d": active_n,
        "logged_share": round(logged_n / active_n * 100, 1) if active_n else None,
        # میانگین دقیقه اتصال در روز برای هر کلاینت فعال
        "avg_daily_minutes": round(total_secs / 60 / active_n / 30, 1) if active_n else None,
        "sessions_30d": ConnSession.objects.filter(authorized_at__gte=since).count(),
        "with_open_tickets": Client.objects.filter(tickets__status__in=[TicketStatus.OPEN, TicketStatus.PENDING])
        .distinct().count(),
        "platforms": [[p, n / active_n] for p, n in platforms.most_common()] if active_n else [],
    }


def daily_minutes(client: Client, days: int = 14) -> list[float]:
    """دقیقه اتصال روزانه (به وقت محلی) برای چند روز اخیر؛ آخرین عنصر امروز است."""
    today = timezone.localdate()
    start = timezone.make_aware(datetime.combine(today - timedelta(days=days - 1), time.min))
    out = [0.0] * days
    now = timezone.now()
    for s in client_sessions(client).filter(authorized_at__isnull=False).filter(
        Q(ended_at__isnull=True) | Q(ended_at__gte=start)
    ):
        a, b = max(s.authorized_at, start), s.ended_at or now
        # نشستی که از نیمه‌شب رد شود بین روزها تقسیم می‌شود
        while a < b:
            day = timezone.localtime(a).date()
            next_midnight = timezone.make_aware(datetime.combine(day + timedelta(days=1), time.min))
            end = min(b, next_midnight)
            idx = (day - (today - timedelta(days=days - 1))).days
            if 0 <= idx < days:
                out[idx] += (end - a).total_seconds() / 60
            a = end
    return [round(x, 1) for x in out]


def tickets_summary():
    now = timezone.now()
    week, prev = now - timedelta(days=7), now - timedelta(days=14)

    def avg_first_response(a, b):
        qs = Ticket.objects.filter(created_at__gte=a, created_at__lt=b, first_response_at__isnull=False)
        vals = [(t.first_response_at - t.created_at).total_seconds() / 60 for t in qs.only("created_at", "first_response_at")]
        return round(sum(vals) / len(vals), 1) if vals else None

    resolved = Ticket.objects.filter(status=TicketStatus.CLOSED, closed_at__gte=week)
    resolved_n = resolved.count()
    fast = sum(1 for t in resolved.only("created_at", "closed_at") if (t.closed_at - t.created_at) <= timedelta(hours=24))
    counts = dict(Ticket.objects.values_list("status").annotate(n=Count("id")))
    return {
        "open": counts.get(TicketStatus.OPEN, 0),
        "pending": counts.get(TicketStatus.PENDING, 0),
        "closed": counts.get(TicketStatus.CLOSED, 0),
        "first_response_min": avg_first_response(week, now),
        "first_response_prev_min": avg_first_response(prev, week),
        "resolved_7d": resolved_n,
        "resolved_fast_share": round(fast / resolved_n * 100) if resolved_n else None,
        # نظرسنجی رضایت هنوز در اپلیکیشن پیاده نشده
        "satisfaction": None,
    }


def version_distribution():
    """سهم نسخه‌ها بین کلاینت‌های فعال ۳۰ روز اخیر (برای تب نسخه‌ها)."""
    since = timezone.now() - timedelta(days=30)
    rows = list(
        Client.objects.filter(last_seen__gte=since).exclude(version="")
        .values("version").annotate(n=Count("id")).order_by("-n")
    )
    total = sum(r["n"] for r in rows)
    if not total:
        return None, None
    latest = latest_stable_version()
    on_current = next((r["n"] for r in rows if r["version"] == latest), 0)
    top = [{"version": r["version"], "share": round(r["n"] / total * 100, 1)} for r in rows[:3]]
    rest = sum(r["n"] for r in rows[3:])
    if rest:
        top.append({"version": "قدیمی‌تر", "share": round(rest / total * 100, 1)})
    return (round(on_current / total * 100, 1) if latest else None), top
