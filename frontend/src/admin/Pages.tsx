import { useEffect, useRef, useState } from "react";
import { api, fa, rows } from "../api";
import { COMMON_TEXTS, FINDER_TEXTS, HOME_TEXTS, JOURNAL_TEXTS, mergeTexts, STORY_TEXTS } from "../v9/pageTexts";
import { AIcon, Card, Field, useNotice } from "./ui";

type Spec = { key: string; title: string; url: string; defaults: Record<string, any>; sections: { title: string; fields: [string, string, ("line" | "area")?][] }[]; lists?: Record<string, { title: string; item: string; fields: [string, string, ("line" | "area")?][] }> };

const PAGES: Spec[] = [
  {
    key: "page-home", title: "صفحهٔ اول", url: "/", defaults: HOME_TEXTS,
    sections: [
      { title: "بالای صفحه", fields: [["hero_kicker", "متن کوچک بالای تیتر"], ["hero_title", "تیتر اصلی (برای گوگل هم مهم است)"], ["hero_line", "شعار، بخش اول"], ["hero_em", "شعار، بخش طلایی"], ["hero_text", "توضیح", "area"], ["hero_shop", "دکمهٔ فروشگاه"], ["hero_finder", "دکمهٔ عسل‌یاب"]] },
      { title: "معرفی زنبور", fields: [["meet_kicker", "متن کوچک"], ["meet_line1", "تیتر، خط اول"], ["meet_line2", "تیتر، خط دوم"], ["meet_text", "توضیح", "area"], ["meet_button", "دکمه"]] },
      { title: "دربارهٔ آرکام", fields: [["about_title", "عنوان بخش"], ["about_kicker", "متن کوچک"], ["about_line1", "تیتر، خط اول"], ["about_line2", "تیتر، خط دوم"], ["about_text", "توضیح", "area"], ["about_button", "دکمه"]] },
      { title: "دسته‌بندی‌ها و محصولات", fields: [["cats_title", "عنوان دسته‌بندی‌ها"], ["cats_text", "توضیح دسته‌بندی‌ها"], ["shop_title", "عنوان محصولات"], ["shop_button", "دکمهٔ زیر محصولات"]] },
      { title: "رنگ و طعم", fields: [["details_title", "عنوان بخش"], ["details_line1", "تیتر، خط اول"], ["details_line2", "تیتر، خط دوم"], ["details_text", "توضیح", "area"], ["details_button", "دکمه"]] },
      { title: "معرفی عسل‌یاب", fields: [["finder_title", "عنوان بخش"], ["finder_kicker", "متن کوچک"], ["finder_line1", "تیتر، خط اول"], ["finder_line2", "تیتر، خط دوم"], ["finder_text", "توضیح", "area"], ["finder_button", "دکمه"]] },
      { title: "گالری", fields: [["gallery_title", "عنوان بخش"], ["gallery_note", "توضیح زیر عکس‌ها"]] },
    ],
    lists: {
      trust: { title: "نوار اعتماد زیر بنر", item: "مورد", fields: [["title", "عنوان"], ["text", "توضیح کوتاه"]] },
      facts: { title: "نوار متحرک دانستنی‌ها", item: "دانستنی", fields: [["text", "متن"]] },
      gallery: { title: "نام عکس‌های گالری", item: "عکس", fields: [["title", "نام"]] },
    },
  },
  {
    key: "page-common", title: "بخش‌های مشترک", url: "/products", defaults: COMMON_TEXTS,
    sections: [
      { title: "فروشگاه", fields: [["shop_title", "تیتر"], ["shop_text", "توضیح", "area"], ["shop_finder", "لینک عسل‌یاب"]] },
      { title: "پایین صفحه‌ها", fields: [["cta_title", "تیتر دعوت به عسل‌یاب"], ["cta_text", "توضیح", "area"], ["cta_button", "دکمه"], ["newsletter_title", "عنوان خبرنامه"], ["footer_note", "هشدار پایین سایت"]] },
      { title: "ورود", fields: [["login_title", "تیتر"], ["login_text", "توضیح"]] },
      { title: "سبد خالی", fields: [["cart_empty_title", "تیتر"], ["cart_empty_text", "توضیح"]] },
      { title: "تماس با ما", fields: [["contact_title", "تیتر"], ["contact_email_note", "توضیح زیر ایمیل"], ["contact_instagram_note", "توضیح زیر اینستاگرام"]] },
      { title: "صفحهٔ پیدا نشد", fields: [["lost_title", "تیتر"], ["lost_text", "توضیح"]] },
    ],
  },
  {
    key: "story", title: "داستان آرکام", url: "/pages/story", defaults: STORY_TEXTS,
    sections: [
      { title: "بالای صفحه", fields: [["cover_line1", "تیتر — خط اول"], ["cover_line2", "تیتر — خط دوم"], ["cover_em", "تیتر — بخش طلایی"], ["cover_lede", "متن زیر تیتر", "area"]] },
      { title: "۰۱ · سفر یک قطره", fields: [["journey_title", "تیتر بخش"], ["journey_text", "متن کوتاه", "area"]] },
      { title: "۰۲ · عسل به زبان عدد", fields: [["numbers_title", "تیتر بخش"], ["numbers_text", "متن کوتاه", "area"]] },
      { title: "۰۴ · رنگ عسل", fields: [["colors_title", "تیتر بخش"], ["colors_text", "متن کوتاه", "area"]] },
      { title: "۰۵ · باور یا واقعیت", fields: [["truths_title", "تیتر بخش"], ["truths_text", "متن کوتاه", "area"]] },
      { title: "۰۶ · نگهداری", fields: [["ritual_title", "تیتر بخش"], ["ritual_text", "متن کوتاه", "area"]] },
      { title: "پایان صفحه", fields: [["finale_title", "تیتر"], ["finale_em", "بخش طلایی تیتر"]] },
    ],
    lists: {
      journey: { title: "ایستگاه‌های سفر یک قطره", item: "ایستگاه", fields: [["title", "عنوان"], ["text", "متن", "area"]] },
      truths: { title: "کارت‌های باور یا واقعیت", item: "کارت", fields: [["myth", "باور رایج", "area"], ["fact", "واقعیت", "area"]] },
      ritual: { title: "نکته‌های نگهداری", item: "نکته", fields: [["title", "عنوان"], ["text", "متن", "area"]] },
    },
  },
  {
    key: "page-journal", title: "مجله", url: "/journal", defaults: JOURNAL_TEXTS,
    sections: [{ title: "بالای صفحهٔ مجله", fields: [["title", "تیتر"], ["description", "متن زیر تیتر", "area"], ["empty", "متن وقتی مقاله‌ای نیست"]] }],
  },
  {
    key: "page-finder", title: "عسل‌یاب", url: "/honey-finder", defaults: FINDER_TEXTS,
    sections: [
      { title: "صفحهٔ شروع", fields: [["kicker", "برچسب کوچک"], ["title", "تیتر"], ["intro", "متن معرفی", "area"], ["start", "متن دکمهٔ شروع"]] },
      { title: "صفحهٔ نتیجه", fields: [["results_title", "تیتر نتیجه"], ["results_text", "متن زیر تیتر"]] },
    ],
    lists: { questions: { title: "متن سؤال‌ها", item: "سؤال", fields: [["title", "سؤال"], ["hint", "راهنمای زیر سؤال"]] } },
  },
];

