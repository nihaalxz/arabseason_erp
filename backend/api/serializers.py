from rest_framework import serializers
from .models import (
    Customer, Vendor, JobOrder, PendingJobOrder, CustomerPayment, VendorPayment, Expense, 
    Labour, PaymentRequest, ExpenseCategory, ExpenseType, SiteSettings,
    PlanningTool, PlanningWorker, ProjectPlan, SalaryPayment,
    CashBook, CashBookEntry, StaffTimesheet, BankAccount, PettyCashAccount,
    Invoice, InvoiceItem, CustomFormField,
    MaterialCategory, Material, Estimation, EstimationItem,
    Quotation, QuotationItem, CreditNote, CreditNoteItem, DeliveryNote, DeliveryNoteItem,
    Notification, RecycleBinItem, Enquiry, EnquiryFollowUp, Salesperson,
    LabourPriceQuote, VendorPriceQuote, CustomerWorkRecord,
    Shift, ShiftSegment, ShiftAssignment, ShiftOverride, Holiday, PayrollSettings,
    EmployeeOTRate, StaffPunch, TimesheetSegment, KioskHeartbeat, BiometricEnrollment, AuditLog
)
from decimal import Decimal
from django.db import models
from django.db.models import Sum, Q, Count, DecimalField
from django.db.models.functions import Coalesce
from django.contrib.auth import get_user_model

from django.utils import timezone
User = get_user_model()

class CustomerSerializer(serializers.ModelSerializer):
    name = serializers.CharField(required=True, allow_blank=False)
    company_name = serializers.CharField(required=False, allow_blank=True, allow_null=True, default='')
    phone = serializers.CharField(required=False, allow_blank=True, allow_null=True, default='')
    email = serializers.CharField(required=False, allow_blank=True, allow_null=True, default='')
    address = serializers.CharField(required=False, allow_blank=True, allow_null=True, default='')
    payable_amount = serializers.DecimalField(max_digits=12, decimal_places=2, required=False, allow_null=True, default=Decimal('0.00'))
    custom_fields = serializers.JSONField(required=False, allow_null=True, default=dict)
    salesperson_name = serializers.ReadOnlyField(source='salesperson.name')
    salesperson_detail = serializers.SerializerMethodField()
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    total_billed = serializers.FloatField(read_only=True, default=0.0)
    paid_amount = serializers.FloatField(read_only=True, default=0.0)
    pending_balance = serializers.SerializerMethodField()
    # 4.3 — Cumulative credit fields across all jobs
    outstanding_balance = serializers.SerializerMethodField()
    advance_paid = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = '__all__'
        read_only_fields = ['created_by']
        extra_kwargs = {
            'company_name': {'required': False, 'allow_blank': True, 'allow_null': True},
            'phone': {'required': False, 'allow_blank': True, 'allow_null': True},
            'email': {'required': False, 'allow_blank': True, 'allow_null': True},
            'address': {'required': False, 'allow_blank': True, 'allow_null': True},
            'tax_number': {'required': False, 'allow_blank': True, 'allow_null': True},
            'payable_amount': {'required': False, 'allow_null': True},
            'custom_fields': {'required': False, 'allow_null': True},
            'salesperson': {'required': False, 'allow_null': True},
        }

    def get_salesperson_detail(self, obj):
        if obj.salesperson_id and obj.salesperson:
            return {
                'id': obj.salesperson.id,
                'name': obj.salesperson.name,
                'phone': obj.salesperson.phone,
                'email': obj.salesperson.email,
            }
        return None

    def get_pending_balance(self, obj):
        tb = getattr(obj, 'total_billed', None)
        pa = getattr(obj, 'paid_amount', None)
        if tb is not None and pa is not None:
            return max(0.0, round(float(tb) - max(0.0, float(pa)), 2))
        job_billed = sum(float(j.total_amount or 0) for j in obj.job_orders.all() if j.status != 'Cancelled')
        inv_billed = sum(float(i.total_amount or 0) for i in obj.invoices.all() if not i.job_order_id and i.status not in ['Draft', 'Cancelled'])
        cn_credited = sum(float(c.total_amount or 0) for c in obj.credit_notes.all() if c.status not in ['Draft', 'Cancelled'])
        billed = max(0.0, job_billed + inv_billed - cn_credited)
        paid = sum(float(p.amount or 0) for p in obj.payments.all() if getattr(p, 'payment_type', None) not in ['refund', 'credit_note'])
        return max(0.0, round(billed - paid, 2))

    def get_outstanding_balance(self, obj):
        """True outstanding across ALL job orders and invoices minus credit notes and payments."""
        return self.get_pending_balance(obj)

    def get_advance_paid(self, obj):
        """Sum of payments classified as 'advance' across all jobs."""
        adv = getattr(obj, 'advance_paid', None)
        if adv is not None:
            return round(float(adv), 2)
        return sum(
            float(p.amount) for p in obj.payments.all()
            if getattr(p, 'payment_type', 'installment') == 'advance'
        )

    def to_internal_value(self, data):
        if isinstance(data, dict):
            data = data.copy()
            if 'company' in data and not data.get('company_name'):
                data['company_name'] = data['company']
        return super().to_internal_value(data)

    def validate(self, attrs):
        if 'company_name' in attrs and attrs['company_name'] is None:
            attrs['company_name'] = ''
        if 'phone' in attrs:
            if attrs['phone'] is None:
                attrs['phone'] = ''
            else:
                attrs['phone'] = str(attrs['phone']).strip()[:25]
        if 'email' in attrs and attrs['email'] is None:
            attrs['email'] = ''
        if 'address' in attrs and attrs['address'] is None:
            attrs['address'] = ''
        if 'tax_number' in attrs:
            attrs['tax_number'] = str(attrs['tax_number']).strip() if attrs['tax_number'] else ''
        if 'payable_amount' in attrs and (attrs['payable_amount'] is None or attrs['payable_amount'] == ''):
            attrs['payable_amount'] = Decimal('0.00')
        if 'custom_fields' in attrs and attrs['custom_fields'] is None:
            attrs['custom_fields'] = {}
        return super().validate(attrs)

    def update(self, instance, validated_data):
        if 'payable_amount' in validated_data:
            new_payable = float(validated_data['payable_amount'] or 0)
            refund_sum = sum(float(p.amount) for p in instance.payments.all() if getattr(p, 'payment_type', None) == 'refund')
            # The user specifies the remaining payable balance they owe to the customer
            # Since remaining_payable = instance.payable_amount - refund_sum,
            # store new_payable + refund_sum so remaining_payable accurately becomes new_payable
            validated_data['payable_amount'] = Decimal(str(round(new_payable + refund_sum, 2)))
        return super().update(instance, validated_data)

    def to_representation(self, instance):
        ret = super().to_representation(instance)
        ret['company'] = ret.get('company_name') or ''
        # Use prefetched credit_notes in Python memory without firing new SQL query
        cn_credited = sum(float(c.total_amount or 0) for c in instance.credit_notes.all() if c.status not in ['Draft', 'Cancelled'])
        
        # 1. Total Billed
        tb = getattr(instance, 'total_billed', None)
        if tb is None:
            job_billed = sum(float(j.total_amount or 0) for j in instance.job_orders.all() if j.status != 'Cancelled')
            inv_billed = sum(float(i.total_amount or 0) for i in instance.invoices.all() if not i.job_order_id and i.status not in ['Draft', 'Cancelled'])
            tb = job_billed + inv_billed - cn_credited
        tb_val = max(0.0, round(float(tb), 2))
        ret['total_billed'] = tb_val
        ret['credit_notes_total'] = round(float(cn_credited), 2)

        # 2. Cash Collected (Positive Inflow from Customer)
        pa = getattr(instance, 'paid_amount', None)
        if pa is None:
            pa = sum(float(p.amount or 0) for p in instance.payments.all() if getattr(p, 'payment_type', None) not in ['refund', 'credit_note'])
        pa_val = max(0.0, round(float(pa), 2))
        ret['paid_amount'] = pa_val

        # 3. Credit Due (Customer Debt to Company)
        credit_due = max(0.0, round(tb_val - pa_val, 2))
        ret['pending_balance'] = credit_due
        ret['outstanding_balance'] = credit_due
        ret['credit_due'] = credit_due

        # 4. Total Cashed Out / Refunds Paid to Customer
        refund_sum = sum(float(p.amount or 0) for p in instance.payments.all() if getattr(p, 'payment_type', None) == 'refund')
        ret['total_cashed_out'] = round(refund_sum, 2)

        # 5. Customer Payable (Company Debt / Credit owed to Customer)
        base_payable = float(instance.payable_amount or 0)
        customer_overpayment = max(0.0, round(pa_val - tb_val, 2))
        remaining_payable = max(0.0, round(base_payable - refund_sum, 2))

        ret['payable_amount'] = round(base_payable, 2)
        ret['remaining_payable'] = remaining_payable
        ret['customer_overpayment'] = customer_overpayment
        return ret

class VendorSerializer(serializers.ModelSerializer):
    name = serializers.CharField(required=True, allow_blank=False)
    company = serializers.CharField(required=False, allow_blank=True, allow_null=True, default='')
    phone = serializers.CharField(required=False, allow_blank=True, allow_null=True, default='')
    email = serializers.CharField(required=False, allow_blank=True, allow_null=True, default='')
    address = serializers.CharField(required=False, allow_blank=True, allow_null=True, default='')
    business_group = serializers.CharField(required=False, allow_blank=True, allow_null=True, default='General')
    opening_balance = serializers.DecimalField(max_digits=12, decimal_places=2, required=False, allow_null=True, default=Decimal('0.00'))
    created_by_name = serializers.ReadOnlyField(source='created_by.username')

    class Meta:
        model = Vendor
        fields = '__all__'
        read_only_fields = ['created_by']
        extra_kwargs = {
            'company': {'required': False, 'allow_blank': True, 'allow_null': True},
            'phone': {'required': False, 'allow_blank': True, 'allow_null': True},
            'email': {'required': False, 'allow_blank': True, 'allow_null': True},
            'address': {'required': False, 'allow_blank': True, 'allow_null': True},
            'tax_number': {'required': False, 'allow_blank': True, 'allow_null': True},
            'business_group': {'required': False, 'allow_blank': True, 'allow_null': True},
            'opening_balance': {'required': False, 'allow_null': True},
        }

    def validate(self, attrs):
        if 'company' in attrs and attrs['company'] is None:
            attrs['company'] = ''
        if 'phone' in attrs:
            if attrs['phone'] is None:
                attrs['phone'] = ''
            else:
                attrs['phone'] = str(attrs['phone']).strip()[:25]
        if 'email' in attrs and attrs['email'] is None:
            attrs['email'] = ''
        if 'address' in attrs and attrs['address'] is None:
            attrs['address'] = ''
        if 'tax_number' in attrs:
            attrs['tax_number'] = str(attrs['tax_number']).strip() if attrs['tax_number'] else ''
        if 'business_group' in attrs and (attrs['business_group'] is None or attrs['business_group'] == ''):
            attrs['business_group'] = 'General'
        if 'opening_balance' in attrs and (attrs['opening_balance'] is None or attrs['opening_balance'] == ''):
            attrs['opening_balance'] = Decimal('0.00')
        return super().validate(attrs)

    def to_representation(self, instance):
        ret = super().to_representation(instance)
        lab_sum = sum(float(l.payment_amount or 0) for l in instance.labours.all())
        ob = float(instance.opening_balance or 0)

        # Assigned job orders billed (in-memory lookup over prefetched job_orders)
        job_orders = [j for j in instance.job_orders.all() if j.status != 'Cancelled']
        assigned_job_ids = set()
        job_assigned_sum = 0.0
        for j in job_orders:
            assigned_job_ids.add(j.id)
            j_amt = float(j.total_amount or 0)
            j_exps = sum(float(e.amount or 0) for e in j.expenses.all() if e.vendor_id == instance.id)
            job_assigned_sum += j_amt + j_exps

        # Expenses not tied to any assigned job order
        other_exp_sum = sum(float(e.amount or 0) for e in instance.expenses.all() if e.job_order_id not in assigned_job_ids)

        total_billed = round(job_assigned_sum + other_exp_sum + lab_sum + ob, 2)
        ret['total_billed'] = total_billed

        paid_sum = sum(float(p.amount or 0) for p in instance.payments.all())
        ret['paid_amount'] = round(paid_sum, 2)

        pending = round(total_billed - paid_sum, 2)
        ret['pending_balance'] = pending
        ret['outstanding_balance'] = pending
        ret['payable_amount'] = pending
        ret['remaining_payable'] = pending
        return ret

