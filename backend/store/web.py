import json
from pathlib import Path
from html import escape
from django.http import HttpResponse, HttpResponsePermanentRedirect
from django.conf import settings
from django.template.loader import render_to_string
from .models import Product, Article, SiteContent, Category, SiteAsset


SUPPORT_PHONE = "09387892161"  # used until contact details are saved; keep equal to PHONE in Site.tsx


def contact_phone():
    """Support phone as edited in the admin panel (falls back to SUPPORT_PHONE)."""
    c = SiteContent.objects.filter(key="contact").only("settings").first()
    v = ((c.settings or {}) if c else {}).get("phone") or ""
    return v if len(v) == 11 and v.isdigit() and v.startswith("0") else SUPPORT_PHONE


def phone_display(v):
    """For Persian running text: '05134620297' -> '۰۵۱-۳۴۶۲۰۲۹۷', mobiles -> '۰۹۳۸۷۸۹۲۱۶۱'.

    No spaces inside the number: in a right-to-left sentence, digit groups separated by spaces
    are laid out right-to-left and the number reads backwards. A single hyphen keeps them in order.
    """
    v = "".join(ch for ch in str(v) if ch.isdigit())
    out = v if v.startswith("09") else (v[:3] + "-" + v[3:])
    return out.translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))


def _intl_phone(v):
    """'05134620297' -> '+98-51-34620297' (schema.org telephone)."""
    v = "".join(ch for ch in str(v) if ch.isdigit())
    return "+98-" + v[1:3] + "-" + v[3:] if len(v) == 11 and v.startswith("0") else v


SYSTEM_KEYS = {"coming-soon", "site-design", "catalog-version", "demo-notice", "contact", "benefits", "page-journal", "page-finder", "page-home", "page-common"}
HOME_TITLE = "خرید عسل طبیعی تک‌گل | آرکام، عسل کوهستان‌های ایران"
HOME_DESCRIPTION = (
    "فروشگاه عسل طبیعی آرکام: عسل آویشن، کُنار، گون، زول، اسطوخودوس و چهل‌گیاه "
    "با شناسنامهٔ گل و منطقه. عسل مناسب خود را با عسل‌یاب پیدا کنید."
)

# Search titles for categories whose menu name says too little on its own.
CATEGORY_TITLES = {
    "single-flower": "خرید عسل تک‌گل طبیعی",
    "rare-reserve": "عسل کمیاب و فرآورده‌های ویژهٔ کندو",
    "multiflora": "خرید عسل چندگیاه و عسل روزانه",
    "wild": "خرید عسل وحشی کوهستان",
}

# Search titles for information pages; the heading on the page stays as written in the admin panel.
PAGE_TITLES = {
    "faq": "پرسش‌های متداول خرید و نگهداری عسل",
    "story": "داستان آرکام؛ زنبورداری و عسل طبیعی",
}

# Renamed product addresses: old slug -> current slug (301).
RENAMED_PRODUCTS = {"honey-mxxpu65d": "wild-honey"}

FA_DAYS = [("پنجشنبه", "Thursday"), ("چهارشنبه", "Wednesday"), ("سه‌شنبه", "Tuesday"), ("سه شنبه", "Tuesday"), ("دوشنبه", "Monday"), ("یکشنبه", "Sunday"), ("جمعه", "Friday"), ("شنبه", "Saturday")]
WEEK = ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]


def opening_hours(text):
    """'شنبه تا چهارشنبه از ساعت 08:30 تا 18:00' -> schema.org OpeningHoursSpecification, or None."""
    import re
    t = str(text or "").translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789"))
    found = []
    for fa, en in FA_DAYS:
        for m in re.finditer(fa, t):
            if not any(a <= m.start() < b for a, b, _ in found):
                found.append((m.start(), m.end(), en))
    found.sort()
    times = re.findall(r"(?<![\d:])(\d{1,2})(?::(\d{2}))?(?![\d:])", re.sub(r"^.*?(?:ساعت|،|,)", "", t) if found else "")
    if len(found) < 1 or len(times) < 2:
        return None
    if len(found) >= 2 and "تا" in t[found[0][1]:found[1][0]]:
        i, j = WEEK.index(found[0][2]), WEEK.index(found[1][2])
        days = WEEK[i:j + 1] if i <= j else WEEK[i:] + WEEK[:j + 1]
    else:
        days = [d for _, _, d in found]
    (h1, m1), (h2, m2) = times[0], times[1]
    if not (0 <= int(h1) < 24 and 0 < int(h2) <= 24):
        return None
    return {"@type": "OpeningHoursSpecification", "dayOfWeek": days, "opens": "%02d:%s" % (int(h1), m1 or "00"), "closes": "%02d:%s" % (int(h2), m2 or "00")}