/** Pages whose whole text is one document (plus questions or short cards). */
type Doc = { key: string; title: string; url: string; note: string; list?: { field: "sections" | "items"; title: string; item: string; q: string; a: string; fixed?: boolean }; noTitle?: boolean };
const DOCS: Doc[] = [
  { key: "faq", title: "پرسش‌های متداول", url: "/pages/faq", note: "متن کوتاه بالای سؤال‌ها", list: { field: "sections", title: "سؤال‌ها", item: "سؤال", q: "سؤال", a: "جواب" } },
  { key: "contact", title: "تماس با ما", url: "/contact", note: "متن بالای صفحهٔ تماس. شماره، ایمیل و اینستاگرام را از «اطلاعات تماس» عوض کنید.", noTitle: true },
  { key: "shipping", title: "ارسال و مرجوعی", url: "/pages/shipping", note: "بین پاراگراف‌ها یک خط خالی بگذارید. اگر پاراگراف با «موضوع: » شروع شود، موضوع پررنگ می‌شود." },
  { key: "terms", title: "شرایط استفاده", url: "/pages/terms", note: "بین پاراگراف‌ها یک خط خالی بگذارید. اگر پاراگراف با «موضوع: » شروع شود، موضوع پررنگ می‌شود." },
  { key: "privacy", title: "حریم خصوصی", url: "/pages/privacy", note: "بین پاراگراف‌ها یک خط خالی بگذارید. اگر پاراگراف با «موضوع: » شروع شود، موضوع پررنگ می‌شود." },
  { key: "benefits", title: "مزیت‌های صفحهٔ محصول", url: "/products", note: "", list: { field: "items", title: "سه کارت زیر دکمهٔ خرید", item: "کارت", q: "عنوان", a: "توضیح", fixed: true }, noTitle: true },
];

