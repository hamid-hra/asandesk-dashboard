from django.contrib import admin
from django.urls import include, path

from ai.views import AIConversationListView
from monitoring.views import IngestView, LogsIngestView, OnlineIngestView, PeersIngestView
from releases.views import ReleaseListView

from .search import SearchView
from .views import VersionView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/version", VersionView.as_view()),
    path("api/auth/", include("accounts.urls")),
    path("api/settings/", include("accounts.settings_urls")),
    path("api/settings/backups/", include("backups.urls")),
    path("api/settings/ha/", include("ha.urls")),
    path("api/settings/system/", include("ops.urls")),
    path("api/settings/", include("activity.urls")),
    path("api/monitoring/", include("monitoring.urls")),
    path("api/agent/ingest", IngestView.as_view()),
    path("api/agent/peers", PeersIngestView.as_view()),
    path("api/agent/online", OnlineIngestView.as_view()),
    path("api/agent/logs", LogsIngestView.as_view()),
    path("api/releases", ReleaseListView.as_view()),
    path("api/releases/", include("releases.urls")),
    path("api/", include("notices.urls")),
    path("api/search", SearchView.as_view()),
    path("api/web/", include("webusers.urls")),
    path("api/web/", include("ads.web_urls")),
    path("api/ads/", include("ads.urls")),
    path("api/ai/", include("ai.urls")),
    path("api/tickets/chats", AIConversationListView.as_view()),
    path("api/tickets/chats/", include("ai.chats_urls")),
    path("api/", include("webusers.panel_urls")),
    path("api/", include("clients.urls")),
]
