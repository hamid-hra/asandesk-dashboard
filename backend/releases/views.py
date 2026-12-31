import json
import os
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import F
from django.http import FileResponse, Http404, HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from clients.models import Client, ClientUpdate
from clients.stats import devices_by_version, parse_date_range, version_distribution

from .links import LinkError, fetch_installer, platform_of_name
from .models import DEFAULT_BALE_URL, Channel, DownloadEvent, Release, ReleaseAsset
from .serializers import ReleaseCreateSerializer, ReleaseSerializer, ReleaseUpdateSerializer
from . import signing
from .services import (
    delete_release,
    file_sha256,
    latest_release,
    remember_base_url,
    update_json_bytes,
    write_manifests,
)


def parse_links(raw) -> dict:
    """فیلد links فرم (رشتهٔ JSON) یا دیکشنری JSON."""
    if isinstance(raw, dict):
        return raw
    if not raw:
        return {}
    try:
        data = json.loads(raw)
    except (TypeError, ValueError):
        raise ValidationError({"links": "لینک‌ها معتبر نیستند."})
    if not isinstance(data, dict):
        raise ValidationError({"links": "لینک‌ها معتبر نیستند."})
    return {str(k): str(v) for k, v in data.items()}


def _optional_int(raw):
    if raw is None or raw == "":
        return None
    return raw