def shop_address(text):
    """'استان، شهر، خیابان…' -> PostalAddress."""
    parts = [x.strip() for x in str(text or "").replace(",", "،").split("،") if x.strip()]
    if len(parts) < 3:
        return None
    return {"@type": "PostalAddress", "addressRegion": parts[0], "addressLocality": parts[1], "streetAddress": "، ".join(parts[2:]), "addressCountry": "IR"}


def _brand():
    contact = SiteContent.objects.filter(key="contact").first()
    cs = (contact.settings or {}) if contact else {}
    origin = settings.PUBLIC_ORIGIN
    org = {
        "@type": "Organization",
        "@id": origin + "/#organization",
        "name": "آرکام",
        "alternateName": ["آرکام", "ARKHAM", "Arkam Honey", "عسل ارکام"],
        "url": origin + "/",
        "logo": origin + "/brand/arkham-crest.png",
        "description": "برند عسل طبیعی تک‌گل از کوهستان‌های ایران.",
        "email": cs.get("email") or "info@arkam.shop",
        "telephone": _intl_phone(cs.get("phone") or SUPPORT_PHONE),
        "contactPoint": [{"@type": "ContactPoint", "contactType": "customer support", "telephone": _intl_phone(cs.get("phone") or SUPPORT_PHONE), "email": cs.get("email") or "info@arkam.shop", "availableLanguage": ["fa"]}],
    }
    if cs.get("instagram"):
        org["sameAs"] = ["https://www.instagram.com/" + cs["instagram"] + "/"]
    site = {
        "@type": "WebSite",
        "@id": origin + "/#website",
        "url": origin + "/",
        "name": "آرکام",
        "inLanguage": "fa-IR",
        "publisher": {"@id": origin + "/#organization"},
        "potentialAction": {
            "@type": "SearchAction",
            "target": origin + "/products?q={search_term_string}",
            "query-input": "required name=search_term_string",
        },
    }
    store = None
    addr = shop_address(cs.get("address"))
    if addr:
        org["address"] = addr
        store = {
            "@type": "Store",
            "@id": origin + "/#store",
            "name": "فروشگاه عسل آرکام",
            "url": origin + "/contact",
            "image": origin + "/brand/og.jpg",
            "telephone": org["telephone"],
            "priceRange": "$$",
            "address": addr,
            "parentOrganization": {"@id": origin + "/#organization"},
        }
        oh = opening_hours(cs.get("phone_hours"))
        if oh:
            store["openingHoursSpecification"] = [oh]
    return org, site, store


def _offer_policies():
    """Return and dispatch terms as published on /pages/shipping; keep both in step."""
    returns = {
        "@type": "MerchantReturnPolicy",
        "applicableCountry": "IR",
        "returnPolicyCategory": "https://schema.org/MerchantReturnFiniteReturnWindow",
        "merchantReturnDays": 7,
        "returnMethod": "https://schema.org/ReturnByMail",
        "returnFees": "https://schema.org/ReturnFeesCustomerResponsibility",
        "merchantReturnLink": settings.PUBLIC_ORIGIN + "/pages/shipping",
    }
    # The cost depends on weight and city, so it is left out rather than guessed.
    shipping = {
        "@type": "OfferShippingDetails",
        "shippingDestination": {"@type": "DefinedRegion", "addressCountry": "IR"},
        "deliveryTime": {
            "@type": "ShippingDeliveryTime",
            "handlingTime": {"@type": "QuantitativeValue", "minValue": 1, "maxValue": 2, "unitCode": "DAY"},
        },
    }
    return {"hasMerchantReturnPolicy": returns, "shippingDetails": shipping}


def _img(url, alt, eager=False):
    return ('<img src="' + escape(url, quote=True) + '" alt="' + escape(alt, quote=True) + '"'
            + (' fetchpriority="high"' if eager else ' loading="lazy"') + "/>")


def _crumbs(*items):
    return {
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": name, "item": settings.PUBLIC_ORIGIN + path}
            for i, (name, path) in enumerate(items)
        ],
    }


def _flower(name):
    return name if name.startswith("گل") else "گل " + name


