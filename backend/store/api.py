import uuid
from decimal import Decimal
from django.contrib.auth import authenticate, login, logout, get_user_model
from django.utils import timezone
from django.db import transaction, connection
from django.db.models import Q, F, Min, Case, When, DecimalField, Sum, Count
from django.shortcuts import redirect, get_object_or_404
from django.http import JsonResponse, HttpResponse
from django.views.decorators.csrf import ensure_csrf_cookie, csrf_protect, csrf_exempt
from rest_framework.parsers import FormParser, MultiPartParser, JSONParser
from django.utils.decorators import method_decorator
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import viewsets, status, permissions, serializers
from drf_spectacular.utils import extend_schema, extend_schema_view, inline_serializer
from drf_spectacular.types import OpenApiTypes
from rest_framework.views import APIView, exception_handler as drf_exception_handler
from rest_framework.response import Response
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.throttling import ScopedRateThrottle
from django.core.cache import cache
from .models import *
from .serializers import *
from .services import *
from .payments import GatewayUnavailable, GatewayRejected
from .text import search_variants
from . import integrations
from .iran import PROVINCES
from .sms import enabled as sms_enabled
from django.conf import settings
from django.db.models.functions import TruncDate
from zoneinfo import ZoneInfo


def exception_handler(exc, context):
    if isinstance(exc, DjangoValidationError):
        exc = serializers.ValidationError(exc.messages)
    if isinstance(exc, (GatewayUnavailable, GatewayRejected)):
        return Response({"error": {"message": str(exc)}}, status=503)
    response = drf_exception_handler(exc, context)
    if response is not None:
        response.data = {"error": response.data}
    return response


class PublicRead(viewsets.ReadOnlyModelViewSet):
    permission_classes = [permissions.AllowAny]


class ProductView(PublicRead):
    serializer_class = ProductSerializer
    lookup_field = "slug"

    def get_queryset(self):
        now = timezone.now()
        p = self.request.query_params
        qs = (
            Product.objects.filter(active=True, category__active=True)
            .select_related("category")
            .prefetch_related("variants", "images")
        )
        effective = Case(
            When(
                variants__active=True,
                variants__sale_start__lte=now,
                variants__sale_end__gt=now,
                variants__sale_price__isnull=False,
                then=F("variants__sale_price"),
            ),
            default=F("variants__price"),
            output_field=DecimalField(),
        )
        qs = qs.annotate(min_price=Min(effective, filter=Q(variants__active=True)))
        # Subqueries keep rating numbers exact despite the variant joins above.
        from django.db.models import OuterRef, Subquery, Avg, IntegerField, FloatField

        approved = Review.objects.filter(product=OuterRef("pk"), approved=True).values(
            "product"
        )
        qs = qs.annotate(
            rating_avg=Subquery(
                approved.annotate(a=Avg("rating")).values("a")[:1],
                output_field=FloatField(),
            ),
            rating_count=Subquery(
                approved.annotate(c=Count("id")).values("c")[:1],
                output_field=IntegerField(),
            ),
        )
        if p.get("q"):
            match = Q()
            for term in search_variants(p["q"]):
                match |= (
                    Q(name__icontains=term)
                    | Q(description__icontains=term)
                    | Q(category__name__icontains=term)
                )
            qs = qs.filter(match)
        if p.get("category"):
            qs = qs.filter(category__slug=p["category"])
        for name, op in [("min_price", "gte"), ("max_price", "lte")]:
            if p.get(name):
                try:
                    val = Decimal(p[name])
                    assert val.is_finite() and 0 <= val <= 10**14
                except Exception:
                    raise serializers.ValidationError("بازه قیمت معتبر نیست.")
                qs = qs.filter(**{"min_price__" + op: val})
        if p.get("weight"):
            try:
                weight = int(p["weight"])
            except ValueError:
                raise serializers.ValidationError("وزن معتبر نیست.")
            qs = qs.filter(variants__weight_g=weight, variants__active=True)
        if p.get("available") == "1":
            qs = qs.filter(
                variants__stock__gt=F("variants__reserved"), variants__active=True
            )
        if p.get("sale") == "1":
            qs = qs.filter(
                variants__sale_start__lte=now,
                variants__sale_end__gt=now,
                variants__sale_price__isnull=False,
                variants__active=True,
            )
        if p.get("featured") == "1":
            qs = qs.filter(featured=True)
        sort = p.get("sort", "recommended")
        if sort == "recommended":
            # In-stock honeys first, then the catalogue's own order.
            from django.db.models import Exists, OuterRef

            in_stock = Variant.objects.filter(product=OuterRef("pk"), active=True, stock__gt=F("reserved"))
            qs = qs.annotate(in_stock=Exists(in_stock)).order_by("-in_stock", "-featured", "sort_order", "-id")
        elif sort == "bestselling":
            from django.db.models import OuterRef, Subquery

            sales = (
                OrderItem.objects.filter(
                    variant__product=OuterRef("pk"),
                    order__paid_at__isnull=False,
                    order__status__in=["paid", "processing", "shipped", "delivered"],
                )
                .values("variant__product")
                .annotate(qty=Sum("quantity"))
                .values("qty")
            )
            qs = qs.annotate(sold=Subquery(sales)).order_by(
                F("sold").desc(nulls_last=True), "-id"
            )
        else:
            qs = qs.order_by(
                {
                    "price": "min_price",
                    "-price": "-min_price",
                    "newest": "-created_at",
                }.get(sort, "-created_at"),
                "-id",
            )
        return qs.distinct()


