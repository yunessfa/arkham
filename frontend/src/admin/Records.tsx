import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { api, date, day, fa, money, rows, statuses } from "../api";
import { useData } from "../appContext";
import { AIcon, Badge, Card, Field, Toggle, toLatin, useNotice } from "./ui";

/* Everyday admin screens: plain Persian forms, no ids, JSON or raw field names. */

const num = (v: string) => Number(toLatin(v).replace(/[^\d.-]/g, "")) || 0;
export const faText = (v: any) => String(v ?? "").replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);

export function EmptyNote({ icon = "box", title, text }: { icon?: string; title: string; text?: string }) {
  return <div className="ax-none"><span><AIcon name={icon} size={26} /></span><b>{title}</b>{text && <p>{text}</p>}</div>;
}

function State({ src, children }: { src: { data: any; error: string }; children: (d: any) => ReactNode }) {
  if (src.error) return <p className="ax-err" role="alert">{src.error}</p>;
  if (src.data === null) return <div className="ax-skeleton" role="status" aria-label="در حال بارگذاری" />;
  return <>{children(src.data)}</>;
}

function Pager({ d, page, setPage }: { d: any; page: number; setPage: (n: number) => void }) {
  if (!d?.next && !d?.previous) return null;
  return (
    <div className="ax-pager">
      <button disabled={!d.previous} onClick={() => setPage(page - 1)}>قبلی</button>
      <span>صفحهٔ {fa(page)}</span>
      <button disabled={!d.next} onClick={() => setPage(page + 1)}>بعدی</button>
    </div>
  );
}

/** Side panel for details and forms. Esc or the backdrop closes it. */
function Sheet({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { removeEventListener("keydown", key); document.body.style.overflow = ""; back?.focus?.(); };
  }, []);
  return (
    <div className="ax-sheet-layer">
      <div className="ax-scrim" onClick={onClose} />
      <div className="ax-sheet" role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined} tabIndex={-1} ref={box}>
        <div className="ax-sheet-head"><h2>{title}</h2><button className="ax-icon-btn" onClick={onClose} aria-label="بستن"><AIcon name="close" /></button></div>
        <div className="ax-sheet-body">{children}</div>
      </div>
    </div>
  );
}

/** Saves a form, shows the result, and calls done() only when the server accepted it. */
function useSave(done?: () => void) {
  const [busy, setBusy] = useState(false);
  const n = useNotice();
  const run = async (fn: () => Promise<any>, ok = "ذخیره شد.") => {
    n.clear(); setBusy(true);
    try { await fn(); n.ok(ok); done?.(); return true; } catch (e: any) { n.err(e.message); return false; } finally { setBusy(false); }
  };
  return { busy, run, n };
}

function Row({ title, sub, badges, value, onClick, actions, image }: { title: ReactNode; sub?: ReactNode; badges?: ReactNode; value?: ReactNode; onClick?: () => void; actions?: ReactNode; image?: string }) {
  return (
    <li className="ax-row">
      {image && <img src={image} alt="" loading="lazy" />}
      <div className="ax-row-main"><b>{title}</b>{sub && <small>{sub}</small>}</div>
      {badges && <div className="ax-row-badges">{badges}</div>}
      {value && <b className="ax-row-value">{value}</b>}
      <div className="ax-row-actions">{actions}{onClick && <button onClick={onClick}><AIcon name="pen" size={15} />ویرایش</button>}</div>
    </li>
  );
}

/* ----------------------------------------------------------------- orders */
export const TONE: Record<string, "ok" | "warn" | "bad" | "muted" | "gold"> = { pending: "warn", paid: "gold", processing: "gold", shipped: "ok", delivered: "ok", cancelled: "muted", review: "bad" };
const PAY: Record<string, string> = { new: "شروع نشده", requesting: "در حال اتصال به بانک", pending: "در انتظار بانک", succeeded: "پرداخت موفق", failed: "ناموفق", unknown: "نامشخص؛ نیاز به بررسی" };
/** The bank state is worth a second badge only when the order status does not already say it. */
const payNote = (o: any) => (o.status !== "review" && ["requesting", "pending", "failed", "unknown"].includes(o.payment_state) ? <Badge>{PAY[o.payment_state]}</Badge> : null);
const NEXT: Record<string, [string, string]> = { paid: ["processing", "شروع آماده‌سازی"], processing: ["shipped", "ثبت ارسال"], shipped: ["delivered", "ثبت تحویل"] };

export function OrdersManager() {
  const asked = useSearchParams()[0].get("status") || ""; // the dashboard links straight to one status
  const [st, setSt] = useState(statuses[asked] ? asked : ""), [q, setQ] = useState(""), [page, setPage] = useState(1), [open, setOpen] = useState<any>(null);
  const src = useData("admin/orders/?status=" + st + "&q=" + encodeURIComponent(toLatin(q).trim()) + "&page=" + page);
  return (
    <div className="ax-stack">
      <div className="ax-toolbar">
        <div className="ax-search"><AIcon name="search" size={18} /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="موبایل مشتری یا شمارهٔ کامل سفارش" aria-label="جست‌وجوی سفارش" /></div>
      </div>
      <div className="ax-seg" role="group" aria-label="وضعیت سفارش">
        {[["", "همه"], ...Object.entries(statuses)].map(([k, v]: any) => <button key={k} aria-pressed={st === k} onClick={() => { setSt(k); setPage(1); }}>{v}</button>)}
      </div>
      <State src={src}>
        {(d) => !rows(d).length ? <EmptyNote icon="bag" title="سفارشی پیدا نشد" text={st || q ? "فیلتر یا جست‌وجو را تغییر دهید." : "سفارش‌های مشتری‌ها اینجا نشان داده می‌شود."} /> : (
          <>
            <ul className="ax-rows is-orders">
              {rows(d).map((o: any) => (
                <Row key={o.id} title={o.address?.recipient || "بدون نام"} sub={<>{date(o.created_at)}{o.address?.city ? " · " + o.address.city : ""}</>} value={money(o.total)}
                  badges={<><Badge tone={TONE[o.status]}>{statuses[o.status]}</Badge>{payNote(o)}</>}
                  actions={<button onClick={() => setOpen(o)}><AIcon name="eye" size={15} />جزئیات</button>} />
              ))}
            </ul>
            <Pager d={d} page={page} setPage={setPage} />
          </>
        )}
      </State>
      {open && <OrderSheet o={open} onClose={() => setOpen(null)} onSaved={(o) => { setOpen(o); src.reload(); }} />}
    </div>
  );
}

