from django.urls import path

from . import views

# زیر /api/web/ (کلاینت وب عمومی)
urlpatterns = [
    path("ads", views.web_active_ads),
    path("ads/event", views.web_ad_event),
]