def _honey_list(products, heading):
    """Readable catalogue for crawlers that do not run JavaScript."""
    rows = []
    for p in products:
        h = (p.specifications or {}).get("_honey") or {}
        bits = [b for b in [
            _flower(h["flower"]) if h.get("flower") else "",
            h.get("region", ""),
            "طعم " + "، ".join(h.get("taste", [])) if h.get("taste") else "",
        ] if b]
        prices = sorted(v.current_price for v in p.variants.all() if v.active)
        price = (" — از " + format(prices[0], ",") + " تومان") if prices else ""
        rows.append(
            '<li><a href="/products/' + escape(p.slug) + '">' + escape(p.name) + "</a>"
            + (" (" + escape("، ".join(bits)) + ")" if bits else "") + escape(price) + "</li>"
        )
    return "<section><h2>" + escape(heading) + "</h2><ul>" + "".join(rows) + "</ul></section>"


def _article_links(articles):
    return "<ul>" + "".join(
        '<li><a href="/journal/' + escape(a.slug, quote=True) + '">' + escape(a.title) + "</a>" + (" — " + escape(a.excerpt) if a.excerpt else "") + "</li>"
        for a in articles
    ) + "</ul>"


def _article_html(a):
    """The article with its real headings, lists and links, for crawlers that do not run JavaScript."""

    def text(b, key="text"):
        return escape(str(b.get(key) or ""))

    out = ["<article><h1>" + escape(a.title) + "</h1>"]
    if a.excerpt:
        out.append("<p>" + escape(a.excerpt) + "</p>")
    if a.cover:
        out.append("<figure>" + _img(a.cover.url, a.cover_alt or a.title, eager=True) + "</figure>")
    if not a.blocks:
        out += ["<p>" + escape(x) + "</p>" for x in a.plain_text()]
    names = {}
    slugs = [str(b.get("slug")) for b in a.blocks if b.get("type") == "product"]
    if slugs:
        names = dict(_active_products(slug__in=slugs).values_list("slug", "name"))
    for b in a.blocks:
        kind = b.get("type")
        if kind == "heading":
            tag = "h3" if str(b.get("level")) == "3" else "h2"
            out.append("<" + tag + ">" + text(b) + "</" + tag + ">")
        elif kind == "paragraph":
            out.append("<p>" + text(b) + "</p>")
        elif kind == "list":
            out.append("<ul>" + "".join("<li>" + escape(str(i)) + "</li>" for i in b.get("items") or []) + "</ul>")
        elif kind == "quote":
            out.append("<blockquote>" + text(b) + "</blockquote>")
        elif kind == "callout":
            out.append("<p><strong>" + text(b, "title") + "</strong> " + text(b) + "</p>")
        elif kind == "product" and names.get(b.get("slug")):
            out.append('<p><a href="/products/' + escape(b["slug"], quote=True) + '">' + escape(names[b["slug"]]) + "</a></p>")
        elif kind == "image" and str(b.get("url") or "").startswith("/media/"):
            out.append('<figure><img src="' + escape(b["url"], quote=True) + '" alt="' + escape(str(b.get("alt") or ""), quote=True) + '" loading="lazy"/>'
                       + ("<figcaption>" + text(b, "caption") + "</figcaption>" if b.get("caption") else "") + "</figure>")
        elif kind == "cta" and str(b.get("href") or "").startswith("/"):
            out.append('<p><a href="' + escape(b["href"], quote=True) + '">' + text(b, "label") + "</a></p>")
    out.append("</article>")
    others = a.related(4)
    if others:
        out.append("<h2>مقاله‌های دیگر</h2>" + _article_links(others))
    return "".join(out)


def _meta(text, extra=""):
    """A meta description of about 110-160 characters: cut long text at a word, pad short text with `extra`."""
    t = " ".join(str(text or "").split())
    if len(t) < 110 and extra:
        t = (t.rstrip(".؛،") + "؛ " if t else "") + " ".join(str(extra).split())
    if len(t) > 160:
        t = t[:157].rsplit(" ", 1)[0].rstrip(".؛،:") + "…"
    return t


def _reading_for(p, limit=3):
    """Articles that feature this product (a product block) or name its flower in the title; newest after that."""
    h = (p.specifications or {}).get("_honey") or {}
    picked = list(Article.live().filter(blocks__contains=[{"type": "product", "slug": p.slug}])[:limit])
    word = (h.get("flower") or "").split(" ")[0]
    if len(picked) < limit and word:
        picked += [a for a in Article.live().filter(title__contains=word).exclude(pk__in=[a.pk for a in picked])[: limit - len(picked)]]
    if len(picked) < limit:
        picked += list(Article.live().exclude(pk__in=[a.pk for a in picked])[: limit - len(picked)])
    return picked


# Honeys people compare with each other; the pair is listed first among related honeys.
PAIRS = {"sidr": "konar", "konar": "sidr", "orange-blossom": "citrus", "citrus": "orange-blossom"}


