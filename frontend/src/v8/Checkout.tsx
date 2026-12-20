import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, fa, faNum, money, rows } from "../api";
import { COMMON_TEXTS, usePageTexts } from "../v9/pageTexts";
import { useApp, useData } from "../appContext";
import { BrandedFallback, HexMark } from "../components/Atelier";
import { Icon } from "./icons";
import { MascotBee } from "../mascot/Mascot";
import { HoneyLoader, QtyStepper, weightLabel } from "./Shop";

const toLatin = (s: string) => s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
// Never send a freshly logged-in user back to the login page itself (that looked like "login does nothing").
const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") && !/^\/login(\/|\?|$)/.test(n) ? n : "/account");

/* ------------------------------------------------------------------ login */
export function PhoneLogin({ onDone, onCreated, compact = false }: { onDone: () => void; onCreated?: () => void; compact?: boolean }) {
  const { refresh, session } = useApp();
  const [step, setStep] = useState<"phone" | "code" | "name">("phone");
  const [phone, setPhone] = useState(""), [code, setCode] = useState(""), [name, setName] = useState("");
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false), [wait, setWait] = useState(0), [debug, setDebug] = useState("");
  const codeRef = useRef<HTMLInputElement>(null);
  // Chrome on Android can read the code from the SMS (after the visitor allows it) when its last line is "@arkam.shop #12345".
  // iPhone uses autoComplete="one-time-code" on the input instead. Browsers without either just keep manual entry.
  const [smsCode, setSmsCode] = useState("");
  const otpWait = useRef<AbortController | null>(null);
  function stopOtp() { otpWait.current?.abort(); otpWait.current = null; }
  function listenForOtp() {
    stopOtp(); setSmsCode("");
    if (!("OTPCredential" in window) || !navigator.credentials) return;
    const ctl = new AbortController();
    otpWait.current = ctl;
    navigator.credentials.get({ otp: { transport: ["sms"] }, signal: ctl.signal } as CredentialRequestOptions)
      .then((c: any) => { const v = toLatin(String(c?.code || "")).replace(/\D/g, ""); if (!ctl.signal.aborted && v.length === 5) setSmsCode(v); })
      .catch(() => {}); // declined, timed out or cancelled: the visitor types the code
  }
  useEffect(() => stopOtp, []);
  useEffect(() => { if (smsCode && step === "code" && !busy) { setSmsCode(""); setCode(smsCode); verify(smsCode); } }, [smsCode, step, busy]);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  useEffect(() => { if (step === "code") codeRef.current?.focus(); }, [step]);
  async function requestCode() {
    setErr(""); setBusy(true); listenForOtp(); // start before the SMS is sent, so a fast SMS is not missed
    try { const d = await api("accounts/phone/code/", "POST", { phone: toLatin(phone) }); setPhone(d.phone); setWait(d.resend_after || 60); setDebug(d.debug_code || ""); setCode(""); setStep("code"); }
    catch (e: any) { stopOtp(); setErr(e.message); } finally { setBusy(false); }
  }
  async function verify(value = code) {
    if (busy) return;
    stopOtp(); setErr(""); setBusy(true);
    try { const d = await api("accounts/phone/verify/", "POST", { phone, code: toLatin(value) }); await refresh(); if ((d.created || d.needs_name) && onCreated) onCreated(); else if (d.needs_name) setStep("name"); else onDone(); }
    catch (e: any) { setErr(e.message); setCode(""); } finally { setBusy(false); }
  }
  if (!session?.phone_login) return null;
  return (
    <div className={"otp" + (compact ? " is-compact" : "")}>
      {step === "phone" && (
        <form onSubmit={(e) => { e.preventDefault(); requestCode(); }}>
          <label className="field">
            <span>شمارهٔ موبایل</span>
            <div className="field-affix"><Icon name="phone" size={20} /><input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="numeric" autoComplete="tel" placeholder="۰۹۱۲ ۱۲۳ ۴۵۶۷" dir="ltr" required maxLength={16} autoFocus={!compact} /></div>
          </label>
          <button className="gold wide" disabled={busy}>{busy ? "در حال ارسال کد…" : "دریافت کد ورود"}</button>
          <p className="muted small">ورود و ثبت‌نام یکی است؛ اگر حساب نداشته باشید، با همین شماره ساخته می‌شود.</p>
        </form>
      )}
      {step === "code" && (
        <form onSubmit={(e) => { e.preventDefault(); verify(); }}>
          <p className="otp-sent">کد ۵ رقمی به <b dir="ltr">{phone}</b> پیامک شد. <button type="button" className="text-button" onClick={() => { stopOtp(); setStep("phone"); }}>ویرایش شماره</button></p>
          {debug && <p className="notice small">محیط آزمایشی — کد: <b dir="ltr">{debug}</b></p>}
          <div className="otp-boxes" onClick={() => codeRef.current?.focus()}>
            <input ref={codeRef} className="otp-input" value={code} onChange={(e) => { const v = toLatin(e.target.value).replace(/\D/g, "").slice(0, 5); setCode(v); if (v.length === 5) verify(v); }} inputMode="numeric" autoComplete="one-time-code" aria-label="کد تأیید" dir="ltr" maxLength={5} />
            {Array.from({ length: 5 }, (_, i) => <span key={i} className={(i < code.length ? "is-filled " : "") + (i === code.length ? "is-current" : "")} aria-hidden="true">{code[i] ? fa(code[i]) : ""}</span>)}
          </div>
          <button className="gold wide" disabled={busy || code.length !== 5}>{busy ? "در حال بررسی…" : "تأیید و ورود"}</button>
          <button type="button" className="text-button" disabled={wait > 0 || busy} onClick={requestCode}>{wait > 0 ? "ارسال دوباره تا " + fa(wait) + " ثانیهٔ دیگر" : "ارسال دوبارهٔ کد"}</button>
        </form>
      )}
      {step === "name" && (
        <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(""); try { await api("accounts/profile/", "POST", { first_name: name }); await refresh(); onDone(); } catch (x: any) { setErr(x.message); } finally { setBusy(false); } }}>
          <p className="otp-sent">خوش آمدید! برای سفارش‌ها شما را چه صدا کنیم؟</p>
          <label className="field"><span>نام</span><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" required minLength={2} maxLength={100} autoFocus /></label>
          <button className="gold wide" disabled={busy}>ذخیره و ادامه</button>
          <button type="button" className="text-button" onClick={onDone}>بعداً</button>
        </form>
      )}
      {err && <p className="error" role="alert">{err}</p>}
    </div>
  );
}

