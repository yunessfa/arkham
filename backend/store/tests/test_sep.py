"""Saman (SEP) gateway: token request, bank callback, verification rules (doc v3.6).

SEP is replaced by a fake HTTP layer; no network calls are made.
"""
import json, uuid
from unittest import mock
from django.test import TestCase, override_settings
from rest_framework.test import APIClient
from store.models import Order, Payment
from store.services import create_order, start_payment
from store.tests.test_store import fixtures


class FakeSep:
    """Records requests and answers like sep.shaparak.ir."""

    def __init__(self, amount_rial=None, verify_code=0, token="Tok0123456789abcdef"):
        self.calls = []
        self.amount = amount_rial
        self.verify_code = verify_code
        self.token = token

    def __call__(self, req, timeout=None):
        url = req.full_url
        body = json.loads(req.data.decode())
        self.calls.append((url, body))
        if url.endswith("/OnlinePG/OnlinePG"):
            self.amount = self.amount or body["Amount"]
            out = {"status": 1, "token": self.token}
        elif url.endswith("/VerifyTransaction"):
            out = {
                "ResultCode": self.verify_code,
                "Success": self.verify_code == 0,
                "TransactionDetail": {
                    "RefNum": body["RefNum"],
                    "TerminalNumber": body["TerminalNumber"],
                    "OrginalAmount": self.amount,
                    "AffectiveAmount": self.amount,
                    "StraceNo": "100428",
                },
            }
        else:  # ReverseTransaction
            out = {"ResultCode": 0, "Success": True}
        r = mock.MagicMock()
        r.__enter__.return_value = r
        r.read.return_value = json.dumps(out).encode()
        return r


def fake_urlopen(fake):
    def opener(req, timeout=None):
        return fake(req, timeout)
    return opener


@override_settings(PAYMENT_PROVIDER="sep", SEP_TERMINAL_ID="12345678", SEP_CALLBACK_URL="https://arkam.shop/payment/callback")
class SepTests(TestCase):
    def setUp(self):
        self.u, self.p, self.v, self.a, self.s, self.cart = fixtures()
        self.client = APIClient()

    def order(self):
        return create_order(self.u, self.cart, self.a.pk, self.s.pk, uuid.uuid4(), "")

    def start(self, fake):
        o = self.order()
        with mock.patch("store.payments.urlopen", side_effect=fake_urlopen(fake)), mock.patch(
            "store.payments.json.load", side_effect=lambda r: json.loads(r.read())
        ):
            url = start_payment(o.pk, self.u)
        return o, url

    def callback(self, fake, **data):
        with mock.patch("store.payments.urlopen", side_effect=fake_urlopen(fake)), mock.patch(
            "store.payments.json.load", side_effect=lambda r: json.loads(r.read())
        ):
            return self.client.post("/payment/callback", data)

    def test_token_request_uses_rial_and_registered_callback(self):
        fake = FakeSep()
        o, url = self.start(fake)
        self.assertEqual(url, "https://sep.shaparak.ir/OnlinePG/SendToken?token=" + fake.token)
        sent = fake.calls[0][1]
        self.assertEqual(sent["Amount"], int(o.total) * 10)
        self.assertEqual(sent["TerminalId"], "12345678")
        self.assertEqual(sent["RedirectUrl"], "https://arkam.shop/payment/callback")
        self.assertTrue(sent["ResNum"].startswith(o.pk.hex))
        self.assertEqual(Payment.objects.get(order=o).state, "pending")

    def test_successful_callback_verifies_and_marks_paid(self):
        fake = FakeSep()
        o, _ = self.start(fake)
        r = self.callback(fake, Token=fake.token, State="OK", Status="2", RefNum="RefABC123456", ResNum="x")
        self.assertEqual(r.status_code, 302)
        self.assertEqual(r["Location"], "/orders/%s?payment=success" % o.pk)
        o.refresh_from_db()
        self.assertEqual(o.status, "paid")
        self.assertEqual(o.payment.reference, "RefABC123456")
        self.assertTrue(any(u.endswith("/VerifyTransaction") for u, _ in fake.calls))

    def test_cancelled_by_user_allows_a_new_attempt(self):
        fake = FakeSep()
        o, _ = self.start(fake)
        r = self.callback(fake, Token=fake.token, State="CanceledByUser", Status="1")
        self.assertEqual(r["Location"], "/orders/%s?payment=cancelled" % o.pk)
        self.assertEqual(Payment.objects.get(order=o).state, "failed")
        self.assertEqual(Order.objects.get(pk=o.pk).status, "pending")
        fake2 = FakeSep(token="NewTok0123456789")
        with mock.patch("store.payments.urlopen", side_effect=fake_urlopen(fake2)), mock.patch(
            "store.payments.json.load", side_effect=lambda r: json.loads(r.read())
        ):
            url = start_payment(o.pk, self.u)
        self.assertTrue(url.endswith("NewTok0123456789"))

    def test_amount_mismatch_is_reversed_and_not_paid(self):
        fake = FakeSep()
        o, _ = self.start(fake)
        fake.amount = 10  # bank reports a different amount
        r = self.callback(fake, Token=fake.token, State="OK", RefNum="RefMismatch01")
        self.assertEqual(r["Location"], "/orders/%s?payment=failed" % o.pk)
        self.assertEqual(Order.objects.get(pk=o.pk).status, "pending")
        self.assertTrue(any(u.endswith("/ReverseTransaction") for u, _ in fake.calls))

    def test_unknown_token_is_rejected(self):
        r = self.callback(FakeSep(), Token="NoSuchToken0000", State="OK", RefNum="Ref0000001")
        self.assertEqual(r["Location"], "/account?payment=invalid")

    def test_receipt_cannot_be_reused_for_a_second_order(self):
        fake = FakeSep()
        o1, _ = self.start(fake)
        self.callback(fake, Token=fake.token, State="OK", RefNum="RefShared0001")
        # second order with its own token, but the same digital receipt
        from store.models import Cart, CartItem
        cart = Cart.objects.get(user=self.u)
        CartItem.objects.create(cart=cart, variant=self.v, quantity=1)
        self.cart = cart
        fake2 = FakeSep(token="SecondTok0123456")
        o2, _ = self.start(fake2)
        r = self.callback(fake2, Token=fake2.token, State="OK", RefNum="RefShared0001")
        self.assertEqual(r["Location"], "/orders/%s?payment=failed" % o2.pk)
        self.assertEqual(Order.objects.get(pk=o2.pk).status, "pending")