class ReleaseListView(APIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        qs = Release.objects.prefetch_related("assets")
        channel = request.query_params.get("channel")
        if channel in Channel.values:
            qs = qs.filter(channel=channel)
        return Response(ReleaseSerializer(qs, many=True, context={"devices": devices_by_version()}).data)

    def post(self, request):
        data = {
            "version": request.data.get("version", ""),
            "date": request.data.get("date", ""),
            "channel": request.data.get("channel", Channel.STABLE),
            "platforms": request.data.getlist("platforms") if hasattr(request.data, "getlist") else request.data.get("platforms", []),
            "notes": request.data.get("notes", ""),
            "mandatory": request.data.get("mandatory", False),
            "rollout": request.data.get("rollout", 100),
            "files": request.FILES.getlist("files"),
            "build": request.data.get("build") or 0,
            "min_version": request.data.get("min_version", ""),
            "why_update": request.data.get("why_update", ""),
            "message": request.data.get("message", ""),
            "notice_title": request.data.get("notice_title", ""),
            "maintenance": request.data.get("maintenance", False),
            "enabled": request.data.get("enabled", True),
            "bale_url": request.data.get("bale_url", DEFAULT_BALE_URL),
            "bale_id": request.data.get("bale_id", ""),
            "sha256_windows": request.data.get("sha256_windows", ""),
            "sha256_windows_msi": request.data.get("sha256_windows_msi", ""),
            "sha256_linux": request.data.get("sha256_linux", ""),
            "sha256_linux_appimage": request.data.get("sha256_linux_appimage", ""),
            "sha256_android": request.data.get("sha256_android", ""),
            "size_windows": _optional_int(request.data.get("size_windows")),
            "size_windows_msi": _optional_int(request.data.get("size_windows_msi")),
            "size_linux": _optional_int(request.data.get("size_linux")),
            "size_linux_appimage": _optional_int(request.data.get("size_linux_appimage")),
            "size_android": _optional_int(request.data.get("size_android")),
            "links": parse_links(request.data.get("links")),
        }
        ser = ReleaseCreateSerializer(data=data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        # فایل‌ها را از لینک‌ها بگیر (پیش از ساخت رکورد؛ هر خطایی چیزی ذخیره نمی‌کند)
        downloaded = {}
        try:
            for platform, url in d["links"].items():
                try:
                    downloaded[platform] = fetch_installer(url)
                except LinkError as e:
                    raise ValidationError({"links": f"{platform}: {e}"})
                if platform_of_name(downloaded[platform].name) != platform:
                    raise ValidationError({"links": f"فایل لینک {platform} برای {platform} نیست ({downloaded[platform].name})."})
            with transaction.atomic():
                release = Release.objects.create(
                    version=d["version"],
                    channel=d["channel"],
                    published_on=d["date"],
                    platforms=d["platforms"],
                    notes=d["notes"],
                    mandatory=d["mandatory"],
                    rollout=int(d["rollout"]),
                    build=d["build"],
                    min_version=d["min_version"],
                    why_update=d["why_update"],
                    message=d["message"],
                    notice_title=d["notice_title"],
                    maintenance=d["maintenance"],
                    enabled=d["enabled"],
                    bale_url=d["bale_url"],
                    bale_id=d["bale_id"],
                    sha256_windows=d["sha256_windows"],
                    sha256_windows_msi=d["sha256_windows_msi"],
                    sha256_linux=d["sha256_linux"],
                    sha256_linux_appimage=d["sha256_linux_appimage"],
                    sha256_android=d["sha256_android"],
                    size_windows=d["size_windows"],
                    size_windows_msi=d["size_windows_msi"],
                    size_linux=d["size_linux"],
                    size_linux_appimage=d["size_linux_appimage"],
                    size_android=d["size_android"],
                    created_by=request.user,
                )
                auto_updates: list[str] = []
                meta_fields = {
                    "Windows": ("sha256_windows", "size_windows"),
                    "WindowsMSI": ("sha256_windows_msi", "size_windows_msi"),
                    "Linux": ("sha256_linux", "size_linux"),
                    "LinuxAppImage": ("sha256_linux_appimage", "size_linux_appimage"),
                    "Android": ("sha256_android", "size_android"),
                }

                def _fill_meta(plat: str, sha_val: str, size_val: int):
                    pair = meta_fields.get(plat)
                    if not pair:
                        return
                    sha_f, size_f = pair
                    if not getattr(release, sha_f) and sha_val:
                        setattr(release, sha_f, sha_val)
                        auto_updates.append(sha_f)
                    if not getattr(release, size_f) and size_val:
                        setattr(release, size_f, size_val)
                        auto_updates.append(size_f)

                for platform, f in d["files_by_platform"].items():
                    h = file_sha256(f)
                    ReleaseAsset.objects.create(
                        release=release, platform=platform, file=f, size=f.size, sha256=h
                    )
                    _fill_meta(platform, h, f.size)
                for platform, f in downloaded.items():
                    ReleaseAsset.objects.create(
                        release=release, platform=platform, file=f, size=f.size, sha256=f.sha256,
                        source_url=d["links"][platform],
                    )
                    _fill_meta(platform, f.sha256, f.size)
                if auto_updates:
                    release.save(update_fields=list(dict.fromkeys(auto_updates)))
        finally:
            for f in downloaded.values():
                f.close()
        remember_base_url(request)
        write_manifests()
        release = Release.objects.prefetch_related("assets").get(pk=release.pk)
        return Response(ReleaseSerializer(release).data, status=status.HTTP_201_CREATED)


class ReleaseDetailView(APIView):
    """ویرایش فیلدهای update.json یک نسخهٔ منتشرشده (پیام، حالت تعمیر، فعال بودن، …)."""

    parser_classes = [JSONParser]

    def get(self, request, version):
        release = get_object_or_404(Release.objects.prefetch_related("assets"), version=version)
        return Response(ReleaseSerializer(release).data)

    def patch(self, request, version):
        release = get_object_or_404(Release.objects.prefetch_related("assets"), version=version)
        ser = ReleaseUpdateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        for field, value in ser.validated_data.items():
            setattr(release, field, value)
        release.save(update_fields=list(ser.validated_data) or None)
        write_manifests()
        return Response(ReleaseSerializer(release).data)

    def delete(self, request, version):
        """حذف نسخه (مثلاً وقتی اشتباه منتشر شده)؛ نیاز به سطح «ویرایش» بخش نسخه‌ها دارد."""
        release = get_object_or_404(Release.objects.prefetch_related("assets"), version=version)
        delete_release(release)
        return Response(status=status.HTTP_204_NO_CONTENT)


class UpdateJsonView(APIView):
    """update.json همین نسخه برای دانلود (به CDN بالا بگذارید؛ اپلیکیشن آن را می‌خواند)."""

    def get(self, request, version):
        release = get_object_or_404(Release.objects.prefetch_related("assets"), version=version)
        remember_base_url(request)
        resp = HttpResponse(update_json_bytes(release), content_type="application/json; charset=utf-8")
        resp["Content-Disposition"] = 'attachment; filename="update.json"'
        resp["Cache-Control"] = "private, no-store"
        return resp


class UpdateJsonSigView(APIView):
    """امضای جداشدهٔ update.json (همان بایت‌هایی که UpdateJsonView می‌دهد)؛ کنار آن روی CDN بگذارید."""

    def get(self, request, version):
        release = get_object_or_404(Release.objects.prefetch_related("assets"), version=version)
        remember_base_url(request)
        try:
            sig = signing.sign_b64(update_json_bytes(release))
        except (OSError, ValueError):
            return Response(
                {"detail": "کلید امضای Ed25519 معتبر نیست یا در دسترس نیست."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        resp = HttpResponse(sig + "\n", content_type="text/plain; charset=utf-8")
        resp["Content-Disposition"] = 'attachment; filename="update.json.sig"'
        resp["Cache-Control"] = "private, no-store"
        return resp


class UpdateKeyView(APIView):
    """کلید عمومی و وضعیت امضای update.json؛ در اپلیکیشن (UPDATE_SIGNING_KEYS) گذاشته می‌شود."""

    def get(self, request):
        return Response(signing.signing_status())


class ReleaseStatsView(APIView):
    def get(self, request):
        stable = latest_release([Channel.STABLE])
        beta = latest_release([Channel.BETA])
        start_dt, end_dt, start_date, end_date, days, _ = parse_date_range(request.query_params, default_days=7)
        on_current, distribution, active = version_distribution(start_dt, end_dt)
        latest_ver = stable.version if stable else None
        installs_in_range = Client.objects.filter(first_seen__gte=start_dt, first_seen__lt=end_dt).count()
        updates_in_range = (
            ClientUpdate.objects.filter(updated_at__gte=start_dt, updated_at__lt=end_dt)
            .values("client_id")
            .distinct()
            .count()
        )
        updated_to_latest_in_range = (
            ClientUpdate.objects.filter(to_version=latest_ver, updated_at__gte=start_dt, updated_at__lt=end_dt)
            .values("client_id")
            .distinct()
            .count()
            if latest_ver
            else 0
        )
        return Response({
            "range": {"from": start_date.isoformat(), "to": end_date.isoformat(), "days": days},
            "latest_stable": latest_ver,
            "latest_beta": beta.version if beta else None,
            "downloads_30d": DownloadEvent.objects.filter(ts__gte=start_dt, ts__lt=end_dt).count(),
            "installs_30d": installs_in_range,
            "installs_in_range": installs_in_range,
            "updates_in_range": updates_in_range,
            "updated_to_latest_in_range": updated_to_latest_in_range,
            "users_on_current": on_current,
            "distribution": distribution,
            "active_devices": active,
            "legacy_devices": Client.objects.filter(legacy=True).count(),
        })


def download(request, version, platform, filename=None):
    """دانلود عمومی فایل نصب + شمارش. پشت nginx فایل با X-Accel-Redirect فرستاده می‌شود.

    `filename` فقط برای این است که آدرس به نام فایل ختم شود (آپدیت خودکار کلاینت)؛
    فایل واقعی از روی version+platform پیدا می‌شود.
    """
    asset = (
        ReleaseAsset.objects.select_related("release")
        .filter(release__version=version, platform__iexact=platform)
        .first()
    )
    if asset is None or not asset.file:
        raise Http404
    Release.objects.filter(pk=asset.release_id).update(downloads=F("downloads") + 1)
    DownloadEvent.objects.create(release_id=asset.release_id, platform=asset.platform)
    filename = os.path.basename(asset.file.name)
    if settings.USE_X_ACCEL_REDIRECT:
        resp = HttpResponse()
        resp["X-Accel-Redirect"] = settings.X_ACCEL_PREFIX + asset.file.name
        resp["Content-Type"] = "application/octet-stream"
        resp["Content-Disposition"] = f'attachment; filename="{filename}"'
        return resp
    return FileResponse(asset.file.open("rb"), as_attachment=True, filename=filename)
