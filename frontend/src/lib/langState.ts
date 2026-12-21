export type Lang = "fa" | "en";

let activeLang: Lang = "fa";

export function getLang(): Lang {
  if (typeof document !== "undefined" && document.documentElement.lang === "en") return "en";
  return activeLang;
}

export function setActiveLang(next: Lang): void {
  activeLang = next;
}