class AssetView(PublicRead):
    queryset = SiteAsset.objects.filter(active=True).order_by("key")
    serializer_class = SiteAssetSerializer
    pagination_class = None


class CategoryView(PublicRead):
    queryset = Category.objects.filter(active=True)
    serializer_class = CategorySerializer
    pagination_class = None


class ContentView(PublicRead):
    queryset = SiteContent.objects.filter(published=True)
    serializer_class = SiteContentSerializer
    lookup_field = "key"
    pagination_class = None


class ArticleView(PublicRead):
    queryset = Article.objects.none()  # only tells the API docs which model this is
    serializer_class = ArticleSerializer
    lookup_field = "slug"

    def get_serializer_class(self):
        return ArticleDetailSerializer if self.action == "retrieve" else ArticleSerializer

    def get_queryset(self):
        return Article.live()


class ShippingView(PublicRead):
    queryset = ShippingMethod.objects.filter(active=True)
    serializer_class = ShippingSerializer
    pagination_class = None


@method_decorator(ensure_csrf_cookie, name="dispatch")
class SessionView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, r):
        u = r.user
        return Response(
            {
                "authenticated": u.is_authenticated,
                "user": (
                    {
                        "id": u.pk,
                        "username": u.username,
                        "first_name": u.first_name,
                        "is_staff": u.is_staff,
                        "is_superuser": u.is_superuser,
                        "permissions": sorted(u.get_all_permissions()),
                    }
                    if u.is_authenticated
                    else None
                ),
                "payment_provider": integrations.payment_provider(),
                "development": settings.DEBUG,
                "phone_login": sms_enabled(),
                "demo_mode": settings.DEMO_MODE or SiteContent.objects.filter(key="demo-notice", published=True).exists(),
                "profile_complete": bool(
                    u.is_authenticated
                    and getattr(getattr(u, "customer", None), "completed_at", None)
                ),
            }
        )


@method_decorator(csrf_protect, name="dispatch")
class AuthView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "sensitive"

    def post(self, r, kind):
        if kind == "logout":
            logout(r)
            return Response({"ok": True})
        old = r.session.session_key
        if kind == "register":
            s = RegisterSerializer(data=r.data)
            s.is_valid(raise_exception=True)
            with transaction.atomic():
                user = get_user_model().objects.create_user(**s.validated_data)
        elif kind == "login":
            s = LoginSerializer(data=r.data)
            s.is_valid(raise_exception=True)
            # Failures are counted in store.auth (shared with /django-admin/), besides the address throttle.
            from .auth import blocked

            if blocked(r, s.validated_data["username"]):
                return Response(
                    {"error": "تلاش‌های ورود بیش از حد مجاز است؛ بعداً تلاش کنید."},
                    status=429,
                )
            user = authenticate(r, **s.validated_data)
            if not user:
                return Response(
                    {"error": "نام کاربری یا رمز عبور درست نیست."}, status=400
                )
        else:
            return Response(status=404)
        merge_cart(user, old)
        login(r, user, backend="django.contrib.auth.backends.ModelBackend")
        return Response({"ok": True})


class AddressView(viewsets.ModelViewSet):
    serializer_class = AddressSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Address.objects.none()
        return Address.objects.filter(user=self.request.user).order_by("id")

    def perform_create(self, s):
        s.save(user=self.request.user)


