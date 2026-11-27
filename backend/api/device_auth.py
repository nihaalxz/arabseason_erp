import logging
from django.conf import settings
from rest_framework import authentication, exceptions, permissions

logger = logging.getLogger(__name__)

# Endpoints that a biometric kiosk device is strictly authorized to call
ALLOWED_DEVICE_PATHS = [
    '/api/staff-timesheets/punch/',
    '/api/staff-timesheets/kiosk-heartbeat/',
    '/api/staff-timesheets/kiosk-status/',
    '/api/staff-timesheets/staff-users/',
    '/api/staff-timesheets/enrollment/',
    '/api/kiosk/config/',
    # Aliases
    '/api/timesheets/punch/',
    '/api/timesheets/kiosk-heartbeat/',
    '/api/timesheets/kiosk-status/',
    '/api/timesheets/staff-users/',
    '/api/timesheets/enrollment/',
    '/api/timesheets/kiosk-config/',
    '/api/staff-timesheets/kiosk-config/',
]


class KioskDeviceUser:
    """
    Principal representing an authenticated biometric kiosk device.
    """
    is_authenticated = True
    is_active = True
    is_staff = False
    is_superuser = False
    is_device = True
    username = 'kiosk_device'
    pk = None
    id = None

    def __str__(self):
        return 'KioskDevice'

    def has_perm(self, perm, obj=None):
        return False

    def has_module_perms(self, app_label):
        return False


def is_path_allowed_for_device(path: str) -> bool:
    """
    Check if a path matches allowed kiosk endpoints.
    """
    norm_path = path.rstrip('/') + '/'
    for allowed in ALLOWED_DEVICE_PATHS:
        if norm_path == allowed or norm_path.startswith(allowed):
            return True
    return False


class KioskDeviceAuthentication(authentication.BaseAuthentication):
    """
    Authenticates requests bearing an X-Device-Key header.
    Restricted strictly to ALLOWED_DEVICE_PATHS.
    Attempts to access any other endpoint return 403 Forbidden.
    """
    def authenticate(self, request):
        device_key = (
            request.headers.get('X-Device-Key')
            or request.META.get('HTTP_X_DEVICE_KEY')
            or request.headers.get('X-API-Key')
            or request.META.get('HTTP_X_API_KEY')
        )
        if not device_key:
            return None  # Let next auth class (e.g. JWT) handle request

        expected_key = getattr(settings, 'KIOSK_DEVICE_KEY', 'kiosk-device-secret-key-arab-season-2026')
        if device_key.strip() != expected_key.strip():
            logger.warning(f"Invalid kiosk device key attempt from IP {request.META.get('REMOTE_ADDR')}")
            raise exceptions.AuthenticationFailed('Invalid device API key.')

        # Validate that the requested path is an allowed kiosk endpoint
        if not is_path_allowed_for_device(request.path):
            logger.warning(f"Device key attempted forbidden endpoint: {request.path}")
            raise exceptions.PermissionDenied('Device key is only authorized for biometric kiosk endpoints.')

        return (KioskDeviceUser(), device_key)


class IsKioskDeviceOrAuthenticated(permissions.BasePermission):
    """
    Permission allowing access if authenticated via Kiosk Device Key OR standard user (JWT/Session).
    Ensures device keys are strictly confined to kiosk endpoints.
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if getattr(request.user, 'is_device', False):
            return is_path_allowed_for_device(request.path)
        return True
