import datetime
from decimal import Decimal
import zoneinfo
from django.utils import timezone
from django.conf import settings
from api.models import (
    Shift, ShiftSegment, ShiftAssignment, ShiftOverride,
    Holiday, PayrollSettings, EmployeeOTRate, StaffPunch,
    StaffTimesheet, TimesheetSegment, AuditLog
)

RIYADH_TZ = zoneinfo.ZoneInfo("Asia/Riyadh")

DAY_NAME_TO_PYTHON_WEEKDAY = {
    'monday': 0, 'tuesday': 1, 'wednesday': 2, 'thursday': 3,
    'friday': 4, 'saturday': 5, 'sunday': 6
}

def get_riyadh_datetime(dt):
    """
    Ensures datetime is in Asia/Riyadh timezone.
    If naive, localizes to Asia/Riyadh.
    """
    if dt is None:
        return None
    if timezone.is_naive(dt):
        return dt.replace(tzinfo=RIYADH_TZ)
    return dt.astimezone(RIYADH_TZ)

def is_date_rest_day(target_date, weekly_off):
    """
    Determines if target_date is a designated rest day.
    Handles:
    - Python weekday integers (e.g. 4 for Friday, 5 for Saturday)
    - Day names (e.g. 'Friday', 'Saturday', 'friday')
    """
    if not weekly_off:
        return False

    weekday_idx = target_date.weekday() # 0=Mon, 4=Fri, 6=Sun
    day_name = target_date.strftime('%A').lower()

    for item in weekly_off:
        if isinstance(item, int) and item == weekday_idx:
            return True
        if isinstance(item, str):
            clean_item = item.strip().lower()
            if clean_item == day_name:
                return True
            if clean_item in DAY_NAME_TO_PYTHON_WEEKDAY and DAY_NAME_TO_PYTHON_WEEKDAY[clean_item] == weekday_idx:
                return True
            try:
                if int(clean_item) == weekday_idx:
                    return True
            except ValueError:
                pass
    return False

def resolve_shift_for_user(user, target_date):
    """
    Resolves the applicable Shift for a specific (user, date) following strict priority:
    1. User-specific ShiftOverride
    2. Group / Role ShiftOverride (matches target_role exactly, preventing leakage)
    3. All-employee ShiftOverride (e.g. Ramadan)
    4. Active ShiftAssignment effective on target_date
    5. Default active Shift (SPLIT)
    """
    shift = None

    if user:
        # 1. User-specific override
        override = ShiftOverride.objects.filter(
            scope='user',
            user=user,
            date_from__lte=target_date,
            date_to__gte=target_date
        ).select_related('shift').first()
        if override:
            shift = override.shift

        # 2. Group / Role override (strictly matching target_role)
        if not shift and hasattr(user, 'role') and user.role:
            override = ShiftOverride.objects.filter(
                scope='group',
                target_role__iexact=user.role.strip(),
                date_from__lte=target_date,
                date_to__gte=target_date
            ).select_related('shift').first()
            if override:
                shift = override.shift

    # 3. All-employee override
    if not shift:
        override = ShiftOverride.objects.filter(
            scope='all',
            date_from__lte=target_date,
            date_to__gte=target_date
        ).select_related('shift').first()
        if override:
            shift = override.shift

    # 4. User ShiftAssignment (respecting effective_from and effective_to)
    if not shift and user:
        assignment = ShiftAssignment.objects.filter(
            user=user,
            effective_from__lte=target_date
        ).filter(
            models_q_active_assignment(target_date)
        ).select_related('shift').first()
        if assignment:
            shift = assignment.shift

    # 5. Default shift
    if not shift:
        shift = Shift.objects.filter(is_default=True, is_active=True).first()
    if not shift:
        shift = Shift.objects.filter(is_active=True).first()

    # Determine holiday & rest day
    holiday = Holiday.objects.filter(date=target_date).first()
    is_holiday = holiday is not None
    holiday_name = holiday.name if holiday else ''
    holiday_multiplier = float(holiday.ot_multiplier) if holiday else 1.50

    weekly_off = shift.weekly_off if shift and isinstance(shift.weekly_off, list) else [4]
    is_rest_day = is_date_rest_day(target_date, weekly_off)

    segments = list(shift.segments.all().order_by('order')) if shift else []

    day_type = 'HOLIDAY' if is_holiday else ('REST_DAY' if is_rest_day else 'REGULAR')

    return {
        'shift': shift,
        'segments': segments,
        'is_holiday': is_holiday,
        'holiday_name': holiday_name,
        'holiday_multiplier': holiday_multiplier,
        'is_rest_day': is_rest_day,
        'day_type': day_type
    }

