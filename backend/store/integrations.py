"""Runtime payment / SMS configuration.

Values saved in the admin panel (Integration row, pk=1) win; an empty field falls back to the
server environment (.env via settings). Cached briefly so checkout does not hit the DB each time.
"""

from django.conf import settings
from django.core.cache import cache

KEY = "store:integrations:v2"
FIELDS = {
    "payment_provider": "PAYMENT_PROVIDER",
    "sep_terminal_id": "SEP_TERMINAL_ID",
    "zarinpal_merchant_id": "ZARINPAL_MERCHANT_ID",
    "sms_provider": "SMS_PROVIDER",
    "kavenegar_api_key": "KAVENEGAR_API_KEY",
    "kavenegar_template": "KAVENEGAR_TEMPLATE",
    "smsir_api_key": "SMSIR_API_KEY",
    "smsir_template_id": "SMSIR_TEMPLATE_ID",
    "smsir_code_param": "SMSIR_CODE_PARAM",
    "smsir_autofill_param": "SMSIR_AUTOFILL_PARAM",
}


def _saved():
    data = cache.get(KEY)
    if data is None:
        from .models import Integration

        row = Integration.objects.filter(pk=1).values(*FIELDS).first()
        data = row or {}
        cache.set(KEY, data, 60)
    return data


def value(name):
    saved = (_saved().get(name) or "").strip()
    return saved or str(getattr(settings, FIELDS[name], "") or "")


def source(name):
    """'panel' when the admin panel value is in use, 'server' when the .env value is."""
    return "panel" if (_saved().get(name) or "").strip() else "server"


def payment_provider():
    return value("payment_provider") or "disabled"


def sms_provider():
    return value("sms_provider") or "disabled"


def clear():
    cache.delete(KEY)