export function PagesEditor() {
  const [key, setKey] = useState("page-home");
  const dirty = useRef(false);
  const spec = PAGES.find((p) => p.key === key), doc = DOCS.find((p) => p.key === key);
  const pick = (k: string) => {
    if (k === key || (dirty.current && !confirm("تغییرات این صفحه ذخیره نشده است. بدون ذخیره ادامه می‌دهید؟"))) return;
    dirty.current = false;
    setKey(k);
  };
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, []);
  return (
    <div className="ax-stack">
      <div className="ax-picker">
        {([["صفحه‌های سایت", PAGES], ["راهنما و قوانین", DOCS]] as [string, { key: string; title: string }[]][]).map(([name, list]) => (
          <div key={name}>
            <span>{name}</span>
            <div className="ax-seg" role="group" aria-label={name}>
              {list.map((p) => <button key={p.key} aria-pressed={key === p.key} onClick={() => pick(p.key)}>{p.title}</button>)}
            </div>
          </div>
        ))}
      </div>
      {spec ? <PageForm key={key} spec={spec} onDirty={(v) => { dirty.current = v; }} /> : <DocForm key={key} doc={doc!} onDirty={(v) => { dirty.current = v; }} />}
    </div>
  );
}

function DocForm({ doc, onDirty }: { doc: Doc; onDirty: (v: boolean) => void }) {
  const [c, setC] = useState<any>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [dirty, setDirtyState] = useState(false);
  const n = useNotice();
  const setDirty = (v: boolean) => { setDirtyState(v); onDirty(v); };
  useEffect(() => {
    (async () => {
      for (let page = 1; ; page++) {
        const d = await api("admin/content/?page=" + page);
        const found = rows(d).find((x: any) => x.key === doc.key);
        if (found) return setC(found);
        if (!d.next) throw new Error("این متن در سایت پیدا نشد.");
      }
    })().catch((e) => setErr(e.message));
  }, [doc.key]);
  if (err) return <p className="ax-err">{err}</p>;
  if (!c) return <div className="ax-skeleton" />;
  const L = doc.list, list: any[] = L ? (Array.isArray(c.settings?.[L.field]) ? c.settings[L.field] : []) : [];
  const set = (x: any) => { setC({ ...c, ...x }); setDirty(true); };
  const setList = (v: any[]) => set({ settings: { ...c.settings, [L!.field]: v } });
  const move = (i: number, to: number) => { const v = [...list]; [v[i], v[to]] = [v[to], v[i]]; setList(v); };
  const save = async () => {
    n.clear();
    if (L && list.some((x) => !String(x.title || "").trim() || !String(x.body || "").trim())) { n.err("هیچ «" + L.q + "» یا «" + L.a + "» نباید خالی باشد."); return; }
    setBusy(true);
    try {
      // send only what this form edits, so contact details and other settings are never overwritten
      const body: any = doc.key === "benefits" ? {} : { body: c.body };
      if (!doc.noTitle) body.title = c.title;
      if (L) body.settings = c.settings;
      setC(await api("admin/content/" + c.id + "/", "PATCH", body));
      setDirty(false); n.ok("ذخیره شد. تغییرات همین حالا روی سایت دیده می‌شود.");
    } catch (e: any) { n.err(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="ax-builder">
      <div className="ax-builder-main ax-stack">
        {doc.key !== "benefits" && (
          <Card title="متن صفحه" sub={doc.note}>
            {!doc.noTitle && <Field label="عنوان در گوگل و تب مرورگر"><input value={c.title} maxLength={180} onChange={(e) => set({ title: e.target.value })} /></Field>}
            <Field label="متن"><textarea rows={doc.list || doc.noTitle ? 4 : 18} value={c.body} onChange={(e) => set({ body: e.target.value })} /></Field>
          </Card>
        )}
        {L && (
          <Card title={L.title} actions={!L.fixed && <button onClick={() => setList([...list, { title: "", body: "" }])}><AIcon name="plus" size={16} />{L.item} جدید</button>}>
            <div className="ax-stack-sm">
              {list.map((x, i) => (
                <div className="ax-list-card" key={i}>
                  <div className="ax-block-bar">
                    <span className="ax-list-n">{L.item} {fa(i + 1)}</span>
                    {!L.fixed && (
                      <div className="ax-block-tools">
                        <button aria-label="انتقال به بالا" disabled={!i} onClick={() => move(i, i - 1)}><AIcon name="up" size={15} /></button>
                        <button aria-label="انتقال به پایین" disabled={i === list.length - 1} onClick={() => move(i, i + 1)}><AIcon name="down" size={15} /></button>
                        <button aria-label="حذف" className="is-danger" onClick={() => { if (confirm("این " + L.item + " حذف شود؟")) setList(list.filter((_, j) => j !== i)); }}><AIcon name="trash" size={15} /></button>
                      </div>
                    )}
                  </div>
                  <Field label={L.q}><input value={x.title || ""} maxLength={300} onChange={(e) => setList(list.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} /></Field>
                  <Field label={L.a}><textarea rows={3} value={x.body || ""} maxLength={3000} onChange={(e) => setList(list.map((y, j) => (j === i ? { ...y, body: e.target.value } : y)))} /></Field>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
      <aside className="ax-builder-side ax-save-side">
        <Card title={doc.title}>
          <div className="ax-stack-sm">
            <button className="gold wide" disabled={busy || !dirty} onClick={save}>{busy ? "در حال ذخیره…" : dirty ? "ذخیرهٔ تغییرات" : "ذخیره شده"}</button>
            <a className="ax-link" href={doc.url} target="_blank" rel="noreferrer"><AIcon name="eye" size={16} />دیدن صفحه در سایت</a>
            {n.view}
          </div>
        </Card>
      </aside>
    </div>
  );
}

function PageForm({ spec, onDirty }: { spec: Spec; onDirty: (v: boolean) => void }) {
  const [t, setT] = useState<any>(null), [letter, setLetter] = useState<{ title: string; body: string } | null>(null);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false), [dirty, setDirtyState] = useState(false);
  const setDirty = (v: boolean) => { setDirtyState(v); onDirty(v); };
  const n = useNotice();
  useEffect(() => {
    api("admin/pages/" + spec.key + "/").then((d) => { setT(mergeTexts(spec.defaults, d.texts)); setLetter({ title: d.title || "حرف ما", body: d.body || "" }); }).catch((e) => setErr(e.message));
  }, [spec.key]);
  if (err) return <p className="ax-err">{err}</p>;
  if (!t) return <div className="ax-skeleton" />;
  const set = (k: string, v: any) => { setT((x: any) => ({ ...x, [k]: v })); setDirty(true); };
  const input = (value: string, onChange: (v: string) => void, kind?: string, def?: string) =>
    kind === "area" ? <textarea rows={3} value={value} onChange={(e) => onChange(e.target.value)} placeholder={def} maxLength={2000} /> : <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={def} maxLength={300} />;
  const save = async () => {
    n.clear(); setBusy(true);
    // only store what differs from the default, so future default updates still show up
    const out: any = {};
    for (const k of Object.keys(spec.defaults)) {
      const d = spec.defaults[k], v = t[k];
      if (Array.isArray(d)) out[k] = d.map((item: any, i: number) => Object.fromEntries(Object.keys(item).map((f) => [f, v[i][f] !== item[f] ? v[i][f] : ""])));
      else out[k] = v !== d ? v : "";
    }
    try {
      await api("admin/pages/" + spec.key + "/", "PATCH", { texts: out, ...(spec.key === "story" && letter ? letter : {}) });
      setDirty(false); n.ok("ذخیره شد. تغییرات همین حالا روی سایت دیده می‌شود.");
    } catch (e: any) { n.err(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="ax-builder">
      <div className="ax-builder-main ax-stack">
        {spec.sections.map((sec) => (
          <Card key={sec.title} title={sec.title}>
            <div className="ax-two">{sec.fields.map(([k, l, kind]) => <Field key={k} label={l} wide={kind === "area"}>{input(t[k], (v) => set(k, v), kind, spec.defaults[k])}</Field>)}</div>
          </Card>
        ))}
        {spec.key === "story" && letter && (
          <Card title="۰۳ · نامهٔ آرکام" sub="اولین پاراگراف به‌صورت نقل‌قول بزرگ نمایش داده می‌شود. پاراگراف‌ها را با یک خط خالی از هم جدا کنید.">
            <Field label="تیتر"><input value={letter.title} onChange={(e) => { setLetter({ ...letter, title: e.target.value }); setDirty(true); }} maxLength={180} /></Field>
            <Field label="متن نامه"><textarea rows={10} value={letter.body} onChange={(e) => { setLetter({ ...letter, body: e.target.value }); setDirty(true); }} /></Field>
          </Card>
        )}
        {Object.entries(spec.lists || {}).map(([k, L]) => (
          <Card key={k} title={L.title} sub="تعدادشان ثابت است؛ متن‌ها را عوض کنید.">
            <div className="ax-list-cards">
              {t[k].map((item: any, i: number) => (
                <div className="ax-list-card" key={i}>
                  <span className="ax-list-n">{L.item} {(i + 1).toLocaleString("fa-IR")}</span>
                  {L.fields.map(([f, l, kind]) => <Field key={f} label={l}>{input(item[f], (v) => set(k, t[k].map((x: any, j: number) => (j === i ? { ...x, [f]: v } : x))), kind, spec.defaults[k][i][f])}</Field>)}
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
      <aside className="ax-builder-side ax-save-side">
        <Card title={spec.title}>
          <div className="ax-stack-sm">
            <button className="gold wide" disabled={busy || !dirty} onClick={save}>{busy ? "در حال ذخیره…" : dirty ? "ذخیرهٔ تغییرات" : "ذخیره شده"}</button>
            <a className="ax-link" href={spec.url} target="_blank" rel="noreferrer"><AIcon name="eye" size={16} />دیدن صفحه در سایت</a>
            <button className="ax-link" onClick={() => { if (confirm("همهٔ متن‌های این صفحه به متن اصلی برگردد؟")) { setT(mergeTexts(spec.defaults, {})); setDirty(true); } }}>برگرداندن به متن اصلی</button>
            {n.view}
          </div>
        </Card>
        <p className="ax-note">اگر جایی را خالی بگذارید، متن اصلی نمایش داده می‌شود.</p>
      </aside>
    </div>
  );
}
