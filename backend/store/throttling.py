"""Request limits. Reading pages and changing data are counted separately.

One page view makes about eight API reads and many mobile visitors share one address, so reading
gets a generous limit of its own ("browse"). Everything that changes data keeps the strict limits,
and login, SMS codes and forms keep the much stricter "sensitive" scope set on their views.
"""

from rest_framework.permissions import SAFE_METHODS
from rest_framework.throttling import AnonRateThrottle, SimpleRateThrottle, UserRateThrottle


class BrowseThrottle(SimpleRateThrottle):
    scope = "browse"

    def get_cache_key(self, request, view):
        if request.method not in SAFE_METHODS:
            return None
        user = request.user
        ident = "u%s" % user.pk if user and user.is_authenticated else self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class AnonChangeThrottle(AnonRateThrottle):
    def get_cache_key(self, request, view):
        return None if request.method in SAFE_METHODS else super().get_cache_key(request, view)


class UserChangeThrottle(UserRateThrottle):
    def get_cache_key(self, request, view):
        return None if request.method in SAFE_METHODS else super().get_cache_key(request, view)
