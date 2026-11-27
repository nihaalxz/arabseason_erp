import datetime
from decimal import Decimal
from django.test import TestCase
from django.utils import timezone
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status

from api.models import (
    Shift, ShiftSegment, PayrollSettings, StaffPunch, StaffTimesheet,
    KioskHeartbeat, BiometricEnrollment, Invoice
)
from api.rules_engine import RIYADH_TZ

User = get_user_model()


class DeviceEndpointsAndAuthTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.device_key = 'kiosk-device-secret-key-arab-season-2026'

        # Admin user
        self.admin = User.objects.create(
            username='admin_boss',
            first_name='Owner',
            last_name='User',
            role='Admin',
            is_superuser=True
        )

        # Active staff user
        self.active_staff = User.objects.create(
            username='active_emp',
            first_name='Ali',
            last_name='Hassan',
            role='Technician',
            is_active=True
        )

        # Deactivated staff user
        self.inactive_staff = User.objects.create(
            username='inactive_emp',
            first_name='Omar',
            last_name='Faruq',
            role='Labour',
            is_active=False
        )

        # Default shift
        self.shift = Shift.objects.create(
            code='SPLIT',
            name='Standard Split Shift',
            weekly_off=[4],
            grace_in=15,
            grace_out=15,
            gap_paid=False,
            ot_mode='BEYOND_TOTAL',
            ot_threshold_mode='ALL_OR_NOTHING',
            late_count_mode='FULL_AFTER_GRACE',
            ot_after_minutes=30,
            ot_rounding=15,
            is_active=True
        )
        ShiftSegment.objects.create(
            shift=self.shift,
            order=1,
            name='Morning Session',
            start_time=datetime.time(9, 0),
            end_time=datetime.time(14, 0)
        )
        ShiftSegment.objects.create(
            shift=self.shift,
            order=2,
            name='Evening Session',
            start_time=datetime.time(17, 0),
            end_time=datetime.time(22, 0)
        )

        # Payroll settings
        PayrollSettings.objects.create(
            ot_multiplier=Decimal('1.50'),
            rest_day_multiplier=Decimal('1.50'),
            hourly_divisor=Decimal('240.00'),
            drift_threshold_minutes=5,
            currency='SAR'
        )

    def test_01_device_key_success_on_kiosk_endpoints(self):
        """Valid device key succeeds on all designated kiosk endpoints."""
        self.client.credentials(HTTP_X_DEVICE_KEY=self.device_key)

        # Heartbeat
        res = self.client.post('/api/staff-timesheets/kiosk-heartbeat/', {
            'device_serial': 'Mantra_MFS110_TEST01',
            'device_model': 'MFS110',
            'app_version': '2.1.0',
            'scanner_connected': True,
            'pending_sync_count': 0
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['status'], 'success')

        # Status
        res_stat = self.client.get('/api/staff-timesheets/kiosk-status/')
        self.assertEqual(res_stat.status_code, status.HTTP_200_OK)
        self.assertTrue(res_stat.data['is_online'])
        self.assertEqual(res_stat.data['device_serial'], 'Mantra_MFS110_TEST01')

        # Staff Users
        res_users = self.client.get('/api/staff-timesheets/staff-users/')
        self.assertEqual(res_users.status_code, status.HTTP_200_OK)
        self.assertTrue(len(res_users.data) >= 3)

        # Config
        res_conf = self.client.get('/api/kiosk/config/')
        self.assertEqual(res_conf.status_code, status.HTTP_200_OK)
        self.assertEqual(res_conf.data['timezone'], 'Asia/Riyadh')

    def test_02_device_key_blocked_on_other_endpoints(self):
        """Device key is strictly restricted and returns 403 on non-kiosk endpoints."""
        self.client.credentials(HTTP_X_DEVICE_KEY=self.device_key)

        # Attempt to access invoices
        res1 = self.client.get('/api/invoices/')
        self.assertEqual(res1.status_code, status.HTTP_403_FORBIDDEN)

        # Attempt to access shifts admin API
        res2 = self.client.get('/api/shifts/')
        self.assertEqual(res2.status_code, status.HTTP_403_FORBIDDEN)

        # Attempt to access accounts / payroll settings
        res3 = self.client.get('/api/payroll-settings/')
        self.assertEqual(res3.status_code, status.HTTP_403_FORBIDDEN)

    def test_03_invalid_device_key_rejection(self):
        """Invalid device key returns 401 Unauthorized or 403 Forbidden."""
        self.client.credentials(HTTP_X_DEVICE_KEY='wrong-invalid-device-key')
        res = self.client.post('/api/staff-timesheets/kiosk-heartbeat/', {
            'device_serial': 'Mantra_001'
        }, format='json')
        self.assertIn(res.status_code, [status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN])

    def test_04_unauthenticated_request_rejected(self):
        """Request without device key or user session is rejected."""
        self.client.credentials()  # Clear credentials
        res = self.client.post('/api/staff-timesheets/kiosk-heartbeat/', {
            'device_serial': 'Mantra_001'
        }, format='json')
        self.assertIn(res.status_code, [status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN])

    def test_05_heartbeat_db_persistence(self):
        """Heartbeat properly records and updates KioskHeartbeat DB model."""
        self.client.credentials(HTTP_X_DEVICE_KEY=self.device_key)
        res = self.client.post('/api/staff-timesheets/kiosk-heartbeat/', {
            'device_serial': 'MFS110_SN_8899',
            'device_model': 'MFS110',
            'app_version': '1.4.2',
            'scanner_connected': True,
            'pending_sync_count': 3,
            'last_punch_at': '2026-11-18T18:30:00+03:00'
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        hb = KioskHeartbeat.objects.get(device_serial='MFS110_SN_8899')
        self.assertEqual(hb.device_model, 'MFS110')
        self.assertEqual(hb.app_version, '1.4.2')
        self.assertTrue(hb.scanner_connected)
        self.assertEqual(hb.pending_sync_count, 3)
        self.assertIsNotNone(hb.last_seen_at)

    def test_06_kiosk_status_online_vs_offline(self):
        """Kiosk status is online if seen within 3 min, offline if older than 3 min."""
        KioskHeartbeat.objects.all().delete()
        self.client.credentials(HTTP_X_DEVICE_KEY=self.device_key)

        now = timezone.now()
        # Create an old heartbeat (4 minutes ago)
        old_time = now - datetime.timedelta(minutes=4)
        hb_old = KioskHeartbeat.objects.create(
            device_serial='OLD_DEVICE',
            device_model='MFS100',
            app_version='1.0',
            scanner_connected=True,
            pending_sync_count=0
        )
        KioskHeartbeat.objects.filter(id=hb_old.id).update(last_seen_at=old_time)

        res = self.client.get('/api/staff-timesheets/kiosk-status/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertFalse(res.data['is_online'])

        # Create a fresh heartbeat (30 seconds ago)
        fresh_time = now - datetime.timedelta(seconds=30)
        KioskHeartbeat.objects.create(
            device_serial='FRESH_DEVICE',
            device_model='MFS110',
            app_version='2.0',
            scanner_connected=True,
            pending_sync_count=0,
            last_seen_at=fresh_time
        )

        res2 = self.client.get('/api/staff-timesheets/kiosk-status/')
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertTrue(res2.data['is_online'])
        self.assertEqual(res2.data['device_serial'], 'FRESH_DEVICE')

    def test_07_staff_users_active_and_deactivated_flags(self):
        """staff-users endpoint returns active AND deactivated users with is_active flag."""
        self.client.credentials(HTTP_X_DEVICE_KEY=self.device_key)
        res = self.client.get('/api/staff-timesheets/staff-users/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        users_by_name = {u['username']: u for u in res.data}
        self.assertIn('active_emp', users_by_name)
        self.assertIn('inactive_emp', users_by_name)

        self.assertTrue(users_by_name['active_emp']['is_active'])
        self.assertFalse(users_by_name['inactive_emp']['is_active'])

    def test_08_enrollment_endpoint(self):
        """POST /api/staff-timesheets/enrollment/ updates BiometricEnrollment."""
        self.client.credentials(HTTP_X_DEVICE_KEY=self.device_key)
        res = self.client.post('/api/staff-timesheets/enrollment/', {
            'user_id': self.active_staff.id,
            'finger_count': 2,
            'device_serial': 'Mantra_MFS110_001'
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.data['finger_count'], 2)

        enr = BiometricEnrollment.objects.get(user=self.active_staff)
        self.assertEqual(enr.finger_count, 2)
        self.assertEqual(enr.device_serial, 'Mantra_MFS110_001')

        # Check that staff-users now reports enrolled
        res_users = self.client.get('/api/staff-timesheets/staff-users/')
        u = [x for x in res_users.data if x['username'] == 'active_emp'][0]
        self.assertTrue(u['is_enrolled'])
        self.assertEqual(u['finger_count'], 2)

    def test_09_kiosk_config_has_zero_pay_data(self):
        """GET /api/kiosk/config/ returns shift timings, cooldown, drift threshold, and ZERO pay data."""
        self.client.credentials(HTTP_X_DEVICE_KEY=self.device_key)
        res = self.client.get('/api/kiosk/config/')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        data = res.data
        self.assertIn('shifts', data)
        self.assertEqual(data['cooldown_seconds'], 60)
        self.assertEqual(data['drift_threshold_minutes'], 5)
        self.assertEqual(data['timezone'], 'Asia/Riyadh')

        # Verify absolutely NO pay or salary fields exist in config payload
        import json
        payload_str = json.dumps(data, default=str).lower()
        forbidden_pay_words = [
            'hourly_rate', 'multiplier', 'wage_basis', 'salary',
            'fixed_rate', 'ot_amount', 'pay_basis', 'amount', 'currency'
        ]
        for word in forbidden_pay_words:
            self.assertNotIn(word, payload_str, f"Forbidden financial term '{word}' found in kiosk config!")

    def test_10_web_authenticated_user_access(self):
        """Logged-in web user (manager/admin) can access kiosk status and staff users."""
        self.client.credentials()  # Remove device key
        self.client.force_authenticate(user=self.admin)

        res_stat = self.client.get('/api/staff-timesheets/kiosk-status/')
        self.assertEqual(res_stat.status_code, status.HTTP_200_OK)

        res_users = self.client.get('/api/staff-timesheets/staff-users/')
        self.assertEqual(res_users.status_code, status.HTTP_200_OK)
