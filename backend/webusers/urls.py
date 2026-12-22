from django.urls import path

from . import views

# زیر /api/web/ (برنامهٔ وب)
urlpatterns = [
    path("config", views.config),
    path("auth/check-identifier", views.check_identifier),
    path("auth/check-password", views.check_password),
    path("auth/otp/send", views.send_otp),
    path("auth/register", views.register),
    path("auth/login", views.login),
    path("auth/login-otp", views.login_otp),
    path("auth/reset-password", views.reset_password),
    path("auth/logout", views.logout),
    path("verify/bale/send", views.verify_bale_send),
    path("verify/bale/confirm", views.verify_bale_confirm),
    path("me", views.me),
    path("me/delete/otp", views.delete_account_otp),
    path("me/delete", views.delete_account),
    path("me/password", views.change_password),
    path("me/peer", views.peer),
    path("me/peer-key", views.peer_key),
    path("devices", views.devices),
    path("devices/<str:peer_id>", views.device_detail),
    path("connections", views.connections),
    path("connections/<int:pk>/ping", views.connection_ping),
    path("connections/<int:pk>/end", views.connection_end),
]
