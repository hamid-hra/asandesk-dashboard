"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { ApiKeysTab } from "@/components/ai/ApiKeysTab";
import { GuardrailsTab } from "@/components/ai/GuardrailsTab";
import { KnowledgeTab } from "@/components/ai/KnowledgeTab";
import { LogsTab } from "@/components/ai/LogsTab";
import { PlaygroundTab } from "@/components/ai/PlaygroundTab";
import { ProviderModelsTab } from "@/components/ai/ProviderModelsTab";
import a from "@/components/ai/ai.module.css";
import type { AIOverview } from "@/components/ai/types";
import s from "@/components/settings/settings.module.css";
import { ErrorState, I, Skeleton } from "@/components/settings/ui";
import { fetcher } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { levelOf } from "@/lib/nav";

const TABS = [
  { id: "models", label: "مدل‌ها و سرویس‌دهنده", labelEn: "Models & Provider", icon: I.layers },
  { id: "keys", label: "کلیدهای API و هاست", labelEn: "API Keys & Host", icon: I.key },
  { id: "knowledge", label: "دانشنامه (RAG)", labelEn: "Knowledge Base", icon: I.db },
  { id: "guardrails", label: "گارد امنیتی و رفتار", labelEn: "Guardrails", icon: I.lock },
  { id: "playground", label: "تست زنده چت", labelEn: "Live Playground", icon: I.terminal },
  { id: "logs", label: "مصرف و گزارش‌ها", labelEn: "Usage & Logs", icon: I.activity },
] as const;

