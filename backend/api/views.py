from django.shortcuts import render
from django.http import HttpResponse
from django.db import transaction
from rest_framework import viewsets, permissions, status, views
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated, IsAdminUser
from django.db.models import Sum, Count, Q, F, DecimalField, Subquery, OuterRef, Case, When, Value, BooleanField, Prefetch
from django.db.models.functions import TruncMonth, Coalesce
from django.utils import timezone
import datetime
import logging
from decimal import Decimal
from django.contrib.auth import get_user_model

logger = logging.getLogger(__name__)

from .rules_engine import (
    resolve_shift_for_user, match_punches_to_segments,
    calculate_timesheet_day, apply_timesheet_day, resolve_rate,
    get_riyadh_datetime, is_date_rest_day, RIYADH_TZ
)
from .models import (
    Shift, ShiftSegment, ShiftAssignment, ShiftOverride, Holiday, PayrollSettings,
    EmployeeOTRate, StaffPunch, TimesheetSegment, KioskHeartbeat, BiometricEnrollment, AuditLog
)
from .serializers import (
    ShiftSerializer, ShiftAssignmentSerializer, ShiftOverrideSerializer,
    HolidaySerializer, PayrollSettingsSerializer, EmployeeOTRateSerializer,
    StaffPunchSerializer, TimesheetSegmentSerializer, KioskHeartbeatSerializer,
    BiometricEnrollmentSerializer, AuditLogSerializer
)
from .device_auth import IsKioskDeviceOrAuthenticated
from .models import (Customer, Vendor, JobOrder, PendingJobOrder, CustomerPayment, VendorPayment, 
                    Expense, SiteSettings, PaymentRequest, ExpenseCategory, ExpenseType, Labour, ExcludedJobTitle,
                    PlanningTool, PlanningWorker, ProjectPlan, SalaryPayment,
                    CashBook, CashBookEntry, StaffTimesheet, BankAccount, PettyCashAccount,
                    Invoice, InvoiceItem, CustomFormField,
                    MaterialCategory, Material, Estimation, EstimationItem,
                    Quotation, QuotationItem, CreditNote, CreditNoteItem, DeliveryNote, DeliveryNoteItem,
                    Notification, RecycleBinItem, Enquiry, EnquiryFollowUp, Salesperson,
                    LabourPriceQuote, VendorPriceQuote, CustomerWorkRecord)
from .serializers import (CustomerSerializer, VendorSerializer, JobOrderSerializer, PendingJobOrderSerializer, 
                        CustomerPaymentSerializer, VendorPaymentSerializer,
                        ExpenseSerializer, SiteSettingsSerializer,
                        JobOrderLookupSerializer, PaymentRequestSerializer,
                        ExpenseCategorySerializer, ExpenseTypeSerializer, LabourSerializer,
                        PlanningToolSerializer, PlanningWorkerSerializer, ProjectPlanSerializer,
                        SalaryPaymentSerializer, CashBookSerializer, CashBookEntrySerializer,
                        StaffTimesheetSerializer, BankAccountSerializer, PettyCashAccountSerializer,
                        StaffPettyCashAccountSerializer,
                        InvoiceSerializer, InvoiceItemSerializer, CustomFormFieldSerializer,
                        MaterialCategorySerializer, MaterialSerializer,
                        EstimationSerializer, EstimationItemSerializer,
                        QuotationSerializer, QuotationItemSerializer,
                        CreditNoteSerializer, CreditNoteItemSerializer,
                        DeliveryNoteSerializer, DeliveryNoteItemSerializer,
                        NotificationSerializer, RecycleBinItemSerializer,
                        EnquirySerializer, EnquiryFollowUpSerializer, SalespersonSerializer,
                        LabourPriceQuoteSerializer, VendorPriceQuoteSerializer,
                        CustomerWorkRecordSerializer)
from .ledger import build_customer_ledger, build_vendor_ledger, build_statement_payload

def is_admin_user(user):
    return bool(user and user.is_authenticated and (user.is_superuser or user.is_staff or getattr(user, 'role', '') == 'Admin'))

def is_cash_staff_user(user):
    if not user or not user.is_authenticated:
        return False
    if is_admin_user(user):
        return False
    normalized = [str(p).lower() for p in (getattr(user, 'access_list', None) or [])]
    return bool('cash_staff' in normalized or 'cashbook_staff' in normalized)

def has_module_access(user, module):
    """
    Checks if a user has access to a given module ('erp', 'accounting', 'cashbook', 'other').
    Admin/Staff/is_superuser always has access to all modules.
    For non-admin, checks user's access_list.
    """
    if not user or not user.is_authenticated:
        return False
    if is_admin_user(user):
        return True
    if module == 'other':
        return False  # module 'other' is admin-only
    access_list = [str(p).lower() for p in (getattr(user, 'access_list', None) or [])]
    if module == 'cashbook':
        return 'cashbook' in access_list or 'cash_staff' in access_list or 'cashbook_staff' in access_list or any(p in access_list for p in ['expenses', 'labour', 'salesmen', 'banks', 'recycle_bin'])
    elif module == 'accounting':
        return 'accounting' in access_list or any(p in access_list for p in ['customers', 'vendors', 'estimations', 'quotations', 'invoices', 'credit_notes', 'reports', 'accounting_settings', 'recycle_bin'])
    elif module == 'erp':
        return 'erp' in access_list or any(p in access_list for p in ['dashboard', 'enquiries', 'jobs', 'planning', 'delivery_notes', 'settings', 'recycle_bin'])
    return False

class IsAdminRoleUser(permissions.BasePermission):
    """
    Permission check for users with role = 'Admin', staff, or superuser.
    """
    def has_permission(self, request, view):
        return is_admin_user(request.user)

class HasCashbookAccess(permissions.BasePermission):
    """
    Permission check: Admin/Staff or users with any Cashbook module permission in access_list.
    """
    def has_permission(self, request, view):
        return has_module_access(request.user, 'cashbook')

class IsAdminOnly(permissions.BasePermission):
    """
    Strict permission class: grants access only to Administrators/Staff.
    """
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and is_admin_user(request.user))


class HasSalaryAccess(permissions.BasePermission):
    """
    Permission check: Admin/Staff or users with salary/hr/payroll in their access_list.
    Blocks unauthorized employees from reading executive or company payroll data.
    """
    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if is_admin_user(user):
            return True
        access_list = getattr(user, 'access_list', None) or []
        return any(k in access_list for k in ['salary', 'salaries', 'hr', 'payroll', 'accounting', 'cashbook', 'banks'])


class CustomerViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        jobs_sub = JobOrder.objects.filter(customer=OuterRef('pk')).exclude(status='Cancelled').values('customer').annotate(total=Sum('total_amount')).values('total')[:1]
        invs_sub = Invoice.objects.filter(customer=OuterRef('pk'), job_order__isnull=True).exclude(status__in=['Draft', 'Cancelled']).values('customer').annotate(total=Sum('total_amount')).values('total')[:1]
        cns_sub = CreditNote.objects.filter(customer=OuterRef('pk')).exclude(status__in=['Draft', 'Cancelled']).values('customer').annotate(total=Sum('total_amount')).values('total')[:1]
        pays_sub = CustomerPayment.objects.filter(customer=OuterRef('pk')).exclude(payment_type__in=['refund', 'credit_note']).values('customer').annotate(total=Sum('amount')).values('total')[:1]

        adv_sub = CustomerPayment.objects.filter(customer=OuterRef('pk'), payment_type='advance').values('customer').annotate(total=Sum('amount')).values('total')[:1]

        qs = Customer.objects.annotate(
            total_billed=Coalesce(Subquery(jobs_sub), Decimal('0'), output_field=DecimalField()) + Coalesce(Subquery(invs_sub), Decimal('0'), output_field=DecimalField()) - Coalesce(Subquery(cns_sub), Decimal('0'), output_field=DecimalField()),
            paid_amount=Coalesce(Subquery(pays_sub), Decimal('0'), output_field=DecimalField()),
            advance_paid=Coalesce(Subquery(adv_sub), Decimal('0'), output_field=DecimalField())
        ).select_related('created_by', 'salesperson').prefetch_related('credit_notes', 'payments').order_by('name')

        # Customers are company-wide; visible to all authenticated users
        salesperson_id = self.request.query_params.get('salesperson')
        if salesperson_id and str(salesperson_id).lower() != 'all':
            qs = qs.filter(salesperson_id=salesperson_id)

        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(
                Q(name__icontains=search) |
                Q(company_name__icontains=search) |
                Q(email__icontains=search) |
                Q(phone__icontains=search) |
                Q(address__icontains=search) |
                Q(salesperson__name__icontains=search)
            )
        pending_only = self.request.query_params.get('pending_only')
        if pending_only == 'true':
            qs = qs.filter(total_billed__gt=F('paid_amount'))
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def list(self, request, *args, **kwargs):
        if request.query_params.get('nopage') == 'true':
            queryset = self.filter_queryset(self.get_queryset())
            serializer = self.get_serializer(queryset, many=True)
            return Response(serializer.data)
        return super().list(request, *args, **kwargs)

    @action(detail=False, methods=['get'])
    def summary(self, request):
        # Company-wide customer summary metrics strictly aligned with customer balances (SQL-aggregated, no N+1)
        qs = self.filter_queryset(self.get_queryset())
        rows = list(qs.values('id', 'payable_amount', 'total_billed', 'paid_amount'))
        cust_ids = [r['id'] for r in rows]
        refund_map = {}
        if cust_ids:
            for r in (
                CustomerPayment.objects.filter(customer_id__in=cust_ids, payment_type='refund')
                .values('customer_id')
                .annotate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))
            ):
                refund_map[r['customer_id']] = float(r['tot'] or 0)

        total_billed = 0.0
        total_collected = 0.0
        total_credit_due = 0.0
        total_payable = 0.0
        pending_count = 0
        for r in rows:
            tb = max(0.0, round(float(r['total_billed'] or 0), 2))
            pa = max(0.0, round(float(r['paid_amount'] or 0), 2))
            due = max(0.0, round(tb - pa, 2))
            base_pay = float(r['payable_amount'] or 0)
            rem_pay = max(0.0, round(base_pay - refund_map.get(r['id'], 0.0), 2))
            total_billed += tb
            total_collected += pa
            total_credit_due += due
            total_payable += rem_pay
            if due > 0.01:
                pending_count += 1

        return Response({
            'total_billed': round(total_billed, 2),
            'paid_amount': round(total_collected, 2),
            'pending_balance': round(total_credit_due, 2),
            'total_credit_due': round(total_credit_due, 2),
            'total_count': len(rows),
            'pending_count': pending_count,
            'total_payable': round(total_payable, 2)
        })

    @action(detail=True, methods=['get'], url_path='statement')
    def statement(self, request, pk=None):
        customer = self.get_object()
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        search = request.query_params.get('search')
        payload = build_statement_payload('customer', customer, start_date=start_date, end_date=end_date, search=search)
        return Response(payload)

    @action(detail=True, methods=['get'], url_path='transactions')
    def transactions(self, request, pk=None):
        customer = self.get_object()
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        search = request.query_params.get('search')
        ledger_data = build_customer_ledger(customer, start_date=start_date, end_date=end_date, search=search)
        return Response({
            'count': len(ledger_data['rows']),
            'results': ledger_data['rows'],
            'totals': ledger_data['totals'],
            'opening_balance': ledger_data['opening_balance'],
            'closing_balance': ledger_data['closing_balance'],
            'customer': ledger_data['customer'],
            'period': ledger_data['period'],
        })

    @action(detail=True, methods=['get'], url_path='statement-pdf')
    def statement_pdf(self, request, pk=None):
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        from django.http import HttpResponse

        customer = self.get_object()
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        search = request.query_params.get('search')
        payload = build_statement_payload('customer', customer, start_date=start_date, end_date=end_date, search=search)

        pdf_bytes = universal_pdf_generator.generate_statement_pdf(payload)
        filename = format_dynamic_filename('customer_statement', f"C{customer.id:04d}", customer.name)
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response

class VendorViewSet(viewsets.ModelViewSet):
    serializer_class = VendorSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        # Vendors are company-wide; visible to all authenticated users
        qs = Vendor.objects.all().select_related('created_by').prefetch_related(
            'labours', 'job_orders', 'job_orders__expenses', 'expenses', 'payments'
        ).order_by('name')
        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(
                Q(name__icontains=search) |
                Q(company__icontains=search) |
                Q(email__icontains=search) |
                Q(phone__icontains=search) |
                Q(address__icontains=search)
            )
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    def list(self, request, *args, **kwargs):
        if request.query_params.get('nopage') == 'true':
            queryset = self.filter_queryset(self.get_queryset())
            serializer = self.get_serializer(queryset, many=True)
            return Response(serializer.data)
        return super().list(request, *args, **kwargs)

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        qs = self.filter_queryset(self.get_queryset())
        total_vendors = qs.count()
        total_billed = 0.0
        total_paid = 0.0
        total_due = 0.0
        payables_due_count = 0
        settled_count = 0

        for v in qs:
            lab_sum = sum(float(l.payment_amount or 0) for l in v.labours.all())
            ob = float(v.opening_balance or 0)
            job_orders = [j for j in v.job_orders.all() if j.status != 'Cancelled']
            assigned_job_ids = set()
            job_assigned_sum = 0.0
            for j in job_orders:
                assigned_job_ids.add(j.id)
                j_amt = float(j.total_amount or 0)
                j_exps = sum(float(e.amount or 0) for e in j.expenses.all() if e.vendor_id == v.id)
                job_assigned_sum += j_amt + j_exps
            other_exp_sum = sum(float(e.amount or 0) for e in v.expenses.all() if e.job_order_id not in assigned_job_ids)
            billed = round(job_assigned_sum + other_exp_sum + lab_sum + ob, 2)
            paid = round(sum(float(p.amount or 0) for p in v.payments.all()), 2)
            due = max(0.0, billed - paid)

            total_billed += billed
            total_paid += paid
            total_due += due
            if due > 0.01:
                payables_due_count += 1
            else:
                settled_count += 1

        return Response({
            'total_vendors': total_vendors,
            'total_billed': round(total_billed, 2),
            'total_disbursed': round(total_paid, 2),
            'total_payables_due': round(total_due, 2),
            'payables_due_count': payables_due_count,
            'settled_count': settled_count
        })

    @action(detail=True, methods=['get'], url_path='statement')
    def statement(self, request, pk=None):
        vendor = self.get_object()
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        search = request.query_params.get('search')
        payload = build_statement_payload('vendor', vendor, start_date=start_date, end_date=end_date, search=search)
        return Response(payload)

    @action(detail=True, methods=['get'], url_path='job-finances')
    def job_finances(self, request, pk=None):
        """Return exact billed, paid, and due totals for this vendor (optionally scoped to a job_order)."""
        vendor = self.get_object()
        job_order_id = request.query_params.get('job_order')
        overall_paid = round(sum(float(p.amount or 0) for p in vendor.payments.all()), 2)
        unallocated_paid = round(sum(float(p.amount or 0) for p in vendor.payments.filter(job_order__isnull=True)), 2)

        billed = 0.0
        paid = 0.0
        due = 0.0
        if job_order_id:
            job = JobOrder.objects.filter(pk=job_order_id).first()
            is_assigned = bool(job and job.vendor_id == vendor.id and job.status != 'Cancelled')
            job_contract = float(job.total_amount or 0) if is_assigned else 0.0
            exp_billed = sum(float(e.amount or 0) for e in Expense.objects.filter(vendor=vendor, job_order_id=job_order_id))
            billed = round(job_contract + exp_billed, 2)
            paid = round(sum(float(p.amount or 0) for p in VendorPayment.objects.filter(vendor=vendor, job_order_id=job_order_id)), 2)
            due = round(max(0.0, billed - paid), 2)

        return Response({
            'billed': billed,
            'paid': paid,
            'due': due,
            'overall_paid': overall_paid,
            'unallocated_paid': unallocated_paid,
        })

    @action(detail=True, methods=['get'], url_path='transactions')
    def transactions(self, request, pk=None):
        vendor = self.get_object()
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        search = request.query_params.get('search')
        ledger_data = build_vendor_ledger(vendor, start_date=start_date, end_date=end_date, search=search)
        return Response({
            'count': len(ledger_data['rows']),
            'results': ledger_data['rows'],
            'totals': ledger_data['totals'],
            'opening_balance': ledger_data['opening_balance'],
            'closing_balance': ledger_data['closing_balance'],
            'vendor': ledger_data['vendor'],
            'period': ledger_data['period'],
        })

    @action(detail=True, methods=['get'], url_path='statement-pdf')
    def statement_pdf(self, request, pk=None):
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        from django.http import HttpResponse

        vendor = self.get_object()
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        search = request.query_params.get('search')
        payload = build_statement_payload('vendor', vendor, start_date=start_date, end_date=end_date, search=search)

        pdf_bytes = universal_pdf_generator.generate_statement_pdf(payload)
        filename = format_dynamic_filename('vendor_statement', f"V{vendor.id:04d}", vendor.name)
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response

class JobOrderViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]

    JOB_AUDIT_FIELDS = [
        ('order_id', 'Job Order ID'),
        ('title', 'Title'),
        ('customer', 'Customer'),
        ('vendor', 'Vendor'),
        ('status', 'Status'),
        ('total_amount', 'Estimated Total'),
        ('advance_amount', 'Advance Amount'),
        ('project_name', 'Project Name'),
        ('salesperson', 'Salesperson'),
        ('invoice_number', 'Invoice No.'),
        ('quotation_number', 'Quotation No.'),
        ('assigned_to', 'Assigned To'),
        ('description', 'Description'),
        ('attachment_name', 'Attachment'),
    ]
    JOB_AUDIT_NUMERIC_FIELDS = {'total_amount', 'advance_amount'}

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        if self.action in ('list', 'retrieve'):
            counts_qs = (
                AuditLog.objects.filter(model_name='JobOrder', action='JOB_ORDER_EDIT')
                .values('record_id')
                .annotate(cnt=Count('id'))
            )
            ctx['job_edit_counts'] = {str(row['record_id']): row['cnt'] for row in counts_qs}
        return ctx

    def _snapshot_job_order_for_audit(self, job):
        if not job:
            return {}
        return {
            'order_id': job.order_id or '',
            'title': job.title or '',
            'description': job.description or '',
            'customer': job.customer.name if job.customer else '',
            'vendor': job.vendor.name if job.vendor else '',
            'status': job.status or '',
            'total_amount': float(job.total_amount or 0),
            'advance_amount': float(job.advance_amount or 0),
            'project_name': job.project_name or '',
            'salesperson': job.salesperson.name if job.salesperson else (job.salesperson_name or ''),
            'invoice_number': job.invoice_number or '',
            'quotation_number': job.quotation_number or '',
            'assigned_to': (job.assigned_to.get_full_name() or job.assigned_to.username) if job.assigned_to else '',
            'attachment_name': job.attachment_name or '',
        }

    def _diff_job_order_snapshots(self, old_snap, new_snap):
        changes = []
        notes = []
        old_snap = old_snap if isinstance(old_snap, dict) else {}
        new_snap = new_snap if isinstance(new_snap, dict) else {}
        for key, label in self.JOB_AUDIT_FIELDS:
            o_val = old_snap.get(key)
            n_val = new_snap.get(key)
            if key in self.JOB_AUDIT_NUMERIC_FIELDS:
                o_num = float(o_val or 0)
                n_num = float(n_val or 0)
                if abs(o_num - n_num) > 0.001:
                    o_disp = f"SAR {o_num:,.2f}"
                    n_disp = f"SAR {n_num:,.2f}"
                    changes.append({'field': key, 'label': label, 'old': o_disp, 'new': n_disp})
                    notes.append(f"{label}: {o_num:,.2f} -> {n_num:,.2f}")
            else:
                o_str = str(o_val or '').strip()
                n_str = str(n_val or '').strip()
                if o_str != n_str:
                    changes.append({'field': key, 'label': label, 'old': o_str or '—', 'new': n_str or '—'})
                    notes.append(f"{label}: {o_str or '-'} -> {n_str or '-'}")
        return changes, notes

    def _record_job_order_edit_audit(self, user, old_snap, updated_job):
        if not updated_job or not old_snap:
            return
        new_snap = self._snapshot_job_order_for_audit(updated_job)
        changes, notes = self._diff_job_order_snapshots(old_snap, new_snap)
        if not changes:
            return
        AuditLog.objects.create(
            action='JOB_ORDER_EDIT',
            model_name='JobOrder',
            record_id=str(updated_job.id),
            user=user if (user and user.is_authenticated) else None,
            old_value=old_snap,
            new_value=new_snap,
            note='; '.join(notes),
        )

    def list(self, request, *args, **kwargs):
        if request.query_params.get('nopage') == 'true':
            queryset = self.filter_queryset(self.get_queryset())
            serializer = self.get_serializer(queryset, many=True)
            return Response(serializer.data)
        return super().list(request, *args, **kwargs)

    def get_queryset(self):
        queryset = JobOrder.objects.all().select_related(
            'customer', 'vendor', 'created_by', 'assigned_to', 'assigned_by', 'salesperson'
        )
        if self.action == 'list':
            queryset = queryset.annotate(
                _has_attachment_db=Case(
                    When(~Q(attachment=''), then=Value(True)),
                    default=Value(False),
                    output_field=BooleanField()
                )
            ).defer('attachment').prefetch_related('customer_payments')
        elif self.action not in ['financial_details', 'pdf']:
            queryset = queryset.prefetch_related(
                'customer_payments',
                'customer_payments__cashbook_entries__bank_account',
                'customer_payments__cashbook_entries__petty_cash_account'
            )
        
        user = self.request.user

        # Detail actions (retrieve, update, partial_update, destroy, accept_job_order, cancel_job_order, credit_summary, etc.)
        # should not be restricted by list-scoping filters.
        if self.action not in ['list', 'summary']:
            if not is_admin_user(user):
                queryset = queryset.filter(
                    Q(created_by=user) | Q(assigned_by=user) | Q(assigned_to=user)
                )
            return queryset

        view_scope = self.request.query_params.get('view_scope')
        if view_scope == 'assigned_history':
            queryset = queryset.filter(
                Q(assigned_to__isnull=False) |
                Q(assigned_by__isnull=False) |
                ~Q(assignment_status='unassigned')
            )
            if not is_admin_user(user):
                queryset = queryset.filter(
                    Q(created_by=user) | Q(assigned_by=user) | Q(assigned_to=user)
                )
            assign_status_filter = self.request.query_params.get('assignment_status')
            if assign_status_filter and assign_status_filter != 'all':
                queryset = queryset.filter(assignment_status=assign_status_filter)
            staff_filter = self.request.query_params.get('assigned_by_staff')
            if staff_filter and staff_filter != 'all':
                if str(staff_filter).isdigit():
                    queryset = queryset.filter(assigned_by_id=staff_filter)
                else:
                    queryset = queryset.filter(
                        Q(assigned_by__username__iexact=staff_filter) |
                        Q(original_creator_name__icontains=staff_filter)
                    )
            assigned_to_filter = self.request.query_params.get('assigned_to_staff')
            if assigned_to_filter and assigned_to_filter != 'all':
                if str(assigned_to_filter).isdigit():
                    queryset = queryset.filter(assigned_to_id=assigned_to_filter)
        elif not is_admin_user(user):
            # Staff member: sees unaccepted jobs they created, plus jobs they assigned that have a pending cancellation request
            queryset = queryset.filter(
                (Q(created_by=user) & ~Q(assignment_status='accepted')) |
                Q(assigned_by=user, cancellation_status='pending')
            )
        else:
            # Administrator: can view 'assigned' (delegated pending from staff), or common job orders
            if view_scope == 'assigned':
                queryset = queryset.filter(assignment_status='pending')
                staff_filter = self.request.query_params.get('assigned_by_staff')
                if staff_filter and staff_filter != 'all':
                    if str(staff_filter).isdigit():
                        queryset = queryset.filter(assigned_by_id=staff_filter)
                    else:
                        queryset = queryset.filter(
                            Q(assigned_by__username__iexact=staff_filter) |
                            Q(original_creator_name__icontains=staff_filter)
                        )
            elif view_scope != 'all' and not self.request.query_params.get('nopage') and not self.request.query_params.get('customer') and not self.request.query_params.get('vendor'):
                # Default main list view for admins: show all common active/accepted company job orders
                # (exclude only pending delegations from staff which are reviewed in the 'assigned' tab)
                queryset = queryset.exclude(assignment_status='pending')

        customer_id = self.request.query_params.get('customer')
        if customer_id and str(customer_id).lower() != 'all':
            if str(customer_id).isdigit():
                queryset = queryset.filter(customer_id=customer_id)
            else:
                queryset = queryset.filter(customer__name=customer_id)

        created_by_param = self.request.query_params.get('created_by')
        if created_by_param and str(created_by_param).lower() != 'all':
            if str(created_by_param).isdigit():
                from accounts.models import CustomUser
                matched_user = CustomUser.objects.filter(id=created_by_param).first()
                user_q = Q(created_by_id=created_by_param) | Q(assigned_by_id=created_by_param)
                if matched_user:
                    uname = matched_user.username
                    full = f"{matched_user.first_name} {matched_user.last_name}".strip()
                    user_q |= Q(created_by_staff__icontains=uname) | Q(original_creator_name__icontains=uname)
                    if full:
                        user_q |= Q(created_by_staff__icontains=full) | Q(original_creator_name__icontains=full)
                queryset = queryset.filter(user_q)
            else:
                queryset = queryset.filter(
                    Q(created_by__username__iexact=created_by_param) |
                    Q(created_by_staff__icontains=created_by_param) |
                    Q(original_creator_name__icontains=created_by_param) |
                    Q(assigned_by__username__iexact=created_by_param)
                )

        salesperson_id = self.request.query_params.get('salesperson')
        if salesperson_id and str(salesperson_id).lower() != 'all':
            if str(salesperson_id).isdigit():
                sp_obj = Salesperson.objects.filter(id=salesperson_id).first()
                sp_q = Q(salesperson_id=salesperson_id)
                if sp_obj:
                    sp_q |= Q(salesperson_name__icontains=sp_obj.name)
                queryset = queryset.filter(sp_q)
            else:
                queryset = queryset.filter(
                    Q(salesperson__name__iexact=salesperson_id) |
                    Q(salesperson_name__icontains=salesperson_id)
                )

        needs_distinct = False
        vendor_id = self.request.query_params.get('vendor')
        if vendor_id and str(vendor_id).lower() != 'all':
            needs_distinct = True
            if str(vendor_id).isdigit():
                queryset = queryset.filter(
                    Q(vendor_id=vendor_id) |
                    Q(expenses__vendor_id=vendor_id) |
                    Q(vendor_payments__vendor_id=vendor_id)
                )
            else:
                queryset = queryset.filter(
                    Q(vendor__name=vendor_id) |
                    Q(expenses__vendor__name=vendor_id) |
                    Q(vendor_payments__vendor__name=vendor_id)
                )
            
        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)
            
        search_query = self.request.query_params.get('search')
        if search_query:
            queryset = queryset.filter(
                Q(title__icontains=search_query) |
                Q(order_id__icontains=search_query) |
                Q(customer__name__icontains=search_query) |
                Q(vendor__name__icontains=search_query) |
                Q(salesperson__name__icontains=search_query) |
                Q(salesperson_name__icontains=search_query) |
                Q(assigned_to__username__icontains=search_query) |
                Q(assigned_to__first_name__icontains=search_query) |
                Q(assigned_by__username__icontains=search_query) |
                Q(assigned_by__first_name__icontains=search_query) |
                Q(original_creator_name__icontains=search_query)
            )
            
        payment_status = self.request.query_params.get('payment_status')
        if payment_status:
            queryset = queryset.annotate(
                total_paid=Coalesce(Sum('customer_payments__amount'), Decimal('0'), output_field=DecimalField())
            )
            if payment_status == 'paid':
                queryset = queryset.filter(total_amount__lte=F('total_paid'))
            elif payment_status == 'unpaid':
                queryset = queryset.filter(total_amount__gt=F('total_paid'))

        ordering = self.request.query_params.get('ordering')
        default_order = ('-assigned_at', '-created_at') if view_scope == 'assigned_history' else ('-created_at',)
        if ordering:
            valid_orderings = {
                'order_id': 'order_id',
                '-order_id': '-order_id',
                'id': 'id',
                '-id': '-id',
                'title': 'title',
                '-title': '-title',
                'status': 'status',
                '-status': '-status',
                'total_amount': 'total_amount',
                '-total_amount': '-total_amount',
                'customer': 'customer__name',
                '-customer': '-customer__name',
                'customer__name': 'customer__name',
                '-customer__name': '-customer__name',
                'created_at': 'created_at',
                '-created_at': '-created_at',
                'assigned_at': 'assigned_at',
                '-assigned_at': '-assigned_at',
            }
            if ordering in valid_orderings:
                queryset = queryset.order_by(valid_orderings[ordering])
            else:
                queryset = queryset.order_by(*default_order)
        else:
            queryset = queryset.order_by(*default_order)
                
        return queryset.distinct() if needs_distinct else queryset

    @transaction.atomic
    def perform_create(self, serializer):
        user = self.request.user
        customer_obj = serializer.validated_data.get('customer')
        advance_amount = serializer.validated_data.get('advance_amount', Decimal('0'))
        payment_type = serializer.validated_data.get('payment_type', 'full')

        # 4.3 — Compute prior_balance: sum of all previous jobs' and standalone invoices' minus credit notes and payments
        prior_balance = Decimal('0')
        if customer_obj:
            cid = customer_obj.id if hasattr(customer_obj, 'id') else customer_obj
            total_prior_billed = JobOrder.objects.filter(customer_id=cid).aggregate(
                tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField())
            )['tot']
            total_prior_invoices = Invoice.objects.filter(customer_id=cid, job_order__isnull=True).aggregate(
                tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField())
            )['tot']
            total_prior_cn = CreditNote.objects.filter(customer_id=cid).exclude(status__in=['Draft', 'Cancelled']).aggregate(
                tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField())
            )['tot']
            total_prior_paid = CustomerPayment.objects.filter(customer_id=cid).aggregate(
                tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField())
            )['tot']
            prior_balance = max(Decimal('0'), (total_prior_billed + total_prior_invoices - total_prior_cn) - total_prior_paid)

        order_id = serializer.validated_data.get('order_id')
        import re
        if not order_id or JobOrder.objects.filter(order_id__iexact=order_id).exists():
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
            order_id = f"{prefix}{seq:04d}"

        created_by_staff = serializer.validated_data.get('created_by_staff')
        if not created_by_staff and user and user.is_authenticated:
            full = f"{user.first_name} {user.last_name}".strip()
            created_by_staff = full or user.username

        # Check if an admin was assigned during creation
        is_creator_admin = is_admin_user(user)
        assigned_to_id = self.request.data.get('assigned_to') or self.request.data.get('assigned_to_id')
        assigned_to_user = None
        if assigned_to_id:
            User = get_user_model()
            assigned_to_user = User.objects.filter(id=assigned_to_id).first()
        elif is_creator_admin:
            assigned_to_user = user

        # Salesperson handling
        salesperson_id = self.request.data.get('salesperson')
        salesperson_obj = None
        salesperson_name = serializer.validated_data.get('salesperson_name') or ''
        if salesperson_id:
            salesperson_obj = Salesperson.objects.filter(id=salesperson_id).first()
            if salesperson_obj and not salesperson_name:
                salesperson_name = salesperson_obj.name

        init_assignment_status = 'accepted' if is_creator_admin else ('pending' if assigned_to_user else 'unassigned')

        # Ensure attachment in custom_fields is synced to top-level fields if top-level is empty
        custom_fields = serializer.validated_data.get('custom_fields') or {}
        attachment = serializer.validated_data.get('attachment')
        attachment_name = serializer.validated_data.get('attachment_name')
        attachment_type = serializer.validated_data.get('attachment_type')
        if not attachment and isinstance(custom_fields, dict) and custom_fields.get('attachment'):
            attachment = custom_fields.get('attachment', '')
            attachment_name = attachment_name or custom_fields.get('attachment_name', '')
            attachment_type = attachment_type or custom_fields.get('attachment_type', '')

        job = serializer.save(
            order_id=order_id,
            created_by=user,
            created_by_staff=created_by_staff,
            prior_balance=prior_balance,
            assigned_to=assigned_to_user,
            assigned_by=user if assigned_to_user else None,
            original_creator_name=created_by_staff if assigned_to_user else None,
            assignment_status=init_assignment_status,
            assigned_at=timezone.now() if assigned_to_user else None,
            accepted_at=timezone.now() if is_creator_admin else None,
            salesperson=salesperson_obj if salesperson_obj else serializer.validated_data.get('salesperson'),
            salesperson_name=salesperson_name,
            attachment=attachment or '',
            attachment_name=attachment_name or '',
            attachment_type=attachment_type or ''
        )

        # Notify assigned admin
        if assigned_to_user and assigned_to_user != user:
            Notification.objects.create(
                recipient=assigned_to_user,
                actor=user,
                notification_type='job_order_assigned',
                title=f"Job Order Assigned: {job.order_id}",
                message=f"{created_by_staff} created and assigned Job Order {job.order_id} ({job.title}) to you for review.",
                action_type='view_job_order',
                action_data={'job_order_id': job.id, 'order_id': job.order_id}
            )

        # If advance_amount provided, auto-create a CustomerPayment tagged as 'advance'
        advance_amount_val = Decimal('0.00')
        if advance_amount:
            try:
                advance_amount_val = Decimal(str(advance_amount).replace(',', '').strip())
            except (ValueError, TypeError, ArithmeticError):
                advance_amount_val = Decimal('0.00')

        if advance_amount_val > Decimal('0.00'):
            import datetime
            cp = CustomerPayment.objects.create(
                customer=job.customer,
                job_order=job,
                amount=advance_amount_val,
                payment_date=datetime.date.today(),
                payment_type='advance',
                notes=f"Advance payment at job creation ({job.order_id or job.id})",
                created_by=user
            )

            # Check if an account was selected for receiving the advance payment
            bank_id = self.request.data.get('bank_account') or self.request.data.get('bank_account_id')
            pca_id = self.request.data.get('petty_cash_account') or self.request.data.get('petty_cash_account_id')
            cashbook_id = self.request.data.get('cashbook') or self.request.data.get('cashbook_id')
            payment_mode = self.request.data.get('payment_mode')

            bank_obj = BankAccount.objects.select_for_update().filter(id=bank_id).first() if bank_id else None
            pca_obj = PettyCashAccount.objects.select_for_update().filter(id=pca_id).first() if pca_id else None

            if not payment_mode:
                if bank_obj:
                    payment_mode = 'Bank Transfer'
                elif pca_obj:
                    payment_mode = 'Petty Cash'
                else:
                    payment_mode = 'Cash'

            # If bank or pca or cashbook was specified, create CashBookEntry
            if bank_obj or pca_obj or cashbook_id:
                cb_entry = CashBookEntry.objects.create(
                    cashbook_id=cashbook_id,
                    entry_type='in',
                    amount=advance_amount_val,
                    date=datetime.date.today(),
                    time=datetime.datetime.now().time().strftime('%H:%M:%S'),
                    remark=f"Job {str(job.order_id or job.id).strip() if str(job.order_id or job.id).strip().upper().startswith('JOB') else '#' + str(job.order_id or job.id).lstrip('#')} - {job.title} (Advance)",
                    category='Sales',
                    payment_mode=payment_mode,
                    transaction_type='Customer Payment',
                    bank_account=bank_obj,
                    bank_account_name=bank_obj.bank_name if bank_obj else '',
                    petty_cash_account=pca_obj,
                    petty_cash_account_name=pca_obj.name if pca_obj else '',
                    party_name=job.customer.name if job.customer else '',
                    customer=job.customer,
                    customer_payment=cp,
                    job_order=job,
                    created_by=user
                )
                if bank_obj:
                    bank_obj.balance = (bank_obj.balance or Decimal('0.00')) + advance_amount_val
                    bank_obj.save(update_fields=['balance'])
                elif pca_obj:
                    pca_obj.balance = (pca_obj.balance or Decimal('0.00')) + advance_amount_val
                    pca_obj.save(update_fields=['balance'])

        # 4.4 — If converted from a pending job order, link and convert it
        pending_id = self.request.data.get('pending_job_order') or self.request.data.get('pending_job_order_id')
        if pending_id:
            try:
                pjo = PendingJobOrder.objects.get(id=pending_id)
                pjo.converted_job = job
                pjo.status = 'converted'
                pjo.save(update_fields=['converted_job', 'status'])
                if pjo.cashbook_entry:
                    cb = pjo.cashbook_entry
                    cb.job_order = job
                    cb.save(update_fields=['job_order'])
                    if cb.customer_payment:
                        cp = cb.customer_payment
                        cp.job_order = job
                        cp.save(update_fields=['job_order'])
            except (PendingJobOrder.DoesNotExist, ValueError):
                pass

    @transaction.atomic
    def perform_update(self, serializer):
        prev_instance = self.get_object()
        old_snap = self._snapshot_job_order_for_audit(prev_instance)
        old_status = prev_instance.status
        old_assigned_to = prev_instance.assigned_to

        job = serializer.save()
        user = self.request.user if self.request.user.is_authenticated else None

        # Check if newly assigned to an admin
        if job.assigned_to and job.assigned_to != old_assigned_to:
            job.assigned_by = user
            job.assignment_status = 'pending'
            job.assigned_at = timezone.now()
            if not job.original_creator_name:
                creator_user = job.created_by or user
                if creator_user:
                    job.original_creator_name = creator_user.get_full_name() or creator_user.username
            job.save(update_fields=['assigned_by', 'assignment_status', 'assigned_at', 'original_creator_name'])

            if job.assigned_to != user:
                creator_name = user.get_full_name() or user.username if user else 'Staff'
                Notification.objects.create(
                    recipient=job.assigned_to,
                    actor=user,
                    notification_type='job_order_assigned',
                    title=f"Job Order Assigned: {job.order_id}",
                    message=f"{creator_name} assigned Job Order {job.order_id} ({job.title}) to you for review.",
                    action_type='view_job_order',
                    action_data={'job_order_id': job.id, 'order_id': job.order_id}
                )

        # Check if salesperson updated
        salesperson_id = self.request.data.get('salesperson')
        if salesperson_id is not None:
            if salesperson_id and str(salesperson_id).isdigit():
                sp_obj = Salesperson.objects.filter(id=salesperson_id).first()
                job.salesperson = sp_obj
                if sp_obj and not job.salesperson_name:
                    job.salesperson_name = sp_obj.name
                job.save(update_fields=['salesperson', 'salesperson_name'])
            elif not salesperson_id:
                job.salesperson = None
                job.salesperson_name = ''
                job.save(update_fields=['salesperson', 'salesperson_name'])

        # Check if marked as Cancelled via PATCH/PUT: require assigner approval when applicable
        if job.status == 'Cancelled' and old_status != 'Cancelled':
            if self._requires_assigner_cancellation_approval(prev_instance, user) and prev_instance.cancellation_status != 'approved':
                raise ValidationError({
                    'status': 'This job order can only be cancelled after the user who assigned it accepts a cancellation request.'
                })
            job.assignment_status = 'cancelled'
            job.cancellation_status = 'approved'
            job.save(update_fields=['assignment_status', 'cancellation_status'])
            target_recipient = job.assigned_by or (job.created_by if job.created_by != user else None)
            if target_recipient and target_recipient != user:
                actor_name = user.get_full_name() or user.username if user else 'Admin'
                Notification.objects.create(
                    recipient=target_recipient,
                    actor=user,
                    notification_type='job_order_cancelled',
                    title=f"Job Order Cancelled: {job.order_id}",
                    message=f"Job Order {job.order_id} ({job.title}) has been marked as Cancelled by {actor_name}.",
                    action_type='view_job_order',
                    action_data={'job_order_id': job.id, 'order_id': job.order_id}
                )

        # perform_update must touch advance payment/cashbook/balances ONLY when advance_amount or an account field is present in request.data
        advance_keys = ['advance_amount', 'bank_account', 'bank_account_id', 'petty_cash_account', 'petty_cash_account_id', 'account_type']
        touches_advance = any(k in self.request.data for k in advance_keys)

        if touches_advance:
            import datetime
            from .recycle_bin import archive_to_recycle_bin

            new_advance_amount = Decimal(str(job.advance_amount or 0))
            adv_payment = CustomerPayment.objects.filter(job_order=job, payment_type='advance').order_by('id').first()
            existing_cb = CashBookEntry.objects.filter(customer_payment=adv_payment).first() if adv_payment else None

            bank_id = self.request.data.get('bank_account') or self.request.data.get('bank_account_id')
            pca_id = self.request.data.get('petty_cash_account') or self.request.data.get('petty_cash_account_id')
            payment_mode = self.request.data.get('payment_mode')
            account_specified = any(k in self.request.data for k in ['bank_account', 'bank_account_id', 'petty_cash_account', 'petty_cash_account_id'])

            if new_advance_amount > Decimal('0.00'):
                # 1. Determine target account
                target_bank = None
                target_pca = None
                if account_specified:
                    if bank_id:
                        target_bank = BankAccount.objects.select_for_update().filter(id=bank_id).first()
                    elif pca_id:
                        target_pca = PettyCashAccount.objects.select_for_update().filter(id=pca_id).first()
                elif existing_cb:
                    if existing_cb.bank_account_id:
                        target_bank = BankAccount.objects.select_for_update().filter(id=existing_cb.bank_account_id).first()
                    elif existing_cb.petty_cash_account_id:
                        target_pca = PettyCashAccount.objects.select_for_update().filter(id=existing_cb.petty_cash_account_id).first()

                # 2. Update or create CustomerPayment
                if adv_payment:
                    adv_payment.amount = new_advance_amount
                    adv_payment.save(update_fields=['amount'])
                else:
                    adv_payment = CustomerPayment.objects.create(
                        customer=job.customer,
                        job_order=job,
                        amount=new_advance_amount,
                        payment_date=datetime.date.today(),
                        payment_type='advance',
                        notes=f"Advance payment for job ({job.order_id or job.id})",
                        created_by=user
                    )

                # 3. Handle CashBookEntry & Account balance updates
                if existing_cb:
                    old_cb_bank = existing_cb.bank_account
                    old_cb_pca = existing_cb.petty_cash_account
                    old_amount = existing_cb.amount

                    same_account = (
                        (old_cb_bank and target_bank and old_cb_bank.id == target_bank.id) or
                        (old_cb_pca and target_pca and old_cb_pca.id == target_pca.id)
                    )

                    if same_account:
                        diff = new_advance_amount - old_amount
                        if diff != Decimal('0.00'):
                            if target_bank:
                                target_bank.balance = (target_bank.balance or Decimal('0.00')) + diff
                                target_bank.save(update_fields=['balance'])
                            elif target_pca:
                                target_pca.balance = (target_pca.balance or Decimal('0.00')) + diff
                                target_pca.save(update_fields=['balance'])
                        existing_cb.amount = new_advance_amount
                        existing_cb.save(update_fields=['amount'])
                    else:
                        # Account switch: reverse old account by old_amount, credit new account by new_advance_amount
                        if old_cb_bank:
                            old_b = BankAccount.objects.select_for_update().filter(id=old_cb_bank.id).first()
                            if old_b:
                                old_b.balance = (old_b.balance or Decimal('0.00')) - old_amount
                                old_b.save(update_fields=['balance'])
                        elif old_cb_pca:
                            old_p = PettyCashAccount.objects.select_for_update().filter(id=old_cb_pca.id).first()
                            if old_p:
                                old_p.balance = (old_p.balance or Decimal('0.00')) - old_amount
                                old_p.save(update_fields=['balance'])

                        if target_bank:
                            target_bank.balance = (target_bank.balance or Decimal('0.00')) + new_advance_amount
                            target_bank.save(update_fields=['balance'])
                        elif target_pca:
                            target_pca.balance = (target_pca.balance or Decimal('0.00')) + new_advance_amount
                            target_pca.save(update_fields=['balance'])

                        if not payment_mode:
                            payment_mode = 'Bank Transfer' if target_bank else ('Petty Cash' if target_pca else 'Cash')

                        existing_cb.amount = new_advance_amount
                        existing_cb.bank_account = target_bank
                        existing_cb.bank_account_name = target_bank.bank_name if target_bank else ''
                        existing_cb.petty_cash_account = target_pca
                        existing_cb.petty_cash_account_name = target_pca.name if target_pca else ''
                        existing_cb.payment_mode = payment_mode
                        existing_cb.save(update_fields=[
                            'amount', 'bank_account', 'bank_account_name',
                            'petty_cash_account', 'petty_cash_account_name', 'payment_mode'
                        ])
                else:
                    # Legacy advance without CashBookEntry: create entry and credit account only if target account is specified
                    if target_bank or target_pca:
                        if not payment_mode:
                            payment_mode = 'Bank Transfer' if target_bank else ('Petty Cash' if target_pca else 'Cash')
                        CashBookEntry.objects.create(
                            entry_type='in',
                            amount=new_advance_amount,
                            date=adv_payment.payment_date or datetime.date.today(),
                            time=datetime.datetime.now().time().strftime('%H:%M:%S'),
                            remark=f"Job {str(job.order_id or job.id).strip() if str(job.order_id or job.id).strip().upper().startswith('JOB') else '#' + str(job.order_id or job.id).lstrip('#')} - {job.title} (Advance)",
                            category='Sales',
                            payment_mode=payment_mode,
                            transaction_type='Customer Payment',
                            bank_account=target_bank,
                            bank_account_name=target_bank.bank_name if target_bank else '',
                            petty_cash_account=target_pca,
                            petty_cash_account_name=target_pca.name if target_pca else '',
                            party_name=job.customer.name if job.customer else '',
                            customer=job.customer,
                            customer_payment=adv_payment,
                            job_order=job,
                            created_by=user
                        )
                        if target_bank:
                            target_bank.balance = (target_bank.balance or Decimal('0.00')) + new_advance_amount
                            target_bank.save(update_fields=['balance'])
                        elif target_pca:
                            target_pca.balance = (target_pca.balance or Decimal('0.00')) + new_advance_amount
                            target_pca.save(update_fields=['balance'])

            elif adv_payment and new_advance_amount == Decimal('0.00'):
                # Advance set to 0: reverse balance, archive to recycle bin, and delete
                if existing_cb:
                    if existing_cb.bank_account_id:
                        b = BankAccount.objects.select_for_update().filter(id=existing_cb.bank_account_id).first()
                        if b:
                            b.balance = (b.balance or Decimal('0.00')) - existing_cb.amount
                            b.save(update_fields=['balance'])
                    elif existing_cb.petty_cash_account_id:
                        p = PettyCashAccount.objects.select_for_update().filter(id=existing_cb.petty_cash_account_id).first()
                        if p:
                            p.balance = (p.balance or Decimal('0.00')) - existing_cb.amount
                            p.save(update_fields=['balance'])
                    archive_to_recycle_bin(existing_cb, user=user)
                    existing_cb.delete()
                archive_to_recycle_bin(adv_payment, user=user)
                adv_payment.delete()

        job.refresh_from_db()
        self._record_job_order_edit_audit(user, old_snap, job)

    def destroy(self, request, *args, **kwargs):
        return Response(
            {"detail": "Job orders cannot be deleted because they are linked to customer, vendor, and accounting records."},
            status=status.HTTP_400_BAD_REQUEST
        )

    @action(detail=False, methods=['get'], url_path='next-order-id')
    def next_order_id(self, request):
        """
        Generate the next sequential job order contract ID, e.g. JOB0015.
        Uses true maximum numerical sequence to prevent duplicate IDs or regressions.
        """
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
        num_str = f"{seq:04d}"
        return Response({
            'prefix': prefix,
            'number': num_str,
            'order_id': f"{prefix}{num_str}",
            'next_number': f"{prefix}{num_str}"
        })

    @action(detail=False, methods=['get'], url_path='prior-balance')
    def prior_balance(self, request):
        customer_id = request.query_params.get('customer')
        if not customer_id:
            return Response({'prior_balance': 0.0, 'total_billed': 0.0, 'total_paid': 0.0})
        
        jobs_tot = JobOrder.objects.filter(customer_id=customer_id).exclude(status='Cancelled').aggregate(
            tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField())
        )['tot']
        inv_tot = Invoice.objects.filter(customer_id=customer_id, job_order__isnull=True).aggregate(
            tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField())
        )['tot']
        cn_tot = CreditNote.objects.filter(customer_id=customer_id).exclude(status__in=['Draft', 'Cancelled']).aggregate(
            tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField())
        )['tot']
        
        pay_qs = CustomerPayment.objects.filter(customer_id=customer_id)
        cust_pay_in = pay_qs.exclude(payment_type__in=['refund', 'credit_note']).aggregate(
            tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField())
        )['tot']
        cust_refunds = pay_qs.filter(payment_type='refund').aggregate(
            tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField())
        )['tot']
        
        net_paid = max(Decimal('0'), cust_pay_in - cust_refunds)
        net_billed = max(Decimal('0'), (jobs_tot + inv_tot) - cn_tot)
        prior_bal = max(Decimal('0'), net_billed - net_paid)
        return Response({
            'customer_id': int(customer_id) if str(customer_id).isdigit() else customer_id,
            'prior_balance': float(prior_bal),
            'total_billed': float(net_billed),
            'total_paid': float(net_paid)
        })


    @action(detail=False, methods=['get'], url_path='staff-options')
    def staff_options(self, request):
        from accounts.models import CustomUser
        users = CustomUser.objects.filter(is_active=True).values('id', 'username', 'first_name', 'last_name')
        staff_list = []
        for u in users:
            full = f"{u['first_name']} {u['last_name']}".strip()
            name = full if full else u['username']
            staff_list.append({
                'id': u['id'],
                'username': u['username'],
                'name': name
            })
        return Response(staff_list)

    def get_serializer_class(self):
        if self.request.query_params.get('lookup') == 'true':
            return JobOrderLookupSerializer
        return JobOrderSerializer

    @action(detail=False, methods=['get'])
    def titles(self, request):
        excluded = ExcludedJobTitle.objects.values_list('title', flat=True)
        qs = JobOrder.objects.all()
        if not is_admin_user(request.user):
            qs = qs.filter(created_by=request.user)
        titles = qs.exclude(title__in=excluded).values_list('title', flat=True).distinct().order_by('title')
        return Response(list(titles))

    @action(detail=False, methods=['post'], url_path='delete-title')
    def delete_title(self, request):
        if not (request.user.is_staff or request.user.is_superuser or getattr(request.user, 'role', '') == 'Admin'):
            return Response({'detail': 'Only administrators can exclude job titles.'}, status=status.HTTP_403_FORBIDDEN)
        title = request.data.get('title')
        if not title:
            return Response({'error': 'Title is required'}, status=status.HTTP_400_BAD_REQUEST)
        ExcludedJobTitle.objects.get_or_create(title=title)
        excluded = ExcludedJobTitle.objects.values_list('title', flat=True)
        qs = JobOrder.objects.all()
        if not is_admin_user(request.user):
            qs = qs.filter(created_by=request.user)
        titles = qs.exclude(title__in=excluded).values_list('title', flat=True).distinct().order_by('title')
        return Response(list(titles))

    @action(detail=False, methods=['post'], url_path='restore-title')
    def restore_title(self, request):
        if not (request.user.is_staff or request.user.is_superuser or getattr(request.user, 'role', '') == 'Admin'):
            return Response({'detail': 'Only administrators can restore job titles.'}, status=status.HTTP_403_FORBIDDEN)
        title = request.data.get('title')
        if not title:
            return Response({'error': 'Title is required'}, status=status.HTTP_400_BAD_REQUEST)
        ExcludedJobTitle.objects.filter(title=title).delete()
        excluded = ExcludedJobTitle.objects.values_list('title', flat=True)
        qs = JobOrder.objects.all()
        if not is_admin_user(request.user):
            qs = qs.filter(created_by=request.user)
        titles = qs.exclude(title__in=excluded).values_list('title', flat=True).distinct().order_by('title')
        return Response(list(titles))


    @action(detail=True, methods=['get'], url_path='credit-summary')
    def credit_summary(self, request, pk=None):
        """
        4.3 — Returns the complete credit breakdown for a job order:
        prior_balance, job total, grand total owed, advance paid, and outstanding.
        """
        job = self.get_object()
        paid_on_job = float(
            CustomerPayment.objects.filter(job_order=job)
            .aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        )
        advance_on_job = float(
            CustomerPayment.objects.filter(job_order=job, payment_type='advance')
            .aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        )
        balance_this_job = float(job.total_amount) - paid_on_job
        outstanding = float(job.prior_balance) + balance_this_job
        grand_total = float(job.prior_balance) + float(job.total_amount)

        payments = CustomerPayment.objects.filter(job_order=job).order_by('payment_date')
        history = [
            {
                'id': p.id,
                'amount': float(p.amount),
                'date': str(p.payment_date),
                'payment_type': p.payment_type,
                'payment_type_display': p.get_payment_type_display(),
                'notes': p.notes
            }
            for p in payments
        ]

        return Response({
            'job_id': job.id,
            'job_title': job.title,
            'job_total': float(job.total_amount),
            'prior_balance': float(job.prior_balance),
            'grand_total': round(grand_total, 2),
            'advance_paid': round(advance_on_job, 2),
            'paid_on_job': round(paid_on_job, 2),
            'balance_this_job': round(balance_this_job, 2),
            'outstanding': round(outstanding, 2),
            'payment_type': job.payment_type,
            'payment_history': history
        })

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        from .models import Customer
        qs = self.get_queryset()
        
        active_qs = qs.exclude(status='Cancelled')
        cancelled_qs = qs.filter(status='Cancelled')

        total_val = active_qs.aggregate(tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField()))['tot']
        total_paid = CustomerPayment.objects.filter(job_order__in=active_qs).aggregate(
            tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField())
        )['tot']
        total_balance = max(Decimal('0'), total_val - total_paid)
        count = active_qs.count()

        # Cancelled metrics
        cancelled_val = cancelled_qs.aggregate(tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField()))['tot']
        cancelled_paid = CustomerPayment.objects.filter(job_order__in=cancelled_qs).aggregate(
            tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField())
        )['tot']
        cancelled_count = cancelled_qs.count()

        # Fast status counts for filter pills without loading full objects
        in_progress_count = active_qs.filter(status='In Progress').count()
        completed_count = active_qs.filter(status='Completed').count()
        pending_count = active_qs.filter(status='Pending').count()

        # Build client breakdown only if explicitly requested (prevents 100+ SQL queries on default loads)
        client_breakdown = []
        if request.query_params.get('include_clients') == 'true':
            customers = Customer.objects.all()
            for cust in customers:
                cust_jobs = JobOrder.objects.filter(customer=cust).exclude(status='Cancelled')
                if not is_admin_user(request.user):
                    cust_jobs = cust_jobs.filter(created_by=request.user)
                c_count = cust_jobs.count()
                if c_count > 0:
                    c_val = cust_jobs.aggregate(tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField()))['tot']
                    c_paid = CustomerPayment.objects.filter(job_order__in=cust_jobs).aggregate(
                        tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField())
                    )['tot']
                    client_breakdown.append({
                        'customer_id': cust.id,
                        'customer_name': cust.name,
                        'count': c_count,
                        'total_value': float(c_val),
                        'total_paid': float(c_paid),
                        'total_balance': float(max(Decimal('0'), c_val - c_paid))
                    })

        return Response({
            'total_value': float(total_val),
            'total_paid': float(total_paid),
            'total_balance': float(total_balance),
            'count': count,
            'in_progress_count': in_progress_count,
            'completed_count': completed_count,
            'pending_count': pending_count,
            'by_client': client_breakdown,
            'cancelled_summary': {
                'count': cancelled_count,
                'total_value': float(cancelled_val),
                'total_paid': float(cancelled_paid),
            }
        })

    @action(detail=False, methods=['get'], url_path='assignable-admins')
    def assignable_admins(self, request):
        User = get_user_model()
        admins = User.objects.filter(
            Q(role='Admin') | Q(is_superuser=True) | Q(is_staff=True)
        ).filter(is_active=True).order_by('username')
        
        data = []
        for u in admins:
            full = f"{u.first_name} {u.last_name}".strip()
            data.append({
                'id': u.id,
                'username': u.username,
                'name': full or u.username,
                'email': u.email or '',
                'role': getattr(u, 'role', 'Admin')
            })
        return Response(data)

    @action(detail=True, methods=['post'], url_path='assign')
    def assign_to_admin(self, request, pk=None):
        try:
            job = JobOrder.objects.select_related('customer', 'vendor', 'created_by', 'assigned_to', 'assigned_by').get(pk=pk)
        except JobOrder.DoesNotExist:
            return Response({'error': 'Job Order not found'}, status=status.HTTP_404_NOT_FOUND)

        admin_id = request.data.get('admin_id') or request.data.get('assigned_to')
        if not admin_id:
            return Response({'error': 'admin_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        User = get_user_model()
        admin_user = User.objects.filter(id=admin_id).first()
        if not admin_user:
            return Response({'error': 'Admin user not found'}, status=status.HTTP_404_NOT_FOUND)
        
        creator_name = request.user.get_full_name() or request.user.username
        job.assigned_to = admin_user
        job.assigned_by = request.user
        job.original_creator_name = creator_name
        job.assignment_status = 'pending'
        job.assigned_at = timezone.now()
        job.save(update_fields=['assigned_to', 'assigned_by', 'original_creator_name', 'assignment_status', 'assigned_at'])

        # Notify the assigned Admin
        try:
            Notification.objects.create(
                recipient=admin_user,
                actor=request.user,
                notification_type='job_order_assigned',
                title=f"Job Order Assigned: {job.order_id}",
                message=f"{creator_name} assigned Job Order {job.order_id} ({job.title}) to you for review and acceptance.",
                action_type='view_job_order',
                action_data={'job_order_id': job.id, 'order_id': job.order_id}
            )
        except Exception as notify_err:
            logger.warning(f"Failed to create assignment notification: {notify_err}")

        return Response(JobOrderSerializer(job, context={'request': request}).data)

    @action(detail=True, methods=['post'], url_path='accept')
    def accept_job_order(self, request, pk=None):
        try:
            job = JobOrder.objects.select_related('customer', 'vendor', 'created_by', 'assigned_to', 'assigned_by').get(pk=pk)
        except JobOrder.DoesNotExist:
            return Response({'error': 'Job Order not found'}, status=status.HTTP_404_NOT_FOUND)
        user = request.user
        
        # Only administrators can accept
        if not is_admin_user(user):
            return Response({'error': 'Only Administrators can accept Job Orders'}, status=status.HTTP_403_FORBIDDEN)

        # If already accepted, return success idempotently
        if job.assignment_status == 'accepted':
            return Response(JobOrderSerializer(job, context={'request': request}).data)

        old_staff_user = job.assigned_by or job.created_by
        creator_name = job.original_creator_name or (old_staff_user.username if old_staff_user else 'Staff')
        admin_name = user.get_full_name() or user.username

        # CRITICAL OWNERSHIP & LEDGER TRANSFER
        job.created_by = user
        job.assigned_to = user
        job.assignment_status = 'accepted'
        job.accepted_at = timezone.now()
        job.save(update_fields=['created_by', 'assigned_to', 'assignment_status', 'accepted_at'])

        # Re-attribute linked customer payments, expenses, and cashbook entries to this Admin
        CustomerPayment.objects.filter(job_order=job).update(created_by=user)
        Expense.objects.filter(job_order=job).update(created_by=user)
        CashBookEntry.objects.filter(job_order=job).update(created_by=user)

        # Notify the original staff creator that their job was accepted
        if old_staff_user and old_staff_user != user:
            try:
                Notification.objects.create(
                    recipient=old_staff_user,
                    actor=user,
                    notification_type='job_order_accepted',
                    title=f"Job Order Accepted: {job.order_id}",
                    message=f"Admin {admin_name} has accepted Job Order {job.order_id} ({job.title}). It is now managed by {admin_name}.",
                    action_type='view_job_order',
                    action_data={'job_order_id': job.id, 'order_id': job.order_id}
                )
            except Exception as notify_err:
                logger.warning(f"Failed to create acceptance notification: {notify_err}")

        return Response(JobOrderSerializer(job, context={'request': request}).data)

    @action(detail=True, methods=['get'], url_path='financial-details')
    def financial_details(self, request, pk=None):
        """Return full financial breakdown, linked vendors, expenses, and receipts for a job order."""
        from .serializers import build_job_order_financial_details
        job = self.get_object()
        return Response(build_job_order_financial_details(job, request=request))

    @staticmethod
    def _requires_assigner_cancellation_approval(job, user):
        """Return True when someone other than the assigner attempts to cancel an assigned job order."""
        return bool(job.assigned_by_id and user and getattr(user, 'id', None) and job.assigned_by_id != user.id)

    @staticmethod
    def _finalize_job_cancellation(job, reason=None):
        """Ensure contract ID exists and mark the job order as Cancelled."""
        if not job.order_id:
            import re
            prefix = "JOB"
            nums = []
            for j in JobOrder.objects.all():
                m = re.search(r'\d+', j.order_id or '')
                if m:
                    nums.append(int(m.group()))
            seq = max(nums) + 1 if nums else 1
            job.order_id = f"{prefix}{seq:04d}"

        job.status = 'Cancelled'
        job.assignment_status = 'cancelled'
        job.cancellation_status = 'approved'

        if reason and str(reason).strip():
            prefix = f"\n[Cancelled]: {str(reason).strip()}"
            job.description = ((job.description or '') + prefix).strip()
            job.save(update_fields=['order_id', 'status', 'assignment_status', 'cancellation_status', 'description'])
        else:
            job.save(update_fields=['order_id', 'status', 'assignment_status', 'cancellation_status'])

    @action(detail=True, methods=['post'], url_path='cancel-job')
    def cancel_job_order(self, request, pk=None):
        try:
            job = JobOrder.objects.select_related('customer', 'vendor', 'created_by', 'assigned_to', 'assigned_by', 'cancellation_requested_by').get(pk=pk)
        except JobOrder.DoesNotExist:
            return Response({'error': 'Job Order not found'}, status=status.HTTP_404_NOT_FOUND)
        user = request.user
        if job.status == 'Cancelled':
            return Response({'error': 'This job order is already cancelled.'}, status=status.HTTP_400_BAD_REQUEST)

        reason = request.data.get('reason') or request.data.get('cancellation_reason') or ''
        actor_name = user.get_full_name() or user.username

        # If assigned by another user, require their approval before cancelling
        if self._requires_assigner_cancellation_approval(job, user):
            approver = job.assigned_by
            approver_name = (approver.get_full_name() or approver.username) if approver else 'the assigner'

            if job.cancellation_status == 'pending':
                return Response(
                    {'error': f'A cancellation request is already pending approval from {approver_name}.'},
                    status=status.HTTP_400_BAD_REQUEST
                )

            job.cancellation_status = 'pending'
            job.cancellation_requested_by = user
            job.cancellation_requested_at = timezone.now()
            job.cancellation_request_reason = str(reason).strip()
            job.save(update_fields=[
                'cancellation_status',
                'cancellation_requested_by',
                'cancellation_requested_at',
                'cancellation_request_reason'
            ])

            order_ref = job.order_id or f"JOB{job.id:04d}"
            try:
                Notification.objects.create(
                    recipient=approver,
                    actor=user,
                    notification_type='job_order_cancel_request',
                    title=f"Cancellation Request: {order_ref}",
                    message=f"{actor_name} requested to cancel Job Order {order_ref} ({job.title}). Please accept or reject this request." + (f" Reason: {str(reason).strip()}" if str(reason).strip() else ""),
                    action_type='approve_job_cancel',
                    action_data={
                        'job_order_id': job.id,
                        'order_id': order_ref,
                        'requested_by_id': user.id,
                        'requested_by_name': actor_name,
                        'reason': str(reason).strip()
                    },
                    action_taken='pending'
                )
            except Exception as notify_err:
                logger.warning(f"Failed to create cancellation request notification: {notify_err}")

            serialized = JobOrderSerializer(job, context={'request': request}).data
            serialized['message'] = f'Cancellation request sent to {approver_name} for approval.'
            return Response(serialized)

        # Otherwise (cancelled directly by the user who assigned/created it), cancel immediately
        self._finalize_job_cancellation(job, reason=reason)

        target_recipient = job.assigned_to if (job.assigned_to and job.assigned_to != user) else None
        if target_recipient:
            try:
                Notification.objects.create(
                    recipient=target_recipient,
                    actor=user,
                    notification_type='job_order_cancelled',
                    title=f"Job Order Cancelled: {job.order_id}",
                    message=f"Job Order {job.order_id} ({job.title}) has been marked as Cancelled by {actor_name}." + (f" Reason: {reason}" if reason else ""),
                    action_type='view_job_order',
                    action_data={'job_order_id': job.id, 'order_id': job.order_id}
                )
            except Exception as notify_err:
                logger.warning(f"Failed to create cancellation notification: {notify_err}")

        serialized = JobOrderSerializer(job, context={'request': request}).data
        serialized['message'] = f'Job Order {job.order_id} has been cancelled.'
        return Response(serialized)

    @action(detail=True, methods=['post'], url_path='approve-cancellation')
    def approve_cancellation(self, request, pk=None):
        try:
            job = JobOrder.objects.select_related('customer', 'vendor', 'created_by', 'assigned_to', 'assigned_by', 'cancellation_requested_by').get(pk=pk)
        except JobOrder.DoesNotExist:
            return Response({'error': 'Job Order not found'}, status=status.HTTP_404_NOT_FOUND)
        user = request.user

        if job.assigned_by_id != user.id:
            return Response(
                {'error': 'Only the user who assigned this job order can accept its cancellation request.'},
                status=status.HTTP_403_FORBIDDEN
            )

        if job.status == 'Cancelled':
            return Response(JobOrderSerializer(job, context={'request': request}).data)

        if job.cancellation_status != 'pending':
            return Response({'error': 'No pending cancellation request found for this job order.'}, status=status.HTTP_400_BAD_REQUEST)

        reason = request.data.get('reason') or job.cancellation_request_reason or ''
        requested_by = job.cancellation_requested_by
        self._finalize_job_cancellation(job, reason=reason)

        # Update pending cancel-request notifications
        try:
            Notification.objects.filter(
                recipient=user,
                notification_type='job_order_cancel_request',
                action_data__job_order_id=job.id,
                action_taken='pending'
            ).update(is_read=True, action_taken='approved')
        except Exception as notify_err:
            logger.warning(f"Failed to update cancellation request notification: {notify_err}")

        approver_name = user.get_full_name() or user.username
        notify_targets = {u for u in [requested_by, job.assigned_to] if u and u != user}
        for recipient in notify_targets:
            try:
                Notification.objects.create(
                    recipient=recipient,
                    actor=user,
                    notification_type='job_order_cancelled',
                    title=f"Cancellation Accepted: {job.order_id}",
                    message=f"{approver_name} accepted the cancellation request for Job Order {job.order_id} ({job.title}). It is now Cancelled.",
                    action_type='view_job_order',
                    action_data={'job_order_id': job.id, 'order_id': job.order_id}
                )
            except Exception as notify_err:
                logger.warning(f"Failed to create cancellation approval notification: {notify_err}")

        serialized = JobOrderSerializer(job, context={'request': request}).data
        serialized['message'] = f'Cancellation request accepted. Job Order {job.order_id} is now Cancelled.'
        return Response(serialized)

    @action(detail=True, methods=['post'], url_path='reject-cancellation')
    def reject_cancellation(self, request, pk=None):
        try:
            job = JobOrder.objects.select_related('customer', 'vendor', 'created_by', 'assigned_to', 'assigned_by', 'cancellation_requested_by').get(pk=pk)
        except JobOrder.DoesNotExist:
            return Response({'error': 'Job Order not found'}, status=status.HTTP_404_NOT_FOUND)
        user = request.user

        if job.assigned_by_id != user.id:
            return Response(
                {'error': 'Only the user who assigned this job order can reject its cancellation request.'},
                status=status.HTTP_403_FORBIDDEN
            )

        if job.cancellation_status != 'pending':
            return Response({'error': 'No pending cancellation request found for this job order.'}, status=status.HTTP_400_BAD_REQUEST)

        requested_by = job.cancellation_requested_by
        job.cancellation_status = 'rejected'
        job.save(update_fields=['cancellation_status'])

        try:
            Notification.objects.filter(
                recipient=user,
                notification_type='job_order_cancel_request',
                action_data__job_order_id=job.id,
                action_taken='pending'
            ).update(is_read=True, action_taken='rejected')
        except Exception as notify_err:
            logger.warning(f"Failed to update cancellation request notification: {notify_err}")

        approver_name = user.get_full_name() or user.username
        order_ref = job.order_id or f"JOB{job.id:04d}"
        notify_targets = {u for u in [requested_by, job.assigned_to] if u and u != user}
        for recipient in notify_targets:
            try:
                Notification.objects.create(
                    recipient=recipient,
                    actor=user,
                    notification_type='job_order_cancel_rejected',
                    title=f"Cancellation Rejected: {order_ref}",
                    message=f"{approver_name} rejected the cancellation request for Job Order {order_ref} ({job.title}).",
                    action_type='view_job_order',
                    action_data={'job_order_id': job.id, 'order_id': order_ref}
                )
            except Exception as notify_err:
                logger.warning(f"Failed to create cancellation rejection notification: {notify_err}")

        serialized = JobOrderSerializer(job, context={'request': request}).data
        serialized['message'] = f'Cancellation request rejected for Job Order {order_ref}.'
        return Response(serialized)

    @action(detail=True, methods=['post'], url_path='restore-job')
    def restore_job_order(self, request, pk=None):
        try:
            job = JobOrder.objects.select_related('customer', 'vendor', 'created_by', 'assigned_to', 'assigned_by').get(pk=pk)
        except JobOrder.DoesNotExist:
            return Response({'error': 'Job Order not found'}, status=status.HTTP_404_NOT_FOUND)
        user = request.user
        if not is_admin_user(user):
            return Response({'error': 'Only administrators can restore cancelled job orders.'}, status=status.HTTP_403_FORBIDDEN)

        job.status = 'Pending'
        job.assignment_status = 'accepted' if job.assigned_to == user else ('pending' if job.assigned_to else 'accepted')
        job.cancellation_status = 'none'
        job.cancellation_requested_by = None
        job.cancellation_requested_at = None
        job.cancellation_request_reason = ''
        job.save(update_fields=[
            'status',
            'assignment_status',
            'cancellation_status',
            'cancellation_requested_by',
            'cancellation_requested_at',
            'cancellation_request_reason'
        ])

        target_recipient = job.assigned_by or (job.created_by if job.created_by != user else None)
        if target_recipient and target_recipient != user:
            try:
                actor_name = user.get_full_name() or user.username
                Notification.objects.create(
                    recipient=target_recipient,
                    actor=user,
                    notification_type='job_order_restored',
                    title=f"Job Order Restored: {job.order_id}",
                    message=f"Job Order {job.order_id} ({job.title}) has been restored to active status by {actor_name}.",
                    action_type='view_job_order',
                    action_data={'job_order_id': job.id, 'order_id': job.order_id}
                )
            except Exception as notify_err:
                logger.warning(f"Failed to create restore notification: {notify_err}")

        return Response(JobOrderSerializer(job, context={'request': request}).data)

    @action(detail=True, methods=['get'], url_path='pdf')
    def pdf(self, request, pk=None):
        job = self.get_object()
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        pdf_bytes = universal_pdf_generator.generate_job_order_pdf(job)
        cust_name = job.customer.name if job.customer else 'client'
        order_ref = job.order_id or f"JOB{job.id:04d}"
        filename = format_dynamic_filename('job_order', order_ref, cust_name)
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response

    @action(detail=True, methods=['get'], url_path='edit-history')
    def edit_history(self, request, pk=None):
        job = self.get_object()
        logs = (
            AuditLog.objects.filter(
                model_name='JobOrder',
                action='JOB_ORDER_EDIT',
                record_id=str(job.id),
            )
            .select_related('user')
            .order_by('-created_at', '-id')
        )
        history = []
        for log in logs:
            ts_local = timezone.localtime(log.created_at) if timezone.is_aware(log.created_at) else log.created_at
            editor = 'System'
            if log.user:
                editor = (log.user.get_full_name() or '').strip() or log.user.username
            changes, _ = self._diff_job_order_snapshots(log.old_value, log.new_value)
            history.append({
                'id': log.id,
                'action': log.action,
                'edited_at': ts_local.isoformat(),
                'edited_at_display': ts_local.strftime('%Y-%m-%d %I:%M %p'),
                'edited_by': editor,
                'note': log.note or '',
                'changes': changes,
            })
        return Response({
            'job_id': job.id,
            'order_id': job.order_id or f"JOB{job.id:04d}",
            'title': job.title or '',
            'edit_count': len(history),
            'history': history,
        })

class CustomerPaymentViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerPaymentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = CustomerPayment.objects.all().select_related('customer', 'job_order', 'invoice', 'created_by').order_by('-payment_date')
        customer_id = self.request.query_params.get('customer')
        if customer_id:
            queryset = queryset.filter(customer_id=customer_id)
        elif not is_admin_user(self.request.user):
            queryset = queryset.filter(
                Q(created_by=self.request.user) |
                Q(job_order__created_by=self.request.user)
            )
        job_order_id = self.request.query_params.get('job_order')
        if job_order_id:
            queryset = queryset.filter(job_order_id=job_order_id)
        search = self.request.query_params.get('search')
        if search:
            queryset = queryset.filter(
                Q(customer__name__icontains=search) |
                Q(job_order__title__icontains=search) |
                Q(job_order__order_id__icontains=search) |
                Q(notes__icontains=search)
            )
        return queryset

    def perform_create(self, serializer):
        from django.db import transaction
        with transaction.atomic():
            payment = serializer.save(created_by=self.request.user)
            if payment.invoice:
                inv = payment.invoice
                tot_paid = inv.payments.aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
                if tot_paid >= inv.total_amount and inv.total_amount > 0:
                    inv.status = 'Paid'
                elif tot_paid > Decimal('0'):
                    inv.status = 'Partially Paid'
                else:
                    inv.status = 'Issued'
                inv.save(update_fields=['status'])

    def perform_destroy(self, instance):
        from django.db import transaction
        with transaction.atomic():
            inv = instance.invoice
            super().perform_destroy(instance)
            if inv:
                tot_paid = inv.payments.aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
                if tot_paid >= inv.total_amount and inv.total_amount > 0:
                    inv.status = 'Paid'
                elif tot_paid > Decimal('0'):
                    inv.status = 'Partially Paid'
                else:
                    inv.status = 'Issued'
                inv.save(update_fields=['status'])

    def list(self, request, *args, **kwargs):
        if request.query_params.get('nopage') == 'true':
            queryset = self.filter_queryset(self.get_queryset())
            serializer = self.get_serializer(queryset, many=True)
            return Response(serializer.data)
        return super().list(request, *args, **kwargs)


class VendorPaymentViewSet(viewsets.ModelViewSet):
    serializer_class = VendorPaymentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = VendorPayment.objects.all().select_related('vendor', 'job_order', 'created_by').order_by('-payment_date')
        vendor_id = self.request.query_params.get('vendor')
        if vendor_id:
            queryset = queryset.filter(vendor_id=vendor_id)
        elif not is_admin_user(self.request.user):
            queryset = queryset.filter(
                Q(created_by=self.request.user) |
                Q(job_order__created_by=self.request.user)
            )
        job_order_id = self.request.query_params.get('job_order')
        if job_order_id:
            queryset = queryset.filter(job_order_id=job_order_id)
        search = self.request.query_params.get('search')
        if search:
            queryset = queryset.filter(
                Q(vendor__name__icontains=search) |
                Q(job_order__title__icontains=search) |
                Q(job_order__order_id__icontains=search) |
                Q(notes__icontains=search)
            )
        return queryset

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

class ExpenseViewSet(viewsets.ModelViewSet):
    serializer_class = ExpenseSerializer
    permission_classes = [IsAuthenticated]

    def list(self, request, *args, **kwargs):
        if request.query_params.get('nopage') == 'true':
            queryset = self.filter_queryset(self.get_queryset())
            serializer = self.get_serializer(queryset, many=True)
            return Response(serializer.data)
        return super().list(request, *args, **kwargs)

    def get_queryset(self):
        queryset = Expense.objects.all().select_related('vendor', 'job_order', 'created_by').prefetch_related(
            Prefetch(
                'cashbook_entries',
                queryset=CashBookEntry.objects.filter(entry_type='out')
                .exclude(approval_status='rejected')
                .select_related('bank_account', 'petty_cash_account')
                .order_by('id'),
                to_attr='_prefetched_out_cb_entries',
            )
        ).annotate(
            linked_paid=Coalesce(
                Sum(
                    'cashbook_entries__amount',
                    filter=Q(cashbook_entries__entry_type='out') & ~Q(cashbook_entries__approval_status='rejected'),
                ),
                Decimal('0.00'),
                output_field=DecimalField(),
            ),
            linked_cb_count=Count(
                'cashbook_entries',
                filter=Q(cashbook_entries__entry_type='out') & ~Q(cashbook_entries__approval_status='rejected'),
                distinct=True,
            ),
        ).order_by('-date', '-created_at', '-id')
        if not is_admin_user(self.request.user):
            queryset = queryset.filter(
                Q(created_by=self.request.user) |
                Q(job_order__created_by=self.request.user)
            )
        # Internal fund transfers between accounts are never business expenses
        queryset = queryset.exclude(
            Q(category__iexact='Transfer') |
            Q(description__icontains='Internal Transfer') |
            Q(description__icontains='➔')
        )
        # Entries made within custom cash books should NEVER be shown in general company expenses
        queryset = queryset.exclude(cashbook_entries__cashbook__isnull=False)
        job_order = self.request.query_params.get('job_order')
        if job_order:
            queryset = queryset.filter(job_order_id=job_order)
        vendor_id = self.request.query_params.get('vendor')
        if vendor_id:
            queryset = queryset.filter(vendor_id=vendor_id)
        category = self.request.query_params.get('category')
        if category and category != 'all':
            queryset = queryset.filter(category=category)
        search = self.request.query_params.get('search')
        if search:
            queryset = queryset.filter(
                Q(description__icontains=search) |
                Q(vendor__name__icontains=search) |
                Q(job_order__title__icontains=search) |
                Q(job_order__order_id__icontains=search) |
                Q(category__icontains=search) |
                Q(type__icontains=search)
            )
        return queryset

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        # Compute paid totals cleanly without nested aggregates
        qs = self.get_queryset()
        exp_rows = list(qs.values('id', 'category', 'type', 'amount'))
        exp_ids = [r['id'] for r in exp_rows]
        cb_paid_map = {}
        if exp_ids:
            for row in (
                CashBookEntry.objects.filter(
                    expense_id__in=exp_ids,
                    entry_type='out',
                )
                .exclude(approval_status='rejected')
                .values('expense_id')
                .annotate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))
            ):
                cb_paid_map[row['expense_id']] = float(row['tot'] or 0)

        total_paid = 0.0
        total_billed = 0.0
        cat_map = {}
        for r in exp_rows:
            billed = float(r['amount'] or 0)
            total_billed += billed
            is_vb = (r['type'] or '').strip().lower() == 'vendor bill'
            if r['id'] in cb_paid_map or is_vb:
                paid = cb_paid_map.get(r['id'], 0.0)
            else:
                paid = billed
            total_paid += paid
            cat = r['category'] or 'General'
            if cat not in cat_map:
                cat_map[cat] = {'category': cat, 'total': 0.0, 'count': 0}
            cat_map[cat]['total'] += paid
            cat_map[cat]['count'] += 1

        categories = sorted(cat_map.values(), key=lambda x: x['total'], reverse=True)
        return Response({
            'total_amount': round(total_paid, 2),
            'total_billed': round(total_billed, 2),
            'total_count': len(exp_rows),
            'categories': categories,
        })

class PaymentRequestViewSet(viewsets.ModelViewSet):
    serializer_class = PaymentRequestSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = PaymentRequest.objects.all().select_related('vendor', 'created_by').order_by('-created_at')
        if not is_admin_user(self.request.user):
            queryset = queryset.filter(created_by=self.request.user)
        vendor_id = self.request.query_params.get('vendor')
        if vendor_id:
            queryset = queryset.filter(vendor_id=vendor_id)
        status_filter = self.request.query_params.get('status')
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        search = self.request.query_params.get('search')
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) |
                Q(description__icontains=search) |
                Q(vendor__name__icontains=search) |
                Q(requested_by__icontains=search) |
                Q(status__icontains=search) |
                Q(admin_note__icontains=search)
            )
        return queryset

    def perform_create(self, serializer):
        req_by = self.request.user.get_full_name() or self.request.user.username
        serializer.save(created_by=self.request.user, requested_by=req_by)

    def perform_update(self, serializer):
        prev_status = serializer.instance.status
        instance = serializer.save()
        if prev_status != 'Approved' and instance.status == 'Approved':
            # Auto-generate a pending CashBookEntry disbursement voucher for finance
            cb = CashBook.objects.first()
            if cb:
                CashBookEntry.objects.create(
                    cashbook=cb,
                    entry_type='out',
                    amount=instance.amount,
                    date=timezone.now().date(),
                    category='Vendor Payment' if instance.vendor else 'Payment Request',
                    debit_type='VENDOR' if instance.vendor else 'Company Expense',
                    party_name=instance.vendor.name if instance.vendor else instance.requested_by,
                    vendor=instance.vendor,
                    remark=f"Approved Payment Request #{instance.id}: {instance.title}".strip(),
                    approval_status='pending',
                    created_by=self.request.user if self.request.user.is_authenticated else None
                )
        elif prev_status == 'Approved' and instance.status in ['Rejected', 'Pending']:
            CashBookEntry.objects.filter(
                remark__startswith=f"Approved Payment Request #{instance.id}:",
                approval_status='pending'
            ).delete()



class ExpenseCategoryViewSet(viewsets.ModelViewSet):
    queryset = ExpenseCategory.objects.all().order_by('name')
    serializer_class = ExpenseCategorySerializer
    permission_classes = [IsAuthenticated]

    def create(self, request, *args, **kwargs):
        name = str(request.data.get('name', '')).strip()
        if not name:
            return Response({"detail": "Name is required"}, status=status.HTTP_400_BAD_REQUEST)
            
        existing = ExpenseCategory.objects.filter(name__iexact=name).first()
        if existing:
            return Response({"detail": "Category already exists."}, status=status.HTTP_400_BAD_REQUEST)
            
        mutable_data = request.data.copy() if hasattr(request.data, 'copy') else dict(request.data)
        mutable_data['name'] = name
        serializer = self.get_serializer(data=mutable_data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        if Expense.objects.filter(category=instance.name).exists():
            return Response({"message": "Cannot delete category as it is currently in use by one or more expenses."}, status=status.HTTP_400_BAD_REQUEST)
        return super().destroy(request, *args, **kwargs)

class ExpenseTypeViewSet(viewsets.ModelViewSet):
    queryset = ExpenseType.objects.all().order_by('name')
    serializer_class = ExpenseTypeSerializer
    permission_classes = [IsAuthenticated]

    def create(self, request, *args, **kwargs):
        name = str(request.data.get('name', '')).strip()
        if not name:
            return Response({"detail": "Name is required"}, status=status.HTTP_400_BAD_REQUEST)
            
        existing = ExpenseType.objects.filter(name__iexact=name).first()
        if existing:
            return Response({"detail": "Type already exists."}, status=status.HTTP_400_BAD_REQUEST)
            
        mutable_data = request.data.copy() if hasattr(request.data, 'copy') else dict(request.data)
        mutable_data['name'] = name
        serializer = self.get_serializer(data=mutable_data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        if Expense.objects.filter(type=instance.name).exists():
            return Response({"message": "Cannot delete type as it is currently in use by one or more expenses."}, status=status.HTTP_400_BAD_REQUEST)
        return super().destroy(request, *args, **kwargs)

class LabourViewSet(viewsets.ModelViewSet):
    serializer_class = LabourSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = Labour.objects.all().select_related('vendor', 'created_by', 'job_order', 'job_order__customer').order_by('-date', '-created_at')
        if not is_admin_user(self.request.user):
            queryset = queryset.filter(created_by=self.request.user)
        vendor_id = self.request.query_params.get('vendor')
        if vendor_id:
            queryset = queryset.filter(vendor_id=vendor_id)
        job_order_id = self.request.query_params.get('job_order')
        if job_order_id:
            queryset = queryset.filter(job_order_id=job_order_id)
        status_param = self.request.query_params.get('status')
        if status_param and status_param != 'all':
            queryset = queryset.filter(status=status_param)
        search_query = self.request.query_params.get('search', '').strip()
        if search_query:
            queryset = queryset.filter(
                models.Q(name__icontains=search_query) |
                models.Q(phone__icontains=search_query) |
                models.Q(work_done__icontains=search_query) |
                models.Q(job_order__title__icontains=search_query) |
                models.Q(job_order__order_id__icontains=search_query)
            )
        return queryset

    def perform_create(self, serializer):
        payment_amount = serializer.validated_data.get('payment_amount', Decimal('0.00'))
        paid_amount = serializer.validated_data.get('paid_amount', Decimal('0.00'))
        status_val = serializer.validated_data.get('status', 'pending')
        if paid_amount >= payment_amount and payment_amount > 0:
            status_val = 'paid'
        elif paid_amount > 0:
            status_val = 'partially_paid'
        else:
            status_val = 'pending'
        serializer.save(created_by=self.request.user, status=status_val)

    def perform_update(self, serializer):
        instance = serializer.instance
        payment_amount = serializer.validated_data.get('payment_amount', instance.payment_amount)
        paid_amount = serializer.validated_data.get('paid_amount', instance.paid_amount)
        if paid_amount >= payment_amount and payment_amount > 0:
            status_val = 'paid'
        elif paid_amount > 0:
            status_val = 'partially_paid'
        else:
            status_val = 'pending'
        serializer.save(status=status_val)

    @action(detail=True, methods=['post'], url_path='record-payment')
    def record_payment(self, request, pk=None):
        from django.db import transaction
        with transaction.atomic():
            labour = Labour.objects.select_for_update().filter(pk=pk).first()
            if not labour:
                return Response({'error': 'Labour record not found'}, status=status.HTTP_404_NOT_FOUND)
            try:
                amt = Decimal(str(request.data.get('amount', '0')).strip())
            except Exception:
                return Response({'error': 'Invalid payment amount'}, status=status.HTTP_400_BAD_REQUEST)
            if amt <= 0:
                return Response({'error': 'Payment amount must be greater than zero'}, status=status.HTTP_400_BAD_REQUEST)

            curr_paid = labour.paid_amount or Decimal('0.00')
            tot_payment = labour.payment_amount or Decimal('0.00')
            remaining_due = max(Decimal('0.00'), tot_payment - curr_paid)
            if tot_payment > Decimal('0.00') and amt > remaining_due:
                return Response({
                    'error': f'Payment amount ({amt}) exceeds the remaining balance due ({remaining_due}).'
                }, status=status.HTTP_400_BAD_REQUEST)

            labour.paid_amount = curr_paid + amt
            if labour.paid_amount >= tot_payment and tot_payment > 0:
                labour.status = 'paid'
            elif labour.paid_amount > 0:
                labour.status = 'partially_paid'
            labour.save()

            # Generate CashBookEntry disbursement voucher to keep cashbook and bank balances synchronized
            cb = CashBook.objects.first()
            if cb:
                bank_id = request.data.get('bank_account') or request.data.get('bank_account_id')
                pca_id = request.data.get('petty_cash_account') or request.data.get('petty_cash_account_id')
                bank_obj = BankAccount.objects.select_for_update().filter(pk=bank_id).first() if bank_id else None
                pca_obj = PettyCashAccount.objects.select_for_update().filter(pk=pca_id).first() if pca_id else None

                payment_date = request.data.get('payment_date') or timezone.now().date()
                notes = (request.data.get('notes') or f"Disbursement to {labour.name} for {labour.work_done or 'Labour work'}").strip()

                CashBookEntry.objects.create(
                    cashbook=cb,
                    entry_type='out',
                    amount=amt,
                    date=payment_date,
                    category='Labour',
                    debit_type='LABOUR',
                    party_name=labour.name,
                    labour=labour,
                    job_order=labour.job_order,
                    bank_account=bank_obj,
                    bank_name=bank_obj.bank_name if bank_obj else '',
                    petty_cash_account=pca_obj,
                    petty_cash_account_name=pca_obj.name if pca_obj else '',
                    remark=notes,
                    approval_status='approved',
                    created_by=request.user
                )
                if bank_obj:
                    bank_obj.balance = (bank_obj.balance or Decimal('0.00')) - amt
                    bank_obj.save(update_fields=['balance'])
                elif pca_obj:
                    pca_obj.balance = (pca_obj.balance or Decimal('0.00')) - amt
                    pca_obj.save(update_fields=['balance'])

            return Response(self.get_serializer(labour).data)



    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        qs = self.get_queryset()
        total_amount = qs.aggregate(s=Sum('payment_amount'))['s'] or Decimal('0.00')
        paid_amount = qs.aggregate(s=Sum('paid_amount'))['s'] or Decimal('0.00')
        due_amount = max(Decimal('0.00'), total_amount - paid_amount)
        distinct_names = qs.values('name').distinct().count()
        pending_count = qs.filter(status__in=['pending', 'partially_paid']).count()
        settled_count = qs.filter(status='paid').count()

        return Response({
            'total_labourers': distinct_names,
            'total_entries': qs.count(),
            'total_amount': float(total_amount),
            'paid_amount': float(paid_amount),
            'due_amount': float(due_amount),
            'pending_count': pending_count,
            'settled_count': settled_count
        })

class DashboardAPIView(views.APIView):
    permission_classes = [IsAuthenticated]
    
    def get(self, request):
        start_date_str = request.query_params.get('start_date')
        end_date_str = request.query_params.get('end_date')
        
        if start_date_str and end_date_str:
            try:
                start_date = datetime.datetime.strptime(start_date_str, '%Y-%m-%d').date()
                end_date = datetime.datetime.strptime(end_date_str, '%Y-%m-%d').date()
            except ValueError:
                end_date = timezone.now().date()
                start_date = end_date - datetime.timedelta(days=30)
        else:
            end_date = timezone.now().date()
            start_date = end_date - datetime.timedelta(days=30)
        
        is_admin = is_admin_user(request.user)
        
        cust_qs = Customer.objects.all()
        job_qs = JobOrder.objects.all() if is_admin else JobOrder.objects.filter(created_by=request.user)
        cust_pay_qs = CustomerPayment.objects.all() if is_admin else CustomerPayment.objects.filter(Q(created_by=request.user) | Q(job_order__created_by=request.user))
        exp_qs = (Expense.objects.all() if is_admin else Expense.objects.filter(Q(created_by=request.user) | Q(job_order__created_by=request.user))).exclude(
            Q(category__iexact='Transfer') | Q(description__icontains='Internal Transfer') | Q(description__icontains='➔')
        )
        pay_req_qs = PaymentRequest.objects.all() if is_admin else PaymentRequest.objects.filter(created_by=request.user)
        labour_qs = Labour.objects.all() if is_admin else Labour.objects.filter(created_by=request.user)

        total_customers = cust_qs.count()
        total_job_orders = job_qs.filter(status__in=['Pending', 'In Progress']).count()
        
        income_range = {'payment_date__range': (start_date, end_date)}
        expense_range = {'date__range': (start_date, end_date)}
        labour_range = {'date__range': (start_date, end_date)}
        job_range = {'created_at__date__range': (start_date, end_date)}
        
        total_income = cust_pay_qs.filter(**income_range).aggregate(Sum('amount'))['amount__sum'] or 0
        total_exp = exp_qs.filter(**expense_range).aggregate(Sum('amount'))['amount__sum'] or 0
        total_vend = pay_req_qs.filter(status='Approved', created_at__date__range=(start_date, end_date)).aggregate(Sum('amount'))['amount__sum'] or 0
        total_labour = labour_qs.filter(**labour_range).aggregate(Sum('payment_amount'))['payment_amount__sum'] or 0
        
        total_outgoing = float(total_exp) + float(total_vend) + float(total_labour)
        
        # Jobs by status in range
        jobs_in_range = job_qs.filter(**job_range)
        jobs_by_status = {
            'Pending': jobs_in_range.filter(status='Pending').count(),
            'In Progress': jobs_in_range.filter(status='In Progress').count(),
            'Completed': jobs_in_range.filter(status='Completed').count(),
            'Cancelled': jobs_in_range.filter(status='Cancelled').count(),
        }
        active_jobs_valuation = jobs_in_range.filter(
            status__in=['Pending', 'In Progress']
        ).aggregate(
            tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField())
        )['tot']
        
        # Recent jobs
        recent_jobs = job_qs.select_related('customer').order_by('-created_at')[:5]
        recent_jobs_data = []
        for job in recent_jobs:
            recent_jobs_data.append({
                'id': job.id,
                'title': job.title,
                'customer_name': job.customer.name if job.customer else 'Unknown',
                'total_amount': float(job.total_amount)
            })

        # Trends
        daily_income = cust_pay_qs.filter(**income_range).values('payment_date').annotate(total=Sum('amount'))
        daily_expenses = exp_qs.filter(**expense_range).values('date').annotate(total=Sum('amount'))
        daily_labour = labour_qs.filter(**labour_range).values('date').annotate(total=Sum('payment_amount'))
        
        daily_trends = []
        curr = start_date
        while curr <= end_date:
            inc = next((i['total'] for i in daily_income if i['payment_date'] == curr), 0)
            exp = next((e['total'] for e in daily_expenses if e['date'] == curr), 0)
            lab = next((l['total'] for l in daily_labour if l['date'] == curr), 0)
            
            daily_trends.append({
                'date': str(curr), 
                'income': float(inc),
                'expenses': float(exp) + float(lab)
            })
            curr += datetime.timedelta(days=1)

        from django.db.models import F
        today = timezone.localdate()

        # Per-customer receivables matching CustomerViewSet (excludes Cancelled jobs, Draft/Cancelled invoices, refunds)
        active_job_qs = job_qs.exclude(status='Cancelled')
        inv_scope_qs = Invoice.objects.all() if is_admin else Invoice.objects.filter(Q(created_by=request.user) | Q(customer__created_by=request.user))
        cn_scope_qs = CreditNote.objects.all() if is_admin else CreditNote.objects.filter(Q(created_by=request.user) | Q(customer__created_by=request.user))

        jobs_by_cust = {
            r['customer_id']: r['tot']
            for r in active_job_qs.values('customer_id').annotate(tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField()))
            if r['customer_id'] is not None
        }
        invs_by_cust = {
            r['customer_id']: r['tot']
            for r in inv_scope_qs.filter(job_order__isnull=True).exclude(status__in=['Draft', 'Cancelled']).values('customer_id').annotate(tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField()))
            if r['customer_id'] is not None
        }
        cns_by_cust = {
            r['customer_id']: r['tot']
            for r in cn_scope_qs.exclude(status__in=['Draft', 'Cancelled']).values('customer_id').annotate(tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField()))
            if r['customer_id'] is not None
        }
        pays_by_cust = {
            r['customer_id']: r['tot']
            for r in cust_pay_qs.exclude(payment_type__in=['refund', 'credit_note']).values('customer_id').annotate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))
            if r['customer_id'] is not None
        }
        all_cust_ids = set(jobs_by_cust) | set(invs_by_cust) | set(cns_by_cust) | set(pays_by_cust)
        total_receivables_dec = Decimal('0')
        for cid in all_cust_ids:
            cust_billed = max(
                Decimal('0'),
                jobs_by_cust.get(cid, Decimal('0')) + invs_by_cust.get(cid, Decimal('0')) - cns_by_cust.get(cid, Decimal('0'))
            )
            cust_paid = max(Decimal('0'), pays_by_cust.get(cid, Decimal('0')))
            total_receivables_dec += max(Decimal('0'), cust_billed - cust_paid)
        total_receivables = float(round(total_receivables_dec, 2))

        # Formal Tax Invoice receivables & overdue breakdown
        active_invs = inv_scope_qs.exclude(status__in=['Draft', 'Cancelled']).prefetch_related('payments', 'credit_notes')
        invoice_receivables_dec = Decimal('0')
        overdue_receivables_dec = Decimal('0')
        for inv in active_invs:
            inv_paid = sum((Decimal(str(p.amount or 0)) for p in inv.payments.all()), Decimal('0'))
            inv_cn = sum((Decimal(str(cn.total_amount or 0)) for cn in inv.credit_notes.all() if cn.status not in ('Draft', 'Cancelled')), Decimal('0'))
            inv_bal = max(Decimal('0'), Decimal(str(inv.total_amount or 0)) - inv_paid - inv_cn)
            invoice_receivables_dec += inv_bal
            if inv_bal > Decimal('0') and (inv.status == 'Overdue' or (inv.due_date and inv.due_date < today)):
                overdue_receivables_dec += inv_bal

        # Per-vendor payables matching VendorViewSet (excludes non-vendor expenses & Cancelled jobs) + unassigned Labour dues
        total_vendor_payables_dec = Decimal('0')
        if is_admin:
            for v in Vendor.objects.all().prefetch_related('labours', 'job_orders', 'job_orders__expenses', 'expenses', 'payments'):
                lab_sum = sum((Decimal(str(l.payment_amount or 0)) for l in v.labours.all()), Decimal('0'))
                ob = Decimal(str(v.opening_balance or 0))
                assigned_jobs = [j for j in v.job_orders.all() if j.status != 'Cancelled']
                assigned_job_ids = {j.id for j in assigned_jobs}
                job_assigned_sum = sum(
                    (
                        Decimal(str(j.total_amount or 0)) +
                        sum((Decimal(str(e.amount or 0)) for e in j.expenses.all() if e.vendor_id == v.id), Decimal('0'))
                        for j in assigned_jobs
                    ),
                    Decimal('0')
                )
                other_exp_sum = sum(
                    (Decimal(str(e.amount or 0)) for e in v.expenses.all() if e.job_order_id not in assigned_job_ids),
                    Decimal('0')
                )
                v_billed = job_assigned_sum + other_exp_sum + lab_sum + ob
                v_paid = sum((Decimal(str(p.amount or 0)) for p in v.payments.all()), Decimal('0'))
                total_vendor_payables_dec += max(Decimal('0'), v_billed - v_paid)
            unassigned_labour_payables = Labour.objects.filter(
                vendor__isnull=True,
                status__in=['pending', 'partially_paid']
            ).aggregate(
                tot=Coalesce(Sum(F('payment_amount') - F('paid_amount')), Decimal('0'), output_field=DecimalField())
            )['tot']
        else:
            vend_exp_billed = exp_qs.filter(vendor__isnull=False).aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
            vend_paid_scoped = VendorPayment.objects.filter(Q(created_by=request.user) | Q(job_order__created_by=request.user)).aggregate(
                tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField())
            )['tot']
            total_vendor_payables_dec = max(Decimal('0'), vend_exp_billed - vend_paid_scoped)
            unassigned_labour_payables = labour_qs.filter(
                status__in=['pending', 'partially_paid']
            ).aggregate(
                tot=Coalesce(Sum(F('payment_amount') - F('paid_amount')), Decimal('0'), output_field=DecimalField())
            )['tot']

        total_payables = float(round(total_vendor_payables_dec + max(Decimal('0'), unassigned_labour_payables), 2))

        cb_cash_opening = CashBook.objects.aggregate(tot=Coalesce(Sum('opening_balance'), Decimal('0'), output_field=DecimalField()))['tot']
        cb_cash_in = CashBookEntry.objects.filter(entry_type='in', cashbook__isnull=False, bank_account__isnull=True, petty_cash_account__isnull=True).exclude(approval_status='rejected').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        cb_cash_out = CashBookEntry.objects.filter(entry_type='out', cashbook__isnull=False, bank_account__isnull=True, petty_cash_account__isnull=True).exclude(approval_status='rejected').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        cb_physical_cash = max(Decimal('0'), cb_cash_opening + cb_cash_in - cb_cash_out)
        bank_balance = BankAccount.objects.aggregate(tot=Coalesce(Sum('balance'), Decimal('0'), output_field=DecimalField()))['tot']
        petty_balance = PettyCashAccount.objects.aggregate(tot=Coalesce(Sum('balance'), Decimal('0'), output_field=DecimalField()))['tot']
        total_cash_balance = float(cb_physical_cash + bank_balance + petty_balance)


        return Response({
            'total_customers': total_customers,
            'total_job_orders': total_job_orders,
            'active_jobs_valuation': float(active_jobs_valuation),
            'total_income': float(total_income),
            'total_outgoing': total_outgoing,
            'total_receivables': total_receivables,
            'invoice_receivables': float(round(invoice_receivables_dec, 2)),
            'overdue_receivables': float(round(overdue_receivables_dec, 2)),
            'total_payables': total_payables,
            'cash_balance': total_cash_balance,
            'jobs_by_status': jobs_by_status,
            'recent_jobs': recent_jobs_data,
            'daily_trends': daily_trends
        })

class ReportAPIView(views.APIView):
    permission_classes = [IsAuthenticated]

    def perform_content_negotiation(self, request, force=False):
        # Prevent DRF 404 when format=pdf is passed as a query parameter
        if request.query_params.get('format') == 'pdf' or request.query_params.get('export_format') == 'pdf':
            renderers = self.get_renderers()
            return renderers[0], renderers[0].media_type
        return super().perform_content_negotiation(request, force=force)
    
    def get(self, request):
        try:
            start_date_str = request.query_params.get('start_date')
            end_date_str = request.query_params.get('end_date')
            
            if start_date_str and end_date_str:
                start_date = datetime.datetime.strptime(start_date_str, '%Y-%m-%d').date()
                end_date = datetime.datetime.strptime(end_date_str, '%Y-%m-%d').date()
            else:
                end_date = timezone.now().date()
                start_date = end_date - datetime.timedelta(days=365)

            is_admin = is_admin_user(request.user)

            # Scoped base querysets
            job_base = JobOrder.objects.all() if is_admin else JobOrder.objects.filter(created_by=request.user)
            cust_base = Customer.objects.all()
            vend_base = Vendor.objects.all()
            cust_pay_base = CustomerPayment.objects.all() if is_admin else CustomerPayment.objects.filter(Q(created_by=request.user) | Q(job_order__created_by=request.user))
            exp_base = (Expense.objects.all() if is_admin else Expense.objects.filter(Q(created_by=request.user) | Q(job_order__created_by=request.user))).exclude(
                Q(category__iexact='Transfer') | Q(description__icontains='Internal Transfer') | Q(description__icontains='➔')
            )
            vend_pay_base = VendorPayment.objects.all() if is_admin else VendorPayment.objects.filter(Q(created_by=request.user) | Q(job_order__created_by=request.user))
            pay_req_base = PaymentRequest.objects.all() if is_admin else PaymentRequest.objects.filter(created_by=request.user)
            labour_base = Labour.objects.all() if is_admin else Labour.objects.filter(created_by=request.user)

            # 1. Financial Trends
            monthly_income = cust_pay_base.filter(payment_date__range=(start_date, end_date))\
                .annotate(month=TruncMonth('payment_date')).values('month').annotate(total=Sum('amount')).order_by('month')
            
            monthly_expenses = exp_base.filter(date__range=(start_date, end_date))\
                .annotate(month=TruncMonth('date')).values('month').annotate(total=Sum('amount')).order_by('month')

            # 2. Customer Aggregate (including standalone invoices & credit notes)
            cust_job_rev = JobOrder.objects.filter(customer=OuterRef('pk')).values('customer').annotate(total=Sum('total_amount')).values('total')[:1]
            cust_inv_rev = Invoice.objects.filter(customer=OuterRef('pk'), job_order__isnull=True).values('customer').annotate(total=Sum('total_amount')).values('total')[:1]
            cust_cn_rev = CreditNote.objects.filter(customer=OuterRef('pk')).exclude(status__in=['Draft', 'Cancelled']).values('customer').annotate(total=Sum('total_amount')).values('total')[:1]
            cust_paid = CustomerPayment.objects.filter(customer=OuterRef('pk')).values('customer').annotate(
                total=Sum(
                    Case(
                        When(payment_type='refund', then=-F('amount')),
                        default=F('amount'),
                        output_field=DecimalField(max_digits=12, decimal_places=2)
                    )
                )
            ).values('total')[:1]

            customers = cust_base.annotate(
                total_jobs=Count('job_orders', distinct=True),
                job_rev_sum=Coalesce(Subquery(cust_job_rev, output_field=DecimalField(max_digits=12, decimal_places=2)), Decimal('0')),
                inv_rev_sum=Coalesce(Subquery(cust_inv_rev, output_field=DecimalField(max_digits=12, decimal_places=2)), Decimal('0')),
                cn_rev_sum=Coalesce(Subquery(cust_cn_rev, output_field=DecimalField(max_digits=12, decimal_places=2)), Decimal('0')),
                paid_sum=Coalesce(Subquery(cust_paid, output_field=DecimalField(max_digits=12, decimal_places=2)), Decimal('0'))
            ).annotate(
                rev_sum=F('job_rev_sum') + F('inv_rev_sum') - F('cn_rev_sum'),
                total_revenue=F('job_rev_sum') + F('inv_rev_sum') - F('cn_rev_sum'),
                balance=F('job_rev_sum') + F('inv_rev_sum') - F('cn_rev_sum') - F('paid_sum')
            ).values('id', 'name', 'email', 'phone', 'total_jobs', 'rev_sum', 'total_revenue', 'paid_sum', 'balance')

            # 3. Vendor Aggregate (including VendorPayment and PaymentRequest)
            vend_purch = Expense.objects.filter(vendor=OuterRef('pk')).values('vendor').annotate(total=Sum('amount')).values('total')[:1]
            vend_vp = VendorPayment.objects.filter(vendor=OuterRef('pk')).values('vendor').annotate(total=Sum('amount')).values('total')[:1]
            vend_pr = PaymentRequest.objects.filter(vendor=OuterRef('pk'), status='Approved').values('vendor').annotate(total=Sum('amount')).values('total')[:1]

            vendors = vend_base.annotate(
                total_purchases=Count('expenses', distinct=True),
                purch_sum=Coalesce(Subquery(vend_purch, output_field=DecimalField(max_digits=12, decimal_places=2)), Decimal('0')),
                vp_paid_sum=Coalesce(Subquery(vend_vp, output_field=DecimalField(max_digits=12, decimal_places=2)), Decimal('0')),
                pr_paid_sum=Coalesce(Subquery(vend_pr, output_field=DecimalField(max_digits=12, decimal_places=2)), Decimal('0')),
            ).annotate(
                paid_sum=F('vp_paid_sum') + F('pr_paid_sum'),
                total_paid=F('vp_paid_sum') + F('pr_paid_sum'),
                balance=F('purch_sum') - (F('vp_paid_sum') + F('pr_paid_sum'))
            ).values('id', 'name', 'business_group', 'email', 'phone', 'total_purchases', 'purch_sum', 'total_paid', 'balance')

            # 4. Job Orders Aggregate
            job_paid_sq = CustomerPayment.objects.filter(job_order=OuterRef('pk')).values('job_order').annotate(total=Sum('amount')).values('total')[:1]
            
            jobs = job_base.select_related('customer').annotate(
                paid=Coalesce(Subquery(job_paid_sq, output_field=DecimalField()), Decimal('0')),
                balance=F('total_amount') - Coalesce(Subquery(job_paid_sq, output_field=DecimalField()), Decimal('0'))
            ).values('id', 'order_id', 'title', 'customer__name', 'status', 'total_amount', 'paid', 'balance')

            # 5. Job P&L (if job_id provided)
            job_id = request.query_params.get('job_id')
            job_pl = None
            if job_id:
                try:
                    job_obj = job_base.get(id=job_id)
                    rev = cust_pay_base.filter(job_order=job_obj).aggregate(Sum('amount'))['amount__sum'] or 0
                    exp = exp_base.filter(job_order=job_obj).aggregate(Sum('amount'))['amount__sum'] or 0
                    job_pl = {
                        'job_id': job_obj.id,
                        'title': job_obj.title,
                        'client_name': job_obj.customer.name if job_obj.customer else 'Unknown',
                        'status': job_obj.status,
                        'contract_total': float(job_obj.total_amount),
                        'revenue': float(rev),
                        'expenses': float(exp),
                        'profit': float(rev) - float(exp)
                    }
                except (JobOrder.DoesNotExist, ValueError): pass

            # 6. Expense Report Data
            expenses_qs = exp_base.select_related('vendor', 'job_order', 'created_by').order_by('-date', '-id')
            if start_date_str and end_date_str:
                expenses_qs = expenses_qs.filter(date__range=(start_date, end_date))
                
            opening_balance_qs = exp_base.filter(is_opening_balance=True, date__lte=end_date)
            opening_balance = opening_balance_qs.aggregate(Sum('amount'))['amount__sum'] or Decimal('0')
            
            all_income = cust_pay_base.filter(payment_date__lte=end_date).aggregate(Sum('amount'))['amount__sum'] or Decimal('0')
            # Deduplicate vendor payments from expense bills: direct operational expenses + max(vendor incurred expenses, vendor cash payments) + labour
            direct_exp = exp_base.filter(is_opening_balance=False, vendor__isnull=True, date__lte=end_date).aggregate(Sum('amount'))['amount__sum'] or Decimal('0')
            vendor_exp = exp_base.filter(is_opening_balance=False, vendor__isnull=False, date__lte=end_date).aggregate(Sum('amount'))['amount__sum'] or Decimal('0')
            all_vendor_req = pay_req_base.filter(status='Approved', created_at__date__lte=end_date).aggregate(Sum('amount'))['amount__sum'] or Decimal('0')
            all_vendor_pay = vend_pay_base.filter(payment_date__lte=end_date).aggregate(Sum('amount'))['amount__sum'] or Decimal('0')
            vendor_outflow = max(vendor_exp, all_vendor_req + all_vendor_pay)
            all_labour = labour_base.filter(date__lte=end_date).aggregate(Sum('payment_amount'))['payment_amount__sum'] or Decimal('0')
            
            bank_balance = float(opening_balance + all_income - direct_exp - vendor_outflow - all_labour)
            
            expense_list = [
                {
                    'id': e.id,
                    'date': str(e.date),
                    'description': e.description or '',
                    'amount': float(e.amount or 0),
                    'category': e.category or 'General',
                    'type': e.type or 'Company',
                    'vendor_name': e.vendor.name if e.vendor else '',
                    'job_order_number': (e.job_order.order_id or f"#JOB{e.job_order_id}") if e.job_order else '',
                    'job_order_title': e.job_order.title if e.job_order else '',
                    'payment_method': (e.custom_fields or {}).get('payment_method', '') if isinstance(e.custom_fields, dict) else '',
                    'created_by_name': e.created_by.username if e.created_by else 'System',
                }
                for e in expenses_qs.filter(is_opening_balance=False)
            ]
            
            actual_bank_total = float(BankAccount.objects.filter(status='Active').aggregate(tot=Coalesce(Sum('balance'), Decimal('0'), output_field=DecimalField()))['tot'])
            actual_pca_total = float(PettyCashAccount.objects.filter(status='Active').aggregate(tot=Coalesce(Sum('balance'), Decimal('0'), output_field=DecimalField()))['tot'])
            direct_period_exp = float(expenses_qs.filter(is_opening_balance=False, vendor__isnull=True).aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot'])
            vendor_period_exp = float(expenses_qs.filter(is_opening_balance=False, vendor__isnull=False).aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot'])

            expense_report = {
                'opening_balance': float(opening_balance),
                'bank_balance': bank_balance,
                'closing_balance': bank_balance,
                'actual_bank_balance': actual_bank_total,
                'actual_petty_cash_balance': actual_pca_total,
                'actual_total_liquidity': actual_bank_total + actual_pca_total,
                'direct_expenses_total': direct_period_exp,
                'vendor_expenses_total': vendor_period_exp,
                'expenses': expense_list
            }

            # 7. Cashbook Sections: Cash In, Cash Out, and Fund Transfers
            if is_admin:
                cb_base = CashBookEntry.objects.filter(cashbook__isnull=True)
            else:
                cb_base = CashBookEntry.objects.filter(
                    Q(created_by=request.user) |
                    Q(staff_user=request.user) |
                    Q(petty_cash_account__owner=request.user) |
                    Q(petty_cash_account__primary_user=request.user)
                )
            cb_base = cb_base.exclude(approval_status='rejected').select_related(
                'bank_account', 'petty_cash_account', 'customer', 'vendor', 'labour', 'job_order', 'staff_user', 'expense', 'created_by'
            )
            if start_date_str and end_date_str:
                cb_base = cb_base.filter(date__range=(start_date, end_date))
            elif start_date_str:
                cb_base = cb_base.filter(date__gte=start_date_str)
            elif end_date_str:
                cb_base = cb_base.filter(date__lte=end_date_str)

            transfer_q = (
                Q(debit_type__iexact='Transfer') |
                Q(category__iexact='Transfer') |
                Q(party_name__icontains='Internal Transfer') |
                Q(remark__icontains='Internal Transfer') |
                Q(party_name__icontains='➔') |
                Q(party_name__icontains='->') |
                (Q(petty_cash_account__isnull=False) & Q(bank_account__isnull=False)) |
                (Q(transaction_type__iexact='Bank Withdrawal') & Q(customer__isnull=True))
            ) & Q(customer__isnull=True, vendor__isnull=True, labour__isnull=True)

            def _serialize_cb_entry(e):
                acc_name = (
                    e.bank_account_name or
                    (e.bank_account.bank_name if e.bank_account else '') or
                    e.petty_cash_account_name or
                    (e.petty_cash_account.name if e.petty_cash_account else '')
                )
                entity_name = (
                    e.party_name or
                    (e.customer.name if e.customer else '') or
                    (e.vendor.name if e.vendor else '') or
                    (e.labour.name if e.labour else '') or
                    e.staff_name or
                    (e.staff_user.username if e.staff_user else '') or
                    'General'
                )
                return {
                    'id': e.id,
                    'date': str(e.date),
                    'time': str(e.time)[:5] if e.time else '',
                    'entry_type': e.entry_type,
                    'debit_type': e.debit_type or '',
                    'party_name': entity_name,
                    'category': e.category or 'General',
                    'payment_mode': e.payment_mode or 'Petty Cash',
                    'account_name': acc_name or (e.payment_mode or 'Cash'),
                    'job_order_number': (e.job_order.order_id or f"#JOB{e.job_order_id}") if e.job_order else '',
                    'job_order_title': e.job_order.title if e.job_order else '',
                    'remark': e.remark or '',
                    'reference_number': e.reference_number or '',
                    'billed_amount': float(e.expense.amount) if (e.expense and e.expense.amount is not None) else 0.0,
                    'amount': float(e.amount or 0),
                    'created_by_name': e.created_by.username if e.created_by else 'System',
                }

            cash_in_entries = [_serialize_cb_entry(e) for e in cb_base.filter(entry_type='in').exclude(transfer_q).order_by('-date', '-time', '-id')]
            cash_out_entries = [_serialize_cb_entry(e) for e in cb_base.filter(entry_type='out').exclude(transfer_q).order_by('-date', '-time', '-id')]

            bank_name_set = {b.strip().lower() for b in BankAccount.objects.values_list('bank_name', flat=True) if b}
            pca_name_set = {p.strip().lower() for p in PettyCashAccount.objects.values_list('name', flat=True) if p}

            def _is_bank_label(lbl, fallback=False):
                low = (lbl or '').strip().lower()
                if not low:
                    return fallback
                if low in bank_name_set or 'bank' in low:
                    return True
                if low in pca_name_set or 'petty' in low or 'cash' in low:
                    return False
                return fallback

            raw_transfers = cb_base.filter(transfer_q).order_by('-date', '-time', '-id')
            fund_transfer_entries = []
            seen_transfer_keys = set()
            for e in raw_transfers:
                p_name = e.party_name or ''
                t_key = (str(e.date), str(e.time or ''), f"{float(e.amount or 0):.2f}", p_name.strip().lower())
                if ('➔' in p_name or '->' in p_name) and t_key in seen_transfer_keys:
                    continue
                seen_transfer_keys.add(t_key)

                from_acc = ''
                to_acc = ''
                arrow_match = None
                if '(' in p_name and ')' in p_name:
                    inner = p_name[p_name.find('(') + 1:p_name.rfind(')')]
                    sep = '➔' if '➔' in inner else ('->' if '->' in inner else None)
                    if sep:
                        parts = [p.strip() for p in inner.split(sep, 1)]
                        if len(parts) == 2:
                            from_acc, to_acc = parts[0], parts[1]
                            arrow_match = True
                if not arrow_match:
                    acc_label = (
                        e.bank_account_name or
                        (e.bank_account.bank_name if e.bank_account else '') or
                        e.petty_cash_account_name or
                        (e.petty_cash_account.name if e.petty_cash_account else '') or
                        e.payment_mode or 'Account'
                    )
                    if e.entry_type == 'out':
                        from_acc = acc_label
                        to_acc = 'Destination Account'
                    else:
                        from_acc = 'Source Account'
                        to_acc = acc_label

                tx_low = (e.transaction_type or '').lower()
                p_low = p_name.lower()
                if 'internal petty cash transfer' in p_low:
                    trf_cat = 'cash_to_cash'
                elif 'internal bank transfer' in p_low:
                    trf_cat = 'bank_to_bank'
                elif 'bank withdrawal' in tx_low:
                    trf_cat = 'bank_to_cash'
                elif _is_bank_label(from_acc) and _is_bank_label(to_acc):
                    trf_cat = 'bank_to_bank'
                elif not _is_bank_label(from_acc, fallback=True) and not _is_bank_label(to_acc, fallback=True):
                    trf_cat = 'cash_to_cash'
                elif _is_bank_label(from_acc):
                    trf_cat = 'bank_to_cash'
                else:
                    trf_cat = 'cash_to_bank'

                cf = e.custom_fields if isinstance(e.custom_fields, dict) else {}
                fund_transfer_entries.append({
                    'id': e.id,
                    'paired_entry_id': cf.get('paired_entry_id'),
                    'date': str(e.date),
                    'time': str(e.time)[:5] if e.time else '',
                    'from_account': from_acc,
                    'to_account': to_acc,
                    'transfer_category': trf_cat,
                    'transfer_type': e.transaction_type or e.payment_mode or 'Internal Transfer',
                    'payment_mode': e.payment_mode or 'Bank Transfer',
                    'remark': e.remark or p_name or 'Fund Transfer',
                    'reference_number': e.reference_number or f"TRF-{e.id}",
                    'amount': float(e.amount or 0),
                    'created_by_name': e.created_by.username if e.created_by else 'System',
                })

            # 8. Edited Entries Audit Trail (from AuditLog + fallback for entries modified before audit logging)
            from django.utils import timezone as dj_timezone

            def _fmt_ts(dt):
                if not dt:
                    return ''
                try:
                    return dj_timezone.localtime(dt).strftime('%Y-%m-%d %H:%M')
                except Exception:
                    return dt.strftime('%Y-%m-%d %H:%M')

            audit_qs = AuditLog.objects.filter(
                model_name='CashBookEntry',
                action__in=['ENTRY_EDIT', 'TRANSFER_EDIT'],
            ).select_related('user').order_by('-created_at', '-id')

            if not is_admin:
                allowed_cb_ids = list(
                    CashBookEntry.objects.filter(
                        Q(created_by=request.user) |
                        Q(staff_user=request.user) |
                        Q(petty_cash_account__owner=request.user) |
                        Q(petty_cash_account__primary_user=request.user)
                    ).values_list('id', flat=True)
                )
                audit_qs = audit_qs.filter(Q(user=request.user) | Q(record_id__in=[str(x) for x in allowed_cb_ids]))

            raw_logs = list(audit_qs[:500])
            log_cb_ids = [int(lg.record_id) for lg in raw_logs if lg.record_id and str(lg.record_id).isdigit()]
            log_cb_map = {
                c.id: c
                for c in CashBookEntry.objects.filter(id__in=log_cb_ids).select_related('bank_account', 'petty_cash_account')
            }

            edited_entries = []
            edited_entry_ids = set()
            for lg in raw_logs:
                old_v = lg.old_value if isinstance(lg.old_value, dict) else {}
                new_v = lg.new_value if isinstance(lg.new_value, dict) else {}
                entry_date = str(new_v.get('date') or old_v.get('date') or '')
                edited_date = _fmt_ts(lg.created_at)[:10]
                filter_date = entry_date or edited_date
                if start_date_str and filter_date and filter_date < start_date_str:
                    continue
                if end_date_str and filter_date and filter_date > end_date_str:
                    continue

                rec_id = int(lg.record_id) if (lg.record_id and str(lg.record_id).isdigit()) else None
                if rec_id:
                    edited_entry_ids.add(rec_id)
                    cb_obj = log_cb_map.get(rec_id)
                    if cb_obj and isinstance(cb_obj.custom_fields, dict) and cb_obj.custom_fields.get('paired_entry_id'):
                        try:
                            edited_entry_ids.add(int(cb_obj.custom_fields['paired_entry_id']))
                        except (TypeError, ValueError):
                            pass

                is_trf_log = lg.action == 'TRANSFER_EDIT' or bool(new_v.get('is_transfer'))
                if is_trf_log:
                    f_acc = new_v.get('from_account') or old_v.get('from_account') or '-'
                    t_acc = new_v.get('to_account') or old_v.get('to_account') or '-'
                    acc_label = f"{f_acc} -> {t_acc}"
                else:
                    acc_label = new_v.get('account_name') or old_v.get('account_name') or new_v.get('payment_mode') or '-'

                party_lbl = new_v.get('party_name') or old_v.get('party_name') or ''
                remark_lbl = new_v.get('remark') or old_v.get('remark') or ''
                party_or_desc = party_lbl if not remark_lbl or party_lbl == remark_lbl else f"{party_lbl} — {remark_lbl}" if party_lbl else remark_lbl
                if not party_or_desc:
                    party_or_desc = 'Cashbook Transfer' if is_trf_log else 'Cashbook Entry'

                edited_entries.append({
                    'id': f"log-{lg.id}",
                    'entry_id': rec_id,
                    'action': lg.action,
                    'edit_type_label': 'Transfer Edit' if is_trf_log else 'Entry Edit',
                    'edited_at': _fmt_ts(lg.created_at),
                    'entry_date': entry_date or edited_date,
                    'payment_mode': new_v.get('payment_mode') or ('Bank Transfer' if is_trf_log else 'Petty Cash'),
                    'account_label': acc_label,
                    'party_or_desc': party_or_desc,
                    'reference_number': new_v.get('reference_number') or old_v.get('reference_number') or '',
                    'changes_summary': lg.note or 'Updated',
                    'old_amount': float(old_v['amount']) if old_v.get('amount') is not None else None,
                    'new_amount': float(new_v['amount']) if new_v.get('amount') is not None else 0.0,
                    'edited_by_name': lg.user.username if lg.user else 'System',
                    'is_legacy': False,
                })

            legacy_seen_ids = set(edited_entry_ids)
            for e in cb_base.order_by('-updated_at', '-id'):
                if not (e.updated_at and e.created_at):
                    continue
                if (e.updated_at - e.created_at).total_seconds() <= 5:
                    continue
                cf = e.custom_fields if isinstance(e.custom_fields, dict) else {}
                paired_id = cf.get('paired_entry_id')
                try:
                    paired_int = int(paired_id) if paired_id is not None else None
                except (TypeError, ValueError):
                    paired_int = None
                if e.id in legacy_seen_ids or (paired_int and paired_int in legacy_seen_ids):
                    edited_entry_ids.add(e.id)
                    if paired_int:
                        edited_entry_ids.add(paired_int)
                    continue
                legacy_seen_ids.add(e.id)
                edited_entry_ids.add(e.id)
                if paired_int:
                    legacy_seen_ids.add(paired_int)
                    edited_entry_ids.add(paired_int)

                is_trf = bool(cf.get('is_internal_transfer') or (e.category or '').lower() == 'transfer' or (e.debit_type or '').lower() == 'transfer')
                acc_lbl = (
                    e.bank_account_name or
                    (e.bank_account.bank_name if e.bank_account else '') or
                    e.petty_cash_account_name or
                    (e.petty_cash_account.name if e.petty_cash_account else '') or
                    e.payment_mode or '-'
                )
                party_lbl = e.party_name or (e.customer.name if e.customer else '') or (e.vendor.name if e.vendor else '') or 'Cashbook Entry'
                edited_entries.append({
                    'id': f"legacy-{e.id}",
                    'entry_id': e.id,
                    'action': 'TRANSFER_EDIT' if is_trf else 'ENTRY_EDIT',
                    'edit_type_label': 'Transfer Edit' if is_trf else 'Entry Edit',
                    'edited_at': _fmt_ts(e.updated_at),
                    'entry_date': str(e.date),
                    'payment_mode': e.payment_mode or 'Petty Cash',
                    'account_label': acc_lbl,
                    'party_or_desc': f"{party_lbl} — {e.remark}" if (e.remark and e.remark != party_lbl) else party_lbl,
                    'reference_number': e.reference_number or '',
                    'changes_summary': 'Edited entry (recorded before detailed diff tracking)',
                    'old_amount': None,
                    'new_amount': float(e.amount or 0),
                    'edited_by_name': e.created_by.username if e.created_by else 'System',
                    'is_legacy': True,
                })

            edited_entries.sort(key=lambda r: (r.get('edited_at') or '', str(r.get('id') or '')), reverse=True)

            # 9. Unified All Cashbook & Bank Entries (sorted newest first)
            all_entries = []
            for r in cash_in_entries:
                all_entries.append({
                    **r,
                    'type_label': 'Cash In',
                    'flow': 'in',
                    'party_or_desc': r['party_name'],
                    'account_label': f"{r['payment_mode']} ({r['account_name']})" if r.get('account_name') else r['payment_mode'],
                    'is_edited': r['id'] in edited_entry_ids,
                })
            for r in cash_out_entries:
                all_entries.append({
                    **r,
                    'type_label': 'Cash Out',
                    'flow': 'out',
                    'party_or_desc': r['party_name'],
                    'account_label': f"{r['payment_mode']} ({r['account_name']})" if r.get('account_name') else r['payment_mode'],
                    'is_edited': r['id'] in edited_entry_ids,
                })
            for r in fund_transfer_entries:
                paired_int = None
                try:
                    if r.get('paired_entry_id') is not None:
                        paired_int = int(r['paired_entry_id'])
                except (TypeError, ValueError):
                    paired_int = None
                is_trf_edited = (r['id'] in edited_entry_ids) or (paired_int in edited_entry_ids if paired_int else False)
                all_entries.append({
                    'id': r['id'],
                    'date': r['date'],
                    'time': r.get('time') or '',
                    'entry_type': 'transfer',
                    'debit_type': 'Transfer',
                    'type_label': 'Fund Transfer',
                    'flow': 'transfer',
                    'party_or_desc': r.get('remark') or r.get('transfer_type') or 'Fund Transfer',
                    'category': 'Transfer',
                    'payment_mode': r.get('payment_mode') or 'Bank Transfer',
                    'account_label': f"{r['from_account']} -> {r['to_account']}",
                    'job_order_number': '',
                    'job_order_title': '',
                    'remark': r.get('remark') or '',
                    'reference_number': r.get('reference_number') or '',
                    'amount': r['amount'],
                    'created_by_name': r.get('created_by_name') or 'System',
                    'is_edited': is_trf_edited,
                })
            all_entries.sort(key=lambda r: (r.get('date') or '', r.get('time') or '', int(r.get('id') or 0)), reverse=True)

            # Safe date formatting helper
            def fmt_month(dt):
                if not dt: return ''
                if hasattr(dt, 'strftime'): return dt.strftime('%Y-%m')
                return str(dt)[:7] # Fallback for strings

            formatted_income = [{'month': fmt_month(i['month']), 'total': float(i['total'] or 0)} for i in monthly_income]
            formatted_expenses = [{'month': fmt_month(e['month']), 'total': float(e['total'] or 0)} for e in monthly_expenses]
            if not formatted_income and not formatted_expenses:
                current_m = datetime.datetime.now().strftime('%Y-%m')
                formatted_income = [{'month': current_m, 'total': 0.0}]
                formatted_expenses = [{'month': current_m, 'total': 0.0}]

            report_payload = {
                'monthly_income': formatted_income,
                'monthly_expenses': formatted_expenses,
                'customers': list(customers),
                'vendors': list(vendors),
                'jobs': [{**j, 'order_id': j['order_id'] or f"#JOB{j['id']}"} for j in jobs],
                'job_pl': job_pl,
                'expense_report': expense_report,
                'cash_in_entries': cash_in_entries,
                'cash_out_entries': cash_out_entries,
                'fund_transfer_entries': fund_transfer_entries,
                'all_entries': all_entries,
                'edited_entries': edited_entries,
            }

            if request.query_params.get('export_format') == 'pdf' or request.query_params.get('format') == 'pdf' or request.query_params.get('pdf') == 'true':
                from django.http import HttpResponse
                from .pdf_generator import universal_pdf_generator, format_dynamic_filename
                tab = request.query_params.get('tab', 'cash_in')
                filters = {
                    'start_date': start_date_str or (str(start_date) if start_date else None),
                    'end_date': end_date_str or (str(end_date) if end_date else None),
                    'job_id': job_id
                }

                pdf_data = {'kpis': [], 'records': []}
                if tab == 'all':
                    tot_in = sum(r['amount'] for r in all_entries if r['flow'] == 'in')
                    tot_out = sum(r['amount'] for r in all_entries if r['flow'] == 'out')
                    tot_trf = sum(r['amount'] for r in all_entries if r['flow'] == 'transfer')
                    pdf_data = {
                        'kpis': [
                            {'label': 'Total Entries', 'value': str(len(all_entries))},
                            {'label': 'Cash In', 'value': f"SAR {tot_in:,.2f}"},
                            {'label': 'Cash Out', 'value': f"SAR {tot_out:,.2f}"},
                            {'label': 'Transfers', 'value': f"SAR {tot_trf:,.2f}"},
                            {'label': 'Edited Entries', 'value': str(len(edited_entries))},
                        ],
                        'records': [
                            {
                                'Date': r['date'],
                                'Type': f"{r['type_label']} (Edited)" if r.get('is_edited') else r['type_label'],
                                'Party / Desc': r['party_or_desc'],
                                'Account / Route': r['account_label'],
                                'Ref #': r['reference_number'] or '-',
                                'Remark': r['remark'] or '-',
                                'Amount (SAR)': f"{r['amount']:,.2f}",
                            }
                            for r in all_entries
                        ]
                    }
                elif tab == 'edited_entries':
                    pdf_data = {
                        'kpis': [
                            {'label': 'Total Edits', 'value': str(len(edited_entries))},
                            {'label': 'Transfer Edits', 'value': str(sum(1 for r in edited_entries if r['action'] == 'TRANSFER_EDIT'))},
                            {'label': 'Entry Edits', 'value': str(sum(1 for r in edited_entries if r['action'] == 'ENTRY_EDIT'))},
                        ],
                        'records': [
                            {
                                'Edited At': r['edited_at'],
                                'Action': r['edit_type_label'],
                                'Entry Date': r['entry_date'],
                                'Account / Route': r['account_label'],
                                'Changes': r['changes_summary'],
                                'Edited By': r['edited_by_name'],
                                'New Amount (SAR)': f"{r['new_amount']:,.2f}",
                            }
                            for r in edited_entries
                        ]
                    }
                elif tab == 'cash_in':
                    tot_in = sum(r['amount'] for r in cash_in_entries)
                    pdf_data = {
                        'kpis': [
                            {'label': 'Total Cash In', 'value': f"SAR {tot_in:,.2f}"},
                            {'label': 'Total Entries', 'value': str(len(cash_in_entries))}
                        ],
                        'records': [
                            {
                                'Date': r['date'],
                                'Party / Payer': r['party_name'],
                                'Category': r['category'],
                                'Channel': f"{r['payment_mode']} ({r['account_name']})",
                                'Job Order': r['job_order_number'] or '-',
                                'Remark': r['remark'] or '-',
                                'Amount (SAR)': f"{r['amount']:,.2f}",
                            }
                            for r in cash_in_entries
                        ]
                    }
                elif tab == 'cash_out':
                    tot_out = sum(r['amount'] for r in cash_out_entries)
                    pdf_data = {
                        'kpis': [
                            {'label': 'Total Cash Out', 'value': f"SAR {tot_out:,.2f}"},
                            {'label': 'Total Entries', 'value': str(len(cash_out_entries))}
                        ],
                        'records': [
                            {
                                'Date': r['date'],
                                'Payee / Entity': r['party_name'],
                                'Type': r['debit_type'] or 'Expense',
                                'Category': r['category'],
                                'Channel': f"{r['payment_mode']} ({r['account_name']})",
                                'Remark': r['remark'] or '-',
                                'Amount (SAR)': f"{r['amount']:,.2f}",
                            }
                            for r in cash_out_entries
                        ]
                    }
                elif tab == 'expenses':
                    tot_exp = sum(r['amount'] for r in expense_list)
                    pdf_data = {
                        'kpis': [
                            {'label': 'Opening Balance', 'value': f"SAR {expense_report['opening_balance']:,.2f}"},
                            {'label': 'Total Expenses', 'value': f"SAR {tot_exp:,.2f}"},
                            {'label': 'Closing Balance', 'value': f"SAR {expense_report['closing_balance']:,.2f}"}
                        ],
                        'records': [
                            {
                                'Date': r['date'],
                                'Description': r['description'],
                                'Category': r['category'],
                                'Type': r['type'],
                                'Vendor': r['vendor_name'] or '-',
                                'Job Order': r['job_order_number'] or '-',
                                'Amount (SAR)': f"{r['amount']:,.2f}",
                            }
                            for r in expense_list
                        ]
                    }
                elif tab == 'fund_transfers':
                    tot_trf = sum(r['amount'] for r in fund_transfer_entries)
                    pdf_data = {
                        'kpis': [
                            {'label': 'Total Transfer Volume', 'value': f"SAR {tot_trf:,.2f}"},
                            {'label': 'Transfers Count', 'value': str(len(fund_transfer_entries))}
                        ],
                        'records': [
                            {
                                'Date': r['date'],
                                'From Account': r['from_account'],
                                'To Account': r['to_account'],
                                'Type': r['transfer_type'],
                                'Ref #': r['reference_number'],
                                'Remark': r['remark'],
                                'Amount (SAR)': f"{r['amount']:,.2f}",
                            }
                            for r in fund_transfer_entries
                        ]
                    }
                elif tab == 'customers':
                    pdf_data = {
                        'kpis': [{'label': 'Total Customers', 'value': str(len(report_payload['customers']))}],
                        'records': [
                            {
                                'ID': f"#ID{c['id']}",
                                'Name': c['name'],
                                'Phone': c['phone'] or '-',
                                'Jobs': c['total_jobs'] or 0,
                                'Revenue (SAR)': f"{float(c['total_revenue'] or 0):,.2f}",
                                'Balance (SAR)': f"{float(c['balance'] or 0):,.2f}",
                            }
                            for c in report_payload['customers']
                        ]
                    }
                elif tab == 'vendors':
                    pdf_data = {
                        'kpis': [{'label': 'Total Vendors', 'value': str(len(report_payload['vendors']))}],
                        'records': [
                            {
                                'ID': f"#VET{v['id']}",
                                'Name': v['name'],
                                'Group': v['business_group'] or 'Standard',
                                'Phone': v['phone'] or '-',
                                'Total Paid (SAR)': f"{float(v['total_paid'] or 0):,.2f}",
                                'Balance (SAR)': f"{float(v['balance'] or 0):,.2f}",
                            }
                            for v in report_payload['vendors']
                        ]
                    }
                elif tab == 'jobs':
                    pdf_data = {
                        'kpis': [{'label': 'Total Job Orders', 'value': str(len(report_payload['jobs']))}],
                        'records': [
                            {
                                'Job ID': j['order_id'],
                                'Title': j['title'],
                                'Client': j['customer__name'] or '-',
                                'Status': j['status'],
                                'Contract (SAR)': f"{float(j['total_amount'] or 0):,.2f}",
                                'Paid (SAR)': f"{float(j['paid'] or 0):,.2f}",
                                'Balance (SAR)': f"{float(j['balance'] or 0):,.2f}",
                            }
                            for j in report_payload['jobs']
                        ]
                    }
                else:
                    pdf_data = report_payload

                pdf_bytes = universal_pdf_generator.generate_financial_report_pdf(tab, pdf_data, filters)
                s_str = start_date_str or None
                e_str = end_date_str or datetime.datetime.now().strftime('%Y%m%d')
                filename = format_dynamic_filename('financial_report', tab, s_str, 'to' if s_str else None, e_str)
                response = HttpResponse(pdf_bytes, content_type='application/pdf')
                response['Content-Disposition'] = f'inline; filename="{filename}"'
                return response

            return Response(report_payload)

        except Exception as e:
            logger.exception("Report generation failed")
            return Response({'detail': str(e)}, status=500)

_cached_site_settings = None

def get_cached_site_settings():
    global _cached_site_settings
    if _cached_site_settings is None:
        _cached_site_settings, _ = SiteSettings.objects.get_or_create(id=1)
    return _cached_site_settings

def invalidate_site_settings_cache():
    global _cached_site_settings
    _cached_site_settings = None

class SettingsAPIView(views.APIView):
    permission_classes = [IsAuthenticated]
    def get(self, request):
        s = get_cached_site_settings()
        return Response(SiteSettingsSerializer(s).data)
    def post(self, request):
        if not (request.user.is_staff or request.user.is_superuser or getattr(request.user, 'role', '') == 'Admin'):
            return Response({'detail': 'You do not have permission to modify site settings.'}, status=403)
        s, _ = SiteSettings.objects.get_or_create(id=1)
        ser = SiteSettingsSerializer(s, data=request.data, partial=True)
        if ser.is_valid():
            ser.save()
            invalidate_site_settings_cache()
            return Response(ser.data)
        return Response(ser.errors, status=400)


    def put(self, request):
        return self.post(request)

    def patch(self, request):
        return self.post(request)


class ChangePasswordView(views.APIView):
    permission_classes = [IsAuthenticated]
    def post(self, request):
        from django.contrib.auth.password_validation import validate_password
        from django.core.exceptions import ValidationError
        u = request.user
        curr_pw = request.data.get('current_password')
        new_pw = (request.data.get('new_password') or '').strip()

        if not u.check_password(curr_pw):
            return Response({'detail': 'Incorrect current password.'}, status=400)

        if not new_pw or len(new_pw) < 6:
            return Response({'detail': 'New password must be at least 6 characters long.'}, status=400)

        try:
            validate_password(new_pw, user=u)
        except ValidationError as ve:
            return Response({'detail': ' | '.join(ve.messages)}, status=400)

        u.set_password(new_pw)
        u.save()

        # Revoke old outstanding refresh tokens for this user
        try:
            from rest_framework_simplejwt.token_blacklist.models import OutstandingToken, BlacklistedToken
            for token in OutstandingToken.objects.filter(user=u):
                BlacklistedToken.objects.get_or_create(token=token)
        except Exception:
            pass

        return Response({'status': 'Password updated successfully.'})


class PlanningToolViewSet(viewsets.ModelViewSet):
    serializer_class = PlanningToolSerializer
    permission_classes = [IsAuthenticated]
    queryset = PlanningTool.objects.all().order_by('name')
    pagination_class = None

    def get_queryset(self):
        qs = PlanningTool.objects.all().order_by('name')
        q = self.request.query_params.get('search')
        if q:
            qs = qs.filter(name__icontains=q)
        return qs

class PlanningWorkerViewSet(viewsets.ModelViewSet):
    serializer_class = PlanningWorkerSerializer
    permission_classes = [IsAuthenticated]
    queryset = PlanningWorker.objects.all().order_by('name')
    pagination_class = None

    def get_queryset(self):
        qs = PlanningWorker.objects.all().order_by('name')
        q = self.request.query_params.get('search')
        if q:
            qs = qs.filter(name__icontains=q)
        return qs

class ProjectPlanViewSet(viewsets.ModelViewSet):
    serializer_class = ProjectPlanSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = ProjectPlan.objects.select_related('job_order', 'job_order__customer', 'created_by').all()
        if not is_admin_user(self.request.user):
            qs = qs.filter(
                Q(created_by=self.request.user) |
                Q(job_order__created_by=self.request.user)
            )
        job_id = self.request.query_params.get('job_order')

        if job_id:
            qs = qs.filter(job_order_id=job_id)
        status_filter = self.request.query_params.get('status')
        if status_filter:
            qs = qs.filter(status=status_filter)
        q = self.request.query_params.get('search')
        if q:
            qs = qs.filter(
                Q(title__icontains=q) | 
                Q(description__icontains=q) | 
                Q(job_order__title__icontains=q) | 
                Q(job_order__order_id__icontains=q) |
                Q(job_order__customer__name__icontains=q)
            )
        return qs.order_by('-created_at')

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

class SalaryPaymentViewSet(viewsets.ModelViewSet):
    serializer_class = SalaryPaymentSerializer
    permission_classes = [IsAdminOnly]
    pagination_class = None

    def get_queryset(self):
        qs = SalaryPayment.objects.select_related('created_by').all()
        month = self.request.query_params.get('paid_month')
        if month:
            qs = qs.filter(paid_month=month)
        q = self.request.query_params.get('search')
        if q:
            qs = qs.filter(
                Q(staff_name__icontains=q) |
                Q(paid_month__icontains=q) |
                Q(description__icontains=q)
            )
        return qs.order_by('-payment_date', '-created_at')

    @action(detail=False, methods=['get'], url_path='lookup', permission_classes=[IsAdminOnly])
    def lookup(self, request):
        staff_id = request.query_params.get('staff') or request.query_params.get('staff_id') or request.query_params.get('user_id')
        month = request.query_params.get('paid_month') or request.query_params.get('month')
        if not staff_id or not month:
            return Response({'error': 'staff and paid_month parameters are required.'}, status=status.HTTP_400_BAD_REQUEST)
        matches = SalaryPayment.objects.filter(staff_id=staff_id, paid_month__iexact=month.strip())
        if matches.count() > 1:
            return Response({
                'error': f'Multiple vouchers ({matches.count()}) found for this employee and month. Please resolve duplicates before adding payments.'
            }, status=status.HTTP_400_BAD_REQUEST)
        voucher = matches.first()
        if voucher:
            rem = max(Decimal('0.00'), voucher.total_salary - voucher.amount)
            return Response({
                'exists': True,
                'voucher_id': voucher.id,
                'staff_id': voucher.staff_id,
                'staff_name': voucher.staff_name,
                'paid_month': voucher.paid_month,
                'total_salary': float(voucher.total_salary),
                'amount': float(voucher.amount),
                'remaining_amount': float(rem),
                'created_via': getattr(voucher, 'created_via', 'salary')
            })
        prior = SalaryPayment.objects.filter(staff_id=staff_id).order_by('-payment_date', '-id').first()
        suggested_base = float(prior.base_salary) if (prior and prior.base_salary > 0) else (float(prior.total_salary) if prior else 0.0)
        return Response({
            'exists': False,
            'voucher_id': None,
            'suggested_total_salary': suggested_base,
            'is_suggestion': bool(suggested_base > 0),
            'note': 'Suggested from previous payroll record. Must be confirmed by administrator.',
            'total_salary': 0.0,
            'amount': 0.0,
            'remaining_amount': 0.0
        })

    def perform_create(self, serializer):
        data = serializer.validated_data
        if not data.get('payment_date'):
            serializer.validated_data['payment_date'] = timezone.now().date()
        base = data.get('base_salary') or Decimal('0.00')
        ot_amt = data.get('overtime_amount') or Decimal('0.00')
        tot = data.get('total_salary')
        if tot is None:
            if base > 0 or ot_amt > 0:
                tot = base + ot_amt
            elif data.get('amount') is not None:
                tot = data.get('amount')
            else:
                tot = Decimal('0.00')
        else:
            tot = max(Decimal('0.00'), tot)

        staff_obj = data.get('staff')
        if not staff_obj:
            user_id = self.request.data.get('staff') or self.request.data.get('staff_id') or self.request.data.get('user_id')
            if user_id:
                try:
                    from django.contrib.auth import get_user_model
                    User = get_user_model()
                    staff_obj = User.objects.filter(id=user_id).first()
                except Exception:
                    pass

        # Step 2 Validation: Reject duplicate voucher for same staff + paid_month
        month_val = (data.get('paid_month') or '').strip()
        if staff_obj and month_val:
            existing_v = SalaryPayment.objects.filter(staff=staff_obj, paid_month__iexact=month_val).first()
            if existing_v:
                raise ValidationError({
                    'paid_month': f"A salary voucher already exists for {staff_obj.get_full_name() or staff_obj.username} for {month_val} (Voucher #{existing_v.id}). Please edit the existing voucher instead of creating a duplicate."
                })

        # Step 2 Validation: Reject amount > total_salary
        amt = data.get('amount') or Decimal('0.00')
        if amt > tot:
            raise ValidationError({
                'amount': f"Paid amount ({amt} SAR) cannot exceed total salary entitlement ({tot} SAR)."
            })

        serializer.save(created_by=self.request.user, total_salary=tot, staff=staff_obj, created_via='salary')

    def perform_update(self, serializer):
        data = serializer.validated_data
        base = data.get('base_salary') or serializer.instance.base_salary or Decimal('0.00')
        ot_amt = data.get('overtime_amount') or serializer.instance.overtime_amount or Decimal('0.00')
        tot = data.get('total_salary')
        if tot is None:
            if base > 0 or ot_amt > 0:
                tot = base + ot_amt
            elif data.get('amount') is not None:
                tot = data.get('amount')
            elif serializer.instance.total_salary is not None:
                tot = serializer.instance.total_salary
            else:
                tot = serializer.instance.amount or Decimal('0.00')
        else:
            tot = max(Decimal('0.00'), tot)

        # Step 2 Validation: Reject amount > total_salary
        amt = data.get('amount') if data.get('amount') is not None else serializer.instance.amount
        if amt and amt > tot:
            raise ValidationError({
                'amount': f"Paid amount ({amt} SAR) cannot exceed total salary entitlement ({tot} SAR)."
            })

        staff_obj = data.get('staff') or serializer.instance.staff
        if not staff_obj:
            user_id = self.request.data.get('staff') or self.request.data.get('staff_id') or self.request.data.get('user_id')
            if user_id:
                try:
                    from django.contrib.auth import get_user_model
                    User = get_user_model()
                    staff_obj = User.objects.filter(id=user_id).first()
                except Exception:
                    pass

        serializer.save(total_salary=tot, staff=staff_obj)


    @action(detail=False, methods=['get'], url_path='ledger')
    def ledger(self, request):
        """
        Calculates per-employee running ledger carrying forward pending balances month-to-month.
        Groups by staff_id when available, falling back to trimmed staff_name when staff is null.
        """
        records = SalaryPayment.objects.select_related('staff', 'created_by').all().order_by('payment_date', 'created_at', 'id')
        staff_filter = request.query_params.get('staff_name') or request.query_params.get('search')
        if staff_filter:
            records = records.filter(
                Q(staff_name__icontains=staff_filter) |
                Q(staff__first_name__icontains=staff_filter) |
                Q(staff__last_name__icontains=staff_filter) |
                Q(staff__username__icontains=staff_filter) |
                Q(staff__email__icontains=staff_filter)
            )

        grouped = {}
        for r in records:
            if r.staff_id:
                group_key = f"staff_{r.staff_id}"
                c_name = f"{r.staff.first_name} {r.staff.last_name}".strip()
                if r.staff.email and r.staff.email in c_name:
                    c_name = c_name.replace(r.staff.email, '').strip()
                display_name = c_name or r.staff.username
                email = r.staff.email or ''
            else:
                group_key = f"name_{r.staff_name.strip().lower()}"
                raw = r.staff_name.strip()
                clean_parts = [p for p in raw.split() if '@' not in p]
                display_name = ' '.join(clean_parts).strip() or raw
                email = next((p for p in raw.split() if '@' in p), '')

            if group_key not in grouped:
                grouped[group_key] = {
                    'staff_id': r.staff_id,
                    'staff_name': display_name,
                    'staff_email': email,
                    'emp_records': []
                }
            grouped[group_key]['emp_records'].append(r)

        result = []
        for g_key, g_data in grouped.items():
            emp_records = g_data['emp_records']
            running_balance = Decimal('0.00')
            total_salary_acc = Decimal('0.00')
            total_paid_acc = Decimal('0.00')
            total_base_acc = Decimal('0.00')
            total_ot_hours_acc = Decimal('0.00')
            total_ot_amt_acc = Decimal('0.00')
            entries = []
            seen_months = set()

            for r in emp_records:
                base = r.base_salary or Decimal('0.00')
                ot_hrs = r.overtime_hours or Decimal('0.00')
                ot_amt = r.overtime_amount or Decimal('0.00')
                tot = r.total_salary if (r.total_salary and r.total_salary > 0) else (base + ot_amt)
                paid = r.amount or Decimal('0.00')

                # Step 2 Defensive Rule: Count total_salary only once per (staff, month)
                month_key = (r.paid_month or '').strip().lower()
                if month_key and month_key in seen_months:
                    effective_tot = Decimal('0.00')
                    effective_base = Decimal('0.00')
                    effective_ot_hrs = Decimal('0.00')
                    effective_ot_amt = Decimal('0.00')
                    is_duplicate_month = True
                else:
                    if month_key:
                        seen_months.add(month_key)
                    effective_tot = tot
                    effective_base = base
                    effective_ot_hrs = ot_hrs
                    effective_ot_amt = ot_amt
                    is_duplicate_month = False

                starting_bal = running_balance
                period_pending = effective_tot - paid
                running_balance += period_pending

                total_base_acc += effective_base
                total_ot_hours_acc += effective_ot_hrs
                total_ot_amt_acc += effective_ot_amt
                total_salary_acc += effective_tot
                total_paid_acc += paid

                entries.append({
                    'id': r.id,
                    'paid_month': r.paid_month,
                    'payment_date': str(r.payment_date),
                    'description': r.description,
                    'base_salary': float(base),
                    'overtime_hours': float(ot_hrs),
                    'overtime_amount': float(ot_amt),
                    'total_salary': float(tot),
                    'effective_total_salary': float(effective_tot),
                    'is_duplicate_month': is_duplicate_month,
                    'amount_paid': float(paid),
                    'period_pending': float(period_pending),
                    'starting_balance': float(starting_bal),
                    'running_balance': float(running_balance),
                    'created_by_name': r.created_by.username if r.created_by else 'System'
                })

            result.append({
                'staff_id': g_data['staff_id'],
                'staff_name': g_data['staff_name'],
                'staff_email': g_data['staff_email'],
                'total_base_salary': float(total_base_acc),
                'total_overtime_hours': float(total_ot_hours_acc),
                'total_overtime_amount': float(total_ot_amt_acc),
                'total_salary_owed': float(total_salary_acc),
                'total_amount_paid': float(total_paid_acc),
                'current_pending_balance': float(running_balance),
                'entries_count': len(entries),
                'last_payment_date': str(emp_records[-1].payment_date) if emp_records else None,
                'entries': entries
            })

        # Sort by pending balance descending (employees with pending balance first)
        result.sort(key=lambda x: (x['current_pending_balance'] <= 0, -x['current_pending_balance'], x['staff_name'].lower()))
        return Response(result)

    @action(detail=True, methods=['get'], url_path='voucher-pdf')
    def voucher_pdf(self, request, pk=None):
        from django.http import HttpResponse
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        salary = self.get_object()
        pdf_bytes = universal_pdf_generator.generate_salary_voucher_pdf(salary)
        filename = format_dynamic_filename('salary_slip', salary.staff_name, salary.paid_month or salary.payment_date)
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response

    @action(detail=False, methods=['get'], url_path='ledger-pdf')
    def ledger_pdf(self, request):
        from django.http import HttpResponse
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        staff_filter = request.query_params.get('staff_name')
        if not staff_filter:
            return Response({'detail': 'staff_name query parameter is required.'}, status=400)

        ledger_resp = self.ledger(request)
        ledgers = ledger_resp.data
        employee_ledger = next((l for l in ledgers if l['staff_name'].strip().lower() == staff_filter.strip().lower()), None)
        if not employee_ledger:
            employee_ledger = next((l for l in ledgers if staff_filter.strip().lower() in l['staff_name'].strip().lower()), None)
        if not employee_ledger:
            return Response({'detail': f'No ledger found for staff "{staff_filter}"'}, status=404)

        pdf_bytes = universal_pdf_generator.generate_employee_ledger_pdf(employee_ledger)
        filename = format_dynamic_filename('employee_ledger', staff_filter, datetime.datetime.now().strftime('%Y%m%d'))
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response

class CashBookViewSet(viewsets.ModelViewSet):
    serializer_class = CashBookSerializer
    permission_classes = [IsAuthenticated, HasCashbookAccess]

    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            return CashBook.objects.none()

        # Strict user isolation for EVERY user regardless of admin privilege
        qs = CashBook.objects.filter(created_by=user).select_related('created_by').annotate(
            total_in_val=Coalesce(
                Sum('entries__amount', filter=Q(entries__entry_type='in')),
                Decimal('0.00'),
                output_field=DecimalField(),
            ),
            total_out_val=Coalesce(
                Sum('entries__amount', filter=Q(entries__entry_type='out')),
                Decimal('0.00'),
                output_field=DecimalField(),
            ),
            entries_count_val=Count('entries'),
        )

        qp = getattr(self.request, 'query_params', getattr(self.request, 'GET', {}))
        show_archived = qp.get('archived') == 'true'
        if not show_archived:
            qs = qs.filter(is_archived=False)
        return qs.order_by('-created_at')

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        books = self.get_queryset()
        total_opening = books.aggregate(
            tot=Coalesce(Sum('opening_balance'), Decimal('0.00'), output_field=DecimalField())
        )['tot']

        aggregates = CashBookEntry.objects.filter(
            cashbook__in=books
        ).exclude(
            approval_status='rejected'
        ).aggregate(
            total_in=Coalesce(Sum('amount', filter=Q(entry_type='in')), Decimal('0.00'), output_field=DecimalField()),
            total_out=Coalesce(Sum('amount', filter=Q(entry_type='out')), Decimal('0.00'), output_field=DecimalField()),
        )
        total_in = aggregates['total_in']
        total_out = aggregates['total_out']
        net_balance = total_opening + total_in - total_out

        return Response({
            'total_in': float(total_in),
            'total_out': float(total_out),
            'total_opening': float(total_opening),
            'net_balance': float(net_balance),
            'books_count': books.count()
        })


def compute_bank_delta(entry_or_type, transaction_type=None, remark=None, amount=None, debit_type=None, customer=None, vendor=None, party_name=None):
    """
    Computes the net delta for a BankAccount balance from a CashBookEntry.
    - Cash In (entry_type == 'in'): Money entering the bank account -> returns +amount
    - Cash Out (entry_type == 'out'): Money leaving the bank account -> returns -amount
    """
    if hasattr(entry_or_type, 'entry_type'):
        e_type = entry_or_type.entry_type
        amt = Decimal(str(entry_or_type.amount or '0.00'))
    else:
        e_type = entry_or_type
        amt = Decimal(str(amount or '0.00'))

    if e_type == 'in':
        return amt
    return -amt



class CashBookEntryViewSet(viewsets.ModelViewSet):
    serializer_class = CashBookEntrySerializer
    permission_classes = [IsAuthenticated, HasCashbookAccess]

    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            return CashBookEntry.objects.none()

        qp = getattr(self.request, 'query_params', getattr(self.request, 'GET', {}))

        # Strict user isolation for EVERY user regardless of admin privilege
        qs = CashBookEntry.objects.filter(
            Q(created_by=user) |
            Q(staff_user=user) |
            Q(petty_cash_account__owner=user) |
            Q(petty_cash_account__primary_user=user)
        ).select_related(
            'cashbook',
            'created_by',
            'vendor',
            'customer',
            'job_order',
            'pending_job_order',
            'staff_user',
            'labour',
            'approved_by',
            'bank_account',
            'petty_cash_account',
            'petty_cash_account__owner',
            'petty_cash_account__primary_user',
            'expense',
        )

        book_id = qp.get('cashbook')
        if book_id:
            qs = qs.filter(cashbook_id=book_id)

        entry_type = qp.get('entry_type')
        if entry_type in ['in', 'out']:
            qs = qs.filter(entry_type=entry_type)

        category = qp.get('category')
        if category and category != 'all':
            qs = qs.filter(category__iexact=category)

        payment_mode = qp.get('payment_mode')
        if payment_mode and payment_mode != 'all':
            if payment_mode.lower() == 'petty cash':
                qs = qs.filter(Q(payment_mode__iexact='Petty Cash') | Q(payment_mode__iexact='Cash') | Q(payment_mode__iexact='Self Account'))
            else:
                qs = qs.filter(payment_mode__iexact=payment_mode)

        tx_type = qp.get('transaction_type')
        if tx_type and tx_type != 'all':
            qs = qs.filter(transaction_type__iexact=tx_type)

        bank_acc = qp.get('bank_account')
        if bank_acc and bank_acc != 'all':
            qs = qs.filter(bank_account_id=bank_acc)

        petty_acc = qp.get('petty_cash_account')
        if petty_acc and petty_acc != 'all':
            qs = qs.filter(petty_cash_account_id=petty_acc)

        start_date = qp.get('start_date')
        if start_date:
            qs = qs.filter(date__gte=start_date)

        end_date = qp.get('end_date')
        if end_date:
            qs = qs.filter(date__lte=end_date)

        entity = qp.get('entity')
        if entity and entity != 'all':
            e_lower = entity.lower()
            if e_lower in ['customer', 'customers']:
                qs = qs.filter(
                    Q(customer__isnull=False) |
                    Q(customer_payment__isnull=False) |
                    Q(debit_type__iexact='CUSTOMER') |
                    Q(category__icontains='Customer') |
                    Q(category__iexact='Sales')
                )
            elif e_lower in ['vendor', 'vendors']:
                qs = qs.filter(
                    Q(vendor__isnull=False) |
                    Q(vendor_payment__isnull=False) |
                    Q(debit_type__iexact='VENDOR')
                )
            elif e_lower in ['labour', 'labor']:
                qs = qs.filter(
                    Q(labour__isnull=False) |
                    Q(salary_payment__isnull=False) |
                    Q(staff_user__isnull=False) |
                    Q(debit_type__iexact='LABOUR') |
                    Q(debit_type__iexact='SALARY') |
                    Q(category__icontains='Salary') |
                    Q(category__icontains='Labour') |
                    Q(category__icontains='Wage')
                )
            elif e_lower in ['job_order', 'job_orders', 'jobs']:
                qs = qs.filter(
                    Q(job_order__isnull=False) |
                    Q(pending_job_order__isnull=False)
                )
            elif e_lower in ['expense', 'expenses']:
                qs = qs.filter(
                    Q(expense__isnull=False) |
                    Q(debit_type__iexact='Company Expense') |
                    Q(category__in=['Food', 'Petrol', 'Office Supplies', 'Rent', 'Maintenance', 'Utility', 'General', 'Expense'])
                )

        customer_param = qp.get('customer')
        if customer_param and customer_param != 'all':
            qs = qs.filter(customer_id=customer_param)

        vendor_param = qp.get('vendor')
        if vendor_param and vendor_param != 'all':
            qs = qs.filter(vendor_id=vendor_param)

        labour_param = qp.get('labour')
        if labour_param and labour_param != 'all':
            qs = qs.filter(labour_id=labour_param)

        job_param = qp.get('job_order')
        if job_param and job_param != 'all':
            qs = qs.filter(job_order_id=job_param)

        expense_param = qp.get('expense')
        if expense_param and expense_param != 'all':
            qs = qs.filter(expense_id=expense_param)

        staff_user_param = qp.get('staff_user')
        if staff_user_param and staff_user_param != 'all':
            qs = qs.filter(Q(staff_user_id=staff_user_param) | Q(created_by_id=staff_user_param))

        ledger_only = qp.get('ledger_only')
        if ledger_only in ['true', '1', True]:
            qs = qs.filter(cashbook__isnull=True).exclude(
                Q(debit_type__iexact='Transfer') |
                Q(category__iexact='Transfer') |
                Q(party_name__icontains='Internal Transfer') |
                Q(remark__icontains='Internal Transfer') |
                Q(party_name__icontains='➔') |
                Q(party_name__icontains='->') |
                (Q(petty_cash_account__isnull=False) & Q(bank_account__isnull=False))
            )

        search = qp.get('search')
        if search:
            qs = qs.filter(
                Q(remark__icontains=search) |
                Q(party_name__icontains=search) |
                Q(category__icontains=search) |
                Q(transaction_type__icontains=search) |
                Q(bank_account_name__icontains=search) |
                Q(petty_cash_account_name__icontains=search) |
                Q(reference_number__icontains=search)
            )

        if qp.get('ordering') == 'asc':
            return qs.order_by('date', 'time', 'created_at', 'id')
        return qs.order_by('-date', '-time', '-created_at', '-id')

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())

        page = self.paginate_queryset(queryset)
        target_items = list(page) if page is not None else list(queryset)

        book_ids = {item.cashbook_id for item in target_items if item.cashbook_id}
        bank_ids = {item.bank_account_id for item in target_items if item.bank_account_id}
        petty_ids = {item.petty_cash_account_id for item in target_items if item.petty_cash_account_id}

        running_map = {}
        if book_ids:
            books_map = CashBook.objects.in_bulk(book_ids)
            for b_id, book in books_map.items():
                bal = Decimal(str(book.opening_balance or '0.00'))
                for e_id, e_amt, e_type in (
                    CashBookEntry.objects.filter(cashbook_id=b_id)
                    .exclude(approval_status='rejected')
                    .order_by('date', 'time', 'created_at', 'id')
                    .values_list('id', 'amount', 'entry_type')
                ):
                    amt = Decimal(str(e_amt or '0.00'))
                    bal = bal + amt if e_type == 'in' else bal - amt
                    running_map[e_id] = bal

        if bank_ids:
            banks_map = BankAccount.objects.in_bulk(bank_ids)
            for bk_id, bank in banks_map.items():
                bk_rows = list(
                    CashBookEntry.objects.filter(bank_account_id=bk_id)
                    .exclude(approval_status='rejected')
                    .order_by('date', 'time', 'created_at', 'id')
                    .values_list('id', 'amount', 'entry_type', 'approval_status')
                )
                hist_in = sum((Decimal(str(a or '0.00')) for _, a, t, st in bk_rows if t == 'in' and st == 'approved'), Decimal('0.00'))
                hist_out = sum((Decimal(str(a or '0.00')) for _, a, t, _ in bk_rows if t == 'out'), Decimal('0.00'))
                bal = (bank.balance or Decimal('0.00')) - (hist_in - hist_out)
                for e_id, e_amt, e_type, e_status in bk_rows:
                    amt = Decimal(str(e_amt or '0.00'))
                    if e_type == 'in':
                        if e_status == 'approved':
                            bal += amt
                    else:
                        bal -= amt
                    if e_id not in running_map:
                        running_map[e_id] = bal

        if petty_ids:
            pca_map = PettyCashAccount.objects.in_bulk(petty_ids)
            force_pca_override = bool(self.request.query_params.get('petty_cash_account'))
            for p_id, pca in pca_map.items():
                pca_rows = list(
                    CashBookEntry.objects.filter(petty_cash_account_id=p_id)
                    .exclude(approval_status='rejected')
                    .order_by('date', 'time', 'created_at', 'id')
                    .values_list('id', 'amount', 'entry_type')
                )
                hist_in = sum((Decimal(str(a or '0.00')) for _, a, t in pca_rows if t == 'in'), Decimal('0.00'))
                hist_out = sum((Decimal(str(a or '0.00')) for _, a, t in pca_rows if t == 'out'), Decimal('0.00'))
                bal = (pca.balance or Decimal('0.00')) - (hist_in - hist_out)
                for e_id, e_amt, e_type in pca_rows:
                    amt = Decimal(str(e_amt or '0.00'))
                    bal = bal + amt if e_type == 'in' else bal - amt
                    if e_id not in running_map or force_pca_override:
                        running_map[e_id] = bal

        for item in target_items:
            if item.id in running_map:
                item.running_balance_val = running_map[item.id]

        serializer = self.get_serializer(target_items, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    def _sync_entry_side_effects(self, entry):
        cb_name = f"Cashbook #{entry.cashbook.name}" if entry.cashbook else "Cash Ledger"
        from .recycle_bin import set_bypass_recycle_bin

        def _cleanup(instance_to_del):
            if instance_to_del:
                try:
                    set_bypass_recycle_bin(True)
                    instance_to_del.delete()
                except Exception:
                    pass
                finally:
                    set_bypass_recycle_bin(False)

        # Automated side-effects for Cash Out (Debit)
        if entry.entry_type == 'out':
            # Clean up Cash In customer payment if it exists
            if entry.customer_payment and (entry.debit_type != 'CUSTOMER' or entry.customer_payment.payment_type != 'refund'):
                _cleanup(entry.customer_payment)
                entry.customer_payment = None
                entry.save(update_fields=['customer_payment'])

            # Check if this is an internal transfer between accounts (Bank/PCA)
            cat_lower = (entry.category or '').strip().lower()
            party_lower = (entry.party_name or '').strip().lower()
            remark_lower = (entry.remark or '').strip().lower()
            tx_type = (entry.transaction_type or '').strip()
            d_type_raw = (entry.debit_type or '').strip().upper()

            # An entry with an attached business entity (vendor, customer, labour, salary, expense)
            # is NEVER an internal transfer, even if paid via "Bank Transfer" or "Bank Withdrawal"
            has_business_entity = bool(
                entry.vendor_id or entry.customer_id or entry.labour_id or
                entry.expense_id or entry.staff_user_id or
                d_type_raw in ['VENDOR', 'CUSTOMER', 'LABOUR', 'SALARY', 'COMPANY EXPENSE']
            )

            is_transfer = not has_business_entity and (
                cat_lower == 'transfer' or
                d_type_raw == 'TRANSFER' or
                'internal transfer' in party_lower or
                'internal transfer' in remark_lower or
                '➔' in (entry.party_name or '') or
                '->' in (entry.party_name or '') or
                (entry.petty_cash_account_id and entry.bank_account_id)
            )

            if is_transfer:
                entry.debit_type = 'Transfer'
                entry.cashbook = None  # Internal transfers do not belong to any specific CashBook
                # Fund transfers are not expenses or customer payments
                _cleanup(entry.expense); entry.expense = None
                _cleanup(entry.vendor_payment); entry.vendor_payment = None
                _cleanup(entry.salary_payment); entry.salary_payment = None
                _cleanup(entry.customer_payment); entry.customer_payment = None
                entry.save(update_fields=['debit_type', 'cashbook', 'expense', 'vendor_payment', 'salary_payment', 'customer_payment'])
                return

            d_type = (entry.debit_type or '').strip().upper()
            if not d_type:
                # Fallback auto-detection if debit_type not explicitly sent
                if entry.vendor or Vendor.objects.filter(name__iexact=(entry.party_name or '').strip()).exists():
                    d_type = 'VENDOR'
                elif entry.customer or Customer.objects.filter(name__iexact=(entry.party_name or '').strip()).exists():
                    d_type = 'CUSTOMER'
                elif entry.staff_name or entry.staff_user:
                    d_type = 'SALARY'
                else:
                    d_type = 'COMPANY EXPENSE'
                entry.debit_type = 'Company Expense' if d_type == 'COMPANY EXPENSE' else d_type
                entry.save(update_fields=['debit_type'])

            # Case 1: VENDOR
            if d_type == 'VENDOR':
                _cleanup(entry.salary_payment); entry.salary_payment = None
                _cleanup(entry.customer_payment); entry.customer_payment = None

                vendor = entry.vendor
                if not vendor and entry.party_name:
                    vendor = Vendor.objects.filter(name__iexact=entry.party_name.strip()).first()
                if vendor:
                    entry.vendor = vendor

                    # 1. Billed Amount -> Manage linked Expense
                    billed_amt = None
                    if hasattr(self, 'request') and self.request and hasattr(self.request, 'data'):
                        b_raw = self.request.data.get('billed_amount')
                        if b_raw is not None and str(b_raw).strip() != '':
                            try:
                                billed_amt = Decimal(str(b_raw))
                            except Exception:
                                pass
                    if billed_amt is None and entry.expense_id and entry.expense:
                        billed_amt = entry.expense.amount

                    if billed_amt is not None and billed_amt > Decimal('0.00'):
                        if entry.expense:
                            exp = entry.expense
                            exp.vendor = vendor
                            exp.job_order = entry.job_order
                            exp.amount = billed_amt
                            exp.date = entry.date
                            exp.category = entry.category or 'General'
                            exp.type = 'Vendor Bill'
                            exp.description = entry.remark or f"Vendor Bill - {vendor.name}"
                            exp.save()
                        else:
                            exp = Expense.objects.create(
                                vendor=vendor,
                                job_order=entry.job_order,
                                amount=billed_amt,
                                date=entry.date,
                                category=entry.category or 'General',
                                type='Vendor Bill',
                                description=entry.remark or f"Vendor Bill - {vendor.name}",
                                created_by=self.request.user if (hasattr(self, 'request') and self.request and self.request.user.is_authenticated) else None
                            )
                            entry.expense = exp
                    elif billed_amt is not None and billed_amt == Decimal('0.00'):
                        # Billed is 0: remove previously linked Expense
                        if entry.expense:
                            _cleanup(entry.expense)
                            entry.expense = None

                    # 2. Paid Amount -> Manage linked VendorPayment
                    if entry.amount and entry.amount > Decimal('0.00'):
                        if entry.vendor_payment:
                            vp = entry.vendor_payment
                            vp.vendor = vendor
                            vp.job_order = entry.job_order
                            vp.amount = entry.amount
                            vp.payment_date = entry.date
                            vp.notes = f"{cb_name}: {entry.remark or entry.party_name}".strip()
                            vp.save()
                        else:
                            vp = VendorPayment.objects.create(
                                vendor=vendor,
                                job_order=entry.job_order,
                                amount=entry.amount,
                                payment_date=entry.date,
                                notes=f"{cb_name}: {entry.remark or entry.party_name}".strip(),
                                created_by=self.request.user if (hasattr(self, 'request') and self.request and self.request.user.is_authenticated) else None
                            )
                            entry.vendor_payment = vp
                    elif entry.amount == Decimal('0.00'):
                        # Paid is 0: remove previously linked VendorPayment
                        if entry.vendor_payment:
                            _cleanup(entry.vendor_payment)
                            entry.vendor_payment = None
                else:
                    if entry.vendor_payment:
                        _cleanup(entry.vendor_payment)
                        entry.vendor_payment = None
                    if entry.expense:
                        _cleanup(entry.expense)
                        entry.expense = None

                entry.save(update_fields=['vendor', 'vendor_payment', 'expense', 'salary_payment', 'customer_payment'])

            # Case 2: SALARY
            elif d_type == 'SALARY':
                _cleanup(entry.vendor_payment); entry.vendor_payment = None
                _cleanup(entry.expense); entry.expense = None
                _cleanup(entry.customer_payment); entry.customer_payment = None

                if not entry.staff_user:
                    raise ValidationError({'staff_user': 'Staff user is required for salary cash-out.'})
                staff_user = entry.staff_user
                s_name = f"{staff_user.first_name} {staff_user.last_name}".strip() or staff_user.username
                entry.staff_name = s_name

                month_val = (entry.paid_month or '').strip() or entry.date.strftime('%B %Y')
                entry.paid_month = month_val

                # Match voucher by staff FK + paid_month with row lock
                matched_qs = SalaryPayment.objects.select_for_update().filter(staff=staff_user, paid_month__iexact=month_val)
                if matched_qs.count() > 1:
                    raise ValidationError({
                        'salary_payment': f"Multiple salary vouchers ({matched_qs.count()}) found for {s_name} in {month_val}. Ambiguous match rejected."
                    })

                old_entry = getattr(self, '_old_entry', None)
                old_amount = Decimal(str(old_entry.amount)) if old_entry else Decimal('0.00')
                old_voucher_id = old_entry.salary_payment_id if old_entry else None

                voucher = matched_qs.first()

                # If edit changed voucher, reverse contribution from old voucher
                if old_voucher_id and voucher and old_voucher_id != voucher.id:
                    old_v = SalaryPayment.objects.select_for_update().filter(pk=old_voucher_id).first()
                    if old_v:
                        updated = SalaryPayment.objects.filter(
                            pk=old_v.pk,
                            amount__gte=old_amount
                        ).update(amount=F('amount') - old_amount)
                        if updated != 1:
                            old_v.refresh_from_db()
                            raise ValidationError({'amount': f"Cannot reverse {old_amount} SAR from old voucher: current paid amount is {old_v.amount} SAR."})
                        old_v.refresh_from_db()
                        other_entries = CashBookEntry.objects.filter(salary_payment=old_v).exclude(pk=entry.pk).exists()
                        if getattr(old_v, 'created_via', 'salary') == 'cashbook' and old_v.amount == Decimal('0.00') and not other_entries:
                            old_v.delete()

                if voucher:
                    if old_voucher_id and old_voucher_id == voucher.id:
                        delta = entry.amount - old_amount
                    else:
                        delta = entry.amount

                    if delta > Decimal('0.00'):
                        # Guarded atomic UPDATE: amount + delta <= total_salary
                        updated = SalaryPayment.objects.filter(
                            pk=voucher.pk,
                            amount__lte=F('total_salary') - delta
                        ).update(amount=F('amount') + delta)
                        if updated != 1:
                            voucher.refresh_from_db()
                            rem = voucher.total_salary - voucher.amount
                            raise ValidationError({
                                'amount': f"Payment amount exceeds remaining voucher balance. Voucher Total: {voucher.total_salary} SAR, Already Paid: {voucher.amount} SAR, Remaining: {rem} SAR, Requested Increase: {delta} SAR."
                            })
                        voucher.refresh_from_db()
                    elif delta < Decimal('0.00'):
                        reduction = abs(delta)
                        # Guarded atomic UPDATE: amount >= reduction (no clamps to 0)
                        updated = SalaryPayment.objects.filter(
                            pk=voucher.pk,
                            amount__gte=reduction
                        ).update(amount=F('amount') - reduction)
                        if updated != 1:
                            voucher.refresh_from_db()
                            raise ValidationError({
                                'amount': f"Cannot reduce payment by {reduction} SAR: voucher paid amount is only {voucher.amount} SAR."
                            })
                        voucher.refresh_from_db()

                    # Note: voucher.payment_date and voucher.description are strictly preserved on existing voucher
                    entry.salary_payment = voucher
                else:
                    # New voucher creation
                    req_total = None
                    if hasattr(self, 'request') and self.request and hasattr(self.request, 'data'):
                        t_raw = self.request.data.get('total_salary')
                        if t_raw is not None and str(t_raw).strip() != '':
                            try: req_total = Decimal(str(t_raw))
                            except Exception: pass
                    if req_total is None or req_total <= Decimal('0.00'):
                        prior = SalaryPayment.objects.filter(staff=staff_user).order_by('-payment_date', '-id').first()
                        if prior and (prior.base_salary or prior.total_salary):
                            req_total = prior.base_salary if (prior.base_salary and prior.base_salary > Decimal('0.00')) else prior.total_salary
                    if req_total is None or req_total <= Decimal('0.00'):
                        raise ValidationError({'total_salary': f"No existing salary voucher found for {s_name} in {month_val}. Total salary must be specified."})
                    if entry.amount > req_total:
                        raise ValidationError({'amount': f"Payment amount ({entry.amount} SAR) cannot exceed total salary entitlement ({req_total} SAR)."})

                    voucher = SalaryPayment.objects.create(
                        staff=staff_user,
                        staff_name=s_name,
                        paid_month=month_val,
                        base_salary=req_total,
                        total_salary=req_total,
                        amount=entry.amount,
                        payment_date=entry.date,
                        description=f"{cb_name}: {entry.remark or 'Salary Payment'}".strip(),
                        created_via='cashbook',
                        created_by=self.request.user if (hasattr(self, 'request') and self.request and self.request.user.is_authenticated) else None
                    )
                    entry.salary_payment = voucher

                entry.save(update_fields=['staff_name', 'paid_month', 'salary_payment', 'vendor_payment', 'expense', 'customer_payment'])

            # Case 3: CUSTOMER (Debit / Refund)
            elif d_type == 'CUSTOMER':
                _cleanup(entry.vendor_payment); entry.vendor_payment = None
                _cleanup(entry.expense); entry.expense = None
                _cleanup(entry.salary_payment); entry.salary_payment = None

                customer = entry.customer
                if not customer and entry.party_name:
                    customer = Customer.objects.filter(name__iexact=entry.party_name.strip()).first()
                if customer:
                    entry.customer = customer
                    if entry.customer_payment:
                        cp = entry.customer_payment
                        cp.customer = customer
                        cp.job_order = entry.job_order
                        cp.amount = entry.amount
                        cp.payment_date = entry.date
                        cp.payment_type = 'refund'
                        cp.notes = f"{cb_name} (Refund): {entry.remark or entry.party_name}".strip()
                        cp.save()
                    else:
                        cp = CustomerPayment.objects.create(
                            customer=customer,
                            job_order=entry.job_order,
                            amount=entry.amount,
                            payment_date=entry.date,
                            payment_type='refund',
                            notes=f"{cb_name} (Refund): {entry.remark or entry.party_name}".strip(),
                            created_by=self.request.user if self.request.user.is_authenticated else None
                        )
                        entry.customer_payment = cp
                elif entry.customer_payment:
                    _cleanup(entry.customer_payment)
                    entry.customer_payment = None

                entry.save(update_fields=['customer', 'customer_payment', 'vendor_payment', 'expense', 'salary_payment'])

            # Case 4: LABOUR
            elif d_type == 'LABOUR':
                _cleanup(entry.vendor_payment); entry.vendor_payment = None
                _cleanup(entry.salary_payment); entry.salary_payment = None
                _cleanup(entry.customer_payment); entry.customer_payment = None
                _cleanup(entry.expense); entry.expense = None

                labour = entry.labour
                if labour:
                    labour = Labour.objects.select_for_update().filter(pk=labour.pk).first()
                elif entry.party_name:
                    l_qs = Labour.objects.select_for_update().filter(name__iexact=entry.party_name.strip())
                    if entry.job_order:
                        l_qs_job = l_qs.filter(job_order=entry.job_order)
                        if l_qs_job.exists():
                            l_qs = l_qs_job
                    labour = l_qs.filter(status__in=['pending', 'partially_paid']).first() or l_qs.first()

                if labour:
                    entry.labour = labour
                    labour.paid_amount = (labour.paid_amount or Decimal('0.00')) + entry.amount
                    if labour.paid_amount >= labour.payment_amount and labour.payment_amount > 0:
                        labour.status = 'paid'
                    elif labour.paid_amount > 0:
                        labour.status = 'partially_paid'
                    labour.save(update_fields=['paid_amount', 'status'])


                entry.save(update_fields=['labour', 'vendor_payment', 'salary_payment', 'customer_payment', 'expense'])

            # Case 5: Company Expense
            else:
                _cleanup(entry.vendor_payment); entry.vendor_payment = None
                _cleanup(entry.salary_payment); entry.salary_payment = None
                _cleanup(entry.customer_payment); entry.customer_payment = None

                # Entries inside a custom Cash Book belong ONLY to that book; they must NEVER create or sync an Expense in general company expenses
                if entry.cashbook_id:
                    if entry.expense:
                        _cleanup(entry.expense)
                        entry.expense = None
                    entry.save(update_fields=['expense', 'vendor_payment', 'salary_payment', 'customer_payment'])
                    return

                desc = entry.remark or entry.category or 'Company Expense'
                cat = entry.category or 'General'
                desc = entry.remark or entry.category or 'Company Expense'
                cat = entry.category or 'General'

                if entry.expense:
                    exp = entry.expense
                    exp.description = desc
                    exp.amount = entry.amount
                    exp.date = entry.date
                    exp.category = cat
                    exp.job_order = entry.job_order
                    exp.save()
                else:
                    exp = Expense.objects.create(
                        description=desc,
                        amount=entry.amount,
                        date=entry.date,
                        category=cat,
                        type='Operational',
                        job_order=entry.job_order,
                        created_by=self.request.user if self.request.user.is_authenticated else None
                    )
                    entry.expense = exp

                entry.save(update_fields=['expense', 'vendor_payment', 'salary_payment', 'customer_payment'])

        # Automated side-effects for Cash In (Credit)
        elif entry.entry_type == 'in':
            cat_lower = (entry.category or '').strip().lower()
            party_lower = (entry.party_name or '').strip().lower()
            remark_lower = (entry.remark or '').strip().lower()
            tx_type = (entry.transaction_type or '').strip()

            has_business_entity = bool(
                entry.customer_id or
                tx_type == 'Customer Payment' or
                (entry.party_name and Customer.objects.filter(name__iexact=entry.party_name.strip()).exists())
            )

            is_transfer = not has_business_entity and (
                cat_lower == 'transfer' or
                'internal transfer' in party_lower or
                'internal transfer' in remark_lower or
                '➔' in (entry.party_name or '') or
                '->' in (entry.party_name or '') or
                (entry.petty_cash_account_id and entry.bank_account_id)
            )

            if is_transfer:
                entry.cashbook = None  # Internal transfers do not belong to any specific CashBook
                _cleanup(entry.customer_payment); entry.customer_payment = None
                _cleanup(entry.expense); entry.expense = None
                entry.save(update_fields=['cashbook', 'customer_payment', 'expense'])
                return

            _cleanup(entry.vendor_payment); entry.vendor_payment = None
            _cleanup(entry.expense); entry.expense = None
            _cleanup(entry.salary_payment); entry.salary_payment = None

            customer = entry.customer
            if not customer and entry.party_name:
                customer = Customer.objects.filter(name__iexact=entry.party_name.strip()).first()
            if customer:
                entry.customer = customer
                if entry.customer_payment:
                    cp = entry.customer_payment
                    cp.customer = customer
                    cp.job_order = entry.job_order
                    cp.amount = entry.amount
                    cp.payment_date = entry.date
                    cp.payment_type = 'installment'
                    cp.notes = f"{cb_name}: {entry.remark or entry.party_name}".strip()
                    cp.save()
                else:
                    cp = CustomerPayment.objects.create(
                        customer=customer,
                        job_order=entry.job_order,
                        amount=entry.amount,
                        payment_date=entry.date,
                        payment_type='installment',
                        notes=f"{cb_name}: {entry.remark or entry.party_name}".strip(),
                        created_by=self.request.user if self.request.user.is_authenticated else None
                    )
                    entry.customer_payment = cp
            elif entry.customer_payment:
                _cleanup(entry.customer_payment)
                entry.customer_payment = None


            entry.save(update_fields=['customer', 'customer_payment', 'vendor_payment', 'expense', 'salary_payment'])

    def create(self, request, *args, **kwargs):
        data = request.data
        entry_type = data.get('entry_type')
        debit_type = (data.get('debit_type') or '').strip().upper()

        try:
            paid_amt = Decimal(str(data.get('amount') if data.get('amount') is not None else '0.00'))
        except Exception:
            paid_amt = Decimal('0.00')
        try:
            billed_amt = Decimal(str(data.get('billed_amount') if data.get('billed_amount') is not None else '0.00'))
        except Exception:
            billed_amt = Decimal('0.00')

        if entry_type == 'out' and debit_type == 'VENDOR':
            if paid_amt < Decimal('0.00') or billed_amt < Decimal('0.00'):
                return Response(
                    {"amount": ["Negative amounts are not allowed."]},
                    status=status.HTTP_400_BAD_REQUEST
                )
            if paid_amt == Decimal('0.00') and billed_amt == Decimal('0.00'):
                return Response(
                    {"amount": ["Either a billed amount or a paid amount greater than 0 is required for vendor transactions."]},
                    status=status.HTTP_400_BAD_REQUEST
                )

            # Option A toggle: when paid == 0 and billed > 0, create Expense only (no CashBookEntry)
            USE_OPTION_A_BILL_ONLY = True  # Toggle to False if owner switches to Option B (zero-amount cash entry)
            if USE_OPTION_A_BILL_ONLY and paid_amt == Decimal('0.00') and billed_amt > Decimal('0.00'):
                from django.db import transaction
                with transaction.atomic():
                    vendor_id = data.get('vendor')
                    party_name = (data.get('party_name') or '').strip()
                    vendor = None
                    if vendor_id:
                        vendor = Vendor.objects.filter(id=vendor_id).first()
                    if not vendor and party_name:
                        vendor = Vendor.objects.filter(name__iexact=party_name).first()
                    if not vendor and party_name:
                        vendor = Vendor.objects.create(name=party_name, created_by=request.user)

                    if not vendor:
                        return Response(
                            {"party_name": ["Vendor is required."]},
                            status=status.HTTP_400_BAD_REQUEST
                        )

                    job_order_id = data.get('job_order')
                    job_order = JobOrder.objects.filter(id=job_order_id).first() if job_order_id else None

                    exp_date = data.get('date') or timezone.now().date()
                    exp_category = data.get('category') or 'General'
                    exp_desc = (data.get('remark') or '').strip() or f"Vendor Bill - {vendor.name}"

                    expense = Expense.objects.create(
                        vendor=vendor,
                        job_order=job_order,
                        amount=billed_amt,
                        date=exp_date,
                        category=exp_category,
                        type='Vendor Bill',
                        description=exp_desc,
                        created_by=request.user
                    )

                    return Response({
                        "id": None,
                        "success": True,
                        "detail": f"Vendor bill of SAR {billed_amt} recorded successfully. Due updated on vendor account.",
                        "expense_id": expense.id,
                        "billed_amount": float(billed_amt),
                        "amount": 0.0,
                        "vendor": vendor.id,
                        "vendor_name": vendor.name,
                        "is_bill_only": True
                    }, status=status.HTTP_201_CREATED)

        return super().create(request, *args, **kwargs)

    def perform_create(self, serializer):
        from django.db import transaction
        from rest_framework.exceptions import ValidationError, PermissionDenied
        with transaction.atomic():
            user = self.request.user
            # Security check: Non-admin check for SALARY debit_type using serializer.validated_data
            entry_type = serializer.validated_data.get('entry_type')
            debit_type = (serializer.validated_data.get('debit_type') or '').strip().upper()
            if entry_type == 'out' and debit_type == 'SALARY':
                if not is_admin_user(user):
                    raise PermissionDenied("Only administrators can record salary cash-out payments.")

            if is_cash_staff_user(user):
                # 1. Reject forbidden fields
                forbidden_fields = [
                    'customer', 'vendor', 'labour', 'salary_payment',
                    'job_order', 'pending_job_order', 'customer_payment'
                ]
                for f in forbidden_fields:
                    if serializer.validated_data.get(f) or (hasattr(self.request, 'data') and self.request.data.get(f)):
                        raise ValidationError({f: f"Cash staff members are not permitted to link {f}."})

                # 2. Get user's primary petty cash account
                primary_pca = PettyCashAccount.objects.filter(Q(primary_user=user) | Q(owner=user)).first()
                if not primary_pca:
                    raise ValidationError({"petty_cash_account": "No primary petty cash account has been assigned to you by an administrator."})

                entry_type = serializer.validated_data.get('entry_type')
                if entry_type == 'out':
                    debit_type = serializer.validated_data.get('debit_type')
                    if debit_type and debit_type != 'Company Expense':
                        raise ValidationError({"debit_type": "Cash staff members can only perform Company Expense cash-out transactions."})
                    serializer.validated_data['debit_type'] = 'Company Expense'
                    serializer.validated_data['petty_cash_account'] = primary_pca
                    serializer.validated_data['petty_cash_account_name'] = primary_pca.name
                    serializer.validated_data['staff_user'] = user
                    serializer.validated_data['staff_name'] = user.get_full_name() or user.username
                    serializer.validated_data['cashbook'] = None

                elif entry_type == 'in':
                    # Cash in for staff is ONLY an Allowance Request from an active funding source
                    source_account_id = (
                        self.request.data.get('source_account') or 
                        self.request.data.get('source_account_id') or 
                        self.request.data.get('from_account')
                    )
                    if not source_account_id:
                        raise ValidationError({"source_account": "Please select a disbursing custodian/source account."})
                    source_pca = PettyCashAccount.objects.filter(id=source_account_id, is_funding_source=True, status='Active').first()
                    if not source_pca:
                        raise ValidationError({"source_account": "Selected source account is not an authorized active funding source."})

                    serializer.validated_data['debit_type'] = 'Transfer'
                    serializer.validated_data['transaction_type'] = 'Petty Cash Allowance'
                    serializer.validated_data['category'] = serializer.validated_data.get('category') or 'Expense Allowance'
                    serializer.validated_data['petty_cash_account'] = primary_pca
                    serializer.validated_data['petty_cash_account_name'] = primary_pca.name
                    serializer.validated_data['party_name'] = source_pca.holder_name or source_pca.name
                    serializer.validated_data['staff_user'] = user
                    serializer.validated_data['staff_name'] = user.get_full_name() or user.username
                    serializer.validated_data['cashbook'] = None
                    serializer.validated_data['approval_status'] = 'pending'

                    custom_fields = dict(serializer.validated_data.get('custom_fields') or {})
                    custom_fields['is_staff_allowance'] = True
                    custom_fields['source_account_id'] = source_pca.id
                    custom_fields['source_account_name'] = source_pca.name
                    serializer.validated_data['custom_fields'] = custom_fields

            else:
                is_admin_disburse = (
                    serializer.validated_data.get('entry_type') == 'in' and
                    (
                        serializer.validated_data.get('transaction_type') == 'Petty Cash Allowance' or
                        (hasattr(self.request, 'data') and self.request.data.get('is_staff_allowance'))
                    )
                )
                if is_admin_disburse:
                    source_account_id = (
                        self.request.data.get('source_account') or 
                        self.request.data.get('source_account_id') or 
                        self.request.data.get('from_account')
                    )
                    if not source_account_id:
                        raise ValidationError({"source_account": "Please select a funding source account to disburse from."})
                    source_pca = PettyCashAccount.objects.select_for_update().filter(id=source_account_id).first()
                    if not source_pca:
                        raise ValidationError({"source_account": "Selected funding source account not found."})
                    req_amt = Decimal(str(serializer.validated_data.get('amount') or '0.00'))
                    if (source_pca.balance or Decimal('0.00')) < req_amt:
                        raise ValidationError({"amount": f"Insufficient balance in funding source '{source_pca.name}'. Available: {source_pca.balance} {source_pca.currency}, requested: {req_amt} {source_pca.currency}."})

                    dest_pca = serializer.validated_data.get('petty_cash_account')
                    if not dest_pca:
                        raise ValidationError({"petty_cash_account": "Please select a recipient staff petty cash account."})

                    serializer.validated_data['debit_type'] = 'Transfer'
                    serializer.validated_data['transaction_type'] = 'Petty Cash Allowance'
                    serializer.validated_data['approval_status'] = 'approved'
                    serializer.validated_data['approved_by'] = user
                    serializer.validated_data['approved_at'] = timezone.now()
                    custom_fields = dict(serializer.validated_data.get('custom_fields') or {})
                    custom_fields['is_staff_allowance'] = True
                    custom_fields['source_account_id'] = source_pca.id
                    custom_fields['source_account_name'] = source_pca.name
                    custom_fields['is_direct_admin_disbursement'] = True
                    serializer.validated_data['custom_fields'] = custom_fields

            validated_data = serializer.validated_data
            entry_type = validated_data.get('entry_type')
            amt = Decimal(str(validated_data.get('amount') or '0.00'))
            pca = validated_data.get('petty_cash_account')
            bank = validated_data.get('bank_account')

            if entry_type == 'out' and amt > Decimal('0.00'):
                if pca:
                    pca_obj = PettyCashAccount.objects.select_for_update().filter(id=pca.id).first()
                    curr_bal = Decimal(str(pca_obj.balance or '0.00')) if pca_obj else Decimal('0.00')
                    if curr_bal < amt:
                        raise ValidationError({
                            "amount": f"Insufficient balance in Petty Cash account '{pca_obj.name}'. Available: {curr_bal} {pca_obj.currency}, requested: {amt} {pca_obj.currency}."
                        })
                elif bank:
                    bank_obj = BankAccount.objects.select_for_update().filter(id=bank.id).first()
                    curr_bal = Decimal(str(bank_obj.balance or '0.00')) if bank_obj else Decimal('0.00')
                    if curr_bal < amt:
                        raise ValidationError({
                            "amount": f"Insufficient balance in Bank account '{bank_obj.bank_name}'. Available: {curr_bal} {bank_obj.currency}, requested: {amt} {bank_obj.currency}."
                        })

            entry = serializer.save(created_by=self.request.user)
            self._sync_entry_side_effects(entry)

            if entry.bank_account:
                delta = compute_bank_delta(entry)
                BankAccount.objects.filter(id=entry.bank_account_id).update(
                    balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) + delta
                )

            if entry.petty_cash_account:
                pca = entry.petty_cash_account
                amt = Decimal(str(entry.amount))
                if entry.entry_type == 'in':
                    is_allowance = (
                        entry.transaction_type == 'Petty Cash Allowance' or
                        (entry.custom_fields and entry.custom_fields.get('is_staff_allowance'))
                    )
                    if is_allowance:
                        if entry.approval_status == 'pending':
                            # Held in pending: do NOT credit pca.balance yet!
                            source_id = entry.custom_fields.get('source_account_id')
                            source_pca = PettyCashAccount.objects.filter(id=source_id).first()
                            recipient_user = source_pca.owner if (source_pca and source_pca.owner) else None
                            actor_name = user.get_full_name() or user.username
                            if recipient_user:
                                Notification.objects.create(
                                    recipient=recipient_user,
                                    actor=user,
                                    notification_type='petty_cash_approval',
                                    title=f"Staff Allowance Request: {entry.amount} {pca.currency}",
                                    message=f"{actor_name} requested {entry.amount} {pca.currency} from {source_pca.name} for {entry.category} ({entry.remark or ''}). Please review and approve.",
                                    action_type='petty_cash_approval',
                                    action_data={
                                        'entry_id': entry.id,
                                        'account_id': pca.id,
                                        'account_name': pca.name,
                                        'source_account_id': source_pca.id,
                                        'source_account_name': source_pca.name,
                                        'amount': str(entry.amount),
                                        'currency': pca.currency,
                                        'date': str(entry.date),
                                        'party_name': entry.party_name,
                                        'remark': entry.remark
                                    }
                                )
                        elif entry.approval_status == 'approved' and entry.custom_fields and entry.custom_fields.get('is_direct_admin_disbursement'):
                            # Admin direct disburse: debit source, credit staff, and create paired leg
                            source_id = entry.custom_fields.get('source_account_id')
                            source_pca = PettyCashAccount.objects.select_for_update().filter(id=source_id).first()
                            if source_pca:
                                PettyCashAccount.objects.filter(id=source_pca.id).update(
                                    balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) - amt
                                )
                                PettyCashAccount.objects.filter(id=pca.id).update(
                                    balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) + amt
                                )
                                out_leg = CashBookEntry.objects.create(
                                    entry_type='out',
                                    debit_type='Transfer',
                                    transaction_type='Petty Cash Allowance',
                                    category=entry.category or 'Expense Allowance',
                                    petty_cash_account=source_pca,
                                    petty_cash_account_name=source_pca.name,
                                    party_name=entry.staff_name or (entry.staff_user.get_full_name() if entry.staff_user else 'Staff'),
                                    staff_user=entry.staff_user,
                                    staff_name=entry.staff_name,
                                    amount=amt,
                                    date=entry.date,
                                    time=entry.time or timezone.now().time(),
                                    remark=f"Allowance disbursed to {entry.staff_name or 'Staff'}: {entry.remark or ''}".strip(),
                                    approval_status='approved',
                                    approved_by=self.request.user,
                                    approved_at=timezone.now(),
                                    created_by=self.request.user,
                                    custom_fields={
                                        'paired_entry_id': entry.id,
                                        'is_staff_allowance': True,
                                        'destination_account_id': pca.id,
                                        'destination_account_name': pca.name
                                    }
                                )
                                c_fields = dict(entry.custom_fields or {})
                                c_fields['paired_entry_id'] = out_leg.id
                                entry.custom_fields = c_fields
                                entry.save(update_fields=['custom_fields'])
                    else:
                        account_owner = pca.owner
                        if not account_owner and pca.created_by:
                            account_owner = pca.created_by
                        if not account_owner and pca.holder_name:
                            from django.contrib.auth import get_user_model
                            UserModel = get_user_model()
                            account_owner = UserModel.objects.filter(
                                Q(first_name__iexact=pca.holder_name.strip()) |
                                Q(username__iexact=pca.holder_name.strip())
                            ).first()

                        current_user = self.request.user if self.request.user.is_authenticated else None
                        is_other_person = bool(
                            account_owner and current_user and account_owner.id != current_user.id
                        )

                        if is_other_person:
                            entry.approval_status = 'pending'
                            entry.save(update_fields=['approval_status'])
                            actor_name = current_user.get_full_name() or current_user.username
                            Notification.objects.create(
                                recipient=account_owner,
                                actor=current_user,
                                notification_type='petty_cash_approval',
                                title=f"Petty Cash Deposit: {entry.amount} {pca.currency}",
                                message=f"{actor_name} added {entry.amount} {pca.currency} to your petty cash account ({pca.name}). Please review and approve with 'OK'.",
                                action_type='petty_cash_approval',
                                action_data={
                                    'entry_id': entry.id,
                                    'cashbook_id': entry.cashbook_id,
                                    'cashbook_name': entry.cashbook.name if entry.cashbook else 'Cash Ledger',
                                    'account_id': pca.id,
                                    'account_name': pca.name,
                                    'amount': str(entry.amount),
                                    'currency': pca.currency,
                                    'date': str(entry.date),
                                    'party_name': entry.party_name,
                                    'remark': entry.remark
                                }
                            )
                        else:
                            entry.approval_status = 'approved'
                            entry.save(update_fields=['approval_status'])
                            PettyCashAccount.objects.filter(id=pca.id).update(
                                balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) + amt
                            )
                elif entry.entry_type == 'out':
                    PettyCashAccount.objects.filter(id=pca.id).update(
                        balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) - amt
                    )

    @staticmethod
    def _ensure_staff_can_mutate(user, entry, verb='modify'):
        """Allow restricted cash staff to edit/delete their own regular entries; protect approved allowance deposits."""
        from rest_framework.exceptions import PermissionDenied
        if not is_cash_staff_user(user):
            return
        if entry.created_by_id != user.id and entry.staff_user_id != user.id:
            raise PermissionDenied(f"You can only {verb} your own entries.")
        is_allowance = (
            (entry.transaction_type or '').strip().lower() == 'petty cash allowance'
            or bool(isinstance(entry.custom_fields, dict) and entry.custom_fields.get('is_direct_admin_disbursement'))
        )
        if is_allowance and entry.approval_status == 'approved':
            action_past = 'edited' if verb == 'edit' else 'deleted'
            raise PermissionDenied(f"Approved allowance entries cannot be {action_past} by staff. Please contact an administrator.")

    def perform_update(self, serializer):
        from django.db import transaction
        from rest_framework.exceptions import PermissionDenied, ValidationError

        user = self.request.user
        old_instance = self.get_object()
        self._ensure_staff_can_mutate(user, old_instance, verb='edit')

        with transaction.atomic():
            # Step 1: Capture old DB snapshot with row lock before save
            self._old_entry = CashBookEntry.objects.select_for_update().get(pk=serializer.instance.pk)
            old_audit_snap = self._snapshot_entry_for_audit(self._old_entry)

            # Step 2: Security check on debit_type changes using serializer.validated_data
            new_debit_type = (serializer.validated_data.get('debit_type') or '').strip().upper()
            old_debit_type = (self._old_entry.debit_type or '').strip().upper()
            if new_debit_type == 'SALARY' or old_debit_type == 'SALARY':
                if not is_admin_user(self.request.user):
                    raise PermissionDenied("Only administrators can modify salary cash-out payments.")

            old_bank = old_instance.bank_account
            old_pca = old_instance.petty_cash_account
            old_entry_type = old_instance.entry_type
            old_amount = Decimal(str(old_instance.amount))
            old_status = old_instance.approval_status

            if old_bank:
                old_delta = compute_bank_delta(old_instance)
                BankAccount.objects.filter(id=old_bank.id).update(
                    balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) - old_delta
                )

            if old_pca:
                if old_entry_type == 'in':
                    if old_status == 'approved':
                        PettyCashAccount.objects.filter(id=old_pca.id).update(
                            balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) - old_amount
                        )
                elif old_entry_type == 'out':
                    PettyCashAccount.objects.filter(id=old_pca.id).update(
                        balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) + old_amount
                    )

            # If previous entry was linked to a Labour record, revert that old payment amount
            if old_instance.debit_type == 'LABOUR' and old_instance.labour:
                try:
                    old_l = old_instance.labour
                    old_l.paid_amount = max(Decimal('0.00'), (old_l.paid_amount or Decimal('0.00')) - old_amount)
                    if old_l.paid_amount >= old_l.payment_amount and old_l.payment_amount > 0:
                        old_l.status = 'paid'
                    elif old_l.paid_amount > 0:
                        old_l.status = 'partially_paid'
                    else:
                        old_l.status = 'pending'
                    old_l.save()
                except Exception:
                    pass

            # Validate sufficient balance before saving updated Cash Out
            validated_data = serializer.validated_data
            new_entry_type = validated_data.get('entry_type', old_instance.entry_type)
            new_amount = Decimal(str(validated_data.get('amount') if 'amount' in validated_data else old_instance.amount))
            new_pca = validated_data.get('petty_cash_account', old_instance.petty_cash_account)
            new_bank = validated_data.get('bank_account', old_instance.bank_account)

            if new_entry_type == 'out' and new_amount > Decimal('0.00'):
                if new_pca:
                    pca_obj = PettyCashAccount.objects.select_for_update().filter(id=new_pca.id).first()
                    curr_bal = Decimal(str(pca_obj.balance or '0.00')) if pca_obj else Decimal('0.00')
                    if curr_bal < new_amount:
                        raise ValidationError({
                            "amount": f"Insufficient balance in Petty Cash account '{pca_obj.name}'. Available: {curr_bal} {pca_obj.currency}, requested: {new_amount} {pca_obj.currency}."
                        })
                elif new_bank:
                    bank_obj = BankAccount.objects.select_for_update().filter(id=new_bank.id).first()
                    curr_bal = Decimal(str(bank_obj.balance or '0.00')) if bank_obj else Decimal('0.00')
                    if curr_bal < new_amount:
                        raise ValidationError({
                            "amount": f"Insufficient balance in Bank account '{bank_obj.bank_name}'. Available: {curr_bal} {bank_obj.currency}, requested: {new_amount} {bank_obj.currency}."
                        })

            new_instance = serializer.save()
            self._sync_entry_side_effects(new_instance)

            if new_instance.bank_account:
                new_delta = compute_bank_delta(new_instance)
                BankAccount.objects.filter(id=new_instance.bank_account_id).update(
                    balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) + new_delta
                )

            if new_instance.petty_cash_account:
                amt = Decimal(str(new_instance.amount))
                if new_instance.entry_type == 'in':
                    if new_instance.approval_status == 'approved':
                        PettyCashAccount.objects.filter(id=new_instance.petty_cash_account_id).update(
                            balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) + amt
                        )
                elif new_instance.entry_type == 'out':
                    PettyCashAccount.objects.filter(id=new_instance.petty_cash_account_id).update(
                        balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) - amt
                    )

            # Keep paired transfer / allowance leg synchronized if this entry was edited
            paired_entry = self._resolve_paired_transfer_entry(new_instance)
            if paired_entry:
                old_p_amt = Decimal(str(paired_entry.amount))
                new_p_amt = Decimal(str(new_instance.amount))
                self._apply_entry_balance_delta(paired_entry, sign=-1)
                paired_entry.amount = new_p_amt
                paired_entry.date = new_instance.date
                paired_entry.time = new_instance.time
                paired_entry.reference_number = new_instance.reference_number
                if paired_entry.entry_type == 'in':
                    paired_entry.approval_status = 'approved'
                paired_entry.save(update_fields=['amount', 'date', 'time', 'reference_number', 'approval_status'])
                self._apply_entry_balance_delta(paired_entry, sign=1)

            self._record_cashbook_edit_audit(
                user=self.request.user,
                old_snap=old_audit_snap,
                new_entry=new_instance,
                is_transfer=self._is_internal_transfer_entry(new_instance),
                paired_entry=paired_entry,
            )

    @staticmethod
    def _snapshot_entry_for_audit(entry, paired_entry=None):
        if not entry:
            return {}
        cf = entry.custom_fields if isinstance(entry.custom_fields, dict) else {}
        acc_name = (
            entry.bank_account_name or
            (entry.bank_account.bank_name if entry.bank_account else '') or
            entry.petty_cash_account_name or
            (entry.petty_cash_account.name if entry.petty_cash_account else '') or
            entry.payment_mode or ''
        )
        out_leg = entry if entry.entry_type == 'out' else paired_entry
        in_leg = entry if entry.entry_type == 'in' else paired_entry
        from_acc = (
            (out_leg.bank_account_name or (out_leg.bank_account.bank_name if out_leg.bank_account else '') or out_leg.petty_cash_account_name or (out_leg.petty_cash_account.name if out_leg.petty_cash_account else ''))
            if out_leg else ''
        )
        to_acc = (
            (in_leg.bank_account_name or (in_leg.bank_account.bank_name if in_leg.bank_account else '') or in_leg.petty_cash_account_name or (in_leg.petty_cash_account.name if in_leg.petty_cash_account else ''))
            if in_leg else ''
        )
        return {
            'amount': float(entry.amount or 0),
            'date': str(entry.date),
            'time': str(entry.time)[:5] if entry.time else '',
            'entry_type': entry.entry_type,
            'debit_type': entry.debit_type or '',
            'category': entry.category or 'General',
            'payment_mode': entry.payment_mode or '',
            'account_name': acc_name,
            'from_account': from_acc,
            'to_account': to_acc,
            'party_name': entry.party_name or '',
            'remark': entry.remark or '',
            'reference_number': entry.reference_number or '',
            'is_transfer': bool(cf.get('is_internal_transfer') or (entry.category or '').lower() == 'transfer'),
        }

    def _record_cashbook_edit_audit(self, user, old_snap, new_entry, is_transfer=False, paired_entry=None):
        if not new_entry or not old_snap:
            return
        new_snap = self._snapshot_entry_for_audit(new_entry, paired_entry=paired_entry)
        diffs = []
        check_fields = [
            ('amount', 'Amount'),
            ('date', 'Date'),
            ('from_account', 'From'),
            ('to_account', 'To'),
            ('account_name', 'Account'),
            ('party_name', 'Party'),
            ('category', 'Category'),
            ('remark', 'Remark'),
            ('reference_number', 'Ref #'),
        ]
        for key, label in check_fields:
            o_val = old_snap.get(key)
            n_val = new_snap.get(key)
            if o_val != n_val:
                if key == 'amount':
                    diffs.append(f"{label}: {float(o_val or 0):,.2f} -> {float(n_val or 0):,.2f}")
                else:
                    diffs.append(f"{label}: {o_val or '-'} -> {n_val or '-'}")
        if not diffs:
            return
        AuditLog.objects.create(
            action='TRANSFER_EDIT' if is_transfer else 'ENTRY_EDIT',
            model_name='CashBookEntry',
            record_id=str(new_entry.id),
            user=user if (user and user.is_authenticated) else None,
            old_value=old_snap,
            new_value=new_snap,
            note='; '.join(diffs),
        )

    def _apply_entry_balance_delta(self, entry, sign=1):
        """Apply (sign=1) or reverse (sign=-1) account balance impact for a CashBookEntry."""
        if not entry:
            return
        amt = Decimal(str(entry.amount or '0.00'))
        if entry.bank_account_id:
            delta = compute_bank_delta(entry) * sign
            BankAccount.objects.filter(id=entry.bank_account_id).update(
                balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) + delta
            )
        if entry.petty_cash_account_id:
            pca_delta = Decimal('0.00')
            if entry.entry_type == 'in':
                if entry.approval_status == 'approved':
                    pca_delta = amt * sign
            elif entry.entry_type == 'out':
                pca_delta = (-amt) * sign
            if pca_delta != Decimal('0.00'):
                PettyCashAccount.objects.filter(id=entry.petty_cash_account_id).update(
                    balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) + pca_delta
                )

    def _is_internal_transfer_entry(self, entry):
        if not entry:
            return False
        cat = (entry.category or '').strip().lower()
        dtype = (entry.debit_type or '').strip().lower()
        party = (entry.party_name or '').strip().lower()
        remark = (entry.remark or '').strip().lower()
        return bool(
            cat == 'transfer' or
            dtype == 'transfer' or
            'internal transfer' in party or
            'internal bank transfer' in party or
            'internal petty cash transfer' in party or
            remark.startswith('transfer from ') or
            remark.startswith('petty cash transfer from ')
        )

    def _resolve_paired_transfer_entry(self, entry):
        """Find paired transfer/allowance leg by custom_fields.paired_entry_id or legacy transfer signature."""
        if not entry:
            return None
        cf = entry.custom_fields if isinstance(entry.custom_fields, dict) else {}
        p_id = cf.get('paired_entry_id')
        if p_id:
            paired = CashBookEntry.objects.select_for_update().filter(id=p_id).first()
            if paired:
                return paired
        if not self._is_internal_transfer_entry(entry):
            return None

        opposite_type = 'in' if entry.entry_type == 'out' else 'out'
        candidates = CashBookEntry.objects.select_for_update().filter(
            entry_type=opposite_type,
            amount=entry.amount,
            date=entry.date,
            category='Transfer',
        ).exclude(id=entry.id)
        if entry.party_name:
            candidates = candidates.filter(party_name=entry.party_name)
        if entry.created_at:
            window_start = entry.created_at - datetime.timedelta(seconds=120)
            window_end = entry.created_at + datetime.timedelta(seconds=120)
            candidates = candidates.filter(created_at__gte=window_start, created_at__lte=window_end)
        return candidates.order_by('id').first()

    @staticmethod
    def _parse_account_key(account_key):
        if not account_key or '_' not in str(account_key):
            return None, None
        acc_type, acc_id = str(account_key).split('_', 1)
        if acc_type not in ('bank', 'pca') or not str(acc_id).isdigit():
            return None, None
        return acc_type, int(acc_id)

    @staticmethod
    def _build_transfer_leg_fields(from_type, from_bank, from_pca, to_type, to_bank, to_pca, notes, role):
        from_name = (from_bank.bank_name if from_bank else (from_pca.name if from_pca else 'Account'))
        to_name = (to_bank.bank_name if to_bank else (to_pca.name if to_pca else 'Account'))
        if from_type == 'pca' and to_type == 'bank':
            party = f"Internal Transfer ({from_name} ➔ {to_name})"
            tx_type = 'Bank Deposit'
            default_remark = f"Transfer from {from_name} to {to_name}" if role == 'out' else f"Deposit from {from_name}"
        elif from_type == 'bank' and to_type == 'pca':
            party = f"Internal Transfer ({from_name} ➔ {to_name})"
            tx_type = 'Bank Withdrawal'
            default_remark = f"Withdrawal from {from_name} to {to_name}" if role == 'out' else f"Petty cash deposit from {from_name}"
        elif from_type == 'bank' and to_type == 'bank':
            party = f"Internal Bank Transfer ({from_name} ➔ {to_name})"
            tx_type = 'Bank Transfer' if role == 'out' else 'Bank Deposit'
            default_remark = f"Transfer from {from_name} to {to_name}" if role == 'out' else f"Deposit from {from_name}"
        else:
            party = f"Internal Petty Cash Transfer ({from_name} ➔ {to_name})"
            tx_type = 'Petty Cash'
            default_remark = f"Petty Cash transfer from {from_name} to {to_name}" if role == 'out' else f"Petty Cash deposit from {from_name}"

        is_bank_leg = (from_type == 'bank') if role == 'out' else (to_type == 'bank')
        return {
            'payment_mode': 'Bank Transfer' if is_bank_leg else 'Petty Cash',
            'transaction_type': tx_type,
            'party_name': party,
            'remark': (notes or '').strip() or default_remark,
        }

    @action(detail=False, methods=['post'], url_path='transfer')
    def create_transfer(self, request):
        from django.db import transaction
        from rest_framework.exceptions import ValidationError

        data = request.data
        try:
            amt = Decimal(str(data.get('amount') or '0'))
        except Exception:
            amt = Decimal('0')
        if amt <= Decimal('0.00'):
            raise ValidationError({'amount': 'Please enter a valid amount greater than 0.'})

        from_type, from_id = self._parse_account_key(data.get('from_account'))
        to_type, to_id = self._parse_account_key(data.get('to_account'))
        if not from_type or not to_type:
            raise ValidationError({'detail': 'Valid source and destination accounts are required.'})
        if (from_type, from_id) == (to_type, to_id):
            raise ValidationError({'detail': 'Source and destination accounts cannot be the same.'})

        tx_date = data.get('date') or timezone.localdate().isoformat()
        tx_time = data.get('time') or '12:00:00'
        ref_no = (data.get('reference_number') or '').strip()
        notes = (data.get('notes') or '').strip()

        with transaction.atomic():
            from_bank = BankAccount.objects.select_for_update().filter(id=from_id).first() if from_type == 'bank' else None
            from_pca = PettyCashAccount.objects.select_for_update().filter(id=from_id).first() if from_type == 'pca' else None
            to_bank = BankAccount.objects.select_for_update().filter(id=to_id).first() if to_type == 'bank' else None
            to_pca = PettyCashAccount.objects.select_for_update().filter(id=to_id).first() if to_type == 'pca' else None

            if (from_type == 'bank' and not from_bank) or (from_type == 'pca' and not from_pca):
                raise ValidationError({'from_account': 'Source account not found.'})
            if (to_type == 'bank' and not to_bank) or (to_type == 'pca' and not to_pca):
                raise ValidationError({'to_account': 'Destination account not found.'})

            src_bal = Decimal(str((from_bank.balance if from_bank else from_pca.balance) or '0.00'))
            if src_bal < amt:
                src_name = from_bank.bank_name if from_bank else from_pca.name
                raise ValidationError({'amount': f"Insufficient balance in '{src_name}'. Available: {src_bal}, requested: {amt}."})

            out_meta = self._build_transfer_leg_fields(from_type, from_bank, from_pca, to_type, to_bank, to_pca, notes, 'out')
            in_meta = self._build_transfer_leg_fields(from_type, from_bank, from_pca, to_type, to_bank, to_pca, notes, 'in')

            base_cf = {
                'is_internal_transfer': True,
                'from_account': f"{from_type}_{from_id}",
                'to_account': f"{to_type}_{to_id}",
            }

            out_entry = CashBookEntry.objects.create(
                entry_type='out',
                debit_type='Transfer',
                category='Transfer',
                cashbook=None,
                amount=amt,
                date=tx_date,
                time=tx_time,
                reference_number=ref_no,
                bank_account=from_bank,
                bank_account_name=from_bank.bank_name if from_bank else '',
                petty_cash_account=from_pca,
                petty_cash_account_name=from_pca.name if from_pca else '',
                approval_status='approved',
                approved_by=request.user,
                approved_at=timezone.now(),
                created_by=request.user,
                custom_fields={**base_cf, 'transfer_role': 'out'},
                **out_meta,
            )

            in_entry = CashBookEntry.objects.create(
                entry_type='in',
                debit_type='Transfer',
                category='Transfer',
                cashbook=None,
                amount=amt,
                date=tx_date,
                time=tx_time,
                reference_number=ref_no,
                bank_account=to_bank,
                bank_account_name=to_bank.bank_name if to_bank else '',
                petty_cash_account=to_pca,
                petty_cash_account_name=to_pca.name if to_pca else '',
                approval_status='approved',
                approved_by=request.user,
                approved_at=timezone.now(),
                created_by=request.user,
                custom_fields={**base_cf, 'transfer_role': 'in', 'paired_entry_id': out_entry.id},
                **in_meta,
            )

            out_cf = dict(out_entry.custom_fields or {})
            out_cf['paired_entry_id'] = in_entry.id
            out_entry.custom_fields = out_cf
            out_entry.save(update_fields=['custom_fields'])

            self._apply_entry_balance_delta(out_entry, sign=1)
            self._apply_entry_balance_delta(in_entry, sign=1)

        return Response({
            'out_entry': CashBookEntrySerializer(out_entry, context={'request': request}).data,
            'in_entry': CashBookEntrySerializer(in_entry, context={'request': request}).data,
        }, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['put', 'patch'], url_path='update-transfer')
    def update_transfer(self, request, pk=None):
        from django.db import transaction
        from rest_framework.exceptions import ValidationError

        data = request.data
        try:
            amt = Decimal(str(data.get('amount') or '0'))
        except Exception:
            amt = Decimal('0')
        if amt <= Decimal('0.00'):
            raise ValidationError({'amount': 'Please enter a valid amount greater than 0.'})

        from_type, from_id = self._parse_account_key(data.get('from_account'))
        to_type, to_id = self._parse_account_key(data.get('to_account'))
        if not from_type or not to_type:
            raise ValidationError({'detail': 'Valid source and destination accounts are required.'})
        if (from_type, from_id) == (to_type, to_id):
            raise ValidationError({'detail': 'Source and destination accounts cannot be the same.'})

        with transaction.atomic():
            entry = CashBookEntry.objects.select_for_update().filter(pk=pk).first()
            if not entry:
                return Response({'detail': 'Transaction not found.'}, status=status.HTTP_404_NOT_FOUND)
            self._ensure_staff_can_mutate(request.user, entry, verb='edit')

            paired = self._resolve_paired_transfer_entry(entry)
            out_entry = entry if entry.entry_type == 'out' else paired
            in_entry = entry if entry.entry_type == 'in' else paired
            old_trf_snap = self._snapshot_entry_for_audit(
                out_entry or in_entry,
                paired_entry=in_entry if out_entry else None,
            )

            if out_entry:
                self._apply_entry_balance_delta(out_entry, sign=-1)
            if in_entry:
                self._apply_entry_balance_delta(in_entry, sign=-1)

            from_bank = BankAccount.objects.select_for_update().filter(id=from_id).first() if from_type == 'bank' else None
            from_pca = PettyCashAccount.objects.select_for_update().filter(id=from_id).first() if from_type == 'pca' else None
            to_bank = BankAccount.objects.select_for_update().filter(id=to_id).first() if to_type == 'bank' else None
            to_pca = PettyCashAccount.objects.select_for_update().filter(id=to_id).first() if to_type == 'pca' else None

            if (from_type == 'bank' and not from_bank) or (from_type == 'pca' and not from_pca):
                raise ValidationError({'from_account': 'Source account not found.'})
            if (to_type == 'bank' and not to_bank) or (to_type == 'pca' and not to_pca):
                raise ValidationError({'to_account': 'Destination account not found.'})

            src_bal = Decimal(str((from_bank.balance if from_bank else from_pca.balance) or '0.00'))
            if src_bal < amt:
                src_name = from_bank.bank_name if from_bank else from_pca.name
                raise ValidationError({'amount': f"Insufficient balance in '{src_name}'. Available: {src_bal}, requested: {amt}."})

            tx_date = data.get('date') or entry.date
            tx_time = data.get('time') or entry.time or '12:00:00'
            ref_no = (data.get('reference_number') if 'reference_number' in data else entry.reference_number) or ''
            notes = (data.get('notes') if 'notes' in data else '').strip()

            out_meta = self._build_transfer_leg_fields(from_type, from_bank, from_pca, to_type, to_bank, to_pca, notes, 'out')
            in_meta = self._build_transfer_leg_fields(from_type, from_bank, from_pca, to_type, to_bank, to_pca, notes, 'in')
            base_cf = {
                'is_internal_transfer': True,
                'from_account': f"{from_type}_{from_id}",
                'to_account': f"{to_type}_{to_id}",
            }

            if out_entry:
                out_entry.amount = amt
                out_entry.date = tx_date
                out_entry.time = tx_time
                out_entry.reference_number = ref_no.strip()
                out_entry.bank_account = from_bank
                out_entry.bank_account_name = from_bank.bank_name if from_bank else ''
                out_entry.petty_cash_account = from_pca
                out_entry.petty_cash_account_name = from_pca.name if from_pca else ''
                for k, v in out_meta.items():
                    setattr(out_entry, k, v)
                out_entry.custom_fields = {**base_cf, 'transfer_role': 'out', **({'paired_entry_id': in_entry.id} if in_entry else {})}
                out_entry.save()

            if in_entry:
                in_entry.amount = amt
                in_entry.date = tx_date
                in_entry.time = tx_time
                in_entry.reference_number = ref_no.strip()
                in_entry.bank_account = to_bank
                in_entry.bank_account_name = to_bank.bank_name if to_bank else ''
                in_entry.petty_cash_account = to_pca
                in_entry.petty_cash_account_name = to_pca.name if to_pca else ''
                in_entry.approval_status = 'approved'
                for k, v in in_meta.items():
                    setattr(in_entry, k, v)
                in_entry.custom_fields = {**base_cf, 'transfer_role': 'in', **({'paired_entry_id': out_entry.id} if out_entry else {})}
                in_entry.save()

            if out_entry:
                self._apply_entry_balance_delta(out_entry, sign=1)
            if in_entry:
                self._apply_entry_balance_delta(in_entry, sign=1)

            self._record_cashbook_edit_audit(
                user=request.user,
                old_snap=old_trf_snap,
                new_entry=(out_entry or in_entry),
                is_transfer=True,
                paired_entry=(in_entry if out_entry else None),
            )

        return Response({
            'out_entry': CashBookEntrySerializer(out_entry, context={'request': request}).data if out_entry else None,
            'in_entry': CashBookEntrySerializer(in_entry, context={'request': request}).data if in_entry else None,
        })

    def perform_destroy(self, instance):
        from django.db import transaction
        from rest_framework.exceptions import PermissionDenied, ValidationError
        from .recycle_bin import archive_to_recycle_bin, set_bypass_recycle_bin

        user = self.request.user
        self._ensure_staff_can_mutate(user, instance, verb='delete')

        with transaction.atomic():
            if (instance.debit_type or '').strip().upper() == 'SALARY':
                if not is_admin_user(self.request.user):
                    raise PermissionDenied("Only administrators can delete salary cash-out payments.")
                if instance.salary_payment_id:
                    voucher = SalaryPayment.objects.select_for_update().filter(pk=instance.salary_payment_id).first()
                    if voucher:
                        amount_to_subtract = instance.amount
                        updated = SalaryPayment.objects.filter(
                            pk=voucher.pk,
                            amount__gte=amount_to_subtract
                        ).update(amount=F('amount') - amount_to_subtract)
                        if updated != 1:
                            voucher.refresh_from_db()
                            raise ValidationError({
                                'amount': f"Cannot reverse {amount_to_subtract} SAR: voucher paid amount is only {voucher.amount} SAR."
                            })
                        voucher.refresh_from_db()

                        other_entries = CashBookEntry.objects.filter(salary_payment=voucher).exclude(pk=instance.pk).exists()
                        if getattr(voucher, 'created_via', 'salary') == 'cashbook' and voucher.amount == Decimal('0.00') and not other_entries:
                            voucher.delete()

            archive_to_recycle_bin(instance, user=self.request.user)
            try:
                set_bypass_recycle_bin(True)
                if instance.vendor_payment:
                    try: instance.vendor_payment.delete()
                    except Exception: pass
                if instance.customer_payment:
                    try: instance.customer_payment.delete()
                    except Exception: pass
                if instance.expense:
                    try: instance.expense.delete()
                    except Exception: pass
            finally:
                set_bypass_recycle_bin(False)

            if instance.debit_type == 'LABOUR' and instance.labour:
                try:
                    l = instance.labour
                    l.paid_amount = max(Decimal('0.00'), (l.paid_amount or Decimal('0.00')) - instance.amount)
                    if l.paid_amount >= l.payment_amount and l.payment_amount > 0:
                        l.status = 'paid'
                    elif l.paid_amount > 0:
                        l.status = 'partially_paid'
                    else:
                        l.status = 'pending'
                    l.save()
                except Exception:
                    pass

            self._apply_entry_balance_delta(instance, sign=-1)

            # Reverse and delete paired transfer / allowance leg (BankAccount or PettyCashAccount)
            paired_entry = self._resolve_paired_transfer_entry(instance)
            if paired_entry:
                self._apply_entry_balance_delta(paired_entry, sign=-1)
                paired_entry.delete()

            instance.delete()

    @action(detail=True, methods=['post'], url_path='approve')
    def approve_entry(self, request, pk=None):
        from django.db import transaction
        with transaction.atomic():
            entry = CashBookEntry.objects.select_for_update().filter(pk=pk).first()
            if not entry:
                return Response({'detail': 'Entry not found.'}, status=status.HTTP_404_NOT_FOUND)

            if entry.approval_status == 'approved':
                return Response({'detail': 'Entry is already approved.'}, status=status.HTTP_400_BAD_REQUEST)
            if entry.approval_status == 'rejected':
                return Response({'detail': 'Cannot approve a rejected entry.'}, status=status.HTTP_400_BAD_REQUEST)

            pca = entry.petty_cash_account
            if not pca:
                return Response({'detail': 'Entry has no linked petty cash account.'}, status=status.HTTP_400_BAD_REQUEST)

            is_allowance = (
                entry.transaction_type == 'Petty Cash Allowance' or
                (entry.custom_fields and entry.custom_fields.get('is_staff_allowance'))
            )

            amt = Decimal(str(entry.amount))

            if is_allowance:
                # 1. Requester cannot approve their own allowance request
                if request.user.id == entry.created_by_id or (entry.staff_user_id and request.user.id == entry.staff_user_id):
                    return Response({'detail': 'Requesters cannot approve their own allowance requests.'}, status=status.HTTP_403_FORBIDDEN)

                # 2. Authorization: only the source account owner or an Admin
                source_id = entry.custom_fields.get('source_account_id')
                source_pca = PettyCashAccount.objects.select_for_update().filter(id=source_id).first()
                if not source_pca:
                    return Response({'detail': 'Funding source account not found.'}, status=status.HTTP_400_BAD_REQUEST)

                is_admin = is_admin_user(request.user)
                is_source_owner = bool(source_pca.owner_id and request.user.id == source_pca.owner_id)
                if not (is_admin or is_source_owner):
                    return Response({'detail': 'Only the funding source account owner or an administrator can approve this allowance.'}, status=status.HTTP_403_FORBIDDEN)

                # 3. Check source balance >= amount
                if (source_pca.balance or Decimal('0.00')) < amt:
                    return Response({
                        'detail': f"Insufficient balance in funding source '{source_pca.name}'. Available: {source_pca.balance} {source_pca.currency}, requested: {amt} {source_pca.currency}."
                    }, status=status.HTTP_400_BAD_REQUEST)

                # 4. Debit source using atomic F()
                PettyCashAccount.objects.filter(id=source_pca.id).update(
                    balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) - amt
                )

                # 5. Credit staff account using atomic F()
                PettyCashAccount.objects.filter(id=pca.id).update(
                    balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) + amt
                )

                # 6. Create paired out-leg on source account so its statement reflects it
                out_leg = CashBookEntry.objects.create(
                    entry_type='out',
                    debit_type='Transfer',
                    transaction_type='Petty Cash Allowance',
                    category='Expense Allowance',
                    petty_cash_account=source_pca,
                    petty_cash_account_name=source_pca.name,
                    party_name=entry.staff_name or (entry.staff_user.get_full_name() if entry.staff_user else 'Staff'),
                    staff_user=entry.staff_user,
                    staff_name=entry.staff_name,
                    amount=amt,
                    date=entry.date,
                    time=entry.time or timezone.now().time(),
                    remark=f"Allowance disbursed to {entry.staff_name or 'Staff'}: {entry.remark or ''}".strip(),
                    approval_status='approved',
                    approved_by=request.user,
                    approved_at=timezone.now(),
                    created_by=request.user,
                    custom_fields={
                        'paired_entry_id': entry.id,
                        'is_staff_allowance': True,
                        'destination_account_id': pca.id,
                        'destination_account_name': pca.name
                    }
                )

                entry.approval_status = 'approved'
                entry.approved_by = request.user
                entry.approved_at = timezone.now()
                c_fields = dict(entry.custom_fields or {})
                c_fields['paired_entry_id'] = out_leg.id
                entry.custom_fields = c_fields
                entry.save(update_fields=['approval_status', 'approved_by', 'approved_at', 'custom_fields'])

                source_pca.refresh_from_db()
                pca.refresh_from_db()

                return Response({
                    'detail': 'Staff allowance approved and disbursed successfully.',
                    'entry': CashBookEntrySerializer(entry).data,
                    'staff_account_balance': float(pca.balance),
                    'source_account_balance': float(source_pca.balance)
                })

            else:
                account_owner = pca.owner or pca.created_by
                if account_owner and request.user.id != account_owner.id and not is_admin_user(request.user):
                    return Response({'detail': 'Only the petty cash account owner can approve this addition.'}, status=status.HTTP_403_FORBIDDEN)

                entry.approval_status = 'approved'
                entry.approved_by = request.user
                entry.approved_at = timezone.now()
                entry.save(update_fields=['approval_status', 'approved_by', 'approved_at'])

                # Credit the balance using atomic F()
                PettyCashAccount.objects.filter(id=pca.id).update(
                    balance=Coalesce(F('balance'), Decimal('0.00'), output_field=DecimalField()) + amt
                )

                pca.refresh_from_db()

                Notification.objects.filter(
                    notification_type='petty_cash_approval',
                    action_data__entry_id=entry.id
                ).update(is_read=True, action_taken='approved')

                return Response({
                    'detail': 'Petty cash addition approved successfully.',
                    'entry': CashBookEntrySerializer(entry).data,
                    'account_balance': float(pca.balance)
                })

    @action(detail=True, methods=['post'], url_path='reject')
    def reject_entry(self, request, pk=None):
        entry = CashBookEntry.objects.filter(pk=pk).first()
        if not entry:
            return Response({'detail': 'Entry not found.'}, status=status.HTTP_404_NOT_FOUND)
        if entry.approval_status == 'rejected':
            return Response({'detail': 'Entry is already rejected.'}, status=status.HTTP_400_BAD_REQUEST)
        if entry.approval_status == 'approved':
            return Response({'detail': 'Cannot reject an already approved entry.'}, status=status.HTTP_400_BAD_REQUEST)

        pca = entry.petty_cash_account
        is_allowance = (
            entry.transaction_type == 'Petty Cash Allowance' or
            (entry.custom_fields and entry.custom_fields.get('is_staff_allowance'))
        )

        if is_allowance:
            source_id = entry.custom_fields.get('source_account_id')
            source_pca = PettyCashAccount.objects.filter(id=source_id).first()
            is_admin = is_admin_user(request.user)
            is_source_owner = bool(source_pca and source_pca.owner_id == request.user.id)
            if not (is_admin or is_source_owner):
                return Response({'detail': 'Only the funding source account owner or an administrator can reject this allowance.'}, status=status.HTTP_403_FORBIDDEN)
        else:
            account_owner = pca.owner or pca.created_by if pca else None
            if account_owner and request.user.id != account_owner.id and not is_admin_user(request.user):
                return Response({'detail': 'Only the petty cash account owner can reject this addition.'}, status=status.HTTP_403_FORBIDDEN)

        entry.approval_status = 'rejected'
        entry.approved_by = request.user
        entry.approved_at = timezone.now()
        entry.save(update_fields=['approval_status', 'approved_by', 'approved_at'])

        Notification.objects.filter(
            notification_type='petty_cash_approval',
            action_data__entry_id=entry.id
        ).update(is_read=True, action_taken='rejected')

        return Response({
            'detail': 'Petty cash addition rejected.',
            'entry': CashBookEntrySerializer(entry).data
        })

    @action(detail=False, methods=['get'], url_path='staff-dashboard')
    def staff_dashboard(self, request):
        user = request.user
        if not user or not user.is_authenticated:
            return Response({'error': 'Authentication required'}, status=status.HTTP_401_UNAUTHORIZED)

        from accounts.models import CustomUser

        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')

        # Role & Scope Resolution
        if is_cash_staff_user(user):
            # Cash staff is strictly scoped to themselves
            target_user = user
        else:
            # Admin can view a specific staff member or get all staff summary
            staff_param = request.query_params.get('staff_user')
            if staff_param and staff_param not in ['all', 'All', '']:
                target_user = CustomUser.objects.filter(id=staff_param).first()
                if not target_user:
                    return Response({'error': 'Staff user not found'}, status=status.HTTP_404_NOT_FOUND)
            else:
                # Return all cash staff members with their balances and period summary
                staff_qs = CustomUser.objects.filter(
                    Q(is_cash_staff=True) |
                    Q(access_list__contains=['cash_staff']) |
                    Q(access_list__contains=['cashbook_staff']) |
                    Q(role='User')
                ).exclude(id=user.id).distinct().order_by('username')

                results = []
                for s_user in staff_qs:
                    pca = PettyCashAccount.objects.filter(
                        Q(primary_user=s_user) | Q(owner=s_user)
                    ).first()

                    s_entries = CashBookEntry.objects.filter(
                        Q(staff_user=s_user) | (Q(petty_cash_account=pca) if pca else Q(pk__isnull=True))
                    )
                    if start_date:
                        s_entries = s_entries.filter(date__gte=start_date)
                    if end_date:
                        s_entries = s_entries.filter(date__lte=end_date)

                    allowances = s_entries.filter(
                        entry_type='in',
                        approval_status='approved',
                        transaction_type='Petty Cash Allowance'
                    ).aggregate(tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField()))['tot']

                    expenses = s_entries.filter(
                        entry_type='out',
                        debit_type='Company Expense'
                    ).aggregate(tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField()))['tot']

                    pending = s_entries.filter(
                        entry_type='in',
                        approval_status='pending',
                        transaction_type='Petty Cash Allowance'
                    ).aggregate(tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField()))['tot']

                    results.append({
                        'id': s_user.id,
                        'username': s_user.username,
                        'full_name': f"{s_user.first_name} {s_user.last_name}".strip() or s_user.username,
                        'email': s_user.email,
                        'is_cash_staff': getattr(s_user, 'is_cash_staff', False),
                        'petty_cash_account': {
                            'id': pca.id,
                            'name': pca.name,
                            'balance': str(pca.balance or '0.00'),
                            'currency': pca.currency,
                            'status': pca.status
                        } if pca else None,
                        'total_allowances_received': str(allowances),
                        'total_expenses_spent': str(expenses),
                        'pending_allowances': str(pending),
                        'net_period_flow': str(allowances - expenses)
                    })

                return Response({
                    'staff_members': results,
                    'count': len(results)
                })

        # Single staff member detail dashboard
        pca = PettyCashAccount.objects.filter(
            Q(primary_user=target_user) | Q(owner=target_user)
        ).first()

        s_entries = CashBookEntry.objects.filter(
            Q(staff_user=target_user) | (Q(petty_cash_account=pca) if pca else Q(pk__isnull=True))
        )
        if start_date:
            s_entries = s_entries.filter(date__gte=start_date)
        if end_date:
            s_entries = s_entries.filter(date__lte=end_date)

        allowances = s_entries.filter(
            entry_type='in',
            approval_status='approved',
            transaction_type='Petty Cash Allowance'
        ).aggregate(tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField()))['tot']

        expenses = s_entries.filter(
            entry_type='out',
            debit_type='Company Expense'
        ).aggregate(tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField()))['tot']

        pending = s_entries.filter(
            entry_type='in',
            approval_status='pending',
            transaction_type='Petty Cash Allowance'
        ).aggregate(tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField()))['tot']

        expense_count = s_entries.filter(entry_type='out', debit_type='Company Expense').count()

        category_breakdown = list(
            s_entries.filter(entry_type='out', debit_type='Company Expense')
            .values('category')
            .annotate(total=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField()))
            .order_by('-total')
        )

        recent_entries = s_entries.order_by('-date', '-time', '-created_at')[:30]

        return Response({
            'staff_user': {
                'id': target_user.id,
                'username': target_user.username,
                'full_name': f"{target_user.first_name} {target_user.last_name}".strip() or target_user.username,
                'email': target_user.email,
                'is_cash_staff': getattr(target_user, 'is_cash_staff', False)
            },
            'petty_cash_account': {
                'id': pca.id,
                'name': pca.name,
                'balance': str(pca.balance or '0.00'),
                'currency': pca.currency,
                'status': pca.status
            } if pca else None,
            'summary': {
                'balance': str(pca.balance or '0.00') if pca else '0.00',
                'total_allowances_received': str(allowances),
                'total_expenses_spent': str(expenses),
                'pending_allowances': str(pending),
                'net_period_flow': str(allowances - expenses),
                'expense_count': expense_count
            },
            'category_breakdown': [
                {'category': item['category'] or 'General', 'total': str(item['total'])}
                for item in category_breakdown
            ],
            'recent_entries': CashBookEntrySerializer(recent_entries, many=True).data
        })

    @action(detail=False, methods=['get'], url_path='ledger')
    def ledger(self, request):
        book_id = request.query_params.get('cashbook')
        if not book_id:
            return Response({'error': 'cashbook query parameter is required'}, status=status.HTTP_400_BAD_REQUEST)

        user = request.user
        try:
            # Strict user isolation for EVERY user regardless of admin privilege
            book = CashBook.objects.get(pk=book_id, created_by=user)
        except CashBook.DoesNotExist:
            return Response({'error': 'CashBook not found or access denied'}, status=status.HTTP_404_NOT_FOUND)

        # Precompute chronological running balance map for ALL entries of this book
        all_book_entries = CashBookEntry.objects.filter(cashbook_id=book_id).exclude(approval_status='rejected').order_by('date', 'time', 'created_at', 'id')
        running_map = {}
        curr_bal = Decimal(str(book.opening_balance or 0))
        for e in all_book_entries:
            amt = e.amount
            if e.entry_type == 'in':
                curr_bal += amt
            else:
                curr_bal -= amt
            running_map[e.id] = curr_bal

        entries_qs = self.get_queryset().filter(cashbook_id=book_id).exclude(approval_status='rejected')
        
        total_in = Decimal('0.00')
        total_out = Decimal('0.00')
        ledger_entries = []

        for e in entries_qs:
            amt = e.amount
            if e.entry_type == 'in':
                total_in += amt
            else:
                total_out += amt

            ledger_entries.append({
                'id': e.id,
                'cashbook': e.cashbook_id,
                'cashbook_name': book.name,
                'entry_type': e.entry_type,
                'amount': float(amt),
                'date': str(e.date),
                'time': str(e.time) if e.time else None,
                'category': e.category,
                'remark': e.remark,
                'party_name': e.party_name,
                'payment_mode': e.payment_mode,
                'transaction_type': e.transaction_type,
                'bank_account': e.bank_account_id,
                'bank_account_name': e.bank_account_name,
                'petty_cash_account': e.petty_cash_account_id,
                'petty_cash_account_name': e.petty_cash_account_name,
                'reference_number': e.reference_number,
                'custom_fields': e.custom_fields or {},
                'running_balance': float(running_map.get(e.id, 0.0)),
                'created_by_name': e.created_by.username if e.created_by else 'System'
            })

        return Response({
            'cashbook': {
                'id': book.id,
                'name': book.name,
                'description': book.description,
                'color': book.color,
                'icon': book.icon,
                'currency': book.currency,
                'opening_balance': float(book.opening_balance)
            },
            'total_in': float(total_in),
            'total_out': float(total_out),
            'net_balance': float(curr_bal),
            'entries_count': len(ledger_entries),
            'entries': list(reversed(ledger_entries))
        })

    @action(detail=False, methods=['get'], url_path='bank-flow')
    def bank_flow(self, request):
        entries = CashBookEntry.objects.filter(
            cashbook__isnull=True
        ).exclude(
            Q(debit_type__iexact='Transfer') |
            Q(category__iexact='Transfer') |
            Q(transaction_type__iexact='Petty Cash Allowance') |
            Q(category__iexact='Expense Allowance') |
            Q(party_name__icontains='Internal Transfer') |
            Q(remark__icontains='Internal Transfer') |
            Q(party_name__icontains='➔') |
            Q(party_name__icontains='->') |
            (Q(petty_cash_account__isnull=False) & Q(bank_account__isnull=False))
        ).select_related('cashbook', 'bank_account', 'petty_cash_account', 'created_by', 'customer', 'vendor', 'labour', 'job_order')

        start_date = request.query_params.get('start_date')
        if start_date:
            entries = entries.filter(date__gte=start_date)

        end_date = request.query_params.get('end_date')
        if end_date:
            entries = entries.filter(date__lte=end_date)

        bank_acc_id = request.query_params.get('bank_account')
        if bank_acc_id and bank_acc_id not in ['all', 'All']:
            entries = entries.filter(bank_account_id=bank_acc_id)

        flow_type = request.query_params.get('flow_type')
        if flow_type in ['deposit', 'in']:
            entries = entries.filter(entry_type='in')
        elif flow_type in ['withdrawal', 'out']:
            entries = entries.filter(entry_type='out')

        search = request.query_params.get('search')
        if search:
            entries = entries.filter(
                Q(remark__icontains=search) |
                Q(party_name__icontains=search) |
                Q(category__icontains=search) |
                Q(bank_account_name__icontains=search) |
                Q(reference_number__icontains=search) |
                Q(cashbook__name__icontains=search)
            )

        total_bank_deposits = entries.filter(entry_type='in').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        total_bank_withdrawals = entries.filter(entry_type='out').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        net_bank_flow = total_bank_deposits - total_bank_withdrawals

        banks = list(BankAccount.objects.all())
        bank_stats_map = {}
        for row in (
            CashBookEntry.objects.filter(
                bank_account_id__in=[b.id for b in banks],
                cashbook__isnull=True,
            )
            .exclude(
                Q(debit_type__iexact='Transfer') |
                Q(category__iexact='Transfer') |
                Q(party_name__icontains='Internal Transfer') |
                Q(remark__icontains='Internal Transfer') |
                Q(party_name__icontains='➔') |
                Q(party_name__icontains='->') |
                (Q(petty_cash_account__isnull=False) & Q(bank_account__isnull=False))
            )
            .values('bank_account_id', 'entry_type')
            .annotate(
                tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()),
                cnt=Count('id'),
            )
        ):
            bk = bank_stats_map.setdefault(row['bank_account_id'], {'in': Decimal('0'), 'out': Decimal('0'), 'cnt': 0})
            if row['entry_type'] == 'in':
                bk['in'] += row['tot'] or Decimal('0')
            elif row['entry_type'] == 'out':
                bk['out'] += row['tot'] or Decimal('0')
            bk['cnt'] += int(row['cnt'] or 0)

        bank_stats = []
        for b in banks:
            bk = bank_stats_map.get(b.id, {'in': Decimal('0'), 'out': Decimal('0'), 'cnt': 0})
            b_deposits = bk['in']
            b_withdrawals = bk['out']
            bank_stats.append({
                'id': b.id,
                'bank_name': b.bank_name,
                'account_number': b.account_number,
                'balance': float(b.balance or 0),
                'currency': b.currency,
                'status': b.status,
                'total_deposits': float(b_deposits),
                'total_withdrawals': float(b_withdrawals),
                'net_flow': float(b_deposits - b_withdrawals),
                'transaction_count': bk['cnt'],
            })

        total_bank_reserves = sum((Decimal(str(b.balance or 0)) for b in banks if b.status == 'Active'), Decimal('0'))
        total_petty_cash_reserves = PettyCashAccount.objects.filter(status='Active').aggregate(tot=Coalesce(Sum('balance'), Decimal('0'), output_field=DecimalField()))['tot']

        ordered_entries = entries.order_by('-date', '-time', '-created_at', '-id')
        transaction_list = []
        for e in ordered_entries:
            transaction_list.append({
                'id': e.id,
                'cashbook': e.cashbook_id,
                'cashbook_name': e.cashbook.name if e.cashbook else 'Unassigned',
                'entry_type': e.entry_type,
                'flow_direction': 'Bank Deposit / Receipt' if e.entry_type == 'in' else 'Bank Payment / Outflow',
                'amount': float(e.amount),
                'date': str(e.date),
                'time': str(e.time) if e.time else None,
                'category': e.category,
                'remark': e.remark,
                'party_name': e.party_name,
                'payment_mode': e.payment_mode,
                'transaction_type': e.transaction_type,
                'bank_account': e.bank_account_id,
                'bank_account_name': e.bank_account_name or (e.bank_account.bank_name if e.bank_account else ''),
                'bank_account_number': e.bank_account.account_number if e.bank_account else '',
                'petty_cash_account': e.petty_cash_account_id,
                'petty_cash_account_name': e.petty_cash_account_name or (e.petty_cash_account.name if e.petty_cash_account else ''),
                'customer': e.customer_id,
                'customer_name': e.customer.name if e.customer else '',
                'vendor': e.vendor_id,
                'vendor_name': e.vendor.name if e.vendor else '',
                'labour': e.labour_id,
                'labour_name': e.labour.name if e.labour else '',
                'debit_type': e.debit_type,
                'job_order': e.job_order_id,
                'job_order_title': e.job_order.title if e.job_order else '',
                'job_order_number': e.job_order.order_id if e.job_order else '',
                'reference_number': e.reference_number,
                'custom_fields': e.custom_fields or {},
                'created_by_name': e.created_by.username if e.created_by else 'System'
            })

        return Response({
            'total_bank_deposits': float(total_bank_deposits),
            'total_bank_withdrawals': float(total_bank_withdrawals),
            'total_company_inflows': float(total_bank_deposits),
            'total_company_outflows': float(total_bank_withdrawals),
            'net_bank_flow': float(net_bank_flow),
            'total_transactions': len(transaction_list),
            'total_bank_reserves': float(total_bank_reserves),
            'total_petty_cash_reserves': float(total_petty_cash_reserves),
            'banks_summary': bank_stats,
            'transactions': transaction_list
        })

    @action(detail=False, methods=['get'], url_path='ledger-pdf')
    def ledger_pdf(self, request):
        from django.http import HttpResponse
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename

        resp = self.ledger(request)
        if resp.status_code != 200:
            return resp

        data = resp.data
        book_data = data['cashbook']
        summary = {
            'opening_balance': book_data.get('opening_balance', 0),
            'total_in': data.get('total_in', 0),
            'total_out': data.get('total_out', 0),
            'net_balance': data.get('net_balance', 0),
        }
        entries = list(reversed(data.get('entries', [])))
        filters = {
            'start_date': request.query_params.get('start_date'),
            'end_date': request.query_params.get('end_date')
        }

        pdf_bytes = universal_pdf_generator.generate_cashbook_ledger_pdf(
            book_data=book_data,
            summary=summary,
            entries=entries,
            filters=filters
        )

        s_date = filters.get('start_date')
        e_date = filters.get('end_date')
        filename = format_dynamic_filename('cashbook', book_data.get('name', 'cashbook'), s_date, 'to' if s_date and e_date else None, e_date or datetime.datetime.now().strftime('%Y%m%d'))
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response

    @action(detail=False, methods=['get'], url_path='bank-flow-pdf')
    def bank_flow_pdf(self, request):
        from django.http import HttpResponse
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename

        resp = self.bank_flow(request)
        if resp.status_code != 200:
            return resp

        data = resp.data
        summary = {
            'total_inflows': data.get('total_bank_deposits', 0),
            'total_outflows': data.get('total_bank_withdrawals', 0),
            'net_flow': data.get('net_bank_flow', 0),
            'total_transactions': data.get('total_transactions', len(data.get('transactions', []))),
        }
        transactions = data.get('transactions', [])
        filters = {
            'start_date': request.query_params.get('start_date'),
            'end_date': request.query_params.get('end_date')
        }

        pdf_bytes = universal_pdf_generator.generate_cashbook_bank_flow_pdf(
            summary=summary,
            transactions=transactions,
            filters=filters
        )

        s_date = filters.get('start_date')
        e_date = filters.get('end_date')
        filename = format_dynamic_filename('cashbook_bank_flow', s_date, 'to' if s_date and e_date else None, e_date or datetime.datetime.now().strftime('%Y%m%d'))
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response


class StaffTimesheetViewSet(viewsets.ModelViewSet):
    serializer_class = StaffTimesheetSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        # Seed reference dataset matching user's reference screenshot if none exist
        if not StaffTimesheet.objects.exists():
            from accounts.models import CustomUser
            default_user = CustomUser.objects.filter(username='mustaq').first() or CustomUser.objects.first()
            s_name = (f"{default_user.first_name} {default_user.last_name}".strip() or default_user.username) if default_user else 'mustaq'
            
            sample_entries = [
                {'date': '2026-08-06', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-07', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-08', 'in_time': '9:00:00 AM', 'lunch_time': '', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 500, 'overtime_hours': 3, 'overtime_text': '3hr', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-09', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-10', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-11', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-13', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 100, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-14', 'in_time': '', 'lunch_time': '', 'out_time': '', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': True},
                {'date': '2026-08-15', 'in_time': '9:00:00 AM', 'lunch_time': '', 'out_time': '11:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 4, 'overtime_text': '4HR', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-16', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '1:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 3, 'overtime_text': '3HR', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-17', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '1:00:00 PM', 'debit': 0, 'credit': 100, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-18', 'in_time': '9:00:00 AM', 'lunch_time': '', 'out_time': '12:00:00 AM', 'debit': 0, 'credit': 0, 'overtime_hours': 3, 'overtime_text': '3hr', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-19', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '1:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-20', 'in_time': '9:00:00 AM', 'lunch_time': '', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 3, 'overtime_text': '3hr', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-21', 'in_time': '', 'lunch_time': '', 'out_time': '', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': True},
                {'date': '2026-08-22', 'in_time': '9:00:00 AM', 'lunch_time': '', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-23', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-24', 'in_time': '4:00:00 PM', 'lunch_time': '', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-25', 'in_time': '9:00:00 AM', 'lunch_time': '2:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 1, 'overtime_text': '1 HR', 'ot_details': 'SPACE CRAFT WORK', 'is_off_day': False},
                {'date': '2026-08-26', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 100, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-27', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-28', 'in_time': '', 'lunch_time': '2:00:00 PM', 'out_time': '5:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 3, 'overtime_text': '3HR', 'ot_details': 'NISAM MINISTRY OF CULTURE', 'is_off_day': True},
                {'date': '2026-08-29', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-08-30', 'in_time': '9:00:00 AM', 'lunch_time': '', 'out_time': '2:00:00 AM', 'debit': 0, 'credit': 0, 'overtime_hours': 7, 'overtime_text': '7HR', 'ot_details': 'NISAM MINISTRY OF CULTURE', 'is_off_day': False},
                {'date': '2026-08-31', 'in_time': '9:00:00 AM', 'lunch_time': '', 'out_time': '4:00:00 AM', 'debit': 0, 'credit': 0, 'overtime_hours': 9, 'overtime_text': '9HR', 'ot_details': 'popup setting&moc die cut', 'is_off_day': False},
                {'date': '2026-09-01', 'in_time': '9:00:00 AM', 'lunch_time': '2:00:00 PM', 'out_time': '12:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 3, 'overtime_text': '3hr', 'ot_details': 'banner print & moc die cut', 'is_off_day': False},
                {'date': '2026-09-02', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
                {'date': '2026-09-03', 'in_time': '9:00:00 AM', 'lunch_time': '2:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 1, 'overtime_text': '1 HR', 'ot_details': 'ASHRAF FOREX SETTING', 'is_off_day': False},
                {'date': '2026-09-04', 'in_time': '', 'lunch_time': '', 'out_time': '', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': True},
                {'date': '2026-09-05', 'in_time': '9:00:00 AM', 'lunch_time': '1:00:00 PM', 'out_time': '10:00:00 PM', 'debit': 0, 'credit': 0, 'overtime_hours': 0, 'overtime_text': '', 'ot_details': '', 'is_off_day': False},
            ]
            for se in sample_entries:
                StaffTimesheet.objects.create(
                    user=default_user,
                    staff_name=s_name,
                    created_by=self.request.user if self.request.user.is_authenticated else None,
                    **se
                )

        qs = StaffTimesheet.objects.all().select_related('user', 'created_by')
        
        staff_name = self.request.query_params.get('staff_name')
        if staff_name and staff_name != 'All':
            qs = qs.filter(Q(staff_name__iexact=staff_name) | Q(user__username__iexact=staff_name))

        user_id = self.request.query_params.get('user_id')
        if user_id and user_id != 'All':
            qs = qs.filter(user_id=user_id)

        start_date = self.request.query_params.get('start_date')
        if start_date:
            qs = qs.filter(date__gte=start_date)

        end_date = self.request.query_params.get('end_date')
        if end_date:
            qs = qs.filter(date__lte=end_date)

        month_str = self.request.query_params.get('month')
        if month_str and month_str != 'All':
            # e.g., "August 2026" or "2026-08"
            dt = None
            try:
                dt = datetime.datetime.strptime(month_str, '%B %Y')
            except ValueError:
                try:
                    dt = datetime.datetime.strptime(month_str, '%Y-%m')
                except ValueError:
                    pass
            if dt:
                qs = qs.filter(date__year=dt.year, date__month=dt.month)

        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(
                Q(staff_name__icontains=search) |
                Q(ot_details__icontains=search) |
                Q(overtime_text__icontains=search)
            )

        ordering = self.request.query_params.get('ordering', '-date')
        if ordering == 'asc':
            return qs.order_by('date', 'created_at', 'id')
        return qs.order_by('-date', '-created_at', '-id')

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=False, methods=['get'], url_path='staff-users', permission_classes=[IsKioskDeviceOrAuthenticated])
    def staff_users(self, request):
        """
        Returns list of active and deactivated database users for staff selection,
        with is_active status and biometric enrollment information.
        """
        from accounts.models import CustomUser
        users = CustomUser.objects.all().order_by('username')
        enrollments = {
            e.user_id: e.finger_count
            for e in BiometricEnrollment.objects.all()
        }
        data = []
        for u in users:
            full_name = f"{u.first_name} {u.last_name}".strip()
            finger_count = enrollments.get(u.id, 0)
            data.append({
                'id': u.id,
                'username': u.username,
                'full_name': full_name or u.username,
                'email': u.email,
                'role': u.role,
                'is_active': u.is_active,
                'finger_count': finger_count,
                'is_enrolled': finger_count > 0,
            })
        return Response(data)

    @action(detail=False, methods=['post'], url_path='kiosk-heartbeat', permission_classes=[IsKioskDeviceOrAuthenticated])
    def kiosk_heartbeat(self, request):
        """
        POST /api/staff-timesheets/kiosk-heartbeat/
        Records device_serial, scanner status, pending queue count, last_seen.
        """
        device_serial = (request.data.get('device_serial') or '').strip()
        if not device_serial:
            return Response({'error': 'device_serial is required.'}, status=status.HTTP_400_BAD_REQUEST)

        device_model = request.data.get('device_model', 'MFS110')
        app_version = request.data.get('app_version', '1.0.0')
        scanner_connected = bool(request.data.get('scanner_connected', False))
        pending_sync_count = int(request.data.get('pending_sync_count', 0))

        last_punch_raw = request.data.get('last_punch_at')
        last_punch_dt = None
        if last_punch_raw:
            try:
                last_punch_dt = datetime.datetime.fromisoformat(str(last_punch_raw))
            except Exception:
                pass

        x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
        if x_forwarded_for:
            ip_address = x_forwarded_for.split(',')[0].strip()
        else:
            ip_address = request.META.get('REMOTE_ADDR')

        now = timezone.now()
        defaults = {
            'device_model': device_model,
            'app_version': app_version,
            'scanner_connected': scanner_connected,
            'pending_sync_count': pending_sync_count,
            'last_seen_at': now,
            'ip_address': ip_address,
        }
        if last_punch_dt:
            defaults['last_punch_at'] = last_punch_dt

        heartbeat, created = KioskHeartbeat.objects.update_or_create(
            device_serial=device_serial,
            defaults=defaults
        )

        return Response({
            'status': 'success',
            'message': 'Heartbeat recorded',
            'device_serial': heartbeat.device_serial,
            'last_seen_at': heartbeat.last_seen_at.isoformat(),
            'scanner_connected': heartbeat.scanner_connected,
            'pending_sync_count': heartbeat.pending_sync_count
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='kiosk-status', permission_classes=[IsKioskDeviceOrAuthenticated])
    def kiosk_status(self, request):
        """
        GET /api/staff-timesheets/kiosk-status/
        DB-backed (KioskHeartbeat), NOT per-process cache.
        Online if last_seen within 3 min.
        The payload includes device_model, app_version, scanner_connected, pending_sync_count, and last_punch_at.
        """
        threshold = timezone.now() - datetime.timedelta(minutes=3)
        heartbeats = KioskHeartbeat.objects.all().order_by('-last_seen_at')
        latest = heartbeats.first()

        is_online = bool(latest and latest.last_seen_at and latest.last_seen_at >= threshold)

        devices_list = []
        for h in heartbeats:
            dev_online = bool(h.last_seen_at and h.last_seen_at >= threshold)
            devices_list.append({
                'device_serial': h.device_serial,
                'device_model': h.device_model,
                'app_version': h.app_version,
                'scanner_connected': h.scanner_connected,
                'pending_sync_count': h.pending_sync_count,
                'last_punch_at': h.last_punch_at.isoformat() if h.last_punch_at else None,
                'last_seen_at': h.last_seen_at.isoformat() if h.last_seen_at else None,
                'is_online': dev_online,
                'ip_address': h.ip_address,
            })

        data = {
            'is_online': is_online,
            'device_serial': latest.device_serial if latest else None,
            'device_model': latest.device_model if latest else None,
            'app_version': latest.app_version if latest else None,
            'scanner_connected': latest.scanner_connected if latest else False,
            'pending_sync_count': latest.pending_sync_count if latest else 0,
            'last_punch_at': latest.last_punch_at.isoformat() if latest and latest.last_punch_at else None,
            'last_seen_at': latest.last_seen_at.isoformat() if latest and latest.last_seen_at else None,
            'seconds_since_last_seen': int((timezone.now() - latest.last_seen_at).total_seconds()) if latest and latest.last_seen_at else None,
            'devices': devices_list
        }
        return Response(data, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='enrollment', permission_classes=[IsKioskDeviceOrAuthenticated])
    def enrollment(self, request):
        """
        POST /api/staff-timesheets/enrollment/
        Records finger_count per user, device_serial.
        """
        from accounts.models import CustomUser
        user_id = request.data.get('user_id') or request.data.get('user')
        username = request.data.get('username')

        user = None
        if user_id:
            try:
                user = CustomUser.objects.filter(id=int(user_id)).first()
            except (ValueError, TypeError):
                pass
        if not user and username:
            user = CustomUser.objects.filter(username__iexact=str(username).strip()).first()

        if not user:
            return Response({'error': 'Valid user_id or username is required.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            finger_count = int(request.data.get('finger_count', 1))
        except (ValueError, TypeError):
            finger_count = 1

        device_serial = (request.data.get('device_serial') or '').strip()

        enrollment_obj, created = BiometricEnrollment.objects.update_or_create(
            user=user,
            defaults={
                'finger_count': finger_count,
                'device_serial': device_serial,
                'enrolled_at': timezone.now()
            }
        )

        return Response({
            'status': 'success',
            'message': f'Enrollment recorded for {user.username}',
            'user_id': user.id,
            'username': user.username,
            'finger_count': enrollment_obj.finger_count,
            'device_serial': enrollment_obj.device_serial,
            'enrolled_at': enrollment_obj.enrolled_at.isoformat()
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='kiosk-config', permission_classes=[IsKioskDeviceOrAuthenticated])
    def kiosk_config(self, request):
        """
        GET /api/staff-timesheets/kiosk-config/ and /api/kiosk/config/
        Returns shifts, segments, cooldown, and drift threshold, with NO pay data.
        """
        shifts = Shift.objects.filter(is_active=True).prefetch_related('segments')
        payroll_settings = PayrollSettings.get_settings()

        shift_list = []
        for s in shifts:
            segments_data = []
            for seg in s.segments.all().order_by('order'):
                segments_data.append({
                    'id': seg.id,
                    'order': seg.order,
                    'name': seg.name,
                    'start_time': seg.start_time.strftime('%H:%M:%S') if seg.start_time else None,
                    'end_time': seg.end_time.strftime('%H:%M:%S') if seg.end_time else None,
                    'crosses_midnight': seg.crosses_midnight,
                    'tolerance_early_in': seg.tolerance_early_in,
                    'tolerance_late_out': seg.tolerance_late_out,
                })
            shift_list.append({
                'id': s.id,
                'code': s.code,
                'name': s.name,
                'description': s.description,
                'weekly_off': s.weekly_off,
                'grace_in': s.grace_in,
                'grace_out': s.grace_out,
                'gap_paid': s.gap_paid,
                'ot_mode': s.ot_mode,
                'ot_threshold_mode': s.ot_threshold_mode,
                'late_count_mode': s.late_count_mode,
                'ot_after_minutes': s.ot_after_minutes,
                'ot_rounding': s.ot_rounding,
                'half_day_hours': s.half_day_hours,
                'absent_hours': s.absent_hours,
                'version': s.version,
                'segments': segments_data
            })

        now_riyadh = timezone.now().astimezone(RIYADH_TZ)

        return Response({
            'shifts': shift_list,
            'cooldown_seconds': 60,
            'drift_threshold_minutes': payroll_settings.drift_threshold_minutes,
            'timezone': 'Asia/Riyadh',
            'server_time': now_riyadh.isoformat()
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='punch', permission_classes=[IsKioskDeviceOrAuthenticated])
    def punch(self, request):
        """
        Idempotent punch ingestion from Biometric Kiosk.
        Validates timezone offset, records StaffPunch, checks drift,
        and recalculates the affected timesheet day.
        """
        client_punch_id = (request.data.get('client_punch_id') or '').strip()
        if not client_punch_id:
            return Response({'error': 'client_punch_id is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Idempotency check: if client_punch_id already processed, return original success
        existing_punch = StaffPunch.objects.filter(client_punch_id=client_punch_id).first()
        if existing_punch:
            return Response({
                'status': 'success',
                'message': 'Duplicate punch acknowledged (idempotent)',
                'client_punch_id': client_punch_id,
                'punch_id': existing_punch.id,
                'is_duplicate': True
            }, status=status.HTTP_200_OK)

        raw_time = request.data.get('timestamp') or request.data.get('punch_time')
        if not raw_time:
            return Response({'error': 'timestamp or punch_time is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Reject naive timestamps - must have explicit offset (e.g. +03:00 or Z)
        import re
        time_str = str(raw_time).strip()
        if not re.search(r'(?:Z|[+-]\d{2}:?\d{2})$', time_str):
            return Response({
                'error': 'Timestamp must include explicit timezone offset (e.g. 2026-11-18T18:15:32+03:00).'
            }, status=status.HTTP_400_BAD_REQUEST)

        try:
            device_dt = datetime.datetime.fromisoformat(time_str)
        except Exception as e:
            return Response({'error': f'Invalid ISO-8601 timestamp: {str(e)}'}, status=status.HTTP_400_BAD_REQUEST)

        # Check clock drift vs server_received_at
        server_now = timezone.now()
        drift_seconds = int(abs((server_now - device_dt).total_seconds()))
        payroll_settings = PayrollSettings.get_settings()
        drift_threshold_sec = payroll_settings.drift_threshold_minutes * 60
        has_clock_drift = drift_seconds > drift_threshold_sec

        # Resolve employee
        from accounts.models import CustomUser
        user = None
        user_id = request.data.get('user_id')
        staff_name = (request.data.get('staff_name') or '').strip()
        employee_code = (request.data.get('employee_code') or '').strip()

        if user_id:
            try:
                user = CustomUser.objects.filter(id=int(user_id)).first()
            except (ValueError, TypeError):
                pass

        if not user and employee_code and employee_code.startswith('EMP'):
            try:
                uid = int(employee_code[3:])
                user = CustomUser.objects.filter(id=uid).first()
            except ValueError:
                pass

        if not user and staff_name:
            user = CustomUser.objects.filter(
                Q(username__iexact=staff_name) | Q(first_name__iexact=staff_name)
            ).first()
            if not user:
                for u in CustomUser.objects.all():
                    if u.get_full_name().strip().lower() == staff_name.lower():
                        user = u
                        break

        # Save immutable raw punch
        device_serial = request.data.get('device_serial', '')
        punch_obj = StaffPunch.objects.create(
            client_punch_id=client_punch_id,
            user=user,
            staff_name=staff_name or (user.get_full_name() if user else 'Staff Member'),
            employee_code=employee_code or (f"EMP{user.id:03d}" if user else ''),
            device_time=device_dt,
            device_serial=device_serial,
            device_model=request.data.get('device_model', 'MFS110'),
            match_score=int(request.data.get('match_score', 0)),
            source=request.data.get('source', 'kiosk_mfs110'),
            punch_type=request.data.get('punch_type', 'AUTO'),
            has_clock_drift=has_clock_drift,
            clock_drift_seconds=drift_seconds,
            raw_payload=request.data
        )

        # Update last_punch_at and last_seen_at in KioskHeartbeat if device_serial provided
        if device_serial:
            KioskHeartbeat.objects.filter(device_serial=device_serial).update(
                last_punch_at=punch_obj.device_time,
                last_seen_at=timezone.now()
            )

        # Determine shift date in Asia/Riyadh
        riyadh_dt = get_riyadh_datetime(device_dt)
        shift_date = riyadh_dt.date()

        # Night shift attribution: if punch is between 00:00 and 07:00, check if shift started previous day
        if riyadh_dt.hour < 7:
            prev_date = shift_date - datetime.timedelta(days=1)
            prev_shift_res = resolve_shift_for_user(user, prev_date)
            if any(seg.crosses_midnight for seg in prev_shift_res['segments']):
                shift_date = prev_date

        # Recalculate & apply timesheet
        timesheet = None
        applied = False
        if user:
            timesheet, applied = apply_timesheet_day(
                user, shift_date,
                created_by=request.user if request.user and request.user.is_authenticated and not getattr(request.user, 'is_device', False) else None
            )

        matched_seg = timesheet.segments.filter(Q(in_punch=punch_obj) | Q(out_punch=punch_obj)).first() if timesheet else None
        seg_order = matched_seg.order if matched_seg else 1
        late_mins = matched_seg.late_minutes if matched_seg else 0

        display_msg = "Punch recorded on time."
        if matched_seg:
            if matched_seg.in_punch_id == punch_obj.id:
                if late_mins > 0:
                    display_msg = f"Segment {seg_order} punch IN. You're {late_mins} min late."
                else:
                    display_msg = f"Segment {seg_order} punch IN. On time."
            elif matched_seg.out_punch_id == punch_obj.id:
                display_msg = f"Segment {seg_order} punch OUT recorded."

        return Response({
            'status': 'success',
            'client_punch_id': client_punch_id,
            'punch_id': punch_obj.id,
            'shift_date': str(shift_date),
            'matched_segment': seg_order,
            'late_minutes': late_mins,
            'display_message': display_msg,
            'timesheet_status': timesheet.status if timesheet else 'PRESENT',
            'has_clock_drift': has_clock_drift
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='recalculate')
    def recalculate(self, request):
        """
        Recalculates timesheet days for a given date range.
        Refuses if any timesheet in the range is locked.
        """
        user_id = request.data.get('user_id')
        start_date_str = request.data.get('start_date')
        end_date_str = request.data.get('end_date')

        if not start_date_str or not end_date_str:
            return Response({'error': 'start_date and end_date are required.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            start_date = datetime.date.fromisoformat(start_date_str)
            end_date = datetime.date.fromisoformat(end_date_str)
        except ValueError:
            return Response({'error': 'Invalid date format (use YYYY-MM-DD).'}, status=status.HTTP_400_BAD_REQUEST)

        from accounts.models import CustomUser
        users = CustomUser.objects.filter(id=user_id) if user_id else CustomUser.objects.all()

        locked_count = StaffTimesheet.objects.filter(
            user__in=users,
            date__gte=start_date,
            date__lte=end_date,
            is_locked=True
        ).count()

        if locked_count > 0:
            return Response({
                'error': f'Cannot recalculate: date range contains {locked_count} locked timesheet(s).'
            }, status=status.HTTP_400_BAD_REQUEST)

        recalculated_count = 0
        curr = start_date
        while curr <= end_date:
            for u in users:
                ts, applied = apply_timesheet_day(u, curr)
                if applied:
                    recalculated_count += 1
            curr += datetime.timedelta(days=1)

        AuditLog.objects.create(
            action='RECALCULATION',
            model_name='StaffTimesheet',
            record_id=f"{start_date_str} to {end_date_str}",
            user=request.user if request.user and request.user.is_authenticated else None,
            new_value={'recalculated_count': recalculated_count, 'start_date': start_date_str, 'end_date': end_date_str},
            note=f"Recalculated {recalculated_count} timesheet days"
        )

        return Response({
            'status': 'success',
            'recalculated_count': recalculated_count,
            'start_date': start_date_str,
            'end_date': end_date_str
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='ot/approve')
    def approve_ot(self, request):
        """
        Approves or rejects overtime for timesheets.
        Enforces rate snapshotting, rate_missing blocking, and serializer field stripping for non-owners.
        """
        is_owner = request.user and request.user.is_authenticated and (
            request.user.is_superuser or getattr(request.user, 'role', '') == 'Admin'
        )

        raw_ids = request.data.get('timesheet_ids') or ([request.data.get('timesheet_id')] if request.data.get('timesheet_id') else [])
        action_type = (request.data.get('action') or 'approve').lower().strip()
        override_hours = request.data.get('approved_hours')

        if not raw_ids:
            return Response({'error': 'timesheet_id or timesheet_ids is required.'}, status=status.HTTP_400_BAD_REQUEST)

        timesheets = StaffTimesheet.objects.filter(id__in=raw_ids)
        results = []

        for ts in timesheets:
            if ts.is_locked:
                return Response({
                    'error': f'Timesheet #{ts.id} for {ts.staff_name} on {ts.date} is locked by payroll and cannot be modified.'
                }, status=status.HTTP_400_BAD_REQUEST)

            if action_type == 'reject':
                ts.ot_status = 'REJECTED'
                ts.approved_by = request.user if request.user and request.user.is_authenticated else None
                ts.approved_at = timezone.now()
                ts.save()

                AuditLog.objects.create(
                    action='OT_REJECTION',
                    model_name='StaffTimesheet',
                    record_id=str(ts.id),
                    user=request.user if request.user and request.user.is_authenticated else None,
                    new_value={'ot_status': 'REJECTED', 'timesheet_id': ts.id}
                )
                results.append({'id': ts.id, 'ot_status': 'REJECTED', 'ot_hours': float(ts.overtime_hours)})
            else:
                hours = Decimal(str(override_hours)) if override_hours is not None else ts.overtime_hours
                payroll_settings = PayrollSettings.get_settings()
                resolved_rate, rate_row, rate_source = resolve_rate(ts.user, ts.date, ts.ot_day_type, payroll_settings)

                if resolved_rate is None and payroll_settings.ot_rate_mode == 'PER_EMPLOYEE_HOURLY':
                    ts.ot_status = 'RATE_MISSING'
                    ts.save()
                    return Response({
                        'error': f'Cannot approve overtime for {ts.staff_name} on {ts.date}: No effective OT rate found. Please set an Employee OT Rate first.'
                    }, status=status.HTTP_400_BAD_REQUEST)

                rate_decimal = Decimal(str(resolved_rate or 0))
                amount_decimal = round(hours * rate_decimal, 2)

                ts.ot_status = 'APPROVED'
                ts.ot_approved_hours = hours
                ts.ot_approved_rate = rate_decimal
                ts.ot_rate_row = rate_row
                ts.ot_rate_source = rate_source
                ts.ot_approved_amount = amount_decimal
                ts.approved_by = request.user if request.user and request.user.is_authenticated else None
                ts.approved_at = timezone.now()
                ts.save()

                AuditLog.objects.create(
                    action='OT_APPROVAL',
                    model_name='StaffTimesheet',
                    record_id=str(ts.id),
                    user=request.user if request.user and request.user.is_authenticated else None,
                    new_value={
                        'ot_status': 'APPROVED',
                        'approved_hours': str(hours),
                        'rate': str(rate_decimal),
                        'amount': str(amount_decimal)
                    }
                )

                item = {
                    'id': ts.id,
                    'ot_status': 'APPROVED',
                    'ot_approved_hours': float(hours)
                }
                # Strictly omit rate and amount for non-owners/managers!
                if is_owner:
                    item['ot_approved_rate'] = float(rate_decimal)
                    item['ot_approved_amount'] = float(amount_decimal)
                    item['ot_rate_source'] = rate_source

                results.append(item)

        return Response({'status': 'success', 'results': results}, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='generate-month')
    def generate_month(self, request):
        """
        Bulk generate 1 month (28-31 days) of timesheet attendance entries for a staff member.
        Parameters in request.data:
        - staff_name (str)
        - user_id (int, optional)
        - month (str like 'September 2026' or '2026-09' or int 1-12)
        - year (int, optional)
        - in_time (str, default '9:00:00 AM')
        - lunch_time (str, default '1:00:00 PM')
        - out_time (str, default '10:00:00 PM')
        - off_days (list of int, default [4] which is Friday)
        - overwrite_existing (bool, default False)
        """
        import calendar
        from accounts.models import CustomUser

        staff_name = request.data.get('staff_name', '').strip()
        user_id = request.data.get('user_id')
        user = None
        if user_id:
            try:
                user = CustomUser.objects.filter(id=int(user_id)).first()
            except (ValueError, TypeError):
                pass

        if not staff_name and user:
            staff_name = f"{user.first_name} {user.last_name}".strip() or user.username

        if not staff_name:
            return Response({'error': 'Staff member name is required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Parse year and month
        month_raw = request.data.get('month')
        year_raw = request.data.get('year')

        target_year = None
        target_month = None

        if isinstance(month_raw, str):
            try:
                dt = datetime.datetime.strptime(month_raw.strip(), '%B %Y')
                target_year = dt.year
                target_month = dt.month
            except ValueError:
                try:
                    dt = datetime.datetime.strptime(month_raw.strip(), '%Y-%m')
                    target_year = dt.year
                    target_month = dt.month
                except ValueError:
                    pass

        if not target_month and month_raw is not None:
            try:
                target_month = int(month_raw)
            except (ValueError, TypeError):
                pass

        if not target_year and year_raw is not None:
            try:
                target_year = int(year_raw)
            except (ValueError, TypeError):
                pass

        now = datetime.datetime.now()
        if not target_year:
            target_year = now.year
        if not target_month or target_month < 1 or target_month > 12:
            target_month = now.month

        # Standard shift timings
        in_time = request.data.get('in_time', '9:00:00 AM')
        lunch_time = request.data.get('lunch_time', '1:00:00 PM')
        out_time = request.data.get('out_time', '10:00:00 PM')

        # Off days: default Friday (weekday 4). Can be int or list of ints.
        off_days = request.data.get('off_days', [4])
        if isinstance(off_days, int):
            off_days = [off_days]
        elif not isinstance(off_days, list):
            off_days = [4]

        overwrite_existing = bool(request.data.get('overwrite_existing', False))

        _, num_days = calendar.monthrange(target_year, target_month)
        
        start_of_month = datetime.date(target_year, target_month, 1)
        end_of_month = datetime.date(target_year, target_month, num_days)

        from django.db import transaction
        with transaction.atomic():
            existing_query = StaffTimesheet.objects.filter(date__range=(start_of_month, end_of_month))
            if user:
                existing_query = existing_query.filter(Q(user=user) | Q(staff_name__iexact=staff_name))
            else:
                existing_query = existing_query.filter(staff_name__iexact=staff_name)
            
            existing_map = {e.date: e for e in existing_query}

            to_create = []
            to_update = []
            created_count = 0
            updated_count = 0
            skipped_count = 0

            for day in range(1, num_days + 1):
                entry_date = datetime.date(target_year, target_month, day)
                is_off = entry_date.weekday() in off_days

                existing = existing_map.get(entry_date)

                day_in = '' if is_off else in_time
                day_lunch = '' if is_off else lunch_time
                day_out = '' if is_off else out_time

                if existing:
                    if overwrite_existing:
                        existing.in_time = day_in
                        existing.lunch_time = day_lunch
                        existing.out_time = day_out
                        existing.is_off_day = is_off
                        existing.user = user or existing.user
                        existing.staff_name = staff_name
                        to_update.append(existing)
                        updated_count += 1
                    else:
                        skipped_count += 1
                else:
                    to_create.append(StaffTimesheet(
                        user=user,
                        staff_name=staff_name,
                        date=entry_date,
                        in_time=day_in,
                        lunch_time=day_lunch,
                        out_time=day_out,
                        debit=0,
                        credit=0,
                        overtime_hours=0,
                        overtime_text='',
                        ot_details='',
                        is_off_day=is_off,
                        created_by=request.user if request.user.is_authenticated else None
                    ))
                    created_count += 1

            if to_create:
                StaffTimesheet.objects.bulk_create(to_create)
            if to_update:
                StaffTimesheet.objects.bulk_update(to_update, ['in_time', 'lunch_time', 'out_time', 'is_off_day', 'user', 'staff_name'])


        month_display = datetime.date(target_year, target_month, 1).strftime('%B %Y')
        return Response({
            'message': f'Timesheet for {month_display} ({num_days} days) generated successfully.',
            'month': month_display,
            'year': target_year,
            'month_num': target_month,
            'num_days': num_days,
            'created_count': created_count,
            'updated_count': updated_count,
            'skipped_count': skipped_count,
            'staff_name': staff_name,
            'user_id': user.id if user else None
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='pdf')
    def pdf(self, request):
        from django.http import HttpResponse
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        qs = self.filter_queryset(self.get_queryset())
        filters = {
            'start_date': request.query_params.get('start_date'),
            'end_date': request.query_params.get('end_date'),
            'staff_name': request.query_params.get('staff_name'),
            'month': request.query_params.get('month')
        }
        pdf_bytes = universal_pdf_generator.generate_timesheet_report_pdf(list(qs), filters=filters)
        staff_str = filters.get('staff_name') or 'all_staff'
        month_or_period = filters.get('month') or (f"{filters.get('start_date')}_to_{filters.get('end_date')}" if filters.get('start_date') else datetime.datetime.now().strftime('%Y%m%d'))
        filename = format_dynamic_filename('timesheet', staff_str, month_or_period)
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response

    @action(detail=False, methods=['post'], url_path='lock-month', permission_classes=[permissions.IsAuthenticated])
    def lock_month(self, request):
        """
        Locks timesheets for a given staff member and month upon salary payment recording.
        """
        staff_name = (request.data.get('staff_name') or '').strip()
        user_id = request.data.get('user_id')
        month_str = (request.data.get('month') or '').strip()

        qs = StaffTimesheet.objects.all()
        if user_id:
            qs = qs.filter(user_id=user_id)
        elif staff_name:
            qs = qs.filter(staff_name__iexact=staff_name)

        if month_str:
            qs = qs.filter(date__startswith=month_str)

        count = qs.update(is_locked=True)
        return Response({
            'status': 'success',
            'locked_count': count,
            'message': f'Locked {count} timesheet day(s) for {staff_name or user_id} ({month_str})'
        }, status=status.HTTP_200_OK)


def _build_account_statement_rows(period_entries, ref_prefix, account_obj, default_remark, period_opening_balance):
    """Build running-balance statement rows with transfer/pairing metadata for Bank & Petty Cash accounts."""
    entries_list = list(period_entries.select_related('cashbook', 'created_by'))
    paired_ids = []
    for e in entries_list:
        cf = e.custom_fields if isinstance(e.custom_fields, dict) else {}
        if cf.get('paired_entry_id'):
            paired_ids.append(cf.get('paired_entry_id'))

    paired_map = {
        pe.id: pe for pe in CashBookEntry.objects.filter(id__in=paired_ids)
    } if paired_ids else {}

    def _account_key(entry_obj):
        if not entry_obj:
            return ''
        if entry_obj.bank_account_id:
            return f"bank_{entry_obj.bank_account_id}"
        if entry_obj.petty_cash_account_id:
            return f"pca_{entry_obj.petty_cash_account_id}"
        return ''

    running_bal = period_opening_balance
    rows = []
    for e in entries_list:
        amt = Decimal(str(e.amount))
        is_credit = (e.entry_type == 'in')
        if is_credit:
            if ref_prefix == 'TX-B' or e.approval_status == 'approved':
                running_bal += amt
            credit_val = amt
            debit_val = Decimal('0.00')
        else:
            running_bal -= amt
            credit_val = Decimal('0.00')
            debit_val = amt

        cf = e.custom_fields if isinstance(e.custom_fields, dict) else {}
        paired_id = cf.get('paired_entry_id')
        paired_obj = paired_map.get(paired_id) if paired_id else None
        party_lower = (e.party_name or '').strip().lower()
        cat_lower = (e.category or '').strip().lower()
        dtype_lower = (e.debit_type or '').strip().lower()
        is_transfer = bool(
            cf.get('is_internal_transfer') or
            cat_lower == 'transfer' or
            dtype_lower == 'transfer' or
            'internal transfer' in party_lower or
            'internal bank transfer' in party_lower or
            'internal petty cash transfer' in party_lower
        )

        if is_transfer and not paired_obj:
            opposite_type = 'in' if e.entry_type == 'out' else 'out'
            q = CashBookEntry.objects.filter(
                entry_type=opposite_type,
                amount=e.amount,
                date=e.date,
                category='Transfer',
            ).exclude(id=e.id)
            if e.party_name:
                q = q.filter(party_name=e.party_name)
            paired_obj = q.order_by('id').first()
            if paired_obj:
                paired_id = paired_obj.id

        self_key = _account_key(e)
        other_key = _account_key(paired_obj)
        from_acc = cf.get('from_account') or (self_key if e.entry_type == 'out' else other_key)
        to_acc = cf.get('to_account') or (self_key if e.entry_type == 'in' else other_key)

        rows.append({
            'id': e.id,
            'date': str(e.date),
            'time': str(e.time) if e.time else None,
            'reference_number': e.reference_number or f"{ref_prefix}{account_obj.id}-{e.id:04d}",
            'remark': e.remark or default_remark,
            'party_name': e.party_name or 'Direct Transaction',
            'category': e.category or 'General',
            'debit_type': e.debit_type or '',
            'payment_mode': e.payment_mode or ('Cash' if ref_prefix == 'TX-PC' else ''),
            'transaction_type': e.transaction_type,
            'entry_type': e.entry_type,
            'approval_status': e.approval_status or 'approved',
            'is_transfer': is_transfer,
            'paired_entry_id': paired_id,
            'from_account': from_acc,
            'to_account': to_acc,
            'credit': float(credit_val),
            'debit': float(debit_val),
            'running_balance': float(running_bal),
            'cashbook_id': e.cashbook_id,
            'cashbook_name': e.cashbook.name if e.cashbook else 'Cashbook',
            'created_by_name': e.created_by.username if e.created_by else 'System'
        })
    return rows


class BankAccountViewSet(viewsets.ModelViewSet):
    serializer_class = BankAccountSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = getattr(self.request, 'user', None)
        if not user or not user.is_authenticated or not is_admin_user(user):
            return BankAccount.objects.none()

        qs = BankAccount.objects.all().select_related('created_by')
        # Seed default accounts if none exist
        if not qs.exists():
            default_banks = [
                {
                    'bank_name': 'Al Rajhi Bank',
                    'account_number': 'SA4580000201608010123456',
                    'account_holder_name': 'Arab Season Enterprise LLC',
                    'iban': 'SA4580000201608010123456',
                    'branch_name': 'Main Branch, Riyadh',
                    'balance': Decimal('0.00'),
                    'currency': 'SAR',
                    'status': 'Active',
                    'notes': 'Primary operational business account'
                },
                {
                    'bank_name': 'SNB AlAhli (National Commercial Bank)',
                    'account_number': 'SA1210000001234567890123',
                    'account_holder_name': 'Arab Season Enterprise LLC',
                    'iban': 'SA1210000001234567890123',
                    'branch_name': 'Olaya Branch',
                    'balance': Decimal('0.00'),
                    'currency': 'SAR',
                    'status': 'Active',
                    'notes': 'Vendor payments & payroll reserve'
                },
                {
                    'bank_name': 'Riyad Bank',
                    'account_number': 'SA9820000009876543210987',
                    'account_holder_name': 'Arab Season Enterprise LLC',
                    'iban': 'SA9820000009876543210987',
                    'branch_name': 'King Fahd Road',
                    'balance': Decimal('0.00'),
                    'currency': 'SAR',
                    'status': 'Active',
                    'notes': 'Tax and VAT reserve account'
                }
            ]
            for b in default_banks:
                BankAccount.objects.create(
                    created_by=self.request.user if self.request.user.is_authenticated else None,
                    **b
                )
            qs = BankAccount.objects.all().select_related('created_by')

        status_param = self.request.query_params.get('status')
        if status_param and status_param != 'All':
            qs = qs.filter(status__iexact=status_param)

        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(
                Q(bank_name__icontains=search) |
                Q(account_number__icontains=search) |
                Q(account_holder_name__icontains=search) |
                Q(iban__icontains=search) |
                Q(branch_name__icontains=search)
            )
        return qs.order_by('-created_at')

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        if not is_admin_user(request.user):
            return Response({'detail': 'You do not have permission to view bank summary.'}, status=status.HTTP_403_FORBIDDEN)
        qs = BankAccount.objects.all()
        total_balance = qs.aggregate(tot=Coalesce(Sum('balance'), Decimal('0'), output_field=DecimalField()))['tot']
        active_count = qs.filter(status='Active').count()
        total_count = qs.count()
        return Response({
            'total_balance': float(total_balance),
            'active_accounts': active_count,
            'total_accounts': total_count,
            'currency': 'SAR'
        })

    @action(detail=True, methods=['get'], url_path='statement')
    def statement(self, request, pk=None):
        if not is_admin_user(request.user):
            return Response({'detail': 'You do not have permission to view bank statements.'}, status=status.HTTP_403_FORBIDDEN)
        bank = self.get_object()

        # All historical transactions for this bank account
        all_entries = CashBookEntry.objects.filter(bank_account=bank).order_by('date', 'time', 'created_at', 'id')

        # Compute true opening balance before all recorded transactions
        hist_in = all_entries.filter(entry_type='in').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        hist_out = all_entries.filter(entry_type='out').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        initial_balance = (bank.balance or Decimal('0.00')) - (hist_in - hist_out)

        # Filters
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        flow_type = request.query_params.get('flow_type')
        search = request.query_params.get('search')

        # Calculate opening balance for the chosen date period
        if start_date:
            prior_entries = all_entries.filter(date__lt=start_date)
            prior_in = prior_entries.filter(entry_type='in').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
            prior_out = prior_entries.filter(entry_type='out').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
            period_opening_balance = initial_balance + (prior_in - prior_out)
        else:
            period_opening_balance = initial_balance

        # Filter entries for the period
        period_entries = all_entries
        if start_date:
            period_entries = period_entries.filter(date__gte=start_date)
        if end_date:
            period_entries = period_entries.filter(date__lte=end_date)

        period_inflows = period_entries.filter(entry_type='in').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        period_outflows = period_entries.filter(entry_type='out').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        period_net = period_inflows - period_outflows
        period_closing_balance = period_opening_balance + period_net

        # Compute running balances sequentially
        statement_transactions = _build_account_statement_rows(
            period_entries,
            ref_prefix='TX-B',
            account_obj=bank,
            default_remark='Bank Settlement',
            period_opening_balance=period_opening_balance,
        )

        # Apply search and flow_type filters to displayed transactions
        filtered_list = []
        for tx in statement_transactions:
            if flow_type in ['in', 'credit', 'deposit'] and tx['entry_type'] != 'in':
                continue
            if flow_type in ['out', 'debit', 'withdrawal'] and tx['entry_type'] != 'out':
                continue
            if search:
                s_lower = search.lower()
                matches = (
                    s_lower in tx['remark'].lower() or
                    s_lower in tx['party_name'].lower() or
                    s_lower in tx['category'].lower() or
                    s_lower in tx['reference_number'].lower() or
                    s_lower in tx['cashbook_name'].lower()
                )
                if not matches:
                    continue
            filtered_list.append(tx)

        return Response({
            'bank': {
                'id': bank.id,
                'bank_name': bank.bank_name,
                'account_number': bank.account_number,
                'account_holder_name': bank.account_holder_name or 'Arab Season Enterprise LLC',
                'iban': bank.iban,
                'branch_name': bank.branch_name,
                'balance': float(bank.balance or 0),
                'currency': bank.currency or 'SAR',
                'status': bank.status,
                'notes': bank.notes
            },
            'filters': {
                'start_date': start_date,
                'end_date': end_date,
                'flow_type': flow_type,
                'search': search
            },
            'summary': {
                'initial_balance': float(initial_balance),
                'opening_balance': float(period_opening_balance),
                'total_credits': float(period_inflows),
                'total_debits': float(period_outflows),
                'net_change': float(period_net),
                'closing_balance': float(period_closing_balance),
                'transactions_count': period_entries.count(),
                'filtered_count': len(filtered_list)
            },
            'transactions': filtered_list
        })

    @action(detail=True, methods=['get'], url_path='statement-pdf')
    def statement_pdf(self, request, pk=None):
        from django.http import HttpResponse
        from rest_framework_simplejwt.authentication import JWTAuthentication
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename

        # Optional query param token authentication for direct browser links
        if not request.user or not request.user.is_authenticated:
            query_token = request.query_params.get('token')
            if query_token:
                try:
                    jwt_auth = JWTAuthentication()
                    validated_token = jwt_auth.get_validated_token(query_token)
                    request.user = jwt_auth.get_user(validated_token)
                except Exception:
                    pass

        stmt_resp = self.statement(request, pk=pk)
        if stmt_resp.status_code != 200:
            return stmt_resp

        data = stmt_resp.data
        bank = self.get_object()
        summary = data['summary']
        transactions = data['transactions']
        filters = data['filters']

        sort_order = request.query_params.get('sort', 'asc')
        if sort_order == 'desc':
            transactions = list(reversed(transactions))

        pdf_bytes = universal_pdf_generator.generate_bank_statement_pdf(
            bank=bank,
            summary=summary,
            transactions=transactions,
            filters=filters
        )

        s_date = filters.get('start_date')
        e_date = filters.get('end_date')
        filename = format_dynamic_filename('bank_statement', bank.bank_name, s_date, 'to' if s_date and e_date else None, e_date or datetime.datetime.now().strftime('%Y%m%d'))

        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response


class PettyCashAccountViewSet(viewsets.ModelViewSet):
    serializer_class = PettyCashAccountSerializer
    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        user = getattr(self.request, 'user', None)
        if user and not is_admin_user(user):
            return StaffPettyCashAccountSerializer
        return PettyCashAccountSerializer

    def get_queryset(self):
        user = self.request.user
        if not user or not user.is_authenticated:
            return PettyCashAccount.objects.none()

        if is_admin_user(user):
            qs = PettyCashAccount.objects.all().select_related('created_by', 'owner', 'primary_user')
        else:
            # Non-admins get only their own dedicated account (owner or primary_user)
            qs = PettyCashAccount.objects.filter(
                Q(owner=user) | Q(primary_user=user)
            ).select_related('created_by', 'owner', 'primary_user')

        status_param = self.request.query_params.get('status')
        if status_param and status_param != 'All':
            qs = qs.filter(status__iexact=status_param)

        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(
                Q(name__icontains=search) |
                Q(holder_name__icontains=search) |
                Q(notes__icontains=search)
            )
        return qs.order_by('-created_at')

    def perform_create(self, serializer):
        user = serializer.validated_data.get('owner') or serializer.validated_data.get('primary_user')
        if user:
            PettyCashAccount.objects.filter(primary_user=user).update(primary_user=None)
            pca = serializer.save(created_by=self.request.user, owner=user, primary_user=user)
            if hasattr(user, 'is_cash_staff') and not user.is_cash_staff and not is_admin_user(user):
                user.is_cash_staff = True
                user.save(update_fields=['is_cash_staff'])
        else:
            serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        instance = serializer.instance
        user = serializer.validated_data.get('owner', instance.owner)
        if 'primary_user' in serializer.validated_data:
            user = serializer.validated_data.get('primary_user') or user

        if user:
            PettyCashAccount.objects.filter(primary_user=user).exclude(pk=instance.pk).update(primary_user=None)
            pca = serializer.save(owner=user, primary_user=user)
            if hasattr(user, 'is_cash_staff') and not user.is_cash_staff and not is_admin_user(user):
                user.is_cash_staff = True
                user.save(update_fields=['is_cash_staff'])
        else:
            if 'owner' in serializer.validated_data or 'primary_user' in serializer.validated_data:
                serializer.save(owner=None, primary_user=None)
            else:
                serializer.save()

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        if is_admin_user(request.user):
            qs = PettyCashAccount.objects.all()
        else:
            qs = self.get_queryset()
        total_balance = qs.aggregate(tot=Coalesce(Sum('balance'), Decimal('0'), output_field=DecimalField()))['tot']
        active_count = qs.filter(status='Active').count()
        total_count = qs.count()
        return Response({
            'total_balance': float(total_balance),
            'active_accounts': active_count,
            'total_accounts': total_count,
            'currency': 'SAR'
        })

    @action(detail=True, methods=['get'], url_path='statement')
    def statement(self, request, pk=None):
        pca = self.get_object()

        # All valid historical transactions for this petty cash account (excluding rejected)
        all_entries = CashBookEntry.objects.filter(petty_cash_account=pca).exclude(approval_status='rejected').order_by('date', 'time', 'created_at', 'id')

        # Inflows to PCA only increment balance once approved
        hist_in = all_entries.filter(entry_type='in', approval_status='approved').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        hist_out = all_entries.filter(entry_type='out').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        initial_balance = (pca.balance or Decimal('0.00')) - (hist_in - hist_out)

        # Filters
        start_date = request.query_params.get('start_date')
        end_date = request.query_params.get('end_date')
        flow_type = request.query_params.get('flow_type')
        search = request.query_params.get('search')

        # Calculate opening balance for the chosen date period
        if start_date:
            prior_entries = all_entries.filter(date__lt=start_date)
            prior_in = prior_entries.filter(entry_type='in', approval_status='approved').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
            prior_out = prior_entries.filter(entry_type='out').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
            period_opening_balance = initial_balance + (prior_in - prior_out)
        else:
            period_opening_balance = initial_balance

        # Filter entries for the period
        period_entries = all_entries
        if start_date:
            period_entries = period_entries.filter(date__gte=start_date)
        if end_date:
            period_entries = period_entries.filter(date__lte=end_date)

        period_inflows = period_entries.filter(entry_type='in', approval_status='approved').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        period_outflows = period_entries.filter(entry_type='out').aggregate(tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField()))['tot']
        period_net = period_inflows - period_outflows
        period_closing_balance = period_opening_balance + period_net

        # Compute running balances sequentially
        statement_transactions = _build_account_statement_rows(
            period_entries,
            ref_prefix='TX-PC',
            account_obj=pca,
            default_remark='Petty Cash Transaction',
            period_opening_balance=period_opening_balance,
        )

        # Apply search and flow_type filters to displayed transactions
        filtered_list = []
        for tx in statement_transactions:
            if flow_type in ['in', 'credit', 'deposit'] and tx['entry_type'] != 'in':
                continue
            if flow_type in ['out', 'debit', 'withdrawal'] and tx['entry_type'] != 'out':
                continue
            if search:
                s_lower = search.lower()
                matches = (
                    s_lower in tx['remark'].lower() or
                    s_lower in tx['party_name'].lower() or
                    s_lower in tx['category'].lower() or
                    s_lower in tx['reference_number'].lower() or
                    s_lower in tx['cashbook_name'].lower()
                )
                if not matches:
                    continue
            filtered_list.append(tx)

        return Response({
            'account': {
                'id': pca.id,
                'name': pca.name,
                'holder_name': pca.holder_name,
                'balance': float(pca.balance or 0),
                'currency': pca.currency or 'SAR',
                'status': pca.status,
                'notes': pca.notes
            },
            'filters': {
                'start_date': start_date,
                'end_date': end_date,
                'flow_type': flow_type,
                'search': search
            },
            'summary': {
                'initial_balance': float(initial_balance),
                'opening_balance': float(period_opening_balance),
                'total_credits': float(period_inflows),
                'total_debits': float(period_outflows),
                'net_change': float(period_net),
                'closing_balance': float(period_closing_balance),
                'transactions_count': period_entries.count(),
                'filtered_count': len(filtered_list)
            },
            'transactions': filtered_list
        })



class InvoiceViewSet(viewsets.ModelViewSet):
    serializer_class = InvoiceSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = Invoice.objects.all().select_related('customer', 'job_order', 'bank_account', 'created_by').prefetch_related('items', 'payments')
        user = self.request.user
        if not is_admin_user(user):
            qs = qs.filter(Q(created_by=user) | Q(customer__created_by=user))
        
        customer_id = self.request.query_params.get('customer')
        if customer_id:
            qs = qs.filter(customer_id=customer_id)
            
        status_filter = self.request.query_params.get('status')
        if status_filter and status_filter.lower() != 'all':
            qs = qs.filter(status__iexact=status_filter)
            
        start_date = self.request.query_params.get('start_date')
        end_date = self.request.query_params.get('end_date')
        if start_date:
            qs = qs.filter(invoice_date__gte=start_date)
        if end_date:
            qs = qs.filter(invoice_date__lte=end_date)
            
        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(
                Q(invoice_number__icontains=search) |
                Q(customer__name__icontains=search) |
                Q(reference_number__icontains=search) |
                Q(job_order__title__icontains=search) |
                Q(job_order__order_id__icontains=search)
            )
            
        return qs.order_by('-invoice_date', '-created_at')

    def perform_create(self, serializer):
        user = self.request.user
        staff_name = user.get_full_name() or user.username
        serializer.save(created_by=user, created_by_staff=staff_name)

    @action(detail=False, methods=['get'], url_path='next-number')
    def next_number(self, request):
        """
        Generate the next sequential invoice number, e.g. INV-2026-0001
        Uses true maximum numerical sequence to prevent regressions from out-of-order IDs.
        """
        year = datetime.datetime.now().year
        prefix = f"INV-{year}-"
        existing = Invoice.objects.filter(invoice_number__startswith=prefix)
        nums = []
        for inv in existing:
            try:
                nums.append(int(inv.invoice_number.split('-')[-1]))
            except (ValueError, IndexError):
                pass
        seq = max(nums) + 1 if nums else 1
        next_num = f"{prefix}{seq:04d}"
        return Response({'next_number': next_num})

    @action(detail=True, methods=['get'], url_path='pdf')
    def pdf(self, request, pk=None):
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        from django.http import HttpResponse

        query_token = request.query_params.get('token')
        if query_token:
            from rest_framework_simplejwt.authentication import JWTAuthentication
            try:
                jwt_auth = JWTAuthentication()
                validated_token = jwt_auth.get_validated_token(query_token)
                request.user = jwt_auth.get_user(validated_token)
            except Exception:
                pass

        invoice = self.get_object()
        pdf_bytes = universal_pdf_generator.generate_tax_invoice_pdf(invoice)
        c_name = invoice.customer.name if invoice.customer else (getattr(invoice, 'client_name', '') or 'Customer')
        filename = format_dynamic_filename('tax_invoice', invoice.invoice_number, c_name)

        
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response


class CustomFormFieldViewSet(viewsets.ModelViewSet):
    serializer_class = CustomFormFieldSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        qs = CustomFormField.objects.all().order_by('order', 'id')
        form_type = self.request.query_params.get('form_type')
        if form_type:
            qs = qs.filter(form_type=form_type)
        return qs

    def perform_create(self, serializer):
        if not (self.request.user.is_staff or self.request.user.is_superuser or getattr(self.request.user, 'role', '') == 'Admin'):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied('Only administrators can configure custom form fields.')
        serializer.save()

    def perform_update(self, serializer):
        if not (self.request.user.is_staff or self.request.user.is_superuser or getattr(self.request.user, 'role', '') == 'Admin'):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied('Only administrators can modify custom form fields.')
        serializer.save()

    def perform_destroy(self, instance):
        if not (self.request.user.is_staff or self.request.user.is_superuser or getattr(self.request.user, 'role', '') == 'Admin'):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied('Only administrators can delete custom form fields.')
        super().perform_destroy(instance)



class MaterialCategoryViewSet(viewsets.ModelViewSet):
    serializer_class = MaterialCategorySerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None
    queryset = MaterialCategory.objects.all().order_by('name')


class MaterialViewSet(viewsets.ModelViewSet):
    serializer_class = MaterialSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        qs = Material.objects.all().select_related('category', 'created_by').order_by('category__name', 'name')
        cat_id = self.request.query_params.get('category')
        if cat_id:
            qs = qs.filter(category_id=cat_id)
        search = self.request.query_params.get('q')
        if search:
            qs = qs.filter(
                Q(name__icontains=search) |
                Q(measurements__icontains=search) |
                Q(category__name__icontains=search) |
                Q(notes__icontains=search)
            )
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class EstimationViewSet(viewsets.ModelViewSet):
    serializer_class = EstimationSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        qs = Estimation.objects.all().select_related('customer', 'created_by', 'converted_job').prefetch_related('items').order_by('-created_at')
        status_filter = self.request.query_params.get('status')
        if status_filter and status_filter != 'all':
            qs = qs.filter(status=status_filter)
        search = self.request.query_params.get('q')
        if search:
            qs = qs.filter(
                Q(title__icontains=search) |
                Q(estimate_number__icontains=search) |
                Q(client_name__icontains=search) |
                Q(customer__name__icontains=search)
            )
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=True, methods=['get'], url_path='client-pdf')
    def client_pdf(self, request, pk=None):
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        query_token = request.query_params.get('token')
        if query_token:
            from rest_framework_simplejwt.authentication import JWTAuthentication
            try:
                jwt_auth = JWTAuthentication()
                validated_token = jwt_auth.get_validated_token(query_token)
                request.user = jwt_auth.get_user(validated_token)
            except Exception:
                pass

        estimation = self.get_object()
        pdf_bytes = universal_pdf_generator.generate_client_estimation_checklist_pdf(estimation)
        filename = format_dynamic_filename('client_checklist', estimation.estimate_number, estimation.client_name or 'estimate')
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response

    @action(detail=True, methods=['get'], url_path='admin-pdf')
    def admin_pdf(self, request, pk=None):
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        query_token = request.query_params.get('token')
        if query_token:
            from rest_framework_simplejwt.authentication import JWTAuthentication
            try:
                jwt_auth = JWTAuthentication()
                validated_token = jwt_auth.get_validated_token(query_token)
                request.user = jwt_auth.get_user(validated_token)
            except Exception:
                pass

        estimation = self.get_object()
        pdf_bytes = universal_pdf_generator.generate_admin_estimation_pdf(estimation)
        filename = format_dynamic_filename('admin_estimate', estimation.estimate_number, estimation.client_name or 'estimate')
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response

    @action(detail=True, methods=['post'], url_path='convert-to-job')
    def convert_to_job(self, request, pk=None):
        estimation = self.get_object()

        if estimation.converted_job:
            return Response({
                'detail': f'Estimation {estimation.estimate_number} was already converted to Job Order {estimation.converted_job.order_id}.',
                'job_order_id': estimation.converted_job.id,
                'order_id': estimation.converted_job.order_id
            }, status=status.HTTP_400_BAD_REQUEST)

        from django.db import transaction
        with transaction.atomic():
            # Find or create customer (scoped if not admin)
            customer = estimation.customer
            if not customer:
                c_name = (estimation.client_name or '').strip() or 'Client'
                cust_qs = Customer.objects.all()
                customer = cust_qs.filter(name__iexact=c_name).first()
                if not customer:
                    customer = Customer.objects.create(name=c_name, created_by=request.user)
                estimation.customer = customer

            # Generate Job Order ID using true max sequence
            import re
            job_nums = []
            for j in JobOrder.objects.all():
                m = re.search(r'\d+', j.order_id or '')
                if m:
                    try:
                        job_nums.append(int(m.group()))
                    except ValueError:
                        pass
            new_num = max(job_nums) + 1 if job_nums else 1
            order_id = f"JOB{new_num:04d}"

            # Compute prior balance for customer
            prev_jobs_tot = JobOrder.objects.filter(customer=customer).aggregate(
                tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField())
            )['tot']
            prev_inv_tot = Invoice.objects.filter(customer=customer, job_order__isnull=True).aggregate(
                tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField())
            )['tot']
            prev_cn_tot = CreditNote.objects.filter(customer=customer).exclude(
                status__in=['Draft', 'Cancelled']
            ).aggregate(
                tot=Coalesce(Sum('total_amount'), Decimal('0'), output_field=DecimalField())
            )['tot']
            prev_pay_qs = CustomerPayment.objects.filter(customer=customer)
            prev_pay_in = prev_pay_qs.exclude(payment_type__in=['refund', 'credit_note']).aggregate(
                tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField())
            )['tot']
            prev_refunds = prev_pay_qs.filter(payment_type='refund').aggregate(
                tot=Coalesce(Sum('amount'), Decimal('0'), output_field=DecimalField())
            )['tot']
            prev_net_paid = max(Decimal('0'), prev_pay_in - prev_refunds)
            prev_net_billed = max(Decimal('0'), (prev_jobs_tot + prev_inv_tot) - prev_cn_tot)
            prior_balance = max(Decimal('0'), prev_net_billed - prev_net_paid)


            # Build detailed item breakdown description from EstimationItems
            items_summary = []
            for itm in estimation.items.all().order_by('sort_order', 'id'):
                items_summary.append(f"• {itm.description or 'Item'}: {itm.quantity} {itm.unit} @ {itm.unit_price} SAR = {itm.total_price} SAR")
            items_desc = "\nScope of Work / Bill of Quantities:\n" + "\n".join(items_summary) if items_summary else ""

            job_desc = f"Auto-converted from Estimation {estimation.estimate_number}.\n{estimation.notes or ''}".strip()
            if items_desc:
                job_desc += f"\n{items_desc}"

            job = JobOrder.objects.create(
                order_id=order_id,
                title=f"Quote Ref {estimation.estimate_number}: {estimation.title}",
                description=job_desc,
                customer=customer,
                status='In Progress',
                total_amount=estimation.total_price or Decimal('0.00'),
                prior_balance=prior_balance,
                quotation_number=estimation.estimate_number,
                created_by=request.user
            )

            estimation.converted_job = job
            estimation.status = 'Converted to Job'
            estimation.save()

            return Response({
                'success': True,
                'message': f'Estimation successfully converted to Job Order {job.order_id}',
                'job_order_id': job.id,
                'order_id': job.order_id
            }, status=status.HTTP_201_CREATED)



# -------------------------------------------------------------------------
# Quotation ViewSet
# -------------------------------------------------------------------------
class QuotationViewSet(viewsets.ModelViewSet):
    serializer_class = QuotationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = Quotation.objects.all().select_related(
            'customer', 'job_order', 'bank_account', 'converted_invoice', 'created_by'
        ).prefetch_related('items')
        user = self.request.user
        if not is_admin_user(user):
            qs = qs.filter(Q(created_by=user) | Q(customer__created_by=user))

        customer_id = self.request.query_params.get('customer')
        if customer_id:
            qs = qs.filter(customer_id=customer_id)

        status_filter = self.request.query_params.get('status')
        if status_filter and status_filter.lower() != 'all':
            qs = qs.filter(status__iexact=status_filter)

        start_date = self.request.query_params.get('start_date')
        end_date = self.request.query_params.get('end_date')
        if start_date:
            qs = qs.filter(quotation_date__gte=start_date)
        if end_date:
            qs = qs.filter(quotation_date__lte=end_date)

        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(
                Q(quotation_number__icontains=search) |
                Q(customer__name__icontains=search) |
                Q(reference_number__icontains=search) |
                Q(notes__icontains=search)
            )

        return qs.order_by('-quotation_date', '-created_at')

    def perform_create(self, serializer):
        user = self.request.user
        staff_name = user.get_full_name() or user.username
        serializer.save(created_by=user, created_by_staff=staff_name)

    @action(detail=False, methods=['get'], url_path='next-number')
    def next_number(self, request):
        year = datetime.datetime.now().year
        prefix = f"QT-{year}-"
        existing = Quotation.objects.filter(quotation_number__startswith=prefix)
        nums = []
        for q in existing:
            try:
                nums.append(int(q.quotation_number.split('-')[-1]))
            except (ValueError, IndexError):
                pass
        seq = max(nums) + 1 if nums else 1
        return Response({'next_number': f"{prefix}{seq:04d}"})

    @action(detail=True, methods=['get'], url_path='pdf')
    def pdf(self, request, pk=None):
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        from django.http import HttpResponse

        query_token = request.query_params.get('token')
        if query_token:
            from rest_framework_simplejwt.authentication import JWTAuthentication
            try:
                jwt_auth = JWTAuthentication()
                validated_token = jwt_auth.get_validated_token(query_token)
                request.user = jwt_auth.get_user(validated_token)
            except Exception:
                pass

        quotation = self.get_object()
        pdf_bytes = universal_pdf_generator.generate_quotation_pdf(quotation)
        c_name = quotation.customer.name if quotation.customer else (getattr(quotation, 'client_name', '') or 'Customer')
        filename = format_dynamic_filename('quotation', quotation.quotation_number, c_name)

        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response


    @action(detail=True, methods=['post'], url_path='convert-to-invoice')
    def convert_to_invoice(self, request, pk=None):
        from django.db import transaction
        with transaction.atomic():
            quotation = Quotation.objects.select_for_update().filter(pk=pk).first()
            if not quotation:
                return Response({'detail': 'Quotation not found'}, status=status.HTTP_404_NOT_FOUND)

            if quotation.converted_invoice:
                return Response({
                    'detail': f'Quotation already converted to Invoice {quotation.converted_invoice.invoice_number}',
                    'invoice_id': quotation.converted_invoice.id,
                    'invoice_number': quotation.converted_invoice.invoice_number
                }, status=status.HTTP_400_BAD_REQUEST)

            year = datetime.datetime.now().year
            prefix = f"INV-{year}-"
            existing_invs = Invoice.objects.filter(invoice_number__startswith=prefix)
            nums = []
            for inv in existing_invs:
                try:
                    nums.append(int(inv.invoice_number.split('-')[-1]))
                except (ValueError, IndexError):
                    pass
            seq = max(nums) + 1 if nums else 1
            inv_num = f"{prefix}{seq:04d}"

            today = timezone.now().date()
            terms_days = {'Due on Receipt': 0, 'Net 15': 15, 'Net 30': 30, 'Net 45': 45, 'Net 60': 60}.get(quotation.payment_terms, 0)
            calc_due_date = today + datetime.timedelta(days=terms_days)

            invoice = Invoice.objects.create(
                invoice_number=inv_num,
                customer=quotation.customer,
                job_order=quotation.job_order,
                invoice_date=today,
                due_date=calc_due_date,
                payment_terms=quotation.payment_terms or 'Due on Receipt',
                status='Draft',
                reference_number=quotation.reference_number or f"From {quotation.quotation_number}",
                customer_tax_number=quotation.customer_tax_number,
                billing_address=quotation.billing_address,
                subtotal=quotation.subtotal,

                discount_amount=quotation.discount_amount,
                tax_rate=quotation.tax_rate,
                tax_amount=quotation.tax_amount,
                total_amount=quotation.total_amount,
                bank_account=quotation.bank_account,
                notes=quotation.notes,
                terms_conditions=quotation.terms_conditions,
                created_by=request.user,
                created_by_staff=request.user.get_full_name() or request.user.username,
                custom_fields=quotation.custom_fields or {}
            )

            for q_item in quotation.items.all():
                InvoiceItem.objects.create(
                    invoice=invoice,
                    description=q_item.description,
                    quantity=q_item.quantity,
                    unit=q_item.unit,
                    unit_price=q_item.unit_price,
                    discount_rate=q_item.discount_rate,
                    tax_rate=q_item.tax_rate,
                    tax_amount=q_item.tax_amount,
                    total=q_item.total,
                    sort_order=q_item.sort_order
                )

            quotation.converted_invoice = invoice
            quotation.status = 'Converted to Invoice'
            quotation.save(update_fields=['converted_invoice', 'status'])

            return Response({
                'success': True,
                'message': f'Quotation successfully converted to Invoice {invoice.invoice_number}',
                'invoice_id': invoice.id,
                'invoice_number': invoice.invoice_number
            }, status=status.HTTP_201_CREATED)


# -------------------------------------------------------------------------
# Credit Note ViewSet
# -------------------------------------------------------------------------
class CreditNoteViewSet(viewsets.ModelViewSet):
    serializer_class = CreditNoteSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = CreditNote.objects.all().select_related(
            'customer', 'invoice', 'created_by'
        ).prefetch_related('items')
        user = self.request.user
        if not is_admin_user(user):
            qs = qs.filter(Q(created_by=user) | Q(customer__created_by=user))

        customer_id = self.request.query_params.get('customer')
        if customer_id:
            qs = qs.filter(customer_id=customer_id)

        status_filter = self.request.query_params.get('status')
        if status_filter and status_filter.lower() != 'all':
            qs = qs.filter(status__iexact=status_filter)

        reason_filter = self.request.query_params.get('reason')
        if reason_filter:
            qs = qs.filter(credit_reason=reason_filter)

        invoice_id = self.request.query_params.get('invoice')
        if invoice_id:
            qs = qs.filter(invoice_id=invoice_id)

        start_date = self.request.query_params.get('start_date')
        end_date = self.request.query_params.get('end_date')
        if start_date:
            qs = qs.filter(credit_note_date__gte=start_date)
        if end_date:
            qs = qs.filter(credit_note_date__lte=end_date)

        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(
                Q(credit_note_number__icontains=search) |
                Q(customer__name__icontains=search) |
                Q(reference_number__icontains=search) |
                Q(invoice__invoice_number__icontains=search) |
                Q(notes__icontains=search)
            )

        return qs.order_by('-credit_note_date', '-created_at')

    def perform_create(self, serializer):
        user = self.request.user
        staff_name = user.get_full_name() or user.username
        serializer.save(created_by=user, created_by_staff=staff_name)

    @action(detail=False, methods=['get'], url_path='next-number')
    def next_number(self, request):
        year = datetime.datetime.now().year
        prefix = f"CN-{year}-"
        existing = CreditNote.objects.filter(credit_note_number__startswith=prefix)
        nums = []
        for cn in existing:
            try:
                nums.append(int(cn.credit_note_number.split('-')[-1]))
            except (ValueError, IndexError):
                pass
        seq = max(nums) + 1 if nums else 1
        return Response({'next_number': f"{prefix}{seq:04d}"})

    @action(detail=True, methods=['get'], url_path='pdf')
    def pdf(self, request, pk=None):
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        from django.http import HttpResponse

        query_token = request.query_params.get('token')
        if query_token:
            from rest_framework_simplejwt.authentication import JWTAuthentication
            try:
                jwt_auth = JWTAuthentication()
                validated_token = jwt_auth.get_validated_token(query_token)
                request.user = jwt_auth.get_user(validated_token)
            except Exception:
                pass

        credit_note = self.get_object()
        pdf_bytes = universal_pdf_generator.generate_credit_note_pdf(credit_note)
        c_name = credit_note.customer.name if credit_note.customer else (getattr(credit_note, 'client_name', '') or 'Customer')
        filename = format_dynamic_filename('credit_note', credit_note.credit_note_number, c_name)

        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response



# -------------------------------------------------------------------------
# Delivery Note ViewSet
# -------------------------------------------------------------------------
class DeliveryNoteViewSet(viewsets.ModelViewSet):
    serializer_class = DeliveryNoteSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = DeliveryNote.objects.all().select_related(
            'customer', 'job_order', 'invoice', 'created_by'
        ).prefetch_related('items')
        user = self.request.user
        if not is_admin_user(user):
            qs = qs.filter(Q(created_by=user) | Q(customer__created_by=user))

        customer_id = self.request.query_params.get('customer')
        if customer_id:
            qs = qs.filter(customer_id=customer_id)

        status_filter = self.request.query_params.get('status')
        if status_filter and status_filter.lower() != 'all':
            qs = qs.filter(status__iexact=status_filter)

        job_order_id = self.request.query_params.get('job_order')
        if job_order_id:
            qs = qs.filter(job_order_id=job_order_id)

        invoice_id = self.request.query_params.get('invoice')
        if invoice_id:
            qs = qs.filter(invoice_id=invoice_id)

        start_date = self.request.query_params.get('start_date')
        end_date = self.request.query_params.get('end_date')
        if start_date:
            qs = qs.filter(delivery_date__gte=start_date)
        if end_date:
            qs = qs.filter(delivery_date__lte=end_date)

        search = self.request.query_params.get('search')
        if search:
            qs = qs.filter(
                Q(delivery_note_number__icontains=search) |
                Q(customer__name__icontains=search) |
                Q(driver_name__icontains=search) |
                Q(vehicle_number__icontains=search) |
                Q(receiver_name__icontains=search) |
                Q(tracking_number__icontains=search) |
                Q(customer_po_number__icontains=search) |
                Q(reference_number__icontains=search)
            )

        return qs.order_by('-delivery_date', '-created_at')

    def perform_create(self, serializer):
        user = self.request.user
        staff_name = user.get_full_name() or user.username
        from django.db import transaction
        with transaction.atomic():
            dn_number = serializer.validated_data.get('delivery_note_number')
            if not dn_number:
                year = datetime.datetime.now().year
                prefix = f"DN-{year}-"
                existing = DeliveryNote.objects.select_for_update().filter(delivery_note_number__startswith=prefix)
                nums = []
                for dn in existing:
                    try:
                        nums.append(int(dn.delivery_note_number.split('-')[-1]))
                    except (ValueError, IndexError):
                        pass
                seq = max(nums) + 1 if nums else 1
                serializer.validated_data['delivery_note_number'] = f"{prefix}{seq:04d}"
            serializer.save(created_by=user, created_by_staff=staff_name)


    @action(detail=False, methods=['get'], url_path='next-number')
    def next_number(self, request):
        year = datetime.datetime.now().year
        prefix = f"DN-{year}-"
        existing = DeliveryNote.objects.filter(delivery_note_number__startswith=prefix)
        nums = []
        for dn in existing:
            try:
                nums.append(int(dn.delivery_note_number.split('-')[-1]))
            except (ValueError, IndexError):
                pass
        seq = max(nums) + 1 if nums else 1
        return Response({'next_number': f"{prefix}{seq:04d}"})


    @action(detail=True, methods=['get'], url_path='pdf')
    def pdf(self, request, pk=None):
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        from django.http import HttpResponse

        query_token = request.query_params.get('token')
        if query_token:
            from rest_framework_simplejwt.authentication import JWTAuthentication
            try:
                jwt_auth = JWTAuthentication()
                validated_token = jwt_auth.get_validated_token(query_token)
                request.user = jwt_auth.get_user(validated_token)
            except Exception:
                pass

        delivery_note = self.get_object()
        pdf_bytes = universal_pdf_generator.generate_delivery_note_pdf(delivery_note)
        c_name = delivery_note.customer.name if delivery_note.customer else (getattr(delivery_note, 'receiver_name', '') or 'Customer')
        filename = format_dynamic_filename('delivery_note', delivery_note.delivery_note_number, c_name)

        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response



class NotificationViewSet(viewsets.ModelViewSet):
    """
    Provides per-user notifications.
    GET  /api/notifications/                    — list my notifications
    POST /api/notifications/{id}/mark_read/     — mark one as read
    POST /api/notifications/mark_all_read/      — mark all as read
    """
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'patch', 'head', 'options']

    def get_queryset(self):
        qs = Notification.objects.filter(recipient=self.request.user).select_related('actor', 'recipient').order_by('-created_at')
        unread_only = self.request.query_params.get('unread_only')
        if unread_only == 'true':
            qs = qs.filter(is_read=False)
        return qs

    def list(self, request, *args, **kwargs):
        if request.query_params.get('nopage') == 'true' or request.query_params.get('unread_only') == 'true':
            queryset = self.filter_queryset(self.get_queryset())
            serializer = self.get_serializer(queryset, many=True)
            return Response(serializer.data)
        return super().list(request, *args, **kwargs)

    @action(detail=False, methods=['get'], url_path='unread-count')
    def unread_count(self, request):
        cnt = Notification.objects.filter(recipient=request.user, is_read=False).count()
        return Response({'unread_count': cnt})

    @action(detail=True, methods=['post'], url_path='mark_read')
    def mark_read(self, request, pk=None):
        notification = self.get_object()
        notification.is_read = True
        notification.save(update_fields=['is_read'])
        return Response({'detail': 'Marked as read.'})

    @action(detail=False, methods=['post'], url_path='mark_all_read')
    def mark_all_read(self, request):
        Notification.objects.filter(recipient=request.user, is_read=False).update(is_read=True)
        return Response({'detail': 'All notifications marked as read.'})



class RecycleBinViewSet(viewsets.ModelViewSet):
    """
    Recycle Bin for deleted records across ERP, Accounting, and Cashbook modules.
    - Admin: sees all items across users and modules, can restore and permanently purge.
    - Non-admin: sees only items they deleted (deleted_by == request.user), within modules they have access to. Can restore own items; cannot purge (admin-only).
    - Items with deleted_by = NULL are visible to admins only.
    - Module scoping: erp, accounting, cashbook, other (admin-only). Unknown modules return 400.
    """
    serializer_class = RecycleBinItemSerializer
    permission_classes = [IsAuthenticated]
    http_method_names = ['get', 'post', 'delete', 'head', 'options']

    def get_queryset(self):
        from rest_framework import exceptions
        from .recycle_bin import (
            ENTITY_MODULE_MAP, VALID_MODULES,
            get_entity_types_for_module, get_modules_for_entity_type
        )

        user = self.request.user
        is_admin = is_admin_user(user)

        qs = RecycleBinItem.objects.all().select_related('deleted_by', 'restored_by')

        module = self.request.query_params.get('module')
        if module:
            module = module.strip().lower()
            if module not in VALID_MODULES:
                raise exceptions.ValidationError({'detail': f'Unknown module "{module}". Valid modules are: erp, accounting, cashbook, other.'})
            if module == 'other' and not is_admin:
                raise exceptions.PermissionDenied('Only administrators can view unmapped/other recycle bin items.')
            if not is_admin and not has_module_access(user, module):
                raise exceptions.PermissionDenied(f'You do not have access to the {module} module.')

        # Role scoping
        if not is_admin:
            # Non-admin sees ONLY items they deleted (items with deleted_by=NULL are admin-only)
            qs = qs.filter(deleted_by=user)
            # Default module for non-admin if none provided
            if not module:
                for candidate in ['cashbook', 'accounting', 'erp']:
                    if has_module_access(user, candidate):
                        module = candidate
                        break
                if not module:
                    raise exceptions.PermissionDenied('You do not have access to any modules in the Recycle Bin.')

            entity_types = get_entity_types_for_module(module)
            qs = qs.filter(entity_type__in=entity_types)
        else:
            # Admin sees all items; if module filter is provided, filter by that module
            if module in ['erp', 'accounting', 'cashbook']:
                entity_types = get_entity_types_for_module(module)
                qs = qs.filter(entity_type__in=entity_types)
            elif module == 'other':
                all_mapped = [t for t, mods in ENTITY_MODULE_MAP.items() if any(m in {'erp', 'accounting', 'cashbook'} for m in mods)]
                qs = qs.filter(Q(entity_type='other') | ~Q(entity_type__in=all_mapped))

        # Filter by entity type (sub-filter)
        entity_type = self.request.query_params.get('entity_type')
        if entity_type and entity_type.lower() != 'all':
            if ',' in entity_type:
                qs = qs.filter(entity_type__in=[t.strip() for t in entity_type.split(',') if t.strip()])
            else:
                qs = qs.filter(entity_type=entity_type)

        # Filter by restored status
        status_filter = self.request.query_params.get('status', 'active')
        if status_filter == 'active':
            qs = qs.filter(is_restored=False)
        elif status_filter == 'restored':
            qs = qs.filter(is_restored=True)

        # Search query
        search = self.request.query_params.get('search') or self.request.query_params.get('q')
        if search:
            qs = qs.filter(
                Q(item_name__icontains=search) |
                Q(item_summary__icontains=search) |
                Q(deleted_by_name__icontains=search) |
                Q(entity_type__icontains=search)
            )

        return qs.order_by('-deleted_at')

    def destroy(self, request, *args, **kwargs):
        """
        Permanently purge an item from the Recycle Bin. Admin only.
        """
        # get_object() ensures a non-admin gets 404 for an out-of-scope item instead of leaking existence
        bin_item = self.get_object()
        if not is_admin_user(request.user):
            return Response(
                {'detail': 'Only administrators can permanently purge items from the Recycle Bin.'},
                status=status.HTTP_403_FORBIDDEN
            )
        item_name = bin_item.item_name
        bin_item.delete()
        return Response(
            {'success': True, 'message': f'"{item_name}" has been permanently purged.'},
            status=status.HTTP_200_OK
        )

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, pk=None):
        """
        Restore an item from the Recycle Bin back into its respective model.
        Admin can restore any item. Non-admin can restore only their own items.
        """
        bin_item = self.get_object()
        if not is_admin_user(request.user):
            if bin_item.deleted_by_id != request.user.id:
                return Response({'detail': 'You can only restore items you deleted.'}, status=status.HTTP_403_FORBIDDEN)
            from .recycle_bin import get_modules_for_entity_type
            item_modules = get_modules_for_entity_type(bin_item.entity_type)
            if not any(has_module_access(request.user, m) for m in item_modules):
                return Response({'detail': 'You do not have access to restore this item.'}, status=status.HTTP_403_FORBIDDEN)

        from .recycle_bin import restore_recycle_bin_item
        success, message = restore_recycle_bin_item(bin_item, user=request.user)
        if success:
            return Response({'success': True, 'message': message})
        else:
            return Response({'success': False, 'detail': message}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=['get'], url_path='stats')
    def stats(self, request):
        """
        Returns scoped count breakdown by module and entity type.
        """
        from .recycle_bin import (
            ENTITY_MODULE_MAP, VALID_MODULES,
            get_entity_types_for_module
        )

        user = request.user
        is_admin = is_admin_user(user)

        requested_module = request.query_params.get('module')
        if requested_module:
            requested_module = requested_module.strip().lower()
            if requested_module not in VALID_MODULES:
                return Response({'detail': f'Unknown module "{requested_module}". Valid modules are: erp, accounting, cashbook, other.'}, status=status.HTTP_400_BAD_REQUEST)
            if requested_module == 'other' and not is_admin:
                return Response({'detail': 'Only administrators can access unmapped/other recycle bin stats.'}, status=status.HTTP_403_FORBIDDEN)
            if not is_admin and not has_module_access(user, requested_module):
                return Response({'detail': f'You do not have access to the {requested_module} module.'}, status=status.HTTP_403_FORBIDDEN)

        base_qs = RecycleBinItem.objects.all()
        if not is_admin:
            base_qs = base_qs.filter(deleted_by=user)

        def calc_module_stats(types, is_other=False):
            if is_other:
                all_mapped = [t for t, mods in ENTITY_MODULE_MAP.items() if any(m in {'erp', 'accounting', 'cashbook'} for m in mods)]
                mqs = base_qs.filter(Q(entity_type='other') | ~Q(entity_type__in=all_mapped))
            else:
                mqs = base_qs.filter(entity_type__in=types)

            act = mqs.filter(is_restored=False).count()
            res = mqs.filter(is_restored=True).count()
            counts = {}
            for r in mqs.filter(is_restored=False).values('entity_type').annotate(count=Count('id')):
                counts[r['entity_type']] = r['count']
            return {
                'total_active': act,
                'total_restored': res,
                'by_type': counts
            }

        # Build per-module scoped counts
        data = {}
        for mod in ['cashbook', 'accounting', 'erp']:
            if is_admin or has_module_access(user, mod):
                data[mod] = calc_module_stats(get_entity_types_for_module(mod))
            else:
                data[mod] = {'total_active': 0, 'total_restored': 0, 'by_type': {}}

        if is_admin:
            data['other'] = calc_module_stats([], is_other=True)

        # For backwards-compatibility and active screen consumption
        active_scope = requested_module or 'cashbook'
        if active_scope in data:
            data['total_active'] = data[active_scope]['total_active']
            data['total_restored'] = data[active_scope]['total_restored']
            data['by_type'] = data[active_scope]['by_type']
        elif is_admin and not requested_module:
            data['total_active'] = base_qs.filter(is_restored=False).count()
            data['total_restored'] = base_qs.filter(is_restored=True).count()
            counts = {}
            for r in base_qs.filter(is_restored=False).values('entity_type').annotate(count=Count('id')):
                counts[r['entity_type']] = r['count']
            data['by_type'] = counts

        return Response(data)


class PendingJobOrderViewSet(viewsets.ModelViewSet):
    """
    CRUD and status management for rough Pending Job Order entries created from Cash In or Quick Log.
    """
    queryset = PendingJobOrder.objects.all().select_related('customer', 'vendor', 'created_by', 'cashbook_entry', 'converted_job')
    serializer_class = PendingJobOrderSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = super().get_queryset()
        status_filter = self.request.query_params.get('status')
        if status_filter and status_filter != 'all':
            qs = qs.filter(status=status_filter)
        customer_id = self.request.query_params.get('customer')
        if customer_id and customer_id != 'all':
            qs = qs.filter(customer_id=customer_id)
        vendor_id = self.request.query_params.get('vendor')
        if vendor_id and vendor_id != 'all':
            qs = qs.filter(vendor_id=vendor_id)
        search_query = self.request.query_params.get('search')
        if search_query:
            qs = qs.filter(
                Q(title__icontains=search_query) |
                Q(description__icontains=search_query) |
                Q(customer__name__icontains=search_query) |
                Q(vendor__name__icontains=search_query)
            )
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=False, methods=['get'], url_path='pending-count')
    def pending_count(self, request):
        count = PendingJobOrder.objects.filter(status='pending').count()
        return Response({'pending_count': count})

    @action(detail=True, methods=['post'], url_path='convert')
    def convert_to_job(self, request, pk=None):
        pending_obj = self.get_object()
        job_order_id = request.data.get('job_order_id')
        if not job_order_id:
            return Response({'error': 'job_order_id is required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            job = JobOrder.objects.get(id=job_order_id)
        except JobOrder.DoesNotExist:
            return Response({'error': 'JobOrder not found'}, status=status.HTTP_404_NOT_FOUND)

        pending_obj.converted_job = job
        pending_obj.status = 'converted'
        pending_obj.save(update_fields=['converted_job', 'status'])

        # If there's a linked cashbook entry, link it to the newly created job
        if pending_obj.cashbook_entry:
            cb_entry = pending_obj.cashbook_entry
            cb_entry.job_order = job
            cb_entry.save(update_fields=['job_order'])
            if cb_entry.customer_payment:
                cp = cb_entry.customer_payment
                cp.job_order = job
                cp.save(update_fields=['job_order'])
            if cb_entry.vendor_payment:
                vp = cb_entry.vendor_payment
                vp.job_order = job
                vp.save(update_fields=['job_order'])

        return Response(self.get_serializer(pending_obj).data)


class SalespersonViewSet(viewsets.ModelViewSet):
    queryset = Salesperson.objects.all().prefetch_related(
        'customers', 'enquiries', 'job_orders', 'job_orders__customer_payments'
    ).order_by('name')
    serializer_class = SalespersonSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = super().get_queryset()
        active_only = self.request.query_params.get('active_only')
        if active_only == 'true':
            qs = qs.filter(is_active=True)
        search = self.request.query_params.get('search')
        if search:
            search = search.strip()
            qs = qs.filter(Q(name__icontains=search) | Q(phone__icontains=search) | Q(email__icontains=search))
        return qs

    @action(detail=False, methods=['get'], url_path='summary')
    def summary(self, request):
        qs = self.filter_queryset(self.get_queryset())
        ser_data = self.get_serializer(qs, many=True).data
        total_salespersons = len(ser_data)
        active_count = sum(1 for s in ser_data if s.get('is_active', True))
        total_sales = sum(float(s.get('total_sales') or 0) for s in ser_data)
        total_collected = sum(float(s.get('paid_amount') or 0) for s in ser_data)
        total_pending = sum(float(s.get('pending_balance') or 0) for s in ser_data)
        total_commission = sum(float(s.get('commission_earned') or 0) for s in ser_data)
        total_deals = sum(int(s.get('job_orders_count') or 0) for s in ser_data)

        return Response({
            'total_salesmen': total_salespersons,
            'active_salesmen': active_count,
            'total_deals': total_deals,
            'total_sales': round(total_sales, 2),
            'total_collected': round(total_collected, 2),
            'total_pending': round(total_pending, 2),
            'total_commission': round(total_commission, 2),
        })

    @action(detail=True, methods=['get'], url_path='statement')
    def statement(self, request, pk=None):
        sp = self.get_object()
        ser = self.get_serializer(sp).data
        jobs = sp.job_orders.exclude(status='Cancelled').order_by('-created_at')
        job_data = []
        for j in jobs:
            paid = sum(float(p.amount or 0) for p in j.customer_payments.all())
            tot = float(j.total_amount or 0)
            job_data.append({
                'id': j.id,
                'order_id': j.order_id,
                'title': j.title,
                'customer_name': getattr(j.customer, 'name', '') or '',
                'customer_company': getattr(j.customer, 'company_name', '') or '',
                'total_amount': tot,
                'paid_amount': paid,
                'balance_due': max(0.0, tot - paid),
                'status': j.status,
                'created_at': j.created_at,
            })
        enquiries = sp.enquiries.all().order_by('-created_at')[:30]
        enq_data = [{
            'id': e.id,
            'title': e.title,
            'customer_name': getattr(e.customer, 'name', '') or e.customer_name or '',
            'status': e.status,
            'estimated_value': float(e.estimated_value or 0),
            'created_at': e.created_at,
        } for e in enquiries]

        linked_customers = sp.customers.all().order_by('name')
        cust_data = [{
            'id': c.id,
            'name': c.name,
            'company_name': c.company_name,
            'phone': c.phone,
            'email': c.email,
        } for c in linked_customers]

        return Response({
            'salesperson': ser,
            'customers': cust_data,
            'job_orders': job_data,
            'enquiries': enq_data,
        })


class EnquiryViewSet(viewsets.ModelViewSet):
    queryset = Enquiry.objects.all().select_related('customer', 'salesperson', 'created_by', 'assigned_to', 'converted_job_order', 'converted_quotation').prefetch_related('follow_ups')
    serializer_class = EnquirySerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = super().get_queryset()
        qp = self.request.query_params
        
        status_filter = qp.get('status')
        if status_filter:
            if status_filter == 'active':
                qs = qs.filter(status__in=['enquiry', 'quotation_pending', 'quotation_sent', 'under_followup'])
            elif status_filter in ['completed', 'converted']:
                qs = qs.filter(status='converted')
            elif status_filter in ['cancelled', 'lost']:
                qs = qs.filter(status='cancelled')
            else:
                qs = qs.filter(status=status_filter)

        channel = qp.get('channel')
        if channel and channel != 'all':
            qs = qs.filter(channel=channel)

        salesperson_id = qp.get('salesperson')
        if salesperson_id and salesperson_id != 'all':
            qs = qs.filter(salesperson_id=salesperson_id)

        outcome = qp.get('outcome')
        if outcome and outcome != 'all':
            latest_follow_up_outcome = EnquiryFollowUp.objects.filter(
                enquiry=OuterRef('pk')
            ).order_by('-id').values('outcome')[:1]
            qs = qs.annotate(latest_outcome=Subquery(latest_follow_up_outcome))
            if outcome == 'no_calls':
                qs = qs.filter(latest_outcome__isnull=True)
            else:
                qs = qs.filter(latest_outcome=outcome)

        follow_up_filter = qp.get('follow_up')
        today = timezone.localdate()
        if follow_up_filter == 'due_today':
            qs = qs.filter(status__in=['enquiry', 'quotation_pending', 'quotation_sent', 'under_followup'], next_follow_up_date=today)
        elif follow_up_filter == 'overdue':
            qs = qs.filter(status__in=['enquiry', 'quotation_pending', 'quotation_sent', 'under_followup'], next_follow_up_date__lt=today)
        elif follow_up_filter == 'pending':
            qs = qs.filter(status__in=['enquiry', 'quotation_pending', 'quotation_sent', 'under_followup'])

        search = qp.get('search')
        if search:
            search = search.strip()
            qs = qs.filter(
                Q(enquiry_number__icontains=search) |
                Q(customer_name__icontains=search) |
                Q(customer__name__icontains=search) |
                Q(salesperson__name__icontains=search) |
                Q(salesperson_name__icontains=search) |
                Q(phone__icontains=search) |
                Q(title__icontains=search) |
                Q(description__icontains=search)
            )

        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user if self.request.user.is_authenticated else None)

    @action(detail=False, methods=['get'])
    def metrics(self, request):
        today = timezone.localdate()
        all_qs = Enquiry.objects.all()
        active_count = all_qs.filter(status__in=['enquiry', 'quotation_pending', 'quotation_sent', 'under_followup']).count()
        due_today_count = all_qs.filter(
            status__in=['enquiry', 'quotation_pending', 'quotation_sent', 'under_followup'],
            next_follow_up_date=today
        ).count()
        overdue_count = all_qs.filter(
            status__in=['enquiry', 'quotation_pending', 'quotation_sent', 'under_followup'],
            next_follow_up_date__lt=today
        ).count()
        converted_count = all_qs.filter(status='converted').count()
        cancelled_count = all_qs.filter(status='cancelled').count()
        total_closed = converted_count + cancelled_count
        conversion_rate = round((converted_count / total_closed * 100), 1) if total_closed > 0 else 0.0

        return Response({
            'active_count': active_count,
            'due_today_count': due_today_count,
            'overdue_count': overdue_count,
            'converted_count': converted_count,
            'cancelled_count': cancelled_count,
            'conversion_rate': conversion_rate,
        })

    @action(detail=True, methods=['post'], url_path='log-follow-up')
    def log_follow_up(self, request, pk=None):
        enquiry = self.get_object()
        data = request.data
        contact_mode = data.get('contact_mode', 'phone_call')
        outcome = data.get('outcome', 'interested')
        notes = data.get('notes', '')
        next_follow_up_date = data.get('next_follow_up_date') or None

        current_count = enquiry.follow_up_count + 1
        EnquiryFollowUp.objects.create(
            enquiry=enquiry,
            follow_up_number=current_count,
            contact_mode=contact_mode,
            outcome=outcome,
            notes=notes,
            next_follow_up_date=next_follow_up_date,
            created_by=request.user if request.user.is_authenticated else None
        )

        enquiry.follow_up_count = current_count
        enquiry.last_follow_up_date = timezone.localdate()
        if next_follow_up_date:
            enquiry.next_follow_up_date = next_follow_up_date
        
        # Status progression based on outcome
        if outcome == 'ready_to_close':
            enquiry.status = 'converted'
            enquiry.converted_at = timezone.now()
        elif outcome == 'not_interested':
            enquiry.status = 'cancelled'
            enquiry.cancellation_reason = data.get('cancellation_reason', 'other')
            enquiry.cancellation_notes = notes
        elif outcome == 'quotation_requested':
            enquiry.status = 'quotation_pending'
        else:
            if enquiry.status in ['enquiry', 'quotation_pending', 'quotation_sent']:
                enquiry.status = 'under_followup'

        enquiry.save()
        return Response(EnquirySerializer(enquiry).data)

    @action(detail=True, methods=['post'], url_path='mark-converted')
    def mark_converted(self, request, pk=None):
        enquiry = self.get_object()
        enquiry.status = 'converted'
        enquiry.converted_at = timezone.now()
        job_order_id = request.data.get('job_order_id')
        if job_order_id:
            try:
                enquiry.converted_job_order = JobOrder.objects.get(id=job_order_id)
            except JobOrder.DoesNotExist:
                pass
        quotation_id = request.data.get('quotation_id')
        if quotation_id:
            try:
                enquiry.converted_quotation = Quotation.objects.get(id=quotation_id)
            except Quotation.DoesNotExist:
                pass
        enquiry.save()
        return Response(EnquirySerializer(enquiry).data)

    @action(detail=True, methods=['post'], url_path='mark-cancelled')
    def mark_cancelled(self, request, pk=None):
        enquiry = self.get_object()
        enquiry.status = 'cancelled'
        enquiry.cancellation_reason = request.data.get('cancellation_reason', 'other')
        enquiry.cancellation_notes = request.data.get('cancellation_notes', '')
        enquiry.save()
        return Response(EnquirySerializer(enquiry).data)

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, pk=None):
        enquiry = self.get_object()
        enquiry.status = 'enquiry'
        enquiry.cancellation_reason = ''
        enquiry.cancellation_notes = ''
        enquiry.save()
        return Response(EnquirySerializer(enquiry).data)

    @action(detail=True, methods=['get'], url_path='pdf')
    def pdf(self, request, pk=None):
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename
        from django.http import HttpResponse

        query_token = request.query_params.get('token')
        if query_token:
            from rest_framework_simplejwt.authentication import JWTAuthentication
            try:
                jwt_auth = JWTAuthentication()
                validated_token = jwt_auth.get_validated_token(query_token)
                request.user = jwt_auth.get_user(validated_token)
            except Exception:
                pass

        enquiry = self.get_object()
        pdf_bytes = universal_pdf_generator.generate_enquiry_pdf(enquiry)
        c_name = enquiry.customer.name if enquiry.customer else (enquiry.customer_name or 'Prospect')
        filename = format_dynamic_filename('enquiry', enquiry.enquiry_number, c_name)

        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response


class LabourPriceQuoteViewSet(viewsets.ModelViewSet):
    serializer_class = LabourPriceQuoteSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = LabourPriceQuote.objects.all().select_related('created_by', 'job_order')
        sector = self.request.query_params.get('sector')
        if sector and sector != 'all':
            queryset = queryset.filter(sector=sector)
        worker = self.request.query_params.get('worker')
        if worker and worker != 'all':
            queryset = queryset.filter(labourer_name=worker)
        search = self.request.query_params.get('search', '').strip()
        if search:
            queryset = queryset.filter(
                Q(labourer_name__icontains=search) |
                Q(phone__icontains=search) |
                Q(sector__icontains=search) |
                Q(notes__icontains=search) |
                Q(job_order__title__icontains=search) |
                Q(job_order__order_id__icontains=search)
            )
        return queryset

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class VendorPriceQuoteViewSet(viewsets.ModelViewSet):
    serializer_class = VendorPriceQuoteSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = VendorPriceQuote.objects.all().select_related('created_by', 'vendor')
        vendor_id = self.request.query_params.get('vendor')
        if vendor_id and vendor_id != 'all':
            queryset = queryset.filter(vendor_id=vendor_id)
        category = self.request.query_params.get('category')
        if category and category != 'all':
            queryset = queryset.filter(category_name=category)
        material = self.request.query_params.get('material')
        if material and material != 'all':
            queryset = queryset.filter(material_name=material)
        search = self.request.query_params.get('search', '').strip()
        if search:
            queryset = queryset.filter(
                Q(material_name__icontains=search) |
                Q(vendor_name__icontains=search) |
                Q(category_name__icontains=search) |
                Q(notes__icontains=search) |
                Q(job_order__icontains=search)
            )
        return queryset

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class CustomerWorkRecordViewSet(viewsets.ModelViewSet):
    serializer_class = CustomerWorkRecordSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = CustomerWorkRecord.objects.all().select_related('created_by', 'customer')
        customer_id = self.request.query_params.get('customer')
        if customer_id and customer_id != 'all':
            queryset = queryset.filter(customer_id=customer_id)
        category = self.request.query_params.get('category')
        if category and category != 'all':
            queryset = queryset.filter(work_category=category)
        search = self.request.query_params.get('search', '').strip()
        if search:
            queryset = queryset.filter(
                Q(customer_name__icontains=search) |
                Q(work__icontains=search) |
                Q(work_category__icontains=search) |
                Q(notes__icontains=search) |
                Q(customer__name__icontains=search) |
                Q(customer__company_name__icontains=search)
            )
        return queryset

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)


class CashbookExportTablePdfView(views.APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        import logging
        from django.http import HttpResponse
        from rest_framework.response import Response
        from rest_framework import status
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename

        logger = logging.getLogger(__name__)

        data = request.data or {}
        title = data.get('title') or 'Cashbook Report'
        columns = data.get('columns') or []
        rows = data.get('rows') or []
        kpis = data.get('kpis')
        ref_number = data.get('ref_number')
        period_text = data.get('period_text')
        totals = data.get('totals')
        prefix = data.get('filename_prefix') or 'cashbook_report'
        orientation = data.get('orientation') or 'portrait'

        try:
            pdf_bytes = universal_pdf_generator.generate_universal_table_pdf(
                title=title,
                columns=columns,
                rows=rows,
                kpis=kpis,
                ref_number=ref_number,
                period_text=period_text,
                totals=totals,
                filename_prefix=prefix,
                orientation=orientation
            )

            filename = format_dynamic_filename(prefix, title, datetime.datetime.now().strftime('%Y%m%d'))
            response = HttpResponse(pdf_bytes, content_type='application/pdf')
            response['Content-Disposition'] = f'inline; filename="{filename}"'
            return response
        except Exception as e:
            logger.exception("Failed to generate cashbook table export PDF: %s", e)
            return Response({
                'error': str(e),
                'detail': f"PDF Generation Error in '{title}': {str(e)}"
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class CashbookVoucherPdfView(views.APIView):
    permission_classes = [IsAuthenticated]

    def _enrich_from_entry(self, user, voucher_data):
        entry_id = voucher_data.get('entryId') or voucher_data.get('entry_id')
        if not entry_id or not str(entry_id).isdigit():
            return voucher_data

        entry = CashBookEntry.objects.select_related(
            'customer', 'vendor', 'job_order', 'job_order__customer',
            'bank_account', 'petty_cash_account', 'customer_payment',
            'customer_payment__invoice', 'vendor_payment', 'expense', 'labour'
        ).filter(id=int(entry_id)).first()
        if not entry:
            return voucher_data

        if not is_admin_user(user) and entry.created_by_id != user.id and entry.staff_user_id != user.id:
            if not (entry.petty_cash_account and (entry.petty_cash_account.owner_id == user.id or entry.petty_cash_account.primary_user_id == user.id)):
                return voucher_data

        enriched = dict(voucher_data)
        amt = float(entry.amount or 0)
        is_in = (entry.entry_type == 'in')
        cat_low = (entry.category or '').strip().lower()
        dtype_low = (entry.debit_type or '').strip().lower()
        is_transfer = (dtype_low == 'transfer' or cat_low == 'transfer')

        enriched.setdefault('entryType', entry.entry_type)
        enriched.setdefault('amount', amt)
        enriched.setdefault('date', str(entry.date))
        enriched.setdefault('category', entry.category or 'General')
        enriched.setdefault('paymentMode', entry.payment_mode or ('Bank Transfer' if entry.bank_account_id else 'Petty Cash'))
        enriched.setdefault('referenceNo', entry.reference_number or f"TX-{entry.id}")
        enriched.setdefault('description', entry.remark or f"{entry.category or 'Cashbook'} transaction")

        if entry.job_order:
            jo = entry.job_order
            oid = (jo.order_id or f"JOB{jo.id:04d}").strip()
            cname = jo.customer.name if jo.customer else ''
            jo_str = f"{oid} · {jo.title}" + (f" ({cname})" if cname else "")
            enriched['jobOrder'] = jo_str
            if not enriched.get('invoiceNumber') and jo.invoice_number:
                enriched['invoiceNumber'] = jo.invoice_number

        if entry.customer_payment and entry.customer_payment.invoice and not enriched.get('invoiceNumber'):
            enriched['invoiceNumber'] = entry.customer_payment.invoice.invoice_number

        # Context pill badge
        if not enriched.get('badgeLabel'):
            if is_transfer:
                enriched['badgeLabel'] = 'Internal transfer'
            elif is_in:
                if entry.customer_payment and entry.customer_payment.payment_type == 'advance':
                    enriched['badgeLabel'] = 'Advance receipt'
                elif entry.job_order:
                    enriched['badgeLabel'] = 'Job payment'
                elif entry.customer:
                    enriched['badgeLabel'] = 'Collecting old balance'
                else:
                    enriched['badgeLabel'] = 'Receipt'
            else:
                if dtype_low == 'vendor' or entry.vendor_id:
                    enriched['badgeLabel'] = 'Vendor payment'
                elif dtype_low == 'labour' or entry.labour_id:
                    enriched['badgeLabel'] = 'Labour wages'
                elif dtype_low == 'salary' or entry.salary_payment_id:
                    enriched['badgeLabel'] = 'Salary payout'
                elif dtype_low == 'customer':
                    enriched['badgeLabel'] = 'Customer refund'
                else:
                    enriched['badgeLabel'] = 'Company expense'

        # Party balance summary card (Customer or Vendor)
        if not enriched.get('partyBalance') and not is_transfer:
            cust_obj = entry.customer or (entry.customer_payment.customer if entry.customer_payment else None) or (entry.job_order.customer if entry.job_order else None)
            if cust_obj:
                jobs_tot = JobOrder.objects.filter(customer=cust_obj).exclude(status='Cancelled').aggregate(
                    tot=Coalesce(Sum('total_amount'), Decimal('0.00'), output_field=DecimalField())
                )['tot']
                inv_tot = Invoice.objects.filter(customer=cust_obj, job_order__isnull=True).aggregate(
                    tot=Coalesce(Sum('total_amount'), Decimal('0.00'), output_field=DecimalField())
                )['tot']
                cn_tot = CreditNote.objects.filter(customer=cust_obj).exclude(status__in=['Draft', 'Cancelled']).aggregate(
                    tot=Coalesce(Sum('total_amount'), Decimal('0.00'), output_field=DecimalField())
                )['tot']
                paid_in = CustomerPayment.objects.filter(customer=cust_obj).exclude(payment_type__in=['refund', 'credit_note']).aggregate(
                    tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField())
                )['tot']
                refunds = CustomerPayment.objects.filter(customer=cust_obj, payment_type='refund').aggregate(
                    tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField())
                )['tot']
                after_bal = float((jobs_tot + inv_tot - cn_tot) - (paid_in - refunds))
                if is_in:
                    invoiced_now = 0.0
                    prev_bal = after_bal + amt
                    enriched['partyBalance'] = {
                        'entityType': 'customer',
                        'title': f"CUSTOMER BALANCE · {cust_obj.name}",
                        'previousBalance': prev_bal,
                        'invoicedNow': invoiced_now,
                        'paidNow': amt,
                        'afterBalance': max(0.0, after_bal),
                        'dueLabel': 'Customer still owes' if after_bal > 0.01 else 'Account settled',
                    }
            elif entry.vendor:
                v_obj = entry.vendor
                billed_exp = Expense.objects.filter(vendor=v_obj).aggregate(
                    tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField())
                )['tot']
                billed_lab = Labour.objects.filter(vendor=v_obj).aggregate(
                    tot=Coalesce(Sum('payment_amount'), Decimal('0.00'), output_field=DecimalField())
                )['tot']
                paid_ven = VendorPayment.objects.filter(vendor=v_obj).aggregate(
                    tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField())
                )['tot']
                billed_now = float(entry.expense.amount) if (entry.expense and entry.expense.amount) else 0.0
                after_bal = float((billed_exp + billed_lab) - paid_ven)
                prev_bal = after_bal + amt - billed_now
                enriched['partyBalance'] = {
                    'entityType': 'vendor',
                    'title': f"VENDOR BALANCE · {v_obj.name}",
                    'previousBalance': prev_bal,
                    'invoicedNow': billed_now,
                    'paidNow': amt,
                    'afterBalance': max(0.0, after_bal),
                    'dueLabel': 'Vendor balance due' if after_bal > 0.01 else 'Vendor settled',
                }

        # Account balance card (Bank or Petty Cash before/after)
        if not enriched.get('accountBalance'):
            def _subsequent_q(e):
                if e.date is None:
                    return Q(id__gt=e.id)
                if e.time is None:
                    return Q(date__gt=e.date) | Q(date=e.date, id__gt=e.id)
                return (
                    Q(date__gt=e.date) |
                    Q(date=e.date, time__gt=e.time) |
                    Q(date=e.date, time=e.time, id__gt=e.id) |
                    Q(date=e.date, time__isnull=True, id__gt=e.id)
                )

            def _build_acc_card(acc_filter, title, cur_bal, only_approved_in=False):
                subsequent = (
                    CashBookEntry.objects.filter(**acc_filter)
                    .exclude(approval_status='rejected')
                    .filter(_subsequent_q(entry))
                )
                in_q = subsequent.filter(entry_type='in', **({'approval_status': 'approved'} if only_approved_in else {}))
                later_in = in_q.aggregate(tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField()))['tot']
                later_out = subsequent.filter(entry_type='out').aggregate(tot=Coalesce(Sum('amount'), Decimal('0.00'), output_field=DecimalField()))['tot']
                after_acc = float(cur_bal or 0) - float(later_in - later_out)
                before_acc = after_acc - (amt if is_in else -amt)
                return {
                    'title': title,
                    'before': before_acc,
                    'delta': amt,
                    'after': after_acc,
                    'isIn': is_in,
                }

            if entry.bank_account:
                b = entry.bank_account
                enriched['accountName'] = f"{b.bank_name}" + (f" · {b.account_number}" if b.account_number else "")
                enriched['accountBalance'] = _build_acc_card({'bank_account': b}, enriched['accountName'], b.balance)
            elif entry.petty_cash_account:
                p = entry.petty_cash_account
                enriched['accountName'] = p.name
                enriched['accountBalance'] = _build_acc_card({'petty_cash_account': p}, p.name, p.balance, only_approved_in=True)

        # Attachment / Proof metadata
        if not enriched.get('attachmentName'):
            cf = entry.custom_fields if isinstance(entry.custom_fields, dict) else {}
            att_n = cf.get('attachment_name') or ''
            if not att_n and isinstance(cf.get('attachments'), list) and cf['attachments']:
                first_att = cf['attachments'][0]
                if isinstance(first_att, dict):
                    att_n = first_att.get('name') or first_att.get('file_name') or ''
            if not att_n and entry.job_order and entry.job_order.attachment_name:
                att_n = entry.job_order.attachment_name
            if att_n:
                enriched['attachmentName'] = att_n

        return enriched

    def post(self, request):
        from django.http import HttpResponse
        from .pdf_generator import universal_pdf_generator, format_dynamic_filename

        voucher_data = self._enrich_from_entry(request.user, request.data or {})
        v_type = voucher_data.get('voucherType') or 'Payment Voucher'
        v_no = voucher_data.get('voucherNo') or 'VCH'
        payee_name = (
            voucher_data.get('payeeName') or
            voucher_data.get('partyName') or
            voucher_data.get('customer_name') or
            voucher_data.get('vendor_name') or
            ''
        )

        pdf_bytes = universal_pdf_generator.generate_payment_voucher_pdf(voucher_data)
        filename = format_dynamic_filename(v_type, payee_name or None, v_no, datetime.datetime.now().strftime('%Y%m%d'))
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'inline; filename="{filename}"'
        return response


class EmployeeOTRateViewSet(viewsets.ModelViewSet):
    """
    CRUD ViewSet for employee overtime hourly rates.
    Restricted to Owner/Admin roles only!
    """
    queryset = EmployeeOTRate.objects.all().select_related('user', 'set_by')
    serializer_class = EmployeeOTRateSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminRoleUser]
    pagination_class = None

    def perform_create(self, serializer):
        rate = serializer.save(set_by=self.request.user)
        AuditLog.objects.create(
            action='RATE_CREATE',
            model_name='EmployeeOTRate',
            record_id=str(rate.id),
            user=self.request.user,
            new_value={
                'user': rate.user.username,
                'hourly_rate': str(rate.hourly_rate),
                'effective_from': str(rate.effective_from),
                'effective_to': str(rate.effective_to) if rate.effective_to else None
            }
        )

    def perform_update(self, serializer):
        old_inst = self.get_object()
        old_val = {'hourly_rate': str(old_inst.hourly_rate), 'effective_from': str(old_inst.effective_from)}
        rate = serializer.save(set_by=self.request.user)
        AuditLog.objects.create(
            action='RATE_UPDATE',
            model_name='EmployeeOTRate',
            record_id=str(rate.id),
            user=self.request.user,
            old_value=old_val,
            new_value={'hourly_rate': str(rate.hourly_rate), 'effective_from': str(rate.effective_from)}
        )


class ShiftViewSet(viewsets.ModelViewSet):
    queryset = Shift.objects.all().prefetch_related('segments')
    serializer_class = ShiftSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminRoleUser]
    pagination_class = None


class ShiftAssignmentViewSet(viewsets.ModelViewSet):
    queryset = ShiftAssignment.objects.all().select_related('user', 'shift')
    serializer_class = ShiftAssignmentSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminRoleUser]
    pagination_class = None


class ShiftOverrideViewSet(viewsets.ModelViewSet):
    queryset = ShiftOverride.objects.all().select_related('user', 'shift')
    serializer_class = ShiftOverrideSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminRoleUser]
    pagination_class = None


class HolidayViewSet(viewsets.ModelViewSet):
    queryset = Holiday.objects.all()
    serializer_class = HolidaySerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminRoleUser]
    pagination_class = None


class PayrollSettingsViewSet(viewsets.ViewSet):
    permission_classes = [permissions.IsAuthenticated]

    def list(self, request):
        settings_obj = PayrollSettings.get_settings()
        serializer = PayrollSettingsSerializer(settings_obj, context={'request': request})
        return Response(serializer.data)

    def retrieve(self, request, pk=None):
        return self.list(request)

    @action(detail=False, methods=['get', 'patch', 'put'])
    def current(self, request):
        if request.method == 'GET':
            return self.list(request)
        return self.update(request)

    def update(self, request, pk=None):
        if not (request.user.is_superuser or getattr(request.user, 'role', '') == 'Admin'):
            return Response({'error': 'Only owner/admin can modify payroll settings.'}, status=status.HTTP_403_FORBIDDEN)
        settings_obj = PayrollSettings.get_settings()
        serializer = PayrollSettingsSerializer(settings_obj, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def partial_update(self, request, pk=None):
        return self.update(request, pk)


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.all().select_related('user')
    serializer_class = AuditLogSerializer
    permission_classes = [permissions.IsAuthenticated, IsAdminRoleUser]


class MyHistoryAPIView(views.APIView):
    """
    Returns a unified, reverse-chronological activity history strictly scoped to request.user.
    - Deduplicates multi-record financial actions (e.g. CashBookEntry + VendorPayment + Expense)
      into a single transaction row with expandable linked `sub_records`.
    - Marks edited records (`is_edited=True`).
    - Separates `edits` (AuditLog field diffs) and `deletions` (read-only RecycleBinItem trail).
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user = request.user
        category_filter = (request.query_params.get('category') or 'all').strip().lower()
        search_q = (request.query_params.get('search') or '').strip().lower()
        start_date_str = (request.query_params.get('start_date') or '').strip()
        end_date_str = (request.query_params.get('end_date') or '').strip()

        start_d = None
        end_d = None
        if start_date_str:
            try:
                start_d = datetime.datetime.strptime(start_date_str, '%Y-%m-%d').date()
            except ValueError:
                pass
        if end_date_str:
            try:
                end_d = datetime.datetime.strptime(end_date_str, '%Y-%m-%d').date()
            except ValueError:
                pass

        try:
            page = max(1, int(request.query_params.get('page', 1)))
        except (TypeError, ValueError):
            page = 1
        try:
            page_size = min(200, max(10, int(request.query_params.get('page_size', 25))))
        except (TypeError, ValueError):
            page_size = 25

        user_display = (user.get_full_name() or user.username or 'System').strip()
        events = []

        def _add_event(cat, action_label, title, details='', amount=None, flow='neutral', ts=None, route='', ref_id='', extra=None):
            if ts is None:
                return
            ts_local = timezone.localtime(ts) if timezone.is_aware(ts) else ts
            ev_date = ts_local.date() if hasattr(ts_local, 'date') else ts_local
            if start_d and ev_date < start_d:
                return
            if end_d and ev_date > end_d:
                return
            item = {
                'id': f"{cat}-{ref_id}-{ts_local.strftime('%Y%m%d%H%M%S%f')}",
                'category': cat,
                'action': action_label,
                'title': title or '-',
                'details': details or '',
                'amount': float(amount) if amount is not None else None,
                'flow': flow,
                'timestamp': ts_local.isoformat(),
                'date_display': ts_local.strftime('%Y-%m-%d %I:%M %p'),
                'route': route,
                'is_edited': False,
                'sub_records': [],
            }
            if extra:
                item.update(extra)
            events.append(item)

        # Precompute edited record IDs from AuditLog so normal rows can show the "edited" badge
        edited_cb_ids = set()
        for rid in AuditLog.objects.filter(model_name='CashBookEntry', action__in=['ENTRY_EDIT', 'TRANSFER_EDIT']).values_list('record_id', flat=True):
            if rid and str(rid).isdigit():
                edited_cb_ids.add(int(rid))
        edited_job_ids = set()
        for rid in AuditLog.objects.filter(model_name='JobOrder', action='JOB_ORDER_EDIT').values_list('record_id', flat=True):
            if rid and str(rid).isdigit():
                edited_job_ids.add(int(rid))

        # 1. Customers created
        for c in Customer.objects.filter(created_by=user).select_related('salesperson'):
            parts = [c.company_name, c.phone, f"Salesman: {c.salesperson.name}" if c.salesperson else '']
            _add_event('customers', 'Customer Created', c.name, ' · '.join(p for p in parts if p), None, 'neutral', c.created_at, '/officebook?tab=customers', c.id, {'done_by': user_display})

        # 2. Vendors created
        for v in Vendor.objects.filter(created_by=user):
            parts = [v.company, v.business_group, v.phone]
            _add_event('vendors', 'Vendor Created', v.name, ' · '.join(p for p in parts if p), None, 'neutral', v.created_at, '/officebook?tab=vendors', v.id, {'done_by': user_display})

        # 3. Labour entries created
        for l in Labour.objects.filter(created_by=user).select_related('job_order', 'vendor'):
            parts = [l.job_order.order_id if l.job_order else '', l.vendor.name if l.vendor else '', l.status]
            _add_event('labour', 'Labour Created', l.name, ' · '.join(p for p in parts if p), l.payment_amount, 'out', l.created_at, '/officebook?tab=labour', l.id, {'done_by': user_display})

        # 4. Unified Transactions (deduplicates paired transfers & linked Payment/Expense side-effects)
        cb_entries = list(
            CashBookEntry.objects.filter(created_by=user)
            .select_related(
                'cashbook', 'bank_account', 'petty_cash_account',
                'customer', 'vendor', 'labour', 'job_order',
                'customer_payment', 'vendor_payment', 'salary_payment', 'expense'
            )
        )
        cb_by_id = {e.id: e for e in cb_entries}
        linked_cp_ids = set()
        linked_vp_ids = set()
        linked_sp_ids = set()
        linked_exp_ids = set()
        consumed_in_leg_ids = set()

        # Legacy duplicate-detection index: (kind, entity_id, rounded_amount, date) -> CashBookEntry
        legacy_cb_sigs = set()

        for e in cb_entries:
            if e.customer_payment_id:
                linked_cp_ids.add(e.customer_payment_id)
            if e.vendor_payment_id:
                linked_vp_ids.add(e.vendor_payment_id)
            if e.salary_payment_id:
                linked_sp_ids.add(e.salary_payment_id)
            if e.expense_id:
                linked_exp_ids.add(e.expense_id)

            amt_key = f"{float(e.amount or 0):.2f}"
            if e.vendor_id:
                legacy_cb_sigs.add(('vp', e.vendor_id, amt_key, e.date))
                legacy_cb_sigs.add(('exp', e.vendor_id, amt_key, e.date))
            if e.customer_id:
                legacy_cb_sigs.add(('cp', e.customer_id, amt_key, e.date))

            cf = e.custom_fields if isinstance(e.custom_fields, dict) else {}
            paired_id = cf.get('paired_entry_id')
            try:
                paired_int = int(paired_id) if paired_id is not None else None
            except (TypeError, ValueError):
                paired_int = None

            if paired_int and paired_int in cb_by_id:
                partner = cb_by_id[paired_int]
                if e.entry_type == 'out' and partner.entry_type == 'in':
                    consumed_in_leg_ids.add(partner.id)

        def _entry_acc_label(entry_obj):
            if not entry_obj:
                return ''
            acc = (
                entry_obj.bank_account_name
                or (entry_obj.bank_account.bank_name if entry_obj.bank_account else '')
                or entry_obj.petty_cash_account_name
                or (entry_obj.petty_cash_account.name if entry_obj.petty_cash_account else '')
            )
            mode = entry_obj.payment_mode or ''
            if acc and mode and mode.lower() not in acc.lower():
                return f"{acc}, {mode}"
            return acc or mode or ''

        for e in cb_entries:
            if e.id in consumed_in_leg_ids:
                continue

            cf = e.custom_fields if isinstance(e.custom_fields, dict) else {}
            paired_id = cf.get('paired_entry_id')
            try:
                paired_int = int(paired_id) if paired_id is not None else None
            except (TypeError, ValueError):
                paired_int = None
            paired_obj = cb_by_id.get(paired_int) if paired_int else None

            party_low = (e.party_name or '').strip().lower()
            cat_low = (e.category or '').strip().lower()
            dtype_low = (e.debit_type or '').strip().lower()
            dtype_up = (e.debit_type or '').strip().upper()
            is_transfer = bool(
                cf.get('is_internal_transfer')
                or dtype_low == 'transfer'
                or cat_low == 'transfer'
                or 'internal transfer' in party_low
                or 'internal bank transfer' in party_low
                or 'internal petty cash transfer' in party_low
                or '➔' in (e.party_name or '')
            )

            prefix = 'TX-TR' if is_transfer else (f"TX-B{e.bank_account_id}" if e.bank_account_id else (f"TX-PC{e.petty_cash_account_id}" if e.petty_cash_account_id else 'TX'))
            ref_no = e.reference_number or f"{prefix}-{e.id:04d}"
            book_lbl = e.cashbook.name if e.cashbook else 'Office Ledger'
            acct_label = _entry_acc_label(e)
            if is_transfer and paired_obj:
                from_acc = e.bank_account_name or e.petty_cash_account_name or 'Source'
                to_acc = paired_obj.bank_account_name or paired_obj.petty_cash_account_name or 'Destination'
                acct_label = f"{from_acc} → {to_acc}"

            # Determine canonical category & action label cleanly without duplicating side-effect rows
            party_disp = (
                (e.vendor.name if e.vendor else '')
                or (e.customer.name if e.customer else '')
                or (e.labour.name if e.labour else '')
                or e.party_name
                or e.staff_name
                or e.category
                or 'Transaction'
            )

            if is_transfer:
                ev_cat = 'transactions'
                action_lbl = 'Fund Transfer'
                flow = 'transfer'
            elif e.vendor_payment_id or dtype_up == 'VENDOR':
                ev_cat = 'payments'
                action_lbl = 'Vendor Payment'
                flow = 'out'
            elif e.customer_payment_id or dtype_up == 'CUSTOMER' or (e.entry_type == 'in' and e.customer_id):
                ev_cat = 'payments'
                is_ref = bool(e.customer_payment and e.customer_payment.payment_type == 'refund')
                action_lbl = 'Customer Refund' if is_ref else 'Customer Payment'
                flow = 'out' if is_ref else 'in'
            elif e.salary_payment_id or dtype_up == 'SALARY':
                ev_cat = 'payments'
                action_lbl = 'Salary Paid'
                flow = 'out'
            elif dtype_up == 'LABOUR':
                ev_cat = 'payments'
                action_lbl = 'Labour Payment'
                flow = 'out'
            elif e.expense_id or dtype_up == 'COMPANY EXPENSE' or e.entry_type == 'out':
                ev_cat = 'expenses' if (e.expense_id or dtype_up == 'COMPANY EXPENSE') else 'transactions'
                action_lbl = 'Expense Recorded' if ev_cat == 'expenses' else f"Debit Out ({e.debit_type or 'General'})"
                flow = 'out'
            else:
                ev_cat = 'transactions'
                action_lbl = 'Credit In (Receipt)'
                flow = 'in'

            target_route = f'/officebook?tab=book&book={e.cashbook_id}' if e.cashbook_id else '/officebook?tab=ledger'

            # Build expandable audit sub-records for this single transaction
            sub_records = [
                {
                    'kind': 'Ledger Entry',
                    'ref': ref_no,
                    'summary': ' · '.join(p for p in [book_lbl, acct_label, e.remark or e.category] if p),
                    'amount': float(e.amount or 0),
                    'flow': flow,
                    'route': target_route,
                }
            ]
            if is_transfer and paired_obj:
                sub_records.append({
                    'kind': 'Transfer Credit Leg',
                    'ref': paired_obj.reference_number or f"TX-TR-{paired_obj.id:04d}",
                    'summary': ' · '.join(p for p in [_entry_acc_label(paired_obj), paired_obj.remark] if p),
                    'amount': float(paired_obj.amount or 0),
                    'flow': 'in',
                    'route': '/officebook?tab=bank_accounts',
                })
            if e.vendor_payment:
                vp = e.vendor_payment
                sub_records.append({
                    'kind': 'Vendor Payment',
                    'ref': f"VP-{vp.id:04d}",
                    'summary': ' · '.join(p for p in [vp.vendor.name if vp.vendor else party_disp, vp.job_order.order_id if vp.job_order else '', vp.notes] if p),
                    'amount': float(vp.amount or 0),
                    'flow': 'out',
                    'route': '/officebook?tab=vendors',
                })
            if e.customer_payment:
                cp = e.customer_payment
                sub_records.append({
                    'kind': 'Customer Payment',
                    'ref': f"CP-{cp.id:04d}",
                    'summary': ' · '.join(p for p in [cp.customer.name if cp.customer else party_disp, cp.job_order.order_id if cp.job_order else '', cp.payment_type, cp.notes] if p),
                    'amount': float(cp.amount or 0),
                    'flow': 'out' if cp.payment_type == 'refund' else 'in',
                    'route': '/officebook?tab=customers',
                })
            if e.salary_payment:
                sp = e.salary_payment
                sub_records.append({
                    'kind': 'Salary Payment',
                    'ref': f"SAL-{sp.id:04d}",
                    'summary': ' · '.join(p for p in [sp.staff_name or party_disp, sp.paid_month, sp.description] if p),
                    'amount': float(sp.amount or 0),
                    'flow': 'out',
                    'route': '/salary',
                })
            if e.expense:
                exp = e.expense
                sub_records.append({
                    'kind': 'Expense / Bill',
                    'ref': f"EXP-{exp.id:04d}",
                    'summary': ' · '.join(p for p in [exp.category, exp.type, exp.description] if p),
                    'amount': float(exp.amount or 0),
                    'flow': 'out',
                    'route': '/officebook?tab=expenses',
                })

            is_row_edited = (e.id in edited_cb_ids) or (paired_int is not None and paired_int in edited_cb_ids)
            detail_parts = [ref_no, acct_label, e.category if e.category and e.category != party_disp else '', e.remark if e.remark and e.remark != party_disp else '', f"by {user_display}"]
            _add_event(
                ev_cat,
                action_lbl,
                party_disp,
                ' · '.join(p for p in detail_parts if p),
                e.amount,
                flow,
                e.created_at,
                target_route,
                f"tx-{e.id}",
                extra={
                    'ref_no': ref_no,
                    'account_label': acct_label,
                    'party_name': party_disp,
                    'expense_category': e.category or '',
                    'done_by': user_display,
                    'is_edited': is_row_edited,
                    'sub_records': sub_records,
                }
            )

        # 5. Standalone Payments (skip anything already linked to a CashBookEntry above)
        for cp in CustomerPayment.objects.filter(created_by=user).select_related('customer', 'job_order'):
            if cp.id in linked_cp_ids:
                continue
            if cp.customer_id and ('cp', cp.customer_id, f"{float(cp.amount or 0):.2f}", cp.payment_date) in legacy_cb_sigs:
                continue
            is_ref = cp.payment_type == 'refund'
            c_name = cp.customer.name if cp.customer else 'Customer'
            parts = [f"CP-{cp.id:04d}", cp.job_order.order_id if cp.job_order else '', cp.payment_type, cp.notes, f"by {user_display}"]
            _add_event('payments', 'Customer Refund' if is_ref else 'Customer Payment', c_name, ' · '.join(p for p in parts if p), cp.amount, 'out' if is_ref else 'in', cp.created_at, '/officebook?tab=customers', f'cp{cp.id}', {'ref_no': f"CP-{cp.id:04d}", 'party_name': c_name, 'done_by': user_display})

        for vp in VendorPayment.objects.filter(created_by=user).select_related('vendor', 'job_order'):
            if vp.id in linked_vp_ids:
                continue
            if vp.vendor_id and ('vp', vp.vendor_id, f"{float(vp.amount or 0):.2f}", vp.payment_date) in legacy_cb_sigs:
                continue
            v_name = vp.vendor.name if vp.vendor else 'Vendor'
            parts = [f"VP-{vp.id:04d}", vp.job_order.order_id if vp.job_order else '', vp.notes, f"by {user_display}"]
            _add_event('payments', 'Vendor Payment', v_name, ' · '.join(p for p in parts if p), vp.amount, 'out', vp.created_at, '/officebook?tab=vendors', f'vp{vp.id}', {'ref_no': f"VP-{vp.id:04d}", 'party_name': v_name, 'done_by': user_display})

        for sp in SalaryPayment.objects.filter(created_by=user).select_related('staff'):
            if sp.id in linked_sp_ids:
                continue
            s_name = sp.staff_name or (sp.staff.get_full_name() or sp.staff.username if sp.staff else 'Staff')
            parts = [f"SAL-{sp.id:04d}", sp.paid_month, sp.created_via, sp.description, f"by {user_display}"]
            _add_event('payments', 'Salary Paid', s_name, ' · '.join(p for p in parts if p), sp.amount, 'out', sp.created_at, '/salary', f'sp{sp.id}', {'ref_no': f"SAL-{sp.id:04d}", 'party_name': s_name, 'done_by': user_display})

        # 6. Standalone Expenses (skip Expenses linked to a CashBookEntry above)
        for exp in Expense.objects.filter(created_by=user).select_related('vendor', 'job_order'):
            if exp.id in linked_exp_ids:
                continue
            if exp.vendor_id and ('exp', exp.vendor_id, f"{float(exp.amount or 0):.2f}", exp.date) in legacy_cb_sigs:
                continue
            parts = [f"EXP-{exp.id:04d}", exp.category, exp.type, exp.vendor.name if exp.vendor else '', exp.job_order.order_id if exp.job_order else '', f"by {user_display}"]
            _add_event('expenses', 'Expense Recorded', exp.description or exp.category or 'Expense', ' · '.join(p for p in parts if p), exp.amount, 'out', exp.created_at, '/officebook?tab=expenses', exp.id, {'ref_no': f"EXP-{exp.id:04d}", 'expense_category': exp.category or '', 'done_by': user_display})

        # 7. Jobs, Enquiries, Planning, Books & Accounts
        for j in JobOrder.objects.filter(created_by=user).select_related('customer'):
            parts = [j.customer.name if j.customer else '', j.status, f"by {user_display}"]
            _add_event('jobs', 'Job Order Created', f"{j.order_id or f'JOB#{j.id}'} · {j.title}", ' · '.join(p for p in parts if p), j.total_amount, 'neutral', j.created_at, f'/jobs/{j.id}?from=officebook', f'j{j.id}', {'is_edited': j.id in edited_job_ids, 'done_by': user_display})

        for enq in Enquiry.objects.filter(created_by=user).select_related('customer'):
            c_name = enq.customer.name if enq.customer else (enq.customer_name or '')
            parts = [c_name, enq.status, f"by {user_display}"]
            _add_event('jobs', 'Enquiry Created', enq.title or c_name or f'ENQ#{enq.id}', ' · '.join(p for p in parts if p), enq.estimated_value, 'neutral', enq.created_at, '/officebook?tab=enquiries', f'enq{enq.id}', {'done_by': user_display})

        for p in ProjectPlan.objects.filter(created_by=user).select_related('job_order'):
            parts = [p.job_order.order_id if p.job_order else '', p.status]
            _add_event('jobs', 'Project Plan Created', p.title, ' · '.join(pt for pt in parts if pt), None, 'neutral', p.created_at, '/officebook?tab=planning', f'pp{p.id}', {'done_by': user_display})

        for cb in CashBook.objects.filter(created_by=user):
            _add_event('jobs', 'Office Book Created', cb.name, cb.description or '', cb.opening_balance, 'neutral', cb.created_at, f'/officebook?tab=book&book={cb.id}', f'cb{cb.id}', {'done_by': user_display})

        for b in BankAccount.objects.filter(created_by=user):
            _add_event('jobs', 'Bank Account Added', b.bank_name, b.account_number or '', b.balance, 'neutral', b.created_at, '/officebook?tab=bank_accounts', f'bk{b.id}', {'done_by': user_display})

        for pca in PettyCashAccount.objects.filter(created_by=user):
            _add_event('jobs', 'Petty Cash Account Added', pca.name, pca.holder_name or '', pca.balance, 'neutral', pca.created_at, '/officebook?tab=bank_accounts', f'pc{pca.id}', {'done_by': user_display})

        # 8. Separate Edits Tab (AuditLog)
        edit_field_labels = [
            ('amount', 'Amount'),
            ('total_amount', 'Total Amount'),
            ('advance_amount', 'Advance Amount'),
            ('date', 'Date'),
            ('category', 'Category'),
            ('party_name', 'Party'),
            ('customer', 'Customer'),
            ('vendor', 'Vendor'),
            ('account_name', 'Account'),
            ('from_account', 'From Account'),
            ('to_account', 'To Account'),
            ('payment_mode', 'Payment Mode'),
            ('remark', 'Remark'),
            ('reference_number', 'Ref #'),
            ('title', 'Title'),
            ('status', 'Status'),
            ('assigned_to', 'Assigned To'),
            ('salesperson', 'Salesperson'),
            ('hourly_rate', 'Hourly Rate'),
        ]
        for log in AuditLog.objects.filter(user=user).select_related('user'):
            old_v = log.old_value if isinstance(log.old_value, dict) else {}
            new_v = log.new_value if isinstance(log.new_value, dict) else {}
            amt = new_v.get('amount') if new_v.get('amount') is not None else (new_v.get('total_amount') if new_v.get('total_amount') is not None else (old_v.get('amount') if old_v.get('amount') is not None else None))
            changes = []
            seen_keys = set()
            for k, lbl in edit_field_labels:
                if k in old_v or k in new_v:
                    seen_keys.add(k)
                    ov = old_v.get(k)
                    nv = new_v.get(k)
                    if ov != nv and (ov is not None or nv is not None):
                        o_str = f"SAR {float(ov):,.2f}" if k in ('amount', 'total_amount', 'advance_amount', 'hourly_rate') and ov is not None else str(ov if ov not in (None, '') else '—')
                        n_str = f"SAR {float(nv):,.2f}" if k in ('amount', 'total_amount', 'advance_amount', 'hourly_rate') and nv is not None else str(nv if nv not in (None, '') else '—')
                        changes.append({'field': lbl, 'old': o_str, 'new': n_str})
            for k in sorted(set(old_v.keys()) | set(new_v.keys())):
                if k in seen_keys or k in ('is_transfer', 'time', 'debit_type', 'entry_type'):
                    continue
                ov = old_v.get(k)
                nv = new_v.get(k)
                if ov != nv and (ov is not None or nv is not None):
                    changes.append({
                        'field': k.replace('_', ' ').title(),
                        'old': str(ov if ov not in (None, '') else '—'),
                        'new': str(nv if nv not in (None, '') else '—'),
                    })

            who_edited = (log.user.get_full_name() or log.user.username) if log.user else user_display
            rec_entity = (
                new_v.get('party_name')
                or old_v.get('party_name')
                or new_v.get('title')
                or old_v.get('title')
                or new_v.get('order_id')
                or ''
            )
            record_label = f"{log.model_name} #{log.record_id}" if log.record_id else log.model_name
            if rec_entity:
                record_label = f"{record_label} · {rec_entity}"
            diff_summary = '; '.join(f"{c['field']}: {c['old']} → {c['new']}" for c in changes) or log.note or log.action
            log_route = f'/jobs/{log.record_id}?from=officebook' if log.model_name == 'JobOrder' and log.record_id else ''
            _add_event(
                'edits',
                f"Edited {log.model_name}",
                record_label,
                diff_summary,
                amt,
                'neutral',
                log.created_at,
                log_route,
                f'al{log.id}',
                extra={
                    'edited_by': who_edited,
                    'record_label': record_label,
                    'changes': changes,
                    'done_by': who_edited,
                }
            )

        # 9. Separate Deletions Tab (RecycleBinItem - read-only permanent audit trail)
        for rbi in RecycleBinItem.objects.filter(deleted_by=user).select_related('deleted_by'):
            idata = rbi.item_data if isinstance(rbi.item_data, dict) else {}
            cf_data = idata.get('custom_fields') if isinstance(idata.get('custom_fields'), dict) else {}

            orig_amt_raw = idata.get('amount') if idata.get('amount') is not None else (idata.get('total_amount') if idata.get('total_amount') is not None else idata.get('payment_amount'))
            orig_amt = None
            if orig_amt_raw is not None and str(orig_amt_raw).strip() != '':
                try:
                    orig_amt = float(orig_amt_raw)
                except (TypeError, ValueError):
                    orig_amt = None

            party_val = (
                idata.get('party_name')
                or idata.get('vendor_name')
                or idata.get('customer_name')
                or idata.get('staff_name')
                or ''
            )
            if not party_val and rbi.item_summary:
                for seg in rbi.item_summary.split('|'):
                    s = seg.strip()
                    for prefix_lbl in ('Party:', 'Vendor:', 'Customer:'):
                        if s.startswith(prefix_lbl):
                            party_val = s[len(prefix_lbl):].strip()
                            break
                    if party_val:
                        break
            if not party_val and rbi.model_name in ('Customer', 'Vendor', 'Labour'):
                party_val = rbi.item_name

            reason_val = (
                idata.get('cancellation_request_reason')
                or idata.get('delete_reason')
                or idata.get('reason')
                or cf_data.get('delete_reason')
                or ''
            )
            who_deleted = rbi.deleted_by_name or ((rbi.deleted_by.get_full_name() or rbi.deleted_by.username) if rbi.deleted_by else user_display)
            rec_label = f"{rbi.model_name} #{rbi.original_id}" if rbi.original_id else rbi.model_name
            details = ' · '.join(p for p in [party_val, reason_val or rbi.item_summary] if p)
            _add_event(
                'deletions',
                f"Deleted {rbi.model_name}",
                rbi.item_name or rec_label,
                details,
                orig_amt,
                'out' if orig_amt else 'neutral',
                rbi.deleted_at,
                '',  # Read-only trail: stay on deletions tab
                f'rb{rbi.id}',
                extra={
                    'deleted_by': who_deleted,
                    'record_label': rec_label,
                    'party_name': party_val or '—',
                    'reason': reason_val or '—',
                    'is_restored': bool(rbi.is_restored),
                    'done_by': who_deleted,
                }
            )

        # Search filter across title / action / details / party / ref / account / changes / reason
        if search_q:
            events = [
                ev for ev in events
                if search_q in ev['title'].lower()
                or search_q in ev['action'].lower()
                or search_q in ev['details'].lower()
                or search_q in str(ev.get('ref_no') or '').lower()
                or search_q in str(ev.get('account_label') or '').lower()
                or search_q in str(ev.get('party_name') or '').lower()
                or search_q in str(ev.get('reason') or '').lower()
                or search_q in str(ev.get('record_label') or '').lower()
            ]

        events.sort(key=lambda x: x['timestamp'], reverse=True)

        # Compute counts by category from unique events
        cat_keys = ['customers', 'vendors', 'labour', 'transactions', 'payments', 'expenses', 'jobs', 'edits', 'deletions']
        counts = {'all': len(events)}
        for k in cat_keys:
            counts[k] = sum(1 for ev in events if ev['category'] == k)

        if category_filter and category_filter != 'all':
            filtered = [ev for ev in events if ev['category'] == category_filter]
        else:
            filtered = events

        total = len(filtered)
        start_idx = (page - 1) * page_size
        end_idx = start_idx + page_size

        return Response({
            'counts': counts,
            'total': total,
            'page': page,
            'page_size': page_size,
            'results': filtered[start_idx:end_idx],
        })


class AllAccountsStatementAPIView(views.APIView):
    """
    Consolidated statement combining every Bank and Petty Cash account transaction
    (including bank transfers, petty cash receipts/payments, and internal transfers)
    done by any team member, in one chronological ledger.
    """
    permission_classes = [IsAuthenticated]

    @staticmethod
    def _parse_date(val):
        if not val:
            return None
        try:
            return datetime.date.fromisoformat(str(val)[:10])
        except ValueError:
            return None

    @staticmethod
    def _account_label(entry):
        if entry.bank_account_id:
            b = entry.bank_account
            num = f" · {b.account_number}" if b and b.account_number else ""
            return (b.bank_name if b else entry.bank_account_name or 'Bank') + num
        if entry.petty_cash_account_id:
            p = entry.petty_cash_account
            return p.name if p else (entry.petty_cash_account_name or 'Petty Cash')
        return entry.bank_account_name or entry.petty_cash_account_name or entry.payment_mode or 'Account'

    @staticmethod
    def _account_key(entry):
        if not entry:
            return ''
        if entry.bank_account_id:
            return f"bank_{entry.bank_account_id}"
        if entry.petty_cash_account_id:
            return f"pca_{entry.petty_cash_account_id}"
        return ''

    @staticmethod
    def _balance_delta(entry):
        amt = Decimal(str(entry.amount or 0))
        if entry.entry_type == 'out':
            return -amt
        if entry.entry_type == 'in':
            if entry.bank_account_id or entry.approval_status == 'approved':
                return amt
        return Decimal('0.00')

    def get(self, request):
        start_date_str = request.query_params.get('start_date')
        end_date_str = request.query_params.get('end_date')
        start_date = self._parse_date(start_date_str)
        end_date = self._parse_date(end_date_str)
        flow_type = (request.query_params.get('flow_type') or 'all').lower()
        channel_filter = (request.query_params.get('channel') or 'all').lower()
        search = (request.query_params.get('search') or '').strip()

        all_entries = list(
            CashBookEntry.objects.filter(
                Q(bank_account__isnull=False) | Q(petty_cash_account__isnull=False)
            )
            .exclude(approval_status='rejected')
            .select_related('cashbook', 'bank_account', 'petty_cash_account', 'created_by', 'customer', 'vendor', 'labour')
            .order_by('date', 'time', 'created_at', 'id')
        )

        entry_by_id = {e.id: e for e in all_entries}
        total_bank_bal = BankAccount.objects.aggregate(tot=Coalesce(Sum('balance'), Decimal('0'), output_field=DecimalField()))['tot']
        total_pca_bal = PettyCashAccount.objects.aggregate(tot=Coalesce(Sum('balance'), Decimal('0'), output_field=DecimalField()))['tot']
        combined_current_balance = Decimal(str(total_bank_bal or 0)) + Decimal(str(total_pca_bal or 0))

        # Deduplicate paired internal transfers into canonical items before running balance walk
        consumed_in_ids = set()
        canonical_items = []
        total_hist_net = Decimal('0.00')

        for e in all_entries:
            total_hist_net += self._balance_delta(e)
            if e.id in consumed_in_ids:
                continue

            cf = e.custom_fields if isinstance(e.custom_fields, dict) else {}
            party_lower = (e.party_name or '').strip().lower()
            cat_lower = (e.category or '').strip().lower()
            dtype_lower = (e.debit_type or '').strip().lower()
            is_transfer = bool(
                cf.get('is_internal_transfer')
                or cat_lower == 'transfer'
                or dtype_lower == 'transfer'
                or 'internal transfer' in party_lower
                or 'internal bank transfer' in party_lower
                or 'internal petty cash transfer' in party_lower
                or (e.bank_account_id and e.petty_cash_account_id)
            )

            paired_id = cf.get('paired_entry_id')
            try:
                paired_int = int(paired_id) if paired_id is not None else None
            except (TypeError, ValueError):
                paired_int = None

            paired_obj = entry_by_id.get(paired_int) if paired_int else None
            # For paired transfers, always keep the 'out' leg as canonical row (unless only 'in' leg exists)
            if is_transfer and paired_obj and e.entry_type == 'in' and paired_obj.entry_type == 'out':
                continue
            if is_transfer and paired_obj and e.entry_type == 'out' and paired_obj.entry_type == 'in':
                consumed_in_ids.add(paired_obj.id)
                net_delta = self._balance_delta(e) + self._balance_delta(paired_obj)
            else:
                net_delta = self._balance_delta(e)

            canonical_items.append((e, is_transfer, paired_obj, net_delta))

        initial_balance = combined_current_balance - total_hist_net

        prior_net = Decimal('0.00')
        period_entries = []
        for item in canonical_items:
            e = item[0]
            if start_date and e.date < start_date:
                prior_net += item[3]
                continue
            if end_date and e.date > end_date:
                continue
            period_entries.append(item)

        period_opening_balance = initial_balance + prior_net
        running_bal = period_opening_balance
        period_inflows = Decimal('0.00')
        period_outflows = Decimal('0.00')
        statement_transactions = []

        for e, is_transfer, paired_obj, net_delta in period_entries:
            amt = Decimal(str(e.amount or 0))
            cf = e.custom_fields if isinstance(e.custom_fields, dict) else {}
            running_bal += net_delta

            is_paired_transfer = bool(is_transfer and paired_obj)
            if is_paired_transfer:
                from_label = self._account_label(e)
                to_label = self._account_label(paired_obj)
                account_name = f"{from_label} → {to_label}"
                channel_type = 'transfer'
                credit_val = Decimal('0.00')
                debit_val = Decimal('0.00')
                transfer_val = amt
            else:
                from_label = self._account_label(e) if e.entry_type == 'out' else ''
                to_label = self._account_label(e) if e.entry_type == 'in' else ''
                account_name = self._account_label(e)
                if is_transfer:
                    channel_type = 'transfer'
                elif e.bank_account_id:
                    channel_type = 'bank'
                else:
                    channel_type = 'petty_cash'

                if e.entry_type == 'in':
                    credit_val = amt
                    debit_val = Decimal('0.00')
                    if not is_transfer and (e.bank_account_id or e.approval_status == 'approved'):
                        period_inflows += amt
                else:
                    credit_val = Decimal('0.00')
                    debit_val = amt
                    if not is_transfer:
                        period_outflows += amt
                transfer_val = amt if is_transfer else Decimal('0.00')

            creator = e.created_by
            created_by_name = (
                (creator.get_full_name().strip() or creator.username)
                if creator else (e.staff_name or 'System')
            )
            party_disp = (
                e.party_name
                or (e.customer.name if e.customer else '')
                or (e.vendor.name if e.vendor else '')
                or (e.labour.name if e.labour else '')
                or 'Direct Transaction'
            )

            self_key = self._account_key(e)
            other_key = self._account_key(paired_obj)
            from_key = cf.get('from_account') or (self_key if e.entry_type == 'out' else other_key)
            to_key = cf.get('to_account') or (self_key if e.entry_type == 'in' else other_key)
            ref_prefix = 'TX-TR' if channel_type == 'transfer' else ('TX-B' if e.bank_account_id else 'TX-PC')

            statement_transactions.append({
                'id': e.id,
                'date': str(e.date),
                'time': str(e.time) if e.time else None,
                'reference_number': e.reference_number or f"{ref_prefix}-{e.id:04d}",
                'remark': e.remark or ('Fund Transfer' if is_transfer else ('Bank Transaction' if e.bank_account_id else 'Petty Cash Transaction')),
                'party_name': party_disp,
                'category': e.category or 'General',
                'debit_type': e.debit_type or '',
                'payment_mode': e.payment_mode or ('Bank Transfer' if e.bank_account_id else 'Petty Cash'),
                'transaction_type': e.transaction_type,
                'entry_type': 'transfer' if is_paired_transfer else e.entry_type,
                'approval_status': e.approval_status or 'approved',
                'is_transfer': is_transfer,
                'paired_entry_id': paired_obj.id if paired_obj else cf.get('paired_entry_id'),
                'from_account': from_key,
                'to_account': to_key,
                'channel_type': channel_type,
                'account_name': account_name,
                'from_account_name': from_label,
                'to_account_name': to_label,
                'credit': float(credit_val),
                'debit': float(debit_val),
                'transfer_amount': float(transfer_val),
                'amount': float(amt),
                'running_balance': float(running_bal),
                'cashbook_id': e.cashbook_id,
                'cashbook_name': e.cashbook.name if e.cashbook else ('Bank Ledger' if e.bank_account_id else 'Petty Cash'),
                'created_by_name': created_by_name,
            })

        filtered_list = []
        for tx in statement_transactions:
            if channel_filter in ['bank', 'banks'] and tx['channel_type'] != 'bank':
                continue
            if channel_filter in ['petty_cash', 'petty'] and tx['channel_type'] != 'petty_cash':
                continue
            if channel_filter in ['transfer', 'transfers'] and tx['channel_type'] != 'transfer':
                continue

            if flow_type in ['in', 'credit', 'deposit'] and tx['credit'] <= 0:
                continue
            if flow_type in ['out', 'debit', 'withdrawal'] and tx['debit'] <= 0:
                continue
            if flow_type == 'transfer' and not tx['is_transfer']:
                continue

            if search:
                s_low = search.lower()
                matches = (
                    s_low in (tx['remark'] or '').lower()
                    or s_low in (tx['party_name'] or '').lower()
                    or s_low in (tx['category'] or '').lower()
                    or s_low in (tx['reference_number'] or '').lower()
                    or s_low in (tx['cashbook_name'] or '').lower()
                    or s_low in (tx['account_name'] or '').lower()
                    or s_low in (tx['created_by_name'] or '').lower()
                    or s_low in (tx['payment_mode'] or '').lower()
                )
                if not matches:
                    continue
            filtered_list.append(tx)

        period_net = period_inflows - period_outflows
        period_closing_balance = running_bal

        return Response({
            'account': {
                'id': 'all',
                'name': 'All Accounts (Banks & Petty Cash)',
                'balance': float(combined_current_balance),
                'currency': 'SAR',
            },
            'filters': {
                'start_date': start_date_str,
                'end_date': end_date_str,
                'flow_type': flow_type,
                'channel': channel_filter,
                'search': search,
            },
            'summary': {
                'initial_balance': float(initial_balance),
                'opening_balance': float(period_opening_balance),
                'total_credits': float(period_inflows),
                'total_debits': float(period_outflows),
                'net_change': float(period_net),
                'closing_balance': float(period_closing_balance),
                'transactions_count': len(statement_transactions),
                'filtered_count': len(filtered_list),
            },
            'transactions': filtered_list,
        })
