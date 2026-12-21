import "@fontsource/vazirmatn/300.css";
import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/500.css";
import "@fontsource/vazirmatn/600.css";
import "@fontsource/vazirmatn/700.css";
import "@fontsource/vazirmatn/800.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";

import { LangProvider, type Lang } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "آسان‌دسک — داشبورد",
  description: "داشبورد مدیریتی آسان‌دسک",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const jar = await cookies();
  // تم و زبان از cookie خوانده می‌شوند تا صفحه بدون پرش رنگ یا جهت رندر شود
  const theme = jar.get("theme")?.value === "dark" ? "dark" : "light";
  const lang: Lang = jar.get("lang")?.value === "en" ? "en" : "fa";
  return (
    <html lang={lang} dir={lang === "en" ? "ltr" : "rtl"} data-theme={theme}>
      <body>
        <LangProvider initialLang={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}
