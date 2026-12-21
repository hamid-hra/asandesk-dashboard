from django.urls import path

from . import views

# زیر /api/ads/ (پنل مدیریت)
urlpatterns = [
    path("slots", views.AdSlotListView.as_view()),
    path("slots/<str:slot_id>", views.AdSlotDetailView.as_view()),
    path("analytics", views.AdAnalyticsView.as_view()),
]