function OrderSheet({ o, onClose, onSaved }: { o: any; onClose: () => void; onSaved: (o: any) => void }) {
  const [tracking, setTracking] = useState(o.tracking_code || ""), [note, setNote] = useState("");
  const { busy, run, n } = useSave();
  const a = o.address || {}, next = NEXT[o.status];
  return (
    <Sheet title="جزئیات سفارش" onClose={onClose}>
      <div className="ax-row-badges"><Badge tone={TONE[o.status]}>{statuses[o.status]}</Badge><Badge>{PAY[o.payment_state] || o.payment_state}</Badge></div>
      <dl className="ax-facts">
        <div><dt>گیرنده</dt><dd>{a.recipient}</dd></div>
        <div><dt>موبایل</dt><dd><a href={"tel:" + a.phone} dir="ltr">{faText(a.phone)}</a></dd></div>
        <div><dt>نشانی</dt><dd>{[a.province, a.city, a.street].filter(Boolean).join("، ")}</dd></div>
        <div><dt>کد پستی</dt><dd dir="ltr">{faText(a.postal_code)}</dd></div>
        <div><dt>روش ارسال</dt><dd>{o.shipping_name}</dd></div>
        {o.tracking_code && <div><dt>کد رهگیری</dt><dd dir="ltr">{o.tracking_code}</dd></div>}
        <div><dt>شمارهٔ سفارش</dt><dd dir="ltr" className="ax-mono">{o.id}</dd></div>
      </dl>
      <ul className="ax-rows is-flat">
        {o.items.map((i: any, k: number) => <Row key={k} title={i.name} sub={fa(i.weight_g) + " گرم × " + fa(i.quantity) + " عدد"} badges={<b>{money(i.line_total)}</b>} />)}
      </ul>
      <dl className="ax-facts">
        {Number(o.discount) > 0 && <div><dt>تخفیف</dt><dd>{money(o.discount)}</dd></div>}
        <div><dt>هزینهٔ ارسال</dt><dd>{money(o.shipping)}</dd></div>
        <div><dt>مبلغ نهایی</dt><dd><b>{money(o.total)}</b></dd></div>
      </dl>
      {next ? (
        <form className="ax-form" onSubmit={(e) => { e.preventDefault(); run(async () => onSaved(await api("admin/orders/" + o.id + "/transition/", "POST", { status: next[0], tracking_code: tracking.trim(), note: note.trim() })), "وضعیت سفارش به‌روز شد."); }}>
          <fieldset disabled={busy}>
            {next[0] === "shipped" && <Field label="کد رهگیری پستی" hint="مشتری این کد را در صفحهٔ سفارش می‌بیند."><input dir="ltr" required value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={120} /></Field>}
            <Field label="یادداشت داخلی (اختیاری)" hint="فقط مدیرها می‌بینند."><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={5000} /></Field>
            <button className="gold wide">{busy ? "در حال ثبت…" : next[1]}</button>
          </fieldset>
        </form>
      ) : o.status === "review" ? <p className="ax-warn">پرداخت این سفارش دیر تأیید شده است. پیش از ارسال یا برگشت پول، تراکنش را در پنل سپ بررسی کنید.</p> : null}
      {n.view}
      <a className="ax-link" href={"/api/v1/admin/orders/" + o.id + "/invoice/"} target="_blank" rel="noreferrer"><AIcon name="page" size={16} />صورتحساب</a>
    </Sheet>
  );
}

/* -------------------------------------------------------------- customers */
export function CustomersList() {
  const [q, setQ] = useState("");
  const src = useData("admin/customers/?q=" + encodeURIComponent(toLatin(q).trim()));
  return (
    <div className="ax-stack">
      <div className="ax-search"><AIcon name="search" size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="شمارهٔ موبایل یا نام کاربری" aria-label="جست‌وجوی مشتری" /></div>
      <State src={src}>
        {(d) => !rows(d).length ? <EmptyNote icon="users" title="مشتری‌ای پیدا نشد" /> : (
          <ul className="ax-rows">
            {rows(d).map((u: any) => (
              <Row key={u.id} title={u.first_name || "بدون نام"} sub={<><span dir="ltr">{/^\d+$/.test(u.username) ? faText(u.username) : u.username}</span>{u.email ? " · " + u.email : ""} · عضویت: {day(u.date_joined)}</>} badges={!u.is_active && <Badge tone="bad">غیرفعال</Badge>} />
            ))}
          </ul>
        )}
      </State>
    </div>
  );
}

