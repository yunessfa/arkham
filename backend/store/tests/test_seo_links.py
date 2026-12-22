from django.test import TestCase

from store.models import Category, Product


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
