"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";

import { AccountTab } from "@/components/settings/AccountTab";
import { ActivityTab } from "@/components/settings/ActivityTab";
import { BackupTab } from "@/components/settings/BackupTab";
import { DockerLogsTab } from "@/components/settings/DockerLogsTab";
import { NoticesTab } from "@/components/settings/NoticesTab";
import { PanelConfigTab } from "@/components/settings/PanelConfigTab";
import s from "@/components/settings/settings.module.css";
import { I } from "@/components/settings/ui";
import { UpdateTab } from "@/components/settings/UpdateTab";
import { UsersTab } from "@/components/settings/UsersTab";
import { Icon } from "@/components/Icon";
import { useAuth } from "@/lib/auth";
import { useLang } from "@/lib/i18n";
import { levelOf } from "@/lib/nav";
import { RO_TIP } from "@/lib/settings";

// section = بخش دسترسی لازم برای دیدن تب؛ readOnlyTab = تبی که چیزی برای ویرایش ندارد (نوار «فقط مشاهده» نمی‌آید)
const SUB = [
  { id: "users", section: "users", label: "کاربران و دسترسی‌ها", labelEn: "Users & Permissions", icon: I.users },
  { id: "notices", section: "users", label: "اعلان‌ها", labelEn: "Notices", icon: I.bell },
  { id: "backup", section: "backup", label: "پشتیبان‌گیری", labelEn: "Backups", icon: I.db },
  { id: "activity", section: "activity", label: "لاگ فعالیت‌ها", labelEn: "Activity Log", icon: I.activity, readOnlyTab: true },
  { id: "panel", section: "system", label: "تنظیمات سرور و امنیت", labelEn: "Server & Security", icon: I.lock },
  { id: "update", section: "system", label: "به‌روزرسانی پنل", labelEn: "Panel Update", icon: I.cloud, readOnlyTab: true },
  { id: "logs", section: "system", label: "لاگ داکر", labelEn: "Docker Logs", icon: I.terminal, readOnlyTab: true },
  // بدون بخش دسترسی: هر کاربر رمز و کدهای بازیابی خودش را این‌جا مدیریت می‌کند
  { id: "account", section: null, label: "حساب من", labelEn: "My Account", icon: I.key, readOnlyTab: true },
] as const;

function SettingsInner() {
  const { user } = useAuth();
  const { lang, tx } = useLang();
  const router = useRouter();
  const param = useSearchParams().get("tab");
  const tabs = SUB.filter((t) => t.section === null || levelOf(user.perms, t.section) !== "none");
  const active = tabs.find((t) => t.id === param) ?? tabs[0];
  const current = active?.id;
  const canEdit = active ? active.section === null || levelOf(user.perms, active.section) === "edit" : false;
  const readOnlyTab = !!active && "readOnlyTab" in active;
  void RO_TIP;

  return (
    <div className={s.page}>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div className={s.title}>{tx("تنظیمات", "Settings")}</div>
        <div className={s.subtitle}>{tx("کاربران پنل، اعلان‌ها، پشتیبان‌گیری، لاگ فعالیت‌ها، به‌روزرسانی پنل و حساب خودتان", "Panel users, notices, backups, activity logs, panel updates, and your account")}</div>
      </div>
      <div className={s.subtabs} role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={current === t.id} onClick={() => router.replace(`/settings?tab=${t.id}`, { scroll: false })}>
            <Icon d={t.icon} size={16} />
            {lang === "en" ? t.labelEn : t.label}
          </button>
        ))}
      </div>
      {current && !canEdit && !readOnlyTab && (
        <div className={s.roBanner}>
          <Icon d={I.lock} size={16} />
          <span><b>{tx("فقط مشاهده", "View only")}</b> — {tx("نقش شما اجازهٔ ویرایش این بخش را ندارد. دکمه‌های ویرایش غیرفعال‌اند.", "Your role does not have edit permission for this section. Edit actions are disabled.")}</span>
        </div>
      )}
      {current === "users" && <UsersTab canEdit={canEdit} />}
      {current === "notices" && <NoticesTab canEdit={canEdit} />}
      {current === "backup" && <BackupTab canEdit={canEdit} />}
      {current === "activity" && <ActivityTab />}
      {current === "panel" && <PanelConfigTab />}
      {current === "update" && <UpdateTab />}
      {current === "logs" && <DockerLogsTab />}
      {current === "account" && <AccountTab />}
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsInner />
    </Suspense>
  );
}
