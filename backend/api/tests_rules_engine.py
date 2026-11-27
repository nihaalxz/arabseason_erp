import os
import sys
import datetime
from decimal import Decimal
import zoneinfo

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

import django
django.setup()

from django.test import TestCase
from rest_framework.test import APIClient
from rest_framework import status
from django.core.exceptions import ValidationError
from accounts.models import CustomUser
from api.models import (
    Shift, ShiftSegment, ShiftAssignment, ShiftOverride,
    Holiday, PayrollSettings, EmployeeOTRate, StaffPunch,
    StaffTimesheet, TimesheetSegment, AuditLog
)
from api.rules_engine import (
    resolve_shift_for_user, match_punches_to_segments,
    calculate_timesheet_day, apply_timesheet_day, resolve_rate,
    get_riyadh_datetime, is_date_rest_day, RIYADH_TZ
)

class ComprehensiveRulesEngineTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.client.credentials(HTTP_X_DEVICE_KEY='kiosk-device-secret-key-arab-season-2026')

        # 1. Admin / Owner User
        self.admin_user = CustomUser.objects.create(
            username='admin_owner',
            first_name='Admin',
            last_name='Owner',
            role='Admin',
            is_superuser=True
        )

        # 2. Manager User (Non-Owner)
        self.manager_user = CustomUser.objects.create(
            username='manager_user',
            first_name='Manager',
            last_name='Staff',
            role='User'
        )

        # 3. Technician Staff User
        self.staff_user = CustomUser.objects.create(
            username='tech_ahmed',
            first_name='Ahmed',
            last_name='Nazer',
            role='Technician'
        )

        # 4. Designer Staff User
        self.designer_user = CustomUser.objects.create(
            username='designer_sara',
            first_name='Sara',
            last_name='Ali',
            role='Designer'
        )

        # 5. Payroll Settings (Default: PER_EMPLOYEE_HOURLY mode, SAR)
        self.payroll = PayrollSettings.objects.create(
            ot_rate_mode='PER_EMPLOYEE_HOURLY',
            ot_fixed_rate=Decimal('15.00'),
            rest_day_fixed_rate=Decimal('22.50'),
            holiday_fixed_rate=Decimal('22.50'),
            ot_multiplier=Decimal('1.50'),
            hourly_divisor=240,
            currency='SAR',
            drift_threshold_minutes=5,
            late_count_mode='FULL_AFTER_GRACE',
            late_deduction_enabled=False
        )

        # 6. Default Shift: SPLIT (09:00-14:00, 17:00-22:00, Friday Off)
        self.split_shift = Shift.objects.create(
            name='Standard Split Shift',
            code='SPLIT',
            weekly_off=[4], # Friday (Python weekday 4)
            grace_in=15,
            grace_out=15,
            grace_deductible=False,
            late_count_mode='FULL_AFTER_GRACE',
            gap_paid=False,
            ot_mode='BEYOND_TOTAL',
            ot_threshold_mode='ALL_OR_NOTHING',
            ot_after_minutes=30,
            ot_rounding=15,
            half_day_hours=Decimal('4.00'),
            absent_hours=Decimal('2.00'),
            is_default=True,
            is_active=True,
            version=1
        )

        self.seg1 = ShiftSegment.objects.create(
            shift=self.split_shift,
            order=1,
            name='Morning Session',
            start_time=datetime.time(9, 0, 0),
            end_time=datetime.time(14, 0, 0),
            tolerance_early_in=90,
            tolerance_late_out=120
        )

        self.seg2 = ShiftSegment.objects.create(
            shift=self.split_shift,
            order=2,
            name='Evening Session',
            start_time=datetime.time(17, 0, 0),
            end_time=datetime.time(22, 0, 0),
            tolerance_early_in=90,
            tolerance_late_out=180
        )

    # 1. Shift resolution hierarchy + Friday check
    def test_01_shift_resolution_hierarchy(self):
        # Known Friday: Nov 20, 2026
        friday_date = datetime.date(2026, 11, 20)
        self.assertEqual(friday_date.weekday(), 4) # Python 4 is Friday

        res = resolve_shift_for_user(self.staff_user, friday_date)
        self.assertEqual(res['shift'].code, 'SPLIT')
        self.assertTrue(res['is_rest_day'])
        self.assertEqual(res['day_type'], 'REST_DAY')

        # Tuesday: Nov 17, 2026
        tue_date = datetime.date(2026, 11, 17)
        res_tue = resolve_shift_for_user(self.staff_user, tue_date)
        self.assertFalse(res_tue['is_rest_day'])
        self.assertEqual(res_tue['day_type'], 'REGULAR')

    # 2. Full two-segment split shift
    def test_02_full_two_segment_split_shift(self):
        work_date = datetime.date(2026, 11, 17)
        p1 = StaffPunch.objects.create(
            client_punch_id='p1', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 8, 55, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p2 = StaffPunch.objects.create(
            client_punch_id='p2', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 14, 5, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        p3 = StaffPunch.objects.create(
            client_punch_id='p3', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 16, 58, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p4 = StaffPunch.objects.create(
            client_punch_id='p4', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 22, 2, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )

        ts, success = apply_timesheet_day(self.staff_user, work_date)
        self.assertTrue(success)
        self.assertEqual(ts.status, 'PRESENT')
        self.assertEqual(ts.segments.count(), 2)
        self.assertEqual(ts.segments.first().status, 'OK')
        self.assertEqual(ts.segments.last().status, 'OK')

    # 3. Lateness at 09:15:00 (exact boundary) and 09:16:00
    def test_03_lateness_with_grace_period(self):
        work_date = datetime.date(2026, 11, 18)

        # Case A: Exactly at 09:15:00 (within 15 min grace)
        p_on_time = StaffPunch.objects.create(
            client_punch_id='p-ot', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 18, 9, 15, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p_out = StaffPunch.objects.create(
            client_punch_id='p-ot-out', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 18, 14, 0, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc_on_time = calculate_timesheet_day(self.staff_user, work_date, [p_on_time, p_out])
        self.assertEqual(calc_on_time['segments'][0]['late_minutes'], 0)

        # Case B: At 09:16:00 (breached grace) -> FULL_AFTER_GRACE records 16 minutes
        p_late = StaffPunch.objects.create(
            client_punch_id='p-late', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 18, 9, 16, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        calc_late = calculate_timesheet_day(self.staff_user, work_date, [p_late, p_out])
        self.assertEqual(calc_late['segments'][0]['late_minutes'], 16)

        # Case C: With BEYOND_GRACE mode -> records 1 minute
        self.split_shift.late_count_mode = 'BEYOND_GRACE'
        self.split_shift.save()
        calc_beyond = calculate_timesheet_day(self.staff_user, work_date, [p_late, p_out], shift=self.split_shift)
        self.assertEqual(calc_beyond['segments'][0]['late_minutes'], 1)

    # 4. Lateness in segment 2 (starts 17:00, grace 15m)
    def test_04_lateness_in_segment_2(self):
        work_date = datetime.date(2026, 11, 18)
        # Evening IN at 17:25 (25 mins late)
        p_seg2_in = StaffPunch.objects.create(
            client_punch_id='p-s2-in', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 18, 17, 25, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p_seg2_out = StaffPunch.objects.create(
            client_punch_id='p-s2-out', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 18, 22, 0, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc = calculate_timesheet_day(self.staff_user, work_date, [p_seg2_in, p_seg2_out])
        seg2 = [s for s in calc['segments'] if s['order'] == 2][0]
        self.assertEqual(seg2['late_minutes'], 25)

    # 5. Missed OUT in segment 1 (segment incomplete, no OT computed)
    def test_05_incomplete_segment_missing_out(self):
        work_date = datetime.date(2026, 11, 19)
        p1 = StaffPunch.objects.create(
            client_punch_id='p-in-only', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 19, 9, 0, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        calc = calculate_timesheet_day(self.staff_user, work_date, [p1])
        self.assertEqual(calc['segments'][0]['status'], 'INCOMPLETE')
        self.assertEqual(calc['overtime_hours'], Decimal('0.00'))

    # 6. Missed IN in segment 2 (segment incomplete, no OT computed)
    def test_06_incomplete_segment_missing_in(self):
        work_date = datetime.date(2026, 11, 19)
        p_out = StaffPunch.objects.create(
            client_punch_id='p-out-only', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 19, 22, 0, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc = calculate_timesheet_day(self.staff_user, work_date, [p_out])
        seg2 = [s for s in calc['segments'] if s['order'] == 2][0]
        self.assertEqual(seg2['status'], 'INCOMPLETE')
        self.assertEqual(calc['overtime_hours'], Decimal('0.00'))

    # 7. Single segment day
    def test_07_single_segment_day(self):
        single_shift = Shift.objects.create(
            name='Single Morning Shift', code='SINGLE', is_default=False, is_active=True
        )
        ShiftSegment.objects.create(
            shift=single_shift, order=1, name='Full Day',
            start_time=datetime.time(8, 0, 0), end_time=datetime.time(16, 0, 0)
        )
        work_date = datetime.date(2026, 11, 23)
        p_in = StaffPunch.objects.create(
            client_punch_id='p-single-in', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 23, 8, 0, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p_out = StaffPunch.objects.create(
            client_punch_id='p-single-out', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 23, 16, 0, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc = calculate_timesheet_day(self.staff_user, work_date, [p_in, p_out], shift=single_shift)
        self.assertEqual(len(calc['segments']), 1)
        self.assertEqual(calc['segments'][0]['worked_minutes'], 480) # 8 hours
        self.assertEqual(calc['status'], 'PRESENT')

    # 8. Staying through the gap in BEYOND_TOTAL mode
    def test_08_staying_through_gap_beyond_total(self):
        work_date = datetime.date(2026, 11, 24)
        # Worked 09:00 to 14:00 (5 hrs), and in evening worked 17:00 to 23:40 (6 hrs 40 min = 400 min)
        # Total worked = 700 min. Scheduled = 600 min. Extra = 100 min.
        p1 = StaffPunch.objects.create(
            client_punch_id='p-g1', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 24, 9, 0, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p2 = StaffPunch.objects.create(
            client_punch_id='p-g2', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 24, 14, 0, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        p3 = StaffPunch.objects.create(
            client_punch_id='p-g3', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 24, 17, 0, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p4 = StaffPunch.objects.create(
            client_punch_id='p-g4', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 24, 23, 40, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc = calculate_timesheet_day(self.staff_user, work_date, [p1, p2, p3, p4])
        # 100 min extra -> rounds to nearest 15 = 105 min = 1.75 hrs
        self.assertEqual(calc['overtime_hours'], Decimal('1.75'))

    # 9. Staying through the gap in OUTSIDE_SEGMENTS mode
    def test_09_staying_through_gap_outside_segments(self):
        work_date = datetime.date(2026, 11, 24)
        self.split_shift.ot_mode = 'OUTSIDE_SEGMENTS'
        self.split_shift.save()

        p1 = StaffPunch.objects.create(
            client_punch_id='p-os1', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 24, 9, 0, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p2 = StaffPunch.objects.create(
            client_punch_id='p-os2', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 24, 15, 0, 0, tzinfo=RIYADH_TZ), punch_type='OUT' # 60 min after 14:00
        )
        calc = calculate_timesheet_day(self.staff_user, work_date, [p1, p2], shift=self.split_shift)
        # 60 min outside segment 1 -> 60 min = 1.00 hrs
        self.assertEqual(calc['overtime_hours'], Decimal('1.00'))

    # 10. Night shift crossing midnight
    def test_10_night_shift_crossing_midnight(self):
        night_shift = Shift.objects.create(
            name='Night Shift', code='NIGHT', is_default=False, is_active=True
        )
        ShiftSegment.objects.create(
            shift=night_shift, order=1, name='Overnight',
            start_time=datetime.time(22, 0, 0), end_time=datetime.time(6, 0, 0),
            crosses_midnight=True, tolerance_early_in=90, tolerance_late_out=120
        )

        shift_date = datetime.date(2026, 11, 25)
        # IN at 21:55 on Nov 25, OUT at 06:10 on Nov 26
        p_in = StaffPunch.objects.create(
            client_punch_id='p-night-in', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 25, 21, 55, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p_out = StaffPunch.objects.create(
            client_punch_id='p-night-out', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 26, 6, 10, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )

        calc = calculate_timesheet_day(self.staff_user, shift_date, [p_in, p_out], shift=night_shift)
        self.assertEqual(calc['date'], shift_date) # Attributed to Nov 25
        self.assertEqual(calc['segments'][0]['status'], 'OK')
        # Worked 21:55 to 06:10 = 8 hrs 15 min = 495 mins
        self.assertEqual(calc['segments'][0]['worked_minutes'], 495)

    # 11. Punches at 23:55 and 00:05 (day attribution)
    def test_11_punches_near_midnight_day_attribution(self):
        dt_2355 = datetime.datetime(2026, 11, 25, 23, 55, 0, tzinfo=RIYADH_TZ)
        dt_0005 = datetime.datetime(2026, 11, 26, 0, 5, 0, tzinfo=RIYADH_TZ)

        self.assertEqual(get_riyadh_datetime(dt_2355).date(), datetime.date(2026, 11, 25))
        self.assertEqual(get_riyadh_datetime(dt_0005).date(), datetime.date(2026, 11, 26))

    # 12. Holiday and rest-day OT
    def test_12_holiday_and_rest_day_ot(self):
        # Holiday: Saudi National Day
        Holiday.objects.create(
            date=datetime.date(2026, 9, 23),
            name='Saudi National Day',
            is_paid=True,
            ot_multiplier=Decimal('1.50')
        )
        h_date = datetime.date(2026, 9, 23)
        p_in = StaffPunch.objects.create(
            client_punch_id='p-hol-in', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 9, 23, 9, 0, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p_out = StaffPunch.objects.create(
            client_punch_id='p-hol-out', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 9, 23, 14, 0, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc = calculate_timesheet_day(self.staff_user, h_date, [p_in, p_out])
        self.assertEqual(calc['status'], 'HOLIDAY')
        # All worked 5 hours qualify as overtime
        self.assertEqual(calc['overtime_hours'], Decimal('5.00'))

    # 13. Role override leakage protection
    def test_13_role_override_leakage_protection(self):
        designer_shift = Shift.objects.create(name='Design Shift', code='DESIGN', is_default=False)
        ShiftOverride.objects.create(
            scope='group',
            target_role='Designer',
            shift=designer_shift,
            date_from=datetime.date(2026, 11, 1),
            date_to=datetime.date(2026, 11, 30),
            reason='Design sprint'
        )
        test_date = datetime.date(2026, 11, 15)

        # Sara is a Designer -> gets Design Shift
        res_sara = resolve_shift_for_user(self.designer_user, test_date)
        self.assertEqual(res_sara['shift'].code, 'DESIGN')

        # Ahmed is a Technician -> MUST NOT get Design Shift (no leakage!)
        res_ahmed = resolve_shift_for_user(self.staff_user, test_date)
        self.assertEqual(res_ahmed['shift'].code, 'SPLIT')

    # 14. Mid-month shift change using effective_from and effective_to
    def test_14_mid_month_shift_change(self):
        morning_shift = Shift.objects.create(name='Morning Only', code='MORNING', is_default=False)
        ShiftAssignment.objects.create(
            user=self.staff_user,
            shift=morning_shift,
            effective_from=datetime.date(2026, 11, 16),
            effective_to=datetime.date(2026, 11, 30)
        )

        # Nov 15: Fallback to default SPLIT shift
        res_15 = resolve_shift_for_user(self.staff_user, datetime.date(2026, 11, 15))
        self.assertEqual(res_15['shift'].code, 'SPLIT')

        # Nov 16: Active assignment to MORNING shift
        res_16 = resolve_shift_for_user(self.staff_user, datetime.date(2026, 11, 16))
        self.assertEqual(res_16['shift'].code, 'MORNING')

    # 15. OT threshold and rounding edge cases (29, 30, 40, 52 min)
    def test_15_ot_threshold_and_rounding_edge_cases(self):
        work_date = datetime.date(2026, 11, 17)
        # Scheduled: 600 min.
        # Test 29 min extra (629 min worked) -> 0 OT
        p_in = StaffPunch.objects.create(
            client_punch_id='p-ot-29', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 9, 0, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p_out = StaffPunch.objects.create(
            client_punch_id='p-ot-29-out', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 14, 0, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        p_in2 = StaffPunch.objects.create(
            client_punch_id='p-ot-29-in2', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 17, 0, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        p_out29 = StaffPunch.objects.create(
            client_punch_id='p-ot-29-out2', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 22, 29, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc29 = calculate_timesheet_day(self.staff_user, work_date, [p_in, p_out, p_in2, p_out29])
        self.assertEqual(calc29['overtime_hours'], Decimal('0.00'))

        # Test 30 min extra (630 min worked) -> 30 min = 0.50 hrs OT
        p_out30 = StaffPunch.objects.create(
            client_punch_id='p-ot-30-out2', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 22, 30, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc30 = calculate_timesheet_day(self.staff_user, work_date, [p_in, p_out, p_in2, p_out30])
        self.assertEqual(calc30['overtime_hours'], Decimal('0.50'))

        # Test 40 min extra (640 min worked) -> 40 rounds to nearest 15 = 45 min = 0.75 hrs OT
        p_out40 = StaffPunch.objects.create(
            client_punch_id='p-ot-40-out2', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 22, 40, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc40 = calculate_timesheet_day(self.staff_user, work_date, [p_in, p_out, p_in2, p_out40])
        self.assertEqual(calc40['overtime_hours'], Decimal('0.75'))

        # Test 52 min extra (652 min worked) -> 52 rounds to nearest 15 = 45 min = 0.75 hrs OT
        p_out52 = StaffPunch.objects.create(
            client_punch_id='p-ot-52-out2', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 17, 22, 52, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc52 = calculate_timesheet_day(self.staff_user, work_date, [p_in, p_out, p_in2, p_out52])
        self.assertEqual(calc52['overtime_hours'], Decimal('0.75'))

    # 16. Duplicate client_punch_id returns 200 and duplicate flag
    def test_16_duplicate_client_punch_id_idempotency(self):
        payload = {
            'client_punch_id': 'idemp-uuid-999',
            'user_id': self.staff_user.id,
            'timestamp': '2026-11-18T09:00:00+03:00',
            'punch_type': 'IN',
            'device_model': 'MFS110'
        }
        # First call
        res1 = self.client.post('/api/staff-timesheets/punch/', payload, format='json')
        self.assertEqual(res1.status_code, status.HTTP_200_OK)
        self.assertEqual(res1.data['client_punch_id'], 'idemp-uuid-999')

        # Second call with same client_punch_id
        res2 = self.client.post('/api/staff-timesheets/punch/', payload, format='json')
        self.assertEqual(res2.status_code, status.HTTP_200_OK)
        self.assertTrue(res2.data.get('is_duplicate'))

    # 17. Out-of-order punch replay
    def test_17_out_of_order_replay(self):
        work_date = datetime.date(2026, 11, 26)
        # Replay arrives with OUT punch first, then IN punch later
        p_out = StaffPunch.objects.create(
            client_punch_id='p-replay-out', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 26, 14, 0, 0, tzinfo=RIYADH_TZ), punch_type='OUT'
        )
        calc1 = calculate_timesheet_day(self.staff_user, work_date, [p_out])
        self.assertEqual(calc1['segments'][0]['status'], 'INCOMPLETE')

        # Later, IN punch arrives from offline queue
        p_in = StaffPunch.objects.create(
            client_punch_id='p-replay-in', user=self.staff_user, staff_name=self.staff_user.username,
            device_time=datetime.datetime(2026, 11, 26, 9, 0, 0, tzinfo=RIYADH_TZ), punch_type='IN'
        )
        calc2 = calculate_timesheet_day(self.staff_user, work_date, [p_out, p_in])
        self.assertEqual(calc2['segments'][0]['status'], 'OK')
        self.assertEqual(calc2['segments'][0]['worked_minutes'], 300)

    # 18. Locked month recalculation refusal
    def test_18_locked_month_recalculation_refusal(self):
        self.client.force_authenticate(user=self.admin_user)
        locked_date = datetime.date(2026, 10, 15)
        StaffTimesheet.objects.create(
            user=self.staff_user,
            staff_name=self.staff_user.username,
            date=locked_date,
            is_locked=True
        )

        res = self.client.post('/api/staff-timesheets/recalculate/', {
            'user_id': self.staff_user.id,
            'start_date': '2026-10-01',
            'end_date': '2026-10-31'
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('locked', res.data['error'])

    # 19. Naive timestamp rejection
    def test_19_naive_timestamp_rejection(self):
        payload = {
            'client_punch_id': 'naive-uuid-123',
            'user_id': self.staff_user.id,
            'timestamp': '2026-11-18 09:00:00', # No offset!
            'punch_type': 'IN'
        }
        res = self.client.post('/api/staff-timesheets/punch/', payload, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('explicit timezone offset', res.data['error'])

    # 20. Rate resolution with mid-month rate change
    def test_20_rate_resolution_with_mid_month_rate_change(self):
        # Rate 1: 15 SAR from Nov 1 to Nov 15
        EmployeeOTRate.objects.create(
            user=self.staff_user,
            hourly_rate=Decimal('15.00'),
            effective_from=datetime.date(2026, 11, 1),
            effective_to=datetime.date(2026, 11, 15),
            set_by=self.admin_user
        )
        # Rate 2: 20 SAR from Nov 16 onwards
        EmployeeOTRate.objects.create(
            user=self.staff_user,
            hourly_rate=Decimal('20.00'),
            effective_from=datetime.date(2026, 11, 16),
            set_by=self.admin_user
        )

        r1, _, _ = resolve_rate(self.staff_user, datetime.date(2026, 11, 10))
        self.assertEqual(r1, Decimal('15.00'))

        r2, _, _ = resolve_rate(self.staff_user, datetime.date(2026, 11, 20))
        self.assertEqual(r2, Decimal('20.00'))

    # 21. Rate missing blocks approval
    def test_21_rate_missing_blocks_approval(self):
        self.client.force_authenticate(user=self.admin_user)
        ts = StaffTimesheet.objects.create(
            user=self.designer_user, # Sara has no EmployeeOTRate set!
            staff_name=self.designer_user.username,
            date=datetime.date(2026, 11, 17),
            overtime_hours=Decimal('2.00'),
            ot_status='RATE_MISSING'
        )

        res = self.client.post('/api/staff-timesheets/ot/approve/', {
            'timesheet_id': ts.id,
            'action': 'approve'
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('No effective OT rate found', res.data['error'])

    # 22. Rest-day rate null fallback to hourly_rate
    def test_22_rest_day_rate_null_fallback(self):
        rate_obj = EmployeeOTRate.objects.create(
            user=self.staff_user,
            hourly_rate=Decimal('18.00'),
            rest_day_rate=None, # Null fallback!
            effective_from=datetime.date(2026, 11, 1),
            set_by=self.admin_user
        )
        self.assertEqual(rate_obj.get_effective_rate('REST_DAY'), Decimal('18.00'))

    # 23. Approved OT unchanged after a rate edit
    def test_23_approved_ot_unchanged_after_rate_edit(self):
        self.client.force_authenticate(user=self.admin_user)
        rate_obj = EmployeeOTRate.objects.create(
            user=self.staff_user,
            hourly_rate=Decimal('15.00'),
            effective_from=datetime.date(2026, 11, 1),
            set_by=self.admin_user
        )

        ts = StaffTimesheet.objects.create(
            user=self.staff_user,
            staff_name=self.staff_user.username,
            date=datetime.date(2026, 11, 17),
            overtime_hours=Decimal('3.00')
        )

        # Approve OT
        res = self.client.post('/api/staff-timesheets/ot/approve/', {'timesheet_id': ts.id, 'action': 'approve'})
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        ts.refresh_from_db()
        self.assertEqual(ts.ot_approved_rate, Decimal('15.00'))
        self.assertEqual(ts.ot_approved_amount, Decimal('45.00')) # 3.00 x 15 = 45.00

        # Owner later updates rate to 30.00
        rate_obj.hourly_rate = Decimal('30.00')
        rate_obj.save()

        # Approved timesheet must NEVER reprice!
        ts.refresh_from_db()
        self.assertEqual(ts.ot_approved_rate, Decimal('15.00'))
        self.assertEqual(ts.ot_approved_amount, Decimal('45.00'))

    # 24. Overlapping rate ranges rejected
    def test_24_overlapping_rate_ranges_rejected(self):
        EmployeeOTRate.objects.create(
            user=self.staff_user,
            hourly_rate=Decimal('15.00'),
            effective_from=datetime.date(2026, 11, 1),
            effective_to=datetime.date(2026, 11, 20),
            set_by=self.admin_user
        )
        with self.assertRaises(ValidationError):
            # Overlaps Nov 15 to Nov 30!
            EmployeeOTRate.objects.create(
                user=self.staff_user,
                hourly_rate=Decimal('20.00'),
                effective_from=datetime.date(2026, 11, 15),
                effective_to=datetime.date(2026, 11, 30),
                set_by=self.admin_user
            )

    # 25. Decimal rounding precision (2.25 h x 13.33 SAR = 29.99 SAR)
    def test_25_decimal_rounding_precision(self):
        hours = Decimal('2.25')
        rate = Decimal('13.33')
        amount = round(hours * rate, 2)
        self.assertEqual(amount, Decimal('29.99'))

    # 26. Non-owner cannot read or write rates (HTTP 403)
    def test_26_non_owner_cannot_read_write_rates(self):
        self.client.force_authenticate(user=self.manager_user) # Non-admin
        res_get = self.client.get('/api/employee-ot-rates/')
        self.assertEqual(res_get.status_code, status.HTTP_403_FORBIDDEN)

        res_post = self.client.post('/api/employee-ot-rates/', {
            'user': self.staff_user.id,
            'hourly_rate': '25.00',
            'effective_from': '2026-11-01'
        })
        self.assertEqual(res_post.status_code, status.HTTP_403_FORBIDDEN)

    # 27. Manager OT approval response strips rates and amounts
    def test_27_manager_ot_approval_response_strips_rates_and_amounts(self):
        # Create rate for staff
        EmployeeOTRate.objects.create(
            user=self.staff_user,
            hourly_rate=Decimal('15.00'),
            effective_from=datetime.date(2026, 11, 1),
            set_by=self.admin_user
        )
        ts = StaffTimesheet.objects.create(
            user=self.staff_user,
            staff_name=self.staff_user.username,
            date=datetime.date(2026, 11, 17),
            overtime_hours=Decimal('2.00')
        )

        # Authenticate as Manager (non-owner)
        self.client.force_authenticate(user=self.manager_user)
        res = self.client.post('/api/staff-timesheets/ot/approve/', {
            'timesheet_id': ts.id,
            'action': 'approve'
        }, format='json')
        self.assertEqual(res.status_code, status.HTTP_200_OK)

        item = res.data['results'][0]
        self.assertEqual(item['ot_status'], 'APPROVED')
        self.assertEqual(item['ot_approved_hours'], 2.0)
        # Rates and amounts must NOT be in the manager response!
        self.assertNotIn('ot_approved_rate', item)
        self.assertNotIn('ot_approved_amount', item)
        self.assertNotIn('ot_rate_source', item)
