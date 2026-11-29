import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ArrowLeft,
  Landmark, 
  Wallet, 
  Coins, 
  ArrowLeftRight, 
  Search, 
  X, 
  RefreshCw, 
  Download, 
  Calendar,
  ArrowUpRight,
  ArrowDownRight,
  ArrowDownLeft,
  TrendingUp,
  Folder,
  Users,
  Building2,
  HardHat,
  Receipt,
  UserCheck,
  Banknote,
  Plus,
  Pencil,
  Trash2,
  Printer,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink
} from 'lucide-react';
import api from '../../../../api';
import { showConfirm, showError, showToast } from '../../../../utils/swal';
import { handlePdfResponse } from '../../../../utils/pdfDownload';
import CredAnimatedTabs from '../CredAnimatedTabs';
import GooeyMenu from '../GooeyMenu';
import CredPagination from '../CredPagination';
import CredCardCarousel from '../CredCardCarousel';
import MoneyCard from '../MoneyCard';
import Money from '../Money';
import { usePagination, PAGE_SIZE_DESKTOP, PAGE_SIZE_MOBILE, sortNewestFirst, formatJobRef } from '../usePagination';
import ExportTablePdfBtn from '../../common/ExportTablePdfBtn';
import VoucherPrintBtn from '../../common/VoucherPrintBtn';
import { exportTableToPdf, printPaymentVoucher, formatCurrency } from '../../../../utils/cashbookPdfGenerator';

