import { useEffect, useMemo, useState } from "react";
import { api, fa, money } from "../api";
import { useData } from "../appContext";
import { AIcon, Badge, Card, Field, ImageDrop, Toggle, toLatin, useNotice } from "./ui";

const slugify = (s: string) => toLatin(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export function ProductsManager() {
  const cat = useData("admin/catalog/");
  const [q, setQ] = useState(""), [show, setShow] = useState<"all" | "on" | "off">("on");
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const list = useMemo(() => (cat.data || []).filter((p: any) => (show === "all" || (show === "on" ? p.active : !p.active)) && (!q || (p.name + " " + p.slug).toLowerCase().includes(q.toLowerCase()))), [cat.data, q, show]);
  if (editing !== null) return <ProductEditor id={editing} onClose={() => { setEditing(null); cat.reload(); }} onCreated={(id) => setEditing(id)} />;
  return (
    <div className="ax-stack">
      <div className="ax-toolbar">
        <label className="ax-search"><AIcon name="search" size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جست‌وجوی نام محصول…" aria-label="جست‌وجوی محصول" /></label>
        <div className="ax-seg" role="group" aria-label="وضعیت">
          {([["on", "روی سایت"], ["off", "خاموش"], ["all", "همه"]] as const).map(([k, l]) => <button key={k} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}
        </div>
        <button className="gold ax-push" onClick={() => setEditing("new")}><AIcon name="plus" size={18} />محصول جدید</button>
      </div>
      {cat.error && <p className="ax-err">{cat.error}</p>}
      {!cat.data ? <div className="ax-skeleton" /> : !list.length ? <p className="ax-empty">محصولی پیدا نشد.</p> : (
        <div className="ax-products">
          {list.map((p: any) => (
            <button key={p.id} className="ax-product" onClick={() => setEditing(p.id)}>
              <span className="ax-product-img">{p.images[0] ? <img src={p.images[0].image} alt="" loading="lazy" /> : <AIcon name="jar" size={34} />}</span>
              <span className="ax-product-info">
                <b>{p.name}</b>
                <small>{p.category_name} · {fa(p.variants.length)} وزن · {fa(p.images.length)} عکس</small>
                <span className="ax-product-meta">
                  {p.min_price !== null ? <span>از {money(p.min_price)}</span> : <span>بدون قیمت</span>}
                  <Badge tone={p.stock <= 0 ? "bad" : p.stock <= 5 ? "warn" : "ok"}>{p.stock <= 0 ? "ناموجود" : "موجودی " + fa(p.stock)}</Badge>
                  {p.active ? <Badge tone="gold">فعال</Badge> : <Badge>پیش‌نویس</Badge>}
                  {p.featured && <Badge tone="gold">ویژه</Badge>}
                </span>
              </span>
              <AIcon name="pen" size={18} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProductEditor({ id, onClose, onCreated }: { id: number | "new"; onClose: () => void; onCreated: (id: number) => void }) {
  const isNew = id === "new";
  const [p, setP] = useState<any>(isNew ? { name: "", slug: "", category: "", description: "", storage: "", specifications: {}, active: false, featured: false, sort_order: 0, seo_title: "", meta_description: "" } : null);
  const [err, setErr] = useState(""), [tab, setTab] = useState("info");
  const cats = useData("admin/categories/?page=1");
  const extra = useData(isNew ? null : "admin/catalog/");
  useEffect(() => { if (!isNew) api("admin/products/" + id + "/").then(setP).catch((e) => setErr(e.message)); }, [id]);
  const row = (extra.data || []).find((x: any) => x.id === id);
  if (err) return <p className="ax-err">{err}</p>;
  if (!p) return <div className="ax-skeleton" />;
  return (
    <div className="ax-stack">
      <div className="ax-editor-head">
        <button className="ax-back" onClick={onClose}><AIcon name="up" size={16} />همهٔ محصولات</button>
        <h2>{isNew ? "محصول جدید" : p.name}</h2>
        {!isNew && p.active && <a className="ax-link" href={"/products/" + p.slug} target="_blank" rel="noreferrer"><AIcon name="eye" size={16} />دیدن در سایت</a>}
      </div>
      <div className="ax-tabs" role="tablist">
        {[["info", "اطلاعات"], ["variants", "قیمت و موجودی"], ["images", "عکس‌ها"], ["seo", "گوگل (سئو)"]].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} disabled={isNew && k !== "info"} onClick={() => setTab(k)}>{l}{k === "images" && row ? " (" + fa(row.images.length) + ")" : ""}</button>
        ))}
      </div>
      {isNew && <p className="ax-note">اول اطلاعات اصلی را ذخیره کنید؛ بعد قیمت، موجودی و عکس‌ها باز می‌شوند.</p>}
      {(tab === "info" || tab === "seo") && <ProductForm p={p} tab={tab} cats={cats.data?.results || cats.data || []} onSaved={(x) => { setP(x); if (isNew) onCreated(x.id); }} />}
      {tab === "variants" && row && <Variants product={p} variants={row.variants} reload={extra.reload} />}
      {tab === "images" && row && <Images product={p} images={row.images} reload={extra.reload} />}
    </div>
  );
}

function ProductForm({ p, tab, cats, onSaved }: { p: any; tab: string; cats: any[]; onSaved: (x: any) => void }) {
  const [f, setF] = useState<any>(p), [busy, setBusy] = useState(false);
  const [specs, setSpecs] = useState(JSON.stringify(p.specifications || {}, null, 2));
  const n = useNotice();
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); n.clear(); setBusy(true);
    try {
      let specifications;
      try { specifications = JSON.parse(specs || "{}"); } catch { throw new Error("«مشخصات پیشرفته» JSON معتبر نیست."); }
      const body = { name: f.name, slug: f.slug || slugify(f.name) || "honey-" + Date.now().toString(36), category: Number(f.category), description: f.description, storage: f.storage, specifications, active: f.active, featured: f.featured, sort_order: Number(toLatin(String(f.sort_order || 0))) || 0, seo_title: f.seo_title, meta_description: f.meta_description };
      const out = await api("admin/products/" + (p.id ? p.id + "/" : ""), p.id ? "PATCH" : "POST", body);
      onSaved(out); n.ok("ذخیره شد.");
    } catch (x: any) { n.err(x.message); } finally { setBusy(false); }
  };
  const title = f.seo_title || f.name + " | آرکام", desc = f.meta_description || (f.description || "").slice(0, 155);
  return (
    <form className="ax-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        {tab === "info" ? (
          <div className="ax-grid2">
            <Card title="اطلاعات محصول">
              <Field label="نام محصول"><input required maxLength={180} value={f.name} onChange={(e) => { set("name", e.target.value); }} /></Field>
              <Field label="نامک انگلیسی (آدرس صفحه)" hint={<span dir="ltr">arkam.shop/products/{f.slug || "…"}</span>}>
                <div className="ax-affix"><input dir="ltr" pattern="[a-z0-9-]+" maxLength={60} value={f.slug} onChange={(e) => set("slug", slugify(e.target.value))} />{!f.slug && <button type="button" onClick={() => set("slug", slugify(f.name) || "honey-" + Date.now().toString(36))}>ساختن</button>}</div>
              </Field>
              <Field label="دسته‌بندی">
                <select required value={f.category || ""} onChange={(e) => set("category", e.target.value)}>
                  <option value="" disabled>انتخاب کنید…</option>
                  {cats.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="توضیحات" hint={fa((f.description || "").length) + " نویسه"}><textarea rows={7} value={f.description} onChange={(e) => set("description", e.target.value)} /></Field>
              <Field label="شرایط نگهداری"><textarea rows={3} value={f.storage} onChange={(e) => set("storage", e.target.value)} /></Field>
            </Card>
            <div className="ax-stack">
              <Card title="انتشار">
                <Toggle label="فعال و قابل خرید در سایت" checked={!!f.active} onChange={(v) => set("active", v)} />
                <Toggle label="محصول ویژه (در صفحهٔ اول)" checked={!!f.featured} onChange={(v) => set("featured", v)} />
                <Field label="ترتیب نمایش" hint="عدد کمتر = جلوتر"><input inputMode="numeric" dir="ltr" value={f.sort_order} onChange={(e) => set("sort_order", e.target.value)} /></Field>
                <button className="gold wide">{busy ? "در حال ذخیره…" : "ذخیرهٔ محصول"}</button>
                {n.view}
              </Card>
              <details className="ax-details">
                <summary>مشخصات پیشرفته (JSON)</summary>
                <p className="ax-note">رنگ، طعم، منطقه و… که عسل‌یاب و صفحهٔ محصول از آن استفاده می‌کنند. فقط اگر مطمئنید تغییر دهید.</p>
                <textarea dir="ltr" rows={12} className="ax-code" value={specs} onChange={(e) => setSpecs(e.target.value)} />
              </details>
            </div>
          </div>
        ) : (
          <div className="ax-grid2">
            <Card title="نمایش در گوگل">
              <Field label="عنوان صفحه" hint={fa((f.seo_title || "").length) + " از ۶۰ نویسهٔ پیشنهادی · خالی = نام محصول"}><input maxLength={180} value={f.seo_title} onChange={(e) => set("seo_title", e.target.value)} /></Field>
              <Field label="توضیح کوتاه" hint={fa((f.meta_description || "").length) + " از ۱۵۵ نویسهٔ پیشنهادی · خالی = ابتدای توضیحات"}><textarea rows={3} maxLength={300} value={f.meta_description} onChange={(e) => set("meta_description", e.target.value)} /></Field>
              <button className="gold">{busy ? "در حال ذخیره…" : "ذخیره"}</button>
              {n.view}
            </Card>
            <Card title="پیش‌نمایش نتیجهٔ جست‌وجو">
              <div className="ax-serp"><small dir="ltr">arkam.shop › products › {f.slug}</small><b>{title.slice(0, 65)}{title.length > 65 ? "…" : ""}</b><p>{desc.slice(0, 160)}{desc.length > 160 ? "…" : ""}</p></div>
            </Card>
          </div>
        )}
      </fieldset>
    </form>
  );
}

function Variants({ product, variants, reload }: { product: any; variants: any[]; reload: () => void }) {
  const n = useNotice();
  const [adding, setAdding] = useState(false);
  const save = async (v: any, body: any) => { n.clear(); try { await api("admin/variants/" + v.id + "/", "PATCH", body); n.ok("قیمت ذخیره شد."); reload(); } catch (e: any) { n.err(e.message); } };
  const stock = async (v: any, delta: number, reason: string) => { n.clear(); try { await api("admin/stock/" + v.id + "/", "POST", { delta, reason }); n.ok("موجودی به‌روز شد."); reload(); } catch (e: any) { n.err(e.message); } };
  return (
    <Card title="وزن‌ها، قیمت و موجودی" sub="قیمت‌ها به تومان است." actions={<button onClick={() => setAdding(!adding)}><AIcon name="plus" size={16} />وزن جدید</button>}>
      {adding && <NewVariant product={product} done={() => { setAdding(false); reload(); }} />}
      {!variants.length ? <p className="ax-empty">هنوز وزن و قیمتی ثبت نشده است.</p> : (
        <div className="ax-variants">
          {variants.map((v) => <VariantRow key={v.id + ":" + v.price + ":" + v.stock + ":" + v.active} v={v} save={save} stock={stock} />)}
        </div>
      )}
      {n.view}
    </Card>
  );
}

function VariantRow({ v, save, stock }: { v: any; save: (v: any, b: any) => void; stock: (v: any, d: number, r: string) => void }) {
  const [price, setPrice] = useState(String(v.price)), [delta, setDelta] = useState(""), [reason, setReason] = useState("");
  const available = v.stock - v.reserved;
  return (
    <div className={"ax-variant" + (v.active ? "" : " is-off")}>
      <div className="ax-variant-id"><b>{fa(v.weight_g)} گرم</b><small dir="ltr">{v.sku}</small></div>
      <form className="ax-inline" onSubmit={(e) => { e.preventDefault(); save(v, { price: Number(toLatin(price)) }); }}>
        <Field label="قیمت (تومان)"><input dir="ltr" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
        <button disabled={Number(toLatin(price)) === v.price}>ذخیره</button>
      </form>
      <div className="ax-variant-stock">
        <Badge tone={available <= 0 ? "bad" : available <= 5 ? "warn" : "ok"}>{fa(available)} قابل فروش</Badge>
        <small>{fa(v.stock)} در انبار · {fa(v.reserved)} رزرو</small>
      </div>
      <form className="ax-inline" onSubmit={(e) => { e.preventDefault(); stock(v, Number(toLatin(delta)), reason || "تغییر از پنل محصولات"); setDelta(""); setReason(""); }}>
        <Field label="افزایش/کاهش موجودی" hint="مثلاً ۲۰ یا ‎-3"><input dir="ltr" inputMode="numeric" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="+20" /></Field>
        <Field label="دلیل"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="برداشت جدید" maxLength={200} /></Field>
        <button disabled={!delta || !Number(toLatin(delta))}>ثبت</button>
      </form>
      <Toggle label="فعال" checked={v.active} onChange={(on) => save(v, { active: on })} />
    </div>
  );
}

function NewVariant({ product, done }: { product: any; done: () => void }) {
  const n = useNotice();
  const [w, setW] = useState(""), [price, setPrice] = useState(""), [qty, setQty] = useState("");
  return (
    <form className="ax-inline ax-new-variant" onSubmit={async (e) => {
      e.preventDefault(); n.clear();
      try {
        const weight = Number(toLatin(w));
        const v = await api("admin/variants/", "POST", { product: product.id, sku: (product.slug + "-" + weight).toUpperCase().slice(0, 64), weight_g: weight, price: Number(toLatin(price)), active: true });
        if (Number(toLatin(qty))) await api("admin/stock/" + v.id + "/", "POST", { delta: Number(toLatin(qty)), reason: "موجودی اولیه" });
        done();
      } catch (x: any) { n.err(x.message); }
    }}>
      <Field label="وزن (گرم)"><input required dir="ltr" inputMode="numeric" value={w} onChange={(e) => setW(e.target.value)} placeholder="500" /></Field>
      <Field label="قیمت (تومان)"><input required dir="ltr" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
      <Field label="موجودی اولیه"><input dir="ltr" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="0" /></Field>
      <button className="gold">افزودن</button>
      {n.view}
    </form>
  );
}

function Images({ product, images, reload }: { product: any; images: any[]; reload: () => void }) {
  const [list, setList] = useState(images), [busy, setBusy] = useState(false), [drag, setDrag] = useState<number | null>(null);
  const n = useNotice();
  useEffect(() => setList(images), [images]);
  const upload = async (files: File[]) => {
    setBusy(true); n.clear();
    let pos = list.length ? Math.max(...list.map((i) => i.position)) + 1 : 0, done = 0;
    try {
      for (const f of files) {
        const fd = new FormData();
        fd.append("product", String(product.id)); fd.append("image", f); fd.append("alt", product.name); fd.append("position", String(pos++));
        await api("admin/images/", "POST", fd); done++;
      }
      n.ok(fa(done) + " عکس اضافه شد.");
    } catch (e: any) { n.err((done ? fa(done) + " عکس اضافه شد؛ بقیه: " : "") + e.message); } finally { setBusy(false); reload(); }
  };
  const persistOrder = async (next: any[]) => {
    setList(next);
    try { await Promise.all(next.map((img, i) => img.position !== i ? api("admin/images/" + img.id + "/", "PATCH", { position: i }) : null)); reload(); } catch (e: any) { n.err(e.message); }
  };
  const move = (i: number, to: number) => { if (to < 0 || to >= list.length) return; const next = list.slice(); const [x] = next.splice(i, 1); next.splice(to, 0, x); persistOrder(next); };
  return (
    <Card title="عکس‌های محصول" sub="اولین عکس، عکس اصلی است (در فروشگاه و گوگل). برای جابه‌جایی بکشید یا از فلش‌ها استفاده کنید.">
      <ImageDrop onFiles={upload} busy={busy} />
      {n.view}
      {list.length > 0 && (
        <div className="ax-gallery">
          {list.map((img, i) => (
            <figure key={img.id} className={"ax-thumb" + (drag === i ? " is-drag" : "")} draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null && drag !== i) move(drag, i); setDrag(null); }}>
              <img src={img.image} alt={img.alt} loading="lazy" />
              {i === 0 && <span className="ax-thumb-main">عکس اصلی</span>}
              <figcaption>
                <input defaultValue={img.alt} aria-label="متن جایگزین عکس" placeholder="توضیح عکس برای گوگل و نابینایان" maxLength={180} onBlur={async (e) => { if (e.target.value !== img.alt) { try { await api("admin/images/" + img.id + "/", "PATCH", { alt: e.target.value || product.name }); n.ok("توضیح عکس ذخیره شد."); } catch (x: any) { n.err(x.message); } } }} />
                <span className="ax-thumb-actions">
                  <button type="button" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label="جلوتر"><AIcon name="up" size={16} /></button>
                  <button type="button" onClick={() => move(i, i + 1)} disabled={i === list.length - 1} aria-label="عقب‌تر"><AIcon name="down" size={16} /></button>
                  <a href={img.image} target="_blank" rel="noreferrer" aria-label="دیدن اندازهٔ کامل"><AIcon name="eye" size={16} /></a>
                  <button type="button" className="is-danger" aria-label="حذف عکس" onClick={async () => { if (!confirm("این عکس حذف شود؟")) return; try { await api("admin/images/" + img.id + "/", "DELETE"); n.ok("عکس حذف شد."); reload(); } catch (x: any) { n.err(x.message); } }}><AIcon name="trash" size={16} /></button>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </Card>
  );
}
