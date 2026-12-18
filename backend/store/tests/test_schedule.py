"""Scheduled articles: invisible everywhere until their time, then visible everywhere without any job running."""

from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from store.models import Article, Category, Product, VisitStat

BLOCKS = [
    {"type": "heading", "text": "تیتر <b>", "level": "2"},
    {"type": "paragraph", "text": "متن اول"},
    {"type": "list", "items": ["یک", "دو"]},
    {"type": "product", "slug": "thyme"},
    {"type": "product", "slug": "hidden"},
    {"type": "cta", "label": "فروشگاه", "href": "/products"},
]


class ScheduleTests(TestCase):
    def setUp(self):
        cache.clear()
        self.now = timezone.now()
        self.soon = Article.objects.create(title="مقالهٔ فردا", slug="tomorrow", excerpt="خلاصه", blocks=BLOCKS, published=True, publish_at=self.now + timedelta(hours=10))
        self.old = Article.objects.create(title="مقالهٔ قدیمی", slug="old", body="متن", published=True)
        Article.objects.create(title="پیش‌نویس", slug="draft", body="متن", published=False, publish_at=self.now - timedelta(days=1))
        c = Category.objects.create(name="تک‌گل", slug="single")
        Product.objects.create(name="عسل آویشن", slug="thyme", category=c, active=True)
        Product.objects.create(name="عسل پنهان", slug="hidden", category=c, active=False)

    def seen(self):
        api = APIClient()
        api.post("/api/v1/track/", {"path": "/journal/tomorrow"}, format="json", HTTP_USER_AGENT="Mozilla/5.0 (iPhone) Safari")
        return {
            "list": "tomorrow" in [a["slug"] for a in api.get("/api/v1/articles/").data["results"]],
            "api": api.get("/api/v1/articles/tomorrow/").status_code == 200,
            "page": self.client.get("/journal/tomorrow").status_code == 200,
            "sitemap": "/journal/tomorrow<" in self.client.get("/sitemap.xml").content.decode(),
            "index": "/journal/tomorrow" in self.client.get("/journal").content.decode(),
            "related": "/journal/tomorrow" in self.client.get("/journal/old").content.decode(),
            "counted": VisitStat.objects.filter(key="/journal/tomorrow").exists(),
        }

    def test_hidden_before_its_time_and_visible_after_with_no_job(self):
        self.assertEqual(set(self.seen().values()), {False})
        with patch("django.utils.timezone.now", return_value=self.now + timedelta(hours=10, minutes=1)):
            self.assertEqual(set(self.seen().values()), {True})

    def test_drafts_stay_hidden_even_with_a_past_date(self):
        self.assertEqual(self.client.get("/journal/draft").status_code, 404)
        self.assertEqual(APIClient().get("/api/v1/articles/draft/").status_code, 404)

    def test_newest_publication_comes_first_and_dates_are_consistent(self):
        Article.objects.filter(pk=self.old.pk).update(publish_at=self.now - timedelta(days=40))
        later = self.now + timedelta(hours=11)
        with patch("django.utils.timezone.now", return_value=later):
            data = APIClient().get("/api/v1/articles/").data["results"]
            page = self.client.get("/journal/tomorrow").content.decode()
        self.assertEqual([a["slug"] for a in data], ["tomorrow", "old"])
        self.soon.refresh_from_db()
        self.assertEqual(self.soon.modified_on, self.soon.publish_at)  # never "modified" before it was published
        self.assertIn('"datePublished": "' + self.soon.publish_at.isoformat(), page)
        self.assertIn("BreadcrumbList", page)

    def test_search_engines_get_real_headings_and_links_and_safe_text(self):
        Article.objects.filter(pk=self.soon.pk).update(publish_at=self.now - timedelta(minutes=1))
        page = self.client.get("/journal/tomorrow").content.decode()
        for part in ("<h2>تیتر &lt;b&gt;</h2>", "<li>یک</li>", '<a href="/products/thyme">عسل آویشن</a>', '<a href="/products">فروشگاه</a>', '<a href="/journal/old">'):
            self.assertIn(part, page)
        self.assertNotIn("عسل پنهان", page)
        self.assertIn("<lastmod>", self.client.get("/sitemap.xml").content.decode())

    def test_admin_can_schedule_and_unschedule(self):
        c = APIClient()
        c.force_authenticate(get_user_model().objects.create_superuser("boss", password="Boss-only-pass-2026"))
        when = (self.now + timedelta(days=3)).isoformat()
        r = c.patch("/api/v1/admin/articles/%d/" % self.old.pk, {"published": True, "publish_at": when}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(self.client.get("/journal/old").status_code, 404)
        c.patch("/api/v1/admin/articles/%d/" % self.old.pk, {"publish_at": None}, format="json")
        self.assertEqual(self.client.get("/journal/old").status_code, 200)
