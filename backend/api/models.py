from django.db import models

from django.conf import settings

from django.utils import timezone



class Customer(models.Model):

    name = models.CharField(max_length=255)

    company_name = models.CharField(max_length=255, blank=True, default='')

    phone = models.CharField(max_length=50, blank=True, default='')

    email = models.EmailField(blank=True, default='')

    address = models.TextField(blank=True, default='')

    tax_number = models.CharField(max_length=50, blank=True, default='')

    payable_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00, help_text="Amount owed by company to this customer")

    salesperson = models.ForeignKey('Salesperson', on_delete=models.SET_NULL, null=True, blank=True, related_name='customers')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='customers')

    custom_fields = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    @property

    def company(self):

        return self.company_name



    @company.setter

    def company(self, value):

        self.company_name = value



    def __str__(self):

        return self.name



class Vendor(models.Model):

    name = models.CharField(max_length=255)

    phone = models.CharField(max_length=50, blank=True)

    email = models.EmailField(blank=True)

    company = models.CharField(max_length=255, blank=True)

    tax_number = models.CharField(max_length=50, blank=True, default='')

    business_group = models.CharField(max_length=255, blank=True, default='General')

    address = models.TextField(blank=True)

    opening_balance = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='vendors')

    created_at = models.DateTimeField(auto_now_add=True)



    def __str__(self):

        return self.name



class JobOrder(models.Model):

    STATUS_CHOICES = (

        ('Pending', 'Pending'),

        ('Approved', 'Approved'),

        ('In Progress', 'In Progress'),

        ('Completed', 'Completed'),

        ('Cancelled', 'Cancelled'),

    )

    PAYMENT_TYPE_CHOICES = (

        ('advance', 'Advance'),

        ('installment', 'Installment'),

        ('full', 'Full Payment'),

    )

    order_id = models.CharField(max_length=20, blank=True, null=True)

    title = models.CharField(max_length=255)

    description = models.TextField(blank=True)

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name='job_orders')

    vendor = models.ForeignKey(Vendor, on_delete=models.SET_NULL, null=True, blank=True, related_name='job_orders')

    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='Pending')

    total_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    # 4.3 ΓÇö Credit tracking fields

    advance_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00,

        help_text="Cash received upfront at job creation (e.g. 2,000 of 10,000 job)")

    prior_balance = models.DecimalField(max_digits=12, decimal_places=2, default=0.00,

        help_text="Carried-forward outstanding balance from previous jobs for this customer")

    payment_type = models.CharField(max_length=20, choices=PAYMENT_TYPE_CHOICES, default='full',

        help_text="How the customer intends to pay: advance, installment, or full")

    invoice_number = models.CharField(max_length=100, blank=True, null=True)

    quotation_number = models.CharField(max_length=100, blank=True, null=True)

    project_name = models.CharField(max_length=255, blank=True, default='')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='job_orders')

    created_by_staff = models.CharField(max_length=255, blank=True, null=True)

    payment_collected_by = models.CharField(max_length=255, blank=True, null=True)

    salesperson = models.ForeignKey('Salesperson', on_delete=models.SET_NULL, null=True, blank=True, related_name='job_orders')

    salesperson_name = models.CharField(max_length=255, blank=True, default='')

    custom_fields = models.JSONField(default=dict, blank=True)

    

    # ΓöÇΓöÇ Assignment & Delegation Fields ΓöÇΓöÇ

    assigned_to = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='assigned_job_orders', help_text="Administrator assigned to review and manage this job order")

    assigned_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='delegated_job_orders', help_text="Staff member who created and delegated the job order")

    assignment_status = models.CharField(max_length=30, choices=(('unassigned', 'Unassigned'), ('pending', 'Pending Acceptance'), ('accepted', 'Accepted'), ('rejected', 'Rejected'), ('cancelled', 'Cancelled')), default='unassigned', db_index=True)

    assigned_at = models.DateTimeField(null=True, blank=True)

    accepted_at = models.DateTimeField(null=True, blank=True)

    original_creator_name = models.CharField(max_length=255, blank=True, null=True, help_text="Historical record of staff creator name retained after acceptance")

    # ── Cancellation Request & Approval Fields ──
    CANCELLATION_STATUS_CHOICES = (
        ('none', 'None'),
        ('pending', 'Pending Approval'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
    )
    cancellation_status = models.CharField(max_length=20, choices=CANCELLATION_STATUS_CHOICES, default='none', db_index=True)
    cancellation_requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='cancellation_requested_jobs')
    cancellation_requested_at = models.DateTimeField(null=True, blank=True)
    cancellation_request_reason = models.TextField(blank=True, default='')

    attachment = models.TextField(blank=True, default='')

    attachment_name = models.CharField(max_length=255, blank=True, default='')

    attachment_type = models.CharField(max_length=50, blank=True, default='')



    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    def __str__(self):

        return f"{self.order_id or ''} {self.title} - {self.customer.name}"



class PendingJobOrder(models.Model):

    STATUS_CHOICES = (

        ('pending', 'Pending Approval / Creation'),

        ('converted', 'Converted to Job Order'),

        ('cancelled', 'Cancelled'),

    )

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, null=True, blank=True, related_name='pending_job_orders')

    vendor = models.ForeignKey(Vendor, on_delete=models.CASCADE, null=True, blank=True, related_name='pending_job_orders')

    title = models.CharField(max_length=255)

    description = models.TextField(blank=True, default='')

    estimated_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00, blank=True)

    initial_deposit = models.DecimalField(max_digits=12, decimal_places=2, default=0.00, blank=True)

    cashbook_entry = models.ForeignKey('CashBookEntry', on_delete=models.SET_NULL, null=True, blank=True, related_name='pending_job_orders')

    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')

    converted_job = models.ForeignKey('JobOrder', on_delete=models.SET_NULL, null=True, blank=True, related_name='source_pending_entries')

    salesperson = models.ForeignKey('Salesperson', on_delete=models.SET_NULL, null=True, blank=True, related_name='pending_job_orders')

    salesperson_name = models.CharField(max_length=255, blank=True, default='')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='pending_job_orders')

    attachment = models.TextField(blank=True, default='')

    attachment_name = models.CharField(max_length=255, blank=True, default='')

    attachment_type = models.CharField(max_length=50, blank=True, default='')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-created_at']



    def __str__(self):

        party = self.customer.name if self.customer else (self.vendor.name if self.vendor else 'No Party')

        return f"Pending Job: {self.title} ({party})"



class Invoice(models.Model):

    STATUS_CHOICES = (

        ('Draft', 'Draft'),

        ('Issued', 'Issued'),

        ('Partially Paid', 'Partially Paid'),

        ('Paid', 'Paid'),

        ('Overdue', 'Overdue'),

        ('Cancelled', 'Cancelled'),

    )

    PAYMENT_TERMS_CHOICES = (

        ('Due on Receipt', 'Due on Receipt'),

        ('Net 15', 'Net 15'),

        ('Net 30', 'Net 30'),

        ('Net 45', 'Net 45'),

        ('Net 60', 'Net 60'),

        ('Custom', 'Custom'),

    )

    invoice_number = models.CharField(max_length=100, unique=True)

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name='invoices')

    job_order = models.ForeignKey(JobOrder, on_delete=models.SET_NULL, null=True, blank=True, related_name='invoices')

    

    invoice_date = models.DateField(default=timezone.localdate)

    due_date = models.DateField(null=True, blank=True)

    supply_date = models.DateField(null=True, blank=True)

    payment_terms = models.CharField(max_length=50, choices=PAYMENT_TERMS_CHOICES, default='Due on Receipt')

    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='Issued')

    

    reference_number = models.CharField(max_length=100, blank=True, default='')

    customer_tax_number = models.CharField(max_length=100, blank=True, default='')

    billing_address = models.TextField(blank=True, default='')

    

    subtotal = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    discount_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=15.00)

    tax_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    total_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    

    bank_account = models.ForeignKey('BankAccount', on_delete=models.SET_NULL, null=True, blank=True, related_name='invoices')

    notes = models.TextField(blank=True, default='')

    terms_conditions = models.TextField(blank=True, default='')

    

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='invoices')

    created_by_staff = models.CharField(max_length=255, blank=True, default='')

    custom_fields = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-invoice_date', '-created_at']



    def __str__(self):

        return f"{self.invoice_number} - {self.customer.name} ({self.total_amount})"



