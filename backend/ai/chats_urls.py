from django.urls import path

from . import views

# زیر /api/tickets/chats/ (بخش «ارتباط با کاربران» ← «گفت‌وگوهای چت سایت»)
urlpatterns = [
    path("stats", views.AIConversationStatsView.as_view()),
    path("", views.AIConversationListView.as_view()),
    path("<int:pk>", views.AIConversationDetailView.as_view()),
    path("<int:pk>/reply", views.AIConversationReplyView.as_view()),
]