/* ---------------------------------------------------------------- coupons */
const local = (v?: string) => { const d = v ? new Date(v) : new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

export function CouponsManager() {
  const [page, setPage] = useState(1), [edit, setEdit] = useState<any>(null);
  const src = useData("admin/coupons/?page=" + page);
  const state = (c: any) => (!c.active ? ["خاموش", "muted"] : new Date(c.ends_at) < new Date() ? ["تمام‌شده", "bad"] : new Date(c.starts_at) > new Date() ? ["شروع نشده", "warn"] : ["فعال", "ok"]) as [string, any];
  return (
    <div className="ax-stack">
      <div className="ax-toolbar"><button className="gold ax-push" onClick={() => setEdit({})}><AIcon name="plus" size={18} />کد تخفیف جدید</button></div>
      <State src={src}>
        {(d) => !rows(d).length ? <EmptyNote icon="tag" title="هنوز کد تخفیفی نساخته‌اید" text="مثلاً برای مشتری‌های اینستاگرام یک کد ۱۰ درصدی بسازید." /> : (
          <>
            <ul className="ax-rows">
              {rows(d).map((c: any) => (
                <Row key={c.id} title={<span dir="ltr">{c.code}</span>} onClick={() => setEdit(c)}
                  sub={<>{c.kind === "percent" ? fa(c.value) + "٪ تخفیف" : money(c.value) + " تخفیف"}{Number(c.minimum) > 0 && " · خرید بالای " + money(c.minimum)} · تا {day(c.ends_at)}</>}
                  badges={<Badge tone={state(c)[1]}>{state(c)[0]}</Badge>} />
              ))}
            </ul>
            <Pager d={d} page={page} setPage={setPage} />
          </>
        )}
      </State>
      {edit && <CouponSheet c={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); src.reload(); }} />}
    </div>
  );
}

function CouponSheet({ c, onClose, onSaved }: { c: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>({ code: c.code || "", kind: c.kind || "percent", value: c.value ? String(Number(c.value)) : "", minimum: String(Number(c.minimum || 0)), starts_at: local(c.starts_at), ends_at: c.ends_at ? local(c.ends_at) : local(new Date(Date.now() + 30 * 86400000).toISOString()), usage_limit: String(c.usage_limit ?? 100), per_user_limit: String(c.per_user_limit ?? 1), active: c.active ?? true });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const { busy, run, n } = useSave(onSaved);
  return (
    <Sheet title={c.id ? "ویرایش کد تخفیف" : "کد تخفیف جدید"} onClose={onClose}>
      <form className="ax-form" onSubmit={(e) => { e.preventDefault(); run(() => api("admin/coupons/" + (c.id ? c.id + "/" : ""), c.id ? "PATCH" : "POST", { ...f, code: toLatin(f.code).trim(), value: num(f.value), minimum: num(f.minimum), usage_limit: num(f.usage_limit), per_user_limit: num(f.per_user_limit), starts_at: new Date(f.starts_at).toISOString(), ends_at: new Date(f.ends_at).toISOString() })); }}>
        <fieldset disabled={busy}>
          <Field label="کد" hint="مشتری همین را در تسویه‌حساب می‌نویسد؛ مثلاً ARKAM10."><input dir="ltr" required maxLength={40} value={f.code} onChange={set("code")} /></Field>
          <div className="ax-two">
            <Field label="نوع تخفیف"><select value={f.kind} onChange={set("kind")}><option value="percent">درصدی</option><option value="fixed">مبلغ ثابت</option></select></Field>
            <Field label={f.kind === "percent" ? "درصد تخفیف" : "مبلغ تخفیف (تومان)"}><input inputMode="numeric" required value={f.value} onChange={set("value")} /></Field>
            <Field label="حداقل خرید (تومان)" hint="صفر یعنی بدون حداقل"><input inputMode="numeric" value={f.minimum} onChange={set("minimum")} /></Field>
            <Field label="تعداد کل استفاده"><input inputMode="numeric" required value={f.usage_limit} onChange={set("usage_limit")} /></Field>
            <Field label="استفادهٔ هر مشتری"><input inputMode="numeric" required value={f.per_user_limit} onChange={set("per_user_limit")} /></Field>
            <span />
            <Field label="شروع" hint={f.starts_at && date(f.starts_at)}><input type="datetime-local" dir="ltr" required value={f.starts_at} onChange={set("starts_at")} /></Field>
            <Field label="پایان" hint={f.ends_at && date(f.ends_at)}><input type="datetime-local" dir="ltr" required value={f.ends_at} onChange={set("ends_at")} /></Field>
          </div>
          <Toggle label="این کد فعال باشد" checked={f.active} onChange={(v) => setF({ ...f, active: v })} />
          <button className="gold wide">{busy ? "در حال ذخیره…" : "ذخیره"}</button>
        </fieldset>
      </form>
      {n.view}
    </Sheet>
  );
}

/* --------------------------------------------------------------- shipping */
export function ShippingManager() {
  const [edit, setEdit] = useState<any>(null);
  const src = useData("admin/shipping/");
  return (
    <div className="ax-stack">
      <div className="ax-toolbar"><button className="gold ax-push" onClick={() => setEdit({})}><AIcon name="plus" size={18} />روش ارسال جدید</button></div>
      <State src={src}>
        {(d) => !rows(d).length ? <EmptyNote icon="truck" title="هنوز روش ارسالی ثبت نشده است" /> : (
          <ul className="ax-rows">
            {rows(d).map((s: any) => <Row key={s.id} title={s.name} sub={(s.tariff && Object.keys(s.tariff).length ? "خودکار بر اساس مقصد و وزن" : money(s.cost)) + (s.cities?.length ? " · فقط " + s.cities.join("، ") : "") + " · " + (s.provinces?.length ? "فقط " + fa(s.provinces.length) + " استان" : "همهٔ استان‌ها")} badges={<Badge tone={s.active ? "ok" : "muted"}>{s.active ? "فعال" : "خاموش"}</Badge>} onClick={() => setEdit(s)} />)}
          </ul>
        )}
      </State>
      {edit && <ShippingSheet s={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); src.reload(); }} />}
    </div>
  );
}

