export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
export const fmtClock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour12: false });
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
