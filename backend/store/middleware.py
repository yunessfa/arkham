import ipaddress

# https://www.cloudflare.com/ips/ (checked 2026-12-01)
CLOUDFLARE = [
    ipaddress.ip_network(n)
    for n in (
        "173.245.48.0/20 103.21.244.0/22 103.22.200.0/22 103.31.4.0/22 141.101.64.0/18 108.162.192.0/18 "
        "190.93.240.0/20 188.114.96.0/20 197.234.240.0/22 198.41.128.0/17 162.158.0.0/15 104.16.0.0/13 "
        "104.24.0.0/14 172.64.0.0/13 131.0.72.0/22 2400:cb00::/32 2606:4700::/32 2803:f800::/32 "
        "2405:b500::/32 2405:8100::/32 2a06:98c0::/29 2c0f:f248::/32"
    ).split()
]


def _ip(value):
    try:
        return ipaddress.ip_address(str(value or "").strip())
    except ValueError:
        return None


class ClientAddress:
    """Put the visitor's real address in REMOTE_ADDR and X-Forwarded-For (used by every rate limit).

    Our own nginx appends the address that connected to it as the last X-Forwarded-For entry, so
    only that entry is trusted. CF-Connecting-IP is believed only if that address is Cloudflare's.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        meta = request.META
        ip = _ip(meta.get("HTTP_X_FORWARDED_FOR", "").split(",")[-1]) or _ip(meta.get("REMOTE_ADDR"))
        if ip and any(ip in n for n in CLOUDFLARE if n.version == ip.version):
            ip = _ip(meta.get("HTTP_CF_CONNECTING_IP")) or ip
        if ip and ip.version == 6:
            # One subscriber usually owns a whole /64; count it as one visitor.
            ip = ipaddress.ip_network((ip, 64), strict=False).network_address
        if ip:
            meta["REMOTE_ADDR"] = meta["HTTP_X_FORWARDED_FOR"] = str(ip)
        return self.get_response(request)


class Headers:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        response["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if not request.path.startswith("/django-admin/"):
            response["Content-Security-Policy"] = (
                "default-src 'self'; img-src 'self' data: blob: https://trustseal.enamad.ir; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
            )
        if request.path.startswith(
            ("/api/", "/account", "/checkout", "/cart", "/manage")
        ):
            response["Cache-Control"] = "no-store"
        return response