class JobOrderLookupSerializer(serializers.ModelSerializer):
    paid_amount = serializers.SerializerMethodField()
    balance = serializers.SerializerMethodField()
    due_amount = serializers.SerializerMethodField()

    class Meta:
        model = JobOrder
        fields = ['id', 'order_id', 'title', 'total_amount', 'customer', 'vendor', 'created_by_staff', 'payment_collected_by', 'paid_amount', 'balance', 'due_amount']

    def get_paid_amount(self, obj):
        payments = getattr(obj, 'customer_payments', None)
        if payments is not None:
            return sum(float(p.amount) for p in payments.all())
        return sum(float(p.amount) for p in obj.customer_payments.all())

    def get_balance(self, obj):
        paid = self.get_paid_amount(obj)
        return max(0.0, float(obj.total_amount or 0) - paid)

    def get_due_amount(self, obj):
        return self.get_balance(obj)

class SalespersonSerializer(serializers.ModelSerializer):
    customers_count = serializers.SerializerMethodField()
    enquiries_count = serializers.SerializerMethodField()
    job_orders_count = serializers.SerializerMethodField()
    total_sales = serializers.SerializerMethodField()
    paid_amount = serializers.SerializerMethodField()
    pending_balance = serializers.SerializerMethodField()
    commission_earned = serializers.SerializerMethodField()

    class Meta:
        model = Salesperson
        fields = '__all__'

    def get_customers_count(self, obj):
        return len(obj.customers.all())

    def get_enquiries_count(self, obj):
        return len(obj.enquiries.all())

    def _active_jobs(self, obj):
        return [j for j in obj.job_orders.all() if j.status != 'Cancelled']

    def get_job_orders_count(self, obj):
        return len(self._active_jobs(obj))

    def get_total_sales(self, obj):
        total = sum(float(j.total_amount or 0) for j in self._active_jobs(obj))
        return round(total, 2)

    def get_paid_amount(self, obj):
        paid = sum(sum(float(p.amount or 0) for p in j.customer_payments.all()) for j in self._active_jobs(obj))
        return round(paid, 2)

    def get_pending_balance(self, obj):
        total = self.get_total_sales(obj)
        paid = self.get_paid_amount(obj)
        return round(max(0.0, total - paid), 2)

    def get_commission_earned(self, obj):
        rate = float(obj.commission_rate or 0)
        if rate <= 0:
            return 0.0
        total = self.get_total_sales(obj)
        return round(total * (rate / 100.0), 2)

class PendingJobOrderSerializer(serializers.ModelSerializer):
    customer_name = serializers.ReadOnlyField(source='customer.name')
    customer_phone = serializers.ReadOnlyField(source='customer.phone')
    customer_email = serializers.ReadOnlyField(source='customer.email')
    vendor_name = serializers.ReadOnlyField(source='vendor.name')
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    converted_job_order_id = serializers.ReadOnlyField(source='converted_job.order_id')
    converted_job_title = serializers.ReadOnlyField(source='converted_job.title')
    salesperson_detail = serializers.SerializerMethodField()

    class Meta:
        model = PendingJobOrder
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'updated_at']
        extra_kwargs = {
            'customer': {'required': False, 'allow_null': True},
            'vendor': {'required': False, 'allow_null': True},
            'salesperson': {'required': False, 'allow_null': True},
        }