class InvoiceItem(models.Model):

    invoice = models.ForeignKey(Invoice, on_delete=models.CASCADE, related_name='items')

    description = models.CharField(max_length=500)

    quantity = models.DecimalField(max_digits=12, decimal_places=2, default=1.00)

    unit = models.CharField(max_length=50, blank=True, default='Unit')

    unit_price = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    discount_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0.00)

    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=15.00)

    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    total = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    sort_order = models.PositiveIntegerField(default=0)



    class Meta:

        ordering = ['sort_order', 'id']



    def __str__(self):

        return f"{self.description} ({self.quantity} x {self.unit_price})"



class CustomerPayment(models.Model):

    PAYMENT_TYPE_CHOICES = (

        ('advance', 'Advance'),

        ('installment', 'Installment'),

        ('final', 'Final Payment'),

        ('credit_note', 'Credit Note'),

        ('refund', 'Customer Refund / Debit Payout'),

    )

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name='payments')

    job_order = models.ForeignKey(JobOrder, on_delete=models.SET_NULL, related_name='customer_payments', null=True, blank=True)

    invoice = models.ForeignKey(Invoice, on_delete=models.SET_NULL, null=True, blank=True, related_name='payments')

    amount = models.DecimalField(max_digits=12, decimal_places=2)

    payment_date = models.DateField()

    payment_type = models.CharField(max_length=20, choices=PAYMENT_TYPE_CHOICES, default='installment',

        help_text="Classification of this payment: advance, installment, final, or credit_note")

    notes = models.TextField(blank=True)

    custom_fields = models.JSONField(default=dict, blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='customer_payments')

    created_at = models.DateTimeField(auto_now_add=True)



    def __str__(self):

        return f"Payment {self.amount} by {self.customer.name} ({self.get_payment_type_display()})"



class VendorPayment(models.Model):

    vendor = models.ForeignKey(Vendor, on_delete=models.CASCADE, related_name='payments')

    job_order = models.ForeignKey(JobOrder, on_delete=models.SET_NULL, related_name='vendor_payments', null=True, blank=True)

    amount = models.DecimalField(max_digits=12, decimal_places=2)

    payment_date = models.DateField()

    notes = models.TextField(blank=True)

    custom_fields = models.JSONField(default=dict, blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='vendor_payments')

    created_at = models.DateTimeField(auto_now_add=True)



    def __str__(self):

        return f"Payment {self.amount} to {self.vendor.name}"



class ExpenseCategory(models.Model):

    name = models.CharField(max_length=100, unique=True)

    created_at = models.DateTimeField(auto_now_add=True)



    def __str__(self):

        return self.name



class ExpenseType(models.Model):

    name = models.CharField(max_length=100, unique=True)

    created_at = models.DateTimeField(auto_now_add=True)



    def __str__(self):

        return self.name



class Expense(models.Model):

    description = models.CharField(max_length=255)

    amount = models.DecimalField(max_digits=12, decimal_places=2)

    date = models.DateField()

    category = models.CharField(max_length=100, blank=True)

    type = models.CharField(max_length=100, blank=True)

    job_order = models.ForeignKey(JobOrder, on_delete=models.SET_NULL, null=True, blank=True, related_name='expenses')

    vendor = models.ForeignKey(Vendor, on_delete=models.SET_NULL, null=True, blank=True, related_name='expenses')

    is_opening_balance = models.BooleanField(default=False)

    custom_fields = models.JSONField(default=dict, blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='expenses')

    created_at = models.DateTimeField(auto_now_add=True)



    def __str__(self):

        return f"{self.description} - {self.amount}"



class SiteSettings(models.Model):

    company_name = models.CharField(max_length=255, default='Arab Season')

    legal_name_en = models.CharField(max_length=255, blank=True, default='')

    legal_name_ar = models.CharField(max_length=255, blank=True, default='')

    email = models.EmailField(default='ad@arabseason.net')

    phone = models.CharField(max_length=50, default='+965 57 5287 403')

    address = models.TextField(default='Saudi Arabia, Alsalihia Dist')

    currency = models.CharField(max_length=10, default='SAR')

    timezone = models.CharField(max_length=50, default='GST')

    date_format = models.CharField(max_length=50, default='DD/MM/YYYY')

    cr_number = models.CharField(max_length=100, blank=True, default='')

    tax_number = models.CharField(max_length=100, blank=True, default='')

    website = models.CharField(max_length=255, blank=True, default='www.arabseason.club')

    def __str__(self):

        return "Site Settings"



class Labour(models.Model):

    STATUS_CHOICES = (

        ('pending', 'Pending'),

        ('partially_paid', 'Partially Paid'),

        ('paid', 'Paid'),

    )

    vendor = models.ForeignKey(Vendor, on_delete=models.SET_NULL, null=True, blank=True, related_name='labours')

    name = models.CharField(max_length=255)

    phone = models.CharField(max_length=50, blank=True, default='')

    work_done = models.TextField(blank=True, default='')

    payment_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00) # Total amount agreed

    paid_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00) # Paid amount so far

    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='pending')

    date = models.DateField()

    due_date = models.DateField(null=True, blank=True)

    notes = models.TextField(blank=True, default='')

    job_order = models.ForeignKey(JobOrder, on_delete=models.SET_NULL, null=True, blank=True, related_name='labours')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='labours')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-date', '-created_at']



    def __str__(self):

        return f"{self.name} - {self.work_done[:30] if self.work_done else 'Labour'}"



class PaymentRequest(models.Model):

    STATUS_CHOICES = (

        ('Pending', 'Pending'),

        ('Approved', 'Approved'),

        ('Rejected', 'Rejected'),

    )

    title = models.CharField(max_length=255)

    vendor = models.ForeignKey(Vendor, on_delete=models.SET_NULL, null=True, blank=True, related_name='payment_requests')

    amount = models.DecimalField(max_digits=12, decimal_places=2)

    description = models.TextField(blank=True)

    requested_by = models.CharField(max_length=255)

    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='Pending')

    admin_note = models.TextField(blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='payment_requests')

    created_at = models.DateTimeField(auto_now_add=True)



    def __str__(self):

        return f"Request {self.title} - {self.status}"



class ExcludedJobTitle(models.Model):

    title = models.CharField(max_length=255, unique=True)

    created_at = models.DateTimeField(auto_now_add=True)



    def __str__(self):

        return self.title



class PlanningTool(models.Model):

    name = models.CharField(max_length=255, unique=True)

    created_at = models.DateTimeField(auto_now_add=True)



    class Meta:

        ordering = ['name']



    def __str__(self):

        return self.name



class PlanningWorker(models.Model):

    name = models.CharField(max_length=255, unique=True)

    created_at = models.DateTimeField(auto_now_add=True)



    class Meta:

        ordering = ['name']



    def __str__(self):

        return self.name



class ProjectPlan(models.Model):

    STATUS_CHOICES = (

        ('Planned', 'Planned'),

        ('In Progress', 'In Progress'),

        ('Completed', 'Completed'),

        ('On Hold', 'On Hold'),

    )

    title = models.CharField(max_length=255)

    job_order = models.ForeignKey(JobOrder, on_delete=models.SET_NULL, null=True, blank=True, related_name='project_plans')

    description = models.TextField(blank=True)

    tools = models.JSONField(default=list, blank=True)

    workers = models.JSONField(default=list, blank=True)

    images = models.JSONField(default=list, blank=True)

    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='Planned')

    start_date = models.DateField(null=True, blank=True)

    end_date = models.DateField(null=True, blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='project_plans')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-created_at']



    def __str__(self):

        return self.title



