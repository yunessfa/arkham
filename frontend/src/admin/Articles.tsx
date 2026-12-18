import { useEffect, useState } from "react";
import { api, date, day, fa, rows } from "../api";
import { useData } from "../appContext";
import { ArticleBlocks, type Block } from "../v9/ArticleBlocks";
import { AIcon, Badge, Card, Field, ImageDrop, Toggle, toLatin, uploadMedia, useNotice } from "./ui";

const slugify = (s: string) => toLatin(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

const TYPES: [string, string, string, Block][] = [
  ["heading", "تیتر", "heading", { type: "heading", text: "", level: "2" }],
  ["paragraph", "پاراگراف", "page", { type: "paragraph", text: "" }],
  ["image", "عکس", "image", { type: "image", url: "", alt: "", caption: "" }],
  ["quote", "نقل‌قول", "quote", { type: "quote", text: "", author: "" }],
  ["list", "فهرست", "list", { type: "list", items: [""] }],
  ["callout", "کادر نکته", "bulb", { type: "callout", tone: "tip", title: "", text: "" }],
  ["product", "معرفی محصول", "jar", { type: "product", slug: "" }],
  ["cta", "دکمه", "link", { type: "cta", label: "رفتن به فروشگاه", href: "/products" }],
  ["divider", "جداکننده", "minus", { type: "divider" }],
];
const label = (t: string) => TYPES.find((x) => x[0] === t)?.[1] || t;

type State = "draft" | "scheduled" | "live";
const stateOf = (a: any): State => (!a.published ? "draft" : a.publish_at && new Date(a.publish_at) > new Date() ? "scheduled" : "live");
const StateBadge = ({ a }: { a: any }) => { const s = stateOf(a); return s === "live" ? <Badge tone="ok">روی سایت</Badge> : s === "scheduled" ? <Badge tone="gold">{date(a.publish_at)}</Badge> : <Badge>پیش‌نویس</Badge>; };
/** datetime-local value <-> ISO time, in the browser's own time zone. */
const toLocal = (iso: string) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

async function allArticles(): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; ; page++) {
    const d = await api("admin/articles/?page=" + page);
    out.push(...rows(d));
    if (!d.next) return out;
  }
}

/** 9:00 in Tehran on the first day after today with no article waiting (Iran stays on UTC+3:30). */
function nextFreeSlot(list: any[], skipId?: number) {
  const dayKey = (t: number) => new Date(t + 3.5 * 3600000).toISOString().slice(0, 10);
  const taken = new Set(list.filter((x) => x.id !== skipId && stateOf(x) === "scheduled").map((x) => dayKey(new Date(x.publish_at).getTime())));
  for (let t = Date.now() + 86400000; ; t += 86400000) if (!taken.has(dayKey(t))) return dayKey(t) + "T09:00:00+03:30";
}