def models_q_active_assignment(target_date):
    from django.db.models import Q
    return Q(effective_to__isnull=True) | Q(effective_to__gte=target_date)

def resolve_rate(user, target_date, day_type='REGULAR', payroll_settings=None):
    """
    Resolves the overtime hourly rate in SAR for a given user on target_date.
    Returns: (rate_decimal, rate_row_object, source_description_string)

    If PER_EMPLOYEE_HOURLY mode and no EmployeeOTRate exists:
      Returns (None, None, 'RATE_MISSING') -> Blocks approval! Never defaults to 0.
    """
    if payroll_settings is None:
        payroll_settings = PayrollSettings.get_settings()

    mode = payroll_settings.ot_rate_mode

    if mode == 'PER_EMPLOYEE_HOURLY':
        if not user:
            return (None, None, 'NO_USER')

        rate_row = EmployeeOTRate.objects.filter(
            user=user,
            effective_from__lte=target_date
        ).filter(
            models_q_active_rate(target_date)
        ).first()

        if not rate_row:
            return (None, None, 'RATE_MISSING')

        rate = rate_row.get_effective_rate(day_type)
        return (rate, rate_row, f"{rate} SAR/hr (Employee profile rate)")

    elif mode == 'FIXED_HOURLY':
        if day_type == 'REST_DAY' and payroll_settings.rest_day_fixed_rate is not None:
            rate = payroll_settings.rest_day_fixed_rate
        elif day_type == 'HOLIDAY' and payroll_settings.holiday_fixed_rate is not None:
            rate = payroll_settings.holiday_fixed_rate
        else:
            rate = payroll_settings.ot_fixed_rate
        return (rate, None, f"{rate} SAR/hr (Owner fixed rate)")

    elif mode == 'MULTIPLIER':
        # Base salary derived multiplier
        multiplier = payroll_settings.holiday_multiplier if day_type == 'HOLIDAY' else (
            payroll_settings.rest_day_multiplier if day_type == 'REST_DAY' else payroll_settings.ot_multiplier
        )
        return (multiplier, None, f"{multiplier}x (Multiplier mode)")

    return (None, None, 'UNKNOWN_MODE')

def models_q_active_rate(target_date):
    from django.db.models import Q
    return Q(effective_to__isnull=True) | Q(effective_to__gte=target_date)

