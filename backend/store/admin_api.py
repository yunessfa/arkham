"""Admin panel extras: site analytics, media library, payment/SMS settings, catalogue overview.

Visit tracking is privacy-friendly: no IP address, user agent or cookie is stored. A visitor is
counted once per day from a salted hash kept only in the cache for ~26 hours.
"""

import hashlib
import re
import uuid
from datetime import timedelta
from io import BytesIO
from urllib.parse import urlparse

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Count, F, Q, Sum
from django.utils import timezone
from PIL import Image, UnidentifiedImageError
from rest_framework import permissions, serializers
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from django.core.cache import cache

from . import integrations
from .models import Integration, MediaFile, Order, Product, VisitDay, VisitStat
from .serializers import IMAGE_FORMATS
from .services import audit

BOT_RE = re.compile(r"bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp|telegram|curl|wget|python|java/|go-http", re.I)
MOBILE_RE = re.compile(r"mobile|android|iphone|ipad", re.I)
OWN_HOSTS = {"arkam.shop", "www.arkam.shop", "arkham.ir", "www.arkham.ir", "localhost", "127.0.0.1"}
SKIP_PATHS = re.compile(r"^/(manage|django-admin|api|media|static|assets|payment)(/|$)")
PLAIN_PAGES = {"/", "/products", "/cart", "/checkout", "/login", "/account", "/favorites", "/journal", "/contact", "/track", "/honey-finder", "/welcome"}


def known_page(path):
    """The page to count, or "" when the site has no such page (so nobody can fill the stats with junk)."""
    from .models import Article, Category, SiteContent

    if path in PLAIN_PAGES:
        return path
    m = re.fullmatch(r"/(products|category|journal|pages|orders)/([\w-]{1,200})", path)
    if not m:
        return ""
    kind, slug = m.groups()
    if kind == "orders":
        return "/orders"  # never store order numbers
    found = {
        "products": lambda: Product.objects.filter(slug=slug, active=True),
        "category": lambda: Category.objects.filter(slug=slug, active=True),
        "journal": lambda: Article.live().filter(slug=slug),
        "pages": lambda: SiteContent.objects.filter(key=slug, published=True),
    }[kind]()
    return path if found.exists() else ""


SOURCE_NAMES = {
    "google": "گوگل", "instagram": "اینستاگرام", "l.instagram": "اینستاگرام", "t.co": "توییتر/X", "telegram": "تلگرام",
    "bing": "بینگ", "yandex": "یاندکس", "duckduckgo": "داک‌داک‌گو", "facebook": "فیسبوک", "whatsapp": "واتس‌اپ",
    "trustseal.enamad": "اینماد", "enamad": "اینماد", "torob": "ترب", "emalls": "ایمالز",
}


def tehran_today():
    from zoneinfo import ZoneInfo

    return timezone.now().astimezone(ZoneInfo("Asia/Tehran")).date()


def _source(ref):
    if not ref:
        return ""
    try:
        host = (urlparse(str(ref)).hostname or "").lower()
    except ValueError:
        return ""
    if not host or host in OWN_HOSTS:
        return ""
    host = host[4:] if host.startswith("www.") else host
    for k, name in SOURCE_NAMES.items():
        if host == k or host.startswith(k + ".") or ("." + k + ".") in ("." + host):
            return name
    return host[:120]


def _bump(model_filter, **create):
    obj, made = VisitStat.objects.get_or_create(**model_filter, defaults={"views": 1})
    if not made:
        VisitStat.objects.filter(pk=obj.pk).update(views=F("views") + 1)


class TrackView(APIView):
    """POST {path, ref} from the storefront on every page view (also SPA navigations)."""

    authentication_classes = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = []

    def post(self, r):
        ua = r.META.get("HTTP_USER_AGENT", "")
        path = str(r.data.get("path") or "")[:200].split("?")[0].split("#")[0]
        # authentication_classes is empty (no CSRF needed for a beacon), so read the session directly
        from django.contrib.auth import get_user

        user = get_user(r._request)
        if not path.startswith("/") or SKIP_PATHS.match(path) or BOT_RE.search(ua) or not ua or (user and user.is_authenticated and user.is_staff):
            return Response(status=204)
        ip = r.META.get("REMOTE_ADDR", "")  # set by the ClientAddress middleware
        # crude per-client flood guard: at most 120 counted views per 10 minutes
        from .auth import bump

        flood = "trk:f:" + hashlib.sha256((ip + ua).encode()).hexdigest()[:20]
        if bump(flood, 600) > 120 or bump("trk:ip:" + hashlib.sha256(ip.encode()).hexdigest()[:20], 600) > 1200:
            return Response(status=204)
        path = known_page(re.sub(r"/+$", "", path) or "/")
        if not path:
            return Response(status=204)
        day = tehran_today()
        visitor = hashlib.sha256((settings.SECRET_KEY + str(day) + ip + ua).encode()).hexdigest()[:24]
        new = cache.add("trk:v:" + visitor, 1, 60 * 60 * 26)
        mobile = bool(MOBILE_RE.search(ua))
        src = _source(r.data.get("ref")) if new else ""
        with transaction.atomic():
            d, _ = VisitDay.objects.get_or_create(day=day)
            VisitDay.objects.filter(pk=d.pk).update(
                views=F("views") + 1, visitors=F("visitors") + (1 if new else 0), mobile=F("mobile") + (1 if new and mobile else 0)
            )
            _bump({"day": day, "kind": "path", "key": path})
            if new:
                _bump({"day": day, "kind": "source", "key": src or "مستقیم / نامشخص"})
        return Response(status=204)


