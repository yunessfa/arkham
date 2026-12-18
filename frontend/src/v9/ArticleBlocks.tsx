import { Link } from "react-router-dom";
import { fa } from "../api";
import { useData } from "../appContext";
import { bestVariant, SoftImage } from "../v8/Shop";
import { HoneyArt } from "./Flora";
import { profileOf } from "./honey";
import "./article-blocks.css";

export type Block = { type: string; text?: string; title?: string; level?: string; url?: string; alt?: string; caption?: string; items?: string[]; tone?: string; slug?: string; label?: string; href?: string; author?: string };

function ProductBlock({ slug }: { slug: string }) {
  const p = useData(slug ? "products/" + slug + "/" : null).data;
  if (!p) return null;
  const v = bestVariant(p);
  return (
    <Link className="ab-product" to={"/products/" + p.slug}>
      <i className="ab-product-media">{p.images?.[0] ? <SoftImage src={p.images[0].image} alt={p.images[0].alt || p.name} /> : profileOf(p) ? <HoneyArt h={profileOf(p)!} name={p.name} /> : null}</i>
      <span>
        <small>پیشنهاد آرکام</small>
        <strong>{p.name}</strong>
        {v && <em>از {fa(v.current_price)} تومان</em>}
      </span>
      <b className="ab-product-go">دیدن عسل</b>
    </Link>
  );
}

/** Renders page-builder blocks of an article (same component on the site and in the admin preview). */
export function ArticleBlocks({ blocks }: { blocks: Block[] }) {
  return (
    <>
      {blocks.map((b, i) => {
        switch (b.type) {
          case "heading":
            return b.level === "3" ? <h3 key={i} className="ab-h3">{b.text}</h3> : <h2 key={i} className="ab-h2">{b.text}</h2>;
          case "paragraph":
            return <p key={i}>{b.text}</p>;
          case "image":
            return b.url ? (
              <figure key={i} className="ab-figure">
                <img src={b.url} alt={b.alt || ""} loading="lazy" decoding="async" />
                {b.caption && <figcaption>{b.caption}</figcaption>}
              </figure>
            ) : null;
          case "quote":
            return (
              <blockquote key={i} className="ab-quote">
                <p>{b.text}</p>
                {b.author && <cite>— {b.author}</cite>}
              </blockquote>
            );
          case "list":
            return <ul key={i} className="ab-list">{(b.items || []).filter(Boolean).map((x, j) => <li key={j}>{x}</li>)}</ul>;
          case "callout":
            return (
              <aside key={i} className={"ab-callout is-" + (b.tone === "warn" ? "warn" : "tip")}>
                <b>{b.title || (b.tone === "warn" ? "نکتهٔ مهم" : "می‌دانستید؟")}</b>
                <p>{b.text}</p>
              </aside>
            );
          case "product":
            return <ProductBlock key={i} slug={b.slug || ""} />;
          case "cta":
            return b.href && b.label ? (
              <p key={i} className="ab-cta"><Link className="button gold" to={b.href}>{b.label}</Link></p>
            ) : null;
          case "divider":
            return <hr key={i} className="ab-divider" />;
          default:
            return null;
        }
      })}
    </>
  );
}
