"use client";

import { useEffect } from "react";

import { ErrorScreen } from "@/components/ErrorScreen";
import { useLang } from "@/lib/i18n";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const { tx } = useLang();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ErrorScreen
      code="500"
      title={tx("مشکلی در پنل پیش آمد", "Something went wrong")}
      message={tx("این خطا از سمت ماست، نه شما.", "This error occurred on our side.")}
      hint={tx("چند لحظه بعد دوباره امتحان کنید.", "Please try again in a moment.")}
      primary={{ label: tx("تلاش دوباره", "Try again"), onClick: () => retry() }}
      secondary={{ label: tx("بازگشت به خانه", "Back to home"), href: "/" }}
    />
  );
}