class AdminAnalytics(APIView):
    permission_classes = [permissions.IsAdminUser]

    def get(self, r):
        try:
            days = max(7, min(365, int(r.query_params.get("days", 30))))
        except ValueError:
            days = 30
        today = tehran_today()
        start = today - timedelta(days=days - 1)
        rows = {v.day: v for v in VisitDay.objects.filter(day__gte=start)}
        from zoneinfo import ZoneInfo

        tz = ZoneInfo("Asia/Tehran")
        paid = {}
        for o in Order.objects.filter(status__in=["paid", "processing", "shipped", "delivered"], created_at__date__gte=start - timedelta(days=1)).values("created_at", "total"):
            k = o["created_at"].astimezone(tz).date()
            paid.setdefault(k, [0, 0])
            paid[k][0] += 1
            paid[k][1] += int(o["total"])
        series = []
        for i in range(days):
            day = start + timedelta(days=i)
            v = rows.get(day)
            series.append({"day": day.isoformat(), "views": v.views if v else 0, "visitors": v.visitors if v else 0, "orders": paid.get(day, [0, 0])[0], "revenue": paid.get(day, [0, 0])[1]})

        def total(n):
            agg = VisitDay.objects.filter(day__gt=today - timedelta(days=n)).aggregate(v=Sum("views"), u=Sum("visitors"), m=Sum("mobile"))
            return {"views": agg["v"] or 0, "visitors": agg["u"] or 0, "mobile": agg["m"] or 0}

        def top(kind):
            q = VisitStat.objects.filter(kind=kind, day__gte=start).values("key").annotate(views=Sum("views")).order_by("-views")[:12]
            return list(q)

        pages = top("path")
        names = dict(Product.objects.values_list("slug", "name"))
        for p in pages:
            m = re.match(r"^/products/([^/]+)$", p["key"])
            p["label"] = names.get(m.group(1), "") if m else ""
        yesterday = VisitDay.objects.filter(day=today - timedelta(days=1)).first()
        t30 = total(30)
        orders30 = sum(x["orders"] for x in series[-30:])
        sales = r.user.has_perm("store.view_order")
        if not sales:  # visit numbers are for all staff, sales only for those who may see orders
            for x in series:
                x["orders"] = x["revenue"] = None
        return Response({
            "series": series,
            "today": total(1),
            "yesterday": {"views": yesterday.views if yesterday else 0, "visitors": yesterday.visitors if yesterday else 0},
            "week": total(7),
            "month": t30,
            "conversion": round(100 * orders30 / t30["visitors"], 2) if sales and t30["visitors"] else None,
            "pages": pages,
            "sources": top("source"),
            "since": (VisitDay.objects.order_by("day").values_list("day", flat=True).first() or today).isoformat(),
        })


def has_any(user, *codenames):
    return any(user.has_perm("store." + c) for c in codenames)


def _clean_image(f, limit=2400):
    if f.size > 8 * 1024 * 1024:
        raise serializers.ValidationError({"image": "حداکثر حجم تصویر ۸ مگابایت است."})
    try:
        im = Image.open(f, formats=IMAGE_FORMATS)
        if im.width * im.height > 30_000_000:
            raise ValueError()
        im.load()
        im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
        im.thumbnail((limit, limit))
        out = BytesIO()
        im.save(out, "WEBP", quality=86)
        return ContentFile(out.getvalue(), name=uuid.uuid4().hex + ".webp")
    except (UnidentifiedImageError, ValueError, OSError, Image.DecompressionBombError):
        raise serializers.ValidationError({"image": "فایل تصویر معتبر نیست (JPG، PNG یا WEBP)."})