class JobOrderSerializer(serializers.ModelSerializer):
    customer_name = serializers.ReadOnlyField(source='customer.name')
    vendor_name = serializers.ReadOnlyField(source='vendor.name')
    salesperson_detail = serializers.SerializerMethodField()
    created_by_name = serializers.SerializerMethodField()
    assigned_to_name = serializers.SerializerMethodField()
    assigned_by_name = serializers.SerializerMethodField()
    cancellation_requested_by_name = serializers.SerializerMethodField()
    requires_cancellation_approval = serializers.SerializerMethodField()
    can_respond_cancellation = serializers.SerializerMethodField()
    paid_amount = serializers.SerializerMethodField()
    balance = serializers.SerializerMethodField()
    due_amount = serializers.SerializerMethodField()
    payment_status = serializers.SerializerMethodField()
    # 4.3 — Credit tracking computed fields
    outstanding_balance = serializers.SerializerMethodField()
    grand_total = serializers.SerializerMethodField()
    payment_type_display = serializers.ReadOnlyField(source='get_payment_type_display')
    payment_history = serializers.SerializerMethodField()
    purchase_expenses = serializers.SerializerMethodField()
    vendor_labor_costs = serializers.SerializerMethodField()
    total_cost = serializers.SerializerMethodField()
    gross_margin = serializers.SerializerMethodField()
    margin_percentage = serializers.SerializerMethodField()
    linked_project = serializers.SerializerMethodField()
    cancelled_advance_retained = serializers.SerializerMethodField()
    advance_payment_source = serializers.SerializerMethodField()
    edit_count = serializers.SerializerMethodField()
    is_edited = serializers.SerializerMethodField()
    total_amount = serializers.DecimalField(max_digits=12, decimal_places=2, required=False, default=Decimal('0.00'))

    class Meta:
        model = JobOrder
        fields = '__all__'
        read_only_fields = ['created_by']

    def validate(self, attrs):
        # On Job Order creation, assign to admin is mandatory
        if not self.instance:
            assigned_to = attrs.get('assigned_to') or self.initial_data.get('assigned_to') or self.initial_data.get('assigned_to_id')
            request = self.context.get('request')
            if not assigned_to:
                if request and request.user and request.user.is_authenticated and (request.user.is_superuser or getattr(request.user, 'role', '') == 'Admin'):
                    pass
                else:
                    raise serializers.ValidationError({"assigned_to": "Assign to Admin is mandatory. Please select an administrator."})

        # Advance amount validations
        adv_input = attrs.get('advance_amount') if 'advance_amount' in attrs else self.initial_data.get('advance_amount')
        if adv_input is not None and adv_input != '':
            try:
                adv_val = Decimal(str(adv_input))
                if adv_val < Decimal('0.00'):
                    raise serializers.ValidationError({"advance_amount": "Advance amount cannot be negative."})
            except (ValueError, TypeError):
                raise serializers.ValidationError({"advance_amount": "Invalid advance amount format."})

        # advance <= total_amount only when either value is being changed
        is_changing_adv = ('advance_amount' in attrs) or ('advance_amount' in self.initial_data)
        is_changing_tot = ('total_amount' in attrs) or ('total_amount' in self.initial_data)

        if is_changing_adv or is_changing_tot:
            eff_adv = attrs.get('advance_amount')
            if eff_adv is None:
                eff_adv = self.instance.advance_amount if self.instance else Decimal('0.00')
            eff_adv = Decimal(str(eff_adv or 0))

            eff_tot = attrs.get('total_amount')
            if eff_tot is None:
                eff_tot = self.instance.total_amount if self.instance else Decimal('0.00')
            eff_tot = Decimal(str(eff_tot or 0))

            if eff_adv > eff_tot:
                raise serializers.ValidationError({"advance_amount": "Advance amount cannot exceed total amount."})

        # Require destination account only when advance is new or its amount/account is changing
        account_fields = ['bank_account', 'bank_account_id', 'petty_cash_account', 'petty_cash_account_id']
        bank_id = self.initial_data.get('bank_account') or self.initial_data.get('bank_account_id')
        pca_id = self.initial_data.get('petty_cash_account') or self.initial_data.get('petty_cash_account_id')
        has_account_input = bool(bank_id or pca_id)

        if not self.instance:
            adv_val = Decimal(str(attrs.get('advance_amount', 0) or 0))
            if adv_val > Decimal('0.00') and not has_account_input:
                raise serializers.ValidationError({"payment_source": "Please select a bank account or petty cash account for receiving the advance payment."})
            attrs['payment_type'] = 'advance' if adv_val > Decimal('0.00') else 'full'
        else:
            old_adv = Decimal(str(self.instance.advance_amount or 0))
            adv_changed = ('advance_amount' in self.initial_data) and (Decimal(str(self.initial_data.get('advance_amount') or 0)) != old_adv)
            acc_changed = any(k in self.initial_data for k in account_fields)
            new_adv = Decimal(str(self.initial_data.get('advance_amount') if 'advance_amount' in self.initial_data else old_adv))

            if new_adv > Decimal('0.00') and (adv_changed or acc_changed):
                if not has_account_input:
                    adv_pmt = self.instance.customer_payments.filter(payment_type='advance').first()
                    existing_cb = adv_pmt.cashbook_entries.first() if adv_pmt else None
                    has_existing_acc = bool(existing_cb and (existing_cb.bank_account_id or existing_cb.petty_cash_account_id))
                    if not has_existing_acc:
                        raise serializers.ValidationError({"payment_source": "Please select a bank account or petty cash account for receiving the advance payment."})

            if 'advance_amount' in self.initial_data:
                if new_adv != old_adv:
                    attrs['payment_type'] = 'advance' if new_adv > Decimal('0.00') else 'full'

        return super().validate(attrs)

    def get_fields(self):
        fields = super().get_fields()
        if self._is_list_view():
            fields.pop('attachment', None)
        return fields

    def get_salesperson_detail(self, obj):
        sp = getattr(obj, 'salesperson', None)
        if not sp:
            return None
        if self._is_list_view():
            return {
                'id': sp.id,
                'name': sp.name,
                'phone': sp.phone,
                'email': sp.email,
            }
        return SalespersonSerializer(sp, context=self.context).data

    def _is_list_view(self):
        request = self.context.get('request')
        return request is not None and request.parser_context.get('kwargs', {}).get('pk') is None

    def get_advance_payment_source(self, obj):
        if self._is_list_view():
            return None
        payments = getattr(obj, 'customer_payments', None)
        payment_list = payments.all() if payments is not None else obj.customer_payments.all()
        adv_payment = None
        for p in payment_list:
            if getattr(p, 'payment_type', None) == 'advance':
                adv_payment = p
                break
        if not adv_payment:
            return None

        cbs = getattr(adv_payment, 'cashbook_entries', None)
        cb_list = cbs.all() if cbs is not None else adv_payment.cashbook_entries.all()
        cb = cb_list[0] if cb_list else None
        if not cb:
            return None

        if cb.bank_account:
            return {
                'account_type': 'bank',
                'account_id': cb.bank_account.id,
                'account_name': cb.bank_account.bank_name or cb.bank_account_name or '',
                'payment_mode': cb.payment_mode or 'Bank Transfer'
            }
        elif cb.petty_cash_account:
            return {
                'account_type': 'petty_cash',
                'account_id': cb.petty_cash_account.id,
                'account_name': cb.petty_cash_account.name or cb.petty_cash_account_name or '',
                'payment_mode': cb.payment_mode or 'Petty Cash'
            }
        return {
            'account_type': None,
            'account_id': None,
            'account_name': cb.bank_account_name or cb.petty_cash_account_name or '',
            'payment_mode': cb.payment_mode or 'Cash'
        }

    def get_created_by_name(self, obj):
        if obj.created_by_staff:
            return obj.created_by_staff
        if obj.created_by:
            full = f"{obj.created_by.first_name} {obj.created_by.last_name}".strip()
            return full or obj.created_by.username
        return 'System'

    def get_assigned_to_name(self, obj):
        if obj.assigned_to:
            full = f"{obj.assigned_to.first_name} {obj.assigned_to.last_name}".strip()
            return full or obj.assigned_to.username
        return None

    def get_assigned_by_name(self, obj):
        if obj.original_creator_name:
            return obj.original_creator_name
        if obj.assigned_by:
            full = f"{obj.assigned_by.first_name} {obj.assigned_by.last_name}".strip()
            return full or obj.assigned_by.username
        return None

    def get_cancellation_requested_by_name(self, obj):
        if obj.cancellation_requested_by:
            full = f"{obj.cancellation_requested_by.first_name} {obj.cancellation_requested_by.last_name}".strip()
            return full or obj.cancellation_requested_by.username
        return None

    def get_requires_cancellation_approval(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if not obj.assigned_by_id or not user or not user.is_authenticated:
            return False
        return obj.assigned_by_id != user.id

    def get_can_respond_cancellation(self, obj):
        request = self.context.get('request')
        user = getattr(request, 'user', None) if request else None
        if obj.cancellation_status != 'pending' or not obj.assigned_by_id or not user or not user.is_authenticated:
            return False
        return obj.assigned_by_id == user.id

    def validate_order_id(self, value):
        if value and value.strip() and value.strip() != '#AS':
            val = value.strip()
            qs = JobOrder.objects.filter(order_id__iexact=val)
            if self.instance:
                qs = qs.exclude(id=self.instance.id)
            if qs.exists():
                # If creating and duplicate is encountered (e.g. concurrent creation with auto-generated ID),
                # auto-generate the next unique sequential order ID
                if not self.instance:
                    import re
                    prefix = "JOB"
                    nums = []
                    for j in JobOrder.objects.all():
                        m = re.search(r'\d+', j.order_id or '')
                        if m:
                            try:
                                nums.append(int(m.group()))
                            except ValueError:
                                pass
                    seq = max(nums) + 1 if nums else 1
                    return f"{prefix}{seq:04d}"
                raise serializers.ValidationError(f"Contract ID '{val}' is already in use by another Job Order. Contract IDs must be unique.")
            return val
        return value

    def get_paid_amount(self, obj):
        # Optimized to use prefetched data if available
        payments = getattr(obj, 'customer_payments', None)
        if payments is not None:
            # If using prefetch_related, this is much faster
            pay_in = sum(float(p.amount) for p in payments.all() if getattr(p, 'payment_type', None) != 'refund')
            pay_refund = sum(float(p.amount) for p in payments.all() if getattr(p, 'payment_type', None) == 'refund')
            return max(0.0, pay_in - pay_refund)
        pay_in = sum(float(p.amount) for p in obj.customer_payments.all() if getattr(p, 'payment_type', None) != 'refund')
        pay_refund = sum(float(p.amount) for p in obj.customer_payments.all() if getattr(p, 'payment_type', None) == 'refund')
        return max(0.0, pay_in - pay_refund)

    def get_balance(self, obj):
        """Balance remaining on THIS job order only (job total - payments on this job)."""
        if obj.status == 'Cancelled':
            return 0.0
        paid = self.get_paid_amount(obj)
        return max(0.0, float(obj.total_amount or 0) - paid)

    def get_due_amount(self, obj):
        return self.get_balance(obj)

    def get_cancelled_advance_retained(self, obj):
        if obj.status == 'Cancelled':
            return self.get_paid_amount(obj)
        return 0.0

    def get_payment_status(self, obj):
        if obj.status == 'Cancelled':
            paid = self.get_paid_amount(obj)
            return 'credit_retained' if paid > 0 else 'cancelled'
        due = self.get_due_amount(obj)
        paid = self.get_paid_amount(obj)
        total = float(obj.total_amount or 0)
        if total > 0 and due <= 0.01:
            return 'paid'
        elif paid > 0:
            return 'partially_paid'
        return 'unpaid'

    def get_outstanding_balance(self, obj):
        """True outstanding = prior carried balance + this job's remaining balance."""
        balance_this_job = self.get_balance(obj)
        return round(float(obj.prior_balance or 0) + balance_this_job, 2)

    def get_grand_total(self, obj):
        """Grand total customer owes = prior balance + this job's total."""
        if obj.status == 'Cancelled':
            return round(float(obj.prior_balance or 0), 2)
        return round(float(obj.prior_balance or 0) + float(obj.total_amount or 0), 2)

    def get_payment_history(self, obj):
        if self._is_list_view():
            return []
        payments = list(obj.customer_payments.all())[:10]
        return [
            {
                "id": p.id,
                "amount": p.amount,
                "date": p.payment_date,
                "notes": p.notes
            } for p in payments
        ]

    def get_purchase_expenses(self, obj):
        if self._is_list_view():
            return 0.0
        if hasattr(obj, '_cached_purchase_expenses'):
            return obj._cached_purchase_expenses
        expenses = getattr(obj, '_prefetched_objects_cache', {}).get('expenses', None)
        if expenses is None:
            expenses = list(obj.expenses.all())
        purchase_cats = ['purchase', 'material', 'project material', 'raw material', 'supplies']
        purchase_sum = sum(
            float(e.amount) for e in expenses 
            if (e.category and e.category.strip().lower() in purchase_cats) or 
               (e.type and e.type.strip().lower() in purchase_cats) or 
               not (e.category and e.category.strip().lower() in ['labor', 'labour', 'vendor', 'subcontractor'])
        )
        res = round(purchase_sum, 2)
        obj._cached_purchase_expenses = res
        return res

    def get_vendor_labor_costs(self, obj):
        if self._is_list_view():
            return 0.0
        if hasattr(obj, '_cached_vendor_labor_costs'):
            return obj._cached_vendor_labor_costs
        labours = getattr(obj, '_prefetched_objects_cache', {}).get('labours', None)
        if labours is None:
            labours = list(obj.labours.all())
        labour_costs = sum(float(l.payment_amount) for l in labours)

        expenses = getattr(obj, '_prefetched_objects_cache', {}).get('expenses', None)
        if expenses is None:
            expenses = list(obj.expenses.all())
        labor_expenses = sum(
            float(e.amount) for e in expenses
            if (e.category and e.category.strip().lower() in ['labor', 'labour', 'vendor', 'subcontractor']) or 
               (e.type and e.type.strip().lower() in ['labor', 'labour', 'vendor', 'subcontractor'])
        )

        vendor_payments = getattr(obj, '_prefetched_objects_cache', {}).get('vendor_payments', None)
        if vendor_payments is None:
            vendor_payments = list(obj.vendor_payments.all())
        vp_sum = sum(float(vp.amount) for vp in vendor_payments)
        uncovered_vp = max(0.0, vp_sum - labor_expenses)
        res = round(labor_expenses + labour_costs + uncovered_vp, 2)
        obj._cached_vendor_labor_costs = res
        return res

    def get_total_cost(self, obj):
        if self._is_list_view():
            return 0.0
        if hasattr(obj, '_cached_total_cost'):
            return obj._cached_total_cost
        val = round(self.get_purchase_expenses(obj) + self.get_vendor_labor_costs(obj), 2)
        obj._cached_total_cost = val
        return val

    def get_gross_margin(self, obj):
        if self._is_list_view():
            return 0.0
        if hasattr(obj, '_cached_gross_margin'):
            return obj._cached_gross_margin
        tot = float(obj.total_amount or 0)
        val = round(tot - self.get_total_cost(obj), 2)
        obj._cached_gross_margin = val
        return val

    def get_margin_percentage(self, obj):
        if self._is_list_view():
            return 0.0
        tot = float(obj.total_amount or 0)
        if tot <= 0:
            return 0.0
        return round((self.get_gross_margin(obj) / tot) * 100, 2)

    def get_edit_count(self, obj):
        counts_map = self.context.get('job_edit_counts')
        if counts_map is not None:
            return int(counts_map.get(str(obj.id), 0))
        return AuditLog.objects.filter(
            model_name='JobOrder',
            action='JOB_ORDER_EDIT',
            record_id=str(obj.id),
        ).count()

    def get_is_edited(self, obj):
        return self.get_edit_count(obj) > 0

    def get_linked_project(self, obj):
        if self._is_list_view():
            return {'id': None, 'title': obj.project_name, 'status': 'Linked'} if obj.project_name else None
        plans = getattr(obj, '_prefetched_objects_cache', {}).get('project_plans', None)
        if plans is None:
            plans = list(obj.project_plans.all())
        p_plan = plans[0] if plans else None
        if p_plan:
            return {'id': p_plan.id, 'title': p_plan.title, 'status': p_plan.status}
        if obj.project_name:
            return {'id': None, 'title': obj.project_name, 'status': 'Linked'}
        return None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        cf = instance.custom_fields if isinstance(instance.custom_fields, dict) else {}

        # Detect list view — strip heavy base64 blobs for speed
        if self._is_list_view():
            # List view: strip attachment blobs, keep lightweight metadata only
            has_att_col = getattr(instance, '_has_attachment_db', None)
            if has_att_col is None:
                has_att_col = bool(data.get('attachment'))
            has_att = bool(has_att_col or cf.get('attachment') or
                          (isinstance(cf.get('attachments'), list) and len(cf.get('attachments', [])) > 0))
            data['attachment'] = ''
            data['attachments'] = []
            data['has_attachment'] = has_att
            data['attachment_name'] = data.get('attachment_name') or cf.get('attachment_name', '')
            data['attachment_type'] = data.get('attachment_type') or cf.get('attachment_type', '')
            # Strip blobs from custom_fields too
            if isinstance(data.get('custom_fields'), dict):
                data['custom_fields'] = {k: v for k, v in data['custom_fields'].items()
                                          if k not in ('attachments', 'attachment')}
            return data

        # Detail view: include full attachment data
        if not data.get('attachment') and cf:
            if cf.get('attachment'):
                data['attachment'] = cf.get('attachment')
                data['attachment_name'] = data.get('attachment_name') or cf.get('attachment_name', '')
                data['attachment_type'] = data.get('attachment_type') or cf.get('attachment_type', '')

        # Multiple attachments support
        if 'attachments' in cf and isinstance(cf['attachments'], list) and len(cf['attachments']) > 0:
            data['attachments'] = cf['attachments']
            if not data.get('attachment'):
                first = cf['attachments'][0]
                if isinstance(first, dict):
                    data['attachment'] = first.get('url', '')
                    data['attachment_name'] = first.get('name', '')
                    data['attachment_type'] = first.get('type', '')
        elif data.get('attachment'):
            data['attachments'] = [{
                'name': data.get('attachment_name') or 'Attachment',
                'url': data.get('attachment'),
                'type': data.get('attachment_type') or 'image/jpeg'
            }]
        else:
            data['attachments'] = []

        data['has_attachment'] = bool(data.get('attachment'))

        # Prevent duplicate giant base64 attachments in custom_fields
        if isinstance(data.get('custom_fields'), dict):
            clean_cf = {k: v for k, v in data['custom_fields'].items() if k not in ('attachments', 'attachment')}
            data['custom_fields'] = clean_cf

        return data


def build_job_order_financial_details(job, request=None):
    """Aggregate job value, expenses, profit/margin, linked vendors, and customer receipts cleanly without heavy serializer bloat."""
    job_value = float(job.total_amount or 0)

    labor_categories = {'labor', 'labour', 'vendor', 'subcontractor'}
    expenses_qs = Expense.objects.filter(job_order=job).select_related(
        'vendor', 'created_by'
    ).order_by('-date', '-id')
    labour_qs = Labour.objects.filter(job_order=job).select_related(
        'vendor', 'created_by'
    ).order_by('-date', '-id')
    vendor_payments_qs = VendorPayment.objects.filter(job_order=job).select_related(
        'vendor', 'created_by'
    ).order_by('-payment_date', '-id')
    standalone_cb_qs = CashBookEntry.objects.filter(
        job_order=job,
        entry_type='out',
        expense__isnull=True,
        vendor_payment__isnull=True,
        labour__isnull=True,
        customer_payment__isnull=True,
        salary_payment__isnull=True,
    ).exclude(approval_status='rejected').select_related(
        'vendor', 'created_by'
    ).order_by('-date', '-id')
    customer_payments_qs = list(
        CustomerPayment.objects.filter(job_order=job).select_related('created_by').order_by('-payment_date', '-id')
    )

    pay_in = sum(float(cp.amount or 0) for cp in customer_payments_qs if getattr(cp, 'payment_type', None) != 'refund')
    pay_refund = sum(float(cp.amount or 0) for cp in customer_payments_qs if getattr(cp, 'payment_type', None) == 'refund')
    customer_paid = max(0.0, round(pay_in - pay_refund, 2))
    customer_balance = 0.0 if job.status == 'Cancelled' else max(0.0, round(job_value - customer_paid, 2))

    # Build lightweight attachment metadata (skip giant base64 blobs on initial load; fetched on demand if previewed)
    cf = job.custom_fields if isinstance(job.custom_fields, dict) else {}
    light_attachments = []
    if isinstance(cf.get('attachments'), list) and len(cf['attachments']) > 0:
        for idx, att in enumerate(cf['attachments']):
            if isinstance(att, dict):
                raw_url = str(att.get('url') or '')
                is_heavy_blob = len(raw_url) > 4096 or raw_url.startswith('data:')
                light_attachments.append({
                    'id': att.get('id') or f'att-{idx}',
                    'name': att.get('name') or f'Attachment {idx + 1}',
                    'type': att.get('type') or '',
                    'url': '' if is_heavy_blob else raw_url,
                    'has_blob': is_heavy_blob,
                })
    else:
        raw_att = str(getattr(job, 'attachment', '') or cf.get('attachment') or '')
        if raw_att:
            is_heavy_blob = len(raw_att) > 4096 or raw_att.startswith('data:')
            light_attachments.append({
                'id': 'legacy-att',
                'name': getattr(job, 'attachment_name', '') or cf.get('attachment_name', '') or 'Attachment',
                'type': getattr(job, 'attachment_type', '') or cf.get('attachment_type', '') or '',
                'url': '' if is_heavy_blob else raw_att,
                'has_blob': is_heavy_blob,
            })

    p_plan = job.project_plans.values('id', 'title', 'status').first()
    linked_project = p_plan if p_plan else (
        {'id': None, 'title': job.project_name, 'status': 'Linked'} if job.project_name else None
    )

    job_edit_count = AuditLog.objects.filter(
        model_name='JobOrder',
        action='JOB_ORDER_EDIT',
        record_id=str(job.id),
    ).count()

    job_data = {
        'id': job.id,
        'order_id': job.order_id,
        'edit_count': job_edit_count,
        'is_edited': job_edit_count > 0,
        'title': job.title,
        'description': job.description or '',
        'status': job.status,
        'customer': job.customer_id,
        'customer_name': job.customer.name if job.customer else None,
        'vendor': job.vendor_id,
        'project_name': job.project_name or '',
        'linked_project_details': linked_project,
        'invoice_number': job.invoice_number or '',
        'quotation_number': job.quotation_number or '',
        'total_amount': round(job_value, 2),
        'paid_amount': customer_paid,
        'balance': customer_balance,
        'created_at': job.created_at.isoformat() if job.created_at else None,
        'accepted_at': job.accepted_at.isoformat() if getattr(job, 'accepted_at', None) else None,
        'created_by_name': job.created_by.username if job.created_by else None,
        'attachments': light_attachments,
        'has_attachment': len(light_attachments) > 0,
    }

    expense_cb_rows = CashBookEntry.objects.filter(
        expense__in=expenses_qs,
        entry_type='out'
    ).exclude(approval_status='rejected').values('expense_id').annotate(
        tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField()),
        cnt=Count('id')
    )
    expense_cb_map = {
        row['expense_id']: (float(row['tot'] or 0), row['cnt'] or 0)
        for row in expense_cb_rows
    }

    linked_vp_ids = set(
        CashBookEntry.objects.filter(
            vendor_payment__in=vendor_payments_qs,
            expense__isnull=False
        ).exclude(approval_status='rejected').values_list('vendor_payment_id', flat=True)
    )

    expense_items = []
    purchase_expenses = 0.0
    labor_expenses = 0.0
    expenses_paid_total = 0.0
    expenses_due_total = 0.0
    vendor_map = {}

    def _ensure_vendor(vendor_obj):
        if not vendor_obj:
            return None
        if vendor_obj.id not in vendor_map:
            vendor_map[vendor_obj.id] = {
                'id': vendor_obj.id,
                'name': vendor_obj.name,
                'company_name': vendor_obj.company or '',
                'phone': vendor_obj.phone or '',
                'business_group': vendor_obj.business_group or '',
                'total_billed': 0.0,
                'total_paid': 0.0,
                'balance_due': 0.0,
                'entries_count': 0,
            }
        return vendor_map[vendor_obj.id]

    if job.vendor:
        _ensure_vendor(job.vendor)

    for exp in expenses_qs:
        billed = float(exp.amount or 0)
        linked_paid, linked_cnt = expense_cb_map.get(exp.id, (0.0, 0))
        is_vendor_bill = (exp.type or '').strip().lower() == 'vendor bill'
        paid = linked_paid if (linked_cnt > 0 or is_vendor_bill) else billed
        due = max(0.0, round(billed - paid, 2))

        cat_name = exp.category or ''
        if cat_name.strip().lower() in labor_categories:
            labor_expenses += billed
        else:
            purchase_expenses += billed

        expenses_paid_total += paid
        expenses_due_total += due

        v_entry = _ensure_vendor(exp.vendor)
        if v_entry is not None:
            v_entry['total_billed'] += billed
            if linked_cnt == 0 and not is_vendor_bill:
                v_entry['total_paid'] += billed
            v_entry['entries_count'] += 1

        expense_items.append({
            'id': f'expense-{exp.id}',
            'source': 'expense',
            'source_id': exp.id,
            'date': exp.date.isoformat() if exp.date else None,
            'type': exp.type or 'Expense',
            'category': cat_name,
            'description': exp.description or '',
            'vendor_id': exp.vendor_id,
            'vendor_name': exp.vendor.name if exp.vendor else None,
            'billed_amount': round(billed, 2),
            'paid_amount': round(paid, 2),
            'due_amount': due,
            'created_by_name': exp.created_by.username if exp.created_by else None,
        })

    labour_total = 0.0
    for lab in labour_qs:
        billed = float(lab.payment_amount or 0)
        paid = float(lab.paid_amount or 0)
        due = max(0.0, round(billed - paid, 2))
        labour_total += billed
        expenses_paid_total += paid
        expenses_due_total += due

        v_entry = _ensure_vendor(lab.vendor)
        if v_entry is not None:
            v_entry['total_billed'] += billed
            v_entry['total_paid'] += paid
            v_entry['entries_count'] += 1

        expense_items.append({
            'id': f'labour-{lab.id}',
            'source': 'labour',
            'source_id': lab.id,
            'date': lab.date.isoformat() if lab.date else None,
            'type': 'Labour',
            'category': 'Labour',
            'description': lab.work_done or lab.notes or lab.name or 'Labour Work',
            'worker_name': lab.name,
            'vendor_id': lab.vendor_id,
            'vendor_name': lab.vendor.name if lab.vendor else None,
            'billed_amount': round(billed, 2),
            'paid_amount': round(paid, 2),
            'due_amount': due,
            'created_by_name': lab.created_by.username if lab.created_by else None,
        })

    direct_vendor_payouts = 0.0
    for vp in vendor_payments_qs:
        amt = float(vp.amount or 0)
        v_entry = _ensure_vendor(vp.vendor)
        if v_entry is not None:
            v_entry['total_paid'] += amt
            v_entry['entries_count'] += 1

        if vp.id not in linked_vp_ids:
            direct_vendor_payouts += amt
            expenses_paid_total += amt
            expense_items.append({
                'id': f'vp-{vp.id}',
                'source': 'vendor_payment',
                'source_id': vp.id,
                'date': vp.payment_date.isoformat() if vp.payment_date else None,
                'type': 'Vendor Payout',
                'category': 'Vendor Payment',
                'description': vp.notes or 'Direct Vendor Payment',
                'vendor_id': vp.vendor_id,
                'vendor_name': vp.vendor.name if vp.vendor else None,
                'billed_amount': round(amt, 2),
                'paid_amount': round(amt, 2),
                'due_amount': 0.0,
                'created_by_name': vp.created_by.username if vp.created_by else None,
            })

    cashbook_direct_total = 0.0
    for cb in standalone_cb_qs:
        amt = float(cb.amount or 0)
        cashbook_direct_total += amt
        expenses_paid_total += amt

        v_entry = _ensure_vendor(cb.vendor)
        if v_entry is not None:
            v_entry['total_billed'] += amt
            v_entry['total_paid'] += amt
            v_entry['entries_count'] += 1

        expense_items.append({
            'id': f'cashbook-{cb.id}',
            'source': 'cashbook',
            'source_id': cb.id,
            'date': cb.date.isoformat() if cb.date else None,
            'type': 'Cashbook Outflow',
            'category': cb.category or 'Cashbook',
            'description': cb.remark or cb.party_name or '',
            'vendor_id': cb.vendor_id,
            'vendor_name': cb.vendor.name if cb.vendor else None,
            'billed_amount': round(amt, 2),
            'paid_amount': round(amt, 2),
            'due_amount': 0.0,
            'created_by_name': cb.created_by.username if cb.created_by else None,
        })

    vendor_labor_costs = labour_total + labor_expenses + direct_vendor_payouts
    total_expenses = round(purchase_expenses + vendor_labor_costs + cashbook_direct_total, 2)
    profit = round(job_value - total_expenses, 2)
    margin_percentage = round((profit / job_value) * 100, 1) if job_value > 0 else 0.0

    vendors_list = []
    for v_entry in vendor_map.values():
        billed = round(v_entry['total_billed'], 2)
        paid = round(v_entry['total_paid'], 2)
        due = max(0.0, round(billed - paid, 2))
        v_entry['total_billed'] = billed
        v_entry['total_paid'] = paid
        v_entry['balance_due'] = due
        vendors_list.append(v_entry)

    vendors_list.sort(key=lambda x: (-x['total_billed'], -x['total_paid'], x['name'].lower()))
    expense_items.sort(key=lambda x: x['date'] or '', reverse=True)

    customer_payments = [
        {
            'id': cp.id,
            'date': cp.payment_date.isoformat() if cp.payment_date else None,
            'amount': round(float(cp.amount or 0), 2),
            'payment_type': cp.payment_type or '',
            'notes': cp.notes or '',
            'created_by_name': cp.created_by.username if cp.created_by else None,
        }
        for cp in customer_payments_qs
    ]

    return {
        'job': job_data,
        'summary': {
            'job_order_value': round(job_value, 2),
            'customer_paid': round(customer_paid, 2),
            'customer_balance': customer_balance,
            'total_expenses': total_expenses,
            'purchase_expenses': round(purchase_expenses, 2),
            'vendor_labor_costs': round(vendor_labor_costs, 2),
            'cashbook_direct_expenses': round(cashbook_direct_total, 2),
            'expenses_paid': round(expenses_paid_total, 2),
            'expenses_due': round(expenses_due_total, 2),
            'profit': profit,
            'margin_percentage': margin_percentage,
            'vendors_count': len(vendors_list),
            'expenses_count': len(expense_items),
            'customer_payments_count': len(customer_payments),
        },
        'vendors': vendors_list,
        'expenses': expense_items,
        'customer_payments': customer_payments,
    }


