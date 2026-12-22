import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, date, fa, money, statuses } from "../api";
import { useApp, useData } from "../appContext";
import { AIcon, Badge, BarChart, Card, Field, Kpi, RankList, shortDay, useNotice } from "./ui";
import { ProductsManager } from "./Products";
import { ArticlesManager } from "./Articles";
import { PagesEditor } from "./Pages";
import { AssetsManager, AuditList, CategoriesManager, ComingSoonSwitch, ContactForm, CouponsManager, CustomersList, OrdersManager, ReviewsManager, ShippingManager, StockManager, SupportInbox, TONE } from "./Records";
import "./admin.css";

const NAV: { group: string; items: [string, string, string][] }[] = [
  { group: "", items: [["dashboard", "داشبورد", "grid"], ["analytics", "آمار بازدید", "chart"]] },
  { group: "فروش", items: [["orders", "سفارش‌ها", "bag"], ["customers", "مشتری‌ها", "users"], ["support", "پیام‌ها", "chat"], ["reviews", "نظرها", "star"], ["coupons", "کدهای تخفیف", "tag"]] },
  { group: "محصولات", items: [["products", "عسل‌ها", "jar"], ["variants", "موجودی انبار", "box"], ["categories", "دسته‌بندی‌ها", "folder"]] },
  { group: "سایت", items: [["pages", "متن‌های سایت", "layout"], ["articles", "مجله", "pen"], ["assets", "تصویرها و لوگو", "image"]] },
  { group: "تنظیمات", items: [["contact", "اطلاعات تماس", "phone"], ["shipping", "روش‌های ارسال", "truck"], ["integrations", "درگاه و پیامک", "card"], ["audit", "گزارش تغییرات", "list"]] },
];
const TITLES: Record<string, [string, string]> = {
  dashboard: ["داشبورد", "خلاصهٔ فروش و بازدید"],
  analytics: ["آمار بازدید", "چند نفر آمده‌اند، از کجا و به کدام صفحه‌ها"],
  orders: ["سفارش‌ها", "دیدن سفارش‌ها، تغییر وضعیت و ثبت کد رهگیری"],
  customers: ["مشتری‌ها", "کسانی که در سایت حساب دارند"],
  coupons: ["کدهای تخفیف", "ساخت و ویرایش کد تخفیف"],
  shipping: ["روش‌های ارسال", "هزینه و استان‌های هر روش"],
  products: ["عسل‌ها", "نام، توضیح، قیمت و عکس هر عسل"],
  categories: ["دسته‌بندی‌ها", "گروه‌های فروشگاه"],
  variants: ["موجودی انبار", "تعداد هر وزن؛ برای تغییر، تعداد واقعی انبار را بنویسید"],
  articles: ["مجله", "نوشتن و ویرایش مقاله"],
  pages: ["متن‌های سایت", "متن صفحه‌های سایت را از اینجا عوض کنید"],
  assets: ["تصویرها و لوگو", "لوگو و عکس‌های ثابت سایت"],
  reviews: ["نظرها", "نظر خریداران پیش از نمایش روی سایت"],
  support: ["پیام‌ها", "پیام‌های فرم تماس با ما"],
  contact: ["اطلاعات تماس", "تلفن، ایمیل و اینستاگرام سایت"],
  integrations: ["درگاه پرداخت و پیامک", "اتصال به درگاه سپ و sms.ir"],
  audit: ["گزارش تغییرات", "چه چیزی، چه زمانی تغییر کرده است"],
};

