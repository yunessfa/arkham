"""Password-guessing protection for every password login (the site and /django-admin/).

Failures are counted per username + address, per address, and (with a much higher limit) per
username, so guessing is stopped without letting one attacker lock the real owner out.
"""

import hashlib

from django.contrib.auth.signals import user_logged_in, user_login_failed
from django.core.cache import cache
from django.core.exceptions import PermissionDenied
from django.dispatch import receiver

WINDOW = 15 * 60
PAIR_LIMIT, ADDRESS_LIMIT, NAME_LIMIT = 10, 50, 100


def bump(key, window):
    """Count an event; returns the new total. Safe if the key expires between the two calls."""
    cache.add(key, 0, window)
    try:
        return cache.incr(key)
    except ValueError:
        cache.set(key, 1, window)
        return 1


def _keys(request, username):
    ip = request.META.get("REMOTE_ADDR", "") if request is not None else ""
    name = str(username or "").strip().lower()

    def key(kind, value):
        return "login:" + kind + ":" + hashlib.sha256(value.encode()).hexdigest()

    return key("pair", name + "|" + ip), key("ip", ip), key("name", name)


def blocked(request, username):
    if request is None:
        return False  # management commands and the shell
    pair, ip, name = _keys(request, username)
    return cache.get(pair, 0) >= PAIR_LIMIT or cache.get(ip, 0) >= ADDRESS_LIMIT or cache.get(name, 0) >= NAME_LIMIT


class LoginLimiter:
    """Listed before ModelBackend: refuses a blocked attempt before the password is checked.

    It only has authenticate(): it never loads users, so existing sessions are unaffected.
    """

    def authenticate(self, request, username=None, password=None, **kwargs):
        if blocked(request, username):
            raise PermissionDenied
        return None


@receiver(user_login_failed)
def _failed(sender, credentials, request=None, **kwargs):
    if request is not None and not blocked(request, credentials.get("username")):
        for key in _keys(request, credentials.get("username")):
            bump(key, WINDOW)


@receiver(user_logged_in)
def _succeeded(sender, request, user, **kwargs):
    if request is not None:
        cache.delete(_keys(request, user.get_username())[0])
