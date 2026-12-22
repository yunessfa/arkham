import { useEffect, useRef, useState } from "react";
import { api, fa } from "../api";

export const faNum = (n: any) => (n === null || n === undefined || n === "" ? "—" : fa(n));
export const toLatin = (s: string) => String(s ?? "").replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
export const shortDay = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("fa-IR", { month: "short", day: "numeric" });

/** Small icon set for the admin (24px grid, currentColor). */
const P: Record<string, string> = {
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  bag: "M5 8h14l-1 12.2a1 1 0 0 1-1 .8H7a1 1 0 0 1-1-.8zM8.5 8V6.5a3.5 3.5 0 0 1 7 0V8",
  users: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.9-3.4 3.4-5 6.5-5s5.6 1.6 6.5 5M16 4.3a3.5 3.5 0 0 1 0 6.4M18.5 15c1.6.6 2.6 2.2 3 5",
  tag: "M3 12V4h8l10 10-8 8zM7.5 7.5h.01",
  truck: "M3 6h11v10H3zM14 9.5h4l3 3.5v3h-7M7 19a1.8 1.8 0 1 0 0-3.6A1.8 1.8 0 0 0 7 19zM17.5 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z",
  jar: "M8 3h8v3H8zM7 6h10l1 3v10.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19.5V9zM6 11h12",
  folder: "M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z",
  box: "M12 3 20 7.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 16M15.5 9.5h.01",
  pen: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  layout: "M4 4h16v16H4zM4 9h16M9 9v11",
  page: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7",
  chat: "M4 5h16v11H9l-5 4z",
  star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z",
  phone: "M6.6 3.5h2.6l1.4 4-2 1.4a12 12 0 0 0 6.5 6.5l1.4-2 4 1.4v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z",
  card: "M3 6h18v12H3zM3 10h18M7 15h4",
  list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  shield: "M12 3 5 6v5.5c0 4.3 3 7.8 7 9.5 4-1.7 7-5.2 7-9.5V6z",
  ext: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  plus: "M12 5v14M5 12h14",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.8-4.8",
  check: "M5 12.5l4.5 4.5L19 7.5",
  close: "M6 6l12 12M18 6 6 18",
  heading: "M6 4v16M18 4v16M6 12h12",
  quote: "M7 7h4v5H7c0 2.5 1 4 3 4.5M14 7h4v5h-4c0 2.5 1 4 3 4.5",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z",
  minus: "M5 12h14",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  menu: "M4 7h16M4 12h16M4 17h16",
  bee: "M12 8.5a3.5 4.5 0 1 0 0 9 3.5 4.5 0 0 0 0-9zM8.6 11.5h6.8M8.7 14.5h6.6M10 8.7 8 5.5M14 8.7l2-3.2M8.5 10.5C5 9 3 10 3.5 12s3.5 1.5 5 0M15.5 10.5c3.5-1.5 5.5-.5 5 1.5s-3.5 1.5-5 0",
};
export function AIcon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg className="ax-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] || P.grid} />
    </svg>
  );
}