export function AdminApp() {
  const { session } = useApp();
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab") === "content" ? "pages" : params.get("tab") || ""; // old address
  const tab = TITLES[asked] ? asked : "dashboard";
  const [open, setOpen] = useState(false);
  const go = (k: string, status = "") => { setParams(status ? { tab: k, status } : { tab: k }); setOpen(false); window.scrollTo({ top: 0 }); };
  const [title, sub] = TITLES[tab];
  return (
    <main className="ax" id="admin">
      <aside className={"ax-side" + (open ? " is-open" : "")} aria-label="منوی مدیریت">
        <div className="ax-brand">
          <span className="ax-brand-mark"><AIcon name="bee" size={22} /></span>
          <span><b>پنل آرکام</b><small>{session?.user?.first_name || session?.user?.username}</small></span>
          <button className="ax-side-close" onClick={() => setOpen(false)} aria-label="بستن منو"><AIcon name="close" /></button>
        </div>
        <nav>
          {NAV.map((g) => (
            <div className="ax-group" key={g.group}>
              {g.group && <span className="ax-group-title">{g.group}</span>}
              {g.items.map(([k, label, icon]) => (
                <button key={k} className={"ax-nav" + (tab === k ? " is-active" : "")} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)}>
                  <AIcon name={icon} size={19} />{label}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="ax-side-foot">
          <Link to="/" className="ax-nav"><AIcon name="eye" size={18} />دیدن سایت</Link>
          {session?.user?.is_superuser !== false && <a href="/django-admin/" target="_blank" rel="noreferrer" className="ax-nav"><AIcon name="shield" size={18} />مدیریت فنی</a>}
          <button className="ax-nav" onClick={async () => { await api("accounts/logout/", "POST", {}); location.assign("/"); }}><AIcon name="close" size={18} />خروج</button>
        </div>
      </aside>
      {open && <div className="ax-scrim" onClick={() => setOpen(false)} />}
      <section className="ax-main">
        <header className="ax-top">
          <button className="ax-menu" onClick={() => setOpen(true)} aria-label="باز کردن منو"><AIcon name="menu" /></button>
          <div>
            <h1 tabIndex={-1}>{title}</h1>
            <p>{sub}</p>
          </div>
        </header>
        <div className="ax-body" key={tab}>
          {tab === "dashboard" ? <Dashboard go={go} />
            : tab === "analytics" ? <Analytics />
            : tab === "products" ? <ProductsManager />
            : tab === "articles" ? <ArticlesManager />
            : tab === "pages" ? <PagesEditor />
            : tab === "integrations" ? <Integrations />
            : tab === "contact" ? <div className="ax-narrow"><ContactForm /><ComingSoonSwitch /></div>
            : tab === "orders" ? <OrdersManager />
            : tab === "customers" ? <CustomersList />
            : tab === "coupons" ? <CouponsManager />
            : tab === "shipping" ? <ShippingManager />
            : tab === "categories" ? <CategoriesManager />
            : tab === "variants" ? <StockManager />
            : tab === "reviews" ? <ReviewsManager />
            : tab === "support" ? <SupportInbox />
            : tab === "assets" ? <AssetsManager />
            : <AuditList />}
        </div>
      </section>
    </main>
  );
}

function delta(now: number, before: number) {
  if (!before) return now ? "اولین روز ثبت آمار" : "";
  const p = Math.round(((now - before) / before) * 100);
  return (p >= 0 ? "▲ " : "▼ ") + fa(Math.abs(p)) + "٪ نسبت به دیروز";
}

/** "1,200 تومان" with a quieter unit, so large amounts stay on one line. */
const amount = (n: any) => <>{fa(n)} <small>تومان</small></>;

function Dashboard({ go }: { go: (k: string, status?: string) => void }) {
  const d = useData("admin/dashboard/"), a = useData("admin/analytics/?days=30");
  const s = d.data, t = a.data;
  if (d.error || a.error) return <p className="ax-err">{d.error || a.error}</p>;
  if (!s || !t) return <div className="ax-skeleton" />;
  const todo = [
    s.to_prepare ? [fa(s.to_prepare) + " سفارش پرداخت‌شده برای آماده‌سازی", "orders", "paid"] : null,
    s.to_ship ? [fa(s.to_ship) + " سفارش آمادهٔ ارسال", "orders", "processing"] : null,
    s.to_review ? [fa(s.to_review) + " سفارش نیازمند بررسی مالی", "orders", "review"] : null,
    s.new_messages ? [fa(s.new_messages) + " پیام بی‌پاسخ", "support"] : null,
    s.new_reviews ? [fa(s.new_reviews) + " نظر منتظر تأیید", "reviews"] : null,
    s.low_stock?.length ? [fa(s.low_stock.length) + " مورد رو به اتمام", "variants"] : null,
  ].filter(Boolean) as [string, string, string?][];
  return (
    <div className="ax-stack">
      {todo.length > 0 && (
        <div className="ax-todo">
          <b>کارهای امروز</b>
          {todo.map(([text, k, status]) => <button key={text} className="ax-link" onClick={() => go(k, status)}>{text}</button>)}
        </div>
      )}
      <div className="ax-kpis is-three">
        <Kpi icon="users" label="بازدیدکنندهٔ امروز" value={fa(t.today.visitors)} hint={delta(t.today.visitors, t.yesterday.visitors)} tone={t.today.visitors >= t.yesterday.visitors ? "up" : "down"} />
        <Kpi icon="eye" label="بازدید صفحه‌ها (۳۰ روز)" value={fa(t.month.views)} hint={fa(t.month.visitors) + " بازدیدکننده"} />
        <Kpi icon="card" label="فروش تأییدشده" value={amount(s.paid_revenue)} hint={"امروز: " + money(s.today_revenue)} />
        <Kpi icon="bag" label="سفارش‌ها" value={fa(s.orders)} hint={fa(s.pending) + " منتظر پرداخت · " + fa(s.shipped) + " ارسال‌شده"} />
        <Kpi icon="chart" label="نرخ تبدیل (۳۰ روز)" value={t.conversion === null ? "—" : fa(t.conversion) + "٪"} hint="سفارش پرداخت‌شده به بازدیدکننده" />
        <Kpi icon="users" label="مشتریان" value={fa(s.customers)} hint="حساب ساخته‌شده در سایت" />
      </div>
      <div className="ax-cols">
        <Card title="بازدیدکننده‌های روزانه" sub="۳۰ روز گذشته" actions={<button className="ax-link" onClick={() => go("analytics")}>آمار کامل</button>}>
          <BarChart data={t.series} value={(x) => x.visitors} label={(x) => shortDay(x.day)} unit="بازدیدکننده" />
          {t.since && <p className="ax-note">آمار بازدید از {new Date(t.since + "T12:00:00").toLocaleDateString("fa-IR")} ثبت می‌شود. بازدید خود مدیران شمرده نمی‌شود.</p>}
        </Card>
        <Card title="سفارش‌های پرداخت‌شدهٔ روزانه" sub="۳۰ روز گذشته">
          <BarChart data={t.series} value={(x) => x.orders} label={(x) => shortDay(x.day)} unit="سفارش" />
        </Card>
      </div>
      <div className="ax-cols">
        <Card title="آخرین سفارش‌ها" actions={<button className="ax-link" onClick={() => go("orders")}>همهٔ سفارش‌ها</button>}>
          {s.recent_orders?.length ? (
            <div className="ax-table-wrap"><table className="ax-table is-recent">
              <thead><tr><th>گیرنده</th><th>وضعیت</th><th>مبلغ</th><th>تاریخ</th></tr></thead>
              <tbody>{s.recent_orders.map((o: any) => (
                <tr key={o.id}><td><b>{o.address?.recipient}</b></td><td><Badge tone={TONE[o.status]}>{statuses[o.status] || o.status}</Badge></td><td>{money(o.total)}</td><td title={date(o.created_at)}>{new Date(o.created_at).toLocaleDateString("fa-IR", { month: "short", day: "numeric" })}</td></tr>
              ))}</tbody>
            </table></div>
          ) : <p className="ax-empty">هنوز سفارشی ثبت نشده است.</p>}
        </Card>
        <Card title="پربازدیدترین صفحه‌ها" sub="۳۰ روز گذشته">
          <RankList items={t.pages.slice(0, 6)} />
        </Card>
      </div>
      {s.low_stock?.length > 0 && (
        <Card title="موجودی رو به اتمام" actions={<button className="ax-link" onClick={() => go("variants")}>تغییر موجودی</button>}>
          <div className="ax-table-wrap"><table className="ax-table">
            <thead><tr><th>عسل</th><th>وزن</th><th>موجودی</th><th>رزرو</th></tr></thead>
            <tbody>{s.low_stock.map((v: any, i: number) => <tr key={i}><td><b>{v.product__name}</b></td><td>{fa(v.weight_g)} گرم</td><td>{fa(v.stock)}</td><td>{fa(v.reserved)}</td></tr>)}</tbody>
          </table></div>
        </Card>
      )}
    </div>
  );
}

function Analytics() {
  const [days, setDays] = useState(30);
  const a = useData("admin/analytics/?days=" + days);
  const t = a.data;
  return (
    <div className="ax-stack">
      <div className="ax-seg" role="group" aria-label="بازهٔ زمانی">
        {[[7, "۷ روز"], [30, "۳۰ روز"], [90, "۳ ماه"], [365, "یک سال"]].map(([n, l]) => <button key={n} aria-pressed={days === n} onClick={() => setDays(Number(n))}>{l}</button>)}
      </div>
      {a.error ? <p className="ax-err">{a.error}</p> : !t ? <div className="ax-skeleton" /> : (
        <>
          <div className="ax-kpis">
            <Kpi icon="users" label="امروز" value={fa(t.today.visitors) + " نفر"} hint={fa(t.today.views) + " بازدید صفحه"} />
            <Kpi icon="users" label="دیروز" value={fa(t.yesterday.visitors) + " نفر"} hint={fa(t.yesterday.views) + " بازدید صفحه"} />
            <Kpi icon="chart" label="۷ روز گذشته" value={fa(t.week.visitors) + " نفر"} hint={fa(t.week.views) + " بازدید صفحه"} />
            <Kpi icon="chart" label="۳۰ روز گذشته" value={fa(t.month.visitors) + " نفر"} hint={fa(t.month.views) + " بازدید صفحه"} />
            <Kpi icon="phone" label="سهم موبایل (۳۰ روز)" value={t.month.visitors ? fa(Math.round((t.month.mobile / t.month.visitors) * 100)) + "٪" : "—"} />
          </div>
          <Card title="بازدیدکننده‌های روزانه" sub="هر نفر در هر روز یک بار شمرده می‌شود">
            <BarChart data={t.series} value={(x) => x.visitors} label={(x) => shortDay(x.day)} unit="بازدیدکننده" height={220} />
          </Card>
          <Card title="بازدید صفحه‌ها در روز" sub="همهٔ صفحه‌هایی که باز شده‌اند">
            <BarChart data={t.series} value={(x) => x.views} label={(x) => shortDay(x.day)} unit="بازدید" />
          </Card>
          <div className="ax-cols">
            <Card title="پربازدیدترین صفحه‌ها"><RankList items={t.pages} /></Card>
            <Card title="بازدیدکننده‌ها از کجا آمده‌اند" sub="اولین ورود هر نفر در روز"><RankList items={t.sources} /></Card>
          </div>
          <details className="ax-details">
            <summary>جدول روزانه (بازدید، بازدیدکننده، سفارش، فروش)</summary>
            <div className="ax-table-wrap"><table className="ax-table">
              <thead><tr><th>روز</th><th>بازدیدکننده</th><th>بازدید صفحه</th><th>سفارش پرداخت‌شده</th><th>فروش</th></tr></thead>
              <tbody>{t.series.slice().reverse().map((x: any) => <tr key={x.day}><td>{new Date(x.day + "T12:00:00").toLocaleDateString("fa-IR")}</td><td>{fa(x.visitors)}</td><td>{fa(x.views)}</td><td>{fa(x.orders)}</td><td>{money(x.revenue)}</td></tr>)}</tbody>
            </table></div>
          </details>
          <p className="ax-note">حریم خصوصی: برای شمارش، هیچ IP یا اطلاعات شخصی ذخیره نمی‌شود؛ فقط عدد روزانه و صفحه‌ها نگه داشته می‌شود. ربات‌ها و بازدید مدیران شمرده نمی‌شوند.</p>
        </>
      )}
    </div>
  );
}

function Integrations() {
  const [d, setD] = useState<any>(null), [err, setErr] = useState("");
  const [pay, setPay] = useState<any>({}), [sms, setSms] = useState<any>({});
  const [busy, setBusy] = useState(false), [testPhone, setTestPhone] = useState("");
  const n1 = useNotice(), n2 = useNotice(), n3 = useNotice();
  const load = (x: any) => { setD(x); setPay({ provider: x.payment.provider, sep_terminal_id: x.payment.sep_terminal_id, zarinpal_merchant_id: x.payment.zarinpal_merchant_id }); setSms({ provider: x.sms.provider, kavenegar_api_key: x.sms.kavenegar_api_key, kavenegar_template: x.sms.kavenegar_template, smsir_api_key: x.sms.smsir_api_key, smsir_template_id: x.sms.smsir_template_id, smsir_code_param: x.sms.smsir_code_param, smsir_autofill_param: x.sms.smsir_autofill_param }); };
  useEffect(() => { api("admin/integrations/").then(load).catch((e) => setErr(e.message)); }, []);
  if (err) return <p className="ax-err">{err}</p>;
  if (!d) return <div className="ax-skeleton" />;
  const lock = !d.can_edit;
  const save = async (body: any, n: ReturnType<typeof useNotice>, msg: string) => {
    setBusy(true); n.clear();
    try { load(await api("admin/integrations/", "PATCH", body)); n.ok(msg); } catch (e: any) { n.err(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="ax-stack ax-narrow">
      {lock && <p className="ax-warn">فقط مدیر اصلی (superuser) می‌تواند این بخش را تغییر دهد.</p>}
      <Card title={<>درگاه پرداخت {d.payment.ready ? <Badge tone="ok">فعال و آماده</Badge> : d.payment.provider === "disabled" ? <Badge tone="muted">خاموش</Badge> : <Badge tone="warn">ناقص</Badge>}</>} sub="پرداخت آنلاین مشتری‌ها از این درگاه انجام می‌شود.">
        <form className="ax-form" onSubmit={(e) => { e.preventDefault(); save({ payment_provider: pay.provider, sep_terminal_id: pay.sep_terminal_id, zarinpal_merchant_id: pay.zarinpal_merchant_id }, n1, pay.provider === "disabled" ? "پرداخت آنلاین خاموش شد." : "درگاه ذخیره شد. از همین حالا پرداخت با این درگاه انجام می‌شود."); }}>
          <fieldset disabled={busy || lock}>
            <Field label="درگاه فعال">
              <select value={pay.provider} onChange={(e) => setPay({ ...pay, provider: e.target.value })}>
                <option value="disabled">خاموش (پرداخت آنلاین غیرفعال)</option>
                <option value="sep">بانک سامان — سپ</option>
                <option value="zarinpal">زرین‌پال</option>
              </select>
            </Field>
            {pay.provider !== "zarinpal" && (
              <Field label="شمارهٔ ترمینال سپ" hint="بعد از تأیید قرارداد، سپ این شماره را پیامک یا ایمیل می‌کند (۸ رقم).">
                <input dir="ltr" inputMode="numeric" value={pay.sep_terminal_id} onChange={(e) => setPay({ ...pay, sep_terminal_id: e.target.value })} placeholder="13xxxxxx" />
              </Field>
            )}
            {pay.provider === "zarinpal" && (
              <Field label="مرچنت کد زرین‌پال" hint="برای حفظ امنیت فقط ۴ نویسهٔ آخر نشان داده می‌شود؛ برای تغییر، کد کامل جدید را بنویسید.">
                <input dir="ltr" value={pay.zarinpal_merchant_id} onChange={(e) => setPay({ ...pay, zarinpal_merchant_id: e.target.value })} />
              </Field>
            )}
            <dl className="ax-facts">
              <div><dt>آدرس بازگشت (Callback)</dt><dd dir="ltr">{d.payment.callback_url}</dd></div>
              <div><dt>IP سرور ثبت‌شده در سپ</dt><dd dir="ltr">{d.payment.server_ip}</dd></div>
            </dl>
            <button className="gold">ذخیرهٔ درگاه</button>
          </fieldset>
          {n1.view}
        </form>
      </Card>
      <Card title={<>پنل پیامک {d.sms.ready ? <Badge tone="ok">فعال</Badge> : <Badge tone="muted">خاموش</Badge>}</>} sub="برای ورود مشتری با کد پیامکی. کد با قالب تأییدشدهٔ پنل پیامک فرستاده می‌شود.">
        <form className="ax-form" onSubmit={(e) => { e.preventDefault(); const { provider, ...fields } = sms; save({ sms_provider: provider, ...fields }, n2, provider === "disabled" ? "ورود پیامکی خاموش است." : "پنل پیامک ذخیره شد. ورود با کد پیامکی در سایت فعال است."); }}>
          <fieldset disabled={busy || lock}>
            <Field label="سرویس پیامک">
              <select value={sms.provider} onChange={(e) => setSms({ ...sms, provider: e.target.value })}>
                <option value="disabled">خاموش (ورود با کد پیامکی غیرفعال)</option>
                <option value="smsir">sms.ir</option>
                <option value="kavenegar">کاوه‌نگار</option>
              </select>
            </Field>
            {sms.provider !== "kavenegar" && (
              <>
                <Field label="کلید API در sms.ir" hint="پنل sms.ir ← برنامه‌نویسان ← لیست کلیدهای API. برای امنیت فقط ۴ نویسهٔ آخر نشان داده می‌شود؛ برای تغییر، کلید کامل جدید را بنویسید.">
                  <input dir="ltr" value={sms.smsir_api_key} onChange={(e) => setSms({ ...sms, smsir_api_key: e.target.value })} autoComplete="off" />
                </Field>
                <Field label="شناسهٔ قالب (Template ID)" hint="پنل sms.ir ← برنامه‌نویسان ← ارسال سریع ← لیست قالب‌ها. این شناسه فقط عدد است.">
                  <input dir="ltr" inputMode="numeric" value={sms.smsir_template_id} onChange={(e) => setSms({ ...sms, smsir_template_id: e.target.value })} placeholder="123456" />
                </Field>
                <Field label="نام متغیر کد" hint={<>همان نامی که در متن قالب بین دو # نوشته‌اید؛ مثلاً برای <bdi dir="ltr">#CODE#</bdi> بنویسید <bdi dir="ltr">CODE</bdi>.</>}>
                  <input dir="ltr" value={sms.smsir_code_param} onChange={(e) => setSms({ ...sms, smsir_code_param: e.target.value })} placeholder="CODE" />
                </Field>
                <Field label="نام متغیر پر شدن خودکار (اختیاری)" hint={<>فقط اگر خط آخر قالب <bdi dir="ltr">@arkam.shop #OTP#</bdi> است، بنویسید <bdi dir="ltr">OTP</bdi>. اگر قالب این خط را ندارد، خالی بگذارید.</>}>
                  <input dir="ltr" value={sms.smsir_autofill_param} onChange={(e) => setSms({ ...sms, smsir_autofill_param: e.target.value })} placeholder="OTP" />
                </Field>
                <dl className="ax-facts"><div><dt>IP سرور سایت (اگر کلید را به IP محدود می‌کنید)</dt><dd dir="ltr">{d.payment.server_ip}</dd></div></dl>
              </>
            )}
            {sms.provider === "kavenegar" && (
              <>
                <Field label="کلید API کاوه‌نگار" hint="از پنل کاوه‌نگار ← تنظیمات ← کلید API. برای امنیت فقط ۴ نویسهٔ آخر نشان داده می‌شود.">
                  <input dir="ltr" value={sms.kavenegar_api_key} onChange={(e) => setSms({ ...sms, kavenegar_api_key: e.target.value })} autoComplete="off" />
                </Field>
                <Field label="نام قالب (Template)" hint="قالبی که در کاوه‌نگار با متغیر %token ساخته‌اید؛ مثلاً: «کد ورود شما به آرکام: %token».">
                  <input dir="ltr" value={sms.kavenegar_template} onChange={(e) => setSms({ ...sms, kavenegar_template: e.target.value })} placeholder="arkam-login" />
                </Field>
              </>
            )}
            <button className="gold">ذخیرهٔ پنل پیامک</button>
          </fieldset>
          {n2.view}
        </form>
        {d.sms.ready && !lock && (
          <form className="ax-inline" onSubmit={async (e) => { e.preventDefault(); n3.clear(); try { await api("admin/integrations/test-sms/", "POST", { phone: testPhone }); n3.ok("پیامک آزمایشی (کد ۱۲۳۴۵) فرستاده شد."); } catch (x: any) { n3.err(x.message); } }}>
            <Field label="ارسال پیامک آزمایشی"><input dir="ltr" inputMode="numeric" value={testPhone} onChange={(e) => setTestPhone(e.target.value)} placeholder="09xxxxxxxxx" /></Field>
            <button>ارسال آزمایشی</button>
            {n3.view}
          </form>
        )}
      </Card>
      <p className="ax-note">کلیدها و کدها فقط روی سرور نگه داشته می‌شوند و در گزارش تغییرات هم ثبت نمی‌شوند؛ فقط نام بخشی که عوض شده ثبت می‌شود.</p>
    </div>
  );
}