const ZONES: [string, string][] = [["city", "داخل شهر (شهرهای محلی)"], ["province", "داخل استان"], ["near", "استان‌های همسایه"], ["far", "سایر استان‌ها"]];
const TARIFF0 = { origin_city: "فریمان", origin_province: "خراسان رضوی", local_cities: ["فرهادگرد", "فریمان"], near_provinces: ["خراسان شمالی", "خراسان جنوبی", "سمنان"], packed_g: { "500": 1000, "1000": 1700 }, box_g: 300, packaging: 0, per_jar: 0, round_to: 1000, free_over: 0, zones: { city: { base: 0, per_kg: 0 }, province: { base: 0, per_kg: 0 }, near: { base: 0, per_kg: 0 }, far: { base: 0, per_kg: 0 } } };

function tariffPrice(t: any, zone: string, jars: number, w: number) {
  const grams = (Number(t.box_g) || 0) + (Number(t.packed_g?.[String(w)]) || w * 1.6) * jars;
  const kg = Math.max(1, Math.ceil(grams / 1000)), z = t.zones?.[zone] || {};
  const raw = (Number(z.base) || 0) + (Number(z.per_kg) || 0) * (kg - 1) + (Number(t.packaging) || 0) + (Number(t.per_jar) || 0) * jars;
  const step = Math.max(1, Number(t.round_to) || 1);
  return { kg, cost: Math.ceil(raw / step) * step };
}

function ShippingSheet({ s, onClose, onSaved }: { s: any; onClose: () => void; onSaved: () => void }) {
  const all = useData("provinces/");
  const names: string[] = Array.isArray(all.data) ? all.data.map((p: any) => (typeof p === "string" ? p : p.name)) : Object.keys(all.data || {});
  const [f, setF] = useState<any>({ name: s.name || "", cost: String(Number(s.cost || 0)), active: s.active ?? true, provinces: s.provinces || [], cities: (s.cities || []).join("، ") });
  const [limited, setLimited] = useState(!!s.provinces?.length);
  const [auto, setAuto] = useState(!!(s.tariff && Object.keys(s.tariff).length));
  const [t, setT] = useState<any>(s.tariff && Object.keys(s.tariff).length ? s.tariff : TARIFF0);
  const { busy, run, n } = useSave(onSaved);
  const flip = (p: string) => setF({ ...f, provinces: f.provinces.includes(p) ? f.provinces.filter((x: string) => x !== p) : [...f.provinces, p] });
  const flipNear = (p: string) => setT({ ...t, near_provinces: t.near_provinces.includes(p) ? t.near_provinces.filter((x: string) => x !== p) : [...t.near_provinces, p] });
  const setZ = (z: string, k: string, v: string) => setT({ ...t, zones: { ...t.zones, [z]: { ...t.zones[z], [k]: num(v) } } });
  const setN = (k: string) => (e: any) => setT({ ...t, [k]: num(e.target.value) });
  const list = (v: string) => v.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
  return (
    <Sheet title={s.id ? "ویرایش روش ارسال" : "روش ارسال جدید"} onClose={onClose}>
      <form className="ax-form" onSubmit={(e) => {
        e.preventDefault();
        if (limited && !f.provinces.length) { n.err("حداقل یک استان را انتخاب کنید."); return; }
        run(() => api("admin/shipping/" + (s.id ? s.id + "/" : ""), s.id ? "PATCH" : "POST", { name: f.name, active: f.active, cost: num(f.cost), provinces: limited ? f.provinces : [], cities: list(f.cities), tariff: auto ? t : {} }));
      }}>
        <fieldset disabled={busy}>
          <Field label="نام"><input required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="مثلاً: تیپاکس" /></Field>
          <Toggle label="هزینه خودکار، بر اساس مقصد و وزن بسته" checked={auto} onChange={setAuto} />
          {!auto && <Field label="هزینهٔ ثابت (تومان)" hint={money(num(f.cost))}><input inputMode="numeric" required value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} /></Field>}
          {auto && (
            <div className="ax-tariff">
              <p className="ax-hint">قیمت‌ها به تومان. «کیلوی اول» هزینهٔ بسته تا ۱ کیلو است و «هر کیلوی بیشتر» برای هر کیلوی اضافه جمع می‌شود.</p>
              {ZONES.map(([z, label]) => (
                <div className="ax-two" key={z}>
                  <Field label={label + " — کیلوی اول"} hint={money(t.zones[z]?.base || 0)}><input inputMode="numeric" value={String(t.zones[z]?.base ?? 0)} onChange={(e) => setZ(z, "base", e.target.value)} /></Field>
                  <Field label="هر کیلوی بیشتر" hint={money(t.zones[z]?.per_kg || 0)}><input inputMode="numeric" value={String(t.zones[z]?.per_kg ?? 0)} onChange={(e) => setZ(z, "per_kg", e.target.value)} /></Field>
                </div>
              ))}
              <div className="ax-two">
                <Field label="وزن بستهٔ شیشهٔ نیم‌کیلویی (گرم)" hint="عسل + شیشه + بسته‌بندی"><input inputMode="numeric" value={String(t.packed_g?.["500"] ?? 1000)} onChange={(e) => setT({ ...t, packed_g: { ...t.packed_g, "500": num(e.target.value) } })} /></Field>
                <Field label="وزن بستهٔ شیشهٔ یک‌کیلویی (گرم)"><input inputMode="numeric" value={String(t.packed_g?.["1000"] ?? 1700)} onChange={(e) => setT({ ...t, packed_g: { ...t.packed_g, "1000": num(e.target.value) } })} /></Field>
                <Field label="وزن کارتن و پرکننده (گرم)"><input inputMode="numeric" value={String(t.box_g ?? 0)} onChange={setN("box_g")} /></Field>
                <Field label="هزینهٔ بسته‌بندی هر سفارش (تومان)" hint={money(t.packaging || 0)}><input inputMode="numeric" value={String(t.packaging ?? 0)} onChange={setN("packaging")} /></Field>
                <Field label="هزینهٔ بسته‌بندی هر شیشه (تومان)" hint={money(t.per_jar || 0)}><input inputMode="numeric" value={String(t.per_jar ?? 0)} onChange={setN("per_jar")} /></Field>
                <Field label="ارسال رایگان از مبلغ خرید (تومان)" hint={t.free_over ? "از " + money(t.free_over) + " به بالا رایگان" : "۰ یعنی خاموش"}><input inputMode="numeric" value={String(t.free_over ?? 0)} onChange={setN("free_over")} /></Field>
              </div>
              <Field label="شهرهای محلی (منطقهٔ «داخل شهر»)" hint="با «،» جدا کنید"><input value={(t.local_cities || []).join("، ")} onChange={(e) => setT({ ...t, local_cities: list(e.target.value) })} /></Field>
              <p className="ax-hint">استان‌های همسایه:</p>
              <div className="ax-chips">{names.filter((p) => p !== t.origin_province).map((p) => <button type="button" key={p} aria-pressed={(t.near_provinces || []).includes(p)} onClick={() => flipNear(p)}>{p}</button>)}</div>
              <table className="ax-table ax-costs">
                <caption>پیش‌نمایش هزینه (شیشهٔ یک‌کیلویی)</caption>
                <thead><tr><th>مقصد</th><th>۱ شیشه</th><th>۲ شیشه</th><th>۴ شیشه</th></tr></thead>
                <tbody>{ZONES.map(([z, label]) => <tr key={z}><th>{label}</th>{[1, 2, 4].map((j) => { const r = tariffPrice(t, z, j, 1000); return <td key={j}>{money(r.cost)}<small> · {fa(r.kg)} کیلو</small></td>; })}</tr>)}</tbody>
              </table>
            </div>
          )}
          <Toggle label="فعال باشد" checked={f.active} onChange={(v) => setF({ ...f, active: v })} />
          <Toggle label="فقط برای بعضی استان‌ها" checked={limited} onChange={setLimited} />
          {limited && <div className="ax-chips">{names.map((p) => <button type="button" key={p} aria-pressed={f.provinces.includes(p)} onClick={() => flip(p)}>{p}</button>)}</div>}
          <Field label="فقط برای این شهرها (اختیاری)" hint="مثلاً برای پیک محلی؛ با «،» جدا کنید. خالی یعنی همهٔ شهرها."><input value={f.cities} onChange={(e) => setF({ ...f, cities: e.target.value })} placeholder="مشهد، فریمان، فرهادگرد" /></Field>
          <button className="gold wide">{busy ? "در حال ذخیره…" : "ذخیره"}</button>
        </fieldset>
      </form>
      {n.view}
    </Sheet>
  );
}

