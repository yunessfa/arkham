"""Admin panel: contact details form (api/v1/admin/contact/)."""
from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient
from store.models import SiteContent


class ContactSettingsTests(TestCase):
    def setUp(self):
        SiteContent.objects.create(key="contact", title="تماس", body="با تلفن ۰۵۱-۳۴۶۲۰۲۹۷ تماس بگیرید.", settings={"phone": "05134620297", "email": "info@arkam.shop", "instagram": "arkam.honey"})
        SiteContent.objects.create(key="terms", title="شرایط", body="پشتیبانی: ۰۵۱-۳۴۶۲۰۲۹۷ یا 05134620297.")
        U = get_user_model()
        self.admin = U.objects.create_superuser("boss", "", "Boss-only-pass-2026")
        self.customer = U.objects.create_user("buyer", password="Buyer-only-pass-2026")
        self.c = APIClient()

    def payload(self, **kw):
        return {"phone": "۰۵۱۳۸۸۸۷۷۶۶", "phone_hours": "شنبه تا پنجشنبه ۹ تا ۱۸", "email": "info@arkam.shop", "instagram": "@arkam.honey", "footer_text": "عسل طبیعی", **kw}

    def test_customer_and_anonymous_cannot_use_it(self):
        self.assertIn(self.c.get("/api/v1/admin/contact/").status_code, (401, 403))
        self.c.force_authenticate(self.customer)
        self.assertEqual(self.c.patch("/api/v1/admin/contact/", self.payload(), format="json").status_code, 403)

    def test_phone_change_updates_settings_and_page_texts(self):
        self.c.force_authenticate(self.admin)
        r = self.c.patch("/api/v1/admin/contact/", self.payload(), format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.data["phone"], "05138887766")
        self.assertEqual(r.data["instagram"], "arkam.honey")
        self.assertEqual(sorted(r.data["texts_updated"]), ["contact", "terms"])
        st = SiteContent.objects.get(key="contact").settings
        self.assertEqual(st["phone"], "05138887766")
        self.assertEqual(st["phone_hours"], "شنبه تا پنجشنبه ۹ تا ۱۸")
        terms = SiteContent.objects.get(key="terms").body
        self.assertIn("۰۵۱-۳۸۸۸۷۷۶۶", terms)
        self.assertIn("05138887766", terms)
        self.assertNotIn("۳۴۶۲۰۲۹۷", terms)
        # the public page data and the schema.org block follow the new number
        page = self.c.get("/contact")
        self.assertContains(page, "+98-51-38887766")
        self.assertContains(page, "۰۵۱-۳۸۸۸۷۷۶۶")

    def test_bad_phone_is_rejected_and_nothing_changes(self):
        self.c.force_authenticate(self.admin)
        r = self.c.patch("/api/v1/admin/contact/", self.payload(phone="12345"), format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(SiteContent.objects.get(key="contact").settings["phone"], "05134620297")
