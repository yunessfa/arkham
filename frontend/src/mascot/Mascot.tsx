import heroDesktop from "./hero-desktop.webp";
import heroMobile from "./hero-mobile.webp";
import younes from "./younes.webp";
import catSingle from "./cat-single-flower.webp";
import catRare from "./cat-rare-reserve.webp";
import catMulti from "./cat-multiflora.webp";
import hello from "./bee-hello.webp";
import guide from "./bee-guide.webp";
import cart from "./bee-cart.webp";
import emptyCart from "./bee-empty-cart.webp";
import lost from "./bee-lost-404.webp";
import success from "./bee-success.webp";
import delivery from "./bee-delivery.webp";
import taste from "./bee-taste.webp";
import loading from "./bee-loading.webp";
import galBlossom from "./gal-blossom.webp";
import galApiary from "./gal-apiary.webp";
import galComb from "./gal-comb.webp";
import storyCover from "./story-cover.webp";
import storyNote from "./story-note.webp";
import "./mascot.css";

/** The Arkam bee mascot: scene images and transparent poses used across the site. */
export const scenes = { heroDesktop, heroMobile, younes, storyCover, storyNote };
export const galleryArt = { bee: galBlossom, meadow: galApiary, comb: galComb };
export const categoryArt: Record<string, string> = {
  "single-flower": catSingle,
  "rare-reserve": catRare,
  multiflora: catMulti,
};
const poses = { hello, guide, cart, emptyCart, lost, success, delivery, taste, loading };
export const poseSrc = poses;
const alts: Record<Pose, string> = {
  hello: "زنبور آرکام در حال سلام کردن",
  guide: "زنبور آرکام در حال راهنمایی",
  cart: "زنبور آرکام با سبدی از شیشه‌های عسل",
  emptyCart: "زنبور آرکام با سبد خالی",
  lost: "زنبور آرکام گم شده و نقشه در دست دارد",
  success: "زنبور آرکام از خوشحالی می‌پرد",
  delivery: "زنبور آرکام بستهٔ سفارش را می‌برد",
  taste: "زنبور آرکام عسل را می‌چشد",
  loading: "زنبور آرکام با یک قطره عسل پرواز می‌کند",
};
export type Pose = keyof typeof poses;

export function MascotBee({
  pose,
  size = 180,
  float = true,
  className = "",
  decorative = false,
}: {
  pose: Pose;
  size?: number;
  float?: boolean;
  className?: string;
  decorative?: boolean;
}) {
  return (
    <span
      className={`mascot-bee${float ? " is-floating" : ""} ${className}`}
      style={{ "--mascot-size": size + "px" } as React.CSSProperties}
    >
      <img
        src={poses[pose]}
        alt={decorative ? "" : alts[pose]}
        aria-hidden={decorative || undefined}
        loading="lazy"
        decoding="async"
      />
    </span>
  );
}

/** A friendly empty / status state with the bee above the text. */
export function MascotState({
  pose,
  title,
  text,
  children,
  size = 190,
}: {
  pose: Pose;
  title: string;
  text?: React.ReactNode;
  children?: React.ReactNode;
  size?: number;
}) {
  return (
    <div className="mascot-state">
      <MascotBee pose={pose} size={size} decorative />
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {children && <div className="mascot-state-actions">{children}</div>}
    </div>
  );
}
