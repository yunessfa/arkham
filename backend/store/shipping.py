"""Shipping cost by destination zone and parcel weight (Tipax-style tariff).

A ShippingMethod with a non-empty `tariff` is priced here instead of its flat `cost`:

    zone   = city (same city as the shop) | province (same province) | near (neighbouring
             province) | far (everything else)
    weight = sum(packed weight of each jar) + box weight
    price  = zone.base + zone.per_kg * (ceil(kg) - 1) + packaging + jars * per_jar
             -> rounded up to `round_to`; 0 when the cart subtotal reaches `free_over`.

All money is in Toman. Every number is editable from the admin panel.
"""
import math
from decimal import Decimal

DEFAULT_TARIFF = {
    "origin_city": "فریمان",
    "origin_province": "خراسان رضوی",
    "local_cities": ["فرهادگرد", "فریمان"],
    "near_provinces": ["خراسان شمالی", "خراسان جنوبی", "سمنان"],
    "packed_g": {"500": 1000, "1000": 1700},
    "box_g": 300,
    "packaging": 0,
    "per_jar": 0,
    "round_to": 1000,
    "free_over": 0,
    "zones": {
        "city": {"base": 0, "per_kg": 0},
        "province": {"base": 0, "per_kg": 0},
        "near": {"base": 0, "per_kg": 0},
        "far": {"base": 0, "per_kg": 0},
    },
}
ZONES = ("city", "province", "near", "far")
ZONE_LABELS = {"city": "داخل شهر", "province": "داخل استان", "near": "استان‌های همسایه", "far": "سایر استان‌ها"}


def _norm(s):
    return " ".join(str(s or "").replace("ي", "ی").replace("ك", "ک").replace("‌", " ").split())


def zone_for(t, province, city):
    if _norm(city) in {_norm(c) for c in t.get("local_cities") or []}:
        return "city"
    p = _norm(province)
    if p == _norm(t.get("origin_province")):
        return "province"
    if p in {_norm(x) for x in t.get("near_provinces") or []}:
        return "near"
    return "far"


def parcel(t, lines):
    """lines: iterable of (weight_g of the jar, quantity) -> (grams, jars)."""
    packed = t.get("packed_g") or {}
    grams, jars = int(t.get("box_g") or 0), 0
    for w, q in lines:
        grams += int(packed.get(str(int(w)), int(w) * 1.6)) * q
        jars += q
    return grams, jars


def tariff_cost(t, province, city, lines, subtotal=0):
    """Returns (cost: Decimal, detail: dict)."""
    zone = zone_for(t, province, city)
    grams, jars = parcel(t, lines)
    kg = max(1, math.ceil(grams / 1000))
    z = (t.get("zones") or {}).get(zone) or {}
    raw = int(z.get("base") or 0) + int(z.get("per_kg") or 0) * (kg - 1) + int(t.get("packaging") or 0) + int(t.get("per_jar") or 0) * jars
    step = max(1, int(t.get("round_to") or 1))
    cost = math.ceil(raw / step) * step
    free = int(t.get("free_over") or 0)
    if free and Decimal(subtotal) >= free:
        cost = 0
    return Decimal(cost), {"zone": zone, "zone_label": ZONE_LABELS[zone], "kg": kg, "grams": grams, "jars": jars}


def method_cost(method, address, lines, subtotal=0):
    """Cost of `method` for an address (model, dict or None). None = needs an address first."""
    if not method.tariff:
        return Decimal(method.cost)
    if not address:
        return None
    get = (lambda k: address.get(k)) if isinstance(address, dict) else (lambda k: getattr(address, k))
    return tariff_cost(method.tariff, get("province"), get("city"), lines, subtotal)[0]


def city_allowed(method, address):
    cities = [c for c in (method.cities or []) if c]
    if not cities or not address:
        return True
    city = address.get("city") if isinstance(address, dict) else address.city
    return _norm(city) in {_norm(c) for c in cities}


def validate_tariff(t):
    """Clean admin input; raises ValueError with a Persian message."""
    if not isinstance(t, dict):
        raise ValueError("تعرفه نامعتبر است.")
    out = dict(DEFAULT_TARIFF)
    out.update({k: v for k, v in t.items() if k in DEFAULT_TARIFF})
    for k in ("box_g", "packaging", "per_jar", "round_to", "free_over"):
        try:
            out[k] = max(0, int(out[k] or 0))
        except (TypeError, ValueError):
            raise ValueError("عدد «" + k + "» نامعتبر است.")
    out["round_to"] = out["round_to"] or 1
    zones = {}
    for z in ZONES:
        src = (out.get("zones") or {}).get(z) or {}
        try:
            zones[z] = {"base": max(0, int(src.get("base") or 0)), "per_kg": max(0, int(src.get("per_kg") or 0))}
        except (TypeError, ValueError):
            raise ValueError("قیمت منطقهٔ «" + ZONE_LABELS[z] + "» نامعتبر است.")
    out["zones"] = zones
    out["packed_g"] = {str(int(k)): max(1, int(v)) for k, v in (out.get("packed_g") or {}).items()}
    for k in ("local_cities", "near_provinces"):
        out[k] = [str(x).strip() for x in out.get(k) or [] if str(x).strip()][:60]
    return out