/* ------------------------------------------------------------- categories */
export function CategoriesManager() {
  const [edit, setEdit] = useState<any>(null), [hidden, setHidden] = useState(false);
  const src = useData("admin/categories/");
  return (
    <div className="ax-stack">
      <div className="ax-toolbar">
        <Toggle label="دسته‌های خاموش را هم نشان بده" checked={hidden} onChange={setHidden} />
        <button className="gold ax-push" onClick={() => setEdit({})}><AIcon name="plus" size={18} />دستهٔ جدید</button>
      </div>
      <State src={src}>
        {(d) => {
          const list = rows(d).filter((c: any) => hidden || c.active);
          return !list.length ? <EmptyNote icon="folder" title="دسته‌ای وجود ندارد" /> : (
            <ul className="ax-rows">{list.map((c: any) => <Row key={c.id} title={c.name} sub={<span className="ax-clamp">{c.description}</span>} badges={<Badge tone={c.active ? "ok" : "muted"}>{c.active ? "روی سایت" : "خاموش"}</Badge>} onClick={() => setEdit(c)} />)}</ul>
          );
        }}
      </State>
      {edit && <CategorySheet c={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); src.reload(); }} />}
    </div>
  );
}

function CategorySheet({ c, onClose, onSaved }: { c: any; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<any>({ name: c.name || "", slug: c.slug || "", description: c.description || "", active: c.active ?? true });
  const { busy, run, n } = useSave(onSaved);
  return (
    <Sheet title={c.id ? "ویرایش دسته" : "دستهٔ جدید"} onClose={onClose}>
      <form className="ax-form" onSubmit={(e) => { e.preventDefault(); const { slug, ...rest } = f; run(() => api("admin/categories/" + (c.id ? c.id + "/" : ""), c.id ? "PATCH" : "POST", c.id ? rest : { ...rest, slug })); }}>
        <fieldset disabled={busy}>
          <Field label="نام"><input required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="توضیحات" hint="پاراگراف اول در صفحهٔ اول و بالای صفحهٔ دسته دیده می‌شود. پاراگراف‌های بعدی (با یک خط خالی جدا کنید) پایین صفحهٔ دسته می‌آیند."><textarea rows={7} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          {!c.id && <Field label="آدرس انگلیسی" hint="فقط حروف کوچک انگلیسی، عدد و خط تیره؛ بعداً عوض نمی‌شود تا لینک‌ها خراب نشوند."><input dir="ltr" required pattern="[a-z0-9\-]+" maxLength={50} value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} placeholder="spring-honey" /></Field>}
          <Toggle label="روی سایت نشان داده شود" checked={f.active} onChange={(v) => setF({ ...f, active: v })} />
          <button className="gold wide">{busy ? "در حال ذخیره…" : "ذخیره"}</button>
        </fieldset>
      </form>
      {n.view}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ stock */
export function StockManager() {
  const src = useData("admin/catalog/");
  const [q, setQ] = useState(""), [only, setOnly] = useState("all"), [edit, setEdit] = useState<any>(null);
  return (
    <div className="ax-stack">
      <div className="ax-toolbar">
        <div className="ax-search"><AIcon name="search" size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="نام عسل" aria-label="جست‌وجوی عسل" /></div>
        <div className="ax-seg" role="group" aria-label="فیلتر موجودی">{[["all", "همه"], ["low", "رو به اتمام"], ["out", "ناموجود"]].map(([k, l]) => <button key={k} aria-pressed={only === k} onClick={() => setOnly(k)}>{l}</button>)}</div>
      </div>
      <State src={src}>
        {(d) => {
          const list = rows(d).filter((p: any) => p.active && p.name.includes(q.trim())).flatMap((p: any) => p.variants.filter((v: any) => v.active).sort((a: any, b: any) => a.weight_g - b.weight_g).map((v: any) => ({ ...v, product: p.name, free: v.stock - v.reserved })))
            .filter((v: any) => (only === "low" ? v.free > 0 && v.free <= 5 : only === "out" ? v.free <= 0 : true));
          return !list.length ? <EmptyNote title="موردی پیدا نشد" /> : (
            <div className="ax-table-wrap"><table className="ax-table ax-stock">
              <thead><tr><th>عسل</th><th>وزن</th><th>قیمت</th><th>آمادهٔ فروش</th><th>رزروشده</th><th><span className="visually-hidden">عملیات</span></th></tr></thead>
              <tbody>{list.map((v: any, i: number) => (
                <tr key={v.id} className={list[i - 1]?.product === v.product ? "is-same" : ""}><td><b>{v.product}</b></td><td>{fa(v.weight_g)} گرم</td><td>{money(v.sale_price ?? v.price)}</td><td><Badge tone={v.free <= 0 ? "bad" : v.free <= 5 ? "warn" : "ok"}>{fa(v.free)}</Badge></td><td>{fa(v.reserved)}</td><td><button onClick={() => setEdit(v)}>تغییر<span className="ax-wide-only"> موجودی</span></button></td></tr>
              ))}</tbody>
            </table></div>
          );
        }}
      </State>
      {edit && <StockSheet v={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); src.reload(); }} />}
    </div>
  );
}

