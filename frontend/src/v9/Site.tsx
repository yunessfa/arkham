import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
import { useApp } from "../appContext";
import { COMMON_TEXTS, usePageTexts } from "./pageTexts";
import { BeeMark } from "../story/Bee";
import { Icon } from "../v8/icons";
import crest from "../assets/arkham-crest.webp";
import spoon from "../mascot/cta-bee.webp";

const EMAIL = "info@arkam.shop";
/** Shown only when the saved contact details cannot be loaded; keep equal to SUPPORT_PHONE in web.py. */
const PHONE = "09387892161";
/** "05134620297" -> "۰۵۱-۳۴۶۲۰۲۹۷" for display; tel: links keep the +98 form. */
const faDigits = (v: string) => v.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
const phoneLabel = (v: string) => faDigits(v.startsWith("09") ? v.slice(0, 4) + " " + v.slice(4, 7) + " " + v.slice(7) : v.length === 11 ? v.slice(0, 3) + "-" + v.slice(3) : v);
const HOURS = "پاسخ‌گویی تلفنی در ساعات کاری؛ خارج از آن، ایمیل و فرم همین صفحه در همهٔ ساعات شبانه‌روز پیام را می‌گیرند.";
const phoneHref = (v: string) => "tel:+98" + v.replace(/^0/, "");
const year = () => { try { return new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric" }).format(new Date()); } catch { return ""; } };

function useContact() {
  const { content } = useApp(); // loaded once in App, no second request
  const c = content?.find((x: any) => x.key === "contact");
  const s = c?.settings || {};
  const instagram = typeof s.instagram === "string" && /^[a-z0-9._]{2,30}$/i.test(s.instagram) ? s.instagram : "arkam.honey";
  const phone = typeof s.phone === "string" && /^0[0-9]{10}$/.test(s.phone) ? s.phone : PHONE;
  const hours = typeof s.phone_hours === "string" && s.phone_hours.trim() ? s.phone_hours.trim() : HOURS;
  return { email: typeof s.email === "string" && s.email.includes("@") ? s.email : EMAIL, phone, hours, instagram, footer: s.footer_text as string | undefined, body: c?.body as string | undefined, address: typeof s.address === "string" ? s.address.trim() : "" };
}

function InstagramIcon() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.3" cy="6.7" r=".9" fill="currentColor" stroke="none" /></svg>;
}
function PhoneIcon() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M6.6 3.5h2.6l1.4 4-2 1.4a12 12 0 0 0 6.5 6.5l1.4-2 4 1.4v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z" /></svg>;
}
function PinIcon() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" /><circle cx="12" cy="10" r="2.4" /></svg>;
}
function MailIcon() {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="m4 7 8 6 8-6" /></svg>;
}

function FooterNewsletter({ title }: { title: string }) {
  const [state, setState] = useState<"idle" | "busy" | "ok">("idle"), [err, setErr] = useState("");
  return (
    <form className="ft-news" onSubmit={async (e) => {
      e.preventDefault(); setErr(""); setState("busy");
      const d = new FormData(e.currentTarget);
      try { await api("newsletter/", "POST", { email: d.get("email"), consent: true }); setState("ok"); }
      catch (x: any) { setErr(x.message); setState("idle"); }
    }}>
      <label htmlFor="ft-email">{title}</label>
      <div className="ft-news-row">
        <input id="ft-email" type="email" name="email" required placeholder="ایمیل شما" dir="ltr" disabled={state === "ok"} />
        <button className="gold" disabled={state !== "idle"} aria-label="عضویت در خبرنامه">{state === "ok" ? <Icon name="check" size={18} /> : <Icon name="arrow" size={18} />}</button>
      </div>
      <small>{state === "ok" ? "عضو شدید؛ فقط وقتی خبر تازه‌ای باشد می‌نویسیم." : "با عضویت، سیاست حریم خصوصی را می‌پذیرید."}</small>
      {err && <p className="error small" role="alert">{err}</p>}
    </form>
  );
}

