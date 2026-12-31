from django.urls import path

from . import views

# زیر /api/ai/
urlpatterns = [
    # پنل مدیریت (نیازمند ورود و دسترسی بخش «ai»)
    path("overview", views.AIOverviewView.as_view()),
    path("settings", views.AISettingsView.as_view()),
    path("provider/test", views.AIProviderTestView.as_view()),
    path("models", views.AIModelsView.as_view()),
    path("keys", views.AIApiKeyListView.as_view()),
    path("keys/<int:pk>", views.AIApiKeyDetailView.as_view()),
    path("keys/<int:pk>/rotate", views.AIApiKeyRotateView.as_view()),
    path("knowledge", views.AIKnowledgeListView.as_view()),
    path("knowledge/reset-defaults", views.AIKnowledgeResetDefaultsView.as_view()),
    path("knowledge/<int:pk>", views.AIKnowledgeDetailView.as_view()),
    path("test-chat", views.AITestChatView.as_view()),
    path("logs", views.AIChatLogListView.as_view()),
    # اندپوینت عمومی چت (فقط روی api.asandesk.ir در Nginx باز است؛ احراز هویت با کلید API آسان‌دسک + HMAC + IP/Origin)
    path("v1/chat", views.public_chat_view),
    path("v1/health", views.public_health_view),
]