function PasswordLogin({ onDone, onCreated, startRegister = false }: { onDone: () => void; onCreated?: () => void; startRegister?: boolean }) {
  const { refresh, session } = useApp();
  const canRegister = !session?.phone_login; // with SMS login on, new accounts are made with a code (it proves who owns the number)
  const [register, setRegister] = useState(startRegister && canRegister), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [show, setShow] = useState(false);
  return (
    <form className="password-login" key={String(register)} onSubmit={async (e) => {
      e.preventDefault(); setErr(""); setBusy(true);
      const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
      data.username = toLatin(String(data.username || "")).trim();
      try {
        await api("accounts/" + (register ? "register" : "login") + "/", "POST", data);
        if (register) await api("accounts/profile/", "POST", { phone: /^09\d{9}$/.test(data.username) ? data.username : "", ...(data.last_name ? { last_name: data.last_name } : {}) }).catch(() => {});
        await refresh();
        register && onCreated ? onCreated() : onDone();
      }
      catch (x: any) { setErr(x.message); } finally { setBusy(false); }
    }}>
      {register && <div className="form-two">
        <label className="field"><span>نام</span><input name="first_name" autoComplete="given-name" required minLength={2} maxLength={100} /></label>
        <label className="field"><span>نام خانوادگی</span><input name="last_name" autoComplete="family-name" maxLength={150} /></label>
      </div>}
      <label className="field"><span>{register ? "شمارهٔ موبایل" : "موبایل یا نام کاربری"}</span>
        <div className="field-affix"><Icon name={register ? "phone" : "user"} size={20} /><input name="username" autoComplete="username" required dir="ltr" {...(register ? { type: "tel", inputMode: "numeric" as const, placeholder: "09121234567", pattern: "(09|۰۹)[0-9۰-۹]{9}", title: "شمارهٔ موبایل ۱۱ رقمی که با ۰۹ شروع شود" } : {})} /></div>
      </label>
      {register && <label className="field"><span>ایمیل <small className="muted">(اختیاری)</small></span><input name="email" type="email" autoComplete="email" dir="ltr" /></label>}
      <label className="field"><span>رمز عبور</span>
        <div className="field-affix pw"><input name="password" type={show ? "text" : "password"} required minLength={register ? 12 : 1} maxLength={128} autoComplete={register ? "new-password" : "current-password"} dir="ltr" /><button type="button" className="pw-toggle" onClick={() => setShow(!show)}>{show ? "پنهان" : "نمایش"}</button></div>
      </label>
      {register && <p className="muted small">حداقل ۱۲ نویسه؛ رمز متداول یا تمام‌عددی پذیرفته نمی‌شود. بعد از ساخت حساب، در دو دقیقه سلیقه و آدرستان را ثبت می‌کنید.</p>}
      <button className="gold wide" disabled={busy}>{busy ? "…" : register ? "ساخت حساب" : "ورود"}</button>
      {canRegister && <button type="button" className="text-button" onClick={() => setRegister(!register)}>{register ? "حساب دارید؟ ورود" : "حساب ندارید؟ ثبت‌نام"}</button>}
      {err && <p className="error" role="alert">{err}</p>}
    </form>
  );
}