function StockSheet({ v, onClose, onSaved }: { v: any; onClose: () => void; onSaved: () => void }) {
  const [target, setTarget] = useState(String(v.stock)), [reason, setReason] = useState("شمارش انبار");
  const { busy, run, n } = useSave(onSaved);
  const delta = num(target) - v.stock;
  return (
    <Sheet title={v.product + " · " + fa(v.weight_g) + " گرم"} onClose={onClose}>
      <form className="ax-form" onSubmit={(e) => { e.preventDefault(); run(() => api("admin/stock/" + v.id + "/", "POST", { delta, reason })); }}>
        <fieldset disabled={busy}>
          <Field label="تعداد واقعی در انبار" hint={"الان " + fa(v.stock) + " عدد ثبت شده" + (v.reserved ? "، که " + fa(v.reserved) + " عددش برای سفارش‌ها رزرو است" : "") + "."}><input inputMode="numeric" required value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
          <Field label="دلیل"><input required minLength={3} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <button className="gold wide" disabled={!delta}>{busy ? "در حال ثبت…" : !delta ? "تعداد تغییری نکرده" : delta > 0 ? "اضافه کردن " + fa(delta) + " عدد" : "کم کردن " + fa(-delta) + " عدد"}</button>
        </fieldset>
      </form>
      {n.view}
    </Sheet>
  );
}

/* ---------------------------------------------------------------- reviews */
export function ReviewsManager() {
  const [page, setPage] = useState(1);
  const src = useData("admin/reviews/?page=" + page), cat = useData("admin/catalog/");
  const { busy, run, n } = useSave(src.reload);
  const name = (id: number) => rows(cat.data).find((p: any) => p.id === id)?.name || "محصول";
  return (
    <div className="ax-stack">
      {n.view}
      <State src={src}>
        {(d) => !rows(d).length ? <EmptyNote icon="star" title="هنوز نظری ثبت نشده است" text="فقط کسی که محصول را خریده می‌تواند نظر بدهد. نظرها بعد از تأیید شما روی سایت می‌آیند." /> : (
          <>
            <div className="ax-cards">
              {rows(d).map((r: any) => (
                <Card key={r.id} title={<>{name(r.product)} <Badge tone="gold">{fa(r.rating)} از ۵</Badge></>} sub={date(r.created_at)} actions={<Badge tone={r.approved ? "ok" : "warn"}>{r.approved ? "روی سایت" : "منتظر تأیید"}</Badge>}>
                  <p className="ax-quote">{r.text}</p>
                  <button className={r.approved ? "" : "gold"} disabled={busy} onClick={() => run(() => api("admin/reviews/" + r.id + "/", "PATCH", { approved: !r.approved }), r.approved ? "نظر از سایت برداشته شد." : "نظر روی سایت نمایش داده می‌شود.")}>{r.approved ? "برداشتن از سایت" : "تأیید و نمایش"}</button>
                </Card>
              ))}
            </div>
            <Pager d={d} page={page} setPage={setPage} />
          </>
        )}
      </State>
    </div>
  );
}

