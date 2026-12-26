from datetime import datetime, timezone

from django.test import TestCase

from store.models import Article, Category, Product, ProductImage, SiteContent, Variant


class SeoLinkTests(TestCase):
    def setUp(self):
        self.cat = Category.objects.create(name="وحشی", slug="wild", active=True)
        Product.objects.create(name="عسل آویشن", slug="thyme", category=self.cat, active=True)

    def get(self, path):
        return self.client.get(path, secure=True, HTTP_HOST="localhost")

    def test_old_demo_address_redirects_to_live_product(self):
        res = self.get("/products/demo-thyme")
        self.assertEqual(res.status_code, 301)
        self.assertEqual(res["Location"], "/products/thyme")

    def test_demo_address_without_live_product_is_404(self):
        self.assertEqual(self.get("/products/demo-walnut").status_code, 404)

    def test_category_has_search_title(self):
        self.assertContains(self.get("/category/wild"), "<title>خرید عسل وحشی کوهستان | آرکام</title>")

    def test_category_heading_is_descriptive(self):
        self.assertContains(self.get("/category/wild"), "<h1>عسل وحشی کوهستان</h1>")
        rows = self.get("/api/v1/categories/").json()
        rows = rows.get("results", rows) if isinstance(rows, dict) else rows
        self.assertEqual([c["heading"] for c in rows if c["slug"] == "wild"], ["عسل وحشی کوهستان"])

    def test_renamed_product_redirects_only_when_the_new_one_is_live(self):
        self.assertEqual(self.get("/products/honey-mxxpu65d").status_code, 404)
        Product.objects.create(name="عسل هزار گل وحشی", slug="wild-honey", category=self.cat, active=True)
        res = self.get("/products/honey-mxxpu65d")
        self.assertEqual((res.status_code, res["Location"]), (301, "/products/wild-honey"))

    def test_product_html_has_picture_and_policies(self):
        p = Product.objects.get(slug="thyme")
        Variant.objects.create(product=p, sku="T-500", weight_g=500, price=1000, stock=3)
        ProductImage.objects.create(product=p, image="products/a.webp", alt='عسل "آویشن"')
        res = self.get("/products/thyme")
        self.assertContains(res, 'src="/media/products/a.webp" alt="عسل &quot;آویشن&quot;"')
        self.assertContains(res, '"merchantReturnDays": 7')
        self.assertContains(res, '"shippingDetails"')

    def test_article_html_has_cover_and_related_come_by_subject(self):
        def add(slug, title, day):
            return Article.objects.create(slug=slug, title=title, body="متن", cover="articles/" + slug + ".webp", published=True, publish_at=datetime(2026, 1, day, tzinfo=timezone.utc))

        a = add("crystals", "چرا عسل شکرک می‌زند؟", 1)
        add("liquefy", "روان کردن عسل شکرک‌زده", 2)
        for n in range(3, 8):
            add("other-%d" % n, "مقالهٔ شمارهٔ %d" % n, n)
        add("hidden", "شکرک پنهان", 9)
        Article.objects.filter(slug="hidden").update(published=False)
        self.assertEqual([x.slug for x in a.related(3)], ["liquefy", "other-7", "other-6"])
        self.assertContains(self.get("/journal/crystals"), 'src="/media/articles/crystals.webp" alt="چرا عسل شکرک می‌زند؟"')
        data = self.get("/api/v1/articles/crystals/").json()
        self.assertEqual([x["slug"] for x in data["related"]], ["liquefy", "other-7", "other-6"])

    def test_information_page_search_titles(self):
        SiteContent.objects.update_or_create(key="faq", defaults={"title": "پرسش‌های شما", "body": "پاسخ", "published": True})
        self.assertContains(self.get("/pages/faq"), "<title>پرسش‌های متداول خرید و نگهداری عسل | آرکام</title>")

    def test_home_heading_names_the_product(self):
        self.assertContains(self.get("/"), "<h1>عسل طبیعی تک‌گل از کوهستان‌های ایران</h1>")