class CartView(APIView):
    permission_classes = [permissions.AllowAny]

    def payload(self, r):
        c = cart_for(r)
        data = []
        total = Decimal(0)
        for i in (
            c.items.select_related("variant__product")
            .prefetch_related("variant__product__images")
            .order_by("id")
        ):
            v = i.variant
            price = v.current_price
            total += price * i.quantity
            data.append(
                {
                    "variant": v.pk,
                    "product": v.product.name,
                    "slug": v.product.slug,
                    "weight_g": v.weight_g,
                    "quantity": i.quantity,
                    "price": str(price),
                    "available": v.available,
                    "line_total": str(price * i.quantity),
                    "image": (
                        r.build_absolute_uri(img.image.url)
                        if (img := v.product.images.first())
                        else None
                    ),
                    "active": v.active and v.product.active,
                }
            )
        return {"items": data, "subtotal": str(total), "currency": "IRT"}

    def get(self, r):
        return Response(self.payload(r))

    @method_decorator(csrf_protect)
    def post(self, r):
        s = CartInput(data=r.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        with transaction.atomic():
            c = cart_for(r)
            Cart.objects.select_for_update().get(pk=c.pk)
            if d["quantity"] == 0:
                # Removing an item must also work after its product was unpublished.
                c.items.filter(variant_id=d["variant"]).delete()
            else:
                v = Variant.objects.filter(
                    pk=d["variant"],
                    active=True,
                    product__active=True,
                    product__category__active=True,
                ).first()
                if not v:
                    raise serializers.ValidationError("محصول قابل خرید نیست.")
                if v.available < d["quantity"]:
                    raise serializers.ValidationError("موجودی کافی نیست.")
                CartItem.objects.update_or_create(
                    cart=c, variant=v, defaults={"quantity": d["quantity"]}
                )
        return Response(self.payload(r))


class OrderView(viewsets.ReadOnlyModelViewSet):
    serializer_class = OrderSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Order.objects.none()
        return (
            Order.objects.filter(user=self.request.user)
            .prefetch_related("items")
            .select_related("payment")
        )

    def create(self, r):
        s = CheckoutSerializer(data=r.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        release_expired_orders()
        o = create_order(
            r.user,
            cart_for(r),
            d["address"],
            d["shipping"],
            d["idempotency_key"],
            d.get("coupon", ""),
        )
        return Response(OrderSerializer(o).data, status=201)

    @action(detail=True, methods=["post"])
    def pay(self, r, pk=None):
        self.get_object()
        url = start_payment(pk, r.user)
        if not url:
            return Response(
                {
                    "error": "پاسخ درگاه نامشخص است؛ پرداخت دوباره آغاز نشد. با پشتیبانی تماس بگیرید."
                },
                status=503,
            )
        return Response({"url": url})

    @action(detail=True, methods=["post"])
    def simulate(self, r, pk=None):
        o = self.get_object()
        if not settings.DEBUG or o.payment.provider != "mock":
            return Response(status=404)
        if not o.payment.authority:
            raise serializers.ValidationError("ابتدا پرداخت را آغاز کنید.")
        return Response(
            OrderSerializer(settle_payment(o.payment.authority, r.user)).data
        )

    @action(detail=True, methods=["post"])
    def cancel(self, r, pk=None):
        self.get_object()
        return Response(OrderSerializer(cancel_unstarted(pk, r.user)).data)

    @action(detail=True, methods=["get"])
    def invoice(self, r, pk=None):
        return invoice_response(self.get_object())


def invoice_response(o):
    from django.template.loader import render_to_string

    return HttpResponse(
        render_to_string("invoice.html", {"order": o, "items": o.items.all(), "payment": getattr(o, "payment", None)})
    )


class Callback(APIView):
    """Zarinpal sends the buyer back here with ?Authority=...&Status=OK|NOK.

    The browser's Status is never trusted on its own: the payment is always verified with Zarinpal.
    Only a definite refusal from Zarinpal marks the attempt failed (the buyer may then pay again);
    an unreachable gateway or an internal mismatch leaves it for reconciliation.
    """

    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "payment"

    def get(self, r):
        a = r.query_params.get("Authority", "")
        bank_status = r.query_params.get("Status", "")
        p = Payment.objects.filter(authority=a, provider="zarinpal").first() if a else None
        if not p:
            return redirect("/account?payment=invalid")
        order_url = "/orders/" + str(p.order_id)
        try:
            settle_payment(a)
        except GatewayUnavailable:
            return redirect(order_url + "?payment=unverified")
        except GatewayRejected:
            with transaction.atomic():
                q = Payment.objects.select_for_update().get(pk=p.pk)
                if q.state not in ("succeeded",):
                    q.state = "failed"
                    q.save(update_fields=["state"])
            return redirect(order_url + "?payment=" + ("cancelled" if bank_status != "OK" else "failed"))
        except (serializers.ValidationError, DjangoValidationError):
            return redirect(order_url + "?payment=unverified")
        return redirect(order_url + "?payment=success")


@method_decorator(csrf_exempt, name="dispatch")
class SepCallback(APIView):
    """SEP posts the bank result here (form data). The browser result is never trusted on its own:
    only a successful VerifyTransaction with a matching amount marks the order as paid."""

    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "payment"
    parser_classes = [FormParser, MultiPartParser, JSONParser]

    def handle(self, data):
        token = str(data.get("Token", "") or data.get("token", ""))
        state = str(data.get("State", "") or data.get("state", ""))
        refnum = str(data.get("RefNum", "") or data.get("refNum", ""))
        p = Payment.objects.filter(authority=token, provider="sep").select_related("order").first() if token else None
        if not p:
            return redirect("/account?payment=invalid")
        order_url = "/orders/" + str(p.order_id)
        if state != "OK" or not refnum:
            with transaction.atomic():
                q = Payment.objects.select_for_update().get(pk=p.pk)
                if q.state == "pending":
                    q.state = "failed"
                    q.save(update_fields=["state"])
            reason = "cancelled" if state in ("CanceledByUser", "SessionIsNull") else "failed"
            return redirect(order_url + "?payment=" + reason)
        try:
            settle_payment(token, None, refnum)
        except GatewayUnavailable:
            return redirect(order_url + "?payment=unverified")
        except (GatewayRejected, serializers.ValidationError, DjangoValidationError):
            with transaction.atomic():
                q = Payment.objects.select_for_update().get(pk=p.pk)
                if q.state != "succeeded":
                    q.state = "failed"
                    q.save(update_fields=["state"])
            return redirect(order_url + "?payment=failed")
        return redirect(order_url + "?payment=success")

    def post(self, r):
        return self.handle(r.data)

    def get(self, r):
        return self.handle(r.query_params)


class ReviewView(viewsets.ModelViewSet):
    serializer_class = ReviewSerializer
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        q = Review.objects.filter(approved=True, product__active=True).select_related(
            "user"
        )
        if self.request.query_params.get("product"):
            q = q.filter(product_id=self.request.query_params["product"])
        return q.order_by("-created_at")

    def perform_create(self, s):
        s.save(user=self.request.user, approved=False)


class FavoriteView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, r):
        return Response(
            ProductSerializer(
                Product.objects.filter(active=True, favorite__user=r.user)
                .prefetch_related("variants", "images")
                .select_related("category"),
                many=True,
            ).data
        )

    def post(self, r):
        s = serializers.IntegerField(min_value=1)
        pk = s.run_validation(r.data.get("product"))
        if not Product.objects.filter(pk=pk, active=True).exists():
            return Response(status=404)
        Favorite.objects.get_or_create(user=r.user, product_id=pk)
        return Response({"ok": True})

    def delete(self, r):
        pk = serializers.IntegerField(min_value=1).run_validation(r.data.get("product"))
        Favorite.objects.filter(user=r.user, product_id=pk).delete()
        return Response(status=204)


class NewsletterView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "sensitive"

    @method_decorator(csrf_protect)
    def post(self, r):
        s = NewsletterSerializer(data=r.data)
        s.is_valid(raise_exception=True)
        Newsletter.objects.update_or_create(
            email=s.validated_data["email"].lower(),
            defaults={"active": True, "consent_at": timezone.now()},
        )
        return Response({"ok": True})

    def delete(self, r):
        if not r.user.is_authenticated:
            return Response(status=403)
        Newsletter.objects.filter(email__iexact=r.user.email).update(active=False)
        return Response(status=204)


class SupportView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "sensitive"

    @method_decorator(csrf_protect)
    def post(self, r):
        s = SupportSerializer(data=r.data)
        s.is_valid(raise_exception=True)
        s.save()
        return Response({"ok": True}, status=201)


class NotificationView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, r):
        return Response(
            list(
                Notification.objects.filter(user=r.user)
                .order_by("-created_at")
                .values("id", "text", "read", "created_at")[:100]
            )
        )

    def post(self, r):
        pk = serializers.IntegerField(min_value=1).run_validation(r.data.get("id"))
        Notification.objects.filter(user=r.user, pk=pk).update(read=True)
        return Response({"ok": True})


