import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {BeeMark} from '../story/Bee';
import BeeCompanion from '../story/BeeCompanion';
import {HoneyTicker} from '../v8/Shell';
import {ProductCard,SkeletonGrid} from '../v8/Shop';
import {Icon} from '../v8/icons';
import {HOME_TEXTS,usePageTexts} from '../v9/pageTexts';
import {MascotBee,scenes,categoryArt,galleryArt} from '../mascot/Mascot';
import './noir.css';

type Props={products:any[];categories:any[];loading:boolean;error:string;categoryError:string};
const gallery=[{kind:'bee',title:'از شکوفه تا شهد',alt:'زنبور روی گل؛ تصویر مفهومی تولیدشده'},{kind:'meadow',title:'خانه‌ای در طبیعت',alt:'چشم‌انداز کندوها؛ تصویر مفهومی تولیدشده'},{kind:'comb',title:'هندسهٔ یک کندو',alt:'جزئیات بافت کندو؛ تصویر مفهومی تولیدشده'}] as const;
function Heading({id,children}:{id?:string;children:React.ReactNode}){return <div className="noir-section-title" id={id}><span className="noir-title-bee" aria-hidden="true"><BeeMark/></span><h2 className="bee-anchor">{children}</h2><span className="noir-title-line"/></div>}
const trustLinks=[['truck','/pages/shipping'],['shield','/pages/faq'],['phone','/contact'],['leaf','/products']] as const;
function TrustBar({items}:{items:{title:string;text:string}[]}){return <nav className="mh-trust" aria-label="خدمات آرکام"><ul>{trustLinks.map(([icon,to],i)=><li key={to}><Link to={to}><span className="mh-trust-icon"><Icon name={icon} size={24}/></span><span><strong>{items[i].title}</strong><small>{items[i].text}</small></span></Link></li>)}</ul></nav>}
function Shop({products,loading,error,title,button}:Pick<Props,'products'|'loading'|'error'>&{title:string;button:string}){
 const grid=useRef<HTMLDivElement>(null);
 // On phones the flying bee would cover product names, so it steps aside while the honeys are on screen.
 useEffect(()=>{const el=grid.current;if(!el)return;const io=new IntersectionObserver(([e])=>document.body.classList.toggle('honeys-on-screen',e.isIntersecting),{rootMargin:'-60px 0px -70px'});io.observe(el);return()=>{io.disconnect();document.body.classList.remove('honeys-on-screen')}},[products.length,loading,error]);
 return <section className="noir-section noir-shop" aria-label="عسل‌های آرکام"><Heading>{title}</Heading>{loading?<SkeletonGrid count={8}/>:error?<p className="error" role="alert">{error}</p>:!products.length?<p className="noir-state">به‌زودی عسل‌ها اینجا نمایش داده می‌شوند.</p>:<div className="shop-grid mh-products" ref={grid}>{products.slice(0,8).map((p,i)=><ProductCard key={p.id} product={p} index={i}/>)}</div>}<div className="mh-shop-more"><Link className="noir-button" to="/products">{button}</Link></div></section>
}
export default function NoirHome({products,categories,loading,error,categoryError}:Props){
 // A category without its own artwork borrows the photo of its first product.
 const artOf=(c:any):string|undefined=>categoryArt[c.slug]||products.find(p=>p.category?.slug===c.slug&&p.images?.length)?.images[0].image;
 const [beeOn,setBeeOn]=useState(true),[galleryIndex,setGalleryIndex]=useState(0);
 const T=usePageTexts('page-home',HOME_TEXTS);
 const particles=Array.from({length:16},(_,i)=>({left:(i*61)%100+'%',animationDelay:(-(i*0.83)%9).toFixed(2)+'s',animationDuration:(7+(i*37)%6)+'s',transform:'scale('+(0.5+((i*13)%10)/12).toFixed(2)+')'}));
 return <main className="noir-home story-home"><BeeCompanion enabled={beeOn}/>
 <section className="mh-hero" aria-labelledby="noir-hero-title">
  <picture className="mh-hero-art"><source media="(max-width:820px)" srcSet={scenes.heroMobile}/><img src={scenes.heroDesktop} width="2400" height="1346" alt="زنبور آرکام با شیشهٔ عسل درخشان در دل کندوی طلایی" fetchPriority="high"/></picture>
  <div className="mh-particles" aria-hidden="true">{particles.map((s,i)=><span key={i} style={s}/>)}</div>
  <div className="mh-copy">
   <span className="noir-kicker">{T.hero_kicker}</span>
   <h1 id="noir-hero-title" className="bee-anchor">{T.hero_title}</h1>
   <p className="mh-slogan">{T.hero_line} <em>{T.hero_em}</em></p>
   <p>{T.hero_text}</p>
   <div className="mh-actions"><Link className="noir-button noir-button-solid" to="/products">{T.hero_shop}</Link><Link className="noir-button" to="/honey-finder">{T.hero_finder}</Link></div>
  </div>
  <a className="noir-scroll mh-scroll" href="#noir-meet-bee" aria-label="رفتن به معرفی زنبور آرکام"><span/>↓</a>
  <button className="noir-bee-toggle" aria-pressed={beeOn} onClick={()=>setBeeOn(!beeOn)}>زنبور همراه: {beeOn?'روشن':'خاموش'}</button>
 </section>
 <TrustBar items={T.trust}/>
 <HoneyTicker mark={<BeeMark/>} items={T.facts.map(f=>f.text)}/>
 <div className="noir-container">
 <section className="noir-section" id="noir-meet-bee"><div className="mh-meet"><MascotBee pose="hello" size={260} decorative/><div className="noir-copy"><span className="noir-kicker">{T.meet_kicker}</span><h3 className="bee-anchor">{T.meet_line1}<br/>{T.meet_line2}</h3><p>{T.meet_text}</p><Link className="noir-button" to="/pages/story">{T.meet_button}</Link></div></div></section>
 <section className="noir-section" id="noir-about"><Heading>{T.about_title}</Heading><div className="noir-split"><div className="noir-copy"><span className="noir-kicker">{T.about_kicker}</span><h3 className="bee-anchor">{T.about_line1}<br/>{T.about_line2}</h3><p>{T.about_text}</p><Link className="noir-button" to="/pages/story">{T.about_button}</Link></div><figure className="mh-younes"><img src={scenes.younes} width="1600" height="897" alt="یونس، زنبوردار آرکام، با زنبور آرکام روی شانه‌اش در زنبورستان" loading="lazy"/></figure></div></section>
 <section className="noir-section" id="noir-collections"><Heading>{T.cats_title}</Heading><p className="noir-section-intro">{T.cats_text}</p>{categoryError?<p className="error" role="alert">{categoryError}</p>:categories.length?<div className="mh-cats">{categories.map(c=>artOf(c)?<Link to={'/category/'+c.slug} key={c.id} className="mh-cat"><span className="mh-cat-img"><img src={artOf(c)} alt="" loading="lazy" width="900" height="900"/></span><span className="mh-cat-copy"><strong>{c.name}</strong>{c.description&&(()=>{const d=String(c.description).split(/\n\s*\n/)[0];return <span>{d.slice(0,70)}{d.length>70?'…':''}</span>})()}<small>دیدن عسل‌ها</small></span></Link>:<Link to={'/category/'+c.slug} key={c.id} className="noir-category"><span className="noir-category-content"><span aria-hidden="true"><BeeMark/></span><strong>{c.name}</strong><small>دیدن عسل‌ها</small></span></Link>)}</div>:<p className="noir-state">دسته‌بندی‌ها پس از انتشار اینجا نمایش داده می‌شوند.</p>}</section>
 <Shop title={T.shop_title} button={T.shop_button} products={products} loading={loading} error={error}/>
 <section className="noir-section noir-gallery" aria-label="گالری طبیعت"><Heading>{T.gallery_title}</Heading><div className="noir-gallery-grid">{gallery.map((_,i)=>{const at=(i+galleryIndex)%gallery.length,item=gallery[at];return <figure key={item.kind}><div className="noir-gallery-frame"><picture><img src={galleryArt[item.kind]} alt={item.alt} width="900" height="1000" loading="lazy" decoding="async"/></picture></div><figcaption>{T.gallery[at].title}</figcaption></figure>})}</div><div className="noir-gallery-controls"><button className="noir-arrow" onClick={()=>setGalleryIndex(i=>(i+2)%3)} aria-label="قاب قبلی گالری">→</button><p role="status">{T.gallery[galleryIndex].title}</p><button className="noir-arrow" onClick={()=>setGalleryIndex(i=>(i+1)%3)} aria-label="قاب بعدی گالری">←</button></div><small className="noir-image-note">{T.gallery_note}</small></section>
 <section className="noir-section"><Heading>{T.details_title}</Heading><div className="noir-split"><div className="noir-copy"><h3 className="bee-anchor">{T.details_line1}<br/>{T.details_line2}</h3><p>{T.details_text}</p><Link className="noir-button" to="/products">{T.details_button}</Link></div><div className="mh-pose-art"><MascotBee pose="taste" size={300} decorative/></div></div></section>
 <section className="noir-section noir-meet"><Heading>{T.finder_title}</Heading><div className="noir-split"><div className="mh-pose-art"><MascotBee pose="guide" size={290} decorative/></div><div className="noir-copy"><span className="noir-kicker">{T.finder_kicker}</span><h3 className="bee-anchor">{T.finder_line1}<br/>{T.finder_line2}</h3><p>{T.finder_text}</p><Link className="noir-button noir-button-solid" to="/honey-finder">{T.finder_button}</Link></div></div></section>
 </div></main>
}