class SalaryPayment(models.Model):
    staff = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name='salary_vouchers')
    staff_name = models.CharField(max_length=255)

    paid_month = models.CharField(max_length=50)

    base_salary = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    overtime_hours = models.DecimalField(max_digits=8, decimal_places=2, default=0.00)

    overtime_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    total_salary = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    amount = models.DecimalField(max_digits=12, decimal_places=2)  # Amount Paid

    payment_date = models.DateField()

    description = models.TextField(blank=True)

    created_via = models.CharField(
        max_length=20,
        default='salary',
        choices=[('salary', 'Salary Page'), ('cashbook', 'Cashbook')]
    )

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='salary_payments')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-payment_date', '-created_at']



    def __str__(self):

        return f"{self.staff_name} - {self.paid_month}: {self.amount}"



class CashBook(models.Model):

    name = models.CharField(max_length=255)

    description = models.TextField(blank=True)

    opening_balance = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    currency = models.CharField(max_length=10, default='SAR')

    color = models.CharField(max_length=50, default='#3b82f6')

    icon = models.CharField(max_length=50, default='book')

    is_archived = models.BooleanField(default=False)

    linked_year = models.IntegerField(null=True, blank=True, default=None)

    linked_months = models.JSONField(default=list, blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbooks')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-created_at']



    def __str__(self):

        return self.name