/* ---------------------------------------------------------------- support */
export function SupportInbox() {
  const [page, setPage] = useState(1);
  const src = useData("admin/support/?page=" + page);
  const { busy, run, n } = useSave(src.reload);
  return (
    <div className="ax-stack">
      {n.view}
      <State src={src}>
        {(d) => !rows(d).length ? <EmptyNote icon="chat" title="پیامی ندارید" text="پیام‌های فرم «تماس با ما» اینجا می‌آیند." /> : (
          <>
            <div className="ax-cards">
              {rows(d).map((m: any) => (
                <Card key={m.id} title={m.name} sub={<><bdi dir="ltr">{m.email}</bdi> · {date(m.created_at)}</>} actions={<Badge tone={m.resolved ? "ok" : "warn"}>{m.resolved ? "پاسخ داده‌شده" : "جدید"}</Badge>}>
                  <p className="ax-quote">{m.message}</p>
                  <div className="ax-toolbar">
                    <a className="ax-btn" href={"mailto:" + m.email + "?subject=" + encodeURIComponent("پاسخ آرکام")}>پاسخ با ایمیل</a>
                    <button disabled={busy} onClick={() => run(() => api("admin/support/" + m.id + "/", "PATCH", { resolved: !m.resolved }))}>{m.resolved ? "برگرداندن به جدید" : "پاسخ داده شد"}</button>
                  </div>
                </Card>
              ))}
            </div>
            <Pager d={d} page={page} setPage={setPage} />
          </>
        )}
      </State>
    </div>
  );
}

/* ----------------------------------------------------------- brand images */
const ASSETS: Record<string, string> = { "logo-dark": "لوگوی بالای سایت", "story-image": "عکس داستان آرکام", "editorial-image": "عکس ویترین" };

export function AssetsManager() {
  const src = useData("admin/assets/"), arts = useData("admin/articles/");
  const [edit, setEdit] = useState<any>(null);
  const label = (k: string) => ASSETS[k] || (k.startsWith("article-") ? "عکس مقاله: " + (rows(arts.data).find((a: any) => "article-" + a.slug === k)?.title || "مقالهٔ قدیمی") : "تصویر سایت");
  return (
    <div className="ax-stack">
      <State src={src}>
        {(d) => (
          <>
            {!rows(d).some((a: any) => a.key === "logo-dark") && <div className="ax-toolbar"><button className="ax-push" onClick={() => setEdit({ key: "logo-dark", alt: "لوگوی آرکام" })}><AIcon name="plus" size={18} />تغییر لوگوی سایت</button></div>}
            {!rows(d).length ? <EmptyNote icon="image" title="تصویری ثبت نشده است" /> : (
              <div className="ax-gallery">
                {rows(d).map((a: any) => (
                  <figure className="ax-thumb is-static" key={a.id}>
                    <img src={a.image} alt={a.alt} loading="lazy" />
                    <figcaption><b>{label(a.key)}</b><button onClick={() => setEdit(a)}>تغییر عکس</button></figcaption>
                  </figure>
                ))}
              </div>
            )}
          </>
        )}
      </State>
      {edit && <AssetSheet a={edit} title={label(edit.key)} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); src.reload(); }} />}
    </div>
  );
}