class ModelPermissions(permissions.DjangoModelPermissions):
    perms_map = {
        **permissions.DjangoModelPermissions.perms_map,
        "GET": ["%(app_label)s.view_%(model_name)s"],
        "HEAD": ["%(app_label)s.view_%(model_name)s"],
        "OPTIONS": ["%(app_label)s.view_%(model_name)s"],
    }

    def has_permission(self, r, v):
        return (
            r.user.is_authenticated and r.user.is_staff and super().has_permission(r, v)
        )


class AdminModelView(viewsets.ModelViewSet):
    permission_classes = [ModelPermissions]
    http_method_names = ["get", "post", "put", "patch", "delete", "head", "options"]

    def destroy(self, r, *args, **kwargs):
        # Only product photos can be deleted from the panel; everything else is deactivated instead.
        if self.get_queryset().model is not ProductImage:
            return Response(status=405)
        obj = self.get_object()
        audit(r.user, "admin.deleted", obj, {"product": obj.product_id})
        obj.image.delete(save=False)
        obj.delete()
        return Response(status=204)

    def create(self, r, *args, **kwargs):
        if self.get_queryset().model in [Review, SupportMessage]:
            return Response(status=405)
        return super().create(r, *args, **kwargs)

    def perform_create(self, s):
        with transaction.atomic():
            obj = s.save()
            audit(self.request.user, "admin.created", obj)

    def perform_update(self, s):
        with transaction.atomic():
            # Serialize edits with stock reservation paths, not stale serializer instances.
            current = self.get_queryset().select_for_update().get(pk=s.instance.pk)
            s.instance = current
            obj = s.save()
            audit(self.request.user, "admin.updated", obj)


