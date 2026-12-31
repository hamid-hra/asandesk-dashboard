"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import useSWR from "swr";

import { Icon } from "@/components/Icon";
import { Empty, ErrorState, I, Skeleton, Switch, errText } from "@/components/settings/ui";
import s from "@/components/settings/settings.module.css";
import { api, fetcher } from "@/lib/api";
import { toFa } from "@/lib/fa";
import { useLang } from "@/lib/i18n";
import { useToast } from "@/lib/toast";

import a from "./ai.module.css";
import type { AIKnowledgeArticleRow, KBCategory } from "./types";

interface Props {
  canEdit: boolean;
  onChanged: () => Promise<void>;
}

const CATEGORIES: { id: KBCategory; fa: string; en: string }[] = [
  { id: "general", fa: "معرفی و کلیات", en: "General" },
  { id: "website", fa: "وب‌سایت و دانلود", en: "Website & Download" },
  { id: "desktop", fa: "نرم‌افزار دسکتاپ", en: "Desktop App" },
  { id: "web", fa: "نسخه وب", en: "Web Client" },
  { id: "security", fa: "امنیت و دسترسی دائمی", en: "Security & Unattended" },
  { id: "troubleshooting", fa: "عیب‌یابی و خطاها", en: "Troubleshooting" },
  { id: "faq", fa: "سوالات متداول و تعرفه‌ها", en: "FAQ & Plans" },
];

