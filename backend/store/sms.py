"""SMS delivery for login codes.

console   -> development only; the code is logged and returned to the browser.
kavenegar -> Kavenegar "verify/lookup" template API (needs KAVENEGAR_API_KEY and
             KAVENEGAR_TEMPLATE). Not exercised against the live service here.
smsir     -> SMS.ir v1 "send/verify" template API (needs SMSIR_API_KEY and SMSIR_TEMPLATE_ID).
             Sent from SMS.ir service lines, so no sender line is needed.
disabled  -> phone login is hidden in the UI and the endpoints refuse requests.
"""

import json
import logging
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from django.conf import settings
from . import integrations

log = logging.getLogger("store.sms")


class SmsUnavailable(Exception):
    pass


def provider():
    return integrations.sms_provider()


def enabled():
    return provider() in ("console", "smsir", "kavenegar")


SMSIR_URL = "https://api.sms.ir/v1/send/verify"
# https://sms.ir/rest-api/ status table; shown to the administrator only (customers get a general message).
SMSIR_ERRORS = {
    0: "خطای داخلی sms.ir",
    10: "کلید API نامعتبر است",
    11: "کلید API غیرفعال است",
    12: "کلید API فقط برای IPهای مشخصی مجاز است؛ IP این سرور را در sms.ir اضافه کنید",
    13: "حساب sms.ir غیرفعال است",
    14: "حساب sms.ir تعلیق شده است",
    20: "تعداد درخواست‌ها بیشتر از حد مجاز است",
    102: "اعتبار پنل sms.ir کافی نیست",
    104: "شمارهٔ موبایل نادرست است",
    113: "قالب پیدا نشد؛ شناسهٔ قالب را بررسی کنید",
    114: "مقدار یکی از متغیرهای قالب بیشتر از ۲۵ نویسه است",
    115: "این شماره در لیست سیاه sms.ir است",
    116: "نام متغیر قالب خالی است",
    117: "متن پیامک تأیید نشده است",
    118: "تعداد پیامک‌ها زیاد است",
    119: "برای قالب اختصاصی باید پلن sms.ir را ارتقا دهید",
    123: "خط ارسال باید فعال شود",
}


def _send_smsir(phone, code):
    key, template = integrations.value("smsir_api_key"), integrations.value("smsir_template_id")
    if not key or not template.isdigit():
        raise SmsUnavailable("SMS.ir is not configured")
    params = [{"name": integrations.value("smsir_code_param") or "CODE", "value": code}]
    autofill = integrations.value("smsir_autofill_param")
    if autofill:
        # Last template line is "@arkam.shop #OTP#". The "#" is part of the value, so the sent line
        # reads "@arkam.shop #12345" (the browser autofill format) without "##" in the template.
        params.append({"name": autofill, "value": "#" + code})
    # SMS.ir's verify examples use the number without its leading zero (9123456789).
    body = {"mobile": phone[1:] if phone.startswith("0") else phone, "templateId": int(template), "parameters": params}
    request = Request(
        SMSIR_URL,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json", "Accept": "application/json", "X-API-KEY": key},
        method="POST",
    )
    try:
        with urlopen(request, timeout=10) as r:
            data = json.load(r)
    except HTTPError as e:  # SMS.ir also explains 4xx errors with a JSON "status"
        try:
            data = json.loads(e.read())
        except (OSError, ValueError):
            data = {}
        if not isinstance(data, dict) or data.get("status") in (None, 1):
            data = {"status": "HTTP " + str(e.code)}
    except (OSError, ValueError):  # URLError and timeouts are OSErrors
        log.warning("sms.ir unreachable or sent an unreadable reply")
        raise SmsUnavailable("ارتباط با sms.ir برقرار نشد")
    status = data.get("status") if isinstance(data, dict) else None
    if status != 1:
        log.warning("sms.ir rejected a login code, status=%s", status)  # never the key, phone or code
        raise SmsUnavailable(SMSIR_ERRORS.get(status, "sms.ir درخواست را نپذیرفت") + " (کد " + str(status) + ")")
    sent = data.get("data")
    if not isinstance(sent, dict) or not sent.get("messageId"):
        # Documented: 0 = the number is blacklisted, null = wrong number or the text is too long.
        log.warning("sms.ir returned no message id for a login code")
        raise SmsUnavailable("sms.ir پیامک را نفرستاد؛ شماره در لیست سیاه یا نادرست است، یا متن قالب بلند است")


def send_login_code(phone, code):
    name = provider()
    if name == "console":
        if not settings.DEBUG:
            raise SmsUnavailable("Console SMS is development-only")
        log.warning("ARKHAM login code for %s: %s", phone, code)
        return
    if name == "smsir":
        return _send_smsir(phone, code)
    if name == "kavenegar":
        key, template = integrations.value("kavenegar_api_key"), integrations.value("kavenegar_template")
        if not key or not template:
            raise SmsUnavailable("Kavenegar is not configured")
        url = (
            "https://api.kavenegar.com/v1/"
            + quote(key, safe="")
            + "/verify/lookup.json?"
            + urlencode({"receptor": phone, "token": code, "template": template})
        )
        try:
            with urlopen(url, timeout=10) as r:
                data = json.load(r)
        except (URLError, TimeoutError, ValueError):
            raise SmsUnavailable("SMS gateway unavailable")
        status = (data.get("return") or {}).get("status") if isinstance(data, dict) else None
        if status != 200:
            raise SmsUnavailable("SMS gateway rejected the request")
        return
    raise SmsUnavailable("Phone login is disabled")