ADMIN_MODELS = {
    "assets": (SiteAsset, ()),
    "products": (Product, ()),
    "categories": (Category, ()),
    "variants": (Variant, ("stock", "reserved")),
    "images": (ProductImage, ()),
    "shipping": (ShippingMethod, ()),
    "coupons": (Coupon, ()),
    "articles": (Article, ()),
    "content": (SiteContent, ()),
    "reviews": (Review, ("product", "user", "rating", "text", "created_at")),
    "support": (SupportMessage, ("name", "email", "message", "created_at")),
}


def _to_latin_digits(v):
    return str(v or "").translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))


class ComingSoonSettings(APIView):
    """On/off switch for the story-style 'coming soon' page shown to visitors (staff still see the site)."""

    permission_classes = [permissions.IsAdminUser]

    def _obj(self):
        obj, _ = SiteContent.objects.get_or_create(key="coming-soon", defaults={"title": "به‌زودی", "settings": {"enabled": False}, "published": False})
        return obj

    def get(self, r):
        return Response({"enabled": bool((self._obj().settings or {}).get("enabled"))})

    def patch(self, r):
        if not r.user.has_perm("store.change_sitecontent"):
            return Response(status=403)
        obj = self._obj()
        st = dict(obj.settings or {})
        st["enabled"] = bool(r.data.get("enabled"))
        obj.settings = st
        obj.save(update_fields=["settings"])
        audit(r.user, "coming_soon.updated", obj, {"enabled": st["enabled"]})
        return Response({"enabled": st["enabled"]})


class ContactSettings(APIView):
    """Contact details shown in the footer, the contact page, schema.org data and policy texts.

    Changing the phone here also rewrites the old number inside published page texts
    (contact, terms, shipping, privacy, FAQ…), so the site never shows two different numbers.
    """

    permission_classes = [permissions.IsAdminUser]
    FIELDS = ("phone", "phone_hours", "email", "instagram", "footer_text", "address")

    def _obj(self):
        obj, _ = SiteContent.objects.get_or_create(key="contact", defaults={"title": "تماس", "settings": {}, "published": True})
        return obj

    def get(self, r):
        s = self._obj().settings or {}
        from .web import contact_phone
        return Response({
            "phone": contact_phone(),
            "phone_hours": s.get("phone_hours") or "",
            "email": s.get("email") or "info@arkam.shop",
            "instagram": s.get("instagram") or "arkam.honey",
            "footer_text": s.get("footer_text") or "",
            "address": s.get("address") or "",
        })

    def patch(self, r):
        if not r.user.has_perm("store.change_sitecontent"):
            return Response(status=403)
        d = r.data
        phone = "".join(ch for ch in _to_latin_digits(d.get("phone")) if ch.isdigit())
        if phone.startswith("98") and len(phone) == 12:
            phone = "0" + phone[2:]
        if not (len(phone) == 11 and phone.startswith("0") and phone[1] != "0"):
            raise serializers.ValidationError({"phone": "شماره را کامل با کد شهر یا ۰۹ وارد کنید؛ مثل ۰۵۱۳۴۶۲۰۲۹۷ یا ۰۹۱۲۱۲۳۴۵۶۷ (۱۱ رقم)."})
        email = serializers.EmailField(max_length=120).run_validation(d.get("email"))
        insta = str(d.get("instagram") or "").strip().lstrip("@")
        import re
        if not re.fullmatch(r"[A-Za-z0-9._]{2,30}", insta):
            raise serializers.ValidationError({"instagram": "نام کاربری اینستاگرام فقط حروف انگلیسی، عدد، نقطه و _ دارد."})
        hours = serializers.CharField(max_length=200, allow_blank=True, required=False).run_validation(str(d.get("phone_hours") or "").strip())
        footer = serializers.CharField(max_length=300, allow_blank=True, required=False).run_validation(str(d.get("footer_text") or "").strip())
        address = serializers.CharField(max_length=300, allow_blank=True, required=False).run_validation(" ".join(str(d.get("address") or "").split())) if "address" in d else None
        from .web import contact_phone, phone_display
        with transaction.atomic():
            obj = SiteContent.objects.select_for_update().get(pk=self._obj().pk)
            old = contact_phone()
            old_email = (obj.settings or {}).get("email") or "info@arkam.shop"
            st = dict(obj.settings or {})
            st.update({"phone": phone, "phone_hours": hours, "email": email, "instagram": insta, "footer_text": footer})
            if address is not None:
                st["address"] = address
            socials = [x for x in st.get("socials") or [] if "instagram.com" not in str(x.get("url", ""))]
            st["socials"] = [{"url": "https://instagram.com/" + insta, "label": "اینستاگرام"}] + socials
            obj.settings = st
            obj.save(update_fields=["settings"])
            changed = []
            pairs = []
            if old != phone:
                # also the spaced mobile form older texts may contain ("۰۹۳۸ ۷۸۹ ۲۱۶۱")
                spaced = (old[:4] + " " + old[4:7] + " " + old[7:]).translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹"))
                pairs += [(phone_display(old), phone_display(phone)), (spaced, phone_display(phone)), (old, phone)]
            if old_email.lower() != email.lower():
                pairs.append((old_email, email))
            if pairs:
                for c in SiteContent.objects.select_for_update().exclude(body=""):
                    body = c.body
                    for a, b in pairs:
                        body = body.replace(a, b)
                    if body != c.body:
                        c.body = body
                        c.save(update_fields=["body"])
                        changed.append(c.key)
            audit(r.user, "contact.updated", obj, {"phone": phone, "email": email, "texts_updated": changed})
        return Response({**self.get(r).data, "texts_updated": changed})