def match_punches_to_segments(shift, punches, target_date):
    """
    Pairs raw StaffPunch events to scheduled ShiftSegments for target_date.
    Punches are handled in Asia/Riyadh local time.
    For night shifts crossing midnight, punches on target_date + 1 are properly associated.
    """
    if not shift:
        return []

    segments = list(shift.segments.all().order_by('order'))
    sorted_punches = sorted(punches, key=lambda p: get_riyadh_datetime(p.device_time))
    results = []

    claimed_punch_ids = set()

    for seg in segments:
        seg_start_dt = datetime.datetime.combine(target_date, seg.start_time).replace(tzinfo=RIYADH_TZ)
        seg_end_dt = datetime.datetime.combine(target_date, seg.end_time).replace(tzinfo=RIYADH_TZ)
        if seg.crosses_midnight:
            seg_end_dt += datetime.timedelta(days=1)

        # Tolerance windows
        in_min_dt = seg_start_dt - datetime.timedelta(minutes=seg.tolerance_early_in)
        in_max_dt = seg_start_dt + datetime.timedelta(minutes=120)

        out_min_dt = seg_start_dt + datetime.timedelta(minutes=60)
        out_max_dt = seg_end_dt + datetime.timedelta(minutes=seg.tolerance_late_out)

        # Find candidate for IN
        in_candidates = [
            p for p in sorted_punches
            if p.id not in claimed_punch_ids and in_min_dt <= get_riyadh_datetime(p.device_time) <= in_max_dt
        ]
        in_punch = in_candidates[0] if in_candidates else None
        if in_punch:
            claimed_punch_ids.add(in_punch.id)

        # Find candidate for OUT
        out_candidates = [
            p for p in sorted_punches
            if p.id not in claimed_punch_ids and out_min_dt <= get_riyadh_datetime(p.device_time) <= out_max_dt
        ]
        out_punch = out_candidates[-1] if out_candidates else None
        if out_punch:
            claimed_punch_ids.add(out_punch.id)

        in_time_str = get_riyadh_datetime(in_punch.device_time).strftime('%I:%M:%S %p').lstrip('0') if in_punch else ''
        out_time_str = get_riyadh_datetime(out_punch.device_time).strftime('%I:%M:%S %p').lstrip('0') if out_punch else ''

        worked_minutes = 0
        late_minutes = 0
        early_leave_minutes = 0
        outside_minutes = 0
        status = 'OK'

        if in_punch and out_punch:
            in_dt_local = get_riyadh_datetime(in_punch.device_time)
            out_dt_local = get_riyadh_datetime(out_punch.device_time)

            worked_minutes = max(0, int((out_dt_local - in_dt_local).total_seconds() / 60))

            # Lateness
            arrival_delta = int((in_dt_local - seg_start_dt).total_seconds() / 60)
            if arrival_delta > shift.grace_in:
                if getattr(shift, 'late_count_mode', 'FULL_AFTER_GRACE') == 'BEYOND_GRACE' or shift.grace_deductible:
                    late_minutes = arrival_delta - shift.grace_in
                else:
                    late_minutes = arrival_delta

            # Early departure
            depart_delta = int((seg_end_dt - out_dt_local).total_seconds() / 60)
            if depart_delta > shift.grace_out:
                early_leave_minutes = depart_delta

            # Outside segment minutes (for OUTSIDE_SEGMENTS mode)
            early_start_mins = max(0, int((seg_start_dt - in_dt_local).total_seconds() / 60))
            late_end_mins = max(0, int((out_dt_local - seg_end_dt).total_seconds() / 60))
            outside_minutes = early_start_mins + late_end_mins

            status = 'OK'
        elif in_punch and not out_punch:
            status = 'INCOMPLETE'
        elif not in_punch and out_punch:
            status = 'INCOMPLETE'
        else:
            status = 'ABSENT'

        results.append({
            'order': seg.order,
            'shift_segment': seg,
            'in_punch': in_punch,
            'out_punch': out_punch,
            'in_time': in_time_str,
            'out_time': out_time_str,
            'worked_minutes': worked_minutes,
            'late_minutes': late_minutes,
            'early_leave_minutes': early_leave_minutes,
            'outside_minutes': outside_minutes,
            'status': status
        })

    return results