class CashBookEntry(models.Model):

    ENTRY_TYPE_CHOICES = (

        ('in', 'Cash In'),

        ('out', 'Cash Out'),

    )

    cashbook = models.ForeignKey(CashBook, on_delete=models.SET_NULL, null=True, blank=True, related_name='entries')

    entry_type = models.CharField(max_length=10, choices=ENTRY_TYPE_CHOICES)

    amount = models.DecimalField(max_digits=12, decimal_places=2)

    date = models.DateField(default=timezone.now)

    time = models.TimeField(null=True, blank=True)

    category = models.CharField(max_length=100, blank=True)

    remark = models.TextField(blank=True)

    party_name = models.CharField(max_length=255, blank=True)

    payment_mode = models.CharField(max_length=50, default='Petty Cash')

    transaction_type = models.CharField(max_length=50, default='Petty Cash', blank=True)

    bank_account = models.ForeignKey('BankAccount', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    bank_account_name = models.CharField(max_length=255, blank=True, default='')

    petty_cash_account = models.ForeignKey('PettyCashAccount', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    petty_cash_account_name = models.CharField(max_length=255, blank=True, default='')

    APPROVAL_STATUS_CHOICES = (

        ('approved', 'Approved'),

        ('pending', 'Pending Approval'),

        ('rejected', 'Rejected'),

    )

    approval_status = models.CharField(max_length=20, choices=APPROVAL_STATUS_CHOICES, default='approved')

    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='approved_cashbook_entries')

    approved_at = models.DateTimeField(null=True, blank=True)

    vendor = models.ForeignKey('Vendor', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    vendor_payment = models.ForeignKey('VendorPayment', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    customer = models.ForeignKey('Customer', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    job_order = models.ForeignKey('JobOrder', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    pending_job_order = models.ForeignKey('PendingJobOrder', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    customer_payment = models.ForeignKey('CustomerPayment', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    debit_type = models.CharField(max_length=50, blank=True, default='')

    staff_user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='salary_cashbook_entries')

    staff_name = models.CharField(max_length=255, blank=True, default='')

    paid_month = models.CharField(max_length=50, blank=True, default='')

    salary_payment = models.ForeignKey('SalaryPayment', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    expense = models.ForeignKey('Expense', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    labour = models.ForeignKey('Labour', on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    reference_number = models.CharField(max_length=100, blank=True)

    custom_fields = models.JSONField(default=dict, blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='cashbook_entries')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-date', '-created_at']



    def __str__(self):

        cb_name = self.cashbook.name if self.cashbook else "Cash Ledger"

        return f"{self.entry_type.upper()} {self.amount} ({cb_name})"






class Shift(models.Model):
    OT_MODE_CHOICES = (
        ('BEYOND_TOTAL', 'Beyond Scheduled Total Hours'),
        ('OUTSIDE_SEGMENTS', 'Outside Scheduled Windows'),
    )
    OT_THRESHOLD_MODE_CHOICES = (
        ('ALL_OR_NOTHING', 'All-or-Nothing (All extra time counted once passed threshold)'),
        ('DEDUCT_BUFFER', 'Deductible Buffer (Only extra minutes exceeding threshold counted)'),
    )
    LATE_COUNT_MODE_CHOICES = (
        ('FULL_AFTER_GRACE', 'Count Full Minutes From Start After Grace Breached'),
        ('BEYOND_GRACE', 'Count Only Minutes Beyond Grace Period'),
    )

    name = models.CharField(max_length=100)
    code = models.CharField(max_length=50, unique=True)
    description = models.TextField(blank=True, default='')
    weekly_off = models.JSONField(default=list, help_text="List of weekly off weekday numbers or names [4, 'Friday']")
    grace_in = models.IntegerField(default=15, help_text="Grace period in minutes for late arrival")
    grace_out = models.IntegerField(default=15, help_text="Grace period in minutes for early departure")
    grace_deductible = models.BooleanField(default=False, help_text="If False, full arrival delta is recorded as late once grace is breached. If True, only minutes exceeding grace are recorded.")
    late_count_mode = models.CharField(max_length=30, choices=LATE_COUNT_MODE_CHOICES, default='FULL_AFTER_GRACE')
    gap_paid = models.BooleanField(default=False, help_text="Whether time worked during shift gap is paid as regular time")
    ot_mode = models.CharField(max_length=30, choices=OT_MODE_CHOICES, default='BEYOND_TOTAL')
    ot_threshold_mode = models.CharField(max_length=30, choices=OT_THRESHOLD_MODE_CHOICES, default='ALL_OR_NOTHING')
    ot_after_minutes = models.IntegerField(default=30, help_text="Minutes after scheduled hours required before overtime begins accruing")
    ot_rounding = models.IntegerField(default=15, help_text="Round overtime to nearest N minutes (e.g. 15)")
    half_day_hours = models.DecimalField(max_digits=5, decimal_places=2, default=4.00)
    absent_hours = models.DecimalField(max_digits=5, decimal_places=2, default=2.00)
    max_segment_hours = models.DecimalField(max_digits=5, decimal_places=2, default=8.00)
    is_default = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    version = models.IntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name', 'id']

    def __str__(self):
        return f"{self.name} ({self.code})"


class ShiftSegment(models.Model):
    shift = models.ForeignKey(Shift, on_delete=models.CASCADE, related_name='segments')
    order = models.IntegerField(default=1)
    name = models.CharField(max_length=100, blank=True, default='Shift Segment')
    start_time = models.TimeField()
    end_time = models.TimeField()
    crosses_midnight = models.BooleanField(default=False)
    tolerance_early_in = models.IntegerField(default=90, help_text="Max minutes before start time an IN punch will associate with this segment")
    tolerance_late_out = models.IntegerField(default=180, help_text="Max minutes after end time an OUT punch will associate with this segment")

    class Meta:
        ordering = ['shift', 'order', 'start_time']

    def __str__(self):
        return f"{self.shift.name} - Segment {self.order} ({self.start_time} - {self.end_time})"


class ShiftAssignment(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='shift_assignments')
    shift = models.ForeignKey(Shift, on_delete=models.CASCADE, related_name='user_assignments')
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    notes = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-effective_from', 'user']

    def __str__(self):
        return f"{self.user.username} -> {self.shift.name} (from {self.effective_from})"


class ShiftOverride(models.Model):
    SCOPE_CHOICES = (
        ('all', 'All Employees'),
        ('group', 'Department / Role Group'),
        ('user', 'Specific User'),
    )

    scope = models.CharField(max_length=20, choices=SCOPE_CHOICES, default='all')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True, related_name='shift_overrides')
    target_role = models.CharField(max_length=50, blank=True, default='', help_text="Target role if scope is group")
    shift = models.ForeignKey(Shift, on_delete=models.CASCADE, related_name='overrides')
    date_from = models.DateField()
    date_to = models.DateField()
    reason = models.CharField(max_length=255, help_text="e.g. Ramadan Hours, Emergency Schedule")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date_from']

    def __str__(self):
        return f"{self.reason} ({self.date_from} to {self.date_to}) -> {self.shift.name}"


class Holiday(models.Model):
    date = models.DateField(unique=True)
    name = models.CharField(max_length=150)
    is_paid = models.BooleanField(default=True)
    ot_multiplier = models.DecimalField(max_digits=4, decimal_places=2, default=1.50)

    class Meta:
        ordering = ['date']

    def __str__(self):
        return f"{self.date} - {self.name}"


class PayrollSettings(models.Model):
    OT_RATE_MODE_CHOICES = (
        ('PER_EMPLOYEE_HOURLY', 'Per-Employee Hourly Rate (From EmployeeOTRate Table)'),
        ('FIXED_HOURLY', 'Fixed Flat Hourly SAR Rate for All Staff'),
        ('MULTIPLIER', 'Base Salary Multiplier (Formula: Wage Basis / Divisor x Multiplier)'),
    )
    WAGE_BASIS_CHOICES = (
        ('basic', 'Basic Salary Only'),
        ('total', 'Total Salary (Basic + Allowances)'),
    )
    HOURS_SOURCE_CHOICES = (
        ('shift', 'Scheduled Shift Total Hours'),
        ('fixed', 'Fixed Working Hours Per Day'),
    )
    LATE_COUNT_MODE_CHOICES = (
        ('FULL_AFTER_GRACE', 'Count Full Minutes From Start After Grace Breached'),
        ('BEYOND_GRACE', 'Count Only Minutes Beyond Grace Period'),
    )

    ot_rate_mode = models.CharField(max_length=30, choices=OT_RATE_MODE_CHOICES, default='PER_EMPLOYEE_HOURLY')
    ot_fixed_rate = models.DecimalField(max_digits=10, decimal_places=2, default=15.00, help_text="Flat hourly OT rate in SAR when in FIXED_HOURLY mode")
    rest_day_fixed_rate = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, help_text="Rest day flat hourly OT rate in SAR. Falls back to ot_fixed_rate if null")
    holiday_fixed_rate = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, help_text="Holiday flat hourly OT rate in SAR. Falls back to ot_fixed_rate if null")
    currency = models.CharField(max_length=10, default='SAR')
    drift_threshold_minutes = models.IntegerField(default=5, help_text="Max acceptable difference in minutes between kiosk device time and server time")

    ot_multiplier = models.DecimalField(max_digits=4, decimal_places=2, default=1.50, help_text="Overtime multiplier (used in MULTIPLIER mode)")
    rest_day_multiplier = models.DecimalField(max_digits=4, decimal_places=2, default=1.50)
    holiday_multiplier = models.DecimalField(max_digits=4, decimal_places=2, default=1.50)
    hourly_divisor = models.IntegerField(default=240, help_text="Divisor to calculate hourly rate: monthly wage / divisor (e.g. 240 for 30x8)")
    working_days_per_month = models.IntegerField(default=30)
    scheduled_hours_per_day = models.DecimalField(max_digits=4, decimal_places=2, default=8.00)
    wage_basis = models.CharField(max_length=20, choices=WAGE_BASIS_CHOICES, default='basic')
    hours_per_day_source = models.CharField(max_length=20, choices=HOURS_SOURCE_CHOICES, default='shift')
    late_deduction_enabled = models.BooleanField(default=False)
    late_deduction_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0.00)
    late_count_mode = models.CharField(max_length=30, choices=LATE_COUNT_MODE_CHOICES, default='FULL_AFTER_GRACE')
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Payroll Settings"
        verbose_name_plural = "Payroll Settings"

    @classmethod
    def get_settings(cls):
        obj, _ = cls.objects.get_or_create(id=1)
        return obj


class EmployeeOTRate(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='ot_rates')
    hourly_rate = models.DecimalField(max_digits=10, decimal_places=2, help_text="Standard hourly OT rate in SAR")
    rest_day_rate = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, help_text="Rest day (Friday) hourly OT rate. Falls back to hourly_rate if null")
    holiday_rate = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, help_text="Holiday hourly OT rate. Falls back to hourly_rate if null")
    effective_from = models.DateField()
    effective_to = models.DateField(null=True, blank=True)
    set_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    set_at = models.DateTimeField(auto_now_add=True)
    note = models.CharField(max_length=255, blank=True, default='')

    class Meta:
        ordering = ['-effective_from', 'user']

    def clean(self):
        from django.core.exceptions import ValidationError
        import datetime
        if self.effective_to and self.effective_to < self.effective_from:
            raise ValidationError("effective_to cannot be earlier than effective_from")
        
        # Check for overlapping ranges for the same user
        qs = EmployeeOTRate.objects.filter(user=self.user)
        if self.pk:
            qs = qs.exclude(pk=self.pk)
        
        for other in qs:
            other_start = other.effective_from
            other_end = other.effective_to or datetime.date(9999, 12, 31)
            my_start = self.effective_from
            my_end = self.effective_to or datetime.date(9999, 12, 31)

            if my_start <= other_end and my_end >= other_start:
                raise ValidationError(f"Overlapping OT rate range with existing period ({other.effective_from} to {other.effective_to or 'ongoing'})")

    def save(self, *args, **kwargs):
        self.clean()
        super().save(*args, **kwargs)

    def get_effective_rate(self, day_type='REGULAR'):
        if day_type == 'REST_DAY' and self.rest_day_rate is not None:
            return self.rest_day_rate
        elif day_type == 'HOLIDAY' and self.holiday_rate is not None:
            return self.holiday_rate
        return self.hourly_rate

    def __str__(self):
        return f"{self.user.username}: {self.hourly_rate} SAR/hr (from {self.effective_from})"


class AuditLog(models.Model):
    action = models.CharField(max_length=100) # e.g. RATE_CHANGE, OT_APPROVAL, MANUAL_EDIT, RECALCULATION
    model_name = models.CharField(max_length=100)
    record_id = models.CharField(max_length=100, blank=True, default='')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    old_value = models.JSONField(default=dict, blank=True)
    new_value = models.JSONField(default=dict, blank=True)
    note = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"[{self.created_at}] {self.action} on {self.model_name} #{self.record_id} by {self.user}" 


class StaffPunch(models.Model):
    SOURCE_CHOICES = (
        ('kiosk_mfs110', 'Kiosk Mantra MFS110 (L1 RD Service)'),
        ('kiosk_mfs100', 'Kiosk Mantra MFS100 (L0 Direct Native)'),
        ('manual', 'Manual Punch Entry'),
    )
    PUNCH_TYPE_CHOICES = (
        ('IN', 'Punch IN'),
        ('OUT', 'Punch OUT'),
        ('AUTO', 'Auto Resolved'),
    )

    client_punch_id = models.CharField(max_length=100, unique=True, db_index=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='raw_punches')
    staff_name = models.CharField(max_length=255)
    employee_code = models.CharField(max_length=50, blank=True, default='')
    device_time = models.DateTimeField(db_index=True)
    server_received_at = models.DateTimeField(auto_now_add=True)
    device_serial = models.CharField(max_length=100, blank=True, default='')
    device_model = models.CharField(max_length=50, blank=True, default='MFS110')
    match_score = models.IntegerField(default=0)
    source = models.CharField(max_length=30, choices=SOURCE_CHOICES, default='kiosk_mfs110')
    punch_type = models.CharField(max_length=10, choices=PUNCH_TYPE_CHOICES, default='AUTO')
    is_recalculated = models.BooleanField(default=False)
    has_clock_drift = models.BooleanField(default=False)
    clock_drift_seconds = models.IntegerField(default=0)
    raw_payload = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ['-device_time', '-id']

    def __str__(self):
        return f"{self.staff_name} - {self.device_time.strftime('%Y-%m-%d %H:%M:%S')} ({self.punch_type})"


class StaffTimesheet(models.Model):
    STATUS_CHOICES = (
        ('PRESENT', 'Present'),
        ('HALF_DAY', 'Half Day'),
        ('ABSENT', 'Absent'),
        ('ON_LEAVE', 'On Leave'),
        ('REST_DAY', 'Rest Day'),
        ('HOLIDAY', 'Holiday'),
    )
    SOURCE_CHOICES = (
        ('BIOMETRIC', 'Biometric Kiosk'),
        ('MANUAL', 'Manual Entry'),
        ('GENERATED', 'Bulk Generated'),
    )
    OT_STATUS_CHOICES = (
        ('PENDING', 'Pending Approval'),
        ('APPROVED', 'Approved'),
        ('REJECTED', 'Rejected'),
        ('RATE_MISSING', 'Rate Missing (Blocks Approval)'),
    )
    DAY_TYPE_CHOICES = (
        ('REGULAR', 'Regular Shift'),
        ('REST_DAY', 'Rest Day (Weekly Off)'),
        ('HOLIDAY', 'Holiday'),
    )

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='timesheets')
    staff_name = models.CharField(max_length=255)
    date = models.DateField(db_index=True)
    in_time = models.CharField(max_length=50, blank=True, default='')
    lunch_time = models.CharField(max_length=50, blank=True, default='')
    out_time = models.CharField(max_length=50, blank=True, default='')
    debit = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    credit = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)
    overtime_hours = models.DecimalField(max_digits=8, decimal_places=2, default=0.00)
    overtime_text = models.CharField(max_length=50, blank=True, default='')
    ot_details = models.TextField(blank=True, default='')
    is_off_day = models.BooleanField(default=False)

    # Extended Fields for Biometric & Rules Integration
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PRESENT')
    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default='MANUAL')
    shift = models.ForeignKey(Shift, on_delete=models.SET_NULL, null=True, blank=True, related_name='timesheets')
    shift_version = models.IntegerField(default=1)
    total_worked_minutes = models.IntegerField(default=0)
    total_late_minutes = models.IntegerField(default=0)
    total_early_leave_minutes = models.IntegerField(default=0)
    ot_status = models.CharField(max_length=20, choices=OT_STATUS_CHOICES, default='PENDING')
    ot_day_type = models.CharField(max_length=20, choices=DAY_TYPE_CHOICES, default='REGULAR')
    ot_approved_rate = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    ot_rate_row = models.ForeignKey('EmployeeOTRate', on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    ot_rate_source = models.CharField(max_length=255, blank=True, default='')
    ot_approved_hours = models.DecimalField(max_digits=8, decimal_places=2, default=0.00)
    ot_approved_amount = models.DecimalField(max_digits=10, decimal_places=2, default=0.00)
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='approved_timesheets')
    approved_at = models.DateTimeField(null=True, blank=True)
    has_clock_drift = models.BooleanField(default=False)
    shift_id_snapshot = models.IntegerField(null=True, blank=True)
    shift_version_snapshot = models.IntegerField(default=1)
    is_locked = models.BooleanField(default=False, help_text="Locked once monthly payroll voucher is generated")
    audit_log = models.JSONField(default=list, blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='created_timesheets')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['date', 'created_at', 'id']

    def __str__(self):
        return f"{self.staff_name} - {self.date}"