def _in_stock(x):
    return any(v.active and v.available > 0 for v in x.variants.all())


def _related_products(p, limit=4):
    """The compared pair first, then the same category, then anything else; only honeys that can be bought now."""
    pool = (list(_active_products(slug=PAIRS[p.slug])) if p.slug in PAIRS else []) + list(_active_products(category=p.category)) + list(_active_products())
    out, seen = [], {p.pk}
    for x in pool:
        if x.pk not in seen and _in_stock(x):
            seen.add(x.pk)
            out.append(x)
    return out[:limit]


def _active_products(**filters):
    return (
        Product.objects.filter(active=True, category__active=True, **filters)
        .select_related("category").prefetch_related("variants").order_by("sort_order", "id")
    )


SOON_OPEN_PATHS = ("/manage", "/login")


def coming_soon_enabled():
    c = SiteContent.objects.filter(key="coming-soon").only("settings").first()
    return bool(c and (c.settings or {}).get("enabled"))


def coming_soon(request, status=200):
    """Story-style 'we're cooking' page (template + /brand/soon/ assets)."""
    cs = (SiteContent.objects.filter(key="contact").values_list("settings", flat=True).first()) or {}
    fa = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")
    jar = Product.objects.filter(slug="thyme", active=True).first()
    img = jar.images.first() if jar else None
    soon_css = Path(settings.BASE_DIR).parent / "frontend/dist/brand/soon/soon.css"
    html = render_to_string("coming_soon.html", {
        "v": int(soon_css.stat().st_mtime) if soon_css.exists() else 1,
        "phone": contact_phone(),
        "phone_label": (lambda v: (v[:4] + " " + v[4:7] + " " + v[7:]) if v.startswith("09") else phone_display(v))(contact_phone()).translate(fa),
        "instagram": cs.get("instagram") or "arkam.honey",
        "address": str(cs.get("address") or "").translate(fa),
        "hours": str(cs.get("phone_hours") or "").translate(fa),
        "jar": img.image.url if img else "",
    })
    r = HttpResponse(html, status=status)
    r["Cache-Control"] = "no-store"
    r["X-Robots-Tag"] = "noindex"
    if status == 503:
        r["Retry-After"] = "3600"
    return r


