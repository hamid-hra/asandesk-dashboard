from django.contrib import admin

from .models import AdCampaign, AdEvent, AdSlot


@admin.register(AdSlot)
class AdSlotAdmin(admin.ModelAdmin):
    list_display = ("slot_id", "has_banner", "enabled", "title", "start_jalali", "end_jalali", "updated_at")
    list_filter = ("enabled", "has_banner", "tone")


@admin.register(AdCampaign)
class AdCampaignAdmin(admin.ModelAdmin):
    list_display = ("id", "slot_id", "title", "status", "start_jalali", "end_jalali", "created_at")
    list_filter = ("slot_id", "status")


@admin.register(AdEvent)
class AdEventAdmin(admin.ModelAdmin):
    list_display = ("id", "slot_id", "event_type", "platform", "lang", "theme", "client_version", "created_at")
    list_filter = ("slot_id", "event_type", "platform", "lang", "theme")