/** Enamad trust seal. It is issued for arkam.shop only, so other domains do not show it. */
const ENAMAD = "https://trustseal.enamad.ir/?id=8896183&Code=32yzUaWXGuUcqG9hEeSBcUcBJ17ncyOR";
const ENAMAD_LOGO = "https://trustseal.enamad.ir/logo.aspx?id=8896183&Code=32yzUaWXGuUcqG9hEeSBcUcBJ17ncyOR";
function EnamadSeal() {
  const [shown, setShown] = useState(false);
  const host = typeof window !== "undefined" ? window.location.hostname : "";
  if (!/(^|\.)arkam\.shop$/.test(host)) return null;
  return (
    <div className={"ft-trust" + (shown ? "" : " is-waiting")}>
      <a className="ft-seal" referrerPolicy="origin" target="_blank" rel="noopener" href={ENAMAD} aria-label="نماد اعتماد الکترونیکی آرکام">
        <Icon name="shield" size={44} />
        <img onLoad={() => setShown(true)} referrerPolicy="origin" src={ENAMAD_LOGO} alt="نماد اعتماد الکترونیکی" style={{ cursor: "pointer" }} {...({ code: "32yzUaWXGuUcqG9hEeSBcUcBJ17ncyOR" } as any)} />
      </a>
      <span aria-hidden="true">نماد اعتماد الکترونیکی</span>
    </div>
  );
}

/** No honey-finder promotion where people are buying, managing their account, or already see one. */
const NO_PROMO = /^\/($|honey-finder|cart|checkout|login|welcome|account|orders|favorites|track|manage)(\/|$)/;