class TimesheetSegment(models.Model):
    STATUS_CHOICES = (
        ('OK', 'OK'),
        ('INCOMPLETE', 'Incomplete (Missing IN or OUT)'),
        ('MANUAL', 'Manual Override'),
    )

    timesheet = models.ForeignKey(StaffTimesheet, on_delete=models.CASCADE, related_name='segments')
    order = models.IntegerField(default=1)
    shift_segment = models.ForeignKey(ShiftSegment, on_delete=models.SET_NULL, null=True, blank=True)
    in_time = models.CharField(max_length=50, blank=True, default='')
    out_time = models.CharField(max_length=50, blank=True, default='')
    in_punch = models.ForeignKey(StaffPunch, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    out_punch = models.ForeignKey(StaffPunch, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    worked_minutes = models.IntegerField(default=0)
    late_minutes = models.IntegerField(default=0)
    early_leave_minutes = models.IntegerField(default=0)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='OK')

    class Meta:
        ordering = ['timesheet', 'order']

    def __str__(self):
        return f"{self.timesheet} - Segment {self.order} [{self.in_time} - {self.out_time}] ({self.status})"


class KioskHeartbeat(models.Model):
    device_serial = models.CharField(max_length=100, unique=True)
    device_model = models.CharField(max_length=100, default='Mantra MFS110')
    app_version = models.CharField(max_length=50, default='1.0.0')
    scanner_connected = models.BooleanField(default=True)
    pending_sync_count = models.IntegerField(default=0)
    last_punch_at = models.DateTimeField(null=True, blank=True)
    last_seen_at = models.DateTimeField(auto_now=True)
    ip_address = models.CharField(max_length=100, blank=True, default='')

    class Meta:
        ordering = ['-last_seen_at']

    @property
    def is_online(self):
        from django.utils import timezone
        import datetime
        return self.last_seen_at >= timezone.now() - datetime.timedelta(seconds=180)


class BiometricEnrollment(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='biometric_enrollment')
    finger_count = models.IntegerField(default=0)
    device_serial = models.CharField(max_length=100, blank=True, default='')
    enrolled_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.user.username}: {self.finger_count} finger(s)"


class BankAccount(models.Model):

    STATUS_CHOICES = (

        ('Active', 'Active'),

        ('Inactive', 'Inactive'),

    )

    bank_name = models.CharField(max_length=255)

    account_number = models.CharField(max_length=100)

    account_holder_name = models.CharField(max_length=255, blank=True, default='')

    iban = models.CharField(max_length=100, blank=True, default='')

    branch_name = models.CharField(max_length=255, blank=True, default='')

    balance = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    currency = models.CharField(max_length=10, default='SAR')

    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='Active')

    notes = models.TextField(blank=True, default='')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='bank_accounts')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-created_at']



    def __str__(self):

        return f"{self.bank_name} - {self.account_number} ({self.balance} {self.currency})"





class PettyCashAccount(models.Model):

    STATUS_CHOICES = (

        ('Active', 'Active'),

        ('Inactive', 'Inactive'),

    )

    name = models.CharField(max_length=255)

    holder_name = models.CharField(max_length=255, blank=True, default='')

    balance = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    currency = models.CharField(max_length=10, default='SAR')

    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='Active')

    notes = models.TextField(blank=True, default='')

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='owned_petty_cash_accounts')

    is_funding_source = models.BooleanField(default=False, db_index=True, help_text="Designates this account as an admin funding source for staff allowances")

    primary_user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='primary_petty_cash_account', help_text="Explicit staff user for whom this is the primary petty cash account")

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='petty_cash_accounts')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-created_at']



    def __str__(self):

        return f"{self.name} ({self.balance} {self.currency})"





class CustomFormField(models.Model):

    FORM_TYPE_CHOICES = (

        ('job_order', 'Job Order'),

        ('customer_payment', 'Customer Payment'),

        ('invoice', 'Invoice'),

        ('expense', 'Expense'),

        ('customer', 'Customer'),

        ('estimation', 'Estimation'),

        ('cashbook', 'Cashbook'),

        ('quotation', 'Quotation'),

        ('credit_note', 'Credit Note'),

        ('delivery_note', 'Delivery Note'),

    )

    FIELD_TYPE_CHOICES = (

        ('text', 'Text'),

        ('number', 'Number'),

        ('date', 'Date'),

        ('dropdown', 'Dropdown / Select'),

        ('textarea', 'Text Area'),

        ('checkbox', 'Checkbox / Yes-No'),

    )

    form_type = models.CharField(max_length=50, choices=FORM_TYPE_CHOICES)

    label = models.CharField(max_length=255)

    name = models.CharField(max_length=100)  # Slug / identifier key (e.g. site_supervisor)

    field_type = models.CharField(max_length=50, choices=FIELD_TYPE_CHOICES, default='text')

    placeholder = models.CharField(max_length=255, blank=True, default='')

    options = models.JSONField(default=list, blank=True)  # List of string options for dropdown

    default_value = models.CharField(max_length=255, blank=True, default='')

    is_required = models.BooleanField(default=False)

    show_in_table = models.BooleanField(default=False)

    order = models.PositiveIntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['order', 'id']

        unique_together = ('form_type', 'name')



    def __str__(self):

        return f"{self.get_form_type_display()}: {self.label} ({self.name})"





