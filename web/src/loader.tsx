// لودینگ آسان دسک: همان نشان دوپاره‌ای که در برنامهٔ دسکتاپ (AsanLoader / AsanSpinner) و پنل هست.
// در هیچ جای این برنامه چرخندهٔ معمولی به کار نمی‌رود.
const TOP = '472,133 705,366 629,501 458,331 229,560 137,467';
const BOT = '776,443 868,535 533,870 300,636 376,502 546,672';

function Mark() {
  return (
    <svg className="al-svg" viewBox="0 0 1000 1000" aria-hidden="true">
      <g className="al-spin">
        <polygon className="al-top" points={TOP} />
        <polygon className="al-bot" points={BOT} />
      </g>
    </svg>
  );
}

/** لودینگ بزرگ (صفحه یا داخل کارت) */
export function AsanLoader({ label, full, small }: { label: string; full?: boolean; small?: boolean }) {
  return (
    <div className={`al${full ? ' al-full' : ''}${small ? ' al-small' : ''}`} role="status" aria-live="polite" aria-label={label}>
      <div className="al-mark">
        <div className="al-ring" />
        <Mark />
      </div>
      <div className="al-meta">
        <div className="al-label">
          {label}
          <span>.</span>
          <span>.</span>
          <span>.</span>
        </div>
        <div className="al-track">
          <div className="al-bar" />
        </div>
      </div>
    </div>
  );
}

/** نشان کوچک چرخان برای دکمه‌ها و جاهای تنگ */
export function AsanSpinner({ size = 18 }: { size?: number }) {
  return (
    <span className="al-spinner" style={{ width: size, height: size }} role="status" aria-label="loading">
      <Mark />
    </span>
  );
}

/** نوار نامعین باریک */
export function AsanBar() {
  return (
    <div className="al-track al-track-wide">
      <div className="al-bar" />
    </div>
  );
}

/** نشان آسان دسک (مربع سبز با دو شورون سفید) */
export function Logo({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1000 1000" aria-hidden="true" style={{ display: 'block', flex: 'none' }}>
      <rect width="1000" height="1000" rx="220" fill="#26a379" />
      <polygon points="137,467 471,133 705,366 628,501 458,331 229,560" fill="#fff" />
      <polygon points="300,636 376,502 546,671 776,443 868,535 533,869" fill="#fff" />
    </svg>
  );
}

/** نشان سپر سبز با لوگوی سفید آسان دسک در مرکز (صفحهٔ ورود) */
export function ShieldLogo({ size = 84 }: { size?: number }) {
  const height = Math.round((size * 136) / 120);
  return (
    <svg width={size} height={height} viewBox="0 0 120 136" aria-hidden="true" className="shield-logo">
      <defs>
        <linearGradient id="asanShieldGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#31be8c" />
          <stop offset="55%" stopColor="#26a379" />
          <stop offset="100%" stopColor="#187858" />
        </linearGradient>
      </defs>
      <path
        d="M60 7 C62.5 7 104 22 106.5 24.2 C108.5 26 109 28.5 109 32 V61 C109 93 88 116 62.5 129 C60.9 129.8 59.1 129.8 57.5 129 C32 116 11 93 11 61 V32 C11 28.5 11.5 26 13.5 24.2 C16 22 57.5 7 60 7 Z"
        fill="url(#asanShieldGrad)"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="2.5"
      />
      <g transform="translate(60, 65) scale(0.064) translate(-502, -501)">
        <polygon points="137,467 471,133 705,366 628,501 458,331 229,560" fill="#ffffff" />
        <polygon points="300,636 376,502 546,671 776,443 868,535 533,869" fill="#ffffff" />
      </g>
    </svg>
  );
}