def shell(request):
    if request.path != "/" and request.path.endswith("/"):
        qs = request.META.get("QUERY_STRING", "")
        return HttpResponsePermanentRedirect("/" + request.path.strip("/") + ("?" + qs if qs else ""))
    if request.path == "/soon":
        return coming_soon(request)
    if not request.path.startswith(SOON_OPEN_PATHS) and not getattr(request.user, "is_staff", False) and coming_soon_enabled():
        return coming_soon(request, status=503)
    dist = Path(settings.BASE_DIR).parent / "frontend/dist"
    index = dist / "index.html"
    if not index.exists():
        return HttpResponse(
            "Frontend build missing. Run npm ci && npm run build.", status=503
        )
    origin = settings.PUBLIC_ORIGIN
    title = "آرکام | فروشگاه عسل طبیعی"
    description = HOME_DESCRIPTION
    seo = ""
    graph = []
    og_type = "website"
    og_image = None
    og_size = False  # True when og_image is a 1200x630 card
    code = 200
    canonical = request.path
    path = request.path.strip("/").split("/")
    if request.path == "/":
        title = HOME_TITLE
        seo = (
            "<h1>عسل طبیعی تک‌گل از کوهستان‌های ایران</h1>"
            "<p>" + escape(HOME_DESCRIPTION) + "</p>"
            + _honey_list(_active_products(), "عسل‌های آرکام")
            + "<section><h2>دسته‌های عسل</h2><ul>" + "".join('<li><a href="/category/' + escape(c.slug, quote=True) + '">' + escape(c.name) + "</a></li>" for c in Category.objects.filter(active=True)) + "</ul></section>"
            + "<section><h2>از مجلهٔ آرکام</h2>" + _article_links(Article.live()[:6]) + '<p><a href="/journal">همهٔ مقاله‌های مجله</a></p></section>'
            + '<p><a href="/honey-finder">عسل‌یاب آرکام</a> · <a href="/pages/story">داستان آرکام</a> · <a href="/pages/faq">پرسش‌های متداول</a> · <a href="/contact">تماس با ما</a></p>'
        )
    elif request.path == "/products":
        title = "خرید عسل طبیعی | همهٔ عسل‌های آرکام"
        description = "فهرست کامل عسل‌های طبیعی تک‌گل، کمیاب و چندگیاه آرکام با گل منبع، منطقهٔ برداشت، طعم و قیمت؛ در شیشهٔ نیم‌کیلویی و یک‌کیلویی."
        items = list(_active_products())
        seo = "<h1>همهٔ عسل‌های آرکام</h1>" + _honey_list(items, "عسل‌ها")
        graph.append(_crumbs(("خانه", "/"), ("فروشگاه", "/products")))
    elif len(path) == 2 and path[0] == "products":
        p = (
            Product.objects.filter(slug=path[1], active=True, category__active=True)
            .select_related("category").prefetch_related("variants", "images")
            .first()
        )
        if not p and path[1].startswith("demo-") and _active_products(slug=path[1][5:]).exists():
            return HttpResponsePermanentRedirect("/products/" + path[1][5:])
        if not p and path[1] in RENAMED_PRODUCTS and _active_products(slug=RENAMED_PRODUCTS[path[1]]).exists():
            return HttpResponsePermanentRedirect("/products/" + RENAMED_PRODUCTS[path[1]])
        if not p:
            code = 404
            title = "محصول یافت نشد | آرکام"
        else:
            og_type = "product"
            h = (p.specifications or {}).get("_honey") or {}
            title = p.seo_title or p.name + " | آرکام"
            description = _meta(p.meta_description or p.description, "در شیشهٔ نیم‌کیلویی و یک‌کیلویی آرکام.")
            variants = [v for v in p.variants.all() if v.active]
            seo = render_to_string(
                "product_seo.html",
                {"product": p, "variants": variants, "guide": (p.specifications or {}).get("_guide") or {}, "specs": [(k, v) for k, v in (p.specifications or {}).items() if not k.startswith("_")]},
            )
            seo += _honey_list(_related_products(p), "عسل‌های مشابه")
            reading = _reading_for(p)
            if reading:
                seo += "<section><h2>بخوانید</h2>" + _article_links(reading) + "</section>"
            pictures = list(p.images.all())
            if pictures:
                seo = "".join(_img(i.image.url, i.alt or p.name, eager=n == 0) for n, i in enumerate(pictures)) + seo
            policies = _offer_policies()
            # IRR is an ISO 4217 currency. Toman is converted only at this boundary.
            product = {
                "@type": "Product",
                "name": p.name,
                "description": p.description,
                "url": origin + request.path,
                "category": p.category.name,
                "brand": {"@type": "Brand", "name": "آرکام"},
                "offers": [
                    {
                        "@type": "Offer",
                        "sku": v.sku,
                        "price": str(v.current_price * 10),
                        "priceCurrency": "IRR",
                        "availability": (
                            "https://schema.org/InStock"
                            if v.available > 0
                            else "https://schema.org/OutOfStock"
                        ),
                        "url": origin + request.path,
                        "itemCondition": "https://schema.org/NewCondition",
                        "seller": {"@id": origin + "/#organization"},
                        **policies,
                    }
                    for v in variants
                ],
            }
            props = [("گیاه منبع", h.get("flower")), ("منطقهٔ برداشت", h.get("region")), ("فصل برداشت", h.get("season")), ("رنگ", h.get("color"))]
            product["additionalProperty"] = [{"@type": "PropertyValue", "name": k, "value": v} for k, v in props if v]
            if variants:
                product["weight"] = {"@type": "QuantitativeValue", "value": variants[0].weight_g, "unitCode": "GRM"}
            images = [origin + i.image.url for i in pictures]
            if images:
                product["image"] = images
                og_image = images[0]
            faq = [f for f in ((p.specifications or {}).get("_guide") or {}).get("faq") or [] if isinstance(f, dict) and f.get("q") and f.get("a")]
            if faq:
                graph.append({"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": f["q"], "acceptedAnswer": {"@type": "Answer", "text": f["a"]}} for f in faq]})
            graph += [product, _crumbs(("خانه", "/"), ("فروشگاه", "/products"), (p.category.name, "/category/" + p.category.slug), (p.name, request.path))]
    elif len(path) == 2 and path[0] == "journal":
        a = Article.live().filter(slug=path[1]).first()
        if not a and path[1].startswith("demo-") and Article.live().filter(slug=path[1][5:]).exists():
            return HttpResponsePermanentRedirect("/journal/" + path[1][5:])
        if not a:
            code = 404
        else:
            og_type = "article"
            title = a.title + " | مجلهٔ آرکام"
            text = a.plain_text()
            description = _meta(a.excerpt, next((x for x in text if x != a.excerpt), ""))
            seo = _article_html(a)
            if a.cover:
                og_image = origin + a.cover.url
            graph.append({"@type": "Article", "headline": a.title, "description": a.excerpt, "inLanguage": "fa-IR", "datePublished": a.published_on.isoformat(), "dateModified": a.modified_on.isoformat(), **({"image": [og_image]} if og_image else {}), "author": {"@id": origin + "/#organization"}, "publisher": {"@id": origin + "/#organization"}, "mainEntityOfPage": origin + request.path})
            graph.append(_crumbs(("خانه", "/"), ("مجله", "/journal"), (a.title, request.path)))
    elif len(path) == 2 and path[0] == "category":
        c = Category.objects.filter(slug=path[1], active=True).first()
        if not c:
            code = 404
        else:
            title = CATEGORY_TITLES.get(c.slug, c.name) + " | آرکام"
            names = list(_active_products(category=c).values_list("name", flat=True)[:4])
            paras = [x.strip() for x in c.description.split("\n\n") if x.strip()]
            if (dist / "brand/og" / (c.slug + ".jpg")).exists():
                og_image = origin + "/brand/og/" + c.slug + ".jpg"
                og_size = True
            description = _meta(" ".join(paras[:2]), ("از جمله " + "، ".join(names) + " در شیشهٔ نیم‌کیلویی و یک‌کیلویی.") if names else "")
            seo = "<h1>" + escape(c.heading) + "</h1>" + "".join("<p>" + escape(x) + "</p>" for x in paras) + _honey_list(_active_products(category=c), c.name)
            graph.append(_crumbs(("خانه", "/"), ("فروشگاه", "/products"), (c.name, request.path)))
    elif len(path) == 2 and path[0] == "pages":
        c = SiteContent.objects.filter(key=path[1], published=True).exclude(key__in=SYSTEM_KEYS - {"contact"}).first()
        if not c:
            code = 404
        else:
            title = PAGE_TITLES.get(c.key, c.title) + " | آرکام"
            description = _meta(c.body)
            sections = (c.settings or {}).get("sections") or []
            seo = (
                "<article><h1>" + escape(c.title) + "</h1>"
                + "".join("<p>" + escape(x) + "</p>" for x in c.body.split("\n\n") if x.strip())
                + "".join("<h2>" + escape(str(q.get("title", ""))) + "</h2><p>" + escape(str(q.get("body", ""))) + "</p>" for q in sections if isinstance(q, dict))
                + "</article>"
            )
            if c.key == "story":
                field = list(SiteAsset.objects.filter(active=True, key__startswith="story-photo-").order_by("key"))
                if field:
                    og_image = origin + field[0].image.url
                    seo += ("<h2>از زنبورستان آرکام</h2>" + "".join('<figure><img src="' + escape(x.image.url, quote=True) + '" alt="' + escape(x.alt, quote=True) + '" loading="lazy"/><figcaption>' + escape(x.alt) + "</figcaption></figure>" for x in field)
                            + '<p><a href="/journal/migratory-beekeeping">کوچ زنبورها: چرا کندوهای آرکام در فصل‌های مختلف جابه‌جا می‌شوند؟</a></p>')
            if c.key == "faq" and sections:
                graph.append({
                    "@type": "FAQPage",
                    "mainEntity": [
                        {"@type": "Question", "name": str(q.get("title", "")), "acceptedAnswer": {"@type": "Answer", "text": str(q.get("body", ""))}}
                        for q in sections if isinstance(q, dict) and q.get("title")
                    ],
                })
    elif request.path not in [
        "/",
        "/products",
        "/cart",
        "/checkout",
        "/login",
        "/account",
        "/favorites",
        "/journal",
        "/contact",
        "/track",
        "/manage",
        "/honey-finder",
        "/welcome",
    ] and path[0] not in ["category", "orders", "pages"]:
        code = 404
        title = "صفحه یافت نشد | آرکام"
    if request.path == "/honey-finder":
        title = "عسل‌یاب آرکام | عسل مناسب خودتان را پیدا کنید"
        description = "با شش سؤال کوتاه دربارهٔ کاربرد، طعم، رنگ، وزن و بودجه، عسل طبیعی مناسب خودتان را از میان عسل‌های تک‌گل آرکام پیدا کنید."
        seo = "<h1>عسل‌یاب آرکام</h1><p>" + escape(description) + "</p>" + _honey_list(_active_products(), "عسل‌هایی که عسل‌یاب از میانشان پیشنهاد می‌دهد")
    elif request.path == "/contact":
        title = "تماس با آرکام | تلفن، آدرس فروشگاه و ساعت کاری"
        description = "برای سؤال دربارهٔ عسل‌ها، سفارش یا همکاری با تلفن " + phone_display(contact_phone()) + " تماس بگیرید، به info@arkam.shop ایمیل بزنید یا در اینستاگرام arkam.honey پیام دهید."
        cc = SiteContent.objects.filter(key="contact").first()
        cs = (cc.settings or {}) if cc else {}
        email = cs.get("email") or "info@arkam.shop"
        insta = cs.get("instagram") or "arkam.honey"
        hours = str(cs.get("phone_hours") or "").translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))
        seo = (
            "<h1>تماس با آرکام</h1><p>" + escape((cc.body if cc else "") or description) + "</p>"
            + "<h2>راه‌های تماس</h2><ul>"
            + "<li>تلفن پشتیبانی: <a href=\"tel:" + escape(contact_phone(), quote=True) + "\">" + escape(phone_display(contact_phone())) + "</a>" + (" — " + escape(hours) if hours else "") + "</li>"
            + "<li>ایمیل: <a href=\"mailto:" + escape(email, quote=True) + "\">" + escape(email) + "</a></li>"
            + "<li>اینستاگرام: <a href=\"https://www.instagram.com/" + escape(insta, quote=True) + "/\">@" + escape(insta) + "</a></li>"
            + "<li>فرم پیام همین صفحه؛ پاسخ به ایمیلی که وارد می‌کنید فرستاده می‌شود.</li></ul>"
            + (("<h2>آدرس فروشگاه</h2><address><p>" + escape(str(cs.get("address"))) + "</p>"
                + ("<p>ساعت کاری: " + escape(hours) + "</p>" if hours else "") + "</address>") if cs.get("address") else "")
            + "<h2>سفارش عسل</h2>"
            + "<p>سفارش را می‌توانید مستقیم از <a href=\"/products\">فروشگاه سایت</a> ثبت کنید و وضعیتش را در صفحهٔ <a href=\"/track\">پیگیری سفارش</a> ببینید. "
            + "برای سفارش عمده یا هدیهٔ سازمانی با تلفن پشتیبانی تماس بگیرید.</p>"
            + "<p>شاید جواب سؤالتان در <a href=\"/pages/faq\">پرسش‌های متداول</a> یا <a href=\"/pages/shipping\">ارسال و مرجوعی</a> آمده باشد. "
            + "اگر نمی‌دانید کدام عسل را بخرید، <a href=\"/honey-finder\">عسل‌یاب آرکام</a> با چند سؤال کوتاه کمکتان می‌کند.</p>"
        )
    elif request.path == "/journal":
        title = "مجلهٔ آرکام | دانستنی‌های عسل"
        description = "مقاله‌های آرکام دربارهٔ عسل طبیعی، شکرک‌زدن، نگهداری و انتخاب عسل؛ از طعم عسل آویشن و کُنار تا رقص زنبورها و آشپزی با عسل."
        seo = "<h1>مجلهٔ آرکام</h1>" + _article_links(Article.live()[:100])
        graph.append(_crumbs(("خانه", "/"), ("مجله", "/journal")))
    noindex = (
        any(
            request.path.startswith(p)
            for p in [
                "/cart",
                "/checkout",
                "/account",
                "/orders",
                "/login",
                "/favorites",
                "/manage",
                "/track",
                "/welcome",
            ]
        )
        or any(k != "variant" for k in request.GET)
        or code == 404
    )
    org, site, store = _brand()
    if store and request.path in ("/", "/contact"):
        graph = [store] + graph
    head = (
        '<meta property="og:site_name" content="آرکام"/><meta property="og:locale" content="fa_IR"/>'
        '<meta property="og:image" content="' + escape(og_image or (origin + "/brand/og.jpg"), quote=True) + '"/>'
        + ('<meta property="og:image:width" content="1200"/><meta property="og:image:height" content="630"/>' if (og_size or not og_image) else '')
        + '<meta name="twitter:card" content="summary_large_image"/>'
        '<script type="application/ld+json">'
        + json.dumps({"@context": "https://schema.org", "@graph": [org, site] + graph}, ensure_ascii=False).replace("<", "\\u003c")
        + "</script>"
    )
    html = (
        index.read_text()
        .replace("<!--SEO_TITLE-->", escape(title))
        .replace("<!--SEO_DESCRIPTION-->", escape(description, quote=True))
        .replace(
            "<!--CANONICAL-->", escape(origin + canonical, quote=True)
        )
        .replace('content="website"/>', 'content="' + og_type + '"/>', 1)
        .replace('<div id="root"></div>', '<div id="root">' + ('<main class="ssr">' + seo + "</main>" if seo else "") + "</div>", 1)
        .replace("<!--SSR_CONTENT-->", "")
        .replace("<!--ROBOTS-->", "noindex,nofollow" if noindex else "index,follow")
        .replace("<!--SCHEMA-->", head)
    )
    return HttpResponse(html, status=code)