class MaterialCategory(models.Model):

    name = models.CharField(max_length=255, unique=True)

    description = models.TextField(blank=True, default='')

    color = models.CharField(max_length=50, blank=True, default='#2563eb')

    icon = models.CharField(max_length=50, blank=True, default='Layers')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['name']

        verbose_name_plural = 'Material Categories'



    def __str__(self):

        return self.name





class Material(models.Model):

    CALC_CHOICES = (

        ('unit', 'Unit Based (Qty ├ù Price)'),

        ('area', 'Area Based (Width ├ù Height ├ù Qty ├ù Sq.m Price)'),

        ('fixed', 'Fixed / Flat Rate'),

    )

    name = models.CharField(max_length=255)

    category = models.ForeignKey(MaterialCategory, on_delete=models.SET_NULL, null=True, blank=True, related_name='materials')

    measurements = models.CharField(max_length=255, blank=True, default='')

    unit = models.CharField(max_length=50, default='pcs')

    customer_price = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    calculation_type = models.CharField(max_length=50, choices=CALC_CHOICES, default='unit')

    shop_prices = models.JSONField(default=list, blank=True)

    notes = models.TextField(blank=True, default='')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='created_materials')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['category__name', 'name']



    def __str__(self):

        return f"{self.name} ({self.measurements})" if self.measurements else self.name



    @property

    def lowest_shop_price(self):

        if not self.shop_prices or not isinstance(self.shop_prices, list):

            return None

        valid = []

        for p in self.shop_prices:

            if isinstance(p, dict):

                try:

                    price_val = p.get('price')

                    if price_val is not None:

                        num = float(price_val)

                        if num > 0:

                            valid.append(num)

                except (ValueError, TypeError):

                    pass

            elif isinstance(p, (int, float)) and p > 0:

                valid.append(float(p))

            elif isinstance(p, str):

                try:

                    num = float(p.strip())

                    if num > 0:

                        valid.append(num)

                except (ValueError, TypeError):

                    pass

        return min(valid) if valid else None







class Estimation(models.Model):

    STATUS_CHOICES = (

        ('Draft', 'Draft'),

        ('Sent', 'Sent to Client'),

        ('Approved', 'Approved'),

        ('Rejected', 'Rejected'),

        ('Converted to Job', 'Converted to Job'),

    )

    estimate_number = models.CharField(max_length=50, unique=True, blank=True)

    title = models.CharField(max_length=255)

    customer = models.ForeignKey(Customer, on_delete=models.SET_NULL, null=True, blank=True, related_name='estimations')

    client_name = models.CharField(max_length=255, blank=True, default='')

    client_contact = models.CharField(max_length=255, blank=True, default='')

    date = models.DateField(default=timezone.now)

    valid_until = models.DateField(null=True, blank=True)

    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='Draft')

    sections_list = models.JSONField(default=list, blank=True)

    calculation_settings = models.JSONField(default=dict, blank=True)

    subtotal_cost = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    subtotal_price = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    total_price = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    margin_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    margin_percentage = models.DecimalField(max_digits=6, decimal_places=2, default=0.00)

    notes = models.TextField(blank=True, default='')

    converted_job = models.ForeignKey(JobOrder, on_delete=models.SET_NULL, null=True, blank=True, related_name='source_estimations')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='created_estimations')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-created_at']



    def __str__(self):

        return f"{self.estimate_number} - {self.title}"





class EstimationItem(models.Model):

    estimation = models.ForeignKey(Estimation, on_delete=models.CASCADE, related_name='items')

    material = models.ForeignKey(Material, on_delete=models.SET_NULL, null=True, blank=True, related_name='estimation_items')

    section_name = models.CharField(max_length=255, blank=True, default='General')

    item_name = models.CharField(max_length=255)

    measurements = models.CharField(max_length=255, blank=True, default='')

    quantity = models.DecimalField(max_digits=10, decimal_places=2, default=1.00)

    unit = models.CharField(max_length=50, default='pcs')

    calculation_type = models.CharField(max_length=50, default='unit')

    width = models.DecimalField(max_digits=10, decimal_places=2, default=0.00, blank=True)

    height = models.DecimalField(max_digits=10, decimal_places=2, default=0.00, blank=True)

    selected_shop_name = models.CharField(max_length=255, blank=True, default='')

    unit_cost = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    total_cost = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    unit_price = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    total_price = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    margin = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    notes = models.TextField(blank=True, default='')

    sort_order = models.PositiveIntegerField(default=0)



    class Meta:

        ordering = ['section_name', 'sort_order', 'id']



    def __str__(self):

        return f"{self.item_name} (x{self.quantity})"





class Quotation(models.Model):

    STATUS_CHOICES = (

        ('Draft', 'Draft'),

        ('Sent', 'Sent'),

        ('Accepted', 'Accepted'),

        ('Declined', 'Declined'),

        ('Converted to Invoice', 'Converted to Invoice'),

        ('Expired', 'Expired'),

    )

    PAYMENT_TERMS_CHOICES = (

        ('Due on Receipt', 'Due on Receipt'),

        ('Net 15', 'Net 15'),

        ('Net 30', 'Net 30'),

        ('Net 45', 'Net 45'),

        ('Net 60', 'Net 60'),

        ('Custom', 'Custom'),

    )

    quotation_number = models.CharField(max_length=100, unique=True)

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name='quotations')

    job_order = models.ForeignKey(JobOrder, on_delete=models.SET_NULL, null=True, blank=True, related_name='quotations')

    

    quotation_date = models.DateField(default=timezone.localdate)

    valid_until = models.DateField(null=True, blank=True)

    payment_terms = models.CharField(max_length=50, choices=PAYMENT_TERMS_CHOICES, default='Due on Receipt')

    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='Draft')

    

    reference_number = models.CharField(max_length=100, blank=True, default='')

    customer_tax_number = models.CharField(max_length=100, blank=True, default='')

    billing_address = models.TextField(blank=True, default='')

    

    subtotal = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    discount_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=15.00)

    tax_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    total_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    

    bank_account = models.ForeignKey('BankAccount', on_delete=models.SET_NULL, null=True, blank=True, related_name='quotations')

    notes = models.TextField(blank=True, default='')

    terms_conditions = models.TextField(blank=True, default='')

    

    converted_invoice = models.ForeignKey('Invoice', on_delete=models.SET_NULL, null=True, blank=True, related_name='source_quotations')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='quotations')

    created_by_staff = models.CharField(max_length=255, blank=True, default='')

    custom_fields = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-quotation_date', '-created_at']



    def __str__(self):

        return f"{self.quotation_number} - {self.customer.name} ({self.total_amount})"





class QuotationItem(models.Model):

    quotation = models.ForeignKey(Quotation, on_delete=models.CASCADE, related_name='items')

    description = models.CharField(max_length=500)

    quantity = models.DecimalField(max_digits=12, decimal_places=2, default=1.00)

    unit = models.CharField(max_length=50, blank=True, default='Unit')

    unit_price = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    discount_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0.00)

    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=15.00)

    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    total = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    sort_order = models.PositiveIntegerField(default=0)



    class Meta:

        ordering = ['sort_order', 'id']



    def __str__(self):

        return f"{self.description} ({self.quantity} x {self.unit_price})"





