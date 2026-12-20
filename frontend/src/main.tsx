import React, {
  useState,
  useEffect,
  Component,
  useRef,
} from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  useParams,
  useNavigate,
  useSearchParams,
  useLocation,
} from "react-router-dom";
import { api, rows, fa, faNum, money, date, day, statuses } from "./api";
import { Context, useApp, useData } from "./appContext";
import "./style.css";
import ScrollExperience from "./ScrollExperience";
import StoryHome from "./story/StoryHome";
import BrandStory from "./story/BrandStory";
import NoirHome from './hive/NoirHome';
import noirFooter from './hive/assets/footerpic.webp';
import {DesignProvider,DesignEditor,useDesign} from "./design/Design";
import crest from "./assets/arkham-crest.webp";
import { MascotBee, MascotState } from "./mascot/Mascot";
import {
  HexMark,
  HoneyPattern,
  BotanicalDecoration,
  CinematicDivider,
  BrandedFallback,
  PageHeader,
} from "./components/Atelier";
import {
  ImageReveal,
  PageTransition,
} from "./motion/Motion";
import "./motion/motion.css";
import "./design/design.css";
import "./design/refinement.css";
import { SiteHeader, TabBar, Snackbar, flyToCart, useBootHandoff } from "./v8/Shell";
import { CollectionPage, ProductPage, ProductCard } from "./v8/Shop";
import { CartPage, CheckoutPage, LoginPage, AddressForm as NewAddressForm } from "./v8/Checkout";
import StoryPage from "./v8/Story";
import "./v8/v8.css";
import HoneyFinder from "./v9/Finder";
import { COMMON_TEXTS, JOURNAL_TEXTS, usePageTexts } from "./v9/pageTexts";
import { ArticleBlocks } from "./v9/ArticleBlocks";
// The admin panel is loaded only when a manager opens /manage, so shoppers never download it.
const AdminApp = React.lazy(() => import("./admin/AdminApp").then((m) => ({ default: m.AdminApp })));
import { AccountPage, Welcome } from "./v9/Welcome";
import { ContactPage, SiteFooter } from "./v9/Site";
import "./v9/v9.css";
import "./order.css";
import "./theme.css";
function ErrorBox({ message }: { message: string }) {
  return message ? (
    <p className="error" role="alert">
      {message}
    </p>
  ) : null;
}
function Empty({
  title = "هنوز چیزی اینجا نیست",
  text = "اطلاعات پس از انتشار توسط فروشگاه در این بخش نمایش داده می‌شود.",
}) {
  return (
    <div className="empty">
      <HoneyPattern />
      <BotanicalDecoration />
      <span className="empty-mark" aria-hidden="true">
        <HexMark />
      </span>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}
function Loading() {
  return (
    <div className="page-loader" role="status">
      <MascotBee pose="loading" size={96} decorative />
      <span className="page-loader-bar" aria-hidden="true" />
      <p>کمی صبر کنید…</p>
    </div>
  );
}
function DataState({
  source,
  children,
}: {
  source: any;
  children: (d: any) => React.ReactNode;
}) {
  if (source.error) return <ErrorBox message={source.error} />;
  if (source.data === null) return <Loading />;
  return <>{children(source.data)}</>;
}
function Page({
  title,
  kicker = "",
  description,
  children,
  className = "",
}: {
  title: string;
  kicker?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { pathname } = useLocation();
  const kind = /^\/(manage)(\/|$)/.test(pathname)
    ? "page-management"
    : /^\/(cart|checkout|account|orders|login|favorites|track)(\/|$)/.test(
          pathname,
        )
      ? "page-service"
      : "page-editorial";
  return (
    <main className={`page wrap atelier-page ${kind} ${className}`}>
      <PageHeader title={title} kicker={kicker} description={description} />
      {children}
    </main>
  );
}
class Boundary extends Component<any, any> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
function BrandIdentity({ compact = false }: { compact?: boolean }) {
  const { assets } = useApp();
  const logo = assets?.find((a: any) => a.key === "logo-dark");
  return (
    <span
      className={`brand-identity brand-fa-identity${compact ? " brand-identity-stacked" : ""}`}
    >
      <img
        className="brand-crest"
        src={logo?.image || crest}
        alt={logo?.alt || "نشان رسمی آرکام"}
      />
      <span className="brand-type brand-fa" aria-hidden="true">
        آرکام<span className="brand-tagline">عسل طبیعی از دل کندو</span>
      </span>
    </span>
  );
}
function Footer() {
  const { active } = useDesign();
  const { assets } = useApp();
  const { data } = useData("content/");
  const contact = rows(data).find((c: any) => c.key === "contact");
  return (
    <footer className={"atelier-footer"+(active==='noir_hive'?' noir-footer':'')}>
      {active==='noir_hive'&&<img className="noir-footer-art" src={noirFooter} alt="" aria-hidden="true" loading="lazy"/>}
      <HoneyPattern />
      <BotanicalDecoration />
      <div className="wrap footer-finale" data-reveal="heading">
        <span className="eyebrow" dir="ltr">
          THE ART OF SLOW LIVING
        </span>
        <h2>طبیعت، در ناب‌ترین شکل خود.</h2>
        <CinematicDivider />
      </div>
      <div className="wrap footer-grid">
        <div>
          <Link to="/" className="wordmark">
            <BrandIdentity compact />
          </Link>
          <p dir="ltr">HONEY ATELIER / ARKAM</p>
          <p className="muted">
            {contact?.settings?.footer_text ||
              (contact?.settings?.demo
                ? "نسخه نمایشی آرکام؛ برای آزمایش سایت از اطلاعات غیرواقعی استفاده کنید."
                : contact?.body) ||
              "اطلاعات تماس پس از تأیید فروشگاه منتشر می‌شود."}
          </p>
          {Array.isArray(contact?.settings?.socials) &&
            contact.settings.socials
              .filter(
                (s: any) =>
                  typeof s.url === "string" && s.url.startsWith("https://"),
              )
              .map((s: any) => (
                <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
                  {s.label}
                </a>
              ))}
        </div>
        <div>
          <h3>همراه شما</h3>
          <Link to="/pages/faq">پرسش‌های متداول</Link>
          <Link to="/pages/shipping">ارسال و مرجوعی</Link>
          <Link to="/track">پیگیری سفارش</Link>
        </div>
        <div>
          <h3>آرکام</h3>
          <Link to="/pages/terms">شرایط استفاده</Link>
          <Link to="/pages/privacy">حریم خصوصی</Link>
          <Link to="/contact">تماس و پشتیبانی</Link>
        </div>
        <Newsletter />
      </div>
      <div className="wrap footer-bottom">
        <span>© {fa(new Date().getFullYear())} ARKAM</span>
        <span>طراحی‌شده برای لحظه‌های ناب</span>
      </div>
    </footer>
  );
}
function Newsletter() {
  const [msg, setMsg] = useState(""),
    [err, setErr] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setErr("");
        try {
          let d = new FormData(e.currentTarget);
          await api("newsletter/", "POST", {
            email: d.get("email"),
            consent: d.get("consent") === "on",
          });
          setMsg("عضویت با موفقیت ثبت شد.");
        } catch (e: any) {
          setErr(e.message);
        }
      }}
    >
      <h3>از تازه‌ها باخبر شوید</h3>
      <label>
        ایمیل
        <input
          type="email"
          name="email"
          required
          placeholder="you@example.com"
          dir="ltr"
        />
      </label>
      <label className="check">
        <input type="checkbox" name="consent" required />
        با دریافت خبرنامه و سیاست حریم خصوصی موافقم.
      </label>
      <button className="text-button">عضویت در خبرنامه ←</button>
      <p role="status">{msg}</p>
      <ErrorBox message={err} />
    </form>
  );
}
function Home() {
  const { active } = useDesign();
  const { assets, add } = useApp();
  const products = useData("products/"),
    categories = useData("categories/"),
    content = useData("content/"),
    articles = useData("articles/");
  const blocks = rows(content.data),
    faq = blocks.find((x: any) => x.key === "faq");
  if(active==='noir_hive') return <NoirHome products={rows(products.data)} categories={rows(categories.data)} loading={products.data===null&&!products.error} error={products.error} categoryError={categories.error}/>;
  return (
    <main className="home-v4">
      <StoryHome products={rows(products.data)} blocks={blocks} add={add} loading={products.data===null} error={products.error}/>
      <section className="section hive-section">
        <div className="wrap">
          <div className="section-head">
            <div>
              <span className="eyebrow">INSIDE THE HIVE</span>
              <h2>از کدام مسیر شروع می‌کنید؟</h2>
            </div>
            <p className="muted">دسته‌بندی‌های منتشرشده فروشگاه</p>
          </div>
          <DataState source={categories}>
            {(d) =>
              rows(d).length ? (
                <div className="categories">
                  {rows(d).map((c: any, i: number) => (
                    <Link key={c.id} to={"/category/" + c.slug}>
                      <BotanicalDecoration />
                      <span className="category-index" dir="ltr">
                        0{i + 1} / COLLECTION
                      </span>
                      <span className="hex">
                        <HexMark />
                      </span>
                      <h3>{c.name}</h3>
                      <p>{String(c.description || "").split(/\n\s*\n/)[0]}</p>
                      <span>کشف مجموعه ←</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <Empty title="دسته‌بندی‌ها هنوز منتشر نشده‌اند" />
              )
            }
          </DataState>
        </div>
      </section>
      <section className="journal-v4">
        <div className="wrap">
          <div className="section-head">
            <div>
              <span className="eyebrow">THE JOURNAL</span>
              <h2>کمی درنگ، کمی کشف.</h2>
            </div>
            <Link className="text-button" to="/journal">
              مجله آرکام ←
            </Link>
          </div>
          <DataState source={articles}>
            {(d) =>
              rows(d).length ? (
                <div className="article-grid editorial-grid">
                  {rows(d)
                    .slice(0, 3)
                    .map((a: any) => (
                      <ArticleCard key={a.slug} a={a} />
                    ))}
                </div>
              ) : (
                <Empty
                  title="روایت‌های تازه در راه‌اند"
                  text="مطالب مجله پس از انتشار در این بخش قرار می‌گیرند."
                />
              )
            }
          </DataState>
        </div>
      </section>
      <section className="home-faq">
        <div className="wrap faq-columns">
          <div>
            <span className="eyebrow">A LITTLE MORE CLARITY</span>
            <h2>
              پیش از انتخاب،
              <br />
              بیشتر بدانید.
            </h2>
            <Link className="text-button" to="/pages/faq">
              تمام پرسش‌ها ←
            </Link>
          </div>
          <div>
            {Array.isArray(faq?.settings?.sections) ? (
              faq.settings.sections.slice(0, 4).map((q: any) => (
                <details key={q.title}>
                  <summary>{q.title}</summary>
                  <p>{q.body}</p>
                </details>
              ))
            ) : (
              <p>
                پاسخ پرسش‌های متداول پس از انتشار فروشگاه در دسترس قرار می‌گیرد.
              </p>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
function Pagination({
  data,
  params,
  setParams,
}: {
  data: any;
  params: any;
  setParams: any;
}) {
  return (
    <div className="actions">
      {data.previous && (
        <button
          onClick={() => {
            const q = new URLSearchParams(params);
            q.set("page", String(Number(q.get("page") || 1) - 1));
            setParams(q);
          }}
        >
          قبلی
        </button>
      )}
      {data.next && (
        <button
          onClick={() => {
            const q = new URLSearchParams(params);
            q.set("page", String(Number(q.get("page") || 1) + 1));
            setParams(q);
          }}
        >
          بعدی
        </button>
      )}
    </div>
  );
}
function AsyncForm({
  submit,
  children,
  success = "با موفقیت ذخیره شد.",
  className = "panel form",
}: {
  submit: (d: any) => Promise<any>;
  children: React.ReactNode;
  success?: string;
  className?: string;
}) {
  const [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    [msg, setMsg] = useState("");
  return (
    <form
      className={className}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setErr("");
        setMsg("");
        try {
          const d = Object.fromEntries(new FormData(e.currentTarget));
          await submit(d);
          setMsg(success);
        } catch (e: any) {
          setErr(e.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={busy}>{children}</fieldset>
      {busy && <p role="status">در حال ارسال…</p>}
      <ErrorBox message={err} />
      <p role="status" className="success">
        {msg}
      </p>
    </form>
  );
}
function Require({
  children,
  staff = false,
}: {
  children: React.ReactNode;
  staff?: boolean;
}) {
  const { session } = useApp();
  const location = useLocation();
  if (!session) return <Loading />;
  if (!session.authenticated)
    return (
      <Page title="ورود به حساب">
        <p>برای ادامه وارد حساب خود شوید.</p>
        <Link to={"/login?next=" + encodeURIComponent(location.pathname + location.search)} className="button gold">
          ورود / ثبت‌نام
        </Link>
      </Page>
    );
  if (staff && !session.user.is_staff)
    return (
      <Page title="دسترسی مجاز نیست">
        <p>این بخش ویژه مدیران مجاز است.</p>
      </Page>
    );
  return <>{children}</>;
}
function AddressForm({ reload }: { reload: () => void }) {
  return <NewAddressForm onSaved={() => reload()} />;
}
function Checkout() {
  return (
    <Require>
      <CheckoutBody />
    </Require>
  );
}
function CheckoutBody() {
  const { cart, refreshCart, session } = useApp(),
    addresses = useData("addresses/"),
    shipping = useData("shipping/"),
    [params] = useSearchParams(),
    nav = useNavigate();
  const [key] = useState(() => crypto.randomUUID());
  const existing = params.get("order");
  return (
    <Page title="تسویه‌حساب">
      <p className="muted">
        واحد همه مبالغ تومان است. مبلغ نهایی فقط توسط سرور محاسبه می‌شود.
      </p>
      {existing ? (
        <OrderBody id={existing} />
      ) : (
        <div className="checkout-grid">
          <div>
            <DataState source={addresses}>
              {(d) => (
                <>
                  {rows(d).length === 0 && <p>ابتدا یک آدرس ثبت کنید.</p>}
                  <AddressForm reload={addresses.reload} />
                </>
              )}
            </DataState>
          </div>
          <aside>
            <AsyncForm
              submit={async (d) => {
                const o = await api("orders/", "POST", {
                  address: Number(d.address),
                  shipping: Number(d.shipping),
                  coupon: d.coupon,
                  idempotency_key: key,
                });
                refreshCart();
                nav("/orders/" + o.id);
              }}
            >
              <h2>ثبت سفارش</h2>
              <label>
                آدرس
                <select name="address" required defaultValue="">
                  <option value="" disabled>
                    انتخاب آدرس
                  </option>
                  {rows(addresses.data).map((a: any) => (
                    <option key={a.id} value={a.id}>
                      {a.recipient} — {a.city} — {faNum(a.street)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                روش ارسال
                <select name="shipping" required defaultValue="">
                  <option value="" disabled>
                    انتخاب روش ارسال
                  </option>
                  {rows(shipping.data).map((s: any) => (
                    <option key={s.id} value={s.id}>
                      {s.name} — {money(s.cost)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                کد تخفیف
                <input name="coupon" maxLength={40} dir="ltr" />
              </label>
              <p>جمع فعلی سبد: {money(cart?.subtotal)}</p>
              {session?.payment_provider === "mock" && (
                <p className="notice">
                  محیط توسعه: پرداخت فقط آزمایشی است و وجهی دریافت نمی‌شود.
                </p>
              )}
              {session?.payment_provider === "disabled" && (
                <p className="notice">
                  پرداخت توسط فروشگاه هنوز فعال نشده است.
                </p>
              )}
              <p>
                با ثبت سفارش، <Link to="/pages/terms">شرایط فروشگاه</Link> را
                می‌پذیرید.
              </p>
              <label className="check">
                <input type="checkbox" required />
                شرایط را خوانده‌ام و می‌پذیرم.
              </label>
              <button
                className="gold wide"
                disabled={
                  !cart?.items?.length ||
                  session?.payment_provider === "disabled"
                }
              >
                ثبت سفارش و مشاهده مبلغ نهایی
              </button>
            </AsyncForm>
            <ErrorBox message={addresses.error || shipping.error} />
          </aside>
        </div>
      )}
    </Page>
  );
}
function CheckoutRoute() {
  const [params] = useSearchParams();
  return params.get("order") ? <Checkout /> : <CheckoutPage />;
}
function OrderDetail() {
  const { id } = useParams();
  return (
    <Require>
      <Page title="جزئیات سفارش">
        <OrderBody id={id!} />
      </Page>
    </Require>
  );
}
/** What happened at the bank, shown after the gateway (Zarinpal or SEP) sends the buyer back (?payment=...). */
function PaymentResult({ o }: { o: any }) {
  const [params] = useSearchParams();
  const r = params.get("payment");
  if (!r || o.payment_state === "succeeded") return null;
  const text: Record<string, [string, string]> = {
    cancelled: ["پرداخت لغو شد", "پرداخت را در درگاه بانک لغو کردید؛ مبلغی از حساب شما کم نشده است. هر وقت آماده بودید دوباره پرداخت کنید."],
    failed: ["پرداخت انجام نشد", "تراکنش در بانک تأیید نشد. اگر مبلغی از حسابتان کم شده باشد، حداکثر تا ۷۲ ساعت به‌صورت خودکار برمی‌گردد. می‌توانید دوباره تلاش کنید."],
    unverified: ["در حال بررسی پرداخت", "پاسخ بانک هنوز به دست ما نرسیده است. لطفاً دوباره پرداخت نکنید؛ وضعیت سفارش به‌زودی به‌روز می‌شود. اگر بیش از ۳۰ دقیقه طول کشید با پشتیبانی تماس بگیرید."],
  };
  const t = text[r];
  if (!t) return null;
  return (
    <div className={"payment-result is-" + r} role="alert">
      <MascotBee pose={r === "unverified" ? "loading" : "emptyCart"} size={110} decorative />
      <div><h3>{t[0]}</h3><p>{t[1]}</p></div>
    </div>
  );
}
const PAY_STATE: Record<string, string> = {
  new: "پرداخت نشده",
  pending: "در انتظار تأیید بانک",
  requesting: "در حال ارتباط با بانک",
  unknown: "نامشخص — در حال بررسی",
  failed: "ناموفق",
  succeeded: "موفق",
};
const PROVIDER: Record<string, string> = { zarinpal: "زرین‌پال", sep: "سامان (سپ)", mock: "آزمایشی" };
const ORDER_STEPS = ["paid", "processing", "shipped", "delivered"];
function statusTone(s: string) {
  if (["paid", "processing", "shipped", "delivered"].includes(s)) return "ok";
  if (s === "cancelled") return "bad";
  return "wait";
}
function OrderBody({ id }: { id: string }) {
  const src = useData("orders/" + id + "/"),
    { run } = useApp();
  return (
    <DataState source={src}>
      {(o) => {
        const paid = o.payment_state === "succeeded";
        const step = ORDER_STEPS.indexOf(o.status);
        return (
          <div className="ord">
            <header className="ord-head">
              <div>
                <span className="ord-kicker">سفارش</span>
                <h2 dir="ltr">#{String(o.id).split("-")[0].toUpperCase()}</h2>
                <small>ثبت‌شده در {date(o.created_at)}</small>
              </div>
              <span className={"ord-pill is-" + statusTone(o.status)}>{statuses[o.status] || o.status}</span>
            </header>

            <PaymentResult o={o} />
            {paid && (
              <div className="ord-banner is-ok" role="status">
                <MascotBee pose="success" size={96} decorative />
                <div>
                  <h3>پرداخت با موفقیت انجام شد</h3>
                  <p>ممنون که آرکام را انتخاب کردید. سفارش شما آماده و ارسال می‌شود و وضعیتش همین‌جا به‌روز می‌شود.</p>
                </div>
              </div>
            )}
            {o.payment_provider === "mock" && (
              <p className="ord-note">این سفارش آزمایشی است؛ پرداخت بانکی و دریافت وجه واقعی انجام نشده است.</p>
            )}

            {step >= 0 && (
              <ol className="ord-steps" aria-label="مراحل سفارش">
                {["پرداخت‌شده", "آماده‌سازی", "ارسال", "تحویل"].map((t, i) => (
                  <li key={t} className={i <= step ? "is-done" : ""}>
                    <i>{i < step || (i === step && o.status === "delivered") ? "✓" : fa(i + 1)}</i>
                    <span>{t}</span>
                  </li>
                ))}
              </ol>
            )}

            <div className="ord-grid">
              <section className="ord-card">
                <h3>اطلاعات پرداخت</h3>
                <dl>
                  <dt>مبلغ</dt>
                  <dd>{money(o.total)}</dd>
                  <dt>درگاه</dt>
                  <dd className="ord-gw">{o.payment_provider === "zarinpal" && <img src="/brand/zarinpal.svg" alt="" width="20" height="20" />}{PROVIDER[o.payment_provider] || "—"}</dd>
                  <dt>وضعیت تراکنش</dt>
                  <dd><span className={"ord-dot is-" + (paid ? "ok" : o.payment_state === "failed" ? "bad" : "wait")} />{PAY_STATE[o.payment_state] || o.payment_state}</dd>
                  {o.payment_reference && (
                    <>
                      <dt>کد پیگیری بانک</dt>
                      <dd className="ord-ref" dir="ltr">{faNum(o.payment_reference)}</dd>
                    </>
                  )}
                  {o.paid_at && (
                    <>
                      <dt>زمان پرداخت</dt>
                      <dd>{date(o.paid_at)}</dd>
                    </>
                  )}
                </dl>
              </section>
              <section className="ord-card">
                <h3>گیرنده و ارسال</h3>
                <dl>
                  <dt>گیرنده</dt>
                  <dd>{o.address.recipient || "—"}</dd>
                  {o.address.phone && (
                    <>
                      <dt>تلفن</dt>
                      <dd dir="ltr" className="ord-ltr">{faNum(o.address.phone)}</dd>
                    </>
                  )}
                  <dt>نشانی</dt>
                  <dd>{[o.address.province, o.address.city, faNum(o.address.street)].filter(Boolean).join("، ")}</dd>
                  <dt>روش ارسال</dt>
                  <dd>{o.shipping_name}</dd>
                  {o.tracking_code && (
                    <>
                      <dt>کد رهگیری مرسوله</dt>
                      <dd dir="ltr" className="ord-ref">{faNum(o.tracking_code)}</dd>
                    </>
                  )}
                </dl>
              </section>
            </div>

            <section className="ord-card">
              <h3>اقلام سفارش</h3>
              <ul className="ord-items">
                {o.items.map((i: any) => (
                  <li key={i.sku}>
                    <div>
                      <b>{i.name}</b>
                      <small>{fa(i.weight_g)} گرم · {fa(i.quantity)} عدد × {money(i.unit_price)}</small>
                    </div>
                    <strong>{money(i.line_total)}</strong>
                  </li>
                ))}
              </ul>
              <div className="ord-totals">
                <div><span>جمع محصولات</span><b>{money(o.subtotal)}</b></div>
                {Number(o.discount) > 0 && <div><span>تخفیف</span><b className="is-discount">{money(o.discount)}</b></div>}
                <div><span>هزینه ارسال</span><b>{Number(o.shipping) > 0 ? money(o.shipping) : "رایگان"}</b></div>
                <div className="ord-grand"><span>مبلغ نهایی</span><b>{money(o.total)}</b></div>
              </div>
            </section>

            {["unknown", "requesting"].includes(o.payment_state) && (
              <p className="ord-note is-warn">پاسخ درگاه نامشخص است. برای جلوگیری از پرداخت تکراری، با پشتیبانی تماس بگیرید.</p>
            )}

            {o.status === "pending" && o.payment_provider === "zarinpal" && (
              <div className="pay-gw">
                <img src="/brand/zarinpal.svg" alt="" width="34" height="34" />
                <div><b>پرداخت امن با درگاه زرین‌پال</b><small>پس از پرداخت، خودکار به همین صفحه برمی‌گردید.</small></div>
              </div>
            )}
            <div className="ord-actions">
              {o.status === "pending" && (
                <>
                  <button
                    className="gold"
                    onClick={() =>
                      run(async () => {
                        const d = await api("orders/" + o.id + "/pay/", "POST", {});
                        if (/^https:\/\//.test(d.url)) {
                          document.body.classList.add("is-redirecting-to-bank");
                          window.location.assign(d.url);
                        } else src.reload();
                      })
                    }
                  >
                    {o.payment_state === "failed" ? "تلاش دوباره برای پرداخت" : "پرداخت آنلاین"}
                    {o.payment_provider === "mock" ? " آزمایشی" : ""}
                  </button>
                  {o.payment_provider === "mock" && o.payment_state === "pending" && (
                    <button
                      className="ord-btn"
                      onClick={() =>
                        run(async () => {
                          await api("orders/" + o.id + "/simulate/", "POST", {});
                          src.reload();
                        }, "پرداخت آزمایشی تأیید شد.")
                      }
                    >
                      تأیید پرداخت آزمایشی (بدون دریافت وجه)
                    </button>
                  )}
                  {o.payment_state === "new" && (
                    <button
                      className="ord-btn is-quiet"
                      onClick={() =>
                        run(async () => {
                          await api("orders/" + o.id + "/cancel/", "POST", {});
                          src.reload();
                        })
                      }
                    >
                      لغو سفارش
                    </button>
                  )}
                </>
              )}
              <a className="ord-btn" href={"/api/v1/orders/" + o.id + "/invoice/"} target="_blank" rel="noreferrer">
                مشاهده و چاپ رسید
              </a>
              <Link className="ord-btn is-quiet" to="/account">
                همه سفارش‌ها
              </Link>
            </div>
          </div>
        );
      }}
    </DataState>
  );
}
function Account() {
  return (
    <Require>
      <AccountBody />
    </Require>
  );
}
function AccountBody() {
  const { session, refresh, run } = useApp(),
    orders = useData("orders/"),
    addresses = useData("addresses/"),
    notifications = useData("notifications/");
  return (
    <Page title={"سلام، " + (session.user.first_name || session.user.username)}>
      <div className="actions">
        <Link className="button" to="/favorites">
          علاقه‌مندی‌ها
        </Link>
        {session.user.is_staff && (
          <Link className="button gold" to="/manage">
            پنل مدیریت
          </Link>
        )}
        <button
          onClick={() =>
            run(async () => {
              await api("accounts/logout/", "POST", {});
              refresh();
            })
          }
        >
          خروج
        </button>
        <button
          onClick={() =>
            run(
              () => api("newsletter/", "DELETE"),
              "اشتراک خبرنامه غیرفعال شد.",
            )
          }
        >
          لغو خبرنامه
        </button>
      </div>
      <h2>سفارش‌های من</h2>
      <DataState source={orders}>
        {(d) =>
          rows(d).length ? (
            <div className="list">
              {rows(d).map((o: any) => (
                <Link
                  className="panel order-line"
                  key={o.id}
                  to={"/orders/" + o.id}
                >
                  <span>
                    {date(o.created_at)} · {statuses[o.status]}
                  </span>
                  <strong>{money(o.total)} ←</strong>
                </Link>
              ))}
              {d.next && (
                <Link to="/track">جست‌وجوی سفارش قدیمی‌تر با شناسه ←</Link>
              )}
            </div>
          ) : (
            <Empty title="هنوز سفارشی ندارید" />
          )
        }
      </DataState>
      <h2>پیام‌های حساب</h2>
      <DataState source={notifications}>
        {(d) =>
          d.length ? (
            d.map((n: any) => (
              <div key={n.id} className="panel order-line">
                <p>{n.text}</p>
                {!n.read && (
                  <button
                    onClick={() =>
                      run(async () => {
                        await api("notifications/", "POST", { id: n.id });
                        notifications.reload();
                      })
                    }
                  >
                    خواندم
                  </button>
                )}
              </div>
            ))
          ) : (
            <p className="muted">پیامی ندارید.</p>
          )
        }
      </DataState>
      <h2>آدرس‌ها</h2>
      {rows(addresses.data).map((a: any) => (
        <div className="panel order-line" key={a.id}>
          <p>
            {a.recipient} — {a.city} — {faNum(a.street)}
          </p>
          <button
            onClick={() =>
              run(async () => {
                await api("addresses/" + a.id + "/", "DELETE");
                addresses.reload();
              })
            }
          >
            حذف
          </button>
        </div>
      ))}
      <AddressForm reload={addresses.reload} />
    </Page>
  );
}
function Favorites() {
  return (
    <Require>
      <FavoriteBody />
    </Require>
  );
}
function FavoriteBody() {
  const src = useData("favorites/"),
    { run } = useApp();
  return (
    <Page title="علاقه‌مندی‌ها">
      <DataState source={src}>
        {(d) =>
          d.length ? (
            <div className="shop-grid">
              {d.map((p: any, i: number) => (
                <div key={p.id}>
                  <ProductCard product={p} index={i} />
                  <button
                    className="text-button"
                    onClick={() =>
                      run(async () => {
                        await api("favorites/", "DELETE", { product: p.id });
                        src.reload();
                      })
                    }
                  >
                    حذف از علاقه‌مندی‌ها
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="هنوز محصولی ذخیره نکرده‌اید" />
          )
        }
      </DataState>
    </Page>
  );
}
function ArticleCard({ a }: { a: any }) {
  const { assets } = useApp();
  const asset = assets?.find((x: any) => x.key === "article-" + a.slug);
  const image = a.cover ? { image: a.cover, alt: a.cover_alt } : asset;
  return (
    <article className="article-card atelier-article" data-reveal="card">
      <Link
        className="article-image atelier-article-image"
        to={"/journal/" + a.slug}
      >
        {image ? (
          <img
            src={image.image}
            alt={image.alt || a.title}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <BrandedFallback />
        )}
        <span className="article-image-shade" aria-hidden="true" />
      </Link>
      <div className="article-copy">
        <div className="article-meta">
          {a.published_on && (
            <time dateTime={a.published_on}>{day(a.published_on)}</time>
          )}
        </div>
        <h3>
          <Link to={"/journal/" + a.slug}>{a.title}</Link>
        </h3>
        <p>{a.excerpt}</p>
        <Link className="text-button" to={"/journal/" + a.slug}>
          خواندن مقاله
        </Link>
      </div>
    </article>
  );
}
function Journal() {
  const [p, setP] = useSearchParams(),
    src = useData("articles/?" + p.toString());
  const T = usePageTexts("page-journal", JOURNAL_TEXTS);
  return (
    <Page
      title={T.title}
      description={T.description}
      className="journal-page"
    >
      <DataState source={src}>
        {(d) =>
          rows(d).length ? (
            <>
              <div className="article-grid editorial-grid">
                {rows(d).map((a: any) => (
                  <ArticleCard a={a} key={a.slug} />
                ))}
              </div>
              <Pagination data={d} params={p} setParams={setP} />
            </>
          ) : (
            <Empty title={T.empty} />
          )
        }
      </DataState>
    </Page>
  );
}
/** Keeps the browser tab title right when moving between articles without a page reload. */
function PageTitle({ text }: { text: string }) {
  useEffect(() => {
    const old = document.title;
    document.title = text;
    return () => { if (document.title === text) document.title = old; };
  }, [text]);
  return null;
}
function MoreArticles({ slug }: { slug: string }) {
  const { data } = useData("articles/");
  const list = rows(data).filter((x: any) => x.slug !== slug).slice(0, 3);
  if (!list.length) return null;
  return (
    <section className="more-articles" aria-label="مقاله‌های دیگر">
      <h2>مقاله‌های دیگر</h2>
      <div className="article-grid editorial-grid">
        {list.map((x: any) => <ArticleCard a={x} key={x.slug} />)}
      </div>
    </section>
  );
}
function ArticlePage() {
  const { assets } = useApp();
  const { slug } = useParams(),
    src = useData("articles/" + slug + "/");
  return (
    <DataState source={src}>
      {(a) => {
        const asset = assets?.find((x: any) => x.key === "article-" + a.slug);
        const image = a.cover ? { image: a.cover, alt: a.cover_alt } : asset;
        return (
          <Page
            title={a.title}
            className="article-detail-page"
          >
            <nav className="breadcrumbs" aria-label="مسیر صفحه">
              <Link to="/">خانه</Link> / <Link to="/journal">مجله آرکام</Link> /{" "}
              <span>{a.title}</span>
            </nav>
            <div className="article-intro">
              <p>{a.excerpt}</p>
              <time dateTime={a.published_on}>{day(a.published_on)}</time>
            </div>
            {image ? (
              <ImageReveal
                src={image.image}
                alt={image.alt || a.title}
                className="article-cover"
                eager
              />
            ) : (
              <BrandedFallback />
            )}
            <CinematicDivider />
            {a.blocks?.length ? (
              <article className="prose narrow atelier-prose ab-article"><ArticleBlocks blocks={a.blocks} /></article>
            ) : (
            <article className="prose narrow atelier-prose">
              {String(a.body || "").split(/\n\n+/).map((text: string, i: number) => (
                <React.Fragment key={i}>
                  {i > 0 && i % 3 === 0 && <CinematicDivider />}
                  <p data-reveal="heading">{text}</p>
                </React.Fragment>
              ))}
            </article>
            )}
            <div className="article-end" data-reveal="heading">
              <Link to="/journal" className="text-button">
                همهٔ مقاله‌ها
              </Link>
            </div>
            <MoreArticles slug={a.slug} />
            <PageTitle text={a.title + " | مجلهٔ آرکام"} />
          </Page>
        );
      }}
    </DataState>
  );
}
function ContentPage() {
  const { assets } = useApp();
  const { key } = useParams(),
    src = useData("content/" + key + "/");
  return (
    <Page
      className={key === "story" ? "story-page" : "content-page"}
      title={
        {
          story: "داستان آرکام",
          faq: "پرسش‌های متداول",
          shipping: "ارسال و مرجوعی",
          terms: "شرایط استفاده",
          privacy: "حریم خصوصی",
        }[key!] || "اطلاعات فروشگاه"
      }
    >
      {src.error ? (
        <Empty
          title="این محتوا هنوز منتشر نشده است"
          text="اطلاعات رسمی پس از تأیید مدیر فروشگاه در دسترس قرار می‌گیرد."
        />
      ) : (
        <DataState source={src}>
          {(d) => (
            <div
              className={
                key === "story"
                  ? "brand-story-wrapper"
                  : "narrow prose atelier-prose"
              }
            >
              {key === "story" ? (
                <BrandStory content={d} asset={assets?.find((x:any)=>x.key==='story-image')}/>
              ) : (
                <>
                  {d.body.split(/\n\n+/).map((text: string, i: number) => {
                    const lead = /^([^:.،؛\n]{2,40}):\s+(.+)$/s.exec(text);
                    return (
                      <p data-reveal="heading" key={i}>
                        {lead ? <><strong className="prose-lead">{lead[1]}</strong>{lead[2]}</> : text}
                      </p>
                    );
                  })}
                </>
              )}
              {Array.isArray(d.settings?.sections) && (
                <div className="faq-list">
                  {d.settings.sections.map((item: any) => (
                    <details key={item.title}>
                      <summary>{item.title}</summary>
                      <p>{item.body}</p>
                    </details>
                  ))}
                </div>
              )}
            </div>
          )}
        </DataState>
      )}
    </Page>
  );
}
function Contact() {
  const src = useData("content/contact/");
  return (
    <Page title="گفت‌وگو با آرکام">
      <div className="checkout-grid">
        <div className="prose">
          <h2>در کنار شما هستیم</h2>
          <p>
            {src.data?.body ||
              "اطلاعات رسمی تماس هنوز منتشر نشده است. پیام شما از طریق فرم در سامانه پشتیبانی ثبت می‌شود."}
          </p>
        </div>
        <AsyncForm
          submit={(d) => api("support/", "POST", d)}
          success="پیام شما برای پشتیبانی ثبت شد."
        >
          <label>
            نام
            <input name="name" required maxLength={120} />
          </label>
          <label>
            ایمیل
            <input type="email" name="email" required dir="ltr" />
          </label>
          <label>
            پیام
            <textarea name="message" required maxLength={5000} />
          </label>
          <button className="gold">ارسال پیام ←</button>
        </AsyncForm>
      </div>
    </Page>
  );
}
function Track() {
  const nav = useNavigate();
  return (
    <Require>
      <Page title="پیگیری سفارش">
        <div className="mascot-inline-head"><MascotBee pose="delivery" size={150} decorative /><p>شناسهٔ سفارش را وارد کنید تا ببینید بستهٔ عسل شما کجای مسیر است.</p></div>
        <AsyncForm
          submit={async (d) => {
            if (!/^[0-9a-f-]{36}$/i.test(d.id))
              throw Error("شناسه سفارش معتبر نیست.");
            await api("orders/" + d.id + "/");
            nav("/orders/" + d.id);
          }}
        >
          <label>
            شناسه سفارش
            <input name="id" required dir="ltr" />
          </label>
          <button className="gold">مشاهده وضعیت</button>
        </AsyncForm>
        <Link to="/account">مشاهده سفارش‌های من ←</Link>
      </Page>
    </Require>
  );
}
function NotFound() {
  const T = usePageTexts("page-common", COMMON_TEXTS);
  return (
    <Page title="صفحه پیدا نشد">
      <MascotState pose="lost" title={T.lost_title} text={T.lost_text}>
        <Link className="button gold" to="/">بازگشت به خانه</Link>
        <Link className="button" to="/products">رفتن به فروشگاه</Link>
      </MascotState>
    </Page>
  );
}
function Manage() {
  return (
    <Require staff>
      <ManageBody />
    </Require>
  );
}
function ManageBody() {
  return (
    <React.Suspense fallback={<main className="page wrap"><p className="muted">در حال باز کردن پنل مدیریت…</p></main>}>
      <AdminApp />
    </React.Suspense>
  );
}
/** Counts page views for the admin analytics (no cookies, no personal data). */
function useVisitBeacon() {
  const location = useLocation();
  const first = useRef(true);
  useEffect(() => {
    const ref = first.current ? document.referrer : "";
    first.current = false;
    const t = setTimeout(() => {
      fetch("/api/v1/track/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: location.pathname, ref }), keepalive: true, credentials: "same-origin" }).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [location.pathname]);
}
function App() {
  useVisitBeacon();
  const assetSource = useData("assets/");
  const assets = rows(assetSource.data);
  const siteContent = useData("content/");
  const [session, setSession] = useState<any>(null),
    [cart, setCart] = useState<any>(null),
    [toast, setToast] = useState(""),
    [bootError, setBootError] = useState("");
  const refreshCart = () => api("cart/").then(setCart);
  const refresh = async () => {
    await api("session/").then(setSession);
    await refreshCart();
  };
  useEffect(() => {
    refresh().catch((e) => setBootError(e.message));
  }, []);
  useBootHandoff((session !== null && (siteContent.data !== null || !!siteContent.error)) || !!bootError);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 5500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const run = async (fn: any, msg?: string) => {
    try {
      const result = await fn();
      if (msg) setToast(msg);
      return result;
    } catch (e: any) {
      setToast(e.message);
    }
  };
  const add = (variant: number, quantity = 1) =>
    run(async () => {
      const old =
        cart?.items?.find((i: any) => i.variant === variant)?.quantity || 0;
      await api("cart/", "POST", {
        variant,
        quantity: Math.min(99, old + quantity),
      });
      await refreshCart();
      flyToCart();
      return true;
    }, "به سبد خرید افزوده شد.");
  return (
    <Context.Provider
      value={{ session, cart, assets, content: rows(siteContent.data), refresh, refreshCart, run, add }}
    >
      <a className="skip" href="#content">
        رفتن به محتوای اصلی
      </a>
      <ScrollExperience />
      <SiteHeader brand={<BrandIdentity />} session={session} cart={cart} socials={rows(siteContent.data).find((c: any) => c.key === "contact")?.settings?.socials || []} />
      {bootError && (
        <div className="wrap">
          <ErrorBox message={bootError} />
          <button
            onClick={() =>
              refresh()
                .then(() => setBootError(""))
                .catch((e) => setBootError(e.message))
            }
          >
            تلاش دوباره
          </button>
        </div>
      )}
      <div id="content">
        <Boundary
          fallback={
            <Page title="خطایی رخ داد">
              <p>
                صفحه را دوباره بارگذاری کنید. سبد و سفارش‌ها در سرور محفوظ‌اند.
              </p>
              <a className="button" href="/">
                بازگشت به خانه
              </a>
            </Page>
          }
        >
          <PageTransition>
            {(displayLocation) => (
              <Routes location={displayLocation}>
                <Route path="/" element={<Home />} />
                <Route path="/products" element={<CollectionPage />} />
                <Route path="/category/:slug" element={<CollectionPage />} />
                <Route path="/products/:slug" element={<ProductPage />} />
                <Route path="/cart" element={<CartPage />} />
                <Route path="/checkout" element={<CheckoutRoute />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/pages/story" element={<StoryPage />} />
                <Route path="/account" element={<AccountPage />} />
                <Route path="/welcome" element={<Welcome />} />
                <Route path="/honey-finder" element={<HoneyFinder />} />
                <Route path="/orders/:id" element={<OrderDetail />} />
                <Route path="/favorites" element={<Favorites />} />
                <Route path="/journal" element={<Journal />} />
                <Route path="/journal/:slug" element={<ArticlePage />} />
                <Route path="/pages/:key" element={<ContentPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/track" element={<Track />} />
                <Route path="/manage" element={<Manage />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            )}
          </PageTransition>
        </Boundary>
      </div>
      <SiteFooter />
      <TabBar session={session} cart={cart} />
      {toast && <Snackbar key={toast} text={toast} onClose={() => setToast("")} />}
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <DesignProvider><App /></DesignProvider>
  </BrowserRouter>,
);
