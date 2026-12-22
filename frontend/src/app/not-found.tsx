"use client";

import { ErrorScreen } from "@/components/ErrorScreen";
import { useLang } from "@/lib/i18n";

export default function NotFound() {
  const { tx } = useLang();
  return (
    <ErrorScreen
      code="404"
      title={tx("صفحه پیدا نشد", "Page not found")}
      message={tx("آدرسی که باز کردید وجود ندارد یا جابه‌جا شده است.", "The page you requested does not exist or was moved.")}
      hint={tx("آدرس را بررسی کنید یا به صفحهٔ اصلی برگردید.", "Check the URL or return to the home page.")}
      primary={{ label: tx("بازگشت به خانه", "Back to home"), href: "/" }}
      secondary={{ label: tx("صفحهٔ قبل", "Go back"), onClick: () => history.back() }}
    />
  );
}
