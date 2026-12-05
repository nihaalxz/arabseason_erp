import os
import sys
import django
from decimal import Decimal

# Setup Django environment
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
django.setup()

from django.contrib.auth import get_user_model
from rest_framework.test import APIRequestFactory, force_authenticate
from api.models import (
    Vendor, PettyCashAccount, CashBookEntry, Expense, VendorPayment, CashBook
)
from api.views import CashBookEntryViewSet
from api.ledger import build_vendor_ledger

User = get_user_model()
factory = APIRequestFactory()

def run_tests():
    print("==================================================")
    print("STARTING VENDOR CASH-OUT & BILLING WORKFLOW TESTS")
    print("==================================================")

    # 1. Setup test user, vendor, petty cash account
    user = User.objects.filter(is_superuser=True).first()
    if not user:
        user = User.objects.create_superuser('testadmin', 'test@test.com', 'pass123')

    vendor, _ = Vendor.objects.get_or_create(
        name="Test Vendor Automation",
        defaults={"company": "Automation Co"}
    )

    pca, _ = PettyCashAccount.objects.get_or_create(
        name="Test PCA Auto",
        defaults={"balance": Decimal('5000.00'), "holder_name": "Test Holder"}
    )
    pca.balance = Decimal('5000.00')
    pca.save()

    viewset = CashBookEntryViewSet.as_view({
        'post': 'create',
        'put': 'update',
        'delete': 'destroy'
    })

    # TEST 1: Unpaid bill (Option A: billed=500, paid=0)
    print("\n--- TEST 1: Unpaid Bill (Option A: billed=500, paid=0) ---")
    pca_bal_before = pca.balance
    data1 = {
        "entry_type": "out",
        "debit_type": "VENDOR",
        "vendor": vendor.id,
        "party_name": vendor.name,
        "billed_amount": "500.00",
        "amount": "0.00",
        "date": "2026-11-19",
        "category": "Raw Materials",
        "payment_mode": "Petty Cash",
        "petty_cash_account": pca.id,
        "remark": "Test Unpaid Bill 500"
    }
    req1 = factory.post('/api/cashbook-entries/', data1, format='json')
    force_authenticate(req1, user=user)
    resp1 = viewset(req1)
    print("Response status:", resp1.status_code)
    print("Response data:", resp1.data)
    assert resp1.status_code == 201, f"Expected 201, got {resp1.status_code}"
    assert resp1.data.get('is_bill_only') is True, "Expected is_bill_only to be True"
    assert resp1.data.get('expense_id') is not None, "Expected expense_id in response"

    # Verify no CashBookEntry created for Option A
    cbe_count = CashBookEntry.objects.filter(remark="Test Unpaid Bill 500").count()
    assert cbe_count == 0, f"Expected 0 CashBookEntry, found {cbe_count}"

    # Verify Expense was created
    exp1 = Expense.objects.filter(id=resp1.data['expense_id']).first()
    assert exp1 is not None, "Expense not found"
    assert exp1.amount == Decimal('500.00'), f"Expected Expense 500.00, got {exp1.amount}"
    assert exp1.type == 'Vendor Bill'

    # Verify PCA balance was NOT changed
    pca.refresh_from_db()
    assert pca.balance == pca_bal_before, f"PCA balance changed: {pca.balance} != {pca_bal_before}"

    # Verify Vendor Ledger
    ledger1 = build_vendor_ledger(vendor.id)
    print("Vendor closing balance after 500 unpaid bill:", ledger1['closing_balance'])
    assert ledger1['closing_balance'] >= 500.00, f"Expected closing balance >= 500, got {ledger1['closing_balance']}"
    print("TEST 1 PASSED: Unpaid bill created Expense only, no CashBookEntry, PCA untouched, ledger due increased.")

    # Cleanup exp1
    exp1.delete()

    # TEST 2: Partial Payment (billed=1000, paid=400)
    print("\n--- TEST 2: Partial Payment (billed=1000, paid=400) ---")
    pca.balance = Decimal('5000.00')
    pca.save()
    pca_bal_before = pca.balance

    data2 = {
        "entry_type": "out",
        "debit_type": "VENDOR",
        "vendor": vendor.id,
        "party_name": vendor.name,
        "billed_amount": "1000.00",
        "amount": "400.00",
        "date": "2026-11-19",
        "category": "Services",
        "payment_mode": "Petty Cash",
        "petty_cash_account": pca.id,
        "remark": "Test Partial Bill 1000 Pay 400"
    }
    req2 = factory.post('/api/cashbook-entries/', data2, format='json')
    force_authenticate(req2, user=user)
    resp2 = viewset(req2)
    print("Response status:", resp2.status_code)
    assert resp2.status_code == 201, f"Expected 201, got {resp2.status_code}"
    entry2_id = resp2.data['id']
    entry2 = CashBookEntry.objects.get(id=entry2_id)

    # Verify linked Expense and VendorPayment
    assert entry2.expense is not None, "Expected linked Expense"
    assert entry2.expense.amount == Decimal('1000.00'), f"Expected Expense 1000, got {entry2.expense.amount}"
    assert entry2.vendor_payment is not None, "Expected linked VendorPayment"
    assert entry2.vendor_payment.amount == Decimal('400.00'), f"Expected VendorPayment 400, got {entry2.vendor_payment.amount}"
    assert entry2.amount == Decimal('400.00'), f"Expected entry amount 400, got {entry2.amount}"

    # Verify PCA balance was deducted by 400
    pca.refresh_from_db()
    assert pca.balance == pca_bal_before - Decimal('400.00'), f"Expected PCA balance 4600, got {pca.balance}"

    # Verify representation returns billed_amount
    assert float(resp2.data['billed_amount']) == 1000.00, f"Expected billed_amount 1000, got {resp2.data['billed_amount']}"
    print("TEST 2 PASSED: Partial payment created Expense 1000, VendorPayment 400, PCA deducted 400.")

    # TEST 3: Edit Entry: Update paid amount from 400 to 0 (converting partial payment to unpaid bill)
    print("\n--- TEST 3: Edit Entry: Update paid amount from 400 to 0 ---")
    data3 = {
        "entry_type": "out",
        "debit_type": "VENDOR",
        "vendor": vendor.id,
        "party_name": vendor.name,
        "billed_amount": "1000.00",
        "amount": "0.00",
        "date": "2026-11-19",
        "category": "Services",
        "payment_mode": "Petty Cash",
        "petty_cash_account": pca.id,
        "remark": "Test Updated to Unpaid Bill"
    }
    req3 = factory.put(f'/api/cashbook-entries/{entry2_id}/', data3, format='json')
    force_authenticate(req3, user=user)
    resp3 = viewset(req3, pk=entry2_id)
    print("Response status:", resp3.status_code)
    assert resp3.status_code == 200, f"Expected 200, got {resp3.status_code}"

    entry2.refresh_from_db()
    assert entry2.amount == Decimal('0.00'), f"Expected entry amount 0.00, got {entry2.amount}"
    assert entry2.expense is not None and entry2.expense.amount == Decimal('1000.00'), "Expense should stay 1000"
    assert entry2.vendor_payment is None, "VendorPayment should be cleaned up when paid=0"

    # Verify PCA balance restored to 5000
    pca.refresh_from_db()
    assert pca.balance == Decimal('5000.00'), f"Expected PCA balance restored to 5000, got {pca.balance}"
    print("TEST 3 PASSED: Editing paid amount to 0 restored PCA balance and cleaned up VendorPayment.")

    # TEST 4: Delete Entry: Cleans up Expense, VendorPayment, and reverses balance
    print("\n--- TEST 4: Delete Entry Cleanup ---")
    exp_to_check = entry2.expense_id
    req4 = factory.delete(f'/api/cashbook-entries/{entry2_id}/')
    force_authenticate(req4, user=user)
    resp4 = viewset(req4, pk=entry2_id)
    print("Response status:", resp4.status_code)
    assert resp4.status_code == 204, f"Expected 204, got {resp4.status_code}"

    # Verify expense is deleted
    assert not Expense.objects.filter(id=exp_to_check).exists(), "Expected linked Expense to be deleted"
    print("TEST 4 PASSED: Deleting entry cleaned up linked Expense.")

    # TEST 5: Pure Settlement (billed=0, paid=250)
    print("\n--- TEST 5: Settlement Only (billed=0, paid=250) ---")
    data5 = {
        "entry_type": "out",
        "debit_type": "VENDOR",
        "vendor": vendor.id,
        "party_name": vendor.name,
        "billed_amount": "0.00",
        "amount": "250.00",
        "date": "2026-11-19",
        "category": "General",
        "payment_mode": "Petty Cash",
        "petty_cash_account": pca.id,
        "remark": "Test Pure Settlement 250"
    }
    req5 = factory.post('/api/cashbook-entries/', data5, format='json')
    force_authenticate(req5, user=user)
    resp5 = viewset(req5)
    assert resp5.status_code == 201
    entry5 = CashBookEntry.objects.get(id=resp5.data['id'])
    assert entry5.expense is None, "Expected no Expense for settlement only"
    assert entry5.vendor_payment is not None and entry5.vendor_payment.amount == Decimal('250.00'), "Expected VendorPayment 250"
    pca.refresh_from_db()
    assert pca.balance == Decimal('4750.00'), f"Expected PCA balance 4750, got {pca.balance}"
    print("TEST 5 PASSED: Settlement only created VendorPayment 250, no Expense, deducted PCA.")

    # Cleanup entry5
    req5_del = factory.delete(f'/api/cashbook-entries/{entry5.id}/')
    force_authenticate(req5_del, user=user)
    viewset(req5_del, pk=entry5.id)

    # TEST 6: Validation: Reject both 0 or negative
    print("\n--- TEST 6: Reject both 0 and negative ---")
    data6_zero = {
        "entry_type": "out",
        "debit_type": "VENDOR",
        "vendor": vendor.id,
        "party_name": vendor.name,
        "billed_amount": "0.00",
        "amount": "0.00",
        "date": "2026-11-19"
    }
    req6_zero = factory.post('/api/cashbook-entries/', data6_zero, format='json')
    force_authenticate(req6_zero, user=user)
    resp6_zero = viewset(req6_zero)
    print("Response for both 0:", resp6_zero.status_code, resp6_zero.data)
    assert resp6_zero.status_code == 400, "Expected 400 for both 0"

    data6_neg = {
        "entry_type": "out",
        "debit_type": "VENDOR",
        "vendor": vendor.id,
        "party_name": vendor.name,
        "billed_amount": "-50.00",
        "amount": "100.00",
        "date": "2026-11-19"
    }
    req6_neg = factory.post('/api/cashbook-entries/', data6_neg, format='json')
    force_authenticate(req6_neg, user=user)
    resp6_neg = viewset(req6_neg)
    print("Response for negative billed:", resp6_neg.status_code, resp6_neg.data)
    assert resp6_neg.status_code == 400, "Expected 400 for negative billed"
    print("TEST 6 PASSED: Both 0 and negative amounts cleanly rejected with HTTP 400.")

    # TEST 7: Overdraft check (only applies when amount > 0)
    print("\n--- TEST 7: Overdraft check ---")
    pca.balance = Decimal('100.00')
    pca.save()

    # Billed 1000, paid 0 on an account with 100 -> should SUCCEED (no money leaving)
    data7_unpaid = {
        "entry_type": "out",
        "debit_type": "VENDOR",
        "vendor": vendor.id,
        "party_name": vendor.name,
        "billed_amount": "1000.00",
        "amount": "0.00",
        "date": "2026-11-19",
        "category": "Services",
        "payment_mode": "Petty Cash",
        "petty_cash_account": pca.id
    }
    req7_unpaid = factory.post('/api/cashbook-entries/', data7_unpaid, format='json')
    force_authenticate(req7_unpaid, user=user)
    resp7_unpaid = viewset(req7_unpaid)
    assert resp7_unpaid.status_code == 201, f"Expected 201 for unpaid bill with low PCA balance, got {resp7_unpaid.status_code}"
    # Cleanup expense created
    Expense.objects.filter(id=resp7_unpaid.data['expense_id']).delete()

    # Billed 1000, paid 500 on an account with 100 -> should FAIL with 400
    data7_overdraft = {
        "entry_type": "out",
        "debit_type": "VENDOR",
        "vendor": vendor.id,
        "party_name": vendor.name,
        "billed_amount": "1000.00",
        "amount": "500.00",
        "date": "2026-11-19",
        "category": "Services",
        "payment_mode": "Petty Cash",
        "petty_cash_account": pca.id
    }
    req7_overdraft = factory.post('/api/cashbook-entries/', data7_overdraft, format='json')
    force_authenticate(req7_overdraft, user=user)
    resp7_overdraft = viewset(req7_overdraft)
    print("Response for overdraft:", resp7_overdraft.status_code, resp7_overdraft.data)
    assert resp7_overdraft.status_code == 400, "Expected 400 for overdraft"
    print("TEST 7 PASSED: Overdraft check selectively guards paid > 0 and allows unpaid bills.")

    # TEST 8: Overpayment (billed=200, paid=350 -> Allowed, advance credit)
    print("\n--- TEST 8: Overpayment (billed=200, paid=350) ---")
    pca.balance = Decimal('5000.00')
    pca.save()
    data8 = {
        "entry_type": "out",
        "debit_type": "VENDOR",
        "vendor": vendor.id,
        "party_name": vendor.name,
        "billed_amount": "200.00",
        "amount": "350.00",
        "date": "2026-11-19",
        "category": "Raw Materials",
        "payment_mode": "Petty Cash",
        "petty_cash_account": pca.id,
        "remark": "Test Overpayment 350 on 200"
    }
    req8 = factory.post('/api/cashbook-entries/', data8, format='json')
    force_authenticate(req8, user=user)
    resp8 = viewset(req8)
    assert resp8.status_code == 201, f"Expected 201 for overpayment, got {resp8.status_code}"
    entry8 = CashBookEntry.objects.get(id=resp8.data['id'])
    assert entry8.expense.amount == Decimal('200.00')
    assert entry8.vendor_payment.amount == Decimal('350.00')
    pca.refresh_from_db()
    assert pca.balance == Decimal('4650.00')
    # Cleanup
    req8_del = factory.delete(f'/api/cashbook-entries/{entry8.id}/')
    force_authenticate(req8_del, user=user)
    viewset(req8_del, pk=entry8.id)
    print("TEST 8 PASSED: Overpayment allowed, created Expense 200 and VendorPayment 350.")

    # TEST 9: Personal Cashbook (cashbook_id set)
    print("\n--- TEST 9: Personal Cashbook (cashbook_id set) ---")
    book, _ = CashBook.objects.get_or_create(name="Personal Test Book", defaults={"created_by": user})
    pca.balance = Decimal('5000.00')
    pca.save()
    data9 = {
        "cashbook": book.id,
        "entry_type": "out",
        "debit_type": "VENDOR",
        "vendor": vendor.id,
        "party_name": vendor.name,
        "billed_amount": "800.00",
        "amount": "300.00",
        "date": "2026-11-19",
        "category": "Supplies",
        "payment_mode": "Petty Cash",
        "petty_cash_account": pca.id,
        "remark": "Test Personal Book Entry"
    }
    req9 = factory.post('/api/cashbook-entries/', data9, format='json')
    force_authenticate(req9, user=user)
    resp9 = viewset(req9)
    assert resp9.status_code == 201, f"Expected 201, got {resp9.status_code}"
    entry9 = CashBookEntry.objects.get(id=resp9.data['id'])
    assert entry9.cashbook_id == book.id
    assert entry9.expense.amount == Decimal('800.00')
    assert entry9.vendor_payment.amount == Decimal('300.00')
    # Cleanup
    req9_del = factory.delete(f'/api/cashbook-entries/{entry9.id}/')
    force_authenticate(req9_del, user=user)
    viewset(req9_del, pk=entry9.id)
    book.delete()
    print("TEST 9 PASSED: Personal cashbook entry created Expense and VendorPayment with correct book FK.")

    # Cleanup test objects
    vendor.delete()
    pca.delete()

    print("\n==================================================")
    print("ALL 9 AUTOMATED VENDOR BILLING TESTS PASSED!")
    print("==================================================")

if __name__ == '__main__':
    run_tests()