class CustomerPaymentSerializer(serializers.ModelSerializer):
    customer_name = serializers.ReadOnlyField(source='customer.name')
    job_order_title = serializers.ReadOnlyField(source='job_order.title')
    invoice_number = serializers.ReadOnlyField(source='invoice.invoice_number')
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    payment_type_display = serializers.ReadOnlyField(source='get_payment_type_display')

    class Meta:
        model = CustomerPayment
        fields = '__all__'
        read_only_fields = ['created_by']

class VendorPaymentSerializer(serializers.ModelSerializer):
    vendor_name = serializers.ReadOnlyField(source='vendor.name')
    job_order_title = serializers.ReadOnlyField(source='job_order.title')
    job_order_number = serializers.ReadOnlyField(source='job_order.order_id')
    created_by_name = serializers.ReadOnlyField(source='created_by.username')

    class Meta:
        model = VendorPayment
        fields = '__all__'
        read_only_fields = ['created_by']

class ExpenseCategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = ExpenseCategory
        fields = '__all__'

class ExpenseTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = ExpenseType
        fields = '__all__'

class ExpenseSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    vendor_name = serializers.ReadOnlyField(source='vendor.name')
    job_order_title = serializers.ReadOnlyField(source='job_order.title')
    job_order_number = serializers.ReadOnlyField(source='job_order.order_id')
    billed_amount = serializers.SerializerMethodField()
    paid_amount = serializers.SerializerMethodField()
    due_amount = serializers.SerializerMethodField()
    payment_mode = serializers.SerializerMethodField()
    bank_account_name = serializers.SerializerMethodField()
    petty_cash_account_name = serializers.SerializerMethodField()

    class Meta:
        model = Expense
        fields = '__all__'
        read_only_fields = ['created_by']

    def _get_amounts(self, obj):
        billed = float(obj.amount or 0)
        if hasattr(obj, 'linked_paid'):
            has_linked = (getattr(obj, 'linked_cb_count', 0) or 0) > 0
            linked_paid = float(obj.linked_paid or 0)
        else:
            cb_qs = obj.cashbook_entries.filter(entry_type='out').exclude(approval_status='rejected')
            has_linked = cb_qs.exists()
            linked_paid = float(cb_qs.aggregate(
                tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=models.DecimalField())
            )['tot'] or 0)
        is_vendor_bill = (obj.type or '').strip().lower() == 'vendor bill'
        paid = linked_paid if (has_linked or is_vendor_bill) else billed
        due = max(0.0, round(billed - paid, 2))
        return billed, paid, due

    def get_billed_amount(self, obj):
        return self._get_amounts(obj)[0]

    def get_paid_amount(self, obj):
        return self._get_amounts(obj)[1]

    def get_due_amount(self, obj):
        return self._get_amounts(obj)[2]

    def _get_channel_info(self, obj):
        if hasattr(obj, '_cached_channel_info'):
            return obj._cached_channel_info
        cf = obj.custom_fields if isinstance(getattr(obj, 'custom_fields', None), dict) else {}
        prefetched = getattr(obj, '_prefetched_out_cb_entries', None)
        if prefetched is not None:
            linked = prefetched[0] if prefetched else None
        else:
            linked = obj.cashbook_entries.filter(entry_type='out').exclude(approval_status='rejected').select_related('bank_account', 'petty_cash_account').first()
        if linked:
            p_mode = linked.payment_mode or cf.get('payment_method') or cf.get('payment_mode') or ('Bank Transfer' if (linked.bank_account_id or linked.bank_account_name) else 'Petty Cash')
            b_name = linked.bank_account_name or (linked.bank_account.bank_name if linked.bank_account else '') or cf.get('bank_account_name') or ''
            pc_name = linked.petty_cash_account_name or (linked.petty_cash_account.name if linked.petty_cash_account else '') or cf.get('petty_cash_account_name') or ''
        else:
            p_mode = cf.get('payment_method') or cf.get('payment_mode') or 'Cash'
            b_name = cf.get('bank_account_name') or ''
            pc_name = cf.get('petty_cash_account_name') or ''
        obj._cached_channel_info = (p_mode, b_name, pc_name)
        return obj._cached_channel_info

    def get_payment_mode(self, obj):
        return self._get_channel_info(obj)[0]

    def get_bank_account_name(self, obj):
        return self._get_channel_info(obj)[1]

    def get_petty_cash_account_name(self, obj):
        return self._get_channel_info(obj)[2]

    def validate_amount(self, value):
        if value is None or value <= Decimal('0.00'):
            raise serializers.ValidationError('Expense amount must be greater than zero.')
        if value > Decimal('999999999.99'):
            raise serializers.ValidationError('Expense amount exceeds allowable limit.')
        return value