export function LoginPanel({ onDone, onCreated, compact = false, startRegister = false }: { onDone: () => void; onCreated?: () => void; compact?: boolean; startRegister?: boolean }) {
  const { session } = useApp();
  const [mode, setMode] = useState<"phone" | "password">("phone");
  const phone = !!session?.phone_login;
  const active = phone ? mode : "password";
  return (
    <div className="login-panel">
      {phone && (
        <div className="segmented" role="tablist" aria-label="روش ورود">
          <button role="tab" aria-selected={active === "phone"} onClick={() => setMode("phone")}>با کد پیامکی</button>
          <button role="tab" aria-selected={active === "password"} onClick={() => setMode("password")}>با رمز عبور</button>
        </div>
      )}
      {active === "phone" ? <PhoneLogin onDone={onDone} onCreated={onCreated} compact={compact} /> : <PasswordLogin onDone={onDone} onCreated={onCreated} startRegister={startRegister} />}
    </div>
  );
}

export function LoginPage() {
  const T = usePageTexts("page-common", COMMON_TEXTS);
  const nav = useNavigate(), [params] = useSearchParams();
  const { session } = useApp();
  const next = safeNext(params.get("next"));
  const [joining, setJoining] = useState(false);
  useEffect(() => { if (session?.authenticated && !joining) nav(next, { replace: true }); }, [session?.authenticated]);
  return (
    <main className="page wrap auth-page">
      <div className="auth-card">
        <span className="auth-hex" aria-hidden="true"><HexMark /></span>
        <h1 tabIndex={-1}>{T.login_title}</h1>
        <p className="muted">{T.login_text}</p>
        <LoginPanel startRegister={params.get("join") === "1"} onDone={() => nav(next, { replace: true })} onCreated={() => { setJoining(true); nav("/welcome?next=" + encodeURIComponent(next), { replace: true }); }} />
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------- cart */
export function CartPage() {
  const T = usePageTexts("page-common", COMMON_TEXTS);
  const { cart, refreshCart, run } = useApp();
  const [pending, setPending] = useState<number | null>(null);
  async function setQty(variant: number, quantity: number) {
    setPending(variant);
    await run(async () => { await api("cart/", "POST", { variant, quantity }); await refreshCart(); });
    setPending(null);
  }
  const items = cart?.items || [];
  const count = items.reduce((s: number, i: any) => s + i.quantity, 0);
  return (
    <main className="page wrap cart-page">
      <header className="flow-head"><h1 tabIndex={-1} className="mascot-inline-head">{count > 0 && <MascotBee pose="cart" size={84} decorative />}سبد خرید</h1>{count > 0 && <span>{fa(count)} کالا</span>}</header>
      {!cart ? <HoneyLoader label="در حال دریافت سبد…" /> : !items.length ? (
        <div className="shop-empty">
          <MascotBee pose="emptyCart" size={190} decorative />
          <h2>{T.cart_empty_title}</h2>
          <p>{T.cart_empty_text}</p>
          <Link className="button gold" to="/products">رفتن به فروشگاه</Link>
        </div>
      ) : (
        <div className="flow-grid">
          <ul className="cart-list">
            {items.map((i: any) => (
              <li key={i.variant} className={"cart-item" + (pending === i.variant ? " is-pending" : "") + (i.available < i.quantity || !i.active ? " has-problem" : "")}>
                <Link to={"/products/" + i.slug} className="cart-thumb">{i.image ? <img src={i.image} alt="" loading="lazy" /> : <BrandedFallback label="" />}</Link>
                <div className="cart-info">
                  <Link to={"/products/" + i.slug}><strong>{i.product}</strong></Link>
                  <span className="muted">{weightLabel(i.weight_g)} · {money(i.price)}</span>
                  {(!i.active || i.available < i.quantity) && <span className="error small">{!i.active ? "این کالا دیگر فروخته نمی‌شود." : "موجودی کافی نیست؛ حداکثر " + fa(Math.max(0, i.available))}</span>}
                  <div className="cart-controls">
                    <QtyStepper value={i.quantity} max={Math.max(i.quantity, i.available)} onChange={(n) => setQty(i.variant, n)} disabled={pending === i.variant} />
                    <button className="text-button remove" onClick={() => setQty(i.variant, 0)} aria-label={"حذف " + i.product}>حذف</button>
                  </div>
                </div>
                <strong className="cart-line">{fa(i.line_total)}<small> تومان</small></strong>
              </li>
            ))}
          </ul>
          <aside className="summary-card">
            <h2>خلاصهٔ سفارش</h2>
            <div className="sum-row"><span>جمع کالاها</span><strong>{money(cart.subtotal)}</strong></div>
            <div className="sum-row muted"><span>ارسال و تخفیف</span><span>در مرحلهٔ بعد</span></div>
            <Link className="button gold wide desktop-cta" to="/checkout">ادامه و انتخاب آدرس</Link>
            <Link className="text-button" to="/products">ادامهٔ خرید</Link>
          </aside>
          <div className="flow-dock">
            <div><small>جمع کالاها</small><strong>{fa(cart.subtotal)} <small>تومان</small></strong></div>
            <Link className="button gold" to="/checkout">ادامهٔ خرید</Link>
          </div>
        </div>
      )}
    </main>
  );
}

/* --------------------------------------------------------------- checkout */
type CityMap = Record<string, string[]>;
let cityCache: Promise<CityMap> | null = null;
const loadCities = () => (cityCache ||= fetch("/brand/data/iran-cities.json").then((r) => r.json()).then((d) => d.provinces as CityMap).catch(() => { cityCache = null; return {} as CityMap; }));
const enDigits = (v: string) => v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
const normFa = (v: string) => v.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/\u200c/g, " ").replace(/\s+/g, " ").trim();
const cleanPhone = (v: string) => { let d = enDigits(v).replace(/\D/g, ""); if (d.startsWith("0098")) d = "0" + d.slice(4); else if (d.startsWith("98") && d.length === 12) d = "0" + d.slice(2); else if (d.length === 10 && d.startsWith("9")) d = "0" + d; return d; };
type AddrErr = Partial<Record<"recipient" | "phone" | "province" | "city" | "street" | "postal_code" | "form", string>>;

function checkAddress(f: any): AddrErr {
  const e: AddrErr = {};
  if (!f.province) e.province = "استان را انتخاب کنید.";
  if (normFa(f.city).length < 2) e.city = "نام شهر را بنویسید یا از فهرست انتخاب کنید.";
  if (normFa(f.street).length < 10) e.street = "نشانی را کامل‌تر بنویسید: خیابان، کوچه، پلاک و واحد.";
  const pc = enDigits(f.postal_code).replace(/\D/g, "");
  if (pc.length !== 10) e.postal_code = pc.length ? "کد پستی باید ۱۰ رقم باشد؛ الان " + fa(pc.length) + " رقم است." : "کد پستی ۱۰ رقمی را بنویسید.";
  if (normFa(f.recipient).length < 3) e.recipient = "نام و نام خانوادگی گیرنده را بنویسید.";
  if (!/^09\d{9}$/.test(cleanPhone(f.phone))) e.phone = "شمارهٔ موبایل را کامل بنویسید؛ مثل ۰۹۱۲۱۲۳۴۵۶۷.";
  return e;
}

function CityPicker({ province, value, onChange, onPick, invalid }: { province: string; value: string; onChange: (v: string) => void; onPick: (city: string, province: string) => void; invalid?: boolean }) {
  const [map, setMap] = useState<CityMap>({});
  const [open, setOpen] = useState(false), [hi, setHi] = useState(0);
  useEffect(() => { loadCities().then(setMap); }, []);
  const list = useMemo(() => {
    const q = normFa(value);
    const pool: [string, string][] = province ? (map[province] || []).map((c) => [c, province]) : Object.entries(map).flatMap(([p, cs]) => cs.map((c) => [c, p] as [string, string]));
    if (!q) return province ? pool.slice(0, 60) : [];
    const starts = pool.filter(([c]) => normFa(c).startsWith(q)), has = pool.filter(([c]) => !normFa(c).startsWith(q) && normFa(c).includes(q));
    return [...starts, ...has].slice(0, 40);
  }, [map, province, value]);
  const exact = list.some(([c]) => normFa(c) === normFa(value));
  const pick = (i: number) => { const it = list[i]; if (it) { onPick(it[0], it[1]); setOpen(false); } };
  return (
    <div className="city-picker">
      <input name="city" value={value} required maxLength={80} autoComplete="address-level2" role="combobox" aria-expanded={open && list.length > 0} aria-autocomplete="list" aria-invalid={invalid || undefined}
        placeholder={province ? "نام شهر را بنویسید یا انتخاب کنید" : "نام شهر را بنویسید؛ استان خودکار پر می‌شود"}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setHi(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, list.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
          else if (e.key === "Enter" && open && list.length) { e.preventDefault(); pick(hi); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {open && list.length > 0 && (
        <ul className="city-list" role="listbox" data-lenis-prevent="">
          {list.map(([c, p], i) => (
            <li key={p + c} role="option" aria-selected={i === hi} className={i === hi ? "is-hi" : ""} onMouseDown={(e) => { e.preventDefault(); pick(i); }} onMouseEnter={() => setHi(i)}>
              <span>{c}</span>{!province && <small>{p}</small>}
            </li>
          ))}
        </ul>
      )}
      {value && !exact && normFa(value).length > 1 && !open && province && (map[province] || []).length > 0 && <small className="field-hint">در فهرست نبود؛ اشکالی ندارد، همین نام ثبت می‌شود.</small>}
    </div>
  );
}

export function AddressForm({ onSaved, onCancel }: { onSaved: (id: number) => void; onCancel?: () => void }) {
  const provinces = useData("provinces/");
  const { session } = useApp();
  const u = session?.user || {};
  const [f, setF] = useState({ province: "", city: "", street: "", postal_code: "", recipient: [u.first_name, u.last_name].filter(Boolean).join(" "), phone: /^09\d{9}$/.test(u.username || "") ? u.username : "" });
  const [err, setErr] = useState<AddrErr>({}), [touched, setTouched] = useState<Record<string, boolean>>({}), [busy, setBusy] = useState(false);
  const set = (k: string, v: string) => { const n = { ...f, [k]: v }; setF(n); if (touched[k] || err[k as keyof AddrErr]) setErr((e) => ({ ...e, [k]: checkAddress(n)[k as keyof AddrErr], form: undefined })); };
  const blur = (k: string) => () => { setTouched((t) => ({ ...t, [k]: true })); setErr((e) => ({ ...e, [k]: checkAddress(f)[k as keyof AddrErr] })); };
  const pc = enDigits(f.postal_code).replace(/\D/g, "");
  const Err = ({ k }: { k: keyof AddrErr }) => err[k] ? <small className="field-error" role="alert">{err[k]}</small> : null;
  return (
    <form className="address-form" noValidate onSubmit={async (e) => {
      e.preventDefault();
      const bad = checkAddress(f);
      if (Object.keys(bad).length) { setErr(bad); setTouched({ province: true, city: true, street: true, postal_code: true, recipient: true, phone: true }); (e.currentTarget.querySelector("[aria-invalid=true]") as HTMLElement | null)?.focus(); return; }
      setErr({}); setBusy(true);
      try {
        const a = await api("addresses/", "POST", { ...f, city: normFa(f.city), street: normFa(f.street), recipient: normFa(f.recipient), phone: cleanPhone(f.phone), postal_code: pc });
        onSaved(a.id);
      } catch (x: any) {
        const fields = (x?.fields || {}) as AddrErr;
        setErr({ ...fields, form: Object.keys(fields).length ? "چند مورد را درست کنید؛ کنار هر بخش نوشته شده." : x.message });
      } finally { setBusy(false); }
    }}>
      <div className="form-two">
        <label className={"field" + (err.province ? " has-error" : "")}><span>استان</span>
          <select name="province" required value={f.province} aria-invalid={!!err.province || undefined} onBlur={blur("province")} onChange={(e) => { const p = e.target.value; setF({ ...f, province: p }); setErr((x) => ({ ...x, province: undefined })); loadCities().then((m) => { if (f.city && !(m[p] || []).some((c) => normFa(c) === normFa(f.city))) setF((o) => ({ ...o, province: p, city: "" })); }); }}>
            <option value="" disabled>انتخاب استان</option>{rows(provinces.data).map((p: string) => <option key={p}>{p}</option>)}
          </select><Err k="province" /></label>
        <label className={"field" + (err.city ? " has-error" : "")}><span>شهر</span>
          <CityPicker province={f.province} value={f.city} invalid={!!err.city} onChange={(v) => set("city", v)} onPick={(c, p) => { setF({ ...f, city: c, province: p }); setErr((x) => ({ ...x, city: undefined, province: undefined })); }} />
          <Err k="city" /></label>
      </div>
      <label className={"field" + (err.street ? " has-error" : "")}><span>نشانی کامل</span>
        <textarea name="street" required maxLength={600} rows={3} autoComplete="street-address" value={f.street} aria-invalid={!!err.street || undefined} onChange={(e) => set("street", e.target.value)} onBlur={blur("street")} placeholder="مثلاً: خیابان امام، کوچهٔ ۱۲، پلاک ۸، واحد ۳" />
        <Err k="street" /></label>
      <label className={"field" + (err.postal_code ? " has-error" : "")}><span>کد پستی ۱۰ رقمی</span>
        <input name="postal_code" required inputMode="numeric" dir="ltr" autoComplete="postal-code" maxLength={12} value={f.postal_code} aria-invalid={!!err.postal_code || undefined} onChange={(e) => set("postal_code", e.target.value.replace(/[^0-9۰-۹٠-٩ -]/g, ""))} onBlur={blur("postal_code")} placeholder="۱۲۳۴۵۶۷۸۹۰" />
        {pc.length === 10 && !err.postal_code ? <small className="field-ok">✓ کد پستی کامل است</small> : <Err k="postal_code" />}
        {!err.postal_code && pc.length !== 10 && <small className="field-hint">کد پستی را روی قبض برق یا آب خانه پیدا می‌کنید.</small>}
      </label>
      <div className="form-two">
        <label className={"field" + (err.recipient ? " has-error" : "")}><span>نام گیرنده</span>
          <input name="recipient" required maxLength={120} autoComplete="name" value={f.recipient} aria-invalid={!!err.recipient || undefined} onChange={(e) => set("recipient", e.target.value)} onBlur={blur("recipient")} placeholder="نام و نام خانوادگی" /><Err k="recipient" /></label>
        <label className={"field" + (err.phone ? " has-error" : "")}><span>موبایل گیرنده</span>
          <input name="phone" required type="tel" inputMode="numeric" placeholder="۰۹۱۲۱۲۳۴۵۶۷" dir="ltr" autoComplete="tel" value={f.phone} aria-invalid={!!err.phone || undefined} onChange={(e) => set("phone", e.target.value)} onBlur={blur("phone")} /><Err k="phone" /></label>
      </div>
      <div className="form-actions"><button className="gold" disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیرهٔ آدرس"}</button>{onCancel && <button type="button" className="text-button" onClick={onCancel}>انصراف</button>}</div>
      {err.form && <p className="error" role="alert">{err.form}</p>}
    </form>
  );
}

export function CheckoutPage() {
  const { session, cart, refreshCart } = useApp();
  const [params] = useSearchParams();
  const existing = params.get("order");
  if (existing) return null; // handled by the legacy order view
  if (!session) return <main className="page wrap"><HoneyLoader /></main>;
  if (!session.authenticated)
    return (
      <main className="page wrap checkout-page">
        <header className="flow-head"><h1 tabIndex={-1}>تسویه‌حساب</h1></header>
        <div className="step-card">
          <div className="step-title"><b>۱</b><h2>ورود سریع</h2></div>
          <p className="muted">برای ثبت سفارش و پیگیری آن، با شمارهٔ موبایل وارد شوید. سبدتان حفظ می‌شود.</p>
          <LoginPanel onDone={() => {}} compact />
        </div>
      </main>
    );
  return <CheckoutBody cart={cart} refreshCart={refreshCart} session={session} />;
}

function CheckoutBody({ cart, refreshCart, session }: any) {
  const nav = useNavigate();
  const addresses = useData("addresses/"), shipping = useData("shipping/");
  const [address, setAddress] = useState<number | null>(null), [method, setMethod] = useState<number | null>(null);
  const [coupon, setCoupon] = useState(""), [applied, setApplied] = useState(""), [adding, setAdding] = useState(false);
  const [quote, setQuote] = useState<any>(null), [agree, setAgree] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const list = rows(addresses.data), methods = rows(shipping.data);
  const chosen = list.find((a: any) => a.id === address);
  useEffect(() => { if (addresses.data && !address && list.length) setAddress(list[list.length - 1].id); if (addresses.data && !list.length) setAdding(true); }, [addresses.data]);
  useEffect(() => { if (!method && methods.length) { const ok = methods.find((m: any) => !m.provinces?.length || (chosen && m.provinces.includes(chosen.province))); if (ok) setMethod(ok.id); } }, [shipping.data, chosen?.id]);
  const picked = useRef<number | null>(null);
  useEffect(() => { picked.current = null; }, [address]);
  useEffect(() => {
    const opts = (quote?.shipping_options || []).filter((x: any) => x.available && x.cost != null);
    if (!opts.length) return;
    const cur = opts.find((x: any) => x.id === method);
    if (picked.current === method && cur) return;
    const best = opts.reduce((a: any, b: any) => (Number(b.cost) < Number(a.cost) ? b : a));
    if (best.id !== method) setMethod(best.id);
  }, [JSON.stringify(quote?.shipping_options), method]);
  const body = useMemo(() => ({ ...(method ? { shipping: method } : {}), ...(address ? { address } : {}), coupon: applied }), [method, address, applied, cart?.subtotal]);
  useEffect(() => { let alive = true; api("checkout/quote/", "POST", body).then((q) => alive && setQuote(q)).catch(() => {}); return () => { alive = false; }; }, [JSON.stringify(body), cart?.subtotal]);
  const ready = !!(quote?.ready && address && method && agree && session?.payment_provider !== "disabled");
  async function submit() {
    if (!ready || busy) return;
    setBusy(true); setErr("");
    try {
      const o = await api("orders/", "POST", { address, shipping: method, coupon: applied, idempotency_key: key });
      await refreshCart();
      try {
        const d = await api("orders/" + o.id + "/pay/", "POST", {});
        if (/^https:\/\//.test(d?.url || "")) { document.body.classList.add("is-redirecting-to-bank"); window.location.assign(d.url); return; }
      } catch { /* the order page offers the payment button again */ }
      nav("/orders/" + o.id);
    }
    catch (x: any) { setErr(x.message); } finally { setBusy(false); }
  }
  if (cart && !cart.items.length) return <main className="page wrap checkout-page"><div className="shop-empty"><MascotBee pose="emptyCart" size={190} decorative /><h2>سبد خرید خالی است</h2><Link className="button gold" to="/products">رفتن به فروشگاه</Link></div></main>;
  return (
    <main className="page wrap checkout-page">
      <header className="flow-head"><h1 tabIndex={-1}>تسویه‌حساب</h1><span>{fa(quote?.count || 0)} کالا</span></header>
      <div className="flow-grid">
        <div className="steps">
          <section className="step-card">
            <div className="step-title"><b>۱</b><h2>آدرس تحویل</h2>{list.length > 0 && !adding && <button className="text-button" onClick={() => setAdding(true)}>+ آدرس جدید</button>}</div>
            {addresses.data === null ? <HoneyLoader inline /> : (
              <>
                {!adding && <div className="choice-list">{list.map((a: any) => (
                  <label key={a.id} className="choice"><input type="radio" name="address" checked={address === a.id} onChange={() => setAddress(a.id)} /><span><strong>{a.recipient}</strong><small>{a.province}، {a.city} — {faNum(a.street)}</small><small dir="ltr">{a.phone}</small></span></label>
                ))}</div>}
                {adding && <AddressForm onSaved={(id) => { addresses.reload(); setAddress(id); setAdding(false); }} onCancel={list.length ? () => setAdding(false) : undefined} />}
              </>
            )}
          </section>
          <section className="step-card">
            <div className="step-title"><b>۲</b><h2>روش ارسال</h2></div>
            <div className="choice-list">{methods.map((m: any) => {
              const o = (quote?.shipping_options || []).find((x: any) => x.id === m.id);
              const noProvince = !!(chosen && m.provinces?.length && !m.provinces.includes(chosen.province));
              const blocked = noProvince || !!(chosen && o && !o.available);
              const price = o && o.cost != null ? o.cost : m.priced ? null : m.cost;
              const label = blocked
                ? (noProvince ? "به استان " + chosen.province + " ارسال نمی‌شود" : "فقط برای " + (m.cities || []).join("، "))
                : price == null ? "هزینه بعد از انتخاب آدرس، بر اساس مقصد و وزن حساب می‌شود"
                : (Number(price) ? money(price) : "رایگان") + (o?.zone_label ? " · " + o.zone_label + " · بستهٔ حدود " + fa(o.kg) + " کیلو" : "");
              return <label key={m.id} className={"choice" + (blocked ? " is-disabled" : "")}><input type="radio" name="shipping" disabled={blocked} checked={method === m.id} onChange={() => { picked.current = m.id; setMethod(m.id); }} /><span><strong>{m.name}</strong><small>{label}</small></span><Icon name="truck" size={22} /></label>;
            })}</div>
            {quote?.shipping_error && <p className="error small">{quote.shipping_error}</p>}
          </section>
          <section className="step-card">
            <div className="step-title"><b>۳</b><h2>کد تخفیف</h2></div>
            <form className="coupon" onSubmit={(e) => { e.preventDefault(); setApplied(toLatin(coupon).trim()); }}>
              <input value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="کد تخفیف دارید؟" dir="ltr" maxLength={40} aria-label="کد تخفیف" />
              {applied && quote?.coupon?.valid ? <button type="button" onClick={() => { setApplied(""); setCoupon(""); }}>حذف</button> : <button disabled={!coupon.trim()}>اعمال</button>}
            </form>
            {applied && quote?.coupon?.message && <p className={quote.coupon.valid ? "success small" : "error small"} role="status">{quote.coupon.message}</p>}
          </section>
        </div>
        <aside className="summary-card">
          <h2>صورت‌حساب</h2>
          <div className="sum-row"><span>جمع کالاها</span><strong>{quote ? money(quote.subtotal) : "…"}</strong></div>
          {quote && Number(quote.discount) > 0 && <div className="sum-row is-discount"><span>تخفیف</span><strong>− {money(quote.discount)}</strong></div>}
          <div className="sum-row"><span>هزینهٔ ارسال</span><strong>{quote?.shipping == null ? "—" : Number(quote.shipping) ? money(quote.shipping) : "رایگان"}</strong></div>
          <div className="sum-row is-total"><span>مبلغ قابل پرداخت</span><strong>{quote ? money(quote.total) : "…"}</strong></div>
          {quote?.problems?.map((p: string) => <p key={p} className="error small">{p} <Link to="/cart">اصلاح سبد</Link></p>)}
          {session?.payment_provider === "zarinpal" && (
            <div className="pay-gw">
              <img src="/brand/zarinpal.svg" alt="" width="34" height="34" />
              <div><b>پرداخت امن با درگاه زرین‌پال</b><small>با همه کارت‌های بانکی عضو شتاب</small></div>
            </div>
          )}
          {session?.payment_provider === "mock" && <p className="notice small">محیط آزمایشی: پرداخت واقعی انجام نمی‌شود.</p>}
          {session?.payment_provider === "disabled" && <p className="notice small">پرداخت آنلاین هنوز توسط فروشگاه فعال نشده است.</p>}
          <label className="agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span><Link to="/pages/terms" target="_blank">شرایط فروش</Link> را خوانده‌ام و می‌پذیرم.</span></label>
          <button className="gold wide desktop-cta" disabled={!ready || busy} onClick={submit}>{busy ? "در حال ثبت…" : "ثبت سفارش و پرداخت"}</button>
          {err && <p className="error" role="alert">{err}</p>}
          <p className="muted small">مبلغ نهایی هنگام ثبت، دوباره در سرور محاسبه و موجودی برای شما رزرو می‌شود.</p>
        </aside>
        <div className="flow-dock">
          <div><small>قابل پرداخت</small><strong>{quote ? fa(quote.total) : "…"} <small>تومان</small></strong></div>
          <button className="gold" disabled={!ready || busy} onClick={submit}>{busy ? "…" : !agree && quote?.ready ? "تأیید شرایط ↑" : "ثبت سفارش"}</button>
        </div>
      </div>
    </main>
  );
}