class CreditNote(models.Model):

    STATUS_CHOICES = (

        ('Draft', 'Draft'),

        ('Issued', 'Issued'),

        ('Applied', 'Applied'),

        ('Refunded', 'Refunded'),

        ('Cancelled', 'Cancelled'),

    )

    REASON_CHOICES = (

        ('Sales Return', 'Sales Return'),

        ('Overbilled / Pricing Error', 'Overbilled / Pricing Error'),

        ('Defective / Damaged Goods', 'Defective / Damaged Goods'),

        ('Service Cancellation', 'Service Cancellation'),

        ('Goodwill / Rebate', 'Goodwill / Rebate'),

        ('Other', 'Other'),

    )

    credit_note_number = models.CharField(max_length=100, unique=True)

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name='credit_notes')

    invoice = models.ForeignKey('Invoice', on_delete=models.SET_NULL, null=True, blank=True, related_name='credit_notes')

    

    credit_note_date = models.DateField(default=timezone.localdate)

    credit_reason = models.CharField(max_length=100, choices=REASON_CHOICES, default='Sales Return')

    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='Issued')

    

    reference_number = models.CharField(max_length=100, blank=True, default='')

    customer_tax_number = models.CharField(max_length=100, blank=True, default='')

    billing_address = models.TextField(blank=True, default='')

    

    subtotal = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    discount_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=15.00)

    tax_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    total_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    

    notes = models.TextField(blank=True, default='')

    terms_conditions = models.TextField(blank=True, default='')

    

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='credit_notes')

    created_by_staff = models.CharField(max_length=255, blank=True, default='')

    custom_fields = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-credit_note_date', '-created_at']



    def __str__(self):

        return f"{self.credit_note_number} - {self.customer.name} ({self.total_amount})"





class CreditNoteItem(models.Model):

    credit_note = models.ForeignKey(CreditNote, on_delete=models.CASCADE, related_name='items')

    description = models.CharField(max_length=500)

    quantity = models.DecimalField(max_digits=12, decimal_places=2, default=1.00)

    unit = models.CharField(max_length=50, blank=True, default='Unit')

    unit_price = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    discount_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0.00)

    tax_rate = models.DecimalField(max_digits=5, decimal_places=2, default=15.00)

    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    total = models.DecimalField(max_digits=14, decimal_places=2, default=0.00)

    sort_order = models.PositiveIntegerField(default=0)



    class Meta:

        ordering = ['sort_order', 'id']



    def __str__(self):

        return f"{self.description} ({self.quantity} x {self.unit_price})"





class DeliveryNote(models.Model):

    STATUS_CHOICES = (

        ('Draft', 'Draft'),

        ('Dispatched', 'Dispatched'),

        ('In Transit', 'In Transit'),

        ('Delivered', 'Delivered'),

        ('Signed & Returned', 'Signed & Returned'),

        ('Cancelled', 'Cancelled'),

    )

    delivery_note_number = models.CharField(max_length=100, unique=True)

    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name='delivery_notes')

    job_order = models.ForeignKey(JobOrder, on_delete=models.SET_NULL, null=True, blank=True, related_name='delivery_notes')

    invoice = models.ForeignKey('Invoice', on_delete=models.SET_NULL, null=True, blank=True, related_name='delivery_notes')

    

    delivery_date = models.DateField(default=timezone.localdate)

    dispatch_date = models.DateField(null=True, blank=True)

    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='Delivered')

    

    delivery_address = models.TextField(blank=True, default='')

    shipping_method = models.CharField(max_length=100, blank=True, default='')

    driver_name = models.CharField(max_length=255, blank=True, default='')

    driver_phone = models.CharField(max_length=50, blank=True, default='')

    vehicle_number = models.CharField(max_length=100, blank=True, default='')

    tracking_number = models.CharField(max_length=100, blank=True, default='')

    

    receiver_name = models.CharField(max_length=255, blank=True, default='')

    receiver_phone = models.CharField(max_length=50, blank=True, default='')

    customer_po_number = models.CharField(max_length=100, blank=True, default='')

    reference_number = models.CharField(max_length=100, blank=True, default='')

    

    show_prices = models.BooleanField(default=False)

    total_packages = models.PositiveIntegerField(default=1)

    notes = models.TextField(blank=True, default='')

    terms_conditions = models.TextField(blank=True, default='')

    

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='delivery_notes')

    created_by_staff = models.CharField(max_length=255, blank=True, default='')

    custom_fields = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-delivery_date', '-created_at']



    def __str__(self):

        return f"{self.delivery_note_number} - {self.customer.name}"





class DeliveryNoteItem(models.Model):

    delivery_note = models.ForeignKey(DeliveryNote, on_delete=models.CASCADE, related_name='items')

    description = models.CharField(max_length=500)

    quantity = models.DecimalField(max_digits=12, decimal_places=2, default=1.00)

    unit = models.CharField(max_length=50, blank=True, default='Unit')

    packages_count = models.CharField(max_length=100, blank=True, default='')

    package_type = models.CharField(max_length=100, blank=True, default='')

    unit_price = models.DecimalField(max_digits=12, decimal_places=2, default=0.00, blank=True)

    total = models.DecimalField(max_digits=14, decimal_places=2, default=0.00, blank=True)

    remarks = models.CharField(max_length=255, blank=True, default='')

    sort_order = models.PositiveIntegerField(default=0)



    class Meta:

        ordering = ['sort_order', 'id']



    def __str__(self):

        return f"{self.description} ({self.quantity} {self.unit})"





class Notification(models.Model):

    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notifications')

    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='sent_notifications')

    notification_type = models.CharField(max_length=50, default='general')

    title = models.CharField(max_length=255)

    message = models.TextField()

    action_type = models.CharField(max_length=50, blank=True, default='')

    action_data = models.JSONField(default=dict, blank=True)

    is_read = models.BooleanField(default=False)

    action_taken = models.CharField(max_length=50, blank=True, default='')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-created_at']



    def __str__(self):

        return f"{self.notification_type}: {self.title} -> {self.recipient.username}"





class RecycleBinItem(models.Model):

    ENTITY_TYPE_CHOICES = (

        ('cashbook_entry', 'Cashbook Transaction'),

        ('cashbook', 'Cash Book'),

        ('job_order', 'Job Order'),

        ('customer', 'Customer'),

        ('vendor', 'Vendor'),

        ('expense', 'Expense'),

        ('customer_payment', 'Customer Payment'),

        ('vendor_payment', 'Vendor Payment'),

        ('payment_request', 'Payment Request'),

        ('salary_payment', 'Salary Payment'),

        ('invoice', 'Invoice'),

        ('quotation', 'Quotation'),

        ('credit_note', 'Credit Note'),

        ('delivery_note', 'Delivery Note'),

        ('estimation', 'Estimation'),

        ('labour', 'Labour'),

        ('material', 'Material'),

        ('bank_account', 'Bank Account'),

        ('petty_cash', 'Petty Cash Account'),

        ('staff_timesheet', 'Staff Timesheet'),

        ('project_plan', 'Project Plan'),

        ('enquiry', 'Enquiry'),

        ('other', 'Other Record'),

    )



    entity_type = models.CharField(max_length=50, choices=ENTITY_TYPE_CHOICES, default='other')

    model_name = models.CharField(max_length=100)

    original_id = models.IntegerField(null=True, blank=True)

    item_name = models.CharField(max_length=255)

    item_summary = models.TextField(blank=True, default='')

    item_data = models.JSONField(default=dict)



    deleted_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='deleted_recycle_items')

    deleted_by_name = models.CharField(max_length=255, blank=True, default='')

    deleted_at = models.DateTimeField(auto_now_add=True)



    can_restore = models.BooleanField(default=True)

    is_restored = models.BooleanField(default=False)

    restored_at = models.DateTimeField(null=True, blank=True)

    restored_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')

    restored_by_name = models.CharField(max_length=255, blank=True, default='')



    class Meta:

        ordering = ['-deleted_at']

        indexes = [

            models.Index(fields=['entity_type', 'is_restored']),

            models.Index(fields=['-deleted_at']),

        ]



    def __str__(self):

        return f"{self.get_entity_type_display()}: {self.item_name} ({'Restored' if self.is_restored else 'In Bin'})"





