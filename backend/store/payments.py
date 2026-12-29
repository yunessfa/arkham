"""Amounts persisted in toman. The gateway boundary converts to integer rial."""

import json, uuid, re
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError
import logging
from django.conf import settings
from . import integrations

log = logging.getLogger("store.payments")

# Messages for the buyer / admin; the full list is in Zarinpal's error table.
ZARINPAL_ERRORS = {
    -9: "اطلاعات ارسالی به درگاه نادرست است.",
    -10: "آی‌پی سرور یا مرچنت‌کد در زرین‌پال درست ثبت نشده است.",
    -11: "درگاه زرین‌پال هنوز فعال نشده است.",
    -12: "تلاش‌های زیاد در زمان کوتاه؛ کمی بعد دوباره امتحان کنید.",
    -15: "درگاه زرین‌پال به حالت تعلیق درآمده است.",
    -50: "مبلغ پرداخت‌شده با مبلغ سفارش یکی نیست.",
    -51: "پرداخت ناموفق بود.",
    -54: "تراکنش در زرین‌پال پیدا نشد.",
}


# Zarinpal refuses requests below 15,000 rials (error -9).
ZARINPAL_MIN_TOMAN = 1500
MIN_AMOUNT_MESSAGE = "حداقل مبلغ پرداخت آنلاین ۱٬۵۰۰ تومان است."


def below_minimum(provider, amount_toman):
    return provider == "zarinpal" and int(amount_toman) < ZARINPAL_MIN_TOMAN


class GatewayUnavailable(Exception):
    pass


class GatewayRejected(Exception):
    pass


class MockGateway:
    def __init__(self):
        if not settings.DEBUG:
            raise GatewayUnavailable("Mock forbidden")

    def request(self, payment):
        a = "dev-" + uuid.uuid4().hex
        return a, "/checkout?order=" + str(payment.order_id)

    def verify(self, payment, refnum=None):
        return "mock-" + payment.authority


class ZarinpalGateway:
    base = "https://payment.zarinpal.com/pg/v4/payment/"

    def rpc(self, action, payload):
        if not integrations.value("zarinpal_merchant_id"):
            raise GatewayUnavailable("Gateway is not configured")
        req = Request(
            self.base + action + ".json",
            data=json.dumps(
                {"merchant_id": integrations.value("zarinpal_merchant_id"), **payload}
            ).encode(),
            headers={"Content-Type": "application/json", "Accept": "application/json", "User-Agent": "ArkamShop/1.0"},
        )
        try:
            with urlopen(req, timeout=15) as r:
                data = json.load(r)
        except HTTPError as e:
            # Zarinpal answers a refused call with HTTP 4xx and {"errors": {"code": -11, "message": ...}}.
            # That is a definite answer (nothing was charged), unlike a timeout or a 5xx.
            try:
                err = (json.loads(e.read() or b"{}") or {}).get("errors") or {}
            except ValueError:
                err = {}
            code = err.get("code") if isinstance(err, dict) else None
            log.warning("zarinpal %s refused: HTTP %s code %s %s", action, e.code, code, (err.get("message") if isinstance(err, dict) else "") or "")
            if 400 <= e.code < 500 and isinstance(code, int):
                raise GatewayRejected(ZARINPAL_ERRORS.get(code, "درگاه زرین‌پال درخواست را نپذیرفت (کد " + str(code) + ")."))
            raise GatewayUnavailable("Gateway temporarily unavailable")
        except (URLError, TimeoutError, ValueError):
            log.warning("zarinpal %s unreachable", action)
            raise GatewayUnavailable("Gateway temporarily unavailable")
        if not isinstance(data, dict):
            raise GatewayUnavailable("Invalid gateway response")
        out = data.get("data") or {}
        if not isinstance(out, dict):
            raise GatewayUnavailable("Invalid gateway response")
        return out

    def request(self, p):
        if below_minimum("zarinpal", p.amount_toman):
            raise GatewayRejected(MIN_AMOUNT_MESSAGE)
        d = self.rpc(
            "request",
            {
                "amount": int(p.amount_toman) * 10,
                "description": "آرکام " + str(p.order_id),
                "callback_url": settings.PUBLIC_ORIGIN + "/api/v1/payments/callback/",
            },
        )
        if d.get("code") != 100:
            raise GatewayRejected("Payment request rejected")
        a = d.get("authority", "")
        if not isinstance(a, str) or not re.fullmatch(r"[A-Za-z0-9-]{10,100}", a):
            raise GatewayUnavailable("Invalid authority")
        return a, "https://payment.zarinpal.com/pg/StartPay/" + a

    def verify(self, p, refnum=None):
        d = self.rpc(
            "verify", {"amount": int(p.amount_toman) * 10, "authority": p.authority}
        )
        if d.get("code") in (100, 101):
            ref = d.get("ref_id")
            if (
                isinstance(ref, (int, str))
                and re.fullmatch(r"[0-9]{1,100}", str(ref))
                and int(ref) > 0
            ):
                return str(ref)
            raise GatewayUnavailable("Invalid verification reference")
        # A non-success response does not release stock automatically: reconcile uncertain outcomes.
        raise GatewayRejected("Payment was not verified")


