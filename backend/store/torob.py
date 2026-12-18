"""Torob product sync endpoint (Product API v3).

Spec: https://github.com/torob/Torob-Sync/blob/main/product_api_v3.md
Every request carries an Ed25519-signed JWT in X-Torob-Token; we verify it with
Torob's public key and require aud == our public hostname.

Each weight (variant) is its own Torob item: page_unique "<product>_<variant>",
grouped by product_group_id, with ?variant=<id> on the page URL so the product
page opens on that weight. Prices are in Toman, as on the site.
"""
import json
import logging
from urllib.parse import urlparse, parse_qs

import jwt
from django.conf import settings
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from .models import Product

log = logging.getLogger("store.torob")

TOROB_PUBLIC_KEY = """-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAt6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=
-----END PUBLIC KEY-----"""
PAGE_SIZE = 100
SORTS = ("date_added_desc", "date_updated_desc", "product_id_desc")


def _bad(msg, status=400):
    return JsonResponse({"error": msg}, status=status, json_dumps_params={"ensure_ascii": False})


def _weight(g):
    return {500: "نیم کیلوگرم", 1000: "یک کیلوگرم"}.get(g, f"{g} گرم")


def _items(products):
    origin = settings.PUBLIC_ORIGIN
    tz = timezone.get_current_timezone()
    out = []
    for p in products:
        imgs = list(p.images.all())
        specs = {k: str(v) for k, v in (p.specifications or {}).items() if not k.startswith("_") and isinstance(v, (str, int, float))}
        honey = (p.specifications or {}).get("_honey") or {}
        desc = " ".join((p.meta_description or p.description or "").split())[:500]
        for v in sorted((x for x in p.variants.all() if x.active), key=lambda x: x.weight_g):
            word = "نیم" if v.weight_g == 500 else "یک"
            mine = [i for i in imgs if word in (i.alt or "")]
            pics = mine + [i for i in imgs if i not in mine]
            if not pics:
                continue  # Torob requires at least one real image
            ok = v.available > 0
            price, base = int(v.current_price), int(v.price)
            out.append({
                "page_unique": f"{p.id}_{v.id}",
                "page_url": f"{origin}/products/{p.slug}?variant={v.id}",
                "product_group_id": str(p.id),
                "title": f"{p.name} آرکام {_weight(v.weight_g)}",
                "subtitle": " ".join(filter(None, ["عسل طبیعی", honey.get("flower") and "تک‌گل " + honey["flower"], honey.get("region")]))[:500],
                "current_price": price if ok else 0,
                **({"old_price": base} if ok and base > price else {}),
                "availability": ok,
                "category_name": p.category.name if p.category_id else "عسل",
                "image_links": [origin + i.image.url for i in pics][:10],
                "short_desc": desc,
                "spec": {"وزن": _weight(v.weight_g), "بسته‌بندی": "شیشه", "برند": "آرکام", **specs},
                "date_added": timezone.localtime(p.created_at, tz).isoformat(),
                "date_updated": timezone.localtime(p.updated_at, tz).isoformat(),
            })
    return out


def _all_items(sort):
    qs = Product.objects.filter(active=True).select_related("category").prefetch_related("images", "variants")
    qs = qs.order_by({"date_added_desc": "-created_at", "date_updated_desc": "-updated_at", "product_id_desc": "-id"}[sort], "-id")
    items = _items(qs)
    if sort == "product_id_desc":  # page_unique is "<product>_<variant>"; keep newest product first
        items.sort(key=lambda x: tuple(int(n) for n in x["page_unique"].split("_")), reverse=True)
    return items


@csrf_exempt
@require_POST
def products(request):
    aud = urlparse(settings.PUBLIC_ORIGIN).netloc
    token = request.headers.get("X-Torob-Token", "")
    try:
        jwt.decode(token, key=TOROB_PUBLIC_KEY, algorithms=["EdDSA"], audience=aud, options={"require": ["exp", "aud"]})
    except jwt.PyJWTError as e:
        log.warning("torob token rejected: %s", e)
        return _bad("invalid token", 401)
    try:
        body = json.loads(request.body or b"")
    except ValueError:
        return _bad("body is not valid json")
    if not isinstance(body, dict) or not body:
        return _bad("request body is empty")

    head = {"api_version": "torob_api_v3"}
    if "page_urls" in body or "page_uniques" in body:
        urls, uniques = body.get("page_urls"), body.get("page_uniques")
        wanted = urls if urls is not None else uniques
        if not isinstance(wanted, list) or not wanted or not all(isinstance(x, str) for x in wanted):
            return _bad("page_urls / page_uniques must be a non-empty list of strings")
        items = _all_items("date_added_desc")
        if uniques is not None:
            s = set(uniques)
            found = [x for x in items if x["page_unique"] in s]
        else:
            found = []
            for u in urls:
                pu = urlparse(u)
                slug = pu.path.rstrip("/").rsplit("/", 1)[-1]
                vid = (parse_qs(pu.query).get("variant") or [None])[0]
                found += [x for x in items if x["page_url"].split("?")[0].endswith("/products/" + slug)
                          and (vid is None or x["page_unique"].endswith("_" + vid)) and x not in found]
        return JsonResponse({**head, "current_page": 1, "total": len(found), "max_pages": 1, "products": found}, json_dumps_params={"ensure_ascii": False})

    sort = body.get("sort")
    if sort is None:
        return _bad("sort parameter is not provided")
    if sort not in SORTS:
        return _bad("sort parameter is not valid")
    items = _all_items(sort)

    if "cursor" in body or ("page" not in body and sort == "product_id_desc"):
        if any(k in body for k in ("page", "limit", "size")):
            return _bad("page/limit/size are not allowed with cursor pagination")
        start = 0
        if "cursor" in body:
            c = body["cursor"]
            if not isinstance(c, str) or not c.isdigit():
                return _bad("cursor is not valid")
            start = int(c)
        chunk = items[start:start + PAGE_SIZE]
        nxt = str(start + PAGE_SIZE) if start + PAGE_SIZE < len(items) else None
        return JsonResponse({**head, "total": len(items), "max_pages": None, "next_cursor": nxt, "products": chunk}, json_dumps_params={"ensure_ascii": False})

    page = body.get("page")
    if page is None:
        return _bad("page parameter is not provided")
    if not isinstance(page, int) or isinstance(page, bool) or page < 1:
        return _bad("page parameter is not valid")
    pages = max(1, -(-len(items) // PAGE_SIZE))
    chunk = items[(page - 1) * PAGE_SIZE: page * PAGE_SIZE]
    return JsonResponse({**head, "current_page": page, "total": len(items), "max_pages": pages, "next_cursor": None, "products": chunk}, json_dumps_params={"ensure_ascii": False})