function AssetSheet({ a, title, onClose, onSaved }: { a: any; title: string; onClose: () => void; onSaved: () => void }) {
  const [file, setFile] = useState<File | null>(null), [alt, setAlt] = useState(a.alt || ""), [active, setActive] = useState(a.active ?? true);
  const [preview, setPreview] = useState("");
  useEffect(() => { if (!file) { setPreview(""); return; } const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);
  const { busy, run, n } = useSave(onSaved);
  return (
    <Sheet title={title} onClose={onClose}>
      {(preview || a.image) && <img className="ax-cover" src={preview || a.image} alt="" />}
      <form className="ax-form" onSubmit={(e) => {
        e.preventDefault();
        const b = new FormData();
        if (!a.id) b.append("key", a.key);
        if (file) b.append("image", file);
        b.append("alt", alt); b.append("active", String(active));
        run(() => api("admin/assets/" + (a.id ? a.id + "/" : ""), a.id ? "PATCH" : "POST", b));
      }}>
        <fieldset disabled={busy}>
          <Field label="عکس جدید" hint="JPG، PNG یا WEBP تا ۵ مگابایت"><input type="file" accept="image/png,image/jpeg,image/webp" required={!a.id} onChange={(e) => setFile(e.target.files?.[0] || null)} /></Field>
          <Field label="توضیح عکس" hint="برای گوگل و افراد نابینا"><input required maxLength={180} value={alt} onChange={(e) => setAlt(e.target.value)} /></Field>
          <Toggle label="روی سایت نشان داده شود" checked={active} onChange={setActive} />
          <button className="gold wide">{busy ? "در حال ذخیره…" : "ذخیره"}</button>
        </fieldset>
      </form>
      {n.view}
    </Sheet>
  );
}

/* ---------------------------------------------------------------- contact */
export function ContactForm() {
  const [f, setF] = useState<any>(null), [err, setErr] = useState("");
  const { busy, run, n } = useSave();
  useEffect(() => { api("admin/contact/").then(setF).catch((e) => setErr(e.message)); }, []);
  if (err) return <p className="ax-err">{err}</p>;
  if (!f) return <div className="ax-skeleton" />;
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  return (
    <Card title="راه‌های تماس" sub="در پایین همهٔ صفحه‌ها، صفحهٔ تماس و گوگل دیده می‌شود. با تغییر شماره یا ایمیل، متن صفحه‌های قوانین و تماس هم خودکار عوض می‌شود.">
      <form className="ax-form" onSubmit={(e) => { e.preventDefault(); run(async () => setF(await api("admin/contact/", "PATCH", f)), "ذخیره شد و همین حالا روی سایت دیده می‌شود."); }}>
        <fieldset disabled={busy}>
          <div className="ax-two">
            <Field label="تلفن پشتیبانی" hint="۱۱ رقم؛ موبایل یا ثابت با کد شهر"><input dir="ltr" required inputMode="tel" value={f.phone} onChange={set("phone")} /></Field>
            <Field label="ساعت پاسخ‌گویی"><input maxLength={200} value={f.phone_hours} onChange={set("phone_hours")} placeholder="شنبه تا چهارشنبه از ساعت 08:30 تا 18:00" /></Field>
            <Field label="ایمیل"><input dir="ltr" type="email" required value={f.email} onChange={set("email")} /></Field>
            <Field label="آیدی اینستاگرام"><input dir="ltr" required value={f.instagram} onChange={set("instagram")} /></Field>
          </div>
          <Field label="آدرس فروشگاه" hint="به این ترتیب و با «،» جدا کنید: استان، شهر، خیابان و نشانی. ساعت کاری همان «ساعت پاسخ‌گویی» است. در صفحهٔ تماس و گوگل دیده می‌شود."><input maxLength={300} value={f.address || ""} onChange={set("address")} placeholder="خراسان رضوی، فرهادگرد، خیابان …" /></Field>
          <Field label="متن کوتاه پایین سایت"><textarea rows={2} maxLength={300} value={f.footer_text} onChange={set("footer_text")} /></Field>
          <button className="gold">{busy ? "در حال ذخیره…" : "ذخیره"}</button>
        </fieldset>
      </form>
      {n.view}
    </Card>
  );
}

/* ------------------------------------------------------------ coming soon */
export function ComingSoonSwitch() {
  const [on, setOn] = useState<boolean | null>(null), [err, setErr] = useState("");
  const { busy, run, n } = useSave();
  useEffect(() => { api("admin/coming-soon/").then((d) => setOn(d.enabled)).catch((e) => setErr(e.message)); }, []);
  if (err) return <p className="ax-err">{err}</p>;
  if (on === null) return <div className="ax-skeleton" />;
  return (
    <Card title="صفحهٔ «به‌زودی» (در حال پخت)" sub="وقتی روشن باشد، بازدیدکننده‌ها به‌جای سایت یک استوری «یه چیزی داره می‌پزه…» می‌بینند؛ شما که مدیر هستید سایت را عادی می‌بینید. فقط برای مدت کوتاه روشن کنید؛ اگر چند روز بماند، گوگل صفحه‌ها را از نتایج کنار می‌گذارد و درگاه پرداخت هم نمی‌تواند سایت را بررسی کند.">
      <div className="ax-form">
        <Toggle label={on ? "روشن است؛ مشتری‌ها صفحهٔ به‌زودی را می‌بینند" : "خاموش است؛ سایت برای همه باز است"} checked={on} onChange={(v) => {
          if (v && !confirm("صفحهٔ به‌زودی روشن شود؟ مشتری‌ها تا وقتی خاموشش نکنید، سایت را نمی‌بینند.")) return;
          run(async () => setOn((await api("admin/coming-soon/", "PATCH", { enabled: v })).enabled), v ? "روشن شد." : "خاموش شد؛ سایت برای همه باز است.");
        }} />
        <a className="ax-link" href="/soon" target="_blank" rel="noreferrer">پیش‌نمایش صفحهٔ به‌زودی ↗</a>
        {busy && <small>در حال ذخیره…</small>}
      </div>
      {n.view}
    </Card>
  );
}

/* ------------------------------------------------------------- change log */
const ACTIONS: Record<string, string> = {
  "admin.created": "ساخت", "admin.updated": "ویرایش", "admin.deleted": "حذف", "internal_admin.created": "ساخت (مدیریت فنی)", "internal_admin.updated": "ویرایش (مدیریت فنی)",
  "auth.phone_login": "ورود با پیامک", "auth.unverified_password_removed": "حذف رمز تأییدنشده پس از ورود با پیامک", "contact.updated": "تغییر اطلاعات تماس", "coming_soon.updated": "روشن/خاموش کردن صفحهٔ به‌زودی", "integrations.updated": "تغییر تنظیمات درگاه یا پیامک",
  "inventory.adjusted": "تغییر موجودی", "media.uploaded": "بارگذاری عکس", "page.updated": "تغییر متن صفحه", "order.created": "ثبت سفارش", "order.cancelled": "لغو سفارش", "order.expired": "لغو خودکار سفارش پرداخت‌نشده",
  "order.transition": "تغییر وضعیت سفارش", "payment.started": "شروع پرداخت", "payment.verified": "تأیید پرداخت", "payment.review_required": "پرداخت نیازمند بررسی",
};
const THINGS: Record<string, string> = { Product: "محصول", Category: "دسته", Variant: "وزن و قیمت", ProductImage: "عکس محصول", SiteContent: "متن سایت", Article: "مقاله", Coupon: "کد تخفیف", ShippingMethod: "روش ارسال", Review: "نظر", SupportMessage: "پیام پشتیبانی", SiteAsset: "تصویر سایت" };

export function AuditList() {
  const [page, setPage] = useState(1);
  const src = useData("admin/audit/?page=" + page);
  const extra = (a: any) => { const x = a.detail || {}; return x.from && x.to ? (statuses[x.from] || x.from) + " ← " + (statuses[x.to] || x.to) : x.delta ? (x.delta > 0 ? "+" : "−") + fa(Math.abs(x.delta)) + " عدد · " + (x.reason || "") : ""; };
  return (
    <State src={src}>
      {(d) => !rows(d).length ? <EmptyNote icon="list" title="هنوز تغییری ثبت نشده است" /> : (
        <>
          <ul className="ax-rows is-dense">
            {rows(d).map((a: any) => (
              <Row key={a.id} title={(ACTIONS[a.action] || "رویداد سیستم") + (a.action.startsWith("admin.") || a.action.startsWith("internal_admin.") ? " " + (THINGS[a.object_type] || "") : "")} sub={<>{date(a.created_at)}{extra(a) && " · " + extra(a)}</>} badges={<Badge>{a.actor ? "کاربر " + fa(a.actor) : "خودکار"}</Badge>} />
            ))}
          </ul>
          <Pager d={d} page={page} setPage={setPage} />
        </>
      )}
    </State>
  );
}