class StockAdjust(APIView):
    permission_classes = [permissions.IsAdminUser]

    def post(self, r, pk):
        if not r.user.has_perm("store.change_variant"):
            return Response(status=403)
        delta = serializers.IntegerField(
            min_value=-100000, max_value=100000
        ).run_validation(r.data.get("delta"))
        reason = serializers.CharField(max_length=200, min_length=3).run_validation(
            r.data.get("reason")
        )
        with transaction.atomic():
            v = get_object_or_404(Variant.objects.select_for_update(), pk=pk)
            if v.stock + delta < v.reserved:
                raise serializers.ValidationError(
                    "موجودی از رزروهای فعال کمتر خواهد شد."
                )
            v.stock += delta
            v.save(update_fields=["stock"])
            InventoryMovement.objects.create(
                variant=v, delta=delta, reason=reason, actor=r.user
            )
            audit(r.user, "inventory.adjusted", v, {"delta": delta, "reason": reason})
        return Response({"stock": v.stock, "reserved": v.reserved})


class AdminOrderView(viewsets.ReadOnlyModelViewSet):
    queryset = Order.objects.all().select_related("payment").prefetch_related("items")
    serializer_class = OrderSerializer
    permission_classes = [ModelPermissions]

    def get_queryset(self):
        q = super().get_queryset()
        st = self.request.query_params.get("status")
        term = self.request.query_params.get("q")
        if st:
            q = q.filter(status=st)
        if term:
            try:
                q = q.filter(pk=uuid.UUID(term))
            except ValueError:
                q = q.filter(user__username__icontains=term[:150])
        return q

    @action(detail=True, methods=["post"])
    def transition(self, r, pk=None):
        self.get_object()
        if not r.user.has_perm("store.change_order"):
            return Response(status=403)
        s = serializers.CharField(max_length=20).run_validation(r.data.get("status"))
        tracking = serializers.CharField(
            max_length=120, allow_blank=True
        ).run_validation(r.data.get("tracking_code", ""))
        note = serializers.CharField(max_length=5000, allow_blank=True).run_validation(
            r.data.get("note", "")
        )
        return Response(OrderSerializer(transition(pk, r.user, s, tracking, note)).data)

    @action(detail=True, methods=["get"])
    def invoice(self, r, pk=None):
        return invoice_response(self.get_object())