export function Card({ title, sub, actions, children, className = "" }: { title?: React.ReactNode; sub?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={"ax-card " + className}>
      {(title || actions) && (
        <header className="ax-card-head">
          <div>{title && <h3>{title}</h3>}{sub && <p>{sub}</p>}</div>
          {actions && <div className="ax-card-actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, hint, icon, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon: string; tone?: "up" | "down" | "warn" }) {
  return (
    <div className={"ax-kpi" + (tone ? " is-" + tone : "")}>
      <span className="ax-kpi-icon"><AIcon name={icon} /></span>
      <span className="ax-kpi-label">{label}</span>
      <strong className="ax-kpi-value">{value}</strong>
      {hint && <span className="ax-kpi-hint">{hint}</span>}
    </div>
  );
}

export function Field({ label, hint, children, wide }: { label: string; hint?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={"ax-field" + (wide ? " is-wide" : "")}>
      <span className="ax-label">{label}</span>
      {children}
      {hint && <small className="ax-hint">{hint}</small>}
    </label>
  );
}

export function Toggle({ checked, onChange, label, name }: { checked: boolean; onChange?: (v: boolean) => void; label: string; name?: string }) {
  return (
    <label className="ax-toggle">
      <input type="checkbox" role="switch" name={name} checked={checked} onChange={(e) => onChange?.(e.target.checked)} />
      <span className="ax-toggle-track" aria-hidden="true"><i /></span>
      <span>{label}</span>
    </label>
  );
}

export function Badge({ tone = "muted", children }: { tone?: "ok" | "warn" | "bad" | "muted" | "gold"; children: React.ReactNode }) {
  return <span className={"ax-badge is-" + tone}>{children}</span>;
}

/** Transient success/error line under a form. */
export function useNotice() {
  const [n, setN] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (!n?.ok) return; const t = setTimeout(() => setN(null), 4500); return () => clearTimeout(t); }, [n]);
  const view = n && <p className={n.ok ? "ax-ok" : "ax-err"} role={n.ok ? "status" : "alert"}>{n.ok && <AIcon name="check" size={16} />}{n.text}</p>;
  return { ok: (text: string) => setN({ ok: true, text }), err: (text: string) => setN({ ok: false, text }), clear: () => setN(null), view };
}

/**
 * Single-series bar chart (one measure, one axis) with a hover/focus tooltip.
 * Bars are anchored to the baseline, 4px rounded tops, 2px gaps; grid is recessive.
 */
export function BarChart({ data, value, label, format = faNum, height = 190, unit = "" }: { data: any[]; value: (d: any) => number; label: (d: any) => string; format?: (n: number) => string; height?: number; unit?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const max = Math.max(1, ...data.map(value));
  const nice = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); const m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; })();
  const W = 1000, H = height, pad = 6, n = Math.max(1, data.length), slot = W / n, bw = Math.max(2, slot - 2);
  const ticks = [0, 0.5, 1].map((t) => t * nice);
  const step = Math.ceil(n / 8);
  return (
    <div className="ax-chart" ref={box}>
      <div className="ax-chart-y" aria-hidden="true">{ticks.slice().reverse().map((t) => <span key={t}>{format(t)}</span>)}</div>
      <div className="ax-chart-plot" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={"نمودار " + unit}>
          {ticks.map((t) => <line key={t} x1="0" x2={W} y1={H - (t / nice) * (H - pad)} y2={H - (t / nice) * (H - pad)} className="ax-grid" vectorEffect="non-scaling-stroke" />)}
          {data.map((d, i) => {
            const v = value(d), h = v ? Math.max(3, (v / nice) * (H - pad)) : 0, x = W - (i + 1) * slot + 1;
            const r = Math.min(4, bw / 2, h);
            return (
              <g key={i}>
                {h > 0 && <path className={"ax-bar" + (hover === i ? " is-on" : "")} d={`M${x},${H} V${H - h + r} Q${x},${H - h} ${x + r},${H - h} H${x + bw - r} Q${x + bw},${H - h} ${x + bw},${H - h + r} V${H} Z`} />}
                <rect x={W - (i + 1) * slot} y="0" width={slot} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1} />
              </g>
            );
          })}
        </svg>
        {hover !== null && data[hover] && (
          <div className="ax-tip" style={{ right: `calc(${((hover + 0.5) / n) * 100}% - 70px)` }}>
            <b>{format(value(data[hover]))}{unit && " " + unit}</b>
            <span>{label(data[hover])}</span>
          </div>
        )}
        <div className="ax-chart-x" aria-hidden="true">{data.map((d, i) => <span key={i} style={{ width: 100 / n + "%" }}>{i === n - 1 || (i % step === 0 && n - 1 - i >= step) ? label(d) : ""}</span>)}</div>
      </div>
    </div>
  );
}

/** Horizontal ranked bars for "top pages / sources" (magnitude, one hue). */
export function RankList({ items, empty = "هنوز داده‌ای ثبت نشده است." }: { items: { key: string; label?: string; views: number; href?: string }[]; empty?: string }) {
  if (!items.length) return <p className="ax-empty">{empty}</p>;
  const max = Math.max(...items.map((i) => i.views));
  return (
    <ol className="ax-rank">
      {items.map((i) => (
        <li key={i.key}>
          <span className="ax-rank-bar" style={{ width: (i.views / max) * 100 + "%" }} aria-hidden="true" />
          <span className="ax-rank-name" dir={i.label ? "rtl" : "auto"}>{i.label || i.key}{i.label && <small dir="ltr">{i.key}</small>}</span>
          <b>{fa(i.views)}</b>
        </li>
      ))}
    </ol>
  );
}

/** Drag-and-drop / click image picker that uploads through `upload(file)`. */
export function ImageDrop({ onFiles, multiple = true, label = "عکس‌ها را اینجا رها کنید یا کلیک کنید", busy = false }: { onFiles: (f: File[]) => void; multiple?: boolean; label?: string; busy?: boolean }) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      className={"ax-drop" + (over ? " is-over" : "") + (busy ? " is-busy" : "")}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = Array.from(e.dataTransfer.files).filter((x) => x.type.startsWith("image/")); if (f.length) onFiles(multiple ? f : f.slice(0, 1)); }}
      onClick={() => input.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
    >
      <AIcon name="image" size={26} />
      <span>{busy ? "در حال بارگذاری…" : label}</span>
      <small>JPG، PNG یا WEBP تا ۸ مگابایت؛ خودکار فشرده و بهینه می‌شود.</small>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple={multiple} hidden onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ""; if (f.length) onFiles(f); }} />
    </div>
  );
}

export async function uploadMedia(file: File, alt = "") {
  const fd = new FormData();
  fd.append("image", file);
  fd.append("alt", alt);
  return api("admin/media/", "POST", fd) as Promise<{ id: number; url: string; alt: string }>;
}