class AdminMedia(APIView):
    """Media library for the article builder and page editor."""

    permission_classes = [permissions.IsAdminUser]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, r):
        if not has_any(r.user, "view_mediafile", "add_mediafile", "change_article"):
            return Response(status=403)
        return Response([{"id": m.id, "url": m.image.url, "alt": m.alt, "created_at": m.created_at} for m in MediaFile.objects.all()[:200]])

    def post(self, r):
        if not has_any(r.user, "add_mediafile", "change_article"):
            return Response(status=403)
        f = r.FILES.get("image")
        if not f:
            raise serializers.ValidationError({"image": "تصویری انتخاب نشده است."})
        alt = serializers.CharField(max_length=180, allow_blank=True, required=False).run_validation(str(r.data.get("alt") or ""))
        m = MediaFile.objects.create(image=_clean_image(f), alt=alt, uploaded_by=r.user)
        audit(r.user, "media.uploaded", m)
        return Response({"id": m.id, "url": m.image.url, "alt": m.alt}, status=201)


def _mask(v):
    v = str(v or "")
    return ("•" * 6 + v[-4:]) if len(v) > 4 else ("•" * len(v))


def _sms_ready():
    v = integrations.value
    return {
        "smsir": bool(v("smsir_api_key") and v("smsir_template_id")),
        "kavenegar": bool(v("kavenegar_api_key") and v("kavenegar_template")),
    }.get(integrations.sms_provider(), False)