export function KnowledgeTab({ canEdit, onChanged }: Props) {
  const { tx, isEn } = useLang();
  const flash = useToast();
  const { data, error, mutate } = useSWR<{ results: AIKnowledgeArticleRow[] }>("/api/ai/knowledge", fetcher);

  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<string>("");
  const [selectedId, setSelectedId] = useState<number | "new" | null>(null);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [category, setCategory] = useState<KBCategory>("general");
  const [tags, setTags] = useState("");
  const [content, setContent] = useState("");
  const [alwaysInclude, setAlwaysInclude] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  const articles = data?.results || [];
  const filtered = articles.filter((art) => {
    if (catFilter && art.category !== catFilter) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      art.title.toLowerCase().includes(q) ||
      art.slug.toLowerCase().includes(q) ||
      art.content.toLowerCase().includes(q) ||
      art.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  const selectArticle = useCallback((art: AIKnowledgeArticleRow) => {
    setSelectedId(art.id);
    setTitle(art.title);
    setSlug(art.slug);
    setCategory(art.category);
    setTags((art.tags || []).join("، "));
    setContent(art.content);
    setAlwaysInclude(art.always_include);
    setEnabled(art.enabled);
  }, []);

  const startNew = () => {
    setSelectedId("new");
    setTitle("");
    setSlug("");
    setCategory("faq");
    setTags("");
    setContent("");
    setAlwaysInclude(false);
    setEnabled(true);
  };

  useEffect(() => {
    const first = data?.results?.[0];
    if (selectedId === null && first) {
      selectArticle(first);
    }
  }, [data, selectedId, selectArticle]);

  const activeArt = typeof selectedId === "number" ? articles.find((x) => x.id === selectedId) : null;

  const saveArticle = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        slug: slug.trim() || undefined,
        category,
        tags,
        content: content.trim(),
        always_include: alwaysInclude,
        enabled,
      };
      if (selectedId === "new") {
        const created = await api<AIKnowledgeArticleRow>("/api/ai/knowledge", { method: "POST", body: payload });
        await mutate();
        await onChanged();
        selectArticle(created);
        flash(tx("مقاله جدید به دانشنامه اضافه شد.", "Knowledge article created."));
      } else if (typeof selectedId === "number") {
        const updated = await api<AIKnowledgeArticleRow>(`/api/ai/knowledge/${selectedId}`, { method: "PATCH", body: payload });
        await mutate();
        await onChanged();
        selectArticle(updated);
        flash(tx("مقاله دانشنامه ذخیره شد.", "Knowledge article updated."));
      }
    } catch (err) {
      flash(errText(err));
    } finally {
      setSaving(false);
    }
  };

  const deleteArticle = async () => {
    if (!canEdit || !activeArt || activeArt.is_core) return;
    if (!window.confirm(tx(`مقاله «${activeArt.title}» حذف شود؟`, `Delete article "${activeArt.title}"?`))) return;
    try {
      await api(`/api/ai/knowledge/${activeArt.id}`, { method: "DELETE" });
      setSelectedId(null);
      await mutate();
      await onChanged();
      flash(tx("مقاله حذف شد.", "Article deleted."));
    } catch (err) {
      flash(errText(err));
    }
  };

  const resetDefaults = async () => {
    if (!canEdit) return;
    try {
      const res = await api<{ added: number }>("/api/ai/knowledge/reset-defaults", { method: "POST" });
      await mutate();
      await onChanged();
      flash(
        res.added > 0
          ? tx(`${toFa(res.added)} مقاله پیش‌فرض بازیابی شد.`, `${res.added} default articles restored.`)
          : tx("همه مقالات پیش‌فرض از قبل موجود هستند.", "All default articles already exist."),
      );
    } catch (err) {
      flash(errText(err));
    }
  };

  if (error) return <ErrorState onRetry={() => void mutate()} />;
  if (!data) return <Skeleton rows={5} />;

  const catLabel = (id: string) => {
    const found = CATEGORIES.find((c) => c.id === id);
    return found ? (isEn ? found.en : found.fa) : id;
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className={s.note} data-tone="info">
        <Icon d={I.info} size={16} />
        <span>
          {tx(
            "دستیار هوشمند ۱۰۰٪ آفلاین و فقط از روی همین دانشنامه (شامل اطلاعات کامل وب‌سایت، دانلودها، تنظیم کلید، دسکتاپ و نسخه وب) پاسخ می‌دهد و هیچ دسترسی یا اتصالی به وب‌سایت یا سرورهای شما ندارد.",
            "The assistant works 100% offline strictly from this Knowledge Base (covering website, desktop, and web client) and never connects to your website or servers.",
          )}
        </span>
      </div>

      <div className="card">
        <div className={s.toolbar}>
          <div className={s.search} style={{ flex: "1 1 220px" }}>
            <Icon d={I.search} size={15} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tx("جست‌وجو در مقالات و کلیدواژه‌ها…", "Search articles & tags…")} />
          </div>
          <select className={s.select} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
            <option value="">{tx("همه دسته‌بندی‌ها", "All categories")}</option>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>{isEn ? c.en : c.fa}</option>
            ))}
          </select>
          <div className={s.spacer} />
          {canEdit && (
            <>
              <button type="button" className={s.btnGhost} onClick={resetDefaults}>
                <Icon d={I.refresh} size={14} />
                {tx("بازیابی پیش‌فرض‌ها", "Restore Defaults")}
              </button>
              <button type="button" className={s.btnPrimary} onClick={startNew}>
                <Icon d={I.plus} size={15} />
                {tx("مقاله جدید", "New Article")}
              </button>
            </>
          )}
        </div>
      </div>

      <div className={a.kbSplit}>
        {/* فهرست مقالات */}
        <div className={`card ${a.kbList}`}>
          {filtered.length === 0 ? (
            <Empty icon={I.search} title={tx("مقاله‌ای پیدا نشد", "No articles found")} text={tx("عبارت جست‌وجو را تغییر دهید.", "Try a different filter.")} />
          ) : (
            filtered.map((art) => (
              <button
                key={art.id}
                type="button"
                className={a.kbItem}
                data-active={selectedId === art.id}
                data-off={!art.enabled}
                onClick={() => selectArticle(art)}
              >
                <div className={a.kbItemTitle}>{art.title}</div>
                <div className={a.kbItemMeta}>
                  <span className={a.pill}>{catLabel(art.category)}</span>
                  {art.always_include && <span className={a.pill} data-tone="ok">{tx("همیشه فعال", "Always Included")}</span>}
                  {!art.enabled && <span className={a.pill} data-tone="danger">{tx("غیرفعال", "Disabled")}</span>}
                </div>
              </button>
            ))
          )}
        </div>

        {/* ویرایشگر مقاله */}
        <form onSubmit={saveArticle} className={`card ${s.cardPad}`}>
          <div className={s.cardHead}>
            <div>
              <b>{selectedId === "new" ? tx("افزودن مقاله جدید به دانشنامه", "Create Knowledge Article") : tx("ویرایش مقاله دانشنامه", "Edit Knowledge Article")}</b>
              <small>{tx("به‌محض ذخیره، پاسخ‌های جدید هوش مصنوعی از همین متن استفاده می‌کنند.", "Changes take effect immediately on the next chat reply.")}</small>
            </div>
            {activeArt && !activeArt.is_core && canEdit && (
              <button type="button" className={s.btnGhost} style={{ color: "var(--danger-text)" }} onClick={deleteArticle}>
                <Icon d={I.trash} size={14} />
                {tx("حذف مقاله", "Delete")}
              </button>
            )}
          </div>

          <div className={s.field}>
            <span>{tx("عنوان مقاله", "Article Title")}</span>
            <input required className={s.input} value={title} onChange={(e) => setTitle(e.target.value)} disabled={!canEdit} placeholder={tx("مثلاً: راهنمای تنظیم رمز دائمی", "e.g. Unattended Access Guide")} />
          </div>

          <div className={s.grid2}>
            <div className={s.field}>
              <span>{tx("دسته‌بندی", "Category")}</span>
              <select className={s.select} value={category} onChange={(e) => setCategory(e.target.value as KBCategory)} disabled={!canEdit}>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{isEn ? c.en : c.fa}</option>
                ))}
              </select>
            </div>
            <div className={s.field}>
              <span>{tx("شناسه یکتا (Slug)", "Unique Slug")}</span>
              <input dir="ltr" className={`mono ${s.input}`} value={slug} onChange={(e) => setSlug(e.target.value)} disabled={!canEdit || selectedId !== "new"} placeholder="auto-generated" />
            </div>
          </div>

          <div className={s.field}>
            <span>{tx("کلیدواژه‌ها / برچسب‌ها (با کاما یا ویرگول جدا کنید)", "Tags / Keywords (comma separated)")}</span>
            <input className={s.input} value={tags} onChange={(e) => setTags(e.target.value)} disabled={!canEdit} placeholder="کد اتصال، رمز یک‌بارمصرف، بله، دانلود" />
          </div>

          <div className={s.grid2}>
            <div className={s.toggleRow}>
              <div>
                <b>{tx("فعال در جست‌وجوی هوشمند", "Enabled in RAG")}</b>
              </div>
              <Switch on={enabled} onChange={setEnabled} disabled={!canEdit} label="Enabled" />
            </div>
            <div className={s.toggleRow}>
              <div>
                <b>{tx("همیشه در زمینه پاسخ باشد", "Always Include")}</b>
              </div>
              <Switch on={alwaysInclude} onChange={setAlwaysInclude} disabled={!canEdit} label="Always Include" />
            </div>
          </div>

          <div className={s.field}>
            <span>{tx("متن کامل مقاله (پشتیبانی از Markdown)", "Article Content (Markdown)")}</span>
            <textarea
              required
              rows={13}
              className={`${s.input} ${s.textarea}`}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              disabled={!canEdit}
            />
          </div>

          {canEdit && (
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="submit" className={s.btnPrimary} disabled={saving}>
                <Icon d={I.check} size={15} />
                {saving ? tx("در حال ذخیره…", "Saving…") : tx("ذخیره مقاله", "Save Article")}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
