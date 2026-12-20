import type { CSSProperties, ReactNode } from "react";

/**
 * آیکون‌های دقیق کلاینت وب آسان‌دسک (برگرفته ۱:۱ از web/src/icons.tsx و web/src/loader.tsx)
 * به‌همراه آیکون‌های نوار ابزار جایگاه‌های تبلیغاتی.
 */
const PATHS: Record<string, ReactNode> = {
  shield: <path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3z" />,
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" />
      <path d="M20 20v-4h-4" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="11" height="12" rx="2" />
      <path d="M5 16V6a2 2 0 0 1 2-2h8" />
    </>
  ),
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M9 20h6M12 16v4" />
    </>
  ),
  file: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z" />
      <path d="M14 3v5h5" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7" />
      <path d="M18 14a6.5 6.5 0 0 1 3.5 6" />
    </>
  ),
  chevronDown: <path d="M6 9l6 6 6-6" />,
  more: (
    <>
      <circle cx="5" cy="12" r="1.3" fill="currentColor" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
      <circle cx="19" cy="12" r="1.3" fill="currentColor" />
    </>
  ),
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8L12 3.5z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  contrast: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path fill="currentColor" stroke="none" d="M12 3.5a8.5 8.5 0 0 0 0 17V3.5z" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  download: (
    <>
      <path d="M12 4v11M7 10.5l5 5 5-5" />
      <path d="M5 20h14" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M4 4l16 16" />
      <path d="M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.7 3.5M6.6 6.9C4 8.6 2.5 12 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 4.3-1" />
    </>
  ),
  wifi: (
    <>
      <path d="M2.5 9a14 14 0 0 1 19 0" />
      <path d="M5.5 12.5a9.5 9.5 0 0 1 13 0" />
      <path d="M8.6 15.9a5 5 0 0 1 6.8 0" />
      <path d="M12 19.5v.01" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5.5M12 7.5v.01" />
    </>
  ),
  note: (
    <>
      <path d="M5 4h14a1 1 0 0 1 1 1v9.5L14.5 20H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
      <path d="M14 20v-5a1 1 0 0 1 1-1h5" />
      <path d="M8 9h8M8 13h4" />
    </>
  ),
  noteFilled: (
    <>
      <path fill="currentColor" fillOpacity="0.18" d="M5 4h14a1 1 0 0 1 1 1v9.5L14.5 20H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
      <path d="M14 20v-5a1 1 0 0 1 1-1h5" />
      <path d="M8 9h8M8 13h4" />
    </>
  ),
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />,
  analytics: (
    <>
      <path d="M5 19V11" />
      <path d="M10 19V6" />
      <path d="M15 19v-8" />
      <path d="M20 19v-5" />
    </>
  ),
  trash: <path d="M5 7h14M9 7V4.5h6V7M7 7l1 13h8l1-13" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  modal: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18" />
      <rect x="7" y="12" width="10" height="5" rx="1" />
    </>
  ),
  rocket: (
    <>
      <path d="M5 19c1.5-1.5 2-4 2-4l7-7c2-2 5-3 6-3 0 1-1 4-3 6l-7 7s-2.5.5-4 2z" />
      <path d="M9 11l4 4" />
      <path d="M4.5 14.5L7 12M9.5 19.5L12 17" />
    </>
  ),
  cloudUp: (
    <>
      <path d="M7 18h10a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.2 8.5 3.5 3.5 0 0 0 7 18z" />
      <path d="M12 15v-4M10 13l2-2 2 2" />
    </>
  ),
  megaphone: (
    <>
      <path d="M4 11v2a1 1 0 0 0 1 1h2l6 4V6l-6 4H5a1 1 0 0 0-1 1z" />
      <path d="M16 9a4 4 0 0 1 0 6" />
      <path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  windows: (
    <path
      fill="currentColor"
      stroke="none"
      d="M3 5.5l7.5-1v7H3v-6zM11.5 4.3L21 3v8.5h-9.5V4.3zM3 12.5h7.5v7L3 18.5v-6zM11.5 12.5H21V21l-9.5-1.3v-7.2z"
    />
  ),
};

export function WebIcon({
  name,
  size = 18,
  style,
  className,
}: {
  name: keyof typeof PATHS;
  size?: number;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      className={className}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

/** لوگوی رسمی آسان دسک — مطابق web/src/loader.tsx */
export function WebLogo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1000 1000" aria-hidden="true" style={{ display: "block", flex: "none" }}>
      <rect width="1000" height="1000" rx="220" fill="#26a379" />
      <polygon points="137,467 471,133 705,366 628,501 458,331 229,560" fill="#fff" />
      <polygon points="300,636 376,502 546,671 776,443 868,535 533,869" fill="#fff" />
    </svg>
  );
}