def calculate_timesheet_day(user, target_date, punches=None, shift=None, payroll_settings=None):
    """
    Computes daily totals, status, lateness, and overtime suggestions.
    Order of operations for overtime:
      1. Compute extra minutes (worked - scheduled in BEYOND_TOTAL, or outside windows in OUTSIDE_SEGMENTS)
      2. Apply threshold (ALL_OR_NOTHING: extra < 30 -> 0; DEDUCT_BUFFER: extra -> extra - 30)
      3. Round to nearest ot_rounding (15)
      4. Convert to Decimal hours (hours = rounded_minutes / 60.0)
    """
    if punches is None:
        # Load punches that map to this shift date
        # Note: To support night shifts, punches from target_date up to target_date + 1 (morning) are queried
        punches = list(StaffPunch.objects.filter(
            user=user,
            device_time__date__gte=target_date,
            device_time__date__lte=target_date + datetime.timedelta(days=1)
        ).order_by('device_time'))

    if payroll_settings is None:
        payroll_settings = PayrollSettings.get_settings()

    resolved = resolve_shift_for_user(user, target_date)
    shift = shift or resolved['shift']
    is_holiday = resolved['is_holiday']
    is_rest_day = resolved['is_rest_day']
    day_type = resolved['day_type']

    segment_results = match_punches_to_segments(shift, punches, target_date)

    total_worked = sum(s['worked_minutes'] for s in segment_results)
    total_late = sum(s['late_minutes'] for s in segment_results)
    total_early = sum(s['early_leave_minutes'] for s in segment_results)

    has_incomplete = any(s['status'] == 'INCOMPLETE' for s in segment_results)
    all_absent = all(s['status'] == 'ABSENT' for s in segment_results) or len(segment_results) == 0

    # Clock drift check
    has_clock_drift = any(getattr(p, 'has_clock_drift', False) for p in punches)

    # Determine Day Status
    if is_holiday:
        day_status = 'HOLIDAY'
    elif is_rest_day:
        day_status = 'PRESENT' if total_worked > 0 else 'REST_DAY'
    elif all_absent:
        day_status = 'ABSENT'
    elif shift and (total_worked / 60.0) < float(shift.absent_hours):
        day_status = 'ABSENT'
    elif shift and (total_worked / 60.0) < float(shift.half_day_hours):
        day_status = 'HALF_DAY'
    else:
        day_status = 'PRESENT'

    # Overtime Calculation (Suggestion only - requires approval)
    ot_hours = Decimal('0.00')
    ot_text = ''
    ot_status = 'PENDING'
    ot_rate_row = None
    ot_rate_source = ''

    if not has_incomplete and total_worked > 0 and shift:
        if is_rest_day or is_holiday:
            # On weekly off / holidays, all worked minutes qualify for overtime
            raw_extra_mins = total_worked
        elif shift.ot_mode == 'OUTSIDE_SEGMENTS':
            raw_extra_mins = sum(s['outside_minutes'] for s in segment_results)
        else: # BEYOND_TOTAL
            scheduled_total_mins = 0
            for seg in shift.segments.all():
                s_m = seg.start_time.hour * 60 + seg.start_time.minute
                e_m = seg.end_time.hour * 60 + seg.end_time.minute
                if seg.crosses_midnight:
                    e_m += 24 * 60
                scheduled_total_mins += (e_m - s_m)
            raw_extra_mins = max(0, total_worked - scheduled_total_mins)

        # Apply threshold gate
        threshold = shift.ot_after_minutes # default 30
        threshold_mode = getattr(shift, 'ot_threshold_mode', 'ALL_OR_NOTHING')

        if raw_extra_mins < threshold:
            qualifying_mins = 0
        else:
            if threshold_mode == 'DEDUCT_BUFFER':
                qualifying_mins = raw_extra_mins - threshold
            else: # ALL_OR_NOTHING
                qualifying_mins = raw_extra_mins

        # Apply rounding after threshold
        if qualifying_mins > 0:
            rounding = shift.ot_rounding if shift.ot_rounding > 0 else 1
            rounded_mins = int(round(qualifying_mins / rounding) * rounding)
            ot_hours = Decimal(str(round(rounded_mins / 60.0, 2)))
            int_part = int(ot_hours)
            ot_text = f"{int_part} HR" if ot_hours == int_part else f"{ot_hours} HR"
            if is_rest_day:
                ot_text += " (Rest Day)"
            elif is_holiday:
                ot_text += " (Holiday)"

            # Resolve Rate
            rate_val, rate_row, rate_src = resolve_rate(user, target_date, day_type, payroll_settings)
            ot_rate_row = rate_row
            ot_rate_source = rate_src

            if rate_val is None and payroll_settings.ot_rate_mode == 'PER_EMPLOYEE_HOURLY':
                ot_status = 'RATE_MISSING'
            else:
                ot_status = 'PENDING'

    # Formatted display strings
    in_time_disp = ''
    lunch_time_disp = ''
    out_time_disp = ''

    if segment_results:
        in_time_disp = segment_results[0]['in_time']
        if len(segment_results) > 1:
            lunch_time_disp = segment_results[0]['out_time']
            out_time_disp = segment_results[-1]['out_time']
        else:
            out_time_disp = segment_results[0]['out_time']

    staff_name = user.get_full_name() or user.username if user else 'Staff Member'

    return {
        'user': user,
        'staff_name': staff_name,
        'date': target_date,
        'in_time': in_time_disp,
        'lunch_time': lunch_time_disp,
        'out_time': out_time_disp,
        'status': day_status,
        'source': 'BIOMETRIC' if punches else 'MANUAL',
        'shift': shift,
        'shift_id_snapshot': shift.id if shift else None,
        'shift_version_snapshot': shift.version if shift else 1,
        'day_type': day_type,
        'total_worked_minutes': total_worked,
        'total_late_minutes': total_late,
        'total_early_leave_minutes': total_early,
        'overtime_hours': ot_hours,
        'overtime_text': ot_text,
        'ot_status': ot_status,
        'ot_rate_row': ot_rate_row,
        'ot_rate_source': ot_rate_source,
        'has_clock_drift': has_clock_drift,
        'is_off_day': is_rest_day or is_holiday,
        'segments': segment_results
    }

