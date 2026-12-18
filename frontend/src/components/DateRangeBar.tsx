"use client";

import { useEffect, useRef, useState } from "react";

import { toFa } from "@/lib/fa";
import {
  type DateRange,
  daysInRange,
  defaultDateRange,
  isoToJalali,
  isoToJalaliParts,
  JALALI_MONTHS,
  jalaliMonthFirstWeekday,
  jalaliMonthLength,
  jalaliToGregorian,
  jalaliToIso,
  todayIso,
  toIso,
  WEEKDAYS_SHORT,
} from "@/lib/jalali";

import s from "./DateRangeBar.module.css";

const PRESETS: [number, string][] = [
  [7, "۷ روز اخیر"],
  [30, "۳۰ روز اخیر"],
  [90, "۹۰ روز اخیر"],
  [365, "۱ سال اخیر"],
];

function JalaliCalendar({
  selectedIso,
  range,
  onPick,
}: {
  selectedIso: string;
  range: DateRange;
  onPick: (iso: string) => void;
}) {
  const initial = isoToJalaliParts(selectedIso) ?? isoToJalaliParts(todayIso()) ?? [1405, 9, 1];
  const [jy, setJy] = useState(initial[0]);
  const [jm, setJm] = useState(initial[1]);

  const len = jalaliMonthLength(jy, jm);
  const firstWd = jalaliMonthFirstWeekday(jy, jm);
  const prevMonth = () => (jm === 1 ? (setJy(jy - 1), setJm(12)) : setJm(jm - 1));
  const nextMonth = () => (jm === 12 ? (setJy(jy + 1), setJm(1)) : setJm(jm + 1));

  const cells: (number | null)[] = [...Array<null>(firstWd).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];

  return (
    <div className={s.pop} onMouseDown={(e) => e.stopPropagation()}>
      <div className={s.calHead}>
        <button type="button" className={s.calNav} onClick={prevMonth} title="ماه قبل">‹</button>
        <b>{JALALI_MONTHS[jm - 1]} {toFa(jy)}</b>
        <button type="button" className={s.calNav} onClick={nextMonth} title="ماه بعد">›</button>
      </div>
      <div className={s.calGrid}>
        {WEEKDAYS_SHORT.map((w) => (
          <span key={w} className={s.calWd}>{w}</span>
        ))}
        {cells.map((day, idx) => {
          if (day === null) return <span key={`e-${idx}`} />;
          const [gy, gm, gd] = jalaliToGregorian(jy, jm, day);
          const iso = toIso(gy, gm, gd);
          const isSel = iso === selectedIso;
          const inRange = iso >= range.from && iso <= range.to;
          return (
            <button
              key={day}
              type="button"
              className={`${s.calDay}${isSel ? ` ${s.sel}` : inRange ? ` ${s.inRange}` : ""}`}
              onClick={() => onPick(iso)}
            >
              {toFa(day)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** نوار یکپارچهٔ انتخاب بازهٔ تاریخ شمسی (پیش‌فرض ۷ روز اخیر + امکان انتخاب هر بازهٔ دلخواه از/تا) */
export function DateRangeBar({ value, onChange }: { value: DateRange; onChange: (next: DateRange) => void }) {
  const [fromText, setFromText] = useState(() => isoToJalali(value.from));
  const [toText, setToText] = useState(() => isoToJalali(value.to));
  const [open, setOpen] = useState<null | "from" | "to">(null);
  const [err, setErr] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFromText(isoToJalali(value.from));
    setToText(isoToJalali(value.to));
    setErr("");
  }, [value.from, value.to]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(null);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  const today = todayIso();
  const days = daysInRange(value);
  const activePreset = value.to === today ? PRESETS.find(([d]) => d === days)?.[0] ?? null : null;

  const applyCustom = (fRaw = fromText, tRaw = toText) => {
    const f = jalaliToIso(fRaw);
    const t = jalaliToIso(tRaw);
    if (!f || !t) {
      setErr("قالب تاریخ: مثلاً 1405/09/20");
      return;
    }
    setErr("");
    setOpen(null);
    onChange(f <= t ? { from: f, to: t } : { from: t, to: f });
  };

  const dirty = fromText !== isoToJalali(value.from) || toText !== isoToJalali(value.to);

  return (
    <div className={s.bar} ref={wrapRef}>
      <div className={s.presets} role="group" aria-label="بازهٔ زمانی">
        {PRESETS.map(([d, label]) => (
          <button
            key={d}
            type="button"
            aria-pressed={activePreset === d}
            onClick={() => {
              setOpen(null);
              onChange(defaultDateRange(d));
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <form
        className={s.inputs}
        onSubmit={(e) => {
          e.preventDefault();
          applyCustom();
        }}
      >
        <div className={s.dateWrap}>
          <label htmlFor="dr-from">از</label>
          <input
            id="dr-from"
            dir="ltr"
            className={`mono ${s.input}`}
            value={fromText}
            onFocus={() => setOpen("from")}
            onChange={(e) => setFromText(e.target.value)}
            placeholder="1405/09/20"
            autoComplete="off"
          />
          {open === "from" && (
            <JalaliCalendar
              selectedIso={jalaliToIso(fromText) ?? value.from}
              range={value}
              onPick={(iso) => {
                const j = isoToJalali(iso);
                setFromText(j);
                applyCustom(j, toText);
              }}
            />
          )}
        </div>

        <div className={s.dateWrap}>
          <label htmlFor="dr-to">تا</label>
          <input
            id="dr-to"
            dir="ltr"
            className={`mono ${s.input}`}
            value={toText}
            onFocus={() => setOpen("to")}
            onChange={(e) => setToText(e.target.value)}
            placeholder="1405/09/27"
            autoComplete="off"
          />
          {open === "to" && (
            <JalaliCalendar
              selectedIso={jalaliToIso(toText) ?? value.to}
              range={value}
              onPick={(iso) => {
                const j = isoToJalali(iso);
                setToText(j);
                applyCustom(fromText, j);
              }}
            />
          )}
        </div>

        <button type="submit" className={s.applyBtn} disabled={!dirty && !err}>
          اعمال
        </button>
        {err && <span className={s.err}>{err}</span>}
      </form>

      <span className={s.badge}>
        {toFa(isoToJalali(value.from))} تا {toFa(isoToJalali(value.to))} ({toFa(days)} روز)
      </span>
    </div>
  );
}
