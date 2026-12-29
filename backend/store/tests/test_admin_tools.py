"""Admin panel extras: visit stats, payment/SMS settings, article builder, image management."""
from io import BytesIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from store import integrations
from store.models import Article, AuditLog, Category, Integration, Product, ProductImage, VisitDay, VisitStat
from store.tests.test_store import fixtures

UA_PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1"
UA_PC = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/158.0 Safari/537.36"


def png(name="a.png"):
    b = BytesIO()
    Image.new("RGB", (40, 30), (200, 150, 40)).save(b, "PNG")
    return SimpleUploadedFile(name, b.getvalue(), content_type="image/png")


class Base(TestCase):
    def setUp(self):
        cache.clear()
        U = get_user_model()
        self.boss = U.objects.create_superuser("boss", "", "Boss-only-pass-2026")
        self.staff = U.objects.create_user("clerk", password="Clerk-only-pass-2026", is_staff=True)
        self.buyer = U.objects.create_user("buyer", password="Buyer-only-pass-2026")
        self.c = APIClient()


class TrackingTests(Base):
    def hit(self, path, ua=UA_PC, ip="1.2.3.4", ref=""):
        return self.c.post("/api/v1/track/", {"path": path, "ref": ref}, format="json", HTTP_USER_AGENT=ua, HTTP_X_FORWARDED_FOR=ip)

    def test_views_visitors_sources_and_exclusions(self):
        # only real pages are counted
        Product.objects.create(name="آویشن", slug="thyme", category=Category.objects.create(name="تک‌گل", slug="single"), active=True)
        self.assertEqual(self.hit("/", ref="https://www.google.com/search?q=x").status_code, 204)
        self.hit("/products/thyme")
        self.hit("/products/thyme/?utm=1")
        self.hit("/", ua=UA_PHONE, ip="5.6.7.8", ref="https://l.instagram.com/")
        self.hit("/manage")  # admin pages are not counted
        self.hit("/", ua="Googlebot/2.1")  # bots are not counted
        d = VisitDay.objects.get()
        self.assertEqual((d.views, d.visitors, d.mobile), (4, 2, 1))
        self.assertEqual(VisitStat.objects.get(kind="path", key="/products/thyme").views, 2)
        self.assertEqual(set(VisitStat.objects.filter(kind="source").values_list("key", flat=True)), {"گوگل", "اینستاگرام"})

    def test_staff_browsing_is_not_counted(self):
        self.c.force_login(self.staff)
        self.hit("/")
        self.assertFalse(VisitDay.objects.exists())

    def test_analytics_is_staff_only_and_reports_totals(self):
        self.hit("/")
        self.assertEqual(self.c.get("/api/v1/admin/analytics/").status_code, 403)
        self.c.force_authenticate(self.buyer)
        self.assertEqual(self.c.get("/api/v1/admin/analytics/").status_code, 403)
        self.c.force_authenticate(self.staff)
        r = self.c.get("/api/v1/admin/analytics/?days=7")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(len(r.data["series"]), 7)
        self.assertEqual(r.data["today"]["visitors"], 1)
        self.assertEqual(r.data["pages"][0]["key"], "/")


class StaffRoleTests(Base):
    def allow(self, *codenames):
        from django.contrib.auth.models import Permission

        self.staff.user_permissions.set(Permission.objects.filter(content_type__app_label="store", codename__in=codenames))
        self.c.force_authenticate(get_user_model().objects.get(pk=self.staff.pk))  # drops cached permissions

    def status(self, name):
        return self.c.get("/api/v1/admin/" + name + "/").status_code

    def test_sales_numbers_need_the_order_permission(self):
        self.allow("change_article")
        r = self.c.get("/api/v1/admin/analytics/")
        self.assertEqual({(x["orders"], x["revenue"]) for x in r.data["series"]}, {(None, None)})
        self.assertIsNone(r.data["conversion"])
        self.allow("view_order")
        r = self.c.get("/api/v1/admin/analytics/")
        self.assertEqual({(x["orders"], x["revenue"]) for x in r.data["series"]}, {(0, 0)})

    def test_catalogue_and_media_need_a_matching_role(self):
        self.allow()
        self.assertEqual((self.status("catalog"), self.status("media")), (403, 403))
        self.allow("view_article", "change_article")
        self.assertEqual((self.status("catalog"), self.status("media")), (200, 200))
        self.allow("view_product")
        self.assertEqual((self.status("catalog"), self.status("media")), (200, 403))


