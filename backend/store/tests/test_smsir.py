import io
import json
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from store import integrations, sms
from store.models import AuditLog, Integration, PhoneOTP

KEY = "k" * 60 + "WXYZ"


def reply(data):
    return io.BytesIO(json.dumps(data).encode())


OK = {"status": 1, "message": "موفق", "data": {"messageId": 89545112, "cost": 1.0}}


@override_settings(SMS_PROVIDER="smsir", SMSIR_API_KEY=KEY, SMSIR_TEMPLATE_ID="123456", SMSIR_CODE_PARAM="CODE", SMSIR_AUTOFILL_PARAM="")
class SmsIrTests(TestCase):
    def setUp(self):
        cache.clear()

    def send(self, **kw):
        with patch("store.sms.urlopen", **kw) as m:
            sms.send_login_code("09121234567", "48213")
        return m.call_args[0][0]

    def test_request_matches_the_documented_format(self):
        req = self.send(return_value=reply(OK))
        self.assertEqual(req.full_url, "https://api.sms.ir/v1/send/verify")
        self.assertEqual(req.get_method(), "POST")
        self.assertEqual(req.get_header("X-api-key"), KEY)
        self.assertEqual(req.get_header("Content-type"), "application/json")
        self.assertEqual(json.loads(req.data), {"mobile": "9121234567", "templateId": 123456, "parameters": [{"name": "CODE", "value": "48213"}]})

    @override_settings(SMSIR_AUTOFILL_PARAM="OTP")
    def test_autofill_value_carries_the_hash_sign(self):
        params = json.loads(self.send(return_value=reply(OK)).data)["parameters"]
        self.assertEqual(params, [{"name": "CODE", "value": "48213"}, {"name": "OTP", "value": "#48213"}])
        self.assertTrue(all(len(p["value"]) <= 25 for p in params))  # SMS.ir limit (error 114)

    def test_failures_are_reported_without_leaking_secrets(self):
        bad_key = HTTPError("u", 401, "x", {}, reply({"status": 10, "message": "کلید وب سرویس نامعتبر است", "data": None}))
        html = HTTPError("u", 500, "x", {}, io.BytesIO(b"<html>"))
        cases = [
            ({"side_effect": bad_key}, "کد 10"),
            ({"side_effect": html}, "HTTP 500"),
            ({"side_effect": URLError("down")}, "برقرار نشد"),
            ({"side_effect": TimeoutError()}, "برقرار نشد"),
            ({"return_value": reply({"status": 102, "data": None})}, "کد 102"),
            ({"return_value": io.BytesIO(b"not json")}, "برقرار نشد"),
            ({"return_value": reply([])}, "نپذیرفت"),
            ({"return_value": reply({"status": 1, "data": {"messageId": 0}})}, "لیست سیاه"),
            ({"return_value": reply({"status": 1, "data": {"messageId": None}})}, "لیست سیاه"),
        ]
        for kw, text in cases:
            with self.subTest(text=text), self.assertLogs("store.sms", "WARNING") as logs:
                with self.assertRaises(sms.SmsUnavailable) as e:
                    self.send(**kw)
                self.assertIn(text, str(e.exception))
                for secret in (KEY, "48213", "9121234567"):
                    self.assertNotIn(secret, str(e.exception) + str(logs.output))

    def test_full_phone_login_through_smsir(self):
        c = APIClient()
        self.assertTrue(c.get("/api/v1/session/").data["phone_login"])
        with patch("store.sms.urlopen", return_value=reply(OK)) as m:
            r = c.post("/api/v1/accounts/phone/code/", {"phone": "۰۹۱۲۱۲۳۴۵۶۷"}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        code = json.loads(m.call_args[0][0].data)["parameters"][0]["value"]
        self.assertNotIn(code, r.content.decode())
        r = c.post("/api/v1/accounts/phone/verify/", {"phone": "09121234567", "code": code}, format="json")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(get_user_model().objects.filter(username="09121234567").exists())

    def test_customer_sees_a_general_error_and_the_code_is_cancelled(self):
        with patch("store.sms.urlopen", return_value=reply({"status": 102, "data": None})), self.assertLogs("store.sms", "WARNING"):
            r = APIClient().post("/api/v1/accounts/phone/code/", {"phone": "09121234567"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertNotIn("sms.ir", r.content.decode())
        self.assertFalse(PhoneOTP.objects.filter(consumed=False).exists())


@override_settings(SMS_PROVIDER="disabled", SMSIR_API_KEY="", SMSIR_TEMPLATE_ID="", SMSIR_CODE_PARAM="CODE", SMSIR_AUTOFILL_PARAM="")
class SmsIrPanelTests(TestCase):
    URL = "/api/v1/admin/integrations/"

    def setUp(self):
        cache.clear()
        self.c = APIClient()
        self.c.force_authenticate(get_user_model().objects.create_superuser("smsboss", password="x-Long-pass-1"))

    def patch_(self, **d):
        return self.c.patch(self.URL, d, format="json")

    def test_cannot_be_enabled_without_key_and_template(self):
        self.assertEqual(self.patch_(sms_provider="smsir").status_code, 400)
        self.assertEqual(self.patch_(sms_provider="smsir", smsir_api_key=KEY).status_code, 400)
        self.assertEqual(integrations.sms_provider(), "disabled")

    def test_saved_masked_and_cleaned(self):
        r = self.patch_(sms_provider="smsir", smsir_api_key=KEY, smsir_template_id="۱۲۳۴۵۶", smsir_code_param="#CODE#", smsir_autofill_param="OTP")
        self.assertEqual(r.status_code, 200, r.content)
        self.assertTrue(r.data["sms"]["ready"])
        self.assertNotIn("kkkk", r.content.decode())
        self.assertNotIn("kkkk", str(AuditLog.objects.filter(action="integrations.updated").last().detail))
        row = Integration.objects.get(pk=1)
        self.assertEqual((row.smsir_template_id, row.smsir_code_param, row.smsir_autofill_param), ("123456", "CODE", "OTP"))
        # the panel sends the masked key back when something else is saved; switching off keeps the settings
        r = self.patch_(sms_provider="disabled", smsir_api_key=r.data["sms"]["smsir_api_key"])
        self.assertEqual(r.status_code, 200)
        self.assertEqual(Integration.objects.get(pk=1).smsir_api_key, KEY)
        self.assertEqual(integrations.sms_provider(), "disabled")

    def test_bad_values_are_rejected(self):
        for bad in ({"smsir_template_id": "abc"}, {"smsir_code_param": "کد"}, {"smsir_api_key": "short"}, {"smsir_autofill_param": "CODE"}, {"sms_provider": "other"}):
            with self.subTest(bad=bad):
                self.assertEqual(self.patch_(**bad).status_code, 400)