def apply_timesheet_day(user, target_date, punches=None, shift=None, payroll_settings=None, created_by=None):
    """
    Persists timesheet calculation atomically.
    Strictly refuses recalculation if is_locked is True.
    """
    calc = calculate_timesheet_day(user, target_date, punches, shift, payroll_settings)

    timesheet = StaffTimesheet.objects.filter(user=user, date=target_date).first()
    if timesheet and timesheet.is_locked:
        return timesheet, False

    if not timesheet:
        timesheet = StaffTimesheet(
            user=user,
            staff_name=calc['staff_name'],
            date=target_date,
            created_by=created_by
        )

    timesheet.in_time = calc['in_time']
    timesheet.lunch_time = calc['lunch_time']
    timesheet.out_time = calc['out_time']
    timesheet.status = calc['status']
    timesheet.source = calc['source']
    timesheet.shift = calc['shift']
    timesheet.shift_id_snapshot = calc['shift_id_snapshot']
    timesheet.shift_version_snapshot = calc['shift_version_snapshot']
    timesheet.ot_day_type = calc['day_type']
    timesheet.total_worked_minutes = calc['total_worked_minutes']
    timesheet.total_late_minutes = calc['total_late_minutes']
    timesheet.total_early_leave_minutes = calc['total_early_leave_minutes']
    timesheet.overtime_hours = calc['overtime_hours']
    timesheet.overtime_text = calc['overtime_text']
    timesheet.ot_status = calc['ot_status']
    timesheet.ot_rate_row = calc['ot_rate_row']
    timesheet.ot_rate_source = calc['ot_rate_source']
    timesheet.has_clock_drift = calc['has_clock_drift']
    timesheet.is_off_day = calc['is_off_day']
    timesheet.save()

    timesheet.segments.all().delete()
    for seg_data in calc['segments']:
        TimesheetSegment.objects.create(
            timesheet=timesheet,
            order=seg_data['order'],
            shift_segment=seg_data['shift_segment'],
            in_time=seg_data['in_time'],
            out_time=seg_data['out_time'],
            in_punch=seg_data['in_punch'],
            out_punch=seg_data['out_punch'],
            worked_minutes=seg_data['worked_minutes'],
            late_minutes=seg_data['late_minutes'],
            early_leave_minutes=seg_data['early_leave_minutes'],
            status=seg_data['status']
        )

    return timesheet, True