export function SiteFooter() {
  const { pathname } = useLocation();
  const T = usePageTexts("page-common", COMMON_TEXTS);
  const { email, phone, instagram, footer, address } = useContact();
  const cols: [string, [string, string][]][] = [
    ["فروشگاه", [["/products", "همهٔ عسل‌ها"], ["/category/single-flower", "عسل‌های تک‌گل"], ["/category/rare-reserve", "کمیاب و ویژه"], ["/category/multiflora", "چندگیاه و روزانه"], ["/category/wild", "وحشی"]]],
    ["راهنما", [["/honey-finder", "عسل‌یاب"], ["/pages/story", "داستان آرکام"], ["/journal", "مجله"], ["/pages/faq", "پرسش‌های متداول"]]],
    ["پشتیبانی", [["/contact", "تماس با ما"], ["/track", "پیگیری سفارش"], ["/pages/shipping", "ارسال و مرجوعی"], ["/pages/privacy", "حریم خصوصی"], ["/pages/terms", "شرایط استفاده"]]],
  ];
  return (
    <footer className="ft">
      {!NO_PROMO.test(pathname) && <section className="ft-cta">
        <div className="wrap">
          <div className="ft-cta-card">
            <div className="ft-cta-copy">
              <h2>{T.cta_title}</h2>
              <p>{T.cta_text}</p>
              <Link className="button gold" to="/honey-finder">{T.cta_button}<Icon name="arrow" size={18} /></Link>
            </div>
            <img className="ft-cta-bee" src={spoon} alt="" loading="lazy" />
          </div>
        </div>
      </section>}
      <div className="ft-body">
        <div className="wrap ft-main">
          <div className="ft-brand">
            <Link to="/" className="ft-logo" aria-label="خانه آرکام"><img src={crest} alt="" width="60" height="60" /><span><b>آرکام</b><small>عسل طبیعی از دل کندو</small></span></Link>
            <p>{footer || "عسل طبیعی تک‌گل از کوهستان‌های ایران؛ برداشت‌شده با حوصله، بسته‌بندی‌شده با وسواس."}</p>
            <FooterNewsletter title={T.newsletter_title} />
          </div>
          <div className="ft-links">
            <nav aria-label="پیوندهای پایین صفحه">
              {cols.map(([title, links]) => (
                <div className="ft-col" key={title}><h3>{title}</h3><ul>{links.map(([to, label]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul></div>
              ))}
            </nav>
            <EnamadSeal />
          </div>
        </div>
        <div className="wrap">
          <div className={"ft-contact" + (address ? "" : " no-address")}>
            <a href={phoneHref(phone)}><span className="ft-contact-icon"><PhoneIcon /></span><span className="ft-contact-text"><small>تلفن</small><strong dir="ltr">{phoneLabel(phone)}</strong></span></a>
            <a href={"https://instagram.com/" + instagram} target="_blank" rel="noreferrer"><span className="ft-contact-icon"><InstagramIcon /></span><span className="ft-contact-text"><small>اینستاگرام</small><strong dir="ltr">@{instagram}</strong></span></a>
            <a href={"mailto:" + email}><span className="ft-contact-icon"><MailIcon /></span><span className="ft-contact-text"><small>ایمیل</small><strong dir="ltr">{email}</strong></span></a>
            {address && <Link to="/contact" className="ft-address"><span className="ft-contact-icon"><PinIcon /></span><span className="ft-contact-text"><small>آدرس فروشگاه</small><strong>{faDigits(address)}</strong></span></Link>}
          </div>
        </div>
        <div className="wrap ft-bottom">
          <span>© {year()} آرکام · همهٔ حقوق محفوظ است</span>
          <span>{T.footer_note}</span>
        </div>
      </div>
    </footer>
  );
}

export function ContactPage() {
  const T = usePageTexts("page-common", COMMON_TEXTS);
  const { email, phone, hours, instagram, body, address } = useContact();
  const { session } = useApp();
  const [state, setState] = useState<"idle" | "busy" | "ok">("idle"), [err, setErr] = useState("");
  return (
    <main className="page wrap contact-v9">
      <header className="ct-head">
        <h1 tabIndex={-1}>{T.contact_title}</h1>
        <p>{body || "سؤال دربارهٔ عسل‌ها، سفارش عمده یا پیشنهاد همکاری دارید؟ همهٔ پیام‌ها را خودمان می‌خوانیم و پاسخ می‌دهیم."}</p>
      </header>
      <div className="ct-grid">
        <div className="ct-cards">
          <a className="ct-card is-primary" href={phoneHref(phone)}>
            <span className="ct-icon"><PhoneIcon /></span>
            <span><small>تلفن پشتیبانی</small><strong dir="ltr">{phoneLabel(phone)}</strong><em>{faDigits(hours)}</em></span>
            <Icon name="arrow" size={18} />
          </a>
          {address && (
            <div className="ct-card is-static">
              <span className="ct-icon"><PinIcon /></span>
              <span><small>آدرس فروشگاه</small><strong>{faDigits(address)}</strong><em>ساعت کاری: {faDigits(hours)}</em></span>
            </div>
          )}
          <a className="ct-card" href={"mailto:" + email}>
            <span className="ct-icon"><MailIcon /></span>
            <span><small>ایمیل</small><strong dir="ltr">{email}</strong><em>{T.contact_email_note}</em></span>
            <Icon name="arrow" size={18} />
          </a>
          <a className="ct-card" href={"https://instagram.com/" + instagram} target="_blank" rel="noreferrer">
            <span className="ct-icon"><InstagramIcon /></span>
            <span><small>اینستاگرام</small><strong dir="ltr">@{instagram}</strong><em>{T.contact_instagram_note}</em></span>
            <Icon name="arrow" size={18} />
          </a>
          <Link className="ct-card" to="/pages/faq">
            <span className="ct-icon"><Icon name="drop" size={20} /></span>
            <span><small>پرسش‌های متداول</small><strong>جواب سؤال‌های رایج</strong><em>شکرک، نگهداری، ارسال و پرداخت</em></span>
            <Icon name="arrow" size={18} />
          </Link>
        </div>
        <form className="ct-form" onSubmit={async (e) => {
          e.preventDefault(); setErr(""); setState("busy");
          try { await api("support/", "POST", Object.fromEntries(new FormData(e.currentTarget))); setState("ok"); (e.target as HTMLFormElement).reset(); }
          catch (x: any) { setErr(x.message); setState("idle"); }
        }}>
          <h2>پیام بگذارید</h2>
          <label className="field"><span>نام</span><input name="name" required maxLength={120} defaultValue={session?.user?.first_name || ""} autoComplete="name" /></label>
          <label className="field"><span>ایمیل برای پاسخ</span><input type="email" name="email" required dir="ltr" autoComplete="email" /></label>
          <label className="field"><span>پیام</span><textarea name="message" required maxLength={5000} rows={5} placeholder="سؤال یا پیامتان را بنویسید…" /></label>
          <button className="gold wide" disabled={state === "busy"}>{state === "busy" ? "در حال ارسال…" : "ارسال پیام"}</button>
          {state === "ok" && <p className="success" role="status">پیام شما رسید؛ به‌زودی به ایمیلتان پاسخ می‌دهیم.</p>}
          {err && <p className="error" role="alert">{err}</p>}
        </form>
      </div>
    </main>
  );
}