def sitemap(r):
    from xml.sax.saxutils import escape as xml_escape

    articles = list(Article.live())
    paths = (
        ["/", "/products", "/honey-finder", "/contact"]
        + ["/pages/" + s for s in SiteContent.objects.filter(published=True).exclude(key__in=SYSTEM_KEYS).values_list("key", flat=True)]
        + ["/category/" + s for s in Category.objects.filter(active=True).values_list("slug", flat=True)]
    )
    products = list(Product.objects.filter(active=True, category__active=True).prefetch_related("images"))
    newest = {}
    for prod in products:
        newest[prod.category_id] = max(newest.get(prod.category_id, prod.updated_at), prod.updated_at)
    cat_when = {"/category/" + c.slug: newest.get(c.pk) for c in Category.objects.filter(active=True)}
    entries = [(p, cat_when.get(p)) for p in paths]
    if products:
        entries[0] = ("/", max(x.updated_at for x in products))
        entries[1] = ("/products", entries[0][1])
    pics = {}
    for prod in products:
        entries.insert(2 + len(pics), ("/products/" + prod.slug, prod.updated_at))
        pics["/products/" + prod.slug] = [(settings.PUBLIC_ORIGIN + i.image.url, i.alt) for i in prod.images.all()]
    entries.append(("/journal", max((a.modified_on for a in articles), default=None)))
    entries += [("/journal/" + a.slug, a.modified_on) for a in articles]
    return HttpResponse(
        '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'
        + "".join(
            "<url><loc>" + xml_escape(settings.PUBLIC_ORIGIN + p) + "</loc>"
            + ("<lastmod>" + when.date().isoformat() + "</lastmod>" if when else "")
            + "".join("<image:image><image:loc>" + xml_escape(u) + "</image:loc></image:image>" for u, _ in pics.get(p, []))
            + "</url>"
            for p, when in entries
        )
        + "</urlset>",
        content_type="application/xml",
    )