def valid_receipt(refnum):
    return isinstance(refnum, str) and bool(re.fullmatch(r"[A-Za-z0-9+/=_-]{6,100}", refnum))


class SepGateway:
    """Saman Electronic Payment (SEP / sep.shaparak.ir), token model, doc v3.6.

    Flow: get a token -> send the buyer to SendToken -> SEP POSTs the result to SEP_CALLBACK_URL
    -> VerifyTransaction within 30 minutes (else SEP reverses it). Amounts at this boundary are rial.
    The merchant server IP must be registered with SEP for token / verify / reverse calls.
    """

    token_url = "https://sep.shaparak.ir/OnlinePG/OnlinePG"
    send_url = "https://sep.shaparak.ir/OnlinePG/SendToken?token="
    verify_url = "https://sep.shaparak.ir/verifyTxnRandomSessionkey/ipg/VerifyTransaction"
    reverse_url = "https://sep.shaparak.ir/verifyTxnRandomSessionkey/ipg/ReverseTransaction"

    def __init__(self):
        terminal = integrations.value("sep_terminal_id")
        if not re.fullmatch(r"[0-9]{4,12}", terminal):
            raise GatewayUnavailable("Gateway is not configured")
        self.terminal = terminal

    def post(self, url, payload):
        try:
            req = Request(url, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
            with urlopen(req, timeout=20) as r:
                data = json.load(r)
        except (URLError, TimeoutError, ValueError):
            raise GatewayUnavailable("Gateway temporarily unavailable")
        if not isinstance(data, dict):
            raise GatewayUnavailable("Invalid gateway response")
        return data

    @staticmethod
    def rial(p):
        return int(p.amount_toman) * 10

    def start_url(self, token):
        return self.send_url + token

    def request(self, p):
        # ResNum must be unique per transaction: order id + short attempt suffix.
        res_num = p.order_id.hex + "-" + uuid.uuid4().hex[:6]
        payload = {
            "action": "token",
            "TerminalId": self.terminal,
            "Amount": self.rial(p),
            "ResNum": res_num,
            "RedirectUrl": settings.SEP_CALLBACK_URL,
            "TokenExpiryInMin": 20,
        }
        phone = re.sub(r"[^0-9]", "", str((p.order.address or {}).get("phone", "")))
        if re.fullmatch(r"09[0-9]{9}", phone):
            payload["CellNumber"] = phone
        d = self.post(self.token_url, payload)
        if d.get("status") != 1:
            raise GatewayRejected(str(d.get("errorDesc") or "Payment request rejected"))
        token = d.get("token", "")
        if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9]{10,100}", token):
            raise GatewayUnavailable("Invalid token")
        return token, self.start_url(token)

    def reverse(self, refnum):
        try:
            self.post(self.reverse_url, {"RefNum": refnum, "TerminalNumber": int(self.terminal)})
        except GatewayUnavailable:
            pass  # SEP reverses unverified/mismatched transactions on its own as well

    def verify(self, p, refnum=None):
        if not valid_receipt(refnum):
            raise GatewayRejected("Missing digital receipt")
        d = self.post(self.verify_url, {"RefNum": refnum, "TerminalNumber": int(self.terminal)})
        code = d.get("ResultCode")
        detail = d.get("TransactionDetail") or {}
        if code not in (0, 2) or not isinstance(detail, dict):
            raise GatewayRejected("Payment was not verified")
        try:
            receipt, terminal = str(detail["RefNum"]), str(detail["TerminalNumber"])
            amount = int(detail["OrginalAmount"])
        except (KeyError, TypeError, ValueError):
            # An incomplete answer proves nothing: neither deliver nor give money back.
            raise GatewayUnavailable("Invalid gateway response")
        if receipt != refnum or terminal != self.terminal:
            raise GatewayRejected("Receipt does not belong to this payment")
        if amount != self.rial(p):
            # Give the money back only if this very call confirmed it. Code 2 means the receipt was
            # confirmed earlier, so it may belong to another order that is already being shipped.
            if code == 0:
                self.reverse(refnum)
            raise GatewayRejected("Verified amount does not match the order")
        return refnum


def start_url(provider, authority, order_id):
    if provider == "mock":
        return "/checkout?order=" + str(order_id)
    if provider == "sep":
        return SepGateway.send_url + authority
    return "https://payment.zarinpal.com/pg/StartPay/" + authority


def gateway(name):
    if name == "mock":
        return MockGateway()
    if name == "zarinpal":
        return ZarinpalGateway()
    if name == "sep":
        return SepGateway()
    raise GatewayUnavailable("پرداخت آنلاین هنوز توسط مدیر فعال نشده است.")
