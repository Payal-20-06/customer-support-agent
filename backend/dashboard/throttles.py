"""Redis-backed fixed-window throttles for public API endpoints."""

import hashlib
import re
import time
from functools import wraps

from django.conf import settings
from django.core.cache import cache
from django.http import JsonResponse


PERIOD_SECONDS = {
    'second': 1,
    'minute': 60,
    'hour': 60 * 60,
    'day': 24 * 60 * 60,
}
RATE_PATTERN = re.compile(r'^(\d+)/(second|minute|hour|day)s?$', re.I)


def _parse_rate(value):
    match = RATE_PATTERN.fullmatch(str(value or '').strip())
    if not match:
        raise ValueError('Rate limits must use a format such as "10/minute".')
    count = int(match.group(1))
    if count < 1:
        raise ValueError('Rate limits must allow at least one request.')
    return count, PERIOD_SECONDS[match.group(2).lower()]


def _identity(request):
    if getattr(request.user, 'is_authenticated', False):
        identity = f'user:{request.user.pk}'
    else:
        # REMOTE_ADDR is used because X-Forwarded-For is client-controlled unless
        # a trusted proxy explicitly normalizes it.
        identity = f'ip:{request.META.get("REMOTE_ADDR", "unknown")}'
    return hashlib.sha256(identity.encode('utf-8')).hexdigest()


def _allow_request(request, *, scope, rate):
    count, period = _parse_rate(rate)
    now = int(time.time())
    window = now // period
    cache_key = f'rate-limit:{scope}:{_identity(request)}:{period}:{window}'
    if cache.add(cache_key, 1, timeout=period + 1):
        return True, 0
    try:
        current = cache.incr(cache_key)
    except ValueError:
        # The key may expire between add and incr. Recreate it for this window.
        if cache.add(cache_key, 1, timeout=period + 1):
            return True, 0
        current = cache.incr(cache_key)
    retry_after = max(1, period - (now % period))
    return current <= count, retry_after


def rate_limit(setting_name, *, scope, apply_api_limit=True):
    """Reject requests after the configured per-identity fixed-window quota."""

    def decorate(view):
        @wraps(view)
        def wrapped(request, *args, **kwargs):
            try:
                if apply_api_limit:
                    general_setting = (
                        'API_USER_RATE_LIMIT'
                        if getattr(request.user, 'is_authenticated', False)
                        else 'API_ANON_RATE_LIMIT'
                    )
                    allowed, retry_after = _allow_request(
                        request,
                        scope=f'{scope}:general',
                        rate=getattr(settings, general_setting),
                    )
                    if not allowed:
                        response = JsonResponse(
                            {'error': 'Too many requests. Please try again later.'}, status=429
                        )
                        response['Retry-After'] = str(retry_after)
                        return response
                rate = getattr(settings, setting_name)
                allowed, retry_after = _allow_request(request, scope=scope, rate=rate)
            except (AttributeError, ValueError):
                return JsonResponse({'error': 'Rate limiting is misconfigured.'}, status=503)
            except Exception:
                # Do not silently disable abuse protection when the shared Redis
                # limiter is unavailable.
                return JsonResponse({'error': 'Rate limiting is temporarily unavailable.'}, status=503)
            if not allowed:
                response = JsonResponse({'error': 'Too many requests. Please try again later.'}, status=429)
                response['Retry-After'] = str(retry_after)
                return response
            return view(request, *args, **kwargs)

        return wrapped

    return decorate