class AdminIntegrations(APIView):
    """Payment gateway and SMS panel. Only superusers may change them; secrets are never sent back."""

    permission_classes = [permissions.IsAdminUser]

    def get(self, r):
        p = integrations.payment_provider()
        s = integrations.sms_provider()
        return Response({
            "can_edit": r.user.is_superuser,
            "payment": {
                "provider": p,
                "provider_source": integrations.source("payment_provider"),
                "sep_terminal_id": integrations.value("sep_terminal_id"),
                "zarinpal_merchant_id": _mask(integrations.value("zarinpal_merchant_id")),
                "callback_url": settings.SEP_CALLBACK_URL,
                "server_ip": "82.115.20.175",
                "ready": (p == "sep" and bool(re.fullmatch(r"[0-9]{4,12}", integrations.value("sep_terminal_id")))) or (p == "zarinpal" and bool(integrations.value("zarinpal_merchant_id"))),
            },
            "sms": {
                "provider": s,
                "provider_source": integrations.source("sms_provider"),
                "kavenegar_api_key": _mask(integrations.value("kavenegar_api_key")),
                "kavenegar_template": integrations.value("kavenegar_template"),
                "smsir_api_key": _mask(integrations.value("smsir_api_key")),
                "smsir_template_id": integrations.value("smsir_template_id"),
                "smsir_code_param": integrations.value("smsir_code_param"),
                "smsir_autofill_param": integrations.value("smsir_autofill_param"),
                "ready": _sms_ready(),
            },
        })

    def patch(self, r):
        if not r.user.is_superuser:
            return Response({"error": "فقط مدیر اصلی می‌تواند درگاه و پنل پیامک را تغییر دهد."}, status=403)
        d = r.data
        row, _ = Integration.objects.get_or_create(pk=1)
        changed = []

        def put(field, value):
            if getattr(row, field) != value:
                setattr(row, field, value)
                changed.append(field)

        if "payment_provider" in d:
            v = str(d["payment_provider"] or "")
            if v not in ("", "disabled", "sep", "zarinpal"):
                raise serializers.ValidationError({"payment_provider": "درگاه نامعتبر است."})
            put("payment_provider", v)
        if "sep_terminal_id" in d:
            v = re.sub(r"\D", "", str(d["sep_terminal_id"] or "").translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789")))
            if v and not re.fullmatch(r"[0-9]{4,12}", v):
                raise serializers.ValidationError({"sep_terminal_id": "شماره ترمینال سپ ۴ تا ۱۲ رقم است."})
            put("sep_terminal_id", v)
        if d.get("zarinpal_merchant_id") and "•" not in str(d["zarinpal_merchant_id"]):
            v = str(d["zarinpal_merchant_id"]).strip()
            if not re.fullmatch(r"[0-9a-fA-F-]{36}", v):
                raise serializers.ValidationError({"zarinpal_merchant_id": "مرچنت کد زرین‌پال ۳۶ نویسه است."})
            put("zarinpal_merchant_id", v)
        if "sms_provider" in d:
            v = str(d["sms_provider"] or "")
            if v not in ("", "disabled", "smsir", "kavenegar"):
                raise serializers.ValidationError({"sms_provider": "سرویس پیامک نامعتبر است."})
            put("sms_provider", v)
        if d.get("kavenegar_api_key") and "•" not in str(d["kavenegar_api_key"]):
            v = str(d["kavenegar_api_key"]).strip()
            if not re.fullmatch(r"[A-Za-z0-9+/=-]{20,200}", v):
                raise serializers.ValidationError({"kavenegar_api_key": "کلید API کاوه‌نگار معتبر به نظر نمی‌رسد."})
            put("kavenegar_api_key", v)
        if "kavenegar_template" in d:
            v = str(d["kavenegar_template"] or "").strip()
            if v and not re.fullmatch(r"[A-Za-z0-9_-]{2,100}", v):
                raise serializers.ValidationError({"kavenegar_template": "نام قالب فقط حروف انگلیسی، عدد، - و _ دارد."})
            put("kavenegar_template", v)
        if d.get("smsir_api_key") and "•" not in str(d["smsir_api_key"]):
            v = str(d["smsir_api_key"]).strip()
            if not re.fullmatch(r"[A-Za-z0-9_-]{20,200}", v):
                raise serializers.ValidationError({"smsir_api_key": "کلید API sms.ir معتبر به نظر نمی‌رسد."})
            put("smsir_api_key", v)
        if "smsir_template_id" in d:
            v = str(d["smsir_template_id"] or "").strip().translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789"))
            if v and not re.fullmatch(r"[0-9]{1,9}", v):
                raise serializers.ValidationError({"smsir_template_id": "شناسهٔ قالب sms.ir فقط عدد است."})
            put("smsir_template_id", v)
        for field in ("smsir_code_param", "smsir_autofill_param"):
            if field in d:
                v = str(d[field] or "").strip().strip("#")
                if v and not re.fullmatch(r"[A-Za-z][A-Za-z0-9_]{0,29}", v):
                    raise serializers.ValidationError({field: "نام متغیر با حرف انگلیسی شروع می‌شود و فقط حرف انگلیسی، عدد و _ دارد."})
                put(field, v)
        if row.smsir_autofill_param and row.smsir_autofill_param == (row.smsir_code_param or settings.SMSIR_CODE_PARAM):
            raise serializers.ValidationError({"smsir_autofill_param": "نام دو متغیر قالب باید با هم فرق داشته باشد."})
        # Refuse to switch on a gateway that cannot work, so checkout never breaks silently.
        prov = row.payment_provider or settings.PAYMENT_PROVIDER
        if prov == "sep" and not re.fullmatch(r"[0-9]{4,12}", row.sep_terminal_id or settings.SEP_TERMINAL_ID or ""):
            raise serializers.ValidationError({"sep_terminal_id": "برای فعال کردن درگاه سپ، اول شماره ترمینال را وارد کنید."})
        if prov == "zarinpal" and not (row.zarinpal_merchant_id or settings.ZARINPAL_MERCHANT_ID):
            raise serializers.ValidationError({"zarinpal_merchant_id": "برای فعال کردن زرین‌پال، اول مرچنت کد را وارد کنید."})
        sp = row.sms_provider or settings.SMS_PROVIDER
        if sp == "smsir" and not ((row.smsir_api_key or settings.SMSIR_API_KEY) and (row.smsir_template_id or settings.SMSIR_TEMPLATE_ID)):
            raise serializers.ValidationError({"smsir_api_key": "برای فعال کردن sms.ir، کلید API و شناسهٔ قالب لازم است."})
        if sp == "kavenegar" and not ((row.kavenegar_api_key or settings.KAVENEGAR_API_KEY) and (row.kavenegar_template or settings.KAVENEGAR_TEMPLATE)):
            raise serializers.ValidationError({"kavenegar_api_key": "برای فعال کردن پیامک، کلید API و نام قالب لازم است."})
        row.save()
        integrations.clear()
        audit(r.user, "integrations.updated", row, {"fields": changed})  # names only, never secret values
        return self.get(r)


class AdminSmsTest(APIView):
    permission_classes = [permissions.IsAdminUser]

    def post(self, r):
        if not r.user.is_superuser:
            return Response(status=403)
        from .serializers import _latin
        from .sms import SmsUnavailable, send_login_code

        phone = _latin(r.data.get("phone")).strip()
        if not re.fullmatch(r"09[0-9]{9}", phone):
            raise serializers.ValidationError({"phone": "شمارهٔ موبایل را به شکل ۰۹۱۲۱۲۳۴۵۶۷ وارد کنید."})
        if not cache.add("smstest:" + str(r.user.pk), 1, 60):
            return Response({"error": "هر دقیقه فقط یک پیامک آزمایشی."}, status=429)
        try:
            send_login_code(phone, "12345")
        except SmsUnavailable as e:
            return Response({"ok": False, "error": "ارسال نشد: " + str(e)}, status=400)
        return Response({"ok": True})


class AdminCatalog(APIView):
    """All products with their variants and images for the product manager."""

    permission_classes = [permissions.IsAdminUser]

    def get(self, r):
        # Also used to pick a product in an article and to name products in the review list.
        if not has_any(r.user, "view_product", "view_article", "view_review"):
            return Response(status=403)
        out = []
        qs = Product.objects.select_related("category").prefetch_related("variants", "images").order_by("sort_order", "-created_at")
        for p in qs:
            vs = list(p.variants.all())
            out.append({
                "id": p.id, "name": p.name, "slug": p.slug, "active": p.active, "featured": p.featured, "sort_order": p.sort_order,
                "category": p.category_id, "category_name": p.category.name,
                "images": [{"id": i.id, "image": i.image.url, "alt": i.alt, "position": i.position} for i in p.images.all()],
                "variants": [{"id": v.id, "sku": v.sku, "weight_g": v.weight_g, "price": int(v.price), "sale_price": int(v.sale_price) if v.sale_price is not None else None, "stock": v.stock, "reserved": v.reserved, "active": v.active} for v in vs],
                "min_price": min((int(v.price) for v in vs if v.active), default=None),
                "stock": sum(v.stock - v.reserved for v in vs if v.active),
            })
        return Response(out)


PAGE_KEYS = {"page-home": "صفحهٔ اول", "page-common": "بخش‌های مشترک", "story": "داستان آرکام", "page-journal": "مجله", "page-finder": "عسل‌یاب"}


def _clean_texts(v):
    """{name: str | [ {field: str} ]} with sane limits; empty strings mean "use the default"."""
    if not isinstance(v, dict) or len(v) > 60:
        raise serializers.ValidationError({"texts": "ساختار متن‌ها معتبر نیست."})
    out = {}
    for k, val in v.items():
        if not re.fullmatch(r"[a-z0-9_]{1,40}", str(k)):
            raise serializers.ValidationError({"texts": "نام فیلد معتبر نیست."})
        if isinstance(val, str):
            if len(val) > 2000:
                raise serializers.ValidationError({"texts": "یکی از متن‌ها بیش از حد طولانی است."})
            out[k] = val.strip()
        elif isinstance(val, list) and len(val) <= 20:
            items = []
            for it in val:
                if not isinstance(it, dict) or not all(isinstance(x, str) and len(x) <= 2000 and re.fullmatch(r"[a-z_]{1,20}", f) for f, x in it.items()):
                    raise serializers.ValidationError({"texts": "یکی از فهرست‌ها معتبر نیست."})
                items.append({f: x.strip() for f, x in it.items()})
            out[k] = items
        else:
            raise serializers.ValidationError({"texts": "ساختار متن‌ها معتبر نیست."})
    return out


class AdminPageTexts(APIView):
    """Editable texts of the story / journal / honey-finder pages (SiteContent.settings.texts)."""

    permission_classes = [permissions.IsAdminUser]

    def get(self, r, key):
        if key not in PAGE_KEYS:
            return Response(status=404)
        from .models import SiteContent

        c = SiteContent.objects.filter(key=key).first()
        st = (c.settings or {}) if c else {}
        return Response({"key": key, "texts": st.get("texts") or {}, "title": c.title if c else "", "body": c.body if c else ""})

    def patch(self, r, key):
        if key not in PAGE_KEYS:
            return Response(status=404)
        if not r.user.has_perm("store.change_sitecontent"):
            return Response(status=403)
        from .models import SiteContent

        texts = _clean_texts(r.data.get("texts", {}))
        with transaction.atomic():
            c, _ = SiteContent.objects.select_for_update().get_or_create(key=key, defaults={"title": PAGE_KEYS[key], "published": True, "settings": {}})
            st = dict(c.settings or {})
            st["texts"] = texts
            c.settings = st
            fields = ["settings"]
            if key == "story":
                if "title" in r.data:
                    c.title = serializers.CharField(max_length=180).run_validation(str(r.data.get("title") or "حرف ما"))
                    fields.append("title")
                if "body" in r.data:
                    c.body = serializers.CharField(max_length=20000, allow_blank=True).run_validation(str(r.data.get("body") or ""))
                    fields.append("body")
            if not c.published:
                c.published = True
                fields.append("published")
            c.save(update_fields=fields)
            audit(r.user, "page.updated", c, {"key": key})
        return self.get(r, key)
