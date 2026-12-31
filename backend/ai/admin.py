from django.contrib import admin

from .models import AIApiKey, AIChatLog, AIConversation, AIConversationMessage, AIKnowledgeArticle, AISettings


@admin.register(AISettings)
class AISettingsAdmin(admin.ModelAdmin):
    list_display = ("provider_name", "enabled", "provider_api_key_hint", "global_daily_budget_toman", "updated_at")
    exclude = ("provider_api_key_enc",)


@admin.register(AIKnowledgeArticle)
class AIKnowledgeArticleAdmin(admin.ModelAdmin):
    list_display = ("title", "slug", "category", "always_include", "enabled", "sort_order", "updated_at")
    list_filter = ("category", "enabled", "always_include")
    search_fields = ("title", "slug", "content")


@admin.register(AIApiKey)
class AIApiKeyAdmin(admin.ModelAdmin):
    list_display = ("name", "key_prefix", "active", "require_hmac", "total_requests", "total_cost_toman", "last_used_at")
    list_filter = ("active", "require_hmac")
    search_fields = ("name", "key_prefix")
    exclude = ("key_hash", "signing_secret_enc")


@admin.register(AIChatLog)
class AIChatLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "source", "api_key", "model_name", "status", "latency_ms", "cost_toman", "leak_blocked")
    list_filter = ("source", "status", "leak_blocked", "used_fallback")
    search_fields = ("user_question", "session_id")


@admin.register(AIConversation)
class AIConversationAdmin(admin.ModelAdmin):
    list_display = ("visitor_name", "phone", "status", "message_count", "has_security_flag", "last_message_at")
    list_filter = ("status", "has_security_flag")
    search_fields = ("visitor_name", "phone", "last_message_preview")


@admin.register(AIConversationMessage)
class AIConversationMessageAdmin(admin.ModelAdmin):
    list_display = ("conversation", "role", "model_name", "staff_name", "created_at")
    list_filter = ("role", "leak_blocked")
    search_fields = ("text",)