const PERIOD_OPTIONS = [
  { id: 'all', value: 'all', label: 'All Time' },
  { id: 'today', value: 'today', label: 'Today' },
  { id: '7d', value: '7d', label: 'Last 7 Days' },
  { id: 'month', value: 'month', label: 'This Month' },
  { id: '30d', value: '30d', label: 'Last 30 Days' },
  { id: 'year', value: 'year', label: 'This Year' }
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const getCurrentMonthDisplay = () => {
  const d = new Date();
  return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
};

const displayToMonthValue = (val) => {
  if (!val || val === 'All') return '';
  const parts = String(val).trim().split(' ');
  if (parts.length === 2) {
    const mIdx = MONTH_NAMES.indexOf(parts[0]);
    if (mIdx !== -1) {
      const mm = String(mIdx + 1).padStart(2, '0');
      return `${parts[1]}-${mm}`;
    }
  }
  return '';
};

const monthValueToDisplay = (val) => {
  if (!val) return 'All';
  const [yStr, mStr] = String(val).split('-');
  const y = parseInt(yStr, 10);
  const mIdx = parseInt(mStr, 10) - 1;
  if (!isNaN(y) && mIdx >= 0 && mIdx < 12) {
    return `${MONTH_NAMES[mIdx]} ${y}`;
  }
  return 'All';
};

const shiftMonthDisplay = (currentDisplay, delta) => {
  let date = new Date();
  if (currentDisplay && currentDisplay !== 'All') {
    const parts = currentDisplay.split(' ');
    if (parts.length === 2) {
      const mIdx = MONTH_NAMES.indexOf(parts[0]);
      const yr = parseInt(parts[1], 10);
      if (mIdx !== -1 && !isNaN(yr)) {
        date = new Date(yr, mIdx, 1);
      }
    }
  }
  date.setMonth(date.getMonth() + delta);
  return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
};

const CredAccountsView = ({
  isCashStaff = false,
  isMobile = false,
  isDarkMode = false,
  onNavigate,
  banks = [],
  pettyCashAccounts = [],
  selectedAccountForStatement = null,
  onSelectAccount,
  accountsFilterTab = 'banks',
  onAccountsFilterTabChange,
  statementData = null,
  statementLoading = false,
  statementFlowFilter = 'all',
  onFlowFilterChange,
  statementSearchQuery = '',
  onSearchChange,
  statementDateRangePreset = 'all',
  onPresetChange,
  onOpenTransfer,
  onAddBank,
  onEditBank,
  onDeleteBank,
  onAddPettyCash,
  onEditPettyCash,
  onDeletePettyCash,
  onEditTransaction,
  onDeleteTransaction,
  onExportStatementCSV,
  salariesList = [],
  salariesLoading = false,
  fetchSalaries,
  staffUsers = [],
  formatDateDisplay = (d) => d || '—',
  formatTimeDisplay = (t) => t || '',
  safeFormatAmount = (val) => {
    const num = parseFloat(val);
    if (isNaN(num)) return '0.00';
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
}) => {
  const navigate = useNavigate();
  const isBanksTab = !isCashStaff && accountsFilterTab === 'banks';
  const isPettyCashTab = isCashStaff || accountsFilterTab === 'petty_cash';
  const isSalariesTab = !isCashStaff && accountsFilterTab === 'salaries';

  const activeAccObj = selectedAccountForStatement?.account || (isBanksTab ? banks[0] : pettyCashAccounts[0]) || {};
  const isBankType = !isCashStaff && (selectedAccountForStatement?.type || (isBanksTab ? 'bank' : 'petty_cash')) === 'bank';
  const activeAccName = activeAccObj.name || activeAccObj.bank_name || (isBankType ? 'Selected Bank' : 'Selected Petty Cash');

  // Handle switching between Banks, Petty Cash and Salary Payments
  const handleTabChange = (newTab) => {
    onAccountsFilterTabChange?.(newTab);
    if (newTab === 'banks') {
      if (banks.length > 0) {
        onSelectAccount?.({ type: 'bank', account: banks[0] });
      }
    } else if (newTab === 'petty_cash') {
      if (pettyCashAccounts.length > 0) {
        onSelectAccount?.({ type: 'petty_cash', account: pettyCashAccounts[0] });
      }
    } else if (newTab === 'salaries') {
      if (fetchSalaries) fetchSalaries();
    }
  };

  // Gooey Account Selector Options
  const accountOptions = useMemo(() => {
    const currentList = isBanksTab ? banks : pettyCashAccounts;
    return currentList.map((item) => {
      const itemName = isBanksTab ? item.bank_name : item.name;
      const bal = safeFormatAmount(item.balance || item.current_balance || '0.00');
      return {
        id: String(item.id),
        value: String(item.id),
        label: itemName,
        sub: `${bal} SAR`,
        icon: isBanksTab ? Landmark : Wallet,
        raw: item
      };
    });
  }, [isBanksTab, banks, pettyCashAccounts, safeFormatAmount]);

  const selectedAccountId = activeAccObj?.id ? String(activeAccObj.id) : (accountOptions[0]?.value || '');

  // Statement Summary
  const summary = statementData?.summary || {
    opening_balance: parseFloat(activeAccObj.balance || activeAccObj.current_balance) || 0,
    total_credits: 0,
    total_debits: 0,
    net_change: 0,
    closing_balance: parseFloat(activeAccObj.balance || activeAccObj.current_balance) || 0,
    transactions_count: 0
  };

  const transactionsList = statementData?.transactions || [];

  // Sort newest first: entry date & time descending, tie-break by id descending
  const sortedTransactions = useMemo(() => sortNewestFirst(transactionsList), [transactionsList]);

  // Pagination for statement transactions
  const statementResetKey = `${statementFlowFilter}_${statementSearchQuery}_${statementDateRangePreset}_${activeAccObj?.id}`;
  const {
    pageItems: pagedTransactions,
    page: statementPage,
    setPage: setStatementPage,
    totalPages: totalStatementPages,
    rangeStart: statementRangeStart,
    rangeEnd: statementRangeEnd,
    total: totalStatementTransactions
  } = usePagination(sortedTransactions, isMobile ? PAGE_SIZE_MOBILE : PAGE_SIZE_DESKTOP, statementResetKey);

  // ═══════════════════════════════════════════════════════════════════════════
  // SALARY PAYMENTS STATE & HANDLERS
  // ═══════════════════════════════════════════════════════════════════════════
  const [salarySearchQuery, setSalarySearchQuery] = useState('');
  const [salaryMonthFilter, setSalaryMonthFilter] = useState('All');
  const [isSalaryModalOpen, setIsSalaryModalOpen] = useState(false);
  const [editingSalary, setEditingSalary] = useState(null);
  const [salarySaving, setSalarySaving] = useState(false);
  const [salaryError, setSalaryError] = useState('');
  const [salaryFormData, setSalaryFormData] = useState({
    user_id: '',
    staff_name: '',
    paid_month: getCurrentMonthDisplay(),
    payment_date: new Date().toISOString().split('T')[0],
    base_salary: '',
    overtime_hours: '',
    overtime_amount: '',
    amount: '',
    description: ''
  });

  const handlePrevSalaryMonth = () => {
    setSalaryMonthFilter(prev => shiftMonthDisplay(prev === 'All' ? getCurrentMonthDisplay() : prev, -1));
  };

  const handleNextSalaryMonth = () => {
    setSalaryMonthFilter(prev => shiftMonthDisplay(prev === 'All' ? getCurrentMonthDisplay() : prev, 1));
  };

  // Filtered Salaries
  const filteredSalaries = useMemo(() => {
    let list = Array.isArray(salariesList) ? salariesList : [];
    if (salaryMonthFilter && salaryMonthFilter !== 'All') {
      const targetMonth = salaryMonthFilter.trim().toLowerCase();
      list = list.filter(s => (s.paid_month || '').trim().toLowerCase() === targetMonth);
    }
    if (salarySearchQuery.trim()) {
      const q = salarySearchQuery.trim().toLowerCase();
      list = list.filter(s => 
        (s.staff_name || '').toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q) ||
        (s.paid_month || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [salariesList, salaryMonthFilter, salarySearchQuery]);

  const sortedSalaries = useMemo(() => {
    return [...filteredSalaries].sort((a, b) => {
      const da = new Date(a.payment_date || a.created_at || 0).getTime();
      const db = new Date(b.payment_date || b.created_at || 0).getTime();
      return db - da;
    });
  }, [filteredSalaries]);

  // Salary Pagination
  const salaryResetKey = `${salaryMonthFilter}_${salarySearchQuery}`;
  const {
    pageItems: pagedSalaries,
    page: salaryPage,
    setPage: setSalaryPage,
    totalPages: totalSalaryPages,
    rangeStart: salaryRangeStart,
    rangeEnd: salaryRangeEnd,
    total: totalSalaryCount
  } = usePagination(sortedSalaries, isMobile ? PAGE_SIZE_MOBILE : PAGE_SIZE_DESKTOP, salaryResetKey);

  // Salary KPI Metrics
  const salaryKpis = useMemo(() => {
    const curMonth = getCurrentMonthDisplay().trim().toLowerCase();
    let totalPaid = 0;
    let totalOvertime = 0;
    let curMonthPaid = 0;
    let totalPending = 0;

    (salariesList || []).forEach(s => {
      const paid = parseFloat(s.amount) || 0;
      const ot = parseFloat(s.overtime_amount) || 0;
      const base = parseFloat(s.base_salary) || 0;
      const owed = parseFloat(s.total_salary) || (base + ot);
      totalPaid += paid;
      totalOvertime += ot;
      if ((s.paid_month || '').trim().toLowerCase() === curMonth) {
        curMonthPaid += paid;
      }
      totalPending += Math.max(0, owed - paid);
    });

    return { totalPaid, totalOvertime, curMonthPaid, totalPending };
  }, [salariesList]);

  // Modal Handlers
  const handleOpenSalaryModal = (salary = null) => {
    setEditingSalary(salary);
    setSalaryError('');
    if (salary) {
      const base = parseFloat(salary.base_salary) > 0 ? salary.base_salary : (salary.amount || '');
      const sName = salary.staff_name || '';
      const matched = staffUsers.find(u => 
        (u.full_name && u.full_name.trim().toLowerCase() === sName.trim().toLowerCase()) ||
        (u.username && u.username.trim().toLowerCase() === sName.trim().toLowerCase())
      );
      setSalaryFormData({
        user_id: matched ? String(matched.id) : '',
        staff_name: sName,
        paid_month: salary.paid_month || getCurrentMonthDisplay(),
        payment_date: salary.payment_date || new Date().toISOString().split('T')[0],
        base_salary: base,
        overtime_hours: salary.overtime_hours || '',
        overtime_amount: salary.overtime_amount || '',
        amount: salary.amount || '',
        description: salary.description || ''
      });
    } else {
      setSalaryFormData({
        user_id: '',
        staff_name: '',
        paid_month: salaryMonthFilter !== 'All' ? salaryMonthFilter : getCurrentMonthDisplay(),
        payment_date: new Date().toISOString().split('T')[0],
        base_salary: '',
        overtime_hours: '',
        overtime_amount: '',
        amount: '',
        description: ''
      });
    }
    setIsSalaryModalOpen(true);
  };

  const handleCloseSalaryModal = () => {
    setIsSalaryModalOpen(false);
    setEditingSalary(null);
    setSalaryError('');
  };

  const handleSalaryStaffSelect = (e) => {
    const val = e.target.value;
    if (!val) {
      setSalaryFormData(prev => ({ ...prev, user_id: '', staff_name: '' }));
      return;
    }
    const found = staffUsers.find(u => String(u.id) === String(val));
    if (found) {
      const displayName = found.full_name || found.username || `Staff ${found.id}`;
      setSalaryFormData(prev => ({
        ...prev,
        user_id: String(found.id),
        staff_name: displayName,
        base_salary: prev.base_salary || (found.base_salary ? String(found.base_salary) : '')
      }));
    }
  };

  const handleSubmitSalary = async (e) => {
    e.preventDefault();
    if (!salaryFormData.staff_name.trim()) {
      setSalaryError('Please specify the staff member name.');
      return;
    }

    const baseVal = parseFloat(salaryFormData.base_salary) || 0;
    const otVal = parseFloat(salaryFormData.overtime_amount) || 0;
    const paidVal = parseFloat(salaryFormData.amount) || 0;
    const totalOwed = baseVal + otVal;

    if (totalOwed <= 0 && paidVal <= 0) {
      setSalaryError('Please specify base salary, overtime, or amount paid.');
      return;
    }

    try {
      setSalarySaving(true);
      setSalaryError('');

      const payload = {
        staff_name: salaryFormData.staff_name.trim(),
        paid_month: salaryFormData.paid_month.trim() || getCurrentMonthDisplay(),
        payment_date: salaryFormData.payment_date || new Date().toISOString().split('T')[0],
        base_salary: baseVal,
        overtime_hours: parseFloat(salaryFormData.overtime_hours) || 0,
        overtime_amount: otVal,
        total_salary: totalOwed > 0 ? totalOwed : paidVal,
        amount: paidVal > 0 ? paidVal : totalOwed,
        description: (salaryFormData.description || '').trim()
      };

      if (editingSalary) {
        await api.put(`salaries/${editingSalary.id}/`, payload);
        showToast('Salary payment updated successfully');
      } else {
        await api.post('salaries/', payload);
        showToast('Salary payment recorded successfully');
      }

      handleCloseSalaryModal();
      if (fetchSalaries) await fetchSalaries();
    } catch (err) {
      console.error('Failed to save salary payment:', err);
      const msg = err.response?.data ? JSON.stringify(err.response.data) : 'Failed to save salary payment.';
      setSalaryError(msg);
      showError(msg);
    } finally {
      setSalarySaving(false);
    }
  };

  const handleDeleteSalary = async (salary) => {
    const confirmed = await showConfirm(
      'Delete Salary Payment?',
      `Are you sure you want to delete the salary record for "${salary.staff_name}" (${salary.paid_month})? This action cannot be undone.`
    );
    if (!confirmed) return;

    try {
      await api.delete(`salaries/${salary.id}/`);
      showToast('Salary payment deleted successfully');
      if (fetchSalaries) await fetchSalaries();
    } catch (err) {
      console.error('Failed to delete salary:', err);
      showError('Failed to delete salary payment record');
    }
  };

  const handlePrintSalaryVoucher = async (item) => {
    try {
      const res = await api.get(`salaries/${item.id}/voucher-pdf/`, { responseType: 'blob' });
      handlePdfResponse(res, `Salary_Voucher_${(item.staff_name || 'Staff').replace(/[^a-zA-Z0-9]/g, '_')}_${item.paid_month || 'voucher'}.pdf`);
    } catch (err) {
      console.warn('Backend voucher-pdf error, falling back to client voucher generator:', err);
      const base = parseFloat(item.base_salary) || 0;
      const ot = parseFloat(item.overtime_amount) || 0;
      const paid = parseFloat(item.amount) || 0;
      printPaymentVoucher({
        voucherType: 'PAYMENT VOUCHER - SALARY DISBURSEMENT',
        voucherNo: `SAL-${item.id}`,
        date: item.payment_date || new Date().toISOString().split('T')[0],
        amount: paid,
        payeeName: item.staff_name || 'Staff Member',
        payeeRole: 'Staff / Employee',
        paymentMode: 'Cash / Bank Transfer',
        category: 'Staff Salary',
        description: `Salary disbursement for ${item.paid_month || 'period'}.`,
        particulars: [
          { item: `Base Salary - ${item.paid_month || 'Monthly'}`, qty: '1', rate: formatCurrency(base || paid), amount: formatCurrency(base || paid) },
          ...(ot > 0 ? [{ item: `Overtime (${item.overtime_hours || 0} hrs)`, qty: '1', rate: formatCurrency(ot), amount: formatCurrency(ot) }] : [])
        ],
        notes: item.description || ''
      });
    }
  };

  const handleExportSalaryPDF = () => {
    const columns = [
      { header: 'STAFF NAME', dataKey: 'staff' },
      { header: 'MONTH', dataKey: 'month' },
      { header: 'PAYMENT DATE', dataKey: 'date' },
      { header: 'BASE SALARY', dataKey: 'base' },
      { header: 'OVERTIME', dataKey: 'ot' },
      { header: 'TOTAL OWED', dataKey: 'total' },
      { header: 'AMOUNT PAID', dataKey: 'paid' },
      { header: 'PENDING', dataKey: 'pending' }
    ];
    const rows = filteredSalaries.map(s => {
      const base = parseFloat(s.base_salary) || 0;
      const ot = parseFloat(s.overtime_amount) || 0;
      const tot = parseFloat(s.total_salary) || (base + ot);
      const paid = parseFloat(s.amount) || 0;
      const pend = tot - paid;
      return {
        staff: s.staff_name || '—',
        month: s.paid_month || '—',
        date: formatDateDisplay(s.payment_date),
        base: formatCurrency(base),
        ot: ot > 0 ? `${s.overtime_hours ? `${s.overtime_hours}h / ` : ''}${formatCurrency(ot)}` : '—',
        total: formatCurrency(tot),
        paid: formatCurrency(paid),
        pending: pend > 0 ? formatCurrency(pend) : '0.00 SAR'
      };
    });
    exportTableToPdf({
      title: 'Salary Payments & Disbursements Ledger',
      subtitle: `Period Filter: ${salaryMonthFilter} | Total Records: ${filteredSalaries.length}`,
      columns,
      rows,
      totals: {
        paid: formatCurrency(salaryKpis.totalPaid),
        pending: formatCurrency(salaryKpis.totalPending)
      },
      fileName: `salary_payments_${new Date().toISOString().split('T')[0]}.pdf`
    });
  };

  const handleExportSalaryCSV = () => {
    const headers = ['Staff Name', 'Month', 'Payment Date', 'Base Salary (SAR)', 'Overtime Hours', 'Overtime Amount (SAR)', 'Total Owed (SAR)', 'Amount Paid (SAR)', 'Pending Balance (SAR)', 'Description'];
    const rows = filteredSalaries.map(s => {
      const base = parseFloat(s.base_salary) || 0;
      const otAmt = parseFloat(s.overtime_amount) || 0;
      const tot = parseFloat(s.total_salary) || (base + otAmt);
      const paid = parseFloat(s.amount) || 0;
      const pend = tot - paid;
      return [
        `"${(s.staff_name || '').replace(/"/g, '""')}"`,
        `"${(s.paid_month || '').replace(/"/g, '""')}"`,
        `"${s.payment_date || ''}"`,
        base.toFixed(2),
        s.overtime_hours || 0,
        otAmt.toFixed(2),
        tot.toFixed(2),
        paid.toFixed(2),
        pend.toFixed(2),
        `"${(s.description || '').replace(/"/g, '""')}"`
      ].join(',');
    });
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `salary_payments_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const mapTxToVoucher = (tx) => {
    if (!tx) return null;
    const isCredit = (parseFloat(tx.credit) || 0) > 0;
    const amt = isCredit ? parseFloat(tx.credit) : parseFloat(tx.debit || 0);
    return {
      voucherType: isCredit ? 'RECEIPT VOUCHER - BANK / CASH DEPOSIT' : 'PAYMENT VOUCHER - BANK / CASH DISBURSEMENT',
      voucherNo: tx.reference_number || `ACC-${tx.id || 'TX'}`,
      date: tx.date || new Date().toISOString().split('T')[0],
      amount: amt,
      payeeName: tx.party_name || (isCredit ? 'Depositor / Client' : 'Beneficiary / Payee'),
      payeeRole: isCredit ? 'Payer / Depositor' : 'Beneficiary / Payee',
      payeePhone: '-',
      paymentMode: isBankType ? `Bank Transfer (${activeAccName})` : `Petty Cash (${activeAccName})`,
      accountName: activeAccName,
      category: tx.category || 'Bank / Cash Operations',
      description: tx.remark || `${isCredit ? 'Deposit into' : 'Disbursement from'} ${activeAccName}`,
      particulars: [
        { item: tx.remark || 'Account Transaction', qty: '1', rate: formatCurrency(amt), amount: formatCurrency(amt) }
      ],
      runningBalance: parseFloat(tx.running_balance || 0),
      notes: ''
    };
  };

  const handleExportPDF = () => {
    const columns = [
      { header: 'DATE', dataKey: 'date' },
      { header: 'REF #', dataKey: 'ref' },
      { header: 'DESCRIPTION', dataKey: 'desc' },
      { header: 'PARTY / BENEFICIARY', dataKey: 'party' },
      { header: 'CATEGORY', dataKey: 'cat' },
      { header: 'MONEY OUT (DEBIT)', dataKey: 'debit' },
      { header: 'MONEY IN (CREDIT)', dataKey: 'credit' },
      { header: 'RUNNING BALANCE', dataKey: 'bal' }
    ];
    const rows = sortedTransactions.map(tx => ({
      date: `${formatDateDisplay(tx.date)} ${formatTimeDisplay(tx.time)}`.trim(),
      ref: tx.reference_number || `TX-${tx.id}`,
      desc: tx.remark || 'Transaction',
      party: tx.party_name || '-',
      cat: tx.category || 'General',
      debit: tx.debit > 0 ? formatCurrency(tx.debit) : '-',
      credit: tx.credit > 0 ? formatCurrency(tx.credit) : '-',
      bal: formatCurrency(tx.running_balance)
    }));
    exportTableToPdf({
      title: `${activeAccName} Statement & Transaction Ledger`,
      subtitle: `Period: ${statementDateRangePreset} | Flow: ${statementFlowFilter} | Total Transactions: ${sortedTransactions.length}`,
      columns,
      rows,
      totals: {
        debit: formatCurrency(summary.total_debits),
        credit: formatCurrency(summary.total_credits),
        bal: `Close: ${formatCurrency(summary.closing_balance)}`
      },
      fileName: `${activeAccName.replace(/[^a-zA-Z0-9]/g, '_')}_statement_${new Date().toISOString().split('T')[0]}.pdf`
    });
  };

  // Local card active indicator
  const isOpeningActive = statementFlowFilter === 'all';
  const isInActive = statementFlowFilter === 'in';
  const isOutActive = statementFlowFilter === 'out';
  const isClosingActive = statementFlowFilter === 'all';

  // Theme tokens
  const cardBg = isDarkMode ? '#111214' : '#ffffff';
  const borderColor = isDarkMode ? '#232528' : '#e2e8f0';
  const textPrimary = isDarkMode ? '#ffffff' : '#0f172a';
  const textMuted = isDarkMode ? '#94a3b8' : '#64748b';
  const activeBorderColor = isDarkMode ? '#ffffff' : '#0f172a';

  return (
    <div style={{
      width: '100%',
      maxWidth: '1440px',
      margin: '0 auto',
      boxSizing: 'border-box',
      padding: isMobile ? '0.5rem 0.5rem 4rem' : '0.5rem 0 3rem'
    }}>
      {/* ── 2. COMMAND BAR (TITLE & TOP ACTION BUTTONS) ── */}
      {isMobile ? (
        <div style={{ marginBottom: '16px' }}>
          <button
            type="button"
            onClick={() => onNavigate && onNavigate('more')}
            aria-label="Back to More"
            style={{
              background: 'none',
              border: 'none',
              padding: '4px 0',
              marginBottom: '10px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text, #0A0A0A)',
              outline: 'none',
              width: 'fit-content'
            }}
          >
            <ArrowLeft size={20} strokeWidth={2} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 600, color: 'var(--text, #0A0A0A)', letterSpacing: '-0.02em', textTransform: 'lowercase' }}>
              accounts
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              {isSalariesTab ? (
                <ExportTablePdfBtn onClick={handleExportSalaryPDF} label="PDF" isDarkMode={isDarkMode} />
              ) : (
                <ExportTablePdfBtn onClick={handleExportPDF} label="PDF" isDarkMode={isDarkMode} />
              )}
            </div>
          </div>
        </div>
      ) : (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'nowrap',
          gap: '0.75rem',
          marginBottom: '1rem'
        }}>
          <h1 style={{
            margin: 0,
            fontSize: '1.5rem',
            fontWeight: '800',
            color: textPrimary,
            letterSpacing: '-0.02em'
          }}>
            Accounts
          </h1>

          {/* Action Buttons in Command Bar */}
          {!isCashStaff && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              {isSalariesTab ? (
                <>
                  <button
                    type="button"
                    onClick={() => navigate('/salary')}
                    style={{
                      background: isDarkMode ? '#1e2024' : '#ffffff',
                      color: textPrimary,
                      border: `1px solid ${borderColor}`,
                      borderRadius: '999px',
                      padding: '0.55rem 1.15rem',
                      fontSize: '0.825rem',
                      fontWeight: '700',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                    title="Open Full Payroll, Timesheets & Ledgers"
                  >
                    <ExternalLink size={14} />
                    <span>Full Payroll & Timesheets</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenSalaryModal()}
                    style={{
                      background: isDarkMode ? '#ffffff' : '#0f172a',
                      color: isDarkMode ? '#0f172a' : '#ffffff',
                      border: 'none',
                      borderRadius: '999px',
                      padding: '0.55rem 1.15rem',
                      fontSize: '0.825rem',
                      fontWeight: '700',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      cursor: 'pointer',
                      boxShadow: isDarkMode ? 'none' : '0 2px 8px rgba(15, 23, 42, 0.12)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <Plus size={15} strokeWidth={2.6} />
                    <span>Add Salary Payment</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onOpenTransfer}
                  style={{
                    background: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '999px',
                    padding: '0.55rem 1.15rem',
                    fontSize: '0.825rem',
                    fontWeight: '700',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    cursor: 'pointer',
                    boxShadow: isDarkMode ? '0 2px 10px rgba(37, 99, 235, 0.35)' : '0 2px 8px rgba(37, 99, 235, 0.2)',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <ArrowLeftRight size={15} strokeWidth={2.4} />
                  <span>Transfer Funds</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── 3. TOOLBAR: BANKS / PETTY CASH / SALARIES TABS + ACCOUNT / MONTH SELECTOR ── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: isMobile ? 'wrap' : 'nowrap',
        gap: '0.75rem',
        marginBottom: '1rem',
        position: 'relative',
        zIndex: 35
      }}>
        {/* Animated Tabs: Banks vs Petty Cash vs Salary Payments */}
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          overflow: 'visible',
          flexShrink: 0
        }}>
          {isCashStaff ? (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.45rem 0.95rem',
              borderRadius: '999px',
              background: isDarkMode ? '#1e2024' : '#f1f5f9',
              color: isDarkMode ? '#f8fafc' : '#0f172a',
              fontSize: '0.825rem',
              fontWeight: '700',
              border: isDarkMode ? '1px solid #2e323a' : '1px solid #e2e8f0'
            }}>
              <Wallet size={15} style={{ color: '#10b981' }} />
              <span>Petty Cash</span>
            </div>
          ) : (
            <CredAnimatedTabs
              tabs={[
                { id: 'banks', label: 'Banks', count: banks.length },
                { id: 'petty_cash', label: 'Petty Cash', count: pettyCashAccounts.length },
                { id: 'salaries', label: 'Salary Payments', count: (salariesList || []).length }
              ]}
              value={accountsFilterTab}
              onChange={handleTabChange}
              className="case-preserve"
              layoutId="cred-accounts-type-tabs-pill"
            />
          )}
        </div>

        {/* Right Controls: Account Selector (for Banks/Petty) OR Month Switcher (for Salaries) */}
        {isSalariesTab ? (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexWrap: 'wrap',
            width: isMobile ? '100%' : 'auto',
            justifyContent: isMobile ? 'space-between' : 'flex-end'
          }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              height: '36px',
              padding: '2px 4px',
              borderRadius: '8px',
              border: `1px solid ${borderColor}`,
              background: isDarkMode ? '#16181b' : '#ffffff'
            }}>
              <button
                type="button"
                onClick={handlePrevSalaryMonth}
                title="Previous Month"
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '6px',
                  border: 'none',
                  background: 'transparent',
                  color: textPrimary,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer'
                }}
              >
                <ChevronLeft size={16} />
              </button>

              <span style={{
                fontSize: '0.825rem',
                fontWeight: '700',
                color: textPrimary,
                padding: '0 8px',
                minWidth: '110px',
                textAlign: 'center',
                userSelect: 'none'
              }}>
                {salaryMonthFilter === 'All' ? 'All Months' : salaryMonthFilter}
              </span>

              <button
                type="button"
                onClick={handleNextSalaryMonth}
                title="Next Month"
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '6px',
                  border: 'none',
                  background: 'transparent',
                  color: textPrimary,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer'
                }}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (salaryMonthFilter === getCurrentMonthDisplay()) {
                  setSalaryMonthFilter('All');
                } else {
                  setSalaryMonthFilter(getCurrentMonthDisplay());
                }
              }}
              style={{
                height: '36px',
                padding: '0 0.85rem',
                borderRadius: '8px',
                border: `1px solid ${borderColor}`,
                background: salaryMonthFilter === getCurrentMonthDisplay() ? (isDarkMode ? '#ffffff' : '#0f172a') : (isDarkMode ? '#16181b' : '#ffffff'),
                color: salaryMonthFilter === getCurrentMonthDisplay() ? (isDarkMode ? '#0f172a' : '#ffffff') : textPrimary,
                fontSize: '0.78rem',
                fontWeight: '700',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              {salaryMonthFilter === getCurrentMonthDisplay() ? 'Showing Current' : 'This Month'}
            </button>

            <button
              type="button"
              onClick={() => setSalaryMonthFilter('All')}
              style={{
                height: '36px',
                padding: '0 0.85rem',
                borderRadius: '8px',
                border: `1px solid ${borderColor}`,
                background: salaryMonthFilter === 'All' ? (isDarkMode ? '#ffffff' : '#0f172a') : (isDarkMode ? '#16181b' : '#ffffff'),
                color: salaryMonthFilter === 'All' ? (isDarkMode ? '#0f172a' : '#ffffff') : textPrimary,
                fontSize: '0.78rem',
                fontWeight: '700',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              All
            </button>
          </div>
        ) : (
          <div style={{ position: 'relative', zIndex: 35, flexShrink: 0, width: isMobile ? '100%' : 'auto' }}>
            <GooeyMenu
              key={`cred-account-selector-dropdown-${accountsFilterTab}`}
              id={`cred-account-selector-dropdown-${accountsFilterTab}`}
              options={accountOptions}
              value={selectedAccountId}
              onSelect={(raw) => {
                if (raw) {
                  onSelectAccount?.({ type: isBanksTab ? 'bank' : 'petty_cash', account: raw });
                }
              }}
              onChange={(val, raw) => {
                if (raw) {
                  onSelectAccount?.({ type: isBanksTab ? 'bank' : 'petty_cash', account: raw });
                }
              }}
              width={isMobile ? 320 : 360}
              pillHeight={40}
              rowHeight={46}
              className="case-preserve"
              ariaLabel={`Select ${isBanksTab ? 'Bank Account' : 'Petty Cash Account'}`}
            />
          </div>
        )}
      </div>

      {/* ── 4. 4 KPI CARDS DECK ── */}
      {isSalariesTab ? (
        <CredCardCarousel
          isMobile={isMobile}
          activeId={null}
          desktopGridColumns="repeat(4, 1fr)"
          style={{ marginBottom: isMobile ? '16px' : '20px' }}
        >
          {/* Card 1: Total Salaries Paid */}
          <MoneyCard
            icon={Banknote}
            label="TOTAL SALARIES PAID"
            value={salaryKpis.totalPaid}
            variant="positive"
            caption="Cumulative disbursements"
            isActive={false}
            iconBg={isDarkMode ? 'rgba(22, 163, 74, 0.12)' : '#dcfce7'}
            iconColor="#16a34a"
          />

          {/* Card 2: Total Overtime Disbursed */}
          <MoneyCard
            icon={Clock}
            label="TOTAL OVERTIME"
            value={salaryKpis.totalOvertime}
            variant="accent"
            caption="Overtime compensation"
            isActive={false}
            iconBg={isDarkMode ? 'rgba(245, 158, 11, 0.12)' : '#fef3c7'}
            iconColor="#f59e0b"
          />

          {/* Card 3: Current Month Payout */}
          <MoneyCard
            icon={Calendar}
            label="THIS MONTH'S PAYOUT"
            value={salaryKpis.curMonthPaid}
            caption={`${getCurrentMonthDisplay()}`}
            isActive={false}
            iconBg={isDarkMode ? 'rgba(37, 99, 235, 0.12)' : '#dbeafe'}
            iconColor="#2563eb"
          />

          {/* Card 4: Total Pending Balance */}
          <MoneyCard
            icon={TrendingUp}
            label="TOTAL PENDING BALANCE"
            value={salaryKpis.totalPending}
            variant={salaryKpis.totalPending > 0 ? 'danger' : 'neutral'}
            caption={`${salaryKpis.totalPending > 0 ? 'Outstanding balance owed' : 'All payroll cleared'}`}
            isActive={false}
            iconBg={isDarkMode ? 'rgba(220, 38, 38, 0.12)' : '#fee2e2'}
            iconColor="#dc2626"
          />
        </CredCardCarousel>
      ) : (
        <CredCardCarousel
          isMobile={isMobile}
          activeId={statementFlowFilter}
          desktopGridColumns="repeat(4, 1fr)"
          style={{
            marginBottom: isMobile ? '16px' : '20px'
          }}
        >
          {/* Card 1: Opening Balance */}
          <MoneyCard
            icon={Coins}
            label="OPENING BALANCE"
            value={summary.opening_balance}
            caption="Starting balance"
            isActive={isOpeningActive && statementFlowFilter === 'all'}
            onClick={() => onFlowFilterChange?.('all')}
            iconBg={isDarkMode ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9'}
            iconColor={isDarkMode ? '#ffffff' : '#0f172a'}
          />

          {/* Card 2: Cash In / Received */}
          <MoneyCard
            icon={ArrowUpRight}
            label="TOTAL CASH IN"
            value={summary.total_credits}
            variant="positive"
            caption="Total received"
            isActive={isInActive}
            onClick={() => {
              const next = statementFlowFilter === 'in' ? 'all' : 'in';
              onFlowFilterChange?.(next);
            }}
            iconBg={isDarkMode ? 'rgba(22, 163, 74, 0.12)' : '#dcfce7'}
            iconColor="#16a34a"
          />

          {/* Card 3: Cash Out / Spent */}
          <MoneyCard
            icon={ArrowDownRight}
            label="TOTAL CASH OUT"
            value={summary.total_debits}
            variant="danger"
            caption="Total spent"
            isActive={isOutActive}
            onClick={() => {
              const next = statementFlowFilter === 'out' ? 'all' : 'out';
              onFlowFilterChange?.(next);
            }}
            iconBg={isDarkMode ? 'rgba(220, 38, 38, 0.12)' : '#fee2e2'}
            iconColor="#dc2626"
          />

          {/* Card 4: Closing Balance */}
          <MoneyCard
            icon={TrendingUp}
            label="CLOSING BALANCE"
            value={summary.closing_balance}
            caption={`${summary.transactions_count || transactionsList.length} entries`}
            isActive={false}
            onClick={() => onFlowFilterChange?.('all')}
            iconBg={isDarkMode ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9'}
            iconColor={isDarkMode ? '#ffffff' : '#0f172a'}
          />
        </CredCardCarousel>
      )}

      {/* ── 5. SEARCH & PERIOD TOOLBAR ── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem',
        marginBottom: '1rem',
        position: 'relative',
        zIndex: 30
      }}>
        {/* Search Bar */}
        <div style={{
          position: 'relative',
          flex: 1,
          minWidth: isMobile ? '100%' : '260px',
          maxWidth: isMobile ? 'none' : '360px'
        }}>
          <Search size={15} style={{
            position: 'absolute',
            left: '0.85rem',
            top: '50%',
            transform: 'translateY(-50%)',
            color: textMuted,
            pointerEvents: 'none'
          }} />
          <input
            type="text"
            placeholder={isSalariesTab ? "Search staff name, notes, month..." : "Search remark, party, ref #..."}
            value={isSalariesTab ? salarySearchQuery : statementSearchQuery}
            onChange={(e) => isSalariesTab ? setSalarySearchQuery(e.target.value) : onSearchChange?.(e.target.value)}
            style={{
              width: '100%',
              height: '38px',
              padding: '0 2rem 0 2.35rem',
              borderRadius: '10px',
              border: `1px solid ${borderColor}`,
              background: isDarkMode ? '#16181b' : '#f8fafc',
              color: textPrimary,
              fontSize: '0.825rem',
              outline: 'none',
              boxSizing: 'border-box'
            }}
          />
          {(isSalariesTab ? salarySearchQuery : statementSearchQuery) && (
            <button
              type="button"
              onClick={() => isSalariesTab ? setSalarySearchQuery('') : onSearchChange?.('')}
              style={{
                position: 'absolute',
                right: '8px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'transparent',
                border: 'none',
                color: textMuted,
                cursor: 'pointer',
                padding: '2px',
                display: 'flex',
                alignItems: 'center'
              }}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Period Selection (Statements only) */}
        {!isSalariesTab && (
          <div style={{ position: 'relative', zIndex: 30 }}>
            <GooeyMenu
              id="cred-accounts-period-dropdown"
              options={PERIOD_OPTIONS}
              value={statementDateRangePreset}
              onSelect={(raw) => {
                if (raw?.value || raw?.id) {
                  onPresetChange?.(raw.value || raw.id);
                }
              }}
              width={200}
              pillHeight={38}
              rowHeight={38}
              labelPrefix="Period: "
              className="case-preserve"
              ariaLabel="Filter Statement Period"
            />
          </div>
        )}
      </div>

      {/* ── 6. TABLE CARD SECTION ── */}
      {isSalariesTab ? (
        /* ═════════════════════════════════════════════════════════════════════
           SALARY PAYMENTS TABLE
           ═════════════════════════════════════════════════════════════════════ */
        salariesLoading && (!salariesList || salariesList.length === 0) ? (
          <div 
            style={{
              background: 'var(--bg, #FFFFFF)',
              border: '1px solid var(--border, #E4E4E4)',
              borderRadius: '16px',
              padding: '48px 24px',
              textAlign: 'center',
              color: 'var(--text-muted, #8C8C8C)'
            }}
          >
            <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 12px', display: 'block' }} />
            <div style={{ fontSize: '14px', fontWeight: 600 }}>Loading salary payment vouchers...</div>
          </div>
        ) : sortedSalaries.length === 0 ? (
          <div 
            style={{
              background: 'var(--bg, #FFFFFF)',
              border: '1px solid var(--border, #E4E4E4)',
              borderRadius: '16px',
              padding: '54px 24px',
              textAlign: 'center'
            }}
          >
            <div 
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: 'var(--bg-panel, #f1f5f9)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 14px',
                color: 'var(--text-muted, #8C8C8C)'
              }}
            >
              <Banknote size={22} />
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text, #0A0A0A)', margin: '0 0 6px' }}>
              No Salary Payments Recorded
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted, #8C8C8C)', margin: '0 0 16px' }}>
              {salarySearchQuery || salaryMonthFilter !== 'All' 
                ? 'No salary disbursements match your search or month filter.' 
                : 'No employee salary payments recorded in the system yet.'}
            </p>
            <button
              type="button"
              onClick={() => handleOpenSalaryModal()}
              style={{
                background: isDarkMode ? '#ffffff' : '#0f172a',
                color: isDarkMode ? '#0f172a' : '#ffffff',
                border: 'none',
                borderRadius: '999px',
                padding: '0.55rem 1.15rem',
                fontSize: '0.825rem',
                fontWeight: '700',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                cursor: 'pointer'
              }}
            >
              <Plus size={15} strokeWidth={2.6} />
              <span>Record Salary Payment</span>
            </button>
          </div>
        ) : isMobile ? (
          /* MOBILE VIEW: Salary Cards */
          <div className="cred-ledger-table-wrap cred-mobile-tx-list" style={{ marginBottom: '20px' }}>
            {pagedSalaries.map((s, idx) => {
              const base = parseFloat(s.base_salary) || 0;
              const ot = parseFloat(s.overtime_amount) || 0;
              const owed = parseFloat(s.total_salary) || (base + ot);
              const paid = parseFloat(s.amount) || 0;
              const pending = owed - paid;

              return (
                <div 
                  key={s.id || idx} 
                  className="cred-ledger-table-row cred-mobile-tx-card is-inert"
                  style={{
                    background: isDarkMode ? 'var(--bg-panel, #141414)' : 'var(--bg-panel, #F7F7F7)',
                    borderRadius: '20px',
                    padding: '14px 16px',
                    marginBottom: '12px',
                    boxSizing: 'border-box'
                  }}
                >
                  <div className="cred-table-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                    {/* Row 1: Top metadata */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                      <span style={{ fontSize: '11px', color: 'var(--text-muted, #8C8C8C)' }}>
                        {formatDateDisplay(s.payment_date)} • {s.paid_month}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <VoucherPrintBtn
                          onClick={() => handlePrintSalaryVoucher(s)}
                          title={`Print Salary Voucher for ${s.staff_name}`}
                          isDarkMode={isDarkMode}
                        />
                        <button
                          type="button"
                          onClick={() => handleOpenSalaryModal(s)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: textMuted,
                            cursor: 'pointer',
                            padding: '4px'
                          }}
                          title="Edit"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSalary(s)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#dc2626',
                            cursor: 'pointer',
                            padding: '4px'
                          }}
                          title="Delete"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Row 2: Staff Name & Amount */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                        <div style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '50%',
                          background: isDarkMode ? '#1e2024' : '#f1f5f9',
                          border: `1px solid ${borderColor}`,
                          color: '#2563eb',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          <UserCheck size={16} />
                        </div>
                        <div style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text, #0A0A0A)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {s.staff_name}
                        </div>
                      </div>

                      <div style={{ fontSize: '15.5px', fontWeight: 600, color: 'var(--positive, #19B25B)', textAlign: 'right', flexShrink: 0 }}>
                        <Money value={paid} />
                      </div>
                    </div>

                    {/* Row 3: Breakdown (Base, OT, Pending) */}
                    <div style={{ fontSize: '12px', color: 'var(--text-muted, #737373)', paddingLeft: '42px', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <span>Base: <Money value={base} /></span>
                      {ot > 0 && <span>OT: <Money value={ot} /> ({s.overtime_hours || 0}h)</span>}
                      {pending > 0 && <span style={{ color: '#dc2626' }}>Pending: <Money value={pending} /></span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* DESKTOP TABLE VIEW FOR SALARIES */
          <div style={{
            background: cardBg,
            border: `1px solid ${borderColor}`,
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.02)',
            width: '100%',
            boxSizing: 'border-box'
          }}>
            {/* Table Top Action Bar */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.75rem 1rem',
              background: isDarkMode ? '#141517' : '#f8fafc',
              borderBottom: `1px solid ${borderColor}`,
              flexWrap: 'wrap',
              gap: '0.5rem'
            }}>
              <span style={{ fontSize: '0.74rem', fontWeight: '800', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                SALARY PAYMENT VOUCHERS
              </span>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
                <ExportTablePdfBtn onClick={handleExportSalaryPDF} isDarkMode={isDarkMode} />
                <button
                  type="button"
                  className="cred-quiet-btn"
                  onClick={handleExportSalaryCSV}
                  title="Export CSV"
                >
                  <Download size={16} />
                  <span>export csv</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenSalaryModal()}
                  style={{
                    background: isDarkMode ? '#ffffff' : '#0f172a',
                    color: isDarkMode ? '#0f172a' : '#ffffff',
                    border: 'none',
                    borderRadius: '999px',
                    padding: '0.35rem 0.85rem',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    cursor: 'pointer',
                    boxShadow: isDarkMode ? 'none' : '0 2px 6px rgba(15, 23, 42, 0.12)'
                  }}
                >
                  <Plus size={14} strokeWidth={2.6} />
                  <span>Add Salary Payment</span>
                </button>
              </div>
            </div>

            {/* Salary Table */}
            <div style={{ width: '100%', overflowX: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', tableLayout: 'auto' }}>
                <thead>
                  <tr style={{
                    borderBottom: `1px solid ${borderColor}`,
                    background: isDarkMode ? '#141517' : '#f8fafc'
                  }}>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '16%' }}>STAFF NAME</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '12%' }}>SALARY MONTH</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '11%' }}>PAYMENT DATE</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '11%' }}>BASE SALARY</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '11%' }}>OVERTIME</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '11%' }}>TOTAL OWED</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: '#16a34a', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '12%' }}>AMOUNT PAID</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '10%' }}>PENDING</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'center', whiteSpace: 'nowrap', width: '3%' }}>SLIP</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'center', whiteSpace: 'nowrap', width: '3%' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedSalaries.map((s, idx) => {
                    const base = parseFloat(s.base_salary) || 0;
                    const ot = parseFloat(s.overtime_amount) || 0;
                    const owed = parseFloat(s.total_salary) || (base + ot);
                    const paid = parseFloat(s.amount) || 0;
                    const pending = owed - paid;

                    return (
                      <tr
                        key={s.id || idx}
                        className="cred-table-row"
                        style={{ borderBottom: `1px solid ${borderColor}` }}
                      >
                        <td style={{ padding: '8px 8px', fontSize: '0.825rem', fontWeight: '600', color: textPrimary, verticalAlign: 'middle' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div style={{
                              width: '26px',
                              height: '26px',
                              borderRadius: '50%',
                              background: isDarkMode ? '#1e2024' : '#f1f5f9',
                              border: `1px solid ${borderColor}`,
                              color: '#2563eb',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0
                            }}>
                              <UserCheck size={14} />
                            </div>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {s.staff_name}
                            </span>
                          </div>
                          {s.description && (
                            <div style={{ fontSize: '0.68rem', color: textMuted, marginLeft: '34px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '200px' }}>
                              {s.description}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '8px 8px', fontSize: '0.8rem', color: textPrimary, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                          {s.paid_month || '—'}
                        </td>
                        <td style={{ padding: '8px 8px', fontSize: '0.78rem', color: textMuted, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                          {formatDateDisplay(s.payment_date)}
                        </td>
                        <td style={{ padding: '8px 8px', fontSize: '0.825rem', fontWeight: '600', textAlign: 'right', color: textPrimary, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                          {safeFormatAmount(base)} <span style={{ fontSize: '0.68rem', color: textMuted }}>SAR</span>
                        </td>
                        <td style={{ padding: '8px 8px', fontSize: '0.8rem', textAlign: 'right', color: ot > 0 ? '#f59e0b' : textMuted, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                          {ot > 0 ? (
                            <div>
                              <div style={{ fontWeight: '600' }}>{safeFormatAmount(ot)} <span style={{ fontSize: '0.68rem' }}>SAR</span></div>
                              {parseFloat(s.overtime_hours) > 0 && (
                                <div style={{ fontSize: '0.68rem', color: textMuted }}>{s.overtime_hours} hrs</div>
                              )}
                            </div>
                          ) : '—'}
                        </td>
                        <td style={{ padding: '8px 8px', fontSize: '0.825rem', fontWeight: '600', textAlign: 'right', color: textPrimary, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                          {safeFormatAmount(owed)} <span style={{ fontSize: '0.68rem', color: textMuted }}>SAR</span>
                        </td>
                        <td style={{ padding: '8px 8px', fontSize: '0.84rem', fontWeight: '800', textAlign: 'right', color: '#16a34a', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                          {safeFormatAmount(paid)} <span style={{ fontSize: '0.68rem', color: '#16a34a' }}>SAR</span>
                        </td>
                        <td style={{ padding: '8px 8px', fontSize: '0.825rem', fontWeight: '700', textAlign: 'right', color: pending > 0 ? '#dc2626' : textMuted, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                          {pending > 0 ? `${safeFormatAmount(pending)} SAR` : '0.00 SAR'}
                        </td>
                        <td style={{ padding: '8px 8px', textAlign: 'center', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                          <VoucherPrintBtn
                            onClick={() => handlePrintSalaryVoucher(s)}
                            title={`Print Voucher for ${s.staff_name}`}
                            isDarkMode={isDarkMode}
                          />
                        </td>
                        <td style={{ padding: '8px 8px', textAlign: 'center', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <button
                              type="button"
                              onClick={() => handleOpenSalaryModal(s)}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: textMuted,
                                cursor: 'pointer',
                                padding: '4px',
                                borderRadius: '4px',
                                display: 'inline-flex',
                                alignItems: 'center'
                              }}
                              title="Edit Salary Record"
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSalary(s)}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#dc2626',
                                cursor: 'pointer',
                                padding: '4px',
                                borderRadius: '4px',
                                display: 'inline-flex',
                                alignItems: 'center'
                              }}
                              title="Delete Salary Record"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        /* ═════════════════════════════════════════════════════════════════════
           BANK / PETTY CASH STATEMENT VIEW
           ═════════════════════════════════════════════════════════════════════ */
        statementLoading && (!sortedTransactions || sortedTransactions.length === 0) ? (
          <div 
            style={{
              background: 'var(--bg, #FFFFFF)',
              border: '1px solid var(--border, #E4E4E4)',
              borderRadius: '16px',
              padding: '48px 24px',
              textAlign: 'center',
              color: 'var(--text-muted, #8C8C8C)'
            }}
          >
            <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 12px', display: 'block' }} />
            <div style={{ fontSize: '14px', fontWeight: 600 }}>Loading statement ledger...</div>
          </div>
        ) : sortedTransactions.length === 0 ? (
          <div 
            style={{
              background: 'var(--bg, #FFFFFF)',
              border: '1px solid var(--border, #E4E4E4)',
              borderRadius: '16px',
              padding: '54px 24px',
              textAlign: 'center'
            }}
          >
            <div 
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                background: 'var(--bg-panel, #f1f5f9)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 14px',
                color: 'var(--text-muted, #8C8C8C)'
              }}
            >
              <Coins size={22} />
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text, #0A0A0A)', margin: '0 0 6px' }}>
              No Statement Transactions Recorded
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted, #8C8C8C)', margin: '0 0 16px' }}>
              {statementSearchQuery || statementFlowFilter !== 'all' 
                ? 'No results match your search query or flow filter.' 
                : `No entries recorded for ${activeAccName}.`}
            </p>
          </div>
        ) : isMobile ? (
          /* MOBILE VIEW: Cards data arrangement */
          <div className="cred-ledger-table-wrap cred-mobile-tx-list" style={{ marginBottom: '20px' }}>
            {pagedTransactions.map((tx, idx) => {
              const isCredit = (parseFloat(tx.credit) || 0) > 0;
              const isDebit = (parseFloat(tx.debit) || 0) > 0;
              const amount = isCredit ? tx.credit : isDebit ? tx.debit : (tx.amount || 0);
              const dateStr = formatDateDisplay(tx.date);
              const timeStr = tx.time ? formatTimeDisplay(tx.time) : '';

              const cat = (tx.category || '').toLowerCase();
              const EntityIcon = cat.includes('customer') 
                ? Users 
                : cat.includes('vendor') 
                ? Building2 
                : (cat.includes('salary') || cat.includes('labour')) 
                ? HardHat 
                : cat.includes('expense') 
                ? Receipt 
                : isBanksTab 
                ? Landmark 
                : Wallet;

              const title = tx.party_name || tx.remark || (isCredit ? 'Deposit / Cash In' : 'Disbursement / Cash Out');

              const descParts = [];
              if (tx.party_name && tx.party_name !== title) descParts.push(tx.party_name);
              if (tx.remark && tx.remark !== title && !descParts.includes(tx.remark)) descParts.push(tx.remark);
              if (tx.category && tx.category !== 'General' && !descParts.includes(tx.category)) descParts.push(tx.category);
              if (tx.reference_number) descParts.push(`ref: ${tx.reference_number}`);
              if (tx.cashbook_name) descParts.push(`via: ${tx.cashbook_name}`);
              const descriptionText = descParts.join('  ·  ');

              return (
                <div 
                  key={tx.id || idx} 
                  className="cred-ledger-table-row cred-mobile-tx-card is-inert"
                  style={{
                    background: isDarkMode ? 'var(--bg-panel, #141414)' : 'var(--bg-panel, #F7F7F7)',
                    borderRadius: '20px',
                    padding: '14px 16px',
                    marginBottom: '12px',
                    boxSizing: 'border-box'
                  }}
                >
                  <div className="cred-table-mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                    {/* Top Metadata */}
                    <div 
                      className="cred-mobile-card-top" 
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        width: '100%',
                        lineHeight: 1.2
                      }}
                    >
                      <span 
                        className="cred-mobile-card-datetime" 
                        style={{
                          fontSize: '11px',
                          fontWeight: 400,
                          color: 'var(--text-muted, #8C8C8C)',
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {dateStr}{timeStr ? `, ${timeStr}` : ''}
                      </span>

                      <div 
                        className="cred-mobile-card-top-right" 
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          flexShrink: 0
                        }}
                      >
                        <span 
                          className="cred-mobile-card-balance" 
                          style={{
                            fontSize: '11.5px',
                            color: 'var(--text-muted, #8C8C8C)',
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          bal: <Money value={tx.running_balance} />
                        </span>
                        <VoucherPrintBtn
                          onClick={() => printPaymentVoucher(mapTxToVoucher(tx))}
                          title={`Print Voucher for ${tx.remark || tx.reference_number || 'Transaction'}`}
                          isDarkMode={isDarkMode}
                        />
                        {onEditTransaction && (
                          <button
                            type="button"
                            onClick={() => onEditTransaction(tx)}
                            title={tx.is_transfer ? 'Edit Transfer' : 'Edit Transaction'}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: '4px',
                              color: 'var(--text-muted, #8C8C8C)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                        )}
                        {onDeleteTransaction && (
                          <button
                            type="button"
                            onClick={() => onDeleteTransaction(tx)}
                            title={tx.is_transfer ? 'Delete Transfer & Reverse Both Accounts' : 'Delete Transaction'}
                            style={{
                              background: 'none',
                              border: 'none',
                              padding: '4px',
                              color: '#dc2626',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center'
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Middle Row */}
                    <div 
                      className="cred-mobile-card-main" 
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        width: '100%'
                      }}
                    >
                      <div 
                        className="cred-mobile-card-entity" 
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '10px',
                          minWidth: 0,
                          flex: 1
                        }}
                      >
                        <div 
                          className="cred-particulars-icon"
                          style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '50%',
                            background: isDarkMode ? '#1e2024' : '#f1f5f9',
                            border: `1px solid ${borderColor}`,
                            color: textPrimary,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            position: 'relative',
                            flexShrink: 0
                          }}
                        >
                          <EntityIcon size={16} strokeWidth={1.7} />
                          <div
                            className="cred-direction-badge"
                            style={{
                              position: 'absolute',
                              right: '-2px',
                              bottom: '-2px',
                              width: '14px',
                              height: '14px',
                              borderRadius: '50%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#ffffff',
                              background: isCredit ? '#19B25B' : isDebit ? '#E5482E' : '#8C8C8C',
                              boxShadow: '0 0 0 1.5px var(--card-bg, #ffffff)'
                            }}
                          >
                            {isCredit ? (
                              <ArrowDownLeft size={9} strokeWidth={2.5} />
                            ) : isDebit ? (
                              <ArrowUpRight size={9} strokeWidth={2.5} />
                            ) : (
                              <ArrowLeftRight size={8} strokeWidth={2.5} />
                            )}
                          </div>
                        </div>

                        <div 
                          className="cred-mobile-card-title" 
                          style={{
                            fontSize: '15px',
                            fontWeight: 600,
                            color: 'var(--text, #0A0A0A)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            lineHeight: 1.25
                          }}
                        >
                          {title}
                        </div>
                      </div>

                      <div 
                        className="cred-mobile-card-amount"
                        style={{
                          fontSize: '15.5px',
                          fontWeight: 600,
                          textAlign: 'right',
                          flexShrink: 0,
                          fontVariantNumeric: 'tabular-nums',
                          color: isCredit ? 'var(--positive, #19B25B)' : isDebit ? 'var(--danger, #E5482E)' : 'var(--text, #0A0A0A)'
                        }}
                      >
                        <span style={{ marginRight: '1px' }}>{isCredit ? '+' : isDebit ? '-' : ''}</span>
                        <Money value={amount} />
                      </div>
                    </div>

                    {/* Bottom Row */}
                    {descriptionText && (
                      <div 
                        className="cred-mobile-card-bottom" 
                        style={{
                          paddingLeft: '42px',
                          fontSize: '12px',
                          lineHeight: 1.45,
                          color: 'var(--text-muted, #737373)',
                          whiteSpace: 'normal',
                          wordBreak: 'break-word',
                          overflow: 'visible'
                        }}
                      >
                        {descriptionText}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* DESKTOP TABLE VIEW */
          <div style={{
            background: cardBg,
            border: `1px solid ${borderColor}`,
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: isDarkMode ? 'none' : '0 1px 3px rgba(0,0,0,0.02)',
            width: '100%',
            boxSizing: 'border-box'
          }}>
            {/* Table Top Action Bar */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.75rem 1rem',
              background: isDarkMode ? '#141517' : '#f8fafc',
              borderBottom: `1px solid ${borderColor}`,
              flexWrap: 'wrap',
              gap: '0.5rem'
            }}>
              <span style={{ fontSize: '0.74rem', fontWeight: '800', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {activeAccName} STATEMENT TRANSACTIONS
              </span>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '12px', flexWrap: 'wrap' }}>
                <ExportTablePdfBtn onClick={handleExportPDF} isDarkMode={isDarkMode} />
                <button
                  type="button"
                  className="cred-quiet-btn"
                  onClick={onExportStatementCSV}
                  title="Export CSV"
                >
                  <Download size={16} />
                  <span>export csv</span>
                </button>
              </div>
            </div>

            {/* Proportional Table */}
            <div style={{ width: '100%', overflowX: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', tableLayout: 'auto' }}>
                <thead>
                  <tr style={{
                    borderBottom: `1px solid ${borderColor}`,
                    background: isDarkMode ? '#141517' : '#f8fafc'
                  }}>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '13%' }}>DATE & TIME</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '12%' }}>REF # / VOUCHER</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '21%' }}>DESCRIPTION</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '14%' }}>PARTY / BENEFICIARY</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap', width: '10%' }}>CATEGORY</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: '#dc2626', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '9%' }}>MONEY OUT</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: '#16a34a', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '9%' }}>MONEY IN</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textPrimary, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right', whiteSpace: 'nowrap', width: '9%' }}>RUNNING BALANCE</th>
                    <th style={{ padding: '10px 8px', fontSize: '11px', fontWeight: '700', color: textMuted, textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'center', whiteSpace: 'nowrap', width: '7%' }}>ACTIONS</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedTransactions.map((tx, idx) => (
                    <tr
                      key={tx.id || idx}
                      className="cred-table-row"
                      style={{ borderBottom: `1px solid ${borderColor}` }}
                    >
                      <td style={{ padding: '8px 8px', fontSize: '0.8rem', color: textPrimary, verticalAlign: 'middle' }}>
                        <div style={{ fontWeight: '600' }}>{formatDateDisplay(tx.date)}</div>
                        {tx.time && (
                          <div style={{ fontSize: '0.68rem', color: textMuted }}>
                            {formatTimeDisplay(tx.time)}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.74rem', fontFamily: 'monospace', color: textMuted, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        {tx.reference_number || `TX-${tx.id}`}
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.825rem', fontWeight: '600', color: textPrimary, verticalAlign: 'middle', maxWidth: '180px' }}>
                        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={tx.remark || 'Transaction'}>
                          {tx.remark || 'Transaction'}
                        </div>
                        {tx.cashbook_name && (
                          <div style={{ fontSize: '0.68rem', color: textMuted, fontWeight: '400', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            Via: {tx.cashbook_name}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.8rem', color: textPrimary, verticalAlign: 'middle', maxWidth: '130px' }}>
                        <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={tx.party_name}>
                          {tx.party_name || '—'}
                        </div>
                      </td>
                      <td style={{ padding: '8px 8px', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <span style={{ color: 'var(--text-muted, #8C8C8C)', fontSize: '12px', fontWeight: 500 }}>
                          {tx.category || 'General'}
                        </span>
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.825rem', fontWeight: '700', textAlign: 'right', color: tx.debit > 0 ? '#dc2626' : textMuted, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        {tx.debit > 0 ? `-${safeFormatAmount(tx.debit)}` : '—'}
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.825rem', fontWeight: '700', textAlign: 'right', color: tx.credit > 0 ? '#16a34a' : textMuted, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        {tx.credit > 0 ? `+${safeFormatAmount(tx.credit)}` : '—'}
                      </td>
                      <td style={{ padding: '8px 8px', fontSize: '0.84rem', fontWeight: '800', textAlign: 'right', color: textPrimary, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        {safeFormatAmount(tx.running_balance)} <span style={{ fontSize: '0.7rem', fontWeight: '600', color: textMuted }}>SAR</span>
                      </td>
                      <td style={{ padding: '8px 8px', textAlign: 'center', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                          <VoucherPrintBtn
                            onClick={() => printPaymentVoucher(mapTxToVoucher(tx))}
                            title={`Print Voucher for ${tx.remark || tx.reference_number || 'Transaction'}`}
                            isDarkMode={isDarkMode}
                          />
                          {onEditTransaction && (
                            <button
                              type="button"
                              onClick={() => onEditTransaction(tx)}
                              title={tx.is_transfer ? 'Edit Transfer' : 'Edit Transaction'}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: '4px',
                                color: textMuted,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderRadius: '6px'
                              }}
                            >
                              <Pencil size={13} />
                            </button>
                          )}
                          {onDeleteTransaction && (
                            <button
                              type="button"
                              onClick={() => onDeleteTransaction(tx)}
                              title={tx.is_transfer ? 'Delete Transfer & Reverse Both Accounts' : 'Delete Transaction'}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: '4px',
                                color: '#dc2626',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderRadius: '6px'
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* ── 7. PAGINATION ── */}
      {isSalariesTab ? (
        <CredPagination
          page={salaryPage}
          totalPages={totalSalaryPages}
          rangeStart={salaryRangeStart}
          rangeEnd={salaryRangeEnd}
          total={totalSalaryCount}
          onPageChange={setSalaryPage}
          isMobile={isMobile}
        />
      ) : (
        <CredPagination
          page={statementPage}
          totalPages={totalStatementPages}
          rangeStart={statementRangeStart}
          rangeEnd={statementRangeEnd}
          total={totalStatementTransactions}
          onPageChange={setStatementPage}
          isMobile={isMobile}
        />
      )}

      {/* ── 8. MODAL: RECORD / EDIT SALARY PAYMENT ── */}
      {isSalaryModalOpen && createPortal(
        <div 
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 99999,
            padding: '1rem',
            boxSizing: 'border-box'
          }}
          onClick={handleCloseSalaryModal}
        >
          <div 
            style={{
              background: isDarkMode ? '#141517' : '#ffffff',
              borderRadius: '20px',
              border: `1px solid ${borderColor}`,
              maxWidth: '560px',
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              padding: '1.75rem',
              boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
              boxSizing: 'border-box'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800', color: textPrimary }}>
                  {editingSalary ? 'Edit Salary Payment' : 'Record Salary Payment'}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: textMuted }}>
                  Record staff compensation, overtime disbursements & monthly wage settlement
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseSalaryModal}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: textMuted,
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                <X size={18} />
              </button>
            </div>

            {salaryError && (
              <div style={{
                padding: '0.65rem 0.85rem',
                borderRadius: '8px',
                background: '#fee2e2',
                color: '#dc2626',
                fontSize: '0.8rem',
                marginBottom: '1rem',
                fontWeight: '600'
              }}>
                {salaryError}
              </div>
            )}

            {/* Modal Form */}
            <form onSubmit={handleSubmitSalary} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Staff Member Selection */}
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', marginBottom: '5px' }}>
                  Staff Member *
                </label>
                {staffUsers && staffUsers.length > 0 ? (
                  <select
                    value={salaryFormData.user_id}
                    onChange={handleSalaryStaffSelect}
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 0.75rem',
                      borderRadius: '8px',
                      border: `1px solid ${borderColor}`,
                      background: isDarkMode ? '#1e2024' : '#f8fafc',
                      color: textPrimary,
                      fontSize: '0.85rem',
                      fontWeight: '600',
                      outline: 'none',
                      marginBottom: '6px'
                    }}
                  >
                    <option value="">-- Select Staff User --</option>
                    {staffUsers.map(u => (
                      <option key={u.id} value={String(u.id)}>
                        {u.full_name || u.username} {u.role ? `(${u.role})` : ''}
                      </option>
                    ))}
                  </select>
                ) : null}
                <input
                  type="text"
                  placeholder="Or enter staff name directly"
                  value={salaryFormData.staff_name}
                  onChange={(e) => setSalaryFormData(prev => ({ ...prev, staff_name: e.target.value }))}
                  required
                  style={{
                    width: '100%',
                    height: '40px',
                    padding: '0 0.75rem',
                    borderRadius: '8px',
                    border: `1px solid ${borderColor}`,
                    background: isDarkMode ? '#1e2024' : '#f8fafc',
                    color: textPrimary,
                    fontSize: '0.85rem',
                    fontWeight: '600',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Month & Payment Date in 2 columns */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', marginBottom: '5px' }}>
                    Salary Month *
                  </label>
                  <input
                    type="month"
                    value={displayToMonthValue(salaryFormData.paid_month)}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSalaryFormData(prev => ({ ...prev, paid_month: monthValueToDisplay(e.target.value) }));
                      }
                    }}
                    required
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 0.75rem',
                      borderRadius: '8px',
                      border: `1px solid ${borderColor}`,
                      background: isDarkMode ? '#1e2024' : '#f8fafc',
                      color: textPrimary,
                      fontSize: '0.85rem',
                      fontWeight: '600',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                  <div style={{ fontSize: '0.7rem', color: textMuted, marginTop: '2px' }}>
                    Selected: {salaryFormData.paid_month}
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', marginBottom: '5px' }}>
                    Payment Date *
                  </label>
                  <input
                    type="date"
                    value={salaryFormData.payment_date}
                    onChange={(e) => setSalaryFormData(prev => ({ ...prev, payment_date: e.target.value }))}
                    required
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 0.75rem',
                      borderRadius: '8px',
                      border: `1px solid ${borderColor}`,
                      background: isDarkMode ? '#1e2024' : '#f8fafc',
                      color: textPrimary,
                      fontSize: '0.85rem',
                      fontWeight: '600',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>

              {/* Base Salary & Overtime in 2 columns */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', marginBottom: '5px' }}>
                    Base Salary (SAR)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={salaryFormData.base_salary}
                    onChange={(e) => {
                      const base = e.target.value;
                      setSalaryFormData(prev => {
                        const ot = parseFloat(prev.overtime_amount) || 0;
                        const b = parseFloat(base) || 0;
                        const tot = b + ot;
                        return {
                          ...prev,
                          base_salary: base,
                          amount: prev.amount ? prev.amount : (tot > 0 ? String(tot) : '')
                        };
                      });
                    }}
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 0.75rem',
                      borderRadius: '8px',
                      border: `1px solid ${borderColor}`,
                      background: isDarkMode ? '#1e2024' : '#f8fafc',
                      color: textPrimary,
                      fontSize: '0.85rem',
                      fontWeight: '600',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', marginBottom: '5px' }}>
                    Overtime Amount (SAR)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={salaryFormData.overtime_amount}
                    onChange={(e) => {
                      const ot = e.target.value;
                      setSalaryFormData(prev => {
                        const b = parseFloat(prev.base_salary) || 0;
                        const o = parseFloat(ot) || 0;
                        const tot = b + o;
                        return {
                          ...prev,
                          overtime_amount: ot,
                          amount: prev.amount ? prev.amount : (tot > 0 ? String(tot) : '')
                        };
                      });
                    }}
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 0.75rem',
                      borderRadius: '8px',
                      border: `1px solid ${borderColor}`,
                      background: isDarkMode ? '#1e2024' : '#f8fafc',
                      color: textPrimary,
                      fontSize: '0.85rem',
                      fontWeight: '600',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>

              {/* Overtime Hours & Amount Paid in 2 columns */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', marginBottom: '5px' }}>
                    Overtime Hours (Optional)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    placeholder="e.g. 10.5"
                    value={salaryFormData.overtime_hours}
                    onChange={(e) => setSalaryFormData(prev => ({ ...prev, overtime_hours: e.target.value }))}
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 0.75rem',
                      borderRadius: '8px',
                      border: `1px solid ${borderColor}`,
                      background: isDarkMode ? '#1e2024' : '#f8fafc',
                      color: textPrimary,
                      fontSize: '0.85rem',
                      fontWeight: '600',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#16a34a', textTransform: 'uppercase', marginBottom: '5px' }}>
                    Amount Paid (SAR) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={salaryFormData.amount}
                    onChange={(e) => setSalaryFormData(prev => ({ ...prev, amount: e.target.value }))}
                    required
                    style={{
                      width: '100%',
                      height: '40px',
                      padding: '0 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid #16a34a',
                      background: isDarkMode ? '#1e2024' : '#f0fdf4',
                      color: '#16a34a',
                      fontSize: '0.95rem',
                      fontWeight: '800',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>

              {/* Dynamic Live Calculation Strip */}
              {(() => {
                const b = parseFloat(salaryFormData.base_salary) || 0;
                const o = parseFloat(salaryFormData.overtime_amount) || 0;
                const totOwed = b + o;
                const paid = parseFloat(salaryFormData.amount) || 0;
                const rem = totOwed - paid;
                return (
                  <div style={{
                    padding: '0.65rem 0.85rem',
                    borderRadius: '8px',
                    background: isDarkMode ? '#1e2024' : '#f1f5f9',
                    border: `1px solid ${borderColor}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '0.78rem',
                    fontWeight: '600'
                  }}>
                    <span>Total Owed: <b>{safeFormatAmount(totOwed)} SAR</b></span>
                    <span>Paid: <b style={{ color: '#16a34a' }}>{safeFormatAmount(paid)} SAR</b></span>
                    <span>Balance: <b style={{ color: rem > 0 ? '#dc2626' : '#16a34a' }}>{safeFormatAmount(rem)} SAR</b></span>
                  </div>
                );
              })()}

              {/* Description / Notes */}
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: textMuted, textTransform: 'uppercase', marginBottom: '5px' }}>
                  Description / Remarks
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Salary settlement including overtime & allowance"
                  value={salaryFormData.description}
                  onChange={(e) => setSalaryFormData(prev => ({ ...prev, description: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.75rem',
                    borderRadius: '8px',
                    border: `1px solid ${borderColor}`,
                    background: isDarkMode ? '#1e2024' : '#f8fafc',
                    color: textPrimary,
                    fontSize: '0.825rem',
                    outline: 'none',
                    boxSizing: 'border-box',
                    fontFamily: 'inherit',
                    resize: 'vertical'
                  }}
                />
              </div>

              {/* Modal Action Buttons */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={handleCloseSalaryModal}
                  disabled={salarySaving}
                  style={{
                    padding: '0.55rem 1.15rem',
                    borderRadius: '8px',
                    border: `1px solid ${borderColor}`,
                    background: 'transparent',
                    color: textPrimary,
                    fontSize: '0.825rem',
                    fontWeight: '700',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={salarySaving}
                  style={{
                    padding: '0.55rem 1.35rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: isDarkMode ? '#ffffff' : '#0f172a',
                    color: isDarkMode ? '#0f172a' : '#ffffff',
                    fontSize: '0.825rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.45rem'
                  }}
                >
                  {salarySaving ? (
                    <>
                      <RefreshCw size={14} className="animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{editingSalary ? 'Update Payment' : 'Save Payment'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};

export default CredAccountsView;
