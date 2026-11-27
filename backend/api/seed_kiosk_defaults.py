import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

import django
django.setup()

import datetime
from api.models import Shift, ShiftSegment, PayrollSettings

def seed_defaults():
    # 1. Payroll Settings
    payroll, created = PayrollSettings.objects.get_or_create(id=1, defaults={
        'ot_multiplier': 1.50,
        'rest_day_multiplier': 1.50,
        'holiday_multiplier': 1.50,
        'hourly_divisor': 240,
        'working_days_per_month': 30,
        'scheduled_hours_per_day': 8.00,
        'wage_basis': 'basic',
        'hours_per_day_source': 'shift',
        'late_deduction_enabled': False,
        'late_deduction_rate': 0.00
    })
    print(f"Payroll Settings: {'Created' if created else 'Already exists'}")

    # 2. Standard Split Shift
    shift, s_created = Shift.objects.get_or_create(code='SPLIT', defaults={
        'name': 'Standard Split Shift',
        'description': 'Office split shift 09:00-14:00 and 17:00-22:00, Friday off',
        'weekly_off': [4], # Friday (0=Mon, 1=Tue, 2=Wed, 3=Thu, 4=Fri, 5=Sat, 6=Sun)
        'grace_in': 15,
        'grace_out': 15,
        'gap_paid': False,
        'ot_mode': 'BEYOND_TOTAL',
        'ot_after_minutes': 30,
        'ot_rounding': 15,
        'half_day_hours': 4.00,
        'absent_hours': 2.00,
        'max_segment_hours': 8.00,
        'is_default': True,
        'is_active': True,
        'version': 1
    })
    print(f"Shift SPLIT: {'Created' if s_created else 'Already exists'}")

    # Segments
    if not shift.segments.exists():
        ShiftSegment.objects.create(
            shift=shift,
            order=1,
            name='Morning Session',
            start_time=datetime.time(9, 0, 0),
            end_time=datetime.time(14, 0, 0),
            crosses_midnight=False,
            tolerance_early_in=90,
            tolerance_late_out=120
        )
        ShiftSegment.objects.create(
            shift=shift,
            order=2,
            name='Evening Session',
            start_time=datetime.time(17, 0, 0),
            end_time=datetime.time(22, 0, 0),
            crosses_midnight=False,
            tolerance_early_in=90,
            tolerance_late_out=180
        )
        print("Created segments for SPLIT shift (09:00-14:00, 17:00-22:00).")
    else:
        print("Shift segments already exist.")

if __name__ == '__main__':
    seed_defaults()