export function ArticlesManager() {
  const [items, setItems] = useState<any[] | null>(null), [error, setError] = useState("");
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const load = () => { allArticles().then(setItems).catch((e) => setError(e.message)); };
  useEffect(load, []);
  if (editing !== null) return <ArticleEditor id={editing} list={items || []} onClose={() => { setEditing(null); load(); }} onCreated={setEditing} />;
  const by = (s: State) => (items || []).filter((a) => stateOf(a) === s);
  const queue = by("scheduled").sort((a, b) => +new Date(a.publish_at) - +new Date(b.publish_at));
  const live = by("live").sort((a, b) => +new Date(b.publish_at || b.updated_at) - +new Date(a.publish_at || a.updated_at));
  const section = (title: string, sub: string, list: any[]) => list.length > 0 && (
    <section className="ax-stack-sm">
      <div className="ax-group-head"><h3>{title} <span>{fa(list.length)}</span></h3><p>{sub}</p></div>
      <div className="ax-articles">
        {list.map((a: any) => (
          <button key={a.id} className="ax-article" onClick={() => setEditing(a.id)}>
            <span className="ax-article-img">{a.cover ? <img src={a.cover} alt="" loading="lazy" /> : <AIcon name="pen" size={28} />}</span>
            <span className="ax-article-info">
              <b>{a.title}</b>
              <small>{a.excerpt}</small>
              <span><StateBadge a={a} />{stateOf(a) === "live" && <small>{day(a.publish_at || a.updated_at)}</small>}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
  return (
    <div className="ax-stack">
      <div className="ax-toolbar">
        <p className="ax-note">{queue.length ? <>{fa(queue.length)} مقاله در صف است و هر کدام سر وقتش خودکار منتشر می‌شود. صف تا {day(queue[queue.length - 1].publish_at)} پر است.</> : "صف انتشار خالی است. برای انتشار خودکار، در صفحهٔ مقاله «گذاشتن در صف» را بزنید."}</p>
        <button className="gold ax-push" onClick={() => setEditing("new")}><AIcon name="plus" size={18} />مقالهٔ جدید</button>
      </div>
      {error && <p className="ax-err">{error}</p>}
      {!items ? !error && <div className="ax-skeleton" /> : !items.length ? <p className="ax-empty">هنوز مقاله‌ای ننوشته‌اید.</p> : (
        <>
          {section("در صف انتشار", "به ترتیب تاریخ؛ پیش از انتشار می‌توانید متن و تاریخ را عوض کنید.", queue)}
          {section("پیش‌نویس‌ها", "فقط شما می‌بینید.", by("draft"))}
          {section("روی سایت", "در مجله دیده می‌شوند.", live)}
        </>
      )}
    </div>
  );
}

function ArticleEditor({ id, list, onClose, onCreated }: { id: number | "new"; list: any[]; onClose: () => void; onCreated: (id: number) => void }) {
  const isNew = id === "new";
  const [a, setA] = useState<any>(isNew ? { title: "", slug: "", excerpt: "", blocks: [{ type: "paragraph", text: "" }], published: false, publish_at: null, cover: null, cover_alt: "" } : null);
  const [err, setErr] = useState(""), [busy, setBusy] = useState(false), [preview, setPreview] = useState(false), [dirty, setDirty] = useState(false);
  const n = useNotice();
  useEffect(() => {
    if (isNew) return;
    api("admin/articles/" + id + "/").then((x) => {
      // older articles were plain text: turn their paragraphs into blocks
      const blocks = x.blocks?.length ? x.blocks : String(x.body || "").split(/\n\s*\n/).map((t: string) => t.trim()).filter(Boolean).map((t: string) => ({ type: "paragraph", text: t }));
      setA({ ...x, blocks });
    }).catch((e) => setErr(e.message));
  }, [id]);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  if (err) return <p className="ax-err">{err}</p>;
  if (!a) return <div className="ax-skeleton" />;
  const set = (k: string, v: any) => { setA((x: any) => ({ ...x, [k]: v })); setDirty(true); };
  const setBlocks = (fn: (b: Block[]) => Block[]) => { setA((x: any) => ({ ...x, blocks: fn(x.blocks) })); setDirty(true); };
  // change: undefined keeps the current state; otherwise it sets whether and when the article appears
  const save = async (change?: { published: boolean; publish_at: string | null }) => {
    n.clear(); setBusy(true);
    try {
      const blocks = a.blocks.filter((b: Block) => b.type === "divider" || b.type === "product" ? (b.type !== "product" || b.slug) : b.type === "list" ? (b.items || []).some((i) => i.trim()) : b.type === "image" ? b.url : b.type === "cta" ? b.label && b.href : (b.text || "").trim());
      const slug = a.slug || slugify(a.title) || "article-" + Date.now().toString(36);
      const body = { title: a.title, slug, excerpt: a.excerpt, blocks: blocks.map((b: Block) => b.type === "list" ? { ...b, items: (b.items || []).filter((i) => i.trim()) } : b), published: change ? change.published : a.published, publish_at: change ? change.publish_at : a.publish_at, cover_alt: a.cover_alt || a.title };
      const out = await api("admin/articles/" + (a.id ? a.id + "/" : ""), a.id ? "PATCH" : "POST", body);
      setA({ ...out, blocks: out.blocks }); setDirty(false);
      const st = stateOf(out);
      n.ok(!change ? "ذخیره شد." : st === "live" ? "منتشر شد و در مجله دیده می‌شود." : st === "scheduled" ? "در صف است و " + date(out.publish_at) + " خودکار منتشر می‌شود." : "به پیش‌نویس برگشت.");
      if (isNew) onCreated(out.id);
    } catch (e: any) { n.err(e.message); } finally { setBusy(false); }
  };
  const uploadCover = async (files: File[]) => {
    if (!a.id) { n.err("اول مقاله را یک بار ذخیره کنید، بعد عکس کاور را بگذارید."); return; }
    setBusy(true); n.clear();
    try { const fd = new FormData(); fd.append("cover", files[0]); fd.append("cover_alt", a.cover_alt || a.title); const out = await api("admin/articles/" + a.id + "/", "PATCH", fd); setA((x: any) => ({ ...x, cover: out.cover })); n.ok("عکس کاور ذخیره شد."); }
    catch (e: any) { n.err(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="ax-stack">
      <div className="ax-editor-head">
        <button className="ax-back" onClick={() => { if (!dirty || confirm("تغییرات ذخیره‌نشده از بین می‌رود. خارج می‌شوید؟")) onClose(); }}><AIcon name="up" size={16} />همهٔ مقاله‌ها</button>
        <h2>{a.title || "مقالهٔ جدید"} <StateBadge a={a} /> {dirty && <Badge tone="warn">ذخیره‌نشده</Badge>}</h2>
        <div className="ax-card-actions">
          <button onClick={() => setPreview(!preview)}><AIcon name="eye" size={16} />{preview ? "ویرایش" : "پیش‌نمایش"}</button>
          {a.id && stateOf(a) === "live" && <a className="ax-link" href={"/journal/" + a.slug} target="_blank" rel="noreferrer">دیدن در سایت</a>}
        </div>
      </div>
      <div className="ax-builder">
        <div className="ax-builder-main">
          {preview ? (
            <div className="ax-preview">
              {a.cover && <img className="ax-preview-cover" src={a.cover} alt="" />}
              <h1>{a.title}</h1>
              {a.excerpt && <p className="ax-preview-lede">{a.excerpt}</p>}
              <article className="prose narrow atelier-prose ab-article"><ArticleBlocks blocks={a.blocks} /></article>
            </div>
          ) : (
            <>
              <Card title="عنوان و خلاصه">
                <Field label="عنوان مقاله"><input className="ax-title-input" required maxLength={180} value={a.title} onChange={(e) => set("title", e.target.value)} placeholder="مثلاً: شکرک زدن عسل؛ نشانهٔ تقلب یا طبیعی؟" /></Field>
                <Field label="خلاصه (زیر عنوان، در فهرست مجله و گوگل)" hint={fa((a.excerpt || "").length) + " از ۳۰۰ نویسه"}><textarea rows={2} maxLength={300} value={a.excerpt} onChange={(e) => set("excerpt", e.target.value)} /></Field>
              </Card>
              <div className="ax-blocks">
                {a.blocks.map((b: Block, i: number) => (
                  <BlockEditor key={i} b={b} i={i} count={a.blocks.length}
                    change={(nb) => setBlocks((bs) => bs.map((x, j) => (j === i ? nb : x)))}
                    move={(to) => setBlocks((bs) => { const c = bs.slice(); const [x] = c.splice(i, 1); c.splice(to, 0, x); return c; })}
                    remove={() => setBlocks((bs) => bs.filter((_, j) => j !== i))}
                    dup={() => setBlocks((bs) => { const c = bs.slice(); c.splice(i + 1, 0, JSON.parse(JSON.stringify(b))); return c; })}
                    insert={(nb) => setBlocks((bs) => { const c = bs.slice(); c.splice(i + 1, 0, nb); return c; })}
                  />
                ))}
                <AddBlock add={(nb) => setBlocks((bs) => [...bs, nb])} always />
              </div>
            </>
          )}
        </div>
        <aside className="ax-builder-side">
          <Card title="انتشار">
            <div className="ax-stack-sm">
              <button className="gold wide" disabled={busy || !a.title} onClick={() => save()}>{busy ? "در حال ذخیره…" : "ذخیره"}</button>
              {stateOf(a) !== "live" && <button className="wide" disabled={busy || !a.title} onClick={() => save({ published: true, publish_at: new Date().toISOString() })}>انتشار همین حالا</button>}
              {stateOf(a) === "draft" && <button className="wide" disabled={busy || !a.title} onClick={async () => { try { await save({ published: true, publish_at: nextFreeSlot(await allArticles(), a.id) }); } catch (e: any) { n.err(e.message); } }}>گذاشتن در صف (اولین روز خالی، ساعت ۹)</button>}
              {stateOf(a) === "scheduled" && (
                <Field label="زمان انتشار خودکار" hint={date(a.publish_at)}>
                  <input type="datetime-local" dir="ltr" value={toLocal(a.publish_at)} onChange={(e) => { if (e.target.value) set("publish_at", new Date(e.target.value).toISOString()); }} />
                </Field>
              )}
              {a.published && <button className="wide" disabled={busy} onClick={() => save({ published: false, publish_at: null })}>برگرداندن به پیش‌نویس</button>}
              {n.view}
            </div>
          </Card>
          <Card title="آدرس مقاله">
            <Field label="نامک انگلیسی" hint={a.slug ? <span dir="ltr">arkam.shop/journal/{a.slug}</span> : "خالی بماند، هنگام ذخیره خودکار ساخته می‌شود."}>
              <div className="ax-affix"><input dir="ltr" pattern="[a-z0-9-]+" maxLength={60} value={a.slug} onChange={(e) => set("slug", slugify(e.target.value))} placeholder="honey-crystallization" />{!a.slug && <button type="button" onClick={() => set("slug", slugify(a.title) || "article-" + Date.now().toString(36))}>ساختن</button>}</div>
            </Field>
          </Card>
          <Card title="عکس کاور" sub="بالای مقاله، در فهرست مجله و هنگام اشتراک لینک.">
            {a.cover && <img className="ax-cover" src={a.cover} alt="" />}
            <ImageDrop multiple={false} onFiles={uploadCover} busy={busy} label={a.cover ? "عوض کردن کاور" : "انتخاب عکس کاور"} />
            <Field label="توضیح عکس کاور"><input maxLength={180} value={a.cover_alt || ""} onChange={(e) => set("cover_alt", e.target.value)} /></Field>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function AddBlock({ add, always = false }: { add: (b: Block) => void; always?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={"ax-add" + (always ? " is-always" : "") + (open ? " is-open" : "")}>
      <button type="button" className="ax-add-btn" onClick={() => setOpen(!open)} aria-expanded={open}><AIcon name="plus" size={16} />{always ? "افزودن بلوک" : ""}</button>
      {open && (
        <div className="ax-add-menu">
          {TYPES.map(([t, l, icon, tpl]) => <button key={t} type="button" onClick={() => { add(JSON.parse(JSON.stringify(tpl))); setOpen(false); }}><AIcon name={icon} size={18} />{l}</button>)}
        </div>
      )}
    </div>
  );
}

function BlockEditor({ b, i, count, change, move, remove, dup, insert }: { b: Block; i: number; count: number; change: (b: Block) => void; move: (to: number) => void; remove: () => void; dup: () => void; insert: (b: Block) => void }) {
  const set = (k: keyof Block, v: any) => change({ ...b, [k]: v });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const products = useData(b.type === "product" ? "admin/catalog/" : null).data || [];
  const lib = useData(b.type === "image" && !b.url ? "admin/media/" : null);
  return (
    <>
      <div className={"ax-block is-" + b.type}>
        <div className="ax-block-bar">
          <span className="ax-block-type">{label(b.type)}</span>
          <span className="ax-block-tools">
            <button type="button" onClick={() => move(i - 1)} disabled={i === 0} aria-label="بالاتر"><AIcon name="up" size={15} /></button>
            <button type="button" onClick={() => move(i + 1)} disabled={i === count - 1} aria-label="پایین‌تر"><AIcon name="down" size={15} /></button>
            <button type="button" onClick={dup} aria-label="تکثیر"><AIcon name="plus" size={15} /></button>
            <button type="button" className="is-danger" onClick={() => { if (!(b.text || b.url || b.items?.some(Boolean)) || confirm("این بلوک حذف شود؟")) remove(); }} aria-label="حذف"><AIcon name="trash" size={15} /></button>
          </span>
        </div>
        {b.type === "heading" && (
          <div className="ax-inline">
            <input className="ax-h-input" value={b.text} onChange={(e) => set("text", e.target.value)} placeholder="متن تیتر" maxLength={200} />
            <select value={b.level} onChange={(e) => set("level", e.target.value)} aria-label="اندازهٔ تیتر"><option value="2">تیتر بزرگ</option><option value="3">تیتر کوچک</option></select>
          </div>
        )}
        {b.type === "paragraph" && <textarea rows={Math.min(14, Math.max(3, Math.ceil((b.text || "").length / 90)))} value={b.text} onChange={(e) => set("text", e.target.value)} placeholder="متن پاراگراف…" maxLength={6000} />}
        {b.type === "quote" && <><textarea rows={3} value={b.text} onChange={(e) => set("text", e.target.value)} placeholder="متن نقل‌قول" /><input value={b.author} onChange={(e) => set("author", e.target.value)} placeholder="گوینده (اختیاری)" maxLength={120} /></>}
        {b.type === "callout" && (
          <>
            <div className="ax-inline">
              <select value={b.tone} onChange={(e) => set("tone", e.target.value)} aria-label="نوع کادر"><option value="tip">نکته / می‌دانستید؟</option><option value="warn">هشدار</option></select>
              <input value={b.title} onChange={(e) => set("title", e.target.value)} placeholder="عنوان کادر (اختیاری)" maxLength={200} />
            </div>
            <textarea rows={3} value={b.text} onChange={(e) => set("text", e.target.value)} placeholder="متن کادر" />
          </>
        )}
        {b.type === "list" && (
          <div className="ax-list-edit">
            {(b.items || []).map((it, j) => (
              <div className="ax-inline" key={j}>
                <span className="ax-dot">•</span>
                <input value={it} onChange={(e) => set("items", (b.items || []).map((x, k) => (k === j ? e.target.value : x)))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const c = (b.items || []).slice(); c.splice(j + 1, 0, ""); set("items", c); } }} placeholder="یک مورد" maxLength={600} />
                <button type="button" onClick={() => set("items", (b.items || []).filter((_, k) => k !== j))} aria-label="حذف مورد"><AIcon name="close" size={14} /></button>
              </div>
            ))}
            <button type="button" className="ax-link" onClick={() => set("items", [...(b.items || []), ""])}><AIcon name="plus" size={14} />مورد جدید</button>
          </div>
        )}
        {b.type === "image" && (
          b.url ? (
            <div className="ax-img-block">
              <img src={b.url} alt="" />
              <div className="ax-stack-sm">
                <input value={b.alt} onChange={(e) => set("alt", e.target.value)} placeholder="توضیح عکس برای گوگل و نابینایان" maxLength={180} />
                <input value={b.caption} onChange={(e) => set("caption", e.target.value)} placeholder="زیرنویس زیر عکس (اختیاری)" maxLength={300} />
                <button type="button" className="ax-link" onClick={() => set("url", "")}>عوض کردن عکس</button>
              </div>
            </div>
          ) : (
            <>
              <ImageDrop multiple={false} busy={busy} onFiles={async (f) => { setBusy(true); setErr(""); try { const m = await uploadMedia(f[0], b.alt || ""); change({ ...b, url: m.url }); } catch (e: any) { setErr(e.message); } finally { setBusy(false); } }} />
              {err && <p className="ax-err">{err}</p>}
              {(lib.data || []).length > 0 && (
                <details className="ax-details"><summary>انتخاب از عکس‌هایی که قبلاً بارگذاری شده</summary>
                  <div className="ax-lib">{lib.data.map((m: any) => <button type="button" key={m.id} onClick={() => change({ ...b, url: m.url, alt: b.alt || m.alt })}><img src={m.url} alt={m.alt} loading="lazy" /></button>)}</div>
                </details>
              )}
            </>
          )
        )}
        {b.type === "product" && (
          <select value={b.slug} onChange={(e) => set("slug", e.target.value)} aria-label="محصول">
            <option value="">یک محصول انتخاب کنید…</option>
            {products.filter((p: any) => p.active).map((p: any) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
          </select>
        )}
        {b.type === "cta" && (
          <div className="ax-inline">
            <input value={b.label} onChange={(e) => set("label", e.target.value)} placeholder="متن دکمه" maxLength={80} />
            <select value={b.href} onChange={(e) => set("href", e.target.value)} aria-label="مقصد دکمه">
              <option value="/products">فروشگاه</option><option value="/honey-finder">عسل‌یاب</option><option value="/pages/story">داستان آرکام</option><option value="/journal">مجله</option><option value="/contact">تماس با ما</option>
              {products.length === 0 && b.href && !["/products", "/honey-finder", "/pages/story", "/journal", "/contact"].includes(b.href) && <option value={b.href}>{b.href}</option>}
            </select>
          </div>
        )}
        {b.type === "divider" && <hr className="ab-divider" />}
      </div>
      {i < count - 1 && <AddBlock add={insert} />}
    </>
  );
}