class AdminAudit(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.all()
    serializer_class = admin_serializer(AuditLog)
    permission_classes = [ModelPermissions]


class AdminCustomers(APIView):
    permission_classes = [permissions.IsAdminUser]

    def get(self, r):
        if not r.user.has_perm("auth.view_user"):
            return Response(status=403)
        users = get_user_model().objects.filter(is_staff=False)
        if r.query_params.get("q"):
            users = users.filter(username__icontains=r.query_params["q"][:150])
        return Response(
            list(
                users.order_by("-date_joined").values(
                    "id", "username", "first_name", "email", "date_joined", "is_active"
                )[:100]
            )
        )


class Dashboard(APIView):
    permission_classes = [permissions.IsAdminUser]

    def get(self, r):
        if not r.user.has_perms(
            ["store.view_order", "store.view_variant", "auth.view_user"]
        ):
            return Response(status=403)
        paid = Order.objects.filter(paid_at__isnull=False).exclude(
            status__in=["review", "cancelled"]
        )
        today = timezone.localdate()
        return Response(
            {
                "paid_revenue": str(paid.aggregate(total=Sum("total"))["total"] or 0),
                "today_revenue": str(
                    paid.filter(paid_at__date=today).aggregate(total=Sum("total"))[
                        "total"
                    ]
                    or 0
                ),
                "orders": Order.objects.count(),
                "pending": Order.objects.filter(status="pending").count(),
                "shipped": Order.objects.filter(status="shipped").count(),
                "to_prepare": Order.objects.filter(status="paid").count(),
                "to_ship": Order.objects.filter(status="processing").count(),
                "to_review": Order.objects.filter(status="review").count(),
                # Only for people who may open those lists.
                "new_messages": SupportMessage.objects.filter(resolved=False).count()
                if r.user.has_perm("store.view_supportmessage") else 0,
                "new_reviews": Review.objects.filter(approved=False).count()
                if r.user.has_perm("store.view_review") else 0,
                "customers": get_user_model().objects.filter(is_staff=False).count(),
                "low_stock": list(
                    Variant.objects.filter(
                        active=True, product__active=True, stock__lte=F("reserved") + 5
                    ).order_by("stock").values("id", "sku", "stock", "reserved", "weight_g", "product__name")[:20]
                ),
                "daily_sales": list(
                    # Portable (PostgreSQL and the SQLite demo), in shop-local days.
                    paid.annotate(
                        day=TruncDate("paid_at", tzinfo=ZoneInfo(settings.TIME_ZONE))
                    )
                    .values("day")
                    .annotate(revenue=Sum("total"))
                    .order_by("-day")[:30]
                ),
                "recent_orders": OrderSerializer(
                    Order.objects.all()[:8], many=True
                ).data,
            }
        )


@extend_schema(responses=OpenApiTypes.OBJECT)
@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def health(r):
    try:
        with connection.cursor() as c:
            c.execute("SELECT 1")
            c.fetchone()
        cache.set("health", "ok", 10)
        if cache.get("health") != "ok":
            raise RuntimeError()
    except Exception:
        return Response({"status": "unavailable"}, status=503)
    return Response({"status": "ok"})


# Explicit schemas for endpoints not backed by generic serializer views.
from drf_spectacular.utils import extend_schema, extend_schema_view, inline_serializer
from drf_spectacular.types import OpenApiTypes

SessionView = extend_schema_view(
    get=extend_schema(
        responses=OpenApiTypes.OBJECT,
        description="Current session, permissions and payment availability. Also sets the CSRF cookie.",
    )
)(SessionView)
AuthRequest = inline_serializer(
    "AuthRequest",
    fields={
        "username": serializers.CharField(required=False),
        "password": serializers.CharField(required=False, write_only=True),
        "email": serializers.EmailField(required=False),
        "first_name": serializers.CharField(required=False),
    },
)
AuthView = extend_schema_view(
    post=extend_schema(
        request=AuthRequest,
        responses=OpenApiTypes.OBJECT,
        description="kind: login, register or logout. All requests require a CSRF cookie/header, including anonymous login. Registration requires all four fields.",
    )
)(AuthView)
CartView = extend_schema_view(
    get=extend_schema(responses=OpenApiTypes.OBJECT),
    post=extend_schema(
        request=CartInput,
        responses=OpenApiTypes.OBJECT,
        description="Sets absolute quantity. A quantity of zero removes the item. Prices are never accepted from the browser.",
    ),
)(CartView)
OrderView = extend_schema_view(
    create=extend_schema(request=CheckoutSerializer, responses={201: OrderSerializer}),
    pay=extend_schema(request=None, responses=OpenApiTypes.OBJECT),
    simulate=extend_schema(
        request=None,
        responses=OrderSerializer,
        description="Development-only mock confirmation. Returns 404 in production.",
    ),
    cancel=extend_schema(request=None, responses=OrderSerializer),
    invoice=extend_schema(responses={(200, "text/html"): OpenApiTypes.STR}),
)(OrderView)
Callback = extend_schema_view(
    get=extend_schema(
        responses=OpenApiTypes.OBJECT,
        description="Gateway callback. Authority is matched to a persisted payment; status from the browser is ignored and the gateway is verified directly.",
    )
)(Callback)
FavoriteInput = inline_serializer(
    "FavoriteInput", fields={"product": serializers.IntegerField()}
)
FavoriteView = extend_schema_view(
    get=extend_schema(responses=ProductSerializer(many=True)),
    post=extend_schema(request=FavoriteInput, responses=OpenApiTypes.OBJECT),
    delete=extend_schema(request=FavoriteInput, responses={204: None}),
)(FavoriteView)
NewsletterView = extend_schema_view(
    post=extend_schema(request=NewsletterSerializer, responses=OpenApiTypes.OBJECT),
    delete=extend_schema(request=None, responses={204: None}),
)(NewsletterView)
SupportView = extend_schema_view(
    post=extend_schema(request=SupportSerializer, responses={201: OpenApiTypes.OBJECT})
)(SupportView)
NotificationInput = inline_serializer(
    "NotificationInput", fields={"id": serializers.IntegerField()}
)
NotificationView = extend_schema_view(
    get=extend_schema(responses=OpenApiTypes.OBJECT),
    post=extend_schema(request=NotificationInput, responses=OpenApiTypes.OBJECT),
)(NotificationView)
StockInput = inline_serializer(
    "StockInput",
    fields={"delta": serializers.IntegerField(), "reason": serializers.CharField()},
)
StockAdjust = extend_schema_view(
    post=extend_schema(request=StockInput, responses=OpenApiTypes.OBJECT)
)(StockAdjust)
TransitionInput = inline_serializer(
    "TransitionInput",
    fields={
        "status": serializers.ChoiceField(
            choices=["processing", "shipped", "delivered"]
        ),
        "tracking_code": serializers.CharField(required=False),
        "note": serializers.CharField(required=False),
    },
)
AdminOrderView = extend_schema_view(
    transition=extend_schema(request=TransitionInput, responses=OrderSerializer),
    invoice=extend_schema(responses={(200, "text/html"): OpenApiTypes.STR}),
)(AdminOrderView)
AdminCustomers = extend_schema_view(get=extend_schema(responses=OpenApiTypes.OBJECT))(
    AdminCustomers
)
Dashboard = extend_schema_view(get=extend_schema(responses=OpenApiTypes.OBJECT))(
    Dashboard
)



class QuoteView(APIView):
    """Live checkout preview: totals, coupon feedback and stock problems."""

    permission_classes = [permissions.AllowAny]

    @method_decorator(csrf_protect)
    def post(self, r):
        s = QuoteSerializer(data=r.data)
        s.is_valid(raise_exception=True)
        d = s.validated_data
        from .auth import bump

        # Discount codes must not be guessable: after 30 wrong codes an hour, no more are checked.
        wrong = "coupon:wrong:" + r.META.get("REMOTE_ADDR", "")
        code = d.get("coupon", "")
        if code and cache.get(wrong, 0) >= 30:
            raise serializers.ValidationError("تعداد کدهای اشتباه زیاد است؛ بعداً دوباره تلاش کنید.")
        quote = quote_cart(r.user, cart_for(r), d.get("shipping"), d.get("address"), code)
        if code and not quote["coupon"]["valid"]:
            bump(wrong, 3600)
        return Response(quote)


@method_decorator(csrf_protect, name="dispatch")
class PhoneCodeView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "sensitive"

    def post(self, r):
        phone, code, wait = issue_login_code(r.data.get("phone", ""), r.META.get("REMOTE_ADDR", ""))
        body = {"ok": True, "phone": phone, "resend_after": wait, "length": 5}
        # Development convenience only; production providers never echo codes.
        if settings.DEBUG and integrations.sms_provider() == "console":
            body["debug_code"] = code
        return Response(body)


@method_decorator(csrf_protect, name="dispatch")
class PhoneVerifyView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "sensitive"

    def post(self, r):
        old = r.session.session_key
        user, created = verify_login_code(
            r.data.get("phone", ""), r.data.get("code", ""), r.data.get("first_name", "")
        )
        merge_cart(user, old)
        login(r, user, backend="django.contrib.auth.backends.ModelBackend")
        return Response({"ok": True, "created": created, "needs_name": not user.first_name})


def profile_payload(user):
    from .models import CustomerProfile

    prof = CustomerProfile.objects.filter(user=user).first()
    phone = prof.phone if prof and prof.phone else (user.username if PHONE_RE.match(user.username or "") else "")
    return {
        "first_name": user.first_name,
        "last_name": user.last_name,
        "email": user.email,
        "phone": phone,
        "birthday": prof.birthday if prof else "",
        "preferences": prof.preferences if prof else {},
        "marketing": prof.marketing if prof else False,
        "completed": bool(prof and prof.completed_at),
    }


class ProfileView(APIView):
    """Signup / account details. POST is partial: only sent fields change."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, r):
        return Response(profile_payload(r.user))

    @method_decorator(csrf_protect)
    def post(self, r):
        from .models import CustomerProfile

        s = ProfileSerializer(data=r.data, partial=True, context={"user": r.user})
        s.is_valid(raise_exception=True)
        d = s.validated_data
        u, fields = r.user, []
        for key in ("first_name", "last_name", "email"):
            if key in d:
                setattr(u, key, d[key])
                fields.append(key)
        if fields:
            u.save(update_fields=fields)
        prof, _ = CustomerProfile.objects.get_or_create(user=u)
        for key in ("phone", "birthday", "preferences", "marketing"):
            if key in d:
                setattr(prof, key, d[key])
        if d.get("complete") and not prof.completed_at:
            prof.completed_at = timezone.now()
        prof.save()
        if d.get("marketing") and u.email:
            Newsletter.objects.get_or_create(email=u.email.lower())
        return Response(profile_payload(u))


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def provinces(r):
    return Response(PROVINCES)


QuoteView = extend_schema_view(
    post=extend_schema(request=QuoteSerializer, responses=OpenApiTypes.OBJECT)
)(QuoteView)
PhoneInput = inline_serializer("PhoneInput", fields={"phone": serializers.CharField()})
PhoneVerifyInput = inline_serializer(
    "PhoneVerifyInput",
    fields={
        "phone": serializers.CharField(),
        "code": serializers.CharField(),
        "first_name": serializers.CharField(required=False),
    },
)
PhoneCodeView = extend_schema_view(
    post=extend_schema(request=PhoneInput, responses=OpenApiTypes.OBJECT)
)(PhoneCodeView)
PhoneVerifyView = extend_schema_view(
    post=extend_schema(request=PhoneVerifyInput, responses=OpenApiTypes.OBJECT)
)(PhoneVerifyView)
ProfileView = extend_schema_view(
    post=extend_schema(
        request=ProfileSerializer,
        responses=OpenApiTypes.OBJECT,
    ),
    get=extend_schema(responses=OpenApiTypes.OBJECT),
)(ProfileView)
provinces = extend_schema(responses={200: OpenApiTypes.OBJECT})(provinces)
