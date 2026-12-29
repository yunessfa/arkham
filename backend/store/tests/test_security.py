"""Attack scenarios. Each test plays the attacker; it passes only when the attack fails."""

import io
import json
import uuid
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.test import APIClient

from store.models import CartItem, Order, PhoneOTP, VisitStat
from store.services import create_order, release_expired_orders, settle_payment
from store.tests.test_store import fixtures

KEY = "k" * 60
CF = "172.64.10.10"  # a Cloudflare edge address
UA = "Mozilla/5.0 (iPhone) Safari"
PW = "Attacker-Pass-9931"


def sms_ok(*a, **k):
    return io.BytesIO(json.dumps({"status": 1, "data": {"messageId": 5, "cost": 1}}).encode())


def via_cf(client_ip, spoof=""):
    """Headers as they reach Django: browser -> Cloudflare -> host nginx -> frontend nginx."""
    return {"HTTP_X_FORWARDED_FOR": (spoof + ", " if spoof else "") + client_ip + ", " + CF, "HTTP_X_REAL_IP": CF, "HTTP_CF_CONNECTING_IP": client_ip, "HTTP_USER_AGENT": UA}


@override_settings(SMS_PROVIDER="smsir", SMSIR_API_KEY=KEY, SMSIR_TEMPLATE_ID="1", SMSIR_CODE_PARAM="CODE", SMSIR_AUTOFILL_PARAM="")
class AccountTakeoverTests(TestCase):
    def setUp(self):
        cache.clear()

    def otp_login(self, c, phone):
        with patch("store.sms.urlopen", side_effect=sms_ok) as m:
            r = c.post("/api/v1/accounts/phone/code/", {"phone": phone}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        code = json.loads(m.call_args[0][0].data)["parameters"][0]["value"]
        return c.post("/api/v1/accounts/phone/verify/", {"phone": phone, "code": code}, format="json")

    def test_cannot_register_someone_elses_phone_number(self):
        for name in ("09121234567", "۰۹۱۲۱۲۳۴۵۶۷", "+989121234567", "989121234567", "9121234567"):
            with self.subTest(name=name):
                cache.clear()
                r = APIClient().post("/api/v1/accounts/register/", {"username": name, "first_name": "Eve", "password": PW}, format="json")
                self.assertEqual(r.status_code, 400)

    def test_owner_login_locks_out_whoever_registered_the_number_before(self):
        get_user_model().objects.create_user("09121234567", password=PW, first_name="Eve")
        attacker, owner = APIClient(), APIClient()
        r = attacker.post("/api/v1/accounts/login/", {"username": "09121234567", "password": PW}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(self.otp_login(owner, "09121234567").status_code, 200)
        self.assertTrue(owner.get("/api/v1/session/").data["authenticated"])
        self.assertFalse(attacker.get("/api/v1/session/").data["authenticated"])  # old session is dead
        r = attacker.post("/api/v1/accounts/login/", {"username": "09121234567", "password": PW}, format="json")
        self.assertEqual(r.status_code, 400)  # and so is the password

    def test_staff_account_cannot_be_opened_with_an_sms_code(self):
        get_user_model().objects.create_user("09129999999", password=PW, is_staff=True)
        c = APIClient()
        r = self.otp_login(c, "09129999999")
        self.assertEqual(r.status_code, 400)
        self.assertFalse(c.get("/api/v1/session/").data["authenticated"])
        self.assertTrue(get_user_model().objects.get(username="09129999999").check_password(PW))

    def test_register_cannot_grant_staff_rights(self):
        r = APIClient().post("/api/v1/accounts/register/", {"username": "eve_x", "first_name": "Eve", "password": PW, "is_staff": True, "is_superuser": True}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        u = get_user_model().objects.get(username="eve_x")
        self.assertFalse(u.is_staff or u.is_superuser)


@override_settings(SMS_PROVIDER="smsir", SMSIR_API_KEY=KEY, SMSIR_TEMPLATE_ID="1", SMSIR_CODE_PARAM="CODE", SMSIR_AUTOFILL_PARAM="")
class SmsAbuseTests(TestCase):
    def setUp(self):
        cache.clear()

    def flood(self, count, ip_of):
        sent = 0
        with patch("store.sms.urlopen", side_effect=sms_ok) as m:
            for i in range(count):
                if i % 8 == 0:
                    # a patient attacker waits for the per-minute limit
                    for k in [k for k in list(getattr(cache, "_cache", {})) if "throttle" in k]:
                        cache.delete(k.split(":", 2)[2])
                APIClient().post("/api/v1/accounts/phone/code/", {"phone": "0912%07d" % i}, format="json", **via_cf(ip_of(i)))
            sent = m.call_count
        return sent

    def test_one_visitor_cannot_burn_the_sms_credit(self):
        self.assertLessEqual(self.flood(60, lambda i: "5.5.5.5"), 20)

    @override_settings(OTP_MAX_PER_DAY_TOTAL=15)
    def test_a_botnet_cannot_burn_the_sms_credit(self):
        with self.assertLogs("store.sms", "ERROR"):
            self.assertLessEqual(self.flood(40, lambda i: "5.5.%d.%d" % (i // 200, i % 200 + 1)), 15)

    def test_one_phone_is_not_bombed_all_day(self):
        from datetime import timedelta
        from django.utils import timezone

        for h in range(2, 12):
            o = PhoneOTP.objects.create(phone="09121234567", code_hash="x", expires_at=timezone.now())
            PhoneOTP.objects.filter(pk=o.pk).update(created_at=timezone.now() - timedelta(hours=h))
        with patch("store.sms.urlopen", side_effect=sms_ok) as m:
            r = APIClient().post("/api/v1/accounts/phone/code/", {"phone": "09121234567"}, format="json")
        self.assertEqual((r.status_code, m.call_count), (400, 0))


class BruteForceTests(TestCase):
    def setUp(self):
        cache.clear()
        get_user_model().objects.create_superuser("boss", password="Right-Pass-5521")

    def admin_try(self, password, ip="6.6.6.6"):
        c = Client()
        c.post("/django-admin/login/", {"username": "boss", "password": password}, **via_cf(ip))
        return "_auth_user_id" in c.session

    def test_django_admin_password_guessing_is_stopped(self):
        for i in range(12):
            self.assertFalse(self.admin_try("guess-%d" % i))
        self.assertFalse(self.admin_try("Right-Pass-5521"))  # even the right password is refused while blocked

    def test_attacker_cannot_lock_the_real_admin_out(self):
        for i in range(15):
            self.admin_try("guess-%d" % i, ip="6.6.6.6")
        self.assertTrue(self.admin_try("Right-Pass-5521", ip="7.7.7.7"))

    def test_site_login_guessing_is_stopped_too(self):
        codes = []
        for i in range(12):
            for k in [k for k in list(getattr(cache, "_cache", {})) if "throttle" in k]:
                cache.delete(k.split(":", 2)[2])
            codes.append(APIClient().post("/api/v1/accounts/login/", {"username": "Boss" if i % 2 else "boss", "password": "g%d" % i}, format="json", **via_cf("6.6.6.6")).status_code)
        self.assertEqual(codes[-1], 429)


class ClientAddressTests(TestCase):
    def setUp(self):
        cache.clear()

    def login_try(self, **headers):
        return APIClient().post("/api/v1/accounts/login/", {"username": "nobody%s" % id(headers), "password": "x"}, format="json", **headers).status_code

    def test_one_visitor_cannot_block_login_for_everyone_behind_cloudflare(self):
        codes = [self.login_try(**via_cf("9.9.9.9")) for _ in range(12)]
        self.assertEqual(codes[-1], 429)
        self.assertEqual(self.login_try(**via_cf("8.8.4.4")), 400)

    def test_forged_forwarding_headers_do_not_reset_the_limit(self):
        codes = [self.login_try(**via_cf("9.9.9.9", spoof="1.2.3.%d" % i)) for i in range(12)]
        self.assertEqual(codes[-1], 429)
        # straight to the server, pretending to come through Cloudflare
        cache.clear()
        codes = [
            self.login_try(HTTP_X_FORWARDED_FOR="1.1.1.%d, 45.45.45.45" % i, HTTP_X_REAL_IP="45.45.45.45", HTTP_CF_CONNECTING_IP="1.1.1.%d" % i)
            for i in range(12)
        ]
        self.assertEqual(codes[-1], 429)


class RequestLimitTests(TestCase):
    def setUp(self):
        cache.clear()

    def codes(self, method, url, count, body=None):
        c = APIClient()
        return [getattr(c, method)(url, body or {}, format="json", **via_cf("9.9.9.9")).status_code for _ in range(count)]

    def get_codes(self, url, count):
        c = APIClient()
        return [c.get(url, **via_cf("9.9.9.9")).status_code for _ in range(count)]

    def test_reading_many_pages_does_not_empty_the_journal(self):
        # 30 pages in one minute, eight reads each
        self.assertEqual(set(self.get_codes("/api/v1/articles/", 240)), {200})

    def test_reading_still_has_a_limit(self):
        self.assertEqual(self.get_codes("/api/v1/provinces/", 601)[-2:], [200, 429])

    @override_settings(SMS_PROVIDER="smsir", SMSIR_API_KEY=KEY, SMSIR_TEMPLATE_ID="1")
    def test_sms_login_stays_limited_and_apart_from_reading(self):
        self.get_codes("/api/v1/articles/", 150)
        with patch("store.sms.urlopen", side_effect=sms_ok):
            sent = self.codes("post", "/api/v1/accounts/phone/code/", 11, {"phone": "09121234567"})
        self.assertEqual((sent[0], sent[-1]), (200, 429))
        # codes and guesses share one limit
        self.assertEqual(self.codes("post", "/api/v1/accounts/phone/verify/", 1, {"phone": "09121234567", "code": "00000"}), [429])
        self.assertEqual(self.get_codes("/api/v1/articles/", 1), [200])

    def test_changes_keep_the_strict_limit(self):
        self.assertEqual(self.codes("post", "/api/v1/cart/", 121)[-1], 429)

    def test_bank_returns_are_limited(self):
        self.assertEqual(self.get_codes("/api/v1/payments/callback/?Authority=x&Status=OK", 121)[-2:], [302, 429])


@override_settings(PAYMENT_PROVIDER="mock", DEBUG=True)
class StockHoardingTests(TestCase):
    def setUp(self):
        cache.clear()
        self.u, self.p, self.v, self.a, self.s, self.cart = fixtures()

    def order(self, quantity=1):
        CartItem.objects.update_or_create(cart=self.cart, variant=self.v, defaults={"quantity": quantity})
        return create_order(self.u, self.cart, self.a.pk, self.s.pk, uuid.uuid4())

    def age(self, order, state, **ago):
        order.payment.state = state
        order.payment.authority = "tok-" + order.pk.hex if state != "new" else None
        order.payment.save()
        Order.objects.filter(pk=order.pk).update(expires_at=timezone.now() - timedelta(**ago))

    def reserved(self):
        self.v.refresh_from_db()
        return self.v.reserved

    def test_one_customer_cannot_hold_all_the_stock(self):
        for _ in range(3):
            self.order()
        with self.assertRaises(ValidationError):
            self.order()
        self.assertEqual(self.reserved(), 3)

    def test_unpaid_orders_give_the_stock_back_when_the_next_customer_orders(self):
        for state, ago in (("new", {"minutes": 1}), ("pending", {"hours": 3}), ("failed", {"hours": 3})):
            with self.subTest(state=state):
                o = self.order(2)
                self.age(o, state, **ago)
                release_expired_orders()
                o.refresh_from_db()
                self.assertEqual((o.status, o.inventory_reserved, self.reserved()), ("cancelled", False, 0))

    def test_orders_that_may_still_be_paid_are_left_alone(self):
        for state, ago in (("pending", {"minutes": 30}), ("unknown", {"hours": 30}), ("requesting", {"hours": 30})):
            o = self.order()
            self.age(o, state, **ago)
        release_expired_orders()
        self.assertEqual(self.reserved(), 3)
        self.assertEqual(Order.objects.filter(status="pending").count(), 3)

    def test_a_late_payment_goes_to_review_and_is_never_shipped_blindly(self):
        o = self.order()
        self.age(o, "pending", hours=3)
        release_expired_orders()
        settle_payment("tok-" + o.pk.hex)
        o.refresh_from_db()
        self.v.refresh_from_db()
        self.assertEqual((o.status, self.v.stock, self.v.reserved), ("review", 10, 0))


class ExposureTests(TestCase):
    def setUp(self):
        cache.clear()

    def test_api_map_is_hidden_from_visitors(self):
        for url in ("/api/v1/schema/", "/api/v1/docs/"):
            with self.subTest(url=url):
                self.assertIn(Client().get(url).status_code, (302, 401, 403, 404))
        c = Client()
        c.force_login(get_user_model().objects.create_superuser("boss", password=PW))
        self.assertEqual(c.get("/api/v1/schema/").status_code, 200)
        self.assertEqual(c.get("/api/v1/docs/").status_code, 200)

    def test_visit_counter_cannot_be_filled_with_junk(self):
        c = APIClient()
        for bad in ("//evil.example/login", "/\\evil.example", "/no-such-page-" + "x" * 40, "/<script>", "/products/a b"):
            c.post("/api/v1/track/", {"path": bad, "ref": ""}, format="json", HTTP_USER_AGENT=UA)
        self.assertFalse(VisitStat.objects.filter(kind="path").exists())
        c.post("/api/v1/track/", {"path": "/products/", "ref": ""}, format="json", HTTP_USER_AGENT=UA)
        self.assertTrue(VisitStat.objects.filter(kind="path", key="/products").exists())

    def test_visit_limit_cannot_be_bypassed_with_a_forged_address(self):
        for i in range(130):
            APIClient().post("/api/v1/track/", {"path": "/", "ref": ""}, format="json", HTTP_USER_AGENT=UA, HTTP_X_FORWARDED_FOR="45.45.45.45", HTTP_X_REAL_IP="45.45.45.45", HTTP_CF_CONNECTING_IP="1.1.1.%d" % i)
        self.assertLessEqual(VisitStat.objects.get(kind="path", key="/").views, 120)

    def test_private_api_refuses_anonymous_and_customers(self):
        customer = APIClient()
        customer.force_authenticate(get_user_model().objects.create_user("cust", password=PW))
        urls = ["dashboard", "customers", "analytics", "media", "integrations", "catalog", "contact", "orders", "audit", "content",
                "products", "variants", "coupons", "articles", "reviews", "support", "assets", "images", "shipping", "categories", "pages/story"]
        for u in urls:
            for c in (APIClient(), customer):
                with self.subTest(url=u):
                    self.assertIn(c.get("/api/v1/admin/" + u + "/").status_code, (401, 403))

    def test_search_input_is_harmless(self):
        for q in ("' OR 1=1 --", "\"; DROP TABLE store_product; --", "%00", "<script>alert(1)</script>", "x" * 5000):
            with self.subTest(q=q[:20]):
                self.assertEqual(APIClient().get("/api/v1/products/", {"q": q}).status_code, 200)
        page = Client().get("/products/<script>alert(1)</script>")
        self.assertNotIn("<script>alert(1)", page.content.decode())