from .models import SiteSettings

class SiteSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = SiteSettings
        fields = '__all__'

class LabourSerializer(serializers.ModelSerializer):
    date = serializers.DateField(required=False, default=timezone.localdate)
    phone = serializers.CharField(required=False, allow_blank=True, default='')
    vendor_name = serializers.ReadOnlyField(source='vendor.name')
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    job_order_title = serializers.ReadOnlyField(source='job_order.title')
    job_order_number = serializers.ReadOnlyField(source='job_order.order_id')
    job_order_customer_name = serializers.ReadOnlyField(source='job_order.customer.name')
    due_amount = serializers.SerializerMethodField()

    class Meta:
        model = Labour
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'updated_at']

    def get_due_amount(self, obj):
        tot = float(obj.payment_amount or 0)
        paid = float(obj.paid_amount or 0)
        return max(0.0, round(tot - paid, 2))

class PaymentRequestSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')

    class Meta:
        model = PaymentRequest
        fields = '__all__'
        read_only_fields = ['created_by']

    def validate_amount(self, value):
        if value is None or value <= Decimal('0.00'):
            raise serializers.ValidationError("Payment request amount must be greater than zero.")
        if value > Decimal('999999999.99'):
            raise serializers.ValidationError("Payment request amount exceeds maximum allowed limit.")
        return value


class PlanningToolSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlanningTool
        fields = '__all__'

class PlanningWorkerSerializer(serializers.ModelSerializer):
    class Meta:
        model = PlanningWorker
        fields = '__all__'

class ProjectPlanSerializer(serializers.ModelSerializer):
    job_order_title = serializers.ReadOnlyField(source='job_order.title')
    job_order_code = serializers.ReadOnlyField(source='job_order.order_id')
    customer_name = serializers.ReadOnlyField(source='job_order.customer.name')
    created_by_name = serializers.ReadOnlyField(source='created_by.username')

    class Meta:
        model = ProjectPlan
        fields = '__all__'
        read_only_fields = ['created_by']

    def validate_images(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError('Images must be a list.')
        return value

    def validate(self, data):
        start = data.get('start_date') or (self.instance.start_date if self.instance else None)
        end = data.get('end_date') or (self.instance.end_date if self.instance else None)
        if start and end and start > end:
            raise serializers.ValidationError({'end_date': 'End date must be on or after start date.'})
        return data


    def create(self, validated_data):
        tools = validated_data.get('tools', [])
        workers = validated_data.get('workers', [])
        # Persist any new tools for future entries
        for t in tools:
            if t and isinstance(t, str) and t.strip():
                PlanningTool.objects.get_or_create(name=t.strip())
        # Persist any new workers for future entries
        for w in workers:
            if w and isinstance(w, str) and w.strip():
                PlanningWorker.objects.get_or_create(name=w.strip())
        return super().create(validated_data)

    def update(self, instance, validated_data):
        tools = validated_data.get('tools', [])
        workers = validated_data.get('workers', [])
        # Persist any new tools for future entries
        for t in tools:
            if t and isinstance(t, str) and t.strip():
                PlanningTool.objects.get_or_create(name=t.strip())
        # Persist any new workers for future entries
        for w in workers:
            if w and isinstance(w, str) and w.strip():
                PlanningWorker.objects.get_or_create(name=w.strip())
        return super().update(instance, validated_data)

class SalaryPaymentSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    balance = serializers.SerializerMethodField()
    staff_email = serializers.ReadOnlyField(source='staff.email')
    staff_username = serializers.ReadOnlyField(source='staff.username')
    staff_clean_name = serializers.SerializerMethodField()

    class Meta:
        model = SalaryPayment
        fields = '__all__'
        read_only_fields = ['created_by']
        extra_kwargs = {
            'payment_date': {'required': False}
        }

    def get_balance(self, obj):
        return float(obj.total_salary) - float(obj.amount)

    def get_staff_clean_name(self, obj):
        if obj.staff:
            full = f"{obj.staff.first_name} {obj.staff.last_name}".strip()
            if obj.staff.email and obj.staff.email in full:
                full = full.replace(obj.staff.email, '').strip()
            return full or obj.staff.username
        raw = obj.staff_name or ''
        clean_parts = [p for p in raw.split() if '@' not in p]
        return ' '.join(clean_parts).strip() or raw

    def validate_overtime_hours(self, value):
        if value is not None:
            if value < Decimal('0.00'):
                raise serializers.ValidationError('Overtime hours cannot be negative.')
            if value > Decimal('300.00'):
                raise serializers.ValidationError('Overtime hours cannot exceed 300 hours in a single month.')
        return value


class CashBookEntrySerializer(serializers.ModelSerializer):
    cashbook = serializers.PrimaryKeyRelatedField(queryset=CashBook.objects.all(), required=False, allow_null=True)
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    cashbook_name = serializers.ReadOnlyField(source='cashbook.name')
    vendor_name = serializers.ReadOnlyField(source='vendor.name')
    customer_name = serializers.ReadOnlyField(source='customer.name')
    job_order_title = serializers.ReadOnlyField(source='job_order.title')
    job_order_number = serializers.ReadOnlyField(source='job_order.order_id')
    pending_job_order_title = serializers.ReadOnlyField(source='pending_job_order.title')
    staff_user_name = serializers.ReadOnlyField(source='staff_user.username')
    labour_name = serializers.ReadOnlyField(source='labour.name')
    approved_by_name = serializers.ReadOnlyField(source='approved_by.username')
    bank_account_detail = serializers.SerializerMethodField(read_only=True)
    petty_cash_account_detail = serializers.SerializerMethodField(read_only=True)
    running_balance = serializers.SerializerMethodField(read_only=True)
    billed_amount = serializers.DecimalField(max_digits=12, decimal_places=2, required=False, allow_null=True, default=Decimal('0.00'))

    class Meta:
        model = CashBookEntry
        fields = '__all__'
        read_only_fields = ['created_by']

    def to_representation(self, instance):
        ret = super().to_representation(instance)
        if instance.expense and instance.expense.amount is not None:
            ret['billed_amount'] = float(instance.expense.amount)
        else:
            ret['billed_amount'] = 0.00
        return ret

    def get_running_balance(self, obj):
        if hasattr(obj, 'running_balance_val') and obj.running_balance_val is not None:
            return float(obj.running_balance_val)
        return None

    def get_bank_account_detail(self, obj):
        if obj.bank_account:
            return {
                'id': obj.bank_account.id,
                'bank_name': obj.bank_account.bank_name,
                'account_number': obj.bank_account.account_number,
                'balance': float(obj.bank_account.balance)
            }
        return None

    def get_petty_cash_account_detail(self, obj):
        if obj.petty_cash_account:
            pca = obj.petty_cash_account
            owner_name = ''
            if pca.owner:
                owner_name = f"{pca.owner.first_name} {pca.owner.last_name}".strip() or pca.owner.username
            elif pca.holder_name:
                owner_name = pca.holder_name
            return {
                'id': pca.id,
                'name': pca.name,
                'holder_name': pca.holder_name,
                'owner_id': pca.owner_id,
                'owner_name': owner_name,
                'balance': float(pca.balance)
            }
        return None

    def validate(self, data):
        # 3.5 Cashbook Entry Requirements: customer name, amount, and credit/debit designation
        party_name = data.get('party_name', getattr(self.instance, 'party_name', ''))
        if not party_name or not str(party_name).strip():
            raise serializers.ValidationError({"party_name": "Customer name is required for every cashbook entry."})
        
        entry_type = data.get('entry_type', getattr(self.instance, 'entry_type', None))
        if not entry_type or entry_type not in ['in', 'out']:
            raise serializers.ValidationError({"entry_type": "Credit/Debit designation (Cash In/Cash Out) is required."})

        debit_type = (data.get('debit_type') or getattr(self.instance, 'debit_type', '') or '').strip().upper()
        amount = data.get('amount', getattr(self.instance, 'amount', None))
        billed_amount = data.get('billed_amount')
        if billed_amount is None and self.instance and self.instance.expense:
            billed_amount = self.instance.expense.amount
        if billed_amount is None:
            billed_amount = Decimal('0.00')
        else:
            billed_amount = Decimal(str(billed_amount))

        if entry_type == 'out' and debit_type == 'VENDOR':
            if amount is None:
                raise serializers.ValidationError({"amount": "Paid amount is required."})
            flt_amt = float(amount)
            flt_billed = float(billed_amount)
            if flt_amt < 0 or flt_billed < 0:
                raise serializers.ValidationError({"amount": "Negative amounts are not allowed."})
            if flt_amt == 0 and flt_billed == 0:
                raise serializers.ValidationError({"amount": "Either a billed amount or a paid amount greater than 0 is required for vendor transactions."})
        else:
            if amount is None or float(amount) <= 0:
                raise serializers.ValidationError({"amount": "A valid amount greater than 0 is required."})

        return data

    def create(self, validated_data):
        validated_data.pop('billed_amount', None)
        if validated_data.get('bank_account') and not validated_data.get('bank_account_name'):
            validated_data['bank_account_name'] = validated_data['bank_account'].bank_name
        if validated_data.get('petty_cash_account') and not validated_data.get('petty_cash_account_name'):
            validated_data['petty_cash_account_name'] = validated_data['petty_cash_account'].name
        return super().create(validated_data)

    def update(self, instance, validated_data):
        validated_data.pop('billed_amount', None)
        if validated_data.get('bank_account'):
            validated_data['bank_account_name'] = validated_data['bank_account'].bank_name
        if validated_data.get('petty_cash_account'):
            validated_data['petty_cash_account_name'] = validated_data['petty_cash_account'].name
        return super().update(instance, validated_data)

    def to_internal_value(self, data):
        # Gracefully handle 12-hr vs 24-hr time strings or empty values
        if 'time' in data:
            val = data.get('time')
            if not val:
                data = data.copy() if hasattr(data, 'copy') else dict(data)
                data['time'] = None
            elif isinstance(val, str) and val.strip():
                from datetime import datetime
                t_str = val.strip()
                for fmt in ('%I:%M %p', '%I:%M:%S %p', '%I:%M%p', '%H:%M:%S', '%H:%M'):
                    try:
                        parsed = datetime.strptime(t_str, fmt).time()
                        data = data.copy() if hasattr(data, 'copy') else dict(data)
                        data['time'] = parsed.strftime('%H:%M:%S')
                        break
                    except ValueError:
                        continue
        return super().to_internal_value(data)

class CashBookSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    total_in = serializers.SerializerMethodField()
    total_out = serializers.SerializerMethodField()
    net_balance = serializers.SerializerMethodField()
    entries_count = serializers.SerializerMethodField()

    class Meta:
        model = CashBook
        fields = '__all__'
        read_only_fields = ['created_by']

    def get_total_in(self, obj):
        annotated = getattr(obj, 'total_in_val', None)
        if annotated is not None:
            return float(annotated)
        val = obj.entries.filter(entry_type='in').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=models.DecimalField()))['tot']
        return float(val)

    def get_total_out(self, obj):
        annotated = getattr(obj, 'total_out_val', None)
        if annotated is not None:
            return float(annotated)
        val = obj.entries.filter(entry_type='out').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=models.DecimalField()))['tot']
        return float(val)

    def get_net_balance(self, obj):
        tin = getattr(obj, 'total_in_val', None)
        tout = getattr(obj, 'total_out_val', None)
        if tin is not None and tout is not None:
            return float(Decimal(str(obj.opening_balance or 0)) + tin - tout)
        total_in = obj.entries.filter(entry_type='in').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=models.DecimalField()))['tot']
        total_out = obj.entries.filter(entry_type='out').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=models.DecimalField()))['tot']
        return float(Decimal(str(obj.opening_balance or 0)) + total_in - total_out)

    def get_entries_count(self, obj):
        annotated = getattr(obj, 'entries_count_val', None)
        if annotated is not None:
            return int(annotated)
        return obj.entries.count()


class TimesheetSegmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = TimesheetSegment
        fields = '__all__'


class StaffTimesheetSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    user_username = serializers.ReadOnlyField(source='user.username')
    segments = TimesheetSegmentSerializer(many=True, read_only=True)

    class Meta:
        model = StaffTimesheet
        fields = '__all__'
        read_only_fields = ['created_by']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        is_owner_or_admin = False
        if request and request.user and request.user.is_authenticated:
            is_owner_or_admin = request.user.is_superuser or getattr(request.user, 'role', '') == 'Admin'

        if not is_owner_or_admin:
            # Strip rate and money fields for non-owners/managers
            data.pop('ot_approved_rate', None)
            data.pop('ot_approved_amount', None)
            data.pop('ot_rate_row', None)
            data.pop('ot_rate_source', None)

        return data


class EmployeeOTRateSerializer(serializers.ModelSerializer):
    user_name = serializers.ReadOnlyField(source='user.get_full_name')
    user_username = serializers.ReadOnlyField(source='user.username')
    set_by_name = serializers.ReadOnlyField(source='set_by.username')

    class Meta:
        model = EmployeeOTRate
        fields = '__all__'
        read_only_fields = ['set_by', 'set_at']


class StaffPunchSerializer(serializers.ModelSerializer):
    class Meta:
        model = StaffPunch
        fields = '__all__'


class ShiftSegmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = ShiftSegment
        fields = '__all__'


class ShiftSerializer(serializers.ModelSerializer):
    segments = ShiftSegmentSerializer(many=True, read_only=True)

    class Meta:
        model = Shift
        fields = '__all__'


class ShiftAssignmentSerializer(serializers.ModelSerializer):
    user_username = serializers.ReadOnlyField(source='user.username')
    user_full_name = serializers.ReadOnlyField(source='user.get_full_name')
    shift_name = serializers.ReadOnlyField(source='shift.name')

    class Meta:
        model = ShiftAssignment
        fields = '__all__'


class ShiftOverrideSerializer(serializers.ModelSerializer):
    shift_name = serializers.ReadOnlyField(source='shift.name')
    user_username = serializers.ReadOnlyField(source='user.username')

    class Meta:
        model = ShiftOverride
        fields = '__all__'


class HolidaySerializer(serializers.ModelSerializer):
    class Meta:
        model = Holiday
        fields = '__all__'


class PayrollSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = PayrollSettings
        fields = '__all__'

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        is_owner = False
        if request and request.user and request.user.is_authenticated:
            is_owner = request.user.is_superuser or getattr(request.user, 'role', '') == 'Admin'

        if not is_owner:
            # Strip pay-related fields from PayrollSettings for non-owners
            data.pop('ot_fixed_rate', None)
            data.pop('rest_day_fixed_rate', None)
            data.pop('holiday_fixed_rate', None)
            data.pop('ot_multiplier', None)
            data.pop('rest_day_multiplier', None)
            data.pop('holiday_multiplier', None)
            data.pop('hourly_divisor', None)
            data.pop('late_deduction_rate', None)

        return data


class KioskHeartbeatSerializer(serializers.ModelSerializer):
    is_online = serializers.ReadOnlyField()

    class Meta:
        model = KioskHeartbeat
        fields = '__all__'


class BiometricEnrollmentSerializer(serializers.ModelSerializer):
    user_username = serializers.ReadOnlyField(source='user.username')
    user_full_name = serializers.ReadOnlyField(source='user.get_full_name')

    class Meta:
        model = BiometricEnrollment
        fields = '__all__'


class AuditLogSerializer(serializers.ModelSerializer):
    user_username = serializers.ReadOnlyField(source='user.username')

    class Meta:
        model = AuditLog
        fields = '__all__'


class BankAccountSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')

    class Meta:
        model = BankAccount
        fields = '__all__'
        read_only_fields = ['created_by']


class PettyCashAccountSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    owner_name = serializers.SerializerMethodField(read_only=True)
    linked_user = serializers.PrimaryKeyRelatedField(source='owner', queryset=User.objects.all(), required=False, allow_null=True)
    linked_user_name = serializers.SerializerMethodField(read_only=True)
    primary_user_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = PettyCashAccount
        fields = '__all__'
        read_only_fields = ['created_by']

    def get_owner_name(self, obj):
        if obj.owner:
            full = f"{obj.owner.first_name} {obj.owner.last_name}".strip()
            return full or obj.owner.username
        return obj.holder_name or ''

    def get_linked_user_name(self, obj):
        return self.get_owner_name(obj)

    def get_primary_user_name(self, obj):
        if obj.primary_user:
            full = f"{obj.primary_user.first_name} {obj.primary_user.last_name}".strip()
            return full or obj.primary_user.username
        return ''


class StaffPettyCashAccountSerializer(serializers.ModelSerializer):
    """
    Restricted serializer for non-admin cash staff.
    Hides balances of accounts that do not belong to the user.
    """
    balance = serializers.SerializerMethodField()
    is_own_account = serializers.SerializerMethodField()
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    owner_name = serializers.SerializerMethodField(read_only=True)
    primary_user_name = serializers.SerializerMethodField(read_only=True)

    class Meta:
        model = PettyCashAccount
        fields = [
            'id', 'name', 'holder_name', 'balance', 'currency',
            'status', 'notes', 'is_funding_source', 'is_own_account',
            'owner', 'owner_name', 'primary_user', 'primary_user_name', 'created_by_name'
        ]
        read_only_fields = fields

    def get_is_own_account(self, obj):
        request = self.context.get('request')
        user = request.user if request else None
        if not user or not user.is_authenticated:
            return False
        return bool(obj.owner_id == user.id or obj.primary_user_id == user.id)

    def get_balance(self, obj):
        if self.get_is_own_account(obj):
            return str(obj.balance or '0.00')
        return None

    def get_owner_name(self, obj):
        if obj.owner:
            full = f"{obj.owner.first_name} {obj.owner.last_name}".strip()
            return full or obj.owner.username
        return obj.holder_name or ''

    def get_primary_user_name(self, obj):
        if obj.primary_user:
            full = f"{obj.primary_user.first_name} {obj.primary_user.last_name}".strip()
            return full or obj.primary_user.username
        return ''


class NotificationSerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField(read_only=True)
    recipient_name = serializers.ReadOnlyField(source='recipient.username')

    class Meta:
        model = Notification
        fields = '__all__'

    def get_actor_name(self, obj):
        if obj.actor:
            full = f"{obj.actor.first_name} {obj.actor.last_name}".strip()
            return full or obj.actor.username
        return 'System'


class InvoiceItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = InvoiceItem
        fields = '__all__'
        read_only_fields = ['invoice']


class InvoiceSerializer(serializers.ModelSerializer):
    items = InvoiceItemSerializer(many=True, required=False)
    customer_name = serializers.ReadOnlyField(source='customer.name')
    customer_email = serializers.ReadOnlyField(source='customer.email')
    customer_phone = serializers.ReadOnlyField(source='customer.phone')
    job_order_title = serializers.ReadOnlyField(source='job_order.title')
    job_order_code = serializers.ReadOnlyField(source='job_order.order_id')
    bank_name = serializers.ReadOnlyField(source='bank_account.bank_name')
    bank_account_number = serializers.ReadOnlyField(source='bank_account.account_number')
    bank_iban = serializers.ReadOnlyField(source='bank_account.iban')
    created_by_name = serializers.SerializerMethodField()
    paid_amount = serializers.SerializerMethodField()
    balance_due = serializers.SerializerMethodField()
    payments_history = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'updated_at']

    def get_created_by_name(self, obj):
        if obj.created_by_staff:
            return obj.created_by_staff
        if obj.created_by:
            full = f"{obj.created_by.first_name} {obj.created_by.last_name}".strip()
            return full or obj.created_by.username
        return 'System'

    def get_paid_amount(self, obj):
        # Use prefetched payments in Python memory to eliminate N+1 SQL queries
        return round(sum(float(p.amount or 0) for p in obj.payments.all()), 2)

    def get_balance_due(self, obj):
        paid = self.get_paid_amount(obj)
        # Use prefetched credit_notes if available, or fall back to filtered query
        if hasattr(obj, '_prefetched_objects_cache') and 'credit_notes' in obj._prefetched_objects_cache:
            cn_tot = sum(float(cn.total_amount or 0) for cn in obj.credit_notes.all() if cn.status not in ['Draft', 'Cancelled'])
        else:
            from .models import CreditNote
            cn_tot = float(CreditNote.objects.filter(
                Q(invoice=obj) | Q(reference_number=obj.invoice_number)
            ).exclude(status__in=['Draft', 'Cancelled']).aggregate(
                tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=models.DecimalField())
            )['tot'] or 0)
        bal = float(obj.total_amount or 0) - paid - float(cn_tot)
        return round(max(0.0, bal), 2)


    def get_payments_history(self, obj):
        return [
            {
                'id': p.id,
                'amount': float(p.amount),
                'payment_date': str(p.payment_date),
                'notes': p.notes
            }
            for p in obj.payments.all()
        ]

    def validate(self, attrs):
        disc_amount = attrs.get('discount_amount')
        if disc_amount is not None and Decimal(str(disc_amount)) < Decimal('0.00'):
            raise serializers.ValidationError({'discount_amount': 'Discount amount cannot be negative.'})
        return super().validate(attrs)

    def create(self, validated_data):
        from django.db import transaction
        with transaction.atomic():
            items_data = validated_data.pop('items', [])
            invoice = Invoice.objects.create(**validated_data)
            
            calculated_subtotal = Decimal('0.00')
            calculated_tax = Decimal('0.00')

            for idx, item in enumerate(items_data):
                raw_qty = item.get('quantity', 1)
                qty = max(Decimal('0.01'), Decimal(str(raw_qty)))
                unit_price = max(Decimal('0.00'), Decimal(str(item.get('unit_price', 0))))
                disc_rate = min(Decimal('100.00'), max(Decimal('0.00'), Decimal(str(item.get('discount_rate', 0)))))
                tax_rate = Decimal(str(item.get('tax_rate', 15)))

                line_base = qty * unit_price
                line_disc = round(line_base * (disc_rate / Decimal('100')), 2)
                line_taxable = max(Decimal('0.00'), line_base - line_disc)
                line_tax = round(line_taxable * (tax_rate / Decimal('100')), 2)
                line_total = round(line_taxable + line_tax, 2)

                calculated_subtotal += line_taxable
                calculated_tax += line_tax

                InvoiceItem.objects.create(
                    invoice=invoice,
                    description=item.get('description', ''),
                    quantity=qty,
                    unit=item.get('unit', 'Unit'),
                    unit_price=unit_price,
                    discount_rate=disc_rate,
                    tax_rate=tax_rate,
                    tax_amount=line_tax,
                    total=line_total,
                    sort_order=idx
                )

            if items_data:
                invoice.subtotal = calculated_subtotal
                disc_overall = max(Decimal('0.00'), Decimal(str(invoice.discount_amount or 0)))
                net_taxable = max(Decimal('0.00'), calculated_subtotal - disc_overall)
                if calculated_subtotal > Decimal('0.00'):
                    adjusted_tax = round(calculated_tax * (net_taxable / calculated_subtotal), 2)
                else:
                    adjusted_tax = Decimal('0.00')
                invoice.tax_amount = adjusted_tax
                invoice.total_amount = net_taxable + adjusted_tax
                invoice.save()

            return invoice

    def update(self, instance, validated_data):
        from django.db import transaction
        with transaction.atomic():
            items_data = validated_data.pop('items', None)
            for attr, value in validated_data.items():
                setattr(instance, attr, value)

            if items_data is not None:
                instance.items.all().delete()
                calculated_subtotal = Decimal('0.00')
                calculated_tax = Decimal('0.00')

                for idx, item in enumerate(items_data):
                    raw_qty = item.get('quantity', 1)
                    qty = max(Decimal('0.01'), Decimal(str(raw_qty)))
                    unit_price = max(Decimal('0.00'), Decimal(str(item.get('unit_price', 0))))
                    disc_rate = min(Decimal('100.00'), max(Decimal('0.00'), Decimal(str(item.get('discount_rate', 0)))))
                    tax_rate = Decimal(str(item.get('tax_rate', 15)))

                    line_base = qty * unit_price
                    line_disc = round(line_base * (disc_rate / Decimal('100')), 2)
                    line_taxable = max(Decimal('0.00'), line_base - line_disc)
                    line_tax = round(line_taxable * (tax_rate / Decimal('100')), 2)
                    line_total = round(line_taxable + line_tax, 2)

                    calculated_subtotal += line_taxable
                    calculated_tax += line_tax

                    InvoiceItem.objects.create(
                        invoice=instance,
                        description=item.get('description', ''),
                        quantity=qty,
                        unit=item.get('unit', 'Unit'),
                        unit_price=unit_price,
                        discount_rate=disc_rate,
                        tax_rate=tax_rate,
                        tax_amount=line_tax,
                        total=line_total,
                        sort_order=idx
                    )

                instance.subtotal = calculated_subtotal
                disc_overall = max(Decimal('0.00'), Decimal(str(instance.discount_amount or 0)))
                net_taxable = max(Decimal('0.00'), calculated_subtotal - disc_overall)
                if calculated_subtotal > Decimal('0.00'):
                    adjusted_tax = round(calculated_tax * (net_taxable / calculated_subtotal), 2)
                else:
                    adjusted_tax = Decimal('0.00')
                instance.tax_amount = adjusted_tax
                instance.total_amount = net_taxable + adjusted_tax

            instance.save()
            return instance


class CustomFormFieldSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomFormField
        fields = '__all__'

    def validate_name(self, value):
        import re
        val = re.sub(r'[^a-zA-Z0-9_]', '_', value.strip().lower())
        if not val:
            raise serializers.ValidationError("Field identifier cannot be empty.")
        return val


class MaterialCategorySerializer(serializers.ModelSerializer):
    materials_count = serializers.SerializerMethodField()

    class Meta:
        model = MaterialCategory
        fields = '__all__'

    def get_materials_count(self, obj):
        return obj.materials.count()


class MaterialSerializer(serializers.ModelSerializer):
    category_name = serializers.ReadOnlyField(source='category.name')
    lowest_shop_price = serializers.ReadOnlyField()
    created_by_name = serializers.ReadOnlyField(source='created_by.username')

    class Meta:
        model = Material
        fields = '__all__'
        read_only_fields = ['created_by']


class EstimationItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = EstimationItem
        fields = '__all__'
        read_only_fields = ['estimation']


class EstimationSerializer(serializers.ModelSerializer):
    items = EstimationItemSerializer(many=True, required=False)
    estimate_number = serializers.CharField(required=False, allow_blank=True)
    customer_name = serializers.ReadOnlyField(source='customer.name')
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    converted_job_title = serializers.ReadOnlyField(source='converted_job.title')

    class Meta:
        model = Estimation
        fields = '__all__'
        read_only_fields = ['created_by', 'converted_job']

    def create(self, validated_data):
        items_data = validated_data.pop('items', [])
        if not validated_data.get('estimate_number'):
            import datetime
            year = datetime.datetime.now().year
            count = Estimation.objects.filter(estimate_number__startswith=f"EST-{year}-").count() + 1
            cand = f"EST-{year}-{count:04d}"
            while Estimation.objects.filter(estimate_number=cand).exists():
                count += 1
                cand = f"EST-{year}-{count:04d}"
            validated_data['estimate_number'] = cand

        estimation = Estimation.objects.create(**validated_data)
        
        subtotal_cost = Decimal('0.00')
        subtotal_price = Decimal('0.00')

        for idx, item_data in enumerate(items_data):
            qty = Decimal(str(item_data.get('quantity', 1)))
            u_cost = Decimal(str(item_data.get('unit_cost', 0)))
            u_price = Decimal(str(item_data.get('unit_price', 0)))
            calc_type = item_data.get('calculation_type', 'unit')
            width = Decimal(str(item_data.get('width', 0)))
            height = Decimal(str(item_data.get('height', 0)))

            if calc_type == 'area' and width > 0 and height > 0:
                area = width * height
                tot_cost = qty * area * u_cost
                tot_price = qty * area * u_price
            elif calc_type == 'fixed':
                tot_cost = u_cost
                tot_price = u_price
            else:
                tot_cost = qty * u_cost
                tot_price = qty * u_price

            margin = tot_price - tot_cost
            item_data['unit_cost'] = u_cost
            item_data['total_cost'] = tot_cost
            item_data['unit_price'] = u_price
            item_data['total_price'] = tot_price
            item_data['margin'] = margin
            item_data['sort_order'] = item_data.get('sort_order', idx)

            EstimationItem.objects.create(estimation=estimation, **item_data)
            subtotal_cost += tot_cost
            subtotal_price += tot_price

        estimation.subtotal_cost = subtotal_cost
        estimation.subtotal_price = subtotal_price
        tax = Decimal(str(estimation.tax_amount or 0))
        estimation.total_price = subtotal_price + tax
        estimation.margin_amount = subtotal_price - subtotal_cost
        if subtotal_price > 0:
            estimation.margin_percentage = round(((subtotal_price - subtotal_cost) / subtotal_price) * 100, 2)
        else:
            estimation.margin_percentage = Decimal('0.00')
        estimation.save()
        return estimation

    def update(self, instance, validated_data):
        items_data = validated_data.pop('items', None)

        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        if items_data is not None:
            instance.items.all().delete()
            subtotal_cost = Decimal('0.00')
            subtotal_price = Decimal('0.00')

            for idx, item_data in enumerate(items_data):
                qty = Decimal(str(item_data.get('quantity', 1)))
                u_cost = Decimal(str(item_data.get('unit_cost', 0)))
                u_price = Decimal(str(item_data.get('unit_price', 0)))
                calc_type = item_data.get('calculation_type', 'unit')
                width = Decimal(str(item_data.get('width', 0)))
                height = Decimal(str(item_data.get('height', 0)))

                if calc_type == 'area' and width > 0 and height > 0:
                    area = width * height
                    tot_cost = qty * area * u_cost
                    tot_price = qty * area * u_price
                elif calc_type == 'fixed':
                    tot_cost = u_cost
                    tot_price = u_price
                else:
                    tot_cost = qty * u_cost
                    tot_price = qty * u_price

                margin = tot_price - tot_cost
                item_data['unit_cost'] = u_cost
                item_data['total_cost'] = tot_cost
                item_data['unit_price'] = u_price
                item_data['total_price'] = tot_price
                item_data['margin'] = margin
                item_data['sort_order'] = item_data.get('sort_order', idx)

                EstimationItem.objects.create(estimation=instance, **item_data)
                subtotal_cost += tot_cost
                subtotal_price += tot_price

            instance.subtotal_cost = subtotal_cost
            instance.subtotal_price = subtotal_price
            tax = Decimal(str(instance.tax_amount or 0))
            instance.total_price = subtotal_price + tax
            instance.margin_amount = subtotal_price - subtotal_cost
            if subtotal_price > 0:
                instance.margin_percentage = round(((subtotal_price - subtotal_cost) / subtotal_price) * 100, 2)
            else:
                instance.margin_percentage = Decimal('0.00')

        instance.save()
        return instance


# -------------------------------------------------------------------------
# Quotation Serializers
# -------------------------------------------------------------------------
class QuotationItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = QuotationItem
        fields = '__all__'
        read_only_fields = ['quotation']