class Salesperson(models.Model):

    name = models.CharField(max_length=255, unique=True)

    phone = models.CharField(max_length=50, blank=True, default='')

    email = models.EmailField(blank=True, default='')

    commission_rate = models.DecimalField(max_digits=5, decimal_places=2, default=0.00, blank=True, null=True, help_text="Commission % (optional)")

    is_active = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['name']



    def __str__(self):

        return self.name





class Enquiry(models.Model):

    CHANNEL_CHOICES = (

        ('whatsapp', 'WhatsApp'),

        ('phone_call', 'Phone Call'),

        ('email', 'Email'),

        ('walk_in', 'Walk-in'),

        ('website', 'Website / Online'),

        ('other', 'Other'),

    )



    STATUS_CHOICES = (

        ('enquiry', 'New Enquiry'),

        ('quotation_pending', 'Quotation Pending'),

        ('quotation_sent', 'Quotation Sent'),

        ('under_followup', 'Under Follow-up'),

        ('converted', 'Lead Converted'),

        ('cancelled', 'Cancelled / Lost'),

    )



    CANCELLATION_REASON_CHOICES = (

        ('price_high', 'Price Too High / Competitor Cheaper'),

        ('client_postponed', 'Client Postponed / Event Cancelled'),

        ('unresponsive', 'Client Unresponsive'),

        ('specs_unmet', 'Specifications Could Not Be Met'),

        ('turnaround_time', 'Delivery Time / Deadline Too Tight'),

        ('other', 'Other Reason'),

    )



    enquiry_number = models.CharField(max_length=50, unique=True, blank=True)

    customer = models.ForeignKey(Customer, on_delete=models.SET_NULL, null=True, blank=True, related_name='enquiries')

    customer_name = models.CharField(max_length=255, blank=True, help_text="Prospect name if not existing customer")

    salesperson = models.ForeignKey('Salesperson', on_delete=models.SET_NULL, null=True, blank=True, related_name='enquiries', help_text="Salesperson who brought the lead")

    salesperson_name = models.CharField(max_length=255, blank=True, default='', help_text="Cached/historical salesperson name")

    phone = models.CharField(max_length=50, blank=True)

    email = models.CharField(max_length=150, blank=True)

    channel = models.CharField(max_length=30, choices=CHANNEL_CHOICES, default='whatsapp')

    date = models.DateField(default=timezone.localdate)

    

    title = models.CharField(max_length=255, blank=True, help_text="Short summary of requirement")

    description = models.TextField(blank=True, help_text="Specific work requested by customer")

    estimated_value = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)

    

    # Attachment / Reference Photo

    attachment = models.TextField(blank=True, default='', help_text="Base64 DataURL or URL for photo/spec doc")

    attachment_name = models.CharField(max_length=255, blank=True, default='')

    attachment_type = models.CharField(max_length=100, blank=True, default='')



    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default='enquiry')

    

    # Follow-up tracking

    follow_up_count = models.PositiveIntegerField(default=0)

    last_follow_up_date = models.DateField(null=True, blank=True)

    next_follow_up_date = models.DateField(null=True, blank=True)

    

    # Cancellation tracking

    cancellation_reason = models.CharField(max_length=50, choices=CANCELLATION_REASON_CHOICES, blank=True, default='')

    cancellation_notes = models.TextField(blank=True, default='')

    

    # Converted reference (optional link to created job order or quotation)

    converted_job_order = models.ForeignKey('JobOrder', on_delete=models.SET_NULL, null=True, blank=True, related_name='source_enquiries')

    converted_quotation = models.ForeignKey('Quotation', on_delete=models.SET_NULL, null=True, blank=True, related_name='source_enquiries')

    converted_at = models.DateTimeField(null=True, blank=True)



    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='created_enquiries')

    assigned_to = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='assigned_enquiries')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-date', '-created_at']



    def save(self, *args, **kwargs):

        if not self.enquiry_number:

            count = Enquiry.objects.count() + 1

            self.enquiry_number = f"ENQ-{count:04d}"

            while Enquiry.objects.filter(enquiry_number=self.enquiry_number).exists():

                count += 1

                self.enquiry_number = f"ENQ-{count:04d}"

        super().save(*args, **kwargs)



    def __str__(self):

        cname = self.customer.name if self.customer else (self.customer_name or "Unknown")

        return f"{self.enquiry_number} - {cname} ({self.get_status_display()})"





class EnquiryFollowUp(models.Model):

    CONTACT_MODE_CHOICES = (

        ('phone_call', 'Phone Call'),

        ('whatsapp', 'WhatsApp'),

        ('email', 'Email'),

        ('meeting', 'In-Person Meeting'),

        ('other', 'Other'),

    )



    OUTCOME_CHOICES = (

        ('interested', 'Interested / Considering'),

        ('requested_discount', 'Requested Price Discount'),

        ('will_revert', 'Will Revert Later'),

        ('quotation_requested', 'Asked for Formal Quotation'),

        ('ready_to_close', 'Ready to Confirm / Won'),

        ('not_interested', 'Declined / Not Interested'),

        ('unreachable', 'Unreachable / No Answer'),

        ('other', 'Other'),

    )



    enquiry = models.ForeignKey(Enquiry, on_delete=models.CASCADE, related_name='follow_ups')

    follow_up_number = models.PositiveIntegerField(default=1)

    date = models.DateTimeField(default=timezone.now)

    contact_mode = models.CharField(max_length=50, choices=CONTACT_MODE_CHOICES, default='phone_call')

    outcome = models.CharField(max_length=50, choices=OUTCOME_CHOICES, default='interested')

    notes = models.TextField(blank=True, default='')

    next_follow_up_date = models.DateField(null=True, blank=True)

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='enquiry_follow_ups')

    created_at = models.DateTimeField(auto_now_add=True)



    class Meta:

        ordering = ['-date', '-created_at']



    def __str__(self):

        return f"Follow-up #{self.follow_up_number} for {self.enquiry.enquiry_number} ({self.get_outcome_display()})"





class LabourPriceQuote(models.Model):

    labourer_name = models.CharField(max_length=255)

    phone = models.CharField(max_length=50, blank=True, default='')

    sector = models.CharField(max_length=100)

    charge = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    unit = models.CharField(max_length=50, default='per day')

    date = models.DateField(default=timezone.now)

    due_date = models.DateField(null=True, blank=True)

    notes = models.TextField(blank=True, default='')

    job_order = models.ForeignKey(JobOrder, on_delete=models.SET_NULL, null=True, blank=True, related_name='labour_quotes')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='labour_quotes')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-date', '-created_at']



    def __str__(self):

        return f"{self.labourer_name} - {self.sector} (SAR {self.charge})"





class VendorPriceQuote(models.Model):

    vendor = models.ForeignKey(Vendor, on_delete=models.SET_NULL, null=True, blank=True, related_name='price_quotes')

    vendor_name = models.CharField(max_length=255)

    material_name = models.CharField(max_length=255)

    category_name = models.CharField(max_length=100, blank=True, default='General')

    price = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    unit = models.CharField(max_length=50, default='pcs')

    date = models.DateField(default=timezone.now)

    notes = models.TextField(blank=True, default='')

    job_order = models.CharField(max_length=100, blank=True, default='')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='vendor_quotes')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-date', '-created_at']



    def __str__(self):

        return f"{self.material_name} - {self.vendor_name} (SAR {self.price}/{self.unit})"





class CustomerWorkRecord(models.Model):

    customer = models.ForeignKey(Customer, on_delete=models.SET_NULL, null=True, blank=True, related_name='work_records')

    customer_name = models.CharField(max_length=255)

    work = models.TextField()

    work_category = models.CharField(max_length=100, blank=True, default='General Work')

    amount = models.DecimalField(max_digits=12, decimal_places=2, default=0.00)

    date = models.DateField(default=timezone.now)

    notes = models.TextField(blank=True, default='')

    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='customer_work_records')

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)



    class Meta:

        ordering = ['-date', '-created_at']



    def __str__(self):

        return f"{self.customer_name} - {self.work[:30]} (SAR {self.amount})"