class IntegrationTests(Base):
    def test_only_superuser_can_change_and_secrets_are_masked(self):
        self.c.force_authenticate(self.staff)
        self.assertEqual(self.c.patch("/api/v1/admin/integrations/", {"payment_provider": "disabled"}, format="json").status_code, 403)
        self.c.force_authenticate(self.boss)
        r = self.c.patch("/api/v1/admin/integrations/", {"sms_provider": "kavenegar", "kavenegar_api_key": "A" * 40 + "WXYZ", "kavenegar_template": "arkam-login"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertNotIn("AAAA", str(r.data))
        self.assertTrue(r.data["sms"]["kavenegar_api_key"].endswith("WXYZ"))
        self.assertTrue(r.data["sms"]["ready"])
        self.assertEqual(integrations.sms_provider(), "kavenegar")
        log = AuditLog.objects.filter(action="integrations.updated").last()
        self.assertNotIn("AAAA", str(log.detail))
        # sending the masked value back does not overwrite the stored key
        self.c.patch("/api/v1/admin/integrations/", {"kavenegar_api_key": r.data["sms"]["kavenegar_api_key"]}, format="json")
        self.assertEqual(Integration.objects.get(pk=1).kavenegar_api_key, "A" * 40 + "WXYZ")

    @override_settings(PAYMENT_PROVIDER="disabled", SEP_TERMINAL_ID="")
    def test_sep_cannot_be_enabled_without_terminal_and_panel_value_wins(self):
        self.c.force_authenticate(self.boss)
        r = self.c.patch("/api/v1/admin/integrations/", {"payment_provider": "sep"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(integrations.payment_provider(), "disabled")
        r = self.c.patch("/api/v1/admin/integrations/", {"payment_provider": "sep", "sep_terminal_id": "۱۲۳۴۵۶۷۸"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(integrations.payment_provider(), "sep")
        self.assertEqual(integrations.value("sep_terminal_id"), "12345678")
        self.assertTrue(r.data["payment"]["ready"])
        self.assertEqual(self.c.get("/api/v1/session/").data["payment_provider"], "sep")


class ArticleBuilderTests(Base):
    def test_blocks_are_validated_and_rendered_for_search_engines(self):
        self.c.force_authenticate(self.boss)
        up = self.c.post("/api/v1/admin/media/", {"image": png(), "alt": "کندو"}, format="multipart")
        self.assertEqual(up.status_code, 201, up.content)
        url = up.data["url"]
        self.assertTrue(url.startswith("/media/uploads/") and url.endswith(".webp"))
        blocks = [
            {"type": "heading", "text": "شکرک چیست؟", "level": "2"},
            {"type": "paragraph", "text": "شکرک زدن نشانهٔ تقلب نیست."},
            {"type": "image", "url": url, "alt": "کندو", "caption": "کندوی آرکام"},
            {"type": "list", "items": ["دمای اتاق", "دور از نور"]},
            {"type": "cta", "label": "خرید", "href": "/products"},
        ]
        r = self.c.post("/api/v1/admin/articles/", {"title": "شکرک", "slug": "crystal", "excerpt": "x", "blocks": blocks, "published": True}, format="json")
        self.assertEqual(r.status_code, 201, r.content)
        page = self.c.get("/journal/crystal")
        self.assertContains(page, "شکرک زدن نشانهٔ تقلب نیست.")
        self.assertContains(page, "دور از نور")
        pub = self.c.get("/api/v1/articles/crystal/")
        self.assertEqual(len(pub.data["blocks"]), 5)

    def test_bad_blocks_are_rejected(self):
        self.c.force_authenticate(self.boss)
        for bad in ([{"type": "script", "text": "x"}], [{"type": "image", "url": "https://evil.example/x.png"}], [{"type": "cta", "label": "x", "href": "https://evil.example"}]):
            r = self.c.post("/api/v1/admin/articles/", {"title": "t", "slug": "t" + str(len(bad[0])), "blocks": bad}, format="json")
            self.assertEqual(r.status_code, 400, bad)
        r = self.c.post("/api/v1/admin/articles/", {"title": "t", "slug": "empty", "blocks": []}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_customer_cannot_upload(self):
        self.c.force_authenticate(self.buyer)
        self.assertEqual(self.c.post("/api/v1/admin/media/", {"image": png()}, format="multipart").status_code, 403)


class ProductImageTests(Base):
    def test_catalog_overview_and_photo_delete(self):
        u, p, v, a, s, cart = fixtures()
        self.c.force_authenticate(self.boss)
        up = self.c.post("/api/v1/admin/images/", {"product": p.pk, "image": png(), "alt": "شیشه", "position": 0}, format="multipart")
        self.assertEqual(up.status_code, 201, up.content)
        cat = self.c.get("/api/v1/admin/catalog/").data
        mine = [x for x in cat if x["id"] == p.pk][0]
        self.assertEqual(len(mine["images"]), 1)
        self.assertEqual(mine["variants"][0]["sku"], v.sku)
        self.assertEqual(self.c.delete("/api/v1/admin/images/%d/" % up.data["id"]).status_code, 204)
        self.assertFalse(ProductImage.objects.exists())
        # other models still cannot be deleted from the panel
        self.assertEqual(self.c.delete("/api/v1/admin/products/%d/" % p.pk).status_code, 405)


class UploadFormatTests(Base):
    def test_other_formats_are_refused_whatever_the_file_is_called(self):
        u, p, v, a, s, cart = fixtures()
        self.c.force_authenticate(self.boss)
        files = {"svg": b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "eps": b"%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 9 9\n%%EndComments\n"}
        for fmt in ("GIF", "BMP", "TIFF"):
            b = BytesIO()
            Image.new("RGB", (9, 9)).save(b, fmt)
            files[fmt] = b.getvalue()
        for kind, raw in files.items():
            for url, extra in (("images", {"product": p.pk, "position": 0}), ("media", {})):
                with self.subTest(kind=kind, url=url):
                    f = SimpleUploadedFile("photo.png", raw, content_type="image/png")
                    r = self.c.post("/api/v1/admin/" + url + "/", {"image": f, "alt": "x", **extra}, format="multipart")
                    self.assertEqual(r.status_code, 400, r.content)
                    self.assertIn("image", r.data["error"])


class PageTextsTests(Base):
    def test_story_texts_saved_and_public(self):
        from store.models import SiteContent

        SiteContent.objects.create(key="story", title="حرف ما", body="متن قدیم", published=True)
        self.c.force_authenticate(self.boss)
        r = self.c.patch("/api/v1/admin/pages/story/", {"texts": {"cover_em": "سفر تازه", "journey": [{"title": "گل بهاری", "text": ""}]}, "title": "نامهٔ ما", "body": "سلام"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        pub = self.c.get("/api/v1/content/story/").data
        self.assertEqual(pub["settings"]["texts"]["cover_em"], "سفر تازه")
        self.assertEqual(pub["title"], "نامهٔ ما")
        # journal/finder rows are created published on first save
        self.c.patch("/api/v1/admin/pages/page-journal/", {"texts": {"title": "مجلهٔ کندو"}}, format="json")
        self.assertEqual(self.c.get("/api/v1/content/page-journal/").data["settings"]["texts"]["title"], "مجلهٔ کندو")
        # but they are not public pages under /pages/
        self.assertEqual(self.c.get("/pages/page-journal").status_code, 404)

    def test_bad_input_and_unknown_page(self):
        self.c.force_authenticate(self.boss)
        self.assertEqual(self.c.patch("/api/v1/admin/pages/terms/", {"texts": {}}, format="json").status_code, 404)
        self.assertEqual(self.c.patch("/api/v1/admin/pages/story/", {"texts": {"x": "a" * 3000}}, format="json").status_code, 400)
        self.assertEqual(self.c.patch("/api/v1/admin/pages/story/", {"texts": {"Bad-Key": "a"}}, format="json").status_code, 400)
        self.c.force_authenticate(self.buyer)
        self.assertEqual(self.c.patch("/api/v1/admin/pages/story/", {"texts": {}}, format="json").status_code, 403)
