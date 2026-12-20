"""Persian digits, money and Jalali dates for server-rendered pages (receipt)."""

from django import template
from django.utils import timezone

register = template.Library()
DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")
MONTHS = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"]


@register.filter
def fa(value):
    return str(value if value is not None else "").translate(DIGITS)


@register.filter
def fa_money(value):
    try:
        n = int(value or 0)
    except (TypeError, ValueError):
        return fa(value)
    return f"{n:,}".replace(",", "٬").translate(DIGITS)


def to_jalali(gy, gm, gd):
    g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    gy2 = gy + 1 if gm > 2 else gy
    days = 355666 + 365 * gy + (gy2 + 3) // 4 - (gy2 + 99) // 100 + (gy2 + 399) // 400 + gd + g_d_m[gm - 1]
    jy = -1595 + 33 * (days // 12053)
    days %= 12053
    jy += 4 * (days // 1461)
    days %= 1461
    if days > 365:
        jy += (days - 1) // 365
        days = (days - 1) % 365
    if days < 186:
        jm, jd = 1 + days // 31, 1 + days % 31
    else:
        jm, jd = 7 + (days - 186) // 30, 1 + (days - 186) % 30
    return jy, jm, jd


@register.filter
def fa_date(value, with_time=True):
    if not value:
        return "—"
    v = timezone.localtime(value)
    y, m, d = to_jalali(v.year, v.month, v.day)
    out = f"{d} {MONTHS[m - 1]} {y}"
    if with_time:
        out += f"، ساعت {v:%H:%M}"
    return out.translate(DIGITS)


@register.filter
def short_id(value):
    return str(value).split("-")[0].upper()