class QuotationSerializer(serializers.ModelSerializer):
    items = QuotationItemSerializer(many=True, required=False)
    customer_name = serializers.ReadOnlyField(source='customer.name')
    customer_email = serializers.ReadOnlyField(source='customer.email')
    customer_phone = serializers.ReadOnlyField(source='customer.phone')
    job_order_title = serializers.ReadOnlyField(source='job_order.title')
    job_order_code = serializers.ReadOnlyField(source='job_order.order_id')
    bank_name = serializers.ReadOnlyField(source='bank_account.bank_name')
    bank_account_number = serializers.ReadOnlyField(source='bank_account.account_number')
    bank_iban = serializers.ReadOnlyField(source='bank_account.iban')
    converted_invoice_number = serializers.ReadOnlyField(source='converted_invoice.invoice_number')
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Quotation
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'updated_at']

    def get_created_by_name(self, obj):
        if obj.created_by_staff:
            return obj.created_by_staff
        if obj.created_by:
            full = f"{obj.created_by.first_name} {obj.created_by.last_name}".strip()
            return full or obj.created_by.username
        return 'System'

    def create(self, validated_data):
        items_data = validated_data.pop('items', [])
        quotation = Quotation.objects.create(**validated_data)

        calculated_subtotal = Decimal('0.00')
        calculated_tax = Decimal('0.00')

        for idx, item in enumerate(items_data):
            qty = Decimal(str(item.get('quantity', 1)))
            unit_price = Decimal(str(item.get('unit_price', 0)))
            disc_rate = Decimal(str(item.get('discount_rate', 0)))
            tax_rate = Decimal(str(item.get('tax_rate', 15)))

            line_base = qty * unit_price
            line_disc = round(line_base * (disc_rate / Decimal('100')), 2)
            line_taxable = max(Decimal('0.00'), line_base - line_disc)
            line_tax = round(line_taxable * (tax_rate / Decimal('100')), 2)
            line_total = round(line_taxable + line_tax, 2)

            calculated_subtotal += line_taxable
            calculated_tax += line_tax

            QuotationItem.objects.create(
                quotation=quotation,
                description=item.get('description', ''),
                quantity=qty,
                unit=item.get('unit', 'Unit'),
                unit_price=unit_price,
                discount_rate=disc_rate,
                tax_rate=tax_rate,
                tax_amount=line_tax,
                total=line_total,
                sort_order=idx
            )

        if items_data:
            quotation.subtotal = calculated_subtotal
            disc_overall = Decimal(str(quotation.discount_amount or 0))
            net_taxable = max(Decimal('0.00'), calculated_subtotal - disc_overall)
            if calculated_subtotal > Decimal('0.00'):
                adjusted_tax = round(calculated_tax * (net_taxable / calculated_subtotal), 2)
            else:
                adjusted_tax = Decimal('0.00')
            quotation.tax_amount = adjusted_tax
            quotation.total_amount = net_taxable + adjusted_tax
            quotation.save()

        return quotation

    def update(self, instance, validated_data):
        items_data = validated_data.pop('items', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        if items_data is not None:
            instance.items.all().delete()
            calculated_subtotal = Decimal('0.00')
            calculated_tax = Decimal('0.00')

            for idx, item in enumerate(items_data):
                qty = Decimal(str(item.get('quantity', 1)))
                unit_price = Decimal(str(item.get('unit_price', 0)))
                disc_rate = Decimal(str(item.get('discount_rate', 0)))
                tax_rate = Decimal(str(item.get('tax_rate', 15)))

                line_base = qty * unit_price
                line_disc = round(line_base * (disc_rate / Decimal('100')), 2)
                line_taxable = max(Decimal('0.00'), line_base - line_disc)
                line_tax = round(line_taxable * (tax_rate / Decimal('100')), 2)
                line_total = round(line_taxable + line_tax, 2)

                calculated_subtotal += line_taxable
                calculated_tax += line_tax

                QuotationItem.objects.create(
                    quotation=instance,
                    description=item.get('description', ''),
                    quantity=qty,
                    unit=item.get('unit', 'Unit'),
                    unit_price=unit_price,
                    discount_rate=disc_rate,
                    tax_rate=tax_rate,
                    tax_amount=line_tax,
                    total=line_total,
                    sort_order=idx
                )

            instance.subtotal = calculated_subtotal
            disc_overall = Decimal(str(instance.discount_amount or 0))
            net_taxable = max(Decimal('0.00'), calculated_subtotal - disc_overall)
            if calculated_subtotal > Decimal('0.00'):
                adjusted_tax = round(calculated_tax * (net_taxable / calculated_subtotal), 2)
            else:
                adjusted_tax = Decimal('0.00')
            instance.tax_amount = adjusted_tax
            instance.total_amount = net_taxable + adjusted_tax

        instance.save()
        return instance


# -------------------------------------------------------------------------
# Credit Note Serializers
# -------------------------------------------------------------------------
class CreditNoteItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = CreditNoteItem
        fields = '__all__'
        read_only_fields = ['credit_note']


class CreditNoteSerializer(serializers.ModelSerializer):
    items = CreditNoteItemSerializer(many=True, required=False)
    customer_name = serializers.ReadOnlyField(source='customer.name')
    customer_email = serializers.ReadOnlyField(source='customer.email')
    customer_phone = serializers.ReadOnlyField(source='customer.phone')
    invoice_number = serializers.ReadOnlyField(source='invoice.invoice_number')
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = CreditNote
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'updated_at']

    def get_created_by_name(self, obj):
        if obj.created_by_staff:
            return obj.created_by_staff
        if obj.created_by:
            full = f"{obj.created_by.first_name} {obj.created_by.last_name}".strip()
            return full or obj.created_by.username
        return 'System'

    def create(self, validated_data):
        items_data = validated_data.pop('items', [])
        credit_note = CreditNote.objects.create(**validated_data)

        calculated_subtotal = Decimal('0.00')
        calculated_tax = Decimal('0.00')

        for idx, item in enumerate(items_data):
            qty = max(Decimal('0.01'), Decimal(str(item.get('quantity', 1))))
            unit_price = max(Decimal('0.00'), Decimal(str(item.get('unit_price', 0))))
            disc_rate = min(Decimal('100.00'), max(Decimal('0.00'), Decimal(str(item.get('discount_rate', 0)))))
            tax_rate = max(Decimal('0.00'), Decimal(str(item.get('tax_rate', 15))))


            line_base = qty * unit_price
            line_disc = round(line_base * (disc_rate / Decimal('100')), 2)
            line_taxable = max(Decimal('0.00'), line_base - line_disc)
            line_tax = round(line_taxable * (tax_rate / Decimal('100')), 2)
            line_total = round(line_taxable + line_tax, 2)

            calculated_subtotal += line_taxable
            calculated_tax += line_tax

            CreditNoteItem.objects.create(
                credit_note=credit_note,
                description=item.get('description', ''),
                quantity=qty,
                unit=item.get('unit', 'Unit'),
                unit_price=unit_price,
                discount_rate=disc_rate,
                tax_rate=tax_rate,
                tax_amount=line_tax,
                total=line_total,
                sort_order=idx
            )

        if items_data:
            credit_note.subtotal = calculated_subtotal
            disc_overall = Decimal(str(credit_note.discount_amount or 0))
            net_taxable = max(Decimal('0.00'), calculated_subtotal - disc_overall)
            if calculated_subtotal > Decimal('0.00'):
                adjusted_tax = round(calculated_tax * (net_taxable / calculated_subtotal), 2)
            else:
                adjusted_tax = Decimal('0.00')
            credit_note.tax_amount = adjusted_tax
            credit_note.total_amount = net_taxable + adjusted_tax
            credit_note.save()

        return credit_note

    def update(self, instance, validated_data):
        items_data = validated_data.pop('items', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        if items_data is not None:
            instance.items.all().delete()
            calculated_subtotal = Decimal('0.00')
            calculated_tax = Decimal('0.00')

            for idx, item in enumerate(items_data):
                qty = max(Decimal('0.01'), Decimal(str(item.get('quantity', 1))))
                unit_price = max(Decimal('0.00'), Decimal(str(item.get('unit_price', 0))))
                disc_rate = min(Decimal('100.00'), max(Decimal('0.00'), Decimal(str(item.get('discount_rate', 0)))))
                tax_rate = max(Decimal('0.00'), Decimal(str(item.get('tax_rate', 15))))


                line_base = qty * unit_price
                line_disc = round(line_base * (disc_rate / Decimal('100')), 2)
                line_taxable = max(Decimal('0.00'), line_base - line_disc)
                line_tax = round(line_taxable * (tax_rate / Decimal('100')), 2)
                line_total = round(line_taxable + line_tax, 2)

                calculated_subtotal += line_taxable
                calculated_tax += line_tax

                CreditNoteItem.objects.create(
                    credit_note=instance,
                    description=item.get('description', ''),
                    quantity=qty,
                    unit=item.get('unit', 'Unit'),
                    unit_price=unit_price,
                    discount_rate=disc_rate,
                    tax_rate=tax_rate,
                    tax_amount=line_tax,
                    total=line_total,
                    sort_order=idx
                )

            instance.subtotal = calculated_subtotal
            disc_overall = Decimal(str(instance.discount_amount or 0))
            net_taxable = max(Decimal('0.00'), calculated_subtotal - disc_overall)
            if calculated_subtotal > Decimal('0.00'):
                adjusted_tax = round(calculated_tax * (net_taxable / calculated_subtotal), 2)
            else:
                adjusted_tax = Decimal('0.00')
            instance.tax_amount = adjusted_tax
            instance.total_amount = net_taxable + adjusted_tax

        instance.save()
        return instance


# -------------------------------------------------------------------------
# Delivery Note Serializers
# -------------------------------------------------------------------------
class DeliveryNoteItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeliveryNoteItem
        fields = '__all__'
        read_only_fields = ['delivery_note']


class DeliveryNoteSerializer(serializers.ModelSerializer):
    items = DeliveryNoteItemSerializer(many=True, required=False)
    customer_name = serializers.ReadOnlyField(source='customer.name')
    customer_email = serializers.ReadOnlyField(source='customer.email')
    customer_phone = serializers.ReadOnlyField(source='customer.phone')
    job_order_title = serializers.ReadOnlyField(source='job_order.title')
    job_order_code = serializers.ReadOnlyField(source='job_order.order_id')
    invoice_number = serializers.ReadOnlyField(source='invoice.invoice_number')
    created_by_name = serializers.SerializerMethodField()

    class Meta:
        model = DeliveryNote
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'updated_at']

    def get_created_by_name(self, obj):
        if obj.created_by_staff:
            return obj.created_by_staff
        if obj.created_by:
            full = f"{obj.created_by.first_name} {obj.created_by.last_name}".strip()
            return full or obj.created_by.username
        return 'System'

    def create(self, validated_data):
        items_data = validated_data.pop('items', [])
        delivery_note = DeliveryNote.objects.create(**validated_data)

        for idx, item in enumerate(items_data):
            qty = Decimal(str(item.get('quantity', 1)))
            u_price = Decimal(str(item.get('unit_price', 0))) if item.get('unit_price') else Decimal('0.00')
            tot = Decimal(str(item.get('total', qty * u_price))) if item.get('total') else (qty * u_price)

            DeliveryNoteItem.objects.create(
                delivery_note=delivery_note,
                description=item.get('description', ''),
                quantity=qty,
                unit=item.get('unit', 'Unit'),
                packages_count=item.get('packages_count', ''),
                package_type=item.get('package_type', ''),
                unit_price=u_price,
                total=tot,
                remarks=item.get('remarks', ''),
                sort_order=idx
            )

        return delivery_note

    def update(self, instance, validated_data):
        items_data = validated_data.pop('items', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)

        if items_data is not None:
            instance.items.all().delete()
            for idx, item in enumerate(items_data):
                qty = Decimal(str(item.get('quantity', 1)))
                u_price = Decimal(str(item.get('unit_price', 0))) if item.get('unit_price') else Decimal('0.00')
                tot = Decimal(str(item.get('total', qty * u_price))) if item.get('total') else (qty * u_price)

                DeliveryNoteItem.objects.create(
                    delivery_note=instance,
                    description=item.get('description', ''),
                    quantity=qty,
                    unit=item.get('unit', 'Unit'),
                    packages_count=item.get('packages_count', ''),
                    package_type=item.get('package_type', ''),
                    unit_price=u_price,
                    total=tot,
                    remarks=item.get('remarks', ''),
                    sort_order=idx
                )

        instance.save()
        return instance


class RecycleBinItemSerializer(serializers.ModelSerializer):
    entity_type_display = serializers.CharField(source='get_entity_type_display', read_only=True)
    deleted_by_name = serializers.SerializerMethodField()
    restored_by_name = serializers.SerializerMethodField()
    modules = serializers.SerializerMethodField()

    class Meta:
        model = RecycleBinItem
        fields = [
            'id',
            'entity_type',
            'entity_type_display',
            'modules',
            'model_name',
            'original_id',
            'item_name',
            'item_summary',
            'item_data',
            'deleted_by',
            'deleted_by_name',
            'deleted_at',
            'can_restore',
            'is_restored',
            'restored_at',
            'restored_by',
            'restored_by_name',
        ]
        read_only_fields = ['id', 'deleted_at', 'restored_at', 'deleted_by_name', 'restored_by_name', 'modules']

    def get_modules(self, obj):
        from .recycle_bin import get_modules_for_entity_type
        return get_modules_for_entity_type(obj.entity_type)

    def get_deleted_by_name(self, obj):
        if obj.deleted_by:
            return obj.deleted_by.get_full_name() or obj.deleted_by.username
        return obj.deleted_by_name or 'System User'

    def get_restored_by_name(self, obj):
        if obj.restored_by:
            return obj.restored_by.get_full_name() or obj.restored_by.username
        return obj.restored_by_name or ''

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.model_name == 'CashBookEntry' or instance.entity_type == 'cashbook_entry':
            fields = (instance.item_data or {}).get('fields', {})
            remark = fields.get('remark') or fields.get('description') or ''
            party = fields.get('party_name') or fields.get('staff_name') or ''
            category = fields.get('category') or ''
            payment_mode = fields.get('payment_mode') or ''
            account = fields.get('bank_account_name') or fields.get('petty_cash_account_name') or ''
            ref = fields.get('reference_number') or ''
            amount = fields.get('amount') or 0
            date_str = fields.get('date') or ''
            entry_type_raw = str(fields.get('entry_type') or 'out').lower()
            direction = 'Credit (Inflow)' if entry_type_raw == 'in' else 'Debit (Outflow)'
            short_dir = 'In' if entry_type_raw == 'in' else 'Out'
            
            title = remark or party or category or 'Cashbook Transaction'
            party_suffix = f" [{party}]" if (party and remark and party.lower() not in remark.lower()) else ""
            data['item_name'] = f"{short_dir}: {title} ({amount} SAR){party_suffix}"
            
            summary_parts = [f"Date: {date_str}", f"Amount: {amount} SAR", f"Type: {direction}"]
            if category:
                summary_parts.append(f"Category: {category}")
            if party and party != title:
                summary_parts.append(f"Party: {party}")
            if payment_mode:
                summary_parts.append(f"Mode: {payment_mode}")
            if account:
                summary_parts.append(f"Account: {account}")
            if ref:
                summary_parts.append(f"Ref #: {ref}")
            if remark and remark != title:
                summary_parts.append(f"Remark: {remark}")
                
            data['item_summary'] = " | ".join(summary_parts)
        return data


class EnquiryFollowUpSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    outcome_display = serializers.CharField(source='get_outcome_display', read_only=True)
    contact_mode_display = serializers.CharField(source='get_contact_mode_display', read_only=True)

    class Meta:
        model = EnquiryFollowUp
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at']


class EnquirySerializer(serializers.ModelSerializer):
    follow_ups = EnquiryFollowUpSerializer(many=True, read_only=True)
    customer_detail = CustomerSerializer(source='customer', read_only=True)
    salesperson_detail = serializers.SerializerMethodField()
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    assigned_to_name = serializers.ReadOnlyField(source='assigned_to.username')
    channel_display = serializers.CharField(source='get_channel_display', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    cancellation_reason_display = serializers.CharField(source='get_cancellation_reason_display', read_only=True)
    converted_job_order_title = serializers.ReadOnlyField(source='converted_job_order.title')
    converted_quotation_number = serializers.ReadOnlyField(source='converted_quotation.quotation_number')

    class Meta:
        model = Enquiry
        fields = '__all__'
        read_only_fields = ['enquiry_number', 'created_by', 'created_at', 'updated_at']


class LabourPriceQuoteSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    job_order_title = serializers.ReadOnlyField(source='job_order.title')
    job_order_number = serializers.ReadOnlyField(source='job_order.order_id')

    class Meta:
        model = LabourPriceQuote
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'updated_at']


class VendorPriceQuoteSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    vendor_phone = serializers.ReadOnlyField(source='vendor.phone')

    class Meta:
        model = VendorPriceQuote
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'updated_at']


class CustomerWorkRecordSerializer(serializers.ModelSerializer):
    created_by_name = serializers.ReadOnlyField(source='created_by.username')
    customer_phone = serializers.ReadOnlyField(source='customer.phone')
    customer_company = serializers.ReadOnlyField(source='customer.company_name')

    class Meta:
        model = CustomerWorkRecord
        fields = '__all__'
        read_only_fields = ['created_by', 'created_at', 'updated_at']