def robots(r):
    return HttpResponse(
        "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /django-admin/\nDisallow: /manage\nDisallow: /account\nDisallow: /orders/\nDisallow: /cart\nDisallow: /checkout\nDisallow: /login\nDisallow: /favorites\nDisallow: /track\nDisallow: /welcome\nSitemap: "
        + settings.PUBLIC_ORIGIN
        + "/sitemap.xml",
        content_type="text/plain",
    )


def docs(request):
    if not request.user.is_staff:
        return HttpResponse(status=404)
    return HttpResponse(
        '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ARKHAM API</title><link rel="stylesheet" href="/docs/swagger-ui.css"><div id="swagger-ui"></div><script src="/docs/swagger-ui-bundle.js"></script><script src="/docs/init.js"></script></html>'
    )


def llms(r):
    """Plain-language site summary for AI assistants (llms.txt convention)."""
    origin = settings.PUBLIC_ORIGIN
    lines = [
        "# آرکام (ARKAM)",
        "",
        "> آرکام برند عسل طبیعی تک‌گل از کوهستان‌های ایران است. برای هر عسل، گل منبع، منطقه و فصل برداشت، رنگ و طعم آن ثبت شده است.",
        "",
        "- وب‌سایت: " + origin + "/",
        "- تلفن: " + _intl_phone(contact_phone()),
        "- ایمیل: info@arkam.shop",
        "- اینستاگرام: https://www.instagram.com/arkam.honey/",
        "- عسل‌یاب (پیشنهاد عسل بر اساس کاربرد، طعم، رنگ، وزن و بودجه): " + origin + "/honey-finder",
        "",
        "## عسل‌ها",
    ]
    for p in _active_products():
        h = (p.specifications or {}).get("_honey") or {}
        extra = "، ".join(x for x in [(_flower(h["flower"])) if h.get("flower") else "", h.get("region", ""), "، ".join(h.get("taste", []))] if x)
        lines.append("- [" + p.name + "](" + origin + "/products/" + p.slug + ")" + (": " + extra if extra else ""))
    lines += ["", "## صفحه‌ها", "- [داستان آرکام](" + origin + "/pages/story)", "- [پرسش‌های متداول](" + origin + "/pages/faq)", "- [تماس](" + origin + "/contact)"]
    return HttpResponse("\n".join(lines) + "\n", content_type="text/plain; charset=utf-8")