function AIPageInner() {
  const { user } = useAuth();
  const { lang, isEn, tx } = useLang();
  const router = useRouter();
  const param = useSearchParams().get("tab");
  const current = TABS.find((t) => t.id === param)?.id ?? "models";
  const canEdit = levelOf(user.perms, "ai") === "edit";

  const { data, error, mutate } = useSWR<AIOverview>("/api/ai/overview", fetcher);
  const fmtNum = (n: number) => (isEn ? n.toLocaleString("en-US") : toFa(n.toLocaleString("en-US")));

  const refresh = async () => {
    await mutate();
  };

  if (error) return <ErrorState onRetry={() => void mutate()} />;
  if (!data) return <Skeleton rows={5} />;

  return (
    <div className={s.page}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div className={s.title}>{tx("هوش مصنوعی و دستیار پشتیبانی", "AI Support Assistant")}</div>
          <div className={s.subtitle}>
            {tx(
              "مدیریت مدل‌ها و زنجیره جایگزینی، ساخت کلیدهای API ضدسرقت برای وب‌سایت، دانشنامه آفلاین (RAG) و گاردهای امنیتی",
              "Manage failover models, anti-theft website API keys, offline knowledge base (RAG), and security guardrails",
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className={a.pill} data-tone="info">
            {tx(`سرویس فعال: ${data.settings.provider_name}`, `Provider: ${data.settings.provider_name}`)}
          </span>
          <span className={a.pill} data-tone={data.settings.enabled && data.settings.has_api_key ? "ok" : "warn"}>
            {!data.settings.enabled
              ? tx("سرویس غیرفعال", "Service Paused")
              : data.settings.has_api_key
                ? tx("آماده پاسخ‌گویی", "Ready")
                : tx("نیازمند کلید سرویس‌دهنده", "Missing Provider Key")}
          </span>
        </div>
      </div>

      {/* کارت‌های خلاصه آمار */}
      <div className={a.kpiGrid}>
        <div className={`card ${a.kpiCard}`}>
          <div className={a.kpiLabel}>
            <span>{tx("درخواست‌های امروز", "Requests Today")}</span>
            <span className={a.pill} data-tone="info">{tx(`۳۰ روز: ${fmtNum(data.stats.days_30.requests)}`, `30d: ${fmtNum(data.stats.days_30.requests)}`)}</span>
          </div>
          <div className={a.kpiVal}>{fmtNum(data.stats.today.requests)}</div>
          <div className={a.kpiSub}>
            {tx(
              `میانگین سرعت: ${data.stats.days_30.avg_latency_ms ? `${fmtNum(data.stats.days_30.avg_latency_ms)} ms` : "—"}`,
              `Avg latency: ${data.stats.days_30.avg_latency_ms ? `${data.stats.days_30.avg_latency_ms} ms` : "—"}`,
            )}
          </div>
        </div>

        <div className={`card ${a.kpiCard}`}>
          <div className={a.kpiLabel}>
            <span>{tx("هزینه امروز (تومان)", "Cost Today (Toman)")}</span>
            <span className={a.pill} data-tone="ok">{tx(`۳۰ روز: ${fmtNum(data.stats.days_30.cost_toman)}`, `30d: ${fmtNum(data.stats.days_30.cost_toman)}`)}</span>
          </div>
          <div className={a.kpiVal}>{fmtNum(data.stats.today.cost_toman)}</div>
          <div className={a.kpiSub}>
            {tx(
              `سقف بودجه روزانه: ${data.settings.global_daily_budget_toman ? `${fmtNum(data.settings.global_daily_budget_toman)} تومان` : "نامحدود"}`,
              `Daily cap: ${data.settings.global_daily_budget_toman ? `${fmtNum(data.settings.global_daily_budget_toman)} T` : "Unlimited"}`,
            )}
          </div>
        </div>

        <div className={`card ${a.kpiCard}`}>
          <div className={a.kpiLabel}>
            <span>{tx("کلیدهای API و مدل‌های فعال", "Active Keys & Models")}</span>
          </div>
          <div className={a.kpiVal}>
            {fmtNum(data.counts.keys_active)} / {fmtNum(data.counts.models_active)}
          </div>
          <div className={a.kpiSub}>
            {tx(
              `${fmtNum(data.counts.keys_active)} کلید فعال · ${fmtNum(data.counts.knowledge_enabled)} مقاله دانشنامه`,
              `${data.counts.keys_active} active keys · ${data.counts.knowledge_enabled} KB articles`,
            )}
          </div>
        </div>

        <div className={`card ${a.kpiCard}`}>
          <div className={a.kpiLabel}>
            <span>{tx("تلاش‌های مسدودشده امنیتی (۳۰ روز)", "Blocked Security Events (30d)")}</span>
          </div>
          <div className={a.kpiVal}>{fmtNum(data.stats.days_30.blocked)}</div>
          <div className={a.kpiSub}>
            {tx(
              `جایگزینی خودکار مدل (Failover): ${fmtNum(data.stats.days_30.fallbacks)} بار`,
              `Auto-failovers: ${data.stats.days_30.fallbacks}`,
            )}
          </div>
        </div>
      </div>

      {/* نوار زیرتب‌ها */}
      <div className={s.subtabs} role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={current === t.id}
            onClick={() => router.replace(`/ai?tab=${t.id}`, { scroll: false })}
          >
            <Icon d={t.icon} size={16} />
            {lang === "en" ? t.labelEn : t.label}
          </button>
        ))}
      </div>

      {!canEdit && (
        <div className={s.roBanner}>
          <Icon d={I.lock} size={16} />
          <span>
            <b>{tx("فقط مشاهده", "View only")}</b> —{" "}
            {tx("نقش شما اجازهٔ ویرایش تنظیمات هوش مصنوعی و کلیدهای API را ندارد.", "Your role does not have edit permission for AI settings.")}
          </span>
        </div>
      )}

      {current === "models" && <ProviderModelsTab settings={data.settings} canEdit={canEdit} onUpdated={refresh} />}
      {current === "keys" && <ApiKeysTab canEdit={canEdit} publicEndpoint={data.public_endpoint} onChanged={refresh} />}
      {current === "knowledge" && <KnowledgeTab canEdit={canEdit} onChanged={refresh} />}
      {current === "guardrails" && <GuardrailsTab settings={data.settings} canEdit={canEdit} onUpdated={refresh} />}
      {current === "playground" && <PlaygroundTab settings={data.settings} canEdit={canEdit} onActivity={refresh} />}
      {current === "logs" && <LogsTab />}
    </div>
  );
}

export default function AIPage() {
  return (
    <Suspense>
      <AIPageInner />
    </Suspense>
  );
}
