import React from 'react'
import { Link } from 'react-router-dom'
import { Plus, Minus, AlertCircle, AlertTriangle, Trash2, X } from '../icons'
import { Wallet as LucideWallet, Paperclip } from 'lucide-react'
import Modal from '../common/Modal'
import DynamicCustomFields from '../common/DynamicCustomFields'
import CashbookSelect from '../common/CashbookSelect'
import CustomerCombobox from '../common/CustomerCombobox'
import VendorCombobox from '../common/VendorCombobox'

const CashbookEntryModal = ({
  isOpen,
  onClose,
  isCashStaff,
  isAdmin,
  isMobileScreen,
  isDarkMode,
  editingEntry,
  submittingEntry,
  entryError,
  setEntryError,
  entryType,
  setEntryType,
  entryFormData,
  setEntryFormData,
  handleSubmitEntry,
  handlePaidAmountChange,
  handleDeleteEntry,
  customers,
  setCustomers,
  vendors,
  setVendors,
  jobOrders,
  jobOrdersList,
  invoicesList,
  customerJobOrders,
  selectedCustomerJobOrder,
  displayedCustomerDue,
  displayedCustomerInvoiceDue,
  activeJobOrderDue,
  vendorJobOrders,
  selectedVendor,
  selectedVendorJobOrder,
  selectedVendorJobFinances,
  recentDuplicateBill,
  labourLoading,
  pendingLabourers,
  selectedLabourer,
  selectedLabourWorkEntry,
  isAddingLabourer,
  setIsAddingLabourer,
  newLabourerName,
  setNewLabourerName,
  newLabourerPhone,
  setNewLabourerPhone,
  savingLabourer,
  handleCreateLabourerInline,
  handleSelectLabourer,
  handleSelectLabourWorkEntry,
  staffUsers,
  staffUsersLoading,
  fetchStaffUsers,
  fetchLabourList,
  getSalaryMonthOptions,
  getCurrentMonthDisplay,
  salaryVoucherLookup,
  salaryLookupLoading,
  salaryTotalConfirmed,
  setSalaryTotalConfirmed,
  allCategories,
  isAddingCategory,
  setIsAddingCategory,
  newCategoryInput,
  setNewCategoryInput,
  handleSaveCategory,
  roughJobFileInputRef,
  handleRoughJobAttachmentChange,
  PAYMENT_MODES,
  banks,
  pettyCashAccounts,
  userPettyCashAccounts,
  staffPrimaryAccount,
  user,
  selectedPettyCashAccountId,
  setSelectedPettyCashAccountId,
  isAddingPettyCashAccount,
  setIsAddingPettyCashAccount,
  newPettyCashAccountName,
  setNewPettyCashAccountName,
  newPettyCashAccountHolder,
  setNewPettyCashAccountHolder,
  savingPettyCashAccount,
  handleCreatePettyCashAccountInline,
  findUserPettyCashAccount,
  selectedCashoutAccount,
  currentCashoutAvailableBalance,
  isInsufficientCashoutBalance,
  activeDueLimit,
  isOverDueAmount,
  dueLimitNotice,
  safeFormatAmount
}) => {
  const borderCol = isDarkMode ? '#475569' : '#94a3b8'
  const panelBorderCol = isDarkMode ? '#3f4451' : '#cbd5e1'
  const inputBg = isDarkMode ? '#181a1f' : '#ffffff'
  const labelText = isDarkMode ? '#f1f5f9' : '#1e293b'
  const mutedText = isDarkMode ? '#cbd5e1' : '#334155'
  const primaryText = isDarkMode ? '#ffffff' : '#090d16'
  const panelBg = isDarkMode ? '#101215' : '#f8fafc'

  const labelStyle = {
    display: 'block',
    margin: 0,
    fontSize: '11px',
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: labelText,
    lineHeight: 1.2
  }

  const fieldInputStyle = {
    height: '40px',
    minHeight: '40px',
    borderRadius: '10px',
    border: `2px solid ${borderCol}`,
    background: inputBg,
    color: primaryText,
    fontSize: '13.5px',
    fontWeight: 600,
    boxSizing: 'border-box',
    width: '100%'
  }

  const selectTriggerStyle = {
    border: `2px solid ${borderCol}`,
    borderRadius: '10px',
    fontWeight: 600,
    color: primaryText,
    background: inputBg
  }

  const twoColGridStyle = {
    display: 'grid',
    gridTemplateColumns: isMobileScreen ? '1fr' : 'repeat(2, minmax(0, 1fr))',
    gap: '12px',
    alignItems: 'start'
  }

  const paidAmt = parseFloat(entryFormData.amount || 0) || 0
  const billedAmtNow = parseFloat(entryFormData.billed_amount || 0) || 0

  const getSubmitButtonLabel = () => {
    if (submittingEntry) return 'Saving...'
    if (editingEntry) {
      if (isCashStaff) return 'Update expense'
      if (entryType === 'out' && entryFormData.debit_type === 'VENDOR') return 'Update vendor transaction'
      return 'Update entry'
    }
    if (entryType === 'in') {
      if (entryFormData.is_creating_rough_job && paidAmt <= 0) {
        return 'Create job order'
      }
      return 'Save customer receipt'
    }
    if (isCashStaff) return 'Save expense'
    if (entryFormData.debit_type === 'VENDOR') {
      if (paidAmt > 0) return `Save & pay SAR ${safeFormatAmount(paidAmt)}`
      if (billedAmtNow > 0) return `Record vendor bill (SAR ${safeFormatAmount(billedAmtNow)})`
      return 'Save vendor transaction'
    }
    if (entryFormData.debit_type === 'LABOUR') return 'Save labour payment'
    if (entryFormData.debit_type === 'SALARY') return 'Save salary payment'
    if (entryFormData.debit_type === 'CUSTOMER') return 'Save customer refund'
    return 'Save debit (expense)'
  }

  const isSubmitDisabled = submittingEntry || isInsufficientCashoutBalance || isOverDueAmount

  const renderDeleteButton = (compact = false) => {
    if (!editingEntry) return null
    return (
      <button
        type="button"
        onClick={async () => {
          const toDeleteId = editingEntry.id
          onClose()
          await handleDeleteEntry(toDeleteId)
        }}
        disabled={submittingEntry}
        title="Move transaction to Recycle Bin"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '6px',
          width: compact ? 'auto' : '100%',
          background: isDarkMode ? 'rgba(239, 68, 68, 0.14)' : '#fef2f2',
          border: isDarkMode ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid #fecaca',
          color: isDarkMode ? '#f87171' : '#dc2626',
          padding: compact ? '8px 12px' : '9px 14px',
          borderRadius: '10px',
          fontSize: '12.5px',
          fontWeight: 600,
          cursor: 'pointer'
        }}
      >
        <Trash2 size={14} />
        <span>Delete Entry</span>
      </button>
    )
  }

  const renderActionButtons = (stacked = false) => (
    <div style={{ display: 'flex', flexDirection: stacked ? 'column' : 'row', gap: '8px', width: '100%' }}>
      <button
        type="button"
        onClick={onClose}
        disabled={submittingEntry}
        style={{
          height: '40px',
          padding: '0 16px',
          borderRadius: '10px',
          border: `2px solid ${borderCol}`,
          background: isDarkMode ? '#181a1f' : '#ffffff',
          color: primaryText,
          fontSize: '13px',
          fontWeight: 700,
          cursor: 'pointer',
          width: stacked ? '100%' : 'auto'
        }}
      >
        Cancel
      </button>
      <button
        type="submit"
        form="cashbook-entry-form"
        disabled={isSubmitDisabled}
        title={
          isInsufficientCashoutBalance
            ? `Cannot cash out: Insufficient balance in ${selectedCashoutAccount?.name || 'account'}`
            : (isOverDueAmount && activeDueLimit ? `Amount cannot exceed ${activeDueLimit.label} (SAR ${safeFormatAmount(activeDueLimit.max)})` : '')
        }
        style={{
          height: '42px',
          padding: '0 16px',
          borderRadius: '10px',
          border: 'none',
          background: isCashStaff || entryType === 'out'
            ? '#dc2626'
            : (isDarkMode ? '#ffffff' : '#0f172a'),
          color: (isCashStaff || entryType === 'out' || !isDarkMode) ? '#ffffff' : '#0f172a',
          fontSize: '13px',
          fontWeight: 700,
          cursor: isSubmitDisabled ? 'not-allowed' : 'pointer',
          opacity: isSubmitDisabled ? 0.5 : 1,
          width: stacked ? '100%' : 'auto',
          flex: stacked ? 'none' : 1,
          whiteSpace: 'nowrap'
        }}
      >
        {getSubmitButtonLabel()}
      </button>
    </div>
  )

  const renderCategoryField = () => (
    <div className="form-group" style={{ margin: 0 }}>
      <div style={{ height: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
        <label style={labelStyle}>Category *</label>
        {!isAddingCategory && (
          <button
            type="button"
            onClick={() => setIsAddingCategory(true)}
            style={{
              background: 'none',
              border: 'none',
              color: isDarkMode ? '#60a5fa' : '#2563eb',
              fontSize: '11px',
              fontWeight: 700,
              cursor: 'pointer',
              padding: 0,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '2px',
              whiteSpace: 'nowrap'
            }}
          >
            <Plus size={11} strokeWidth={2.5} /> Add
          </button>
        )}
      </div>
      {!isAddingCategory ? (
        <CashbookSelect
          value={entryFormData.category || 'General'}
          onChange={(val) => {
            if (val === '__add_new__') {
              setIsAddingCategory(true)
            } else {
              setEntryFormData(prev => ({ ...prev, category: val }))
            }
          }}
          options={[
            ...allCategories.map(c => ({ id: c, label: c })),
            { id: '__add_new__', label: '+ Add New Category...' }
          ]}
          variant="modal-field"
          ariaLabel="Category"
          isDark={isDarkMode}
          triggerStyle={selectTriggerStyle}
        />
      ) : (
        <div style={{ display: 'flex', gap: '6px', alignItems: 'center', height: '40px' }}>
          <input
            type="text"
            className="cred-input"
            value={newCategoryInput}
            onChange={(e) => setNewCategoryInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleSaveCategory(newCategoryInput, 'entry')
              } else if (e.key === 'Escape') {
                setIsAddingCategory(false)
                setNewCategoryInput('')
              }
            }}
            autoFocus
            style={{ flex: 1, ...fieldInputStyle }}
          />
          <button
            type="button"
            onClick={() => handleSaveCategory(newCategoryInput, 'entry')}
            disabled={!newCategoryInput.trim()}
            style={{
              background: isDarkMode ? '#ffffff' : '#0f172a',
              color: isDarkMode ? '#0f172a' : '#ffffff',
              border: 'none',
              borderRadius: '10px',
              padding: '0 10px',
              fontSize: '12px',
              fontWeight: 700,
              cursor: newCategoryInput.trim() ? 'pointer' : 'not-allowed',
              opacity: newCategoryInput.trim() ? 1 : 0.6,
              height: '40px'
            }}
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => {
              setIsAddingCategory(false)
              setNewCategoryInput('')
            }}
            style={{
              background: isDarkMode ? '#1e2024' : '#f1f5f9',
              color: isDarkMode ? '#cbd5e1' : '#475569',
              border: `1px solid ${borderCol}`,
              borderRadius: '10px',
              padding: '0 9px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              height: '40px'
            }}
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  )

  const renderPaymentModeField = () => {
    const isVendorDebit = entryType === 'out' && entryFormData.debit_type === 'VENDOR'
    const isPaymentOptional = (isVendorDebit || (entryType === 'in' && entryFormData.is_creating_rough_job)) && paidAmt <= 0
    return (
      <div className="form-group" style={{ margin: 0 }}>
        <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
          <label style={labelStyle}>
            Payment Mode {isPaymentOptional ? '(Optional)' : '*'}
          </label>
        </div>
        <CashbookSelect
          value={isCashStaff ? 'Petty Cash' : ((entryFormData.payment_mode && entryFormData.payment_mode !== 'Cash') ? entryFormData.payment_mode : 'Petty Cash')}
          disabled={isCashStaff}
          onChange={(mode) => {
            setEntryFormData(prev => ({
              ...prev,
              payment_mode: mode,
              ...(mode === 'Bank Transfer' ? {
                bank_account: prev.bank_account || (banks.length > 0 ? banks[0].id : ''),
                bank_account_name: prev.bank_account_name || (banks.length > 0 ? banks[0].bank_name : '')
              } : {
                bank_account: '',
                bank_account_name: ''
              })
            }))
            if (mode === 'Petty Cash' && !selectedPettyCashAccountId && pettyCashAccounts.length > 0) {
              const matched = findUserPettyCashAccount(pettyCashAccounts, user)
              setSelectedPettyCashAccountId(matched ? String(matched.id) : '')
            }
          }}
          options={isCashStaff ? [{ id: 'Petty Cash', label: 'Petty Cash' }] : PAYMENT_MODES.filter(m => m !== 'All').map(m => ({ id: m, label: m }))}
          variant="modal-field"
          ariaLabel="Payment Mode"
          isDark={isDarkMode}
          triggerStyle={selectTriggerStyle}
        />
      </div>
    )
  }

  const renderAccountChannelField = () => {
    const channelTitle = entryType === 'in' ? 'Received Into' : 'Paid From'

    if (isCashStaff) {
      const bal = parseFloat(staffPrimaryAccount?.balance || 0)
      return (
        <div className="form-group" style={{ margin: 0 }}>
          <div style={{ height: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
            <label style={labelStyle}>{channelTitle} *</label>
            <span style={{ fontSize: '11px', fontWeight: 700, color: bal > 0 ? '#16a34a' : '#dc2626' }}>
              Bal: SAR {safeFormatAmount(bal)}
            </span>
          </div>
          <div style={{
            padding: '0 12px',
            height: '40px',
            borderRadius: '10px',
            background: isDarkMode ? '#181a1f' : '#f8fafc',
            border: `2px solid ${borderCol}`,
            fontSize: '13px',
            color: primaryText,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              <LucideWallet size={15} />
              <span>{staffPrimaryAccount ? staffPrimaryAccount.name : 'Petty Cash'}</span>
            </span>
            <span style={{ fontSize: '12px', fontWeight: 700, color: bal > 0 ? '#16a34a' : '#dc2626' }}>
              SAR {safeFormatAmount(bal)}
            </span>
          </div>
        </div>
      )
    }

    if (entryFormData.payment_mode === 'Bank Transfer') {
      return (
        <div className="form-group" style={{ margin: 0 }}>
          <div style={{ height: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
            <label style={labelStyle}>
              {channelTitle} (Bank) {((entryType === 'out' && entryFormData.debit_type === 'VENDOR') || (entryType === 'in' && entryFormData.is_creating_rough_job)) && paidAmt <= 0 ? '(Optional)' : '*'}
            </label>
          </div>
          {banks.length === 0 ? (
            <div style={{ fontSize: '12px', color: '#b91c1c', padding: '6px 0', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <AlertTriangle size={14} color="#b91c1c" />
              <span>
                No active bank accounts found. Configure in{' '}
                <Link to="/banks" style={{ color: primaryText, textDecoration: 'underline', fontWeight: 700 }}>
                  Banks
                </Link>.
              </span>
            </div>
          ) : (
            <CashbookSelect
              value={entryFormData.bank_account || ''}
              onChange={(selectedId) => {
                const bObj = banks.find(b => String(b.id) === String(selectedId))
                setEntryFormData(prev => ({
                  ...prev,
                  bank_account: selectedId,
                  bank_account_name: bObj?.bank_name || ''
                }))
              }}
              options={[
                { id: '', label: '-- Select Bank Account --' },
                ...banks.map(b => ({
                  id: String(b.id),
                  label: `${b.bank_name} — Bal: SAR ${safeFormatAmount(b.balance || 0)}`
                }))
              ]}
              variant="modal-field"
              ariaLabel="Select Bank Account"
              isDark={isDarkMode}
              triggerStyle={selectTriggerStyle}
            />
          )}
        </div>
      )
    }

    return (
      <div className="form-group" style={{ margin: 0 }}>
        <div style={{ height: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
          <label style={labelStyle}>{channelTitle}</label>
          {!isAddingPettyCashAccount && (
            <button
              type="button"
              onClick={() => {
                setIsAddingPettyCashAccount(true)
                setNewPettyCashAccountName('')
                setNewPettyCashAccountHolder('')
              }}
              style={{
                background: 'none',
                border: 'none',
                color: isDarkMode ? '#60a5fa' : '#2563eb',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
                padding: 0
              }}
            >
              <Plus size={11} strokeWidth={2.5} /> Add New
            </button>
          )}
        </div>

        {isAddingPettyCashAccount ? (
          <div style={{
            background: isDarkMode ? '#0d0e10' : '#f8fafc',
            border: `1px solid ${borderCol}`,
            borderRadius: '10px',
            padding: '10px'
          }}>
            <div style={{ fontSize: '11.5px', fontWeight: 700, color: primaryText, marginBottom: '6px' }}>
              Add Petty Cash Account
            </div>
            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="cred-input"
                placeholder="Account Name"
                value={newPettyCashAccountName}
                onChange={(e) => setNewPettyCashAccountName(e.target.value)}
                style={{ flex: 1, minWidth: '120px', height: '36px', borderRadius: '8px', boxSizing: 'border-box' }}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleCreatePettyCashAccountInline()
                  } else if (e.key === 'Escape') {
                    setIsAddingPettyCashAccount(false)
                    setNewPettyCashAccountName('')
                    setNewPettyCashAccountHolder('')
                  }
                }}
              />
              <input
                type="text"
                className="cred-input"
                placeholder="Holder Name"
                value={newPettyCashAccountHolder}
                onChange={(e) => setNewPettyCashAccountHolder(e.target.value)}
                style={{ flex: 1, minWidth: '110px', height: '36px', borderRadius: '8px', boxSizing: 'border-box' }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleCreatePettyCashAccountInline()
                  } else if (e.key === 'Escape') {
                    setIsAddingPettyCashAccount(false)
                    setNewPettyCashAccountName('')
                    setNewPettyCashAccountHolder('')
                  }
                }}
              />
              <button
                type="button"
                onClick={handleCreatePettyCashAccountInline}
                disabled={savingPettyCashAccount || !newPettyCashAccountName.trim()}
                style={{
                  background: isDarkMode ? '#ffffff' : '#0f172a',
                  color: isDarkMode ? '#0f172a' : '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0 12px',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: newPettyCashAccountName.trim() && !savingPettyCashAccount ? 'pointer' : 'not-allowed',
                  opacity: newPettyCashAccountName.trim() && !savingPettyCashAccount ? 1 : 0.6,
                  height: '36px'
                }}
              >
                {savingPettyCashAccount ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsAddingPettyCashAccount(false)
                  setNewPettyCashAccountName('')
                  setNewPettyCashAccountHolder('')
                }}
                style={{
                  background: isDarkMode ? '#1e2024' : '#f1f5f9',
                  color: mutedText,
                  border: `1px solid ${borderCol}`,
                  borderRadius: '8px',
                  padding: '0 10px',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  height: '36px'
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <CashbookSelect
            value={selectedPettyCashAccountId || ''}
            onChange={(val) => {
              if (val === '__add_new__') {
                setIsAddingPettyCashAccount(true)
                setNewPettyCashAccountName('')
                setNewPettyCashAccountHolder('')
              } else {
                setSelectedPettyCashAccountId(val)
              }
            }}
            options={[
              { id: '', label: '-- Select Petty Cash Account --' },
              ...userPettyCashAccounts.map(a => ({
                id: String(a.id),
                label: `${a.name} — Bal: SAR ${safeFormatAmount(a.balance || 0)}`
              }))
            ]}
            variant="modal-field"
            ariaLabel="Select Petty Cash Account"
            isDark={isDarkMode}
            triggerStyle={selectTriggerStyle}
          />
        )}
      </div>
    )
  }

  const renderRemarkField = () => (
    <div className="form-group" style={{ margin: 0 }}>
      <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
        <label style={labelStyle}>Remark *</label>
      </div>
      <input
        type="text"
        className="cred-input"
        placeholder={entryType === 'in' ? 'Part payment for office branding' : (entryFormData.debit_type === 'CUSTOMER' ? 'Refund payout, deposit return...' : 'e.g. Office supplies, travel, fuel...')}
        value={entryFormData.remark}
        onChange={(e) => setEntryFormData(prev => ({ ...prev, remark: e.target.value }))}
        required
        style={fieldInputStyle}
      />
    </div>
  )

  // Compute live right-panel account balance forecast across Cash In & Cash Out
  const getAccountForecast = () => {
    const mode = isCashStaff ? 'Petty Cash' : (entryFormData.payment_mode || 'Petty Cash')
    let accName = ''
    let baseBal = null

    if (isCashStaff) {
      accName = staffPrimaryAccount?.name || 'Petty cash'
      baseBal = parseFloat(staffPrimaryAccount?.balance || 0)
      if (editingEntry && editingEntry.entry_type === 'out' && String(editingEntry.petty_cash_account) === String(staffPrimaryAccount?.id)) {
        baseBal += parseFloat(editingEntry.amount || 0)
      }
    } else if (mode === 'Bank Transfer') {
      const bankId = entryFormData.bank_account || (banks.length > 0 ? banks[0].id : null)
      const b = banks.find(x => String(x.id) === String(bankId))
      if (b) {
        accName = b.bank_name
        baseBal = parseFloat(b.balance || 0)
        if (editingEntry && String(editingEntry.bank_account) === String(b.id)) {
          baseBal += editingEntry.entry_type === 'out'
            ? parseFloat(editingEntry.amount || 0)
            : -parseFloat(editingEntry.amount || 0)
        }
      }
    } else {
      const pca = userPettyCashAccounts.find(a => String(a.id) === String(selectedPettyCashAccountId)) ||
        pettyCashAccounts.find(a => String(a.id) === String(selectedPettyCashAccountId))
      if (pca) {
        accName = pca.name
        baseBal = parseFloat(pca.balance || 0)
        if (editingEntry && String(editingEntry.petty_cash_account) === String(pca.id)) {
          baseBal += editingEntry.entry_type === 'out'
            ? parseFloat(editingEntry.amount || 0)
            : -parseFloat(editingEntry.amount || 0)
        }
      }
    }

    if (baseBal === null) return null
    const afterBal = entryType === 'in' ? baseBal + paidAmt : baseBal - paidAmt
    return {
      isBank: mode === 'Bank Transfer',
      accName,
      baseBal,
      afterBal
    }
  }

  // Compute context summary card metrics
  const renderSummaryCard = () => {
    let headerLabel = 'TRANSACTION SUMMARY'
    let titlePrimary = entryFormData.party_name || (entryType === 'in' ? 'Select customer' : 'General entry')
    let titleSub = ''
    let showProgress = false
    let basePct = 0
    let deltaPct = 0
    let baseLegend = 'Paid'
    let deltaLegend = 'This entry'
    let deltaColor = entryType === 'in' ? '#16a34a' : '#2563eb'
    let rows = []
    let heroLabel = 'Balance due after'
    let heroValue = 0
    let autoFillValue = null
    let statusBadge = null

    if (entryType === 'in') {
      deltaLegend = 'This receipt'
      baseLegend = 'Received'
      deltaColor = '#16a34a'
      if (selectedCustomerJobOrder) {
        headerLabel = 'JOB SUMMARY'
        const orderIdStr = String(selectedCustomerJobOrder.order_id || selectedCustomerJobOrder.id || '').trim().replace(/^#+/, '')
        titlePrimary = /^JOB/i.test(orderIdStr) ? `#${orderIdStr.toUpperCase()}` : `#JOB${orderIdStr}`
        titleSub = `${selectedCustomerJobOrder.title || ''}${entryFormData.party_name ? ` · ${entryFormData.party_name}` : ''}`
        const jobTotal = parseFloat(selectedCustomerJobOrder.total_amount) || 0
        const rawDue = parseFloat(selectedCustomerJobOrder.due_amount != null ? selectedCustomerJobOrder.due_amount : selectedCustomerJobOrder.balance)
        const currentDue = isNaN(rawDue) ? Math.max(0, jobTotal - (parseFloat(selectedCustomerJobOrder.paid_amount) || 0)) : Math.max(0, rawDue)
        const sameJobEdit = Boolean(editingEntry && editingEntry.entry_type === 'in' && String(editingEntry.job_order) === String(selectedCustomerJobOrder.id))
        const editOffset = sameJobEdit ? (parseFloat(editingEntry.amount) || 0) : 0
        const receivedBefore = Math.max(0, jobTotal - (currentDue + editOffset))
        const dueAfter = Math.max(0, currentDue + editOffset - paidAmt)

        showProgress = jobTotal > 0
        if (showProgress) {
          basePct = Math.min(100, (receivedBefore / jobTotal) * 100)
          deltaPct = Math.min(100 - basePct, (paidAmt / jobTotal) * 100)
        }

        rows = [
          { label: 'Job value', value: `SAR ${safeFormatAmount(jobTotal)}` },
          { label: 'Received so far', value: `SAR ${safeFormatAmount(receivedBefore)}` },
          { label: 'This receipt', value: `+ SAR ${safeFormatAmount(paidAmt)}`, color: '#16a34a' }
        ]
        heroLabel = 'Balance due after'
        heroValue = dueAfter
        autoFillValue = currentDue + editOffset
      } else if (entryFormData.is_creating_rough_job) {
        headerLabel = 'NEW JOB SUMMARY'
        titlePrimary = entryFormData.rough_job_title || 'New Job Order'
        titleSub = entryFormData.party_name || 'Customer'
        const est = parseFloat(entryFormData.rough_job_estimated_amount || 0) || 0
        const dueAfter = Math.max(0, est - paidAmt)
        showProgress = est > 0
        if (showProgress) {
          deltaPct = Math.min(100, (paidAmt / est) * 100)
        }
        rows = [
          { label: 'Estimated value', value: `SAR ${safeFormatAmount(est)}` },
          { label: 'Received so far', value: 'SAR 0.00' },
          { label: 'This receipt', value: `+ SAR ${safeFormatAmount(paidAmt)}`, color: '#16a34a' }
        ]
        heroValue = dueAfter
        autoFillValue = est
      } else {
        headerLabel = 'CUSTOMER SUMMARY'
        titlePrimary = entryFormData.party_name || 'Select customer'
        titleSub = displayedCustomerDue > 0 ? 'Outstanding receivables' : 'Open receipt'
        const dueBefore = Math.max(0, displayedCustomerDue || 0)
        const dueAfter = Math.max(0, dueBefore - paidAmt)
        showProgress = dueBefore > 0
        if (showProgress) {
          deltaPct = Math.min(100, (paidAmt / dueBefore) * 100)
        }
        rows = [
          { label: 'Total due before', value: `SAR ${safeFormatAmount(dueBefore)}` },
          { label: 'This receipt', value: `+ SAR ${safeFormatAmount(paidAmt)}`, color: '#16a34a' }
        ]
        heroValue = dueAfter
        autoFillValue = dueBefore > 0 ? dueBefore : null
      }
    } else if (entryFormData.debit_type === 'VENDOR' && !isCashStaff) {
      headerLabel = selectedVendorJobOrder ? 'VENDOR JOB SUMMARY' : 'VENDOR SUMMARY'
      baseLegend = 'Paid'
      deltaLegend = 'This payout'
      deltaColor = '#2563eb'
      if (selectedVendorJobOrder && selectedVendor) {
        const orderIdStr = String(selectedVendorJobOrder.order_id || selectedVendorJobOrder.id || '').replace(/^#+/, '')
        titlePrimary = `#${orderIdStr}`
        titleSub = `${selectedVendorJobOrder.title || ''} · ${selectedVendor.name}`
        const totBilled = (selectedVendorJobFinances.billed || 0) + billedAmtNow
        const paidSoFar = selectedVendorJobFinances.paid || 0
        const dueAfter = Math.max(0, totBilled - paidSoFar - paidAmt)
        showProgress = totBilled > 0
        if (showProgress) {
          basePct = Math.min(100, (paidSoFar / totBilled) * 100)
          deltaPct = Math.min(100 - basePct, (paidAmt / totBilled) * 100)
        }
        rows = [
          { label: 'Total billed', value: `SAR ${safeFormatAmount(totBilled)}` },
          { label: 'Paid so far', value: `SAR ${safeFormatAmount(paidSoFar)}` },
          ...(billedAmtNow > 0 ? [{ label: 'Billed now', value: `+ SAR ${safeFormatAmount(billedAmtNow)}` }] : []),
          { label: 'Paid out', value: `- SAR ${safeFormatAmount(paidAmt)}`, color: '#2563eb' }
        ]
        heroLabel = 'Remaining due after'
        heroValue = dueAfter
        autoFillValue = Math.max(0, totBilled - paidSoFar)
      } else if (selectedVendor) {
        titlePrimary = selectedVendor.name
        titleSub = 'All Orders & Invoices'
        const prevBilled = parseFloat(selectedVendor.total_billed || 0)
        const prevPaid = parseFloat(selectedVendor.paid_amount || 0)
        const totBilled = prevBilled + billedAmtNow
        const dueAfter = Math.max(0, totBilled - prevPaid - paidAmt)
        showProgress = totBilled > 0
        if (showProgress) {
          basePct = Math.min(100, (prevPaid / totBilled) * 100)
          deltaPct = Math.min(100 - basePct, (paidAmt / totBilled) * 100)
        }
        rows = [
          { label: 'Total billed', value: `SAR ${safeFormatAmount(totBilled)}` },
          { label: 'Paid so far', value: `SAR ${safeFormatAmount(prevPaid)}` },
          ...(billedAmtNow > 0 ? [{ label: 'Billed now', value: `+ SAR ${safeFormatAmount(billedAmtNow)}` }] : []),
          { label: 'Paid out', value: `- SAR ${safeFormatAmount(paidAmt)}`, color: '#2563eb' }
        ]
        heroLabel = 'Remaining due after'
        heroValue = dueAfter
        autoFillValue = Math.max(0, totBilled - prevPaid)
      } else {
        titlePrimary = entryFormData.party_name || 'Select vendor'
        titleSub = 'Vendor billing & disbursement'
        rows = [
          { label: 'Billed now', value: `SAR ${safeFormatAmount(billedAmtNow)}` },
          { label: 'Paid out', value: `SAR ${safeFormatAmount(paidAmt)}`, color: '#2563eb' }
        ]
        heroLabel = 'Bill balance after'
        heroValue = Math.max(0, billedAmtNow - paidAmt)
      }

      if (billedAmtNow > 0 && paidAmt === 0) statusBadge = { label: 'Unpaid Credit Bill', bg: '#fee2e2', fg: '#dc2626' }
      else if (billedAmtNow === 0 && paidAmt > 0) statusBadge = { label: 'Settlement Only', bg: '#dcfce7', fg: '#15803d' }
      else if (billedAmtNow > 0 && paidAmt === billedAmtNow) statusBadge = { label: 'Paid in Full', bg: '#dcfce7', fg: '#15803d' }
      else if (billedAmtNow > 0 && paidAmt < billedAmtNow) statusBadge = { label: 'Partial Payment', bg: '#dbeafe', fg: '#1d4ed8' }
    } else if (entryFormData.debit_type === 'LABOUR' && !isCashStaff) {
      headerLabel = 'LABOUR WAGES SUMMARY'
      titlePrimary = selectedLabourer?.name || entryFormData.party_name || 'Select labourer'
      titleSub = selectedLabourWorkEntry ? (selectedLabourWorkEntry.job_order_title || 'Work entry') : 'Overall pending wages'
      const dueBefore = selectedLabourWorkEntry
        ? Math.max(0, (parseFloat(selectedLabourWorkEntry.payment_amount) || 0) - (parseFloat(selectedLabourWorkEntry.paid_amount) || 0))
        : (selectedLabourer ? (parseFloat(selectedLabourer.totalDue) || 0) : 0)
      const dueAfter = Math.max(0, dueBefore - paidAmt)
      rows = [
        { label: 'Wages due', value: `SAR ${safeFormatAmount(dueBefore)}` },
        { label: 'This payout', value: `- SAR ${safeFormatAmount(paidAmt)}`, color: '#dc2626' }
      ]
      heroLabel = 'Wages due after'
      heroValue = dueAfter
      autoFillValue = dueBefore > 0 ? dueBefore : null
    } else if (entryFormData.debit_type === 'CUSTOMER' && !isCashStaff) {
      headerLabel = 'CUSTOMER REFUND SUMMARY'
      const currentCust = customers.find(c => String(c.id) === String(entryFormData.customer))
      const payable = currentCust ? Math.max(0, parseFloat(currentCust.remaining_payable ?? currentCust.payable_amount) || 0) : 0
      titlePrimary = currentCust?.name || entryFormData.party_name || 'Select customer'
      titleSub = 'Customer refund / deposit return'
      rows = [
        { label: 'Refundable payable', value: `SAR ${safeFormatAmount(payable)}` },
        { label: 'This payout', value: `- SAR ${safeFormatAmount(paidAmt)}`, color: '#dc2626' }
      ]
      heroLabel = 'Remaining payable'
      heroValue = Math.max(0, payable - paidAmt)
      autoFillValue = payable > 0 ? payable : null
    } else if (entryFormData.debit_type === 'SALARY' && !isCashStaff) {
      headerLabel = 'SALARY PAYOUT SUMMARY'
      titlePrimary = entryFormData.staff_name || 'Select staff'
      titleSub = entryFormData.paid_month || getCurrentMonthDisplay()
      const totalSal = parseFloat(salaryVoucherLookup?.total_salary || entryFormData.total_salary || 0) || 0
      const alreadyPaid = parseFloat(salaryVoucherLookup?.amount || 0) || 0
      const remAfter = Math.max(0, totalSal - alreadyPaid - paidAmt)
      rows = [
        { label: 'Salary entitlement', value: `SAR ${safeFormatAmount(totalSal)}` },
        { label: 'Paid so far', value: `SAR ${safeFormatAmount(alreadyPaid)}` },
        { label: 'This payout', value: `- SAR ${safeFormatAmount(paidAmt)}`, color: '#dc2626' }
      ]
      heroLabel = 'Remaining after'
      heroValue = remAfter
    } else {
      headerLabel = 'EXPENSE SUMMARY'
      titlePrimary = entryFormData.category || 'General'
      titleSub = entryFormData.party_name || 'Company Expense'
      rows = [
        { label: 'Payment mode', value: isCashStaff ? 'Petty Cash' : (entryFormData.payment_mode || 'Petty Cash') },
        { label: 'Cash outflow', value: `- SAR ${safeFormatAmount(paidAmt)}`, color: '#dc2626' }
      ]
      heroLabel = 'Expense total'
      heroValue = paidAmt
    }

    const forecast = getAccountForecast()

    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        height: '100%',
        background: panelBg,
        border: `1.5px solid ${panelBorderCol}`,
        borderRadius: '14px',
        padding: '16px',
        boxSizing: 'border-box',
        gap: '14px'
      }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <span style={labelStyle}>{headerLabel}</span>
            {statusBadge && (
              <span style={{
                fontSize: '10.5px',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: '999px',
                background: statusBadge.bg,
                color: statusBadge.fg
              }}>
                {statusBadge.label}
              </span>
            )}
          </div>

          <div>
            <div style={{ fontSize: '15px', fontWeight: 700, color: primaryText, lineHeight: 1.3 }}>
              {titlePrimary}
            </div>
            {titleSub && (
              <div style={{ fontSize: '12px', color: mutedText, marginTop: '2px', wordBreak: 'break-word' }}>
                {titleSub}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', paddingTop: '2px' }}>
            {rows.map((r, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px' }}>
                <span style={{ color: mutedText }}>{r.label}</span>
                <span style={{ fontWeight: 700, color: r.color || primaryText, fontVariantNumeric: 'tabular-nums' }}>
                  {r.value}
                </span>
              </div>
            ))}
          </div>

          <div style={{ borderTop: `1.5px solid ${panelBorderCol}`, paddingTop: '10px' }}>
            <div style={{ fontSize: '11.5px', color: mutedText, marginBottom: '2px' }}>{heroLabel}</div>
            <div
              onClick={() => {
                if (autoFillValue && autoFillValue > 0 && !entryFormData.amount) {
                  setEntryFormData(prev => ({ ...prev, amount: autoFillValue.toFixed(2) }))
                }
              }}
              title={autoFillValue > 0 && !entryFormData.amount ? 'Click to auto-fill due amount' : ''}
              style={{
                fontSize: '1.5rem',
                fontWeight: 800,
                color: primaryText,
                letterSpacing: '-0.02em',
                fontVariantNumeric: 'tabular-nums',
                cursor: autoFillValue > 0 && !entryFormData.amount ? 'pointer' : 'default'
              }}
            >
              SAR {safeFormatAmount(heroValue)}
            </div>
          </div>

          {forecast && (
            <div style={{
              background: isInsufficientCashoutBalance
                ? (isDarkMode ? 'rgba(239, 68, 68, 0.14)' : '#fef2f2')
                : (isDarkMode ? '#16181d' : '#ffffff'),
              border: isInsufficientCashoutBalance
                ? '1.5px solid #fca5a5'
                : `1.5px solid ${panelBorderCol}`,
              borderRadius: '10px',
              padding: '9px 11px',
              fontSize: '12px',
              color: isInsufficientCashoutBalance ? '#dc2626' : mutedText,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px'
            }}>
              <span>
                {forecast.isBank ? 'Bank balance' : 'Petty cash'} after this {entryType === 'in' ? 'receipt' : 'payment'}:
              </span>
              <strong style={{ color: isInsufficientCashoutBalance ? '#dc2626' : primaryText, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                SAR {safeFormatAmount(forecast.afterBal)}
              </strong>
            </div>
          )}
        </div>

        {!isMobileScreen && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '4px' }}>
            {renderActionButtons(true)}
            {renderDeleteButton(false)}
          </div>
        )}
      </div>
    )
  }

  return (
    <Modal
      className="cred-modal-shell cashbook-entry-modal"
      isOpen={isOpen}
      onClose={onClose}
      title={(
        <div>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, lineHeight: 1.25, color: primaryText }}>
            {editingEntry ? (isCashStaff ? 'Edit expense' : 'Edit transaction') : 'Add transaction'}
          </div>
          <div style={{ fontSize: '0.78rem', fontWeight: 500, color: mutedText, marginTop: '2px' }}>
            Record money coming in or going out
          </div>
        </div>
      )}
      maxWidth={isMobileScreen ? '680px' : '940px'}
      style={{
        borderRadius: '20px',
        background: isDarkMode ? '#141517' : '#ffffff',
        border: `1.5px solid ${panelBorderCol}`,
        color: primaryText,
        boxShadow: isDarkMode ? '0 24px 64px rgba(0, 0, 0, 0.8)' : '0 20px 48px rgba(0, 0, 0, 0.16)'
      }}
      footer={isMobileScreen ? (
        <div style={{ display: 'flex', justifyContent: editingEntry ? 'space-between' : 'flex-end', alignItems: 'center', flexWrap: 'wrap', gap: '8px', width: '100%' }}>
          {renderDeleteButton(true)}
          <div style={{ display: 'flex', gap: '8px', flex: editingEntry ? '1 1 auto' : '1 1 100%', justifyContent: 'flex-end' }}>
            {renderActionButtons(false)}
          </div>
        </div>
      ) : null}
    >
      <form
        id="cashbook-entry-form"
        onSubmit={handleSubmitEntry}
        style={{ width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}
      >
        {entryError && (
          <div className="error-message" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <AlertCircle size={18} /> {entryError}
          </div>
        )}

        <div style={{
          display: 'grid',
          gridTemplateColumns: isMobileScreen ? 'minmax(0, 1fr)' : 'minmax(0, 1.48fr) minmax(275px, 1fr)',
          gap: isMobileScreen ? '1rem' : '1.35rem',
          alignItems: 'stretch'
        }}>
          {/* LEFT COLUMN: FORM INPUTS */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', minWidth: 0 }}>
            {/* Admin Credit/Debit Toggle + Debit Type (side by side for Debit) */}
            {!isCashStaff ? (
              <div style={entryType === 'out' ? twoColGridStyle : { display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                    <label style={labelStyle}>Designation *</label>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '12px' }}>
                    {entryType === 'in' ? (
                      <button
                        type="button"
                        onClick={() => {
                          setEntryType('in')
                          if (entryFormData.vendor) {
                            setEntryFormData(prev => ({ ...prev, party_name: '', vendor: '', job_order: '', job_order_title: '', billed_amount: '' }))
                          }
                        }}
                        style={{
                          height: '40px',
                          minHeight: '40px',
                          padding: '0 12px',
                          boxSizing: 'border-box',
                          borderRadius: '10px',
                          border: '2px solid #15803d',
                          background: '#16a34a',
                          color: '#ffffff',
                          fontWeight: 700,
                          fontSize: '13px',
                          lineHeight: 1,
                          whiteSpace: 'nowrap',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '5px',
                          cursor: 'default'
                        }}
                      >
                        <Plus size={14} strokeWidth={2.5} /> Credit (In)
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEntryType('out')
                          if (entryFormData.customer) {
                            setEntryFormData(prev => ({ ...prev, party_name: '', customer: '', job_order: '', job_order_title: '' }))
                          }
                        }}
                        style={{
                          height: '40px',
                          minHeight: '40px',
                          padding: '0 12px',
                          boxSizing: 'border-box',
                          borderRadius: '10px',
                          border: '2px solid #b91c1c',
                          background: '#dc2626',
                          color: '#ffffff',
                          fontWeight: 700,
                          fontSize: '13px',
                          lineHeight: 1,
                          whiteSpace: 'nowrap',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '5px',
                          cursor: 'default'
                        }}
                      >
                        <Minus size={14} strokeWidth={2.5} /> Debit (Out)
                      </button>
                    )}
                  </div>
                </div>

                {entryType === 'out' && (
                  <div style={{ minWidth: 0 }}>
                    <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                      <label style={labelStyle}>Type *</label>
                    </div>
                    <CashbookSelect
                      value={entryFormData.debit_type || 'Company Expense'}
                      onChange={(val) => {
                        if (val === 'SALARY') fetchStaffUsers()
                        if (val === 'LABOUR') fetchLabourList()
                        setEntryFormData(prev => ({
                          ...prev,
                          debit_type: val,
                          party_name: val === 'Company Expense' ? '' : prev.party_name,
                          vendor: val === 'VENDOR' ? prev.vendor : '',
                          customer: val === 'CUSTOMER' ? prev.customer : '',
                          labour: val === 'LABOUR' ? prev.labour : '',
                          staff_user: val === 'SALARY' ? prev.staff_user : '',
                          staff_name: val === 'SALARY' ? prev.staff_name : '',
                          job_order: (val === 'VENDOR' || val === 'CUSTOMER' || val === 'LABOUR') ? prev.job_order : '',
                          job_order_title: (val === 'VENDOR' || val === 'CUSTOMER' || val === 'LABOUR') ? prev.job_order_title : '',
                          category: val === 'SALARY' ? 'Salary' : (val === 'LABOUR' ? 'Labour' : prev.category)
                        }))
                      }}
                      options={[
                        { id: 'Company Expense', label: 'Company Expense' },
                        { id: 'VENDOR', label: 'VENDOR' },
                        { id: 'LABOUR', label: 'Labourers' },
                        ...(isAdmin ? [{ id: 'SALARY', label: 'SALARY' }] : []),
                        { id: 'CUSTOMER', label: 'CUSTOMER' }
                      ]}
                      variant="modal-field"
                      ariaLabel="Debit Type"
                      isDark={isDarkMode}
                      triggerStyle={selectTriggerStyle}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 12px',
                borderRadius: '999px',
                background: 'rgba(220, 38, 38, 0.1)',
                color: '#dc2626',
                fontSize: '12px',
                fontWeight: 700,
                width: 'fit-content'
              }}>
                <Minus size={14} strokeWidth={2.5} /> Debit • Company Expense
              </div>
            )}

            {/* Row 1: DATE | REFERENCE NO. */}
            <div style={{ display: 'grid', gridTemplateColumns: isMobileScreen ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '12px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                  <label style={labelStyle}>Date</label>
                </div>
                <input
                  type="date"
                  className="cred-input"
                  value={entryFormData.date || ''}
                  onChange={(e) => setEntryFormData(prev => ({ ...prev, date: e.target.value }))}
                  style={fieldInputStyle}
                />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                  <label style={labelStyle}>Reference No.</label>
                </div>
                <input
                  type="text"
                  className="cred-input"
                  placeholder="Auto-generated"
                  value={entryFormData.reference_number || ''}
                  onChange={(e) => setEntryFormData(prev => ({ ...prev, reference_number: e.target.value }))}
                  style={{
                    ...fieldInputStyle,
                    background: inputBg
                  }}
                />
              </div>
            </div>

            {/* Entity Selection */}
            {!isCashStaff && entryType === 'in' && (
              <>
                <div style={twoColGridStyle}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                      <label style={labelStyle}>Customer *</label>
                    </div>
                    <CustomerCombobox
                      value={entryFormData.party_name}
                      onChange={(name) => {
                        setEntryError('')
                        const qName = (name || '').trim().toLowerCase()
                        const matchedCust = customers.find(c => (c.name || '').trim().toLowerCase() === qName)
                        setEntryFormData(prev => ({
                          ...prev,
                          party_name: name,
                          customer: matchedCust ? matchedCust.id : (prev.customer && prev.party_name === name ? prev.customer : ''),
                          vendor: '',
                          job_order: '',
                          job_order_title: '',
                          pending_job_order: '',
                          rough_job_title: '',
                          rough_job_description: '',
                          rough_job_attachment: '',
                          rough_job_attachment_name: '',
                          rough_job_attachment_type: '',
                          is_creating_rough_job: false
                        }))
                      }}
                      onSelectCustomer={(cust) => {
                        setEntryError('')
                        if (cust) {
                          setEntryFormData(prev => ({
                            ...prev,
                            party_name: cust.name,
                            customer: cust.id,
                            vendor: '',
                            job_order: '',
                            job_order_title: ''
                          }))
                        }
                      }}
                      onCustomerCreated={(newCust) => {
                        setEntryError('')
                        setCustomers(prev => [newCust, ...prev.filter(c => c.id !== newCust.id)])
                        setEntryFormData(prev => ({
                          ...prev,
                          party_name: newCust.name,
                          customer: newCust.id,
                          vendor: '',
                          job_order: '',
                          job_order_title: ''
                        }))
                      }}
                      customers={customers}
                      jobOrders={jobOrdersList.length > 0 ? jobOrdersList : jobOrders}
                      invoices={invoicesList}
                      dueAmount={displayedCustomerDue}
                      invoiceDue={displayedCustomerInvoiceDue}
                      jobOrderDue={activeJobOrderDue}
                      isDarkMode={isDarkMode}
                      onCompanyChange={(comp) => setEntryFormData(prev => ({ ...prev, customer_company_name: comp }))}
                      customerCompanyName={entryFormData.customer_company_name || ''}
                      inputHeight="40px"
                      strongContrast
                      placeholder="Select customer..."
                      required
                    />
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <div style={{ height: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
                      <label style={labelStyle}>Job Order *</label>
                      {entryFormData.is_creating_rough_job && (
                        <button
                          type="button"
                          onClick={() => setEntryFormData(prev => ({
                            ...prev,
                            job_order: '',
                            job_order_title: '',
                            is_creating_rough_job: false,
                            rough_job_title: '',
                            rough_job_description: '',
                            rough_job_estimated_amount: '',
                            rough_job_attachment: '',
                            rough_job_attachment_name: '',
                            rough_job_attachment_type: ''
                          }))}
                          style={{ background: 'none', border: 'none', color: mutedText, fontSize: '10.5px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                        >
                          ✕ Existing
                        </button>
                      )}
                    </div>
                    <CashbookSelect
                      value={entryFormData.is_creating_rough_job ? '__rough__' : (entryFormData.job_order ? String(entryFormData.job_order) : '')}
                      disabled={!entryFormData.is_creating_rough_job && !Boolean(entryFormData.customer || entryFormData.party_name?.trim())}
                      onChange={(val) => {
                        if (val === '__rough__') {
                          setEntryFormData(prev => ({
                            ...prev,
                            job_order: '',
                            job_order_title: '',
                            is_creating_rough_job: true
                          }))
                        } else if (!val) {
                          setEntryFormData(prev => ({
                            ...prev,
                            job_order: '',
                            job_order_title: '',
                            is_creating_rough_job: false
                          }))
                        } else {
                          const foundJob = customerJobOrders.find(j => String(j.id) === String(val))
                          setEntryFormData(prev => ({
                            ...prev,
                            job_order: val,
                            job_order_title: foundJob ? foundJob.title : '',
                            is_creating_rough_job: false,
                            rough_job_title: '',
                            rough_job_description: '',
                            rough_job_attachment: '',
                            rough_job_attachment_name: '',
                            rough_job_attachment_type: '',
                            remark: foundJob
                              ? `Job ${String(foundJob.order_id || foundJob.id).trim().startsWith('JOB') ? String(foundJob.order_id || foundJob.id).trim() : `#${String(foundJob.order_id || foundJob.id).replace(/^#+/, '')}`} - ${foundJob.title}`
                              : prev.remark
                          }))
                        }
                      }}
                      options={!Boolean(entryFormData.customer || entryFormData.party_name?.trim()) ? [
                        { id: '', label: '-- Select Customer First --' }
                      ] : [
                        { id: '', label: customerJobOrders.length === 0 ? '-- No Job Orders (Create New) * --' : '-- Select Job Order * --' },
                        ...customerJobOrders.map(j => {
                          const orderIdStr = String(j.order_id || j.id || '').trim().replace(/^#+/, '')
                          const displayId = /^JOB/i.test(orderIdStr) ? orderIdStr.toUpperCase() : `#${orderIdStr}`
                          return {
                            id: String(j.id),
                            label: `${displayId} — ${j.title}`
                          }
                        }),
                        { id: '__rough__', label: '+ Create Job order' }
                      ]}
                      variant="modal-field"
                      ariaLabel="Select Job Order"
                      isDark={isDarkMode}
                      triggerStyle={selectTriggerStyle}
                    />
                  </div>
                </div>

                {/* Inline New Job Order Details */}
                {entryFormData.is_creating_rough_job && (
                  <div style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: isDarkMode ? '#181a1f' : '#f8fafc',
                    border: `1.5px solid ${panelBorderCol}`,
                    display: 'grid',
                    gridTemplateColumns: isMobileScreen ? '1fr' : 'repeat(2, minmax(0, 1fr))',
                    gap: '10px'
                  }}>
                    <div>
                      <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                        <label style={labelStyle}>Job Order Title *</label>
                      </div>
                      <input
                        type="text"
                        placeholder="e.g. Office Branding"
                        className="cred-input"
                        value={entryFormData.rough_job_title || ''}
                        onChange={(e) => setEntryFormData(prev => ({
                          ...prev,
                          rough_job_title: e.target.value,
                          remark: prev.remark ? prev.remark : `Job #${e.target.value}`
                        }))}
                        required
                        style={{ height: '36px', fontSize: '12.5px', width: '100%', boxSizing: 'border-box', borderRadius: '8px' }}
                      />
                    </div>
                    <div>
                      <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                        <label style={labelStyle}>Total Job Amount (SAR) *</label>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="e.g. 15000"
                        className="cred-input"
                        value={entryFormData.rough_job_estimated_amount ?? ''}
                        onChange={(e) => setEntryFormData(prev => ({ ...prev, rough_job_estimated_amount: e.target.value }))}
                        required
                        style={{ height: '36px', fontSize: '12.5px', fontWeight: 700, width: '100%', boxSizing: 'border-box', borderRadius: '8px' }}
                      />
                    </div>
                    <div>
                      <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                        <label style={labelStyle}>Description</label>
                      </div>
                      <input
                        type="text"
                        placeholder="Optional scope notes..."
                        className="cred-input"
                        value={entryFormData.rough_job_description || ''}
                        onChange={(e) => setEntryFormData(prev => ({ ...prev, rough_job_description: e.target.value }))}
                        style={{ height: '36px', fontSize: '12.5px', width: '100%', boxSizing: 'border-box', borderRadius: '8px' }}
                      />
                    </div>
                    <div>
                      <div style={{ height: '18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <label style={{ ...labelStyle, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                          <Paperclip size={11} /> Attachment
                        </label>
                        <span style={{ fontSize: '10px', color: mutedText }}>Max 10MB</span>
                      </div>
                      <input
                        ref={roughJobFileInputRef}
                        type="file"
                        accept=".pdf,image/png,image/jpeg,image/jpg"
                        style={{ display: 'none' }}
                        onChange={handleRoughJobAttachmentChange}
                      />
                      {entryFormData.rough_job_attachment ? (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0 8px',
                          height: '36px',
                          borderRadius: '8px',
                          border: `2px solid ${borderCol}`,
                          background: inputBg,
                          fontSize: '12px'
                        }}>
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {entryFormData.rough_job_attachment_name || 'Attached'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEntryFormData(prev => ({ ...prev, rough_job_attachment: '', rough_job_attachment_name: '', rough_job_attachment_type: '' }))
                              if (roughJobFileInputRef.current) roughJobFileInputRef.current.value = ''
                            }}
                            style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '2px' }}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ) : (
                        <div
                          onClick={() => roughJobFileInputRef.current?.click()}
                          style={{
                            border: `1.5px dashed ${borderCol}`,
                            borderRadius: '8px',
                            height: '36px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '5px',
                            fontSize: '11.5px',
                            color: mutedText,
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          <Paperclip size={12} /> Click to attach PDF/Image
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div style={twoColGridStyle}>
                  {renderCategoryField()}
                  {renderRemarkField()}
                </div>
              </>
            )}

            {/* Debit Entity & Context Selectors */}
            {(isCashStaff || entryType === 'out') && (
              <>
                {!isCashStaff && entryFormData.debit_type === 'VENDOR' ? (
                  <>
                    <div style={twoColGridStyle}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <div style={{ height: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                          <label style={labelStyle}>Vendor / Payee *</label>
                        </div>
                        <VendorCombobox
                          value={entryFormData.party_name}
                          onChange={(name) => {
                            const qName = (name || '').trim().toLowerCase()
                            const matchedVen = vendors.find(v => (v.name || '').trim().toLowerCase() === qName)
                            setEntryFormData(prev => ({
                              ...prev,
                              party_name: name,
                              vendor: matchedVen ? matchedVen.id : '',
                              customer: ''
                            }))
                          }}
                          onSelectVendor={(v) => {
                            if (v) {
                              setEntryFormData(prev => ({
                                ...prev,
                                party_name: v.name,
                                vendor: v.id,
                                customer: ''
                              }))
                            }
                          }}
                          onVendorCreated={(newV) => {
                            setVendors(prev => [newV, ...prev.filter(v => v.id !== newV.id)])
                            setEntryFormData(prev => ({
                              ...prev,
                              party_name: newV.name,
                              vendor: newV.id,
                              customer: ''
                            }))
                          }}
                          onCompanyChange={(comp) => setEntryFormData(prev => ({ ...prev, vendor_company_name: comp }))}
                          vendorCompanyName={entryFormData.vendor_company_name || ''}
                          vendors={vendors}
                          isDarkMode={isDarkMode}
                          required
                          showPayable={true}
                          inputHeight="40px"
                          strongContrast
                          onFillAmount={(due) => setEntryFormData(prev => ({ ...prev, amount: due.toFixed(2) }))}
                        />
                      </div>

                      <div className="form-group" style={{ margin: 0 }}>
                        <div style={{ height: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                          <label style={labelStyle}>Job Order</label>
                          {entryFormData.job_order && (
                            <button
                              type="button"
                              onClick={() => setEntryFormData(prev => ({ ...prev, job_order: '', job_order_title: '' }))}
                              style={{ background: 'none', border: 'none', color: mutedText, fontSize: '10.5px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                            >
                              ✕ Clear
                            </button>
                          )}
                        </div>
                        <CashbookSelect
                          value={entryFormData.job_order ? String(entryFormData.job_order) : ''}
                          onChange={(val) => {
                            const foundJob = vendorJobOrders.find(j => String(j.id) === String(val))
                            setEntryFormData(prev => ({
                              ...prev,
                              job_order: val,
                              job_order_title: foundJob ? foundJob.title : '',
                              is_creating_rough_job: false,
                              amount: prev.amount || '',
                              remark: foundJob
                                ? `Payment to ${prev.party_name || 'Vendor'} for Job #${String(foundJob.order_id || foundJob.id).replace(/^#+/, '')} - ${foundJob.title}`
                                : prev.remark
                            }))
                          }}
                          options={[
                            { id: '', label: '-- General Vendor Payout (No Job Order) --' },
                            ...vendorJobOrders.map(j => {
                              const orderIdStr = String(j.order_id || j.id || '').replace(/^#+/, '')
                              return {
                                id: String(j.id),
                                label: `#${orderIdStr} — ${j.title} (Client: ${j.customer_name || 'N/A'})`
                              }
                            })
                          ]}
                          variant="modal-field"
                          ariaLabel="Select Job Order"
                          isDark={isDarkMode}
                          triggerStyle={selectTriggerStyle}
                        />
                      </div>
                    </div>

                    <div style={twoColGridStyle}>
                      {renderCategoryField()}
                      {renderRemarkField()}
                    </div>
                  </>
                ) : !isCashStaff && entryFormData.debit_type === 'LABOUR' ? (
                  <>
                    <div style={twoColGridStyle}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <div style={{ height: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '5px' }}>
                          <label style={labelStyle}>Labourer *</label>
                          {!isAddingLabourer && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsAddingLabourer(true)
                                setNewLabourerName('')
                                setNewLabourerPhone('')
                              }}
                              style={{ background: 'none', border: 'none', color: isDarkMode ? '#60a5fa' : '#2563eb', fontSize: '11px', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                            >
                              + Add New
                            </button>
                          )}
                        </div>
                        {isAddingLabourer ? (
                          <div style={{ padding: '10px', borderRadius: '10px', border: `1.5px solid ${panelBorderCol}`, background: panelBg, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                              <input
                                type="text"
                                className="cred-input"
                                placeholder="Labourer Name *"
                                value={newLabourerName}
                                onChange={(e) => setNewLabourerName(e.target.value)}
                                style={{ height: '36px', borderRadius: '8px' }}
                                autoFocus
                              />
                              <input
                                type="text"
                                className="cred-input"
                                placeholder="Contact No"
                                value={newLabourerPhone}
                                onChange={(e) => setNewLabourerPhone(e.target.value)}
                                style={{ height: '36px', borderRadius: '8px' }}
                              />
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '6px' }}>
                              <button type="button" onClick={() => setIsAddingLabourer(false)} className="cred-modal-cancel-btn" style={{ padding: '4px 10px', fontSize: '12px' }}>Cancel</button>
                              <button type="button" onClick={handleCreateLabourerInline} disabled={savingLabourer || !newLabourerName.trim()} className="btn btn-primary" style={{ padding: '4px 12px', fontSize: '12px', borderRadius: '8px' }}>
                                {savingLabourer ? 'Saving...' : 'Save Labourer'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <CashbookSelect
                            value={entryFormData.party_name}
                            onChange={(selectedName) => {
                              if (selectedName === '__create_new_labourer__') {
                                setIsAddingLabourer(true)
                                setNewLabourerName('')
                                setNewLabourerPhone('')
                              } else {
                                handleSelectLabourer(selectedName)
                              }
                            }}
                            options={[
                              { id: '', label: labourLoading ? 'Loading labourers...' : (pendingLabourers.length === 0 ? '-- No Labourers Recorded --' : '-- Select Labourer --') },
                              ...pendingLabourers.map(l => ({
                                id: l.name,
                                label: `${l.name}${l.phone ? ` (${l.phone})` : ''} — Due: SAR ${l.totalDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                              })),
                              { id: '__create_new_labourer__', label: '+ Create New Labourer...' }
                            ]}
                            variant="modal-field"
                            ariaLabel="Select Labourer"
                            isDark={isDarkMode}
                            triggerStyle={selectTriggerStyle}
                          />
                        )}
                      </div>

                      {selectedLabourer && selectedLabourer.entries.length > 0 ? (
                        <div className="form-group" style={{ margin: 0 }}>
                          <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                            <label style={labelStyle}>Work Order / Job Order</label>
                          </div>
                          <CashbookSelect
                            value={entryFormData.labour ? String(entryFormData.labour) : ''}
                            onChange={(selectedLabId) => handleSelectLabourWorkEntry(selectedLabId)}
                            options={[
                              { id: '', label: `-- Overall Wages (Due: SAR ${selectedLabourer.totalDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}) --` },
                              ...selectedLabourer.entries.map(e => {
                                const tot = parseFloat(e.payment_amount) || 0
                                const pd = parseFloat(e.paid_amount) || 0
                                const due = Math.max(0, tot - pd)
                                const jobTitle = e.job_order_title || (e.job_order_number ? `Job ${e.job_order_number}` : `Entry #${e.id}`)
                                return {
                                  id: String(e.id),
                                  label: `${jobTitle} — Due: SAR ${due.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                                }
                              })
                            ]}
                            variant="modal-field"
                            ariaLabel="Select Work Order"
                            isDark={isDarkMode}
                            triggerStyle={selectTriggerStyle}
                          />
                        </div>
                      ) : (
                        renderCategoryField()
                      )}
                    </div>

                    {selectedLabourer && selectedLabourer.entries.length > 0 ? (
                      <div style={twoColGridStyle}>
                        {renderCategoryField()}
                        {renderRemarkField()}
                      </div>
                    ) : (
                      renderRemarkField()
                    )}
                  </>
                ) : !isCashStaff && entryFormData.debit_type === 'CUSTOMER' ? (
                  <>
                    <div style={twoColGridStyle}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                          <label style={labelStyle}>Customer (Refund) *</label>
                        </div>
                        <CustomerCombobox
                          value={entryFormData.party_name}
                          mode="payable"
                          onChange={(name) => {
                            setEntryError('')
                            const qName = (name || '').trim().toLowerCase()
                            const matchedCust = customers.find(c => (c.name || '').trim().toLowerCase() === qName)
                            setEntryFormData(prev => ({
                              ...prev,
                              party_name: name,
                              customer: matchedCust ? matchedCust.id : '',
                              vendor: '',
                              job_order: '',
                              job_order_title: ''
                            }))
                          }}
                          onSelectCustomer={(cust) => {
                            setEntryError('')
                            if (cust) {
                              const payable = Math.max(0, parseFloat(cust.remaining_payable ?? cust.payable_amount) || 0)
                              setEntryFormData(prev => ({
                                ...prev,
                                party_name: cust.name,
                                customer: cust.id,
                                vendor: '',
                                amount: (prev.amount && parseFloat(prev.amount) > 0) ? prev.amount : (payable > 0 ? payable.toFixed(2) : prev.amount),
                                remark: prev.remark ? prev.remark : `Refund / payout to ${cust.name}`
                              }))
                            }
                          }}
                          onCustomerCreated={(newCust) => {
                            setEntryError('')
                            setCustomers(prev => [newCust, ...prev.filter(c => c.id !== newCust.id)])
                            setEntryFormData(prev => ({ ...prev, party_name: newCust.name, customer: newCust.id, vendor: '', job_order: '', job_order_title: '' }))
                          }}
                          customers={customers}
                          isDarkMode={isDarkMode}
                          onCompanyChange={(comp) => setEntryFormData(prev => ({ ...prev, customer_company_name: comp }))}
                          customerCompanyName={entryFormData.customer_company_name || ''}
                          inputHeight="40px"
                          strongContrast
                          placeholder="Select customer..."
                          required
                          onFillAmount={(amt) => setEntryFormData(prev => ({ ...prev, amount: typeof amt === 'number' ? amt.toFixed(2) : String(amt) }))}
                        />
                      </div>
                      {renderCategoryField()}
                    </div>
                    {renderRemarkField()}
                  </>
                ) : !isCashStaff && entryFormData.debit_type === 'SALARY' ? (
                  <>
                    <div style={twoColGridStyle}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                          <label style={labelStyle}>Staff / User *</label>
                        </div>
                        <CashbookSelect
                          value={entryFormData.staff_user ? String(entryFormData.staff_user) : ''}
                          onChange={(selectedId) => {
                            const u = staffUsers.find(usr => String(usr.id) === String(selectedId))
                            const displayName = u ? (u.full_name || u.username) : ''
                            setEntryFormData(prev => ({
                              ...prev,
                              staff_user: selectedId,
                              staff_name: displayName,
                              party_name: displayName,
                              remark: prev.remark && !prev.remark.startsWith('Salary Payment') ? prev.remark : `Salary Payment - ${displayName}`
                            }))
                          }}
                          options={[
                            { id: '', label: staffUsersLoading ? 'Loading staff...' : '-- Select Staff / User --' },
                            ...staffUsers.map(u => ({
                              id: String(u.id),
                              label: `${u.full_name || u.username}${u.role ? ` (${u.role})` : ''}`
                            }))
                          ]}
                          variant="modal-field"
                          ariaLabel="Select Staff / User"
                          isDark={isDarkMode}
                          triggerStyle={selectTriggerStyle}
                        />
                      </div>

                      <div className="form-group" style={{ margin: 0 }}>
                        <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                          <label style={labelStyle}>Salary Month *</label>
                        </div>
                        <CashbookSelect
                          value={entryFormData.paid_month || getCurrentMonthDisplay()}
                          onChange={(m) => setEntryFormData(prev => ({ ...prev, paid_month: m }))}
                          options={getSalaryMonthOptions().map(m => ({ id: m, label: m }))}
                          variant="modal-field"
                          ariaLabel="Salary Month"
                          isDark={isDarkMode}
                          triggerStyle={selectTriggerStyle}
                        />
                      </div>
                    </div>

                    {salaryLookupLoading && (
                      <div style={{ fontSize: '12px', color: mutedText }}>Checking salary voucher records...</div>
                    )}
                    {salaryVoucherLookup?.error && (
                      <div style={{ padding: '8px 10px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)', color: '#ef4444', fontSize: '12px' }}>
                        {salaryVoucherLookup.error}
                      </div>
                    )}
                    {!salaryLookupLoading && salaryVoucherLookup && !salaryVoucherLookup.exists && !salaryVoucherLookup.error && (
                      <div className="form-group" style={{ margin: 0 }}>
                        <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                          <label style={labelStyle}>Employee Total Salary Entitlement *</label>
                        </div>
                        <input
                          type="number"
                          className="cred-input"
                          placeholder="e.g. 5000"
                          value={entryFormData.total_salary || ''}
                          onChange={(e) => setEntryFormData(prev => ({ ...prev, total_salary: e.target.value, totalSalaryConfirmed: true }))}
                          style={fieldInputStyle}
                        />
                        {salaryVoucherLookup.suggested_total_salary > 0 && !salaryTotalConfirmed && (
                          <div style={{ fontSize: '11.5px', color: mutedText, marginTop: '4px' }}>
                            Suggested: SAR {salaryVoucherLookup.suggested_total_salary}.{' '}
                            <button
                              type="button"
                              onClick={() => {
                                setEntryFormData(prev => ({ ...prev, total_salary: String(salaryVoucherLookup.suggested_total_salary) }))
                                setSalaryTotalConfirmed(true)
                              }}
                              style={{ color: '#2563eb', textDecoration: 'underline', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                            >
                              Use suggested
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    <div style={twoColGridStyle}>
                      {renderCategoryField()}
                      {renderRemarkField()}
                    </div>
                  </>
                ) : (
                  /* Company Expense (Admin or Staff) */
                  <>
                    <div style={twoColGridStyle}>
                      <div className="form-group" style={{ margin: 0 }}>
                        <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                          <label style={labelStyle}>Payee / Recipient (Optional)</label>
                        </div>
                        <input
                          type="text"
                          className="cred-input"
                          placeholder="e.g. Fuel, stationery, vendor..."
                          value={entryFormData.party_name}
                          onChange={(e) => setEntryFormData(prev => ({ ...prev, party_name: e.target.value }))}
                          style={fieldInputStyle}
                        />
                      </div>
                      {renderCategoryField()}
                    </div>
                    {renderRemarkField()}
                  </>
                )}
              </>
            )}

            {/* REMARK */}

            {/* Duplicate Vendor Bill Warning */}
            {entryType === 'out' && entryFormData.debit_type === 'VENDOR' && recentDuplicateBill && (
              <div style={{
                padding: '9px 11px',
                borderRadius: '10px',
                background: isDarkMode ? 'rgba(245, 158, 11, 0.12)' : '#fffbeb',
                border: isDarkMode ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid #fde68a',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                fontSize: '12px',
                color: isDarkMode ? '#fde68a' : '#92400e'
              }}>
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px', color: '#f59e0b' }} />
                <div>
                  <strong>Duplicate Bill Notice:</strong> A bill of SAR {parseFloat(recentDuplicateBill.amount || 0).toFixed(2)} was recorded for this vendor on {recentDuplicateBill.date}.
                </div>
              </div>
            )}

            {/* Vendor Dual Input Row OR Standard Amount + Payment Mode */}
            {!isCashStaff && entryType === 'out' && entryFormData.debit_type === 'VENDOR' ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: isMobileScreen ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '12px', alignItems: 'start' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                      <label style={labelStyle}>Total Billed (SAR)</label>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="cred-input"
                      placeholder="0.00"
                      value={entryFormData.billed_amount}
                      onChange={(e) => setEntryFormData(prev => ({ ...prev, billed_amount: e.target.value }))}
                      style={{ ...fieldInputStyle, fontSize: '1rem', fontWeight: 700 }}
                    />
                    <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => setEntryFormData(prev => ({ ...prev, billed_amount: '0.00' }))}
                        style={{
                          height: '24px',
                          padding: '0 8px',
                          borderRadius: '6px',
                          border: `1px solid ${borderCol}`,
                          background: isDarkMode ? '#1e2024' : '#f1f5f9',
                          fontSize: '11px',
                          fontWeight: 600,
                          color: mutedText,
                          cursor: 'pointer'
                        }}
                      >
                        0.00 (Settlement)
                      </button>
                    </div>
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                      <label style={labelStyle}>Paid Amount (SAR)</label>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={activeDueLimit !== null ? activeDueLimit.max.toFixed(2) : undefined}
                      className={`cred-input ${(isInsufficientCashoutBalance || isOverDueAmount || dueLimitNotice) ? 'cb-input-error' : ''}`.trim()}
                      placeholder="0.00"
                      value={entryFormData.amount}
                      onChange={(e) => handlePaidAmountChange(e.target.value)}
                      style={{
                        ...fieldInputStyle,
                        fontSize: '1rem',
                        fontWeight: 700,
                        border: (isInsufficientCashoutBalance || isOverDueAmount || dueLimitNotice) ? '2px solid #ef4444' : fieldInputStyle.border
                      }}
                    />
                    <div style={{ display: 'flex', gap: '6px', marginTop: '6px', flexWrap: 'wrap' }}>
                      {billedAmtNow > 0 && (
                        <button
                          type="button"
                          onClick={() => setEntryFormData(prev => ({ ...prev, amount: String(prev.billed_amount) }))}
                          style={{
                            height: '24px',
                            padding: '0 8px',
                            borderRadius: '6px',
                            border: '1px solid #86efac',
                            background: isDarkMode ? 'rgba(22, 163, 74, 0.15)' : '#f0fdf4',
                            fontSize: '11px',
                            fontWeight: 700,
                            color: '#16a34a',
                            cursor: 'pointer'
                          }}
                        >
                          Pay Full
                        </button>
                      )}
                      {selectedVendor && Math.max(0, (parseFloat(selectedVendor.total_billed || 0)) - (parseFloat(selectedVendor.paid_amount || 0))) > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const due = Math.max(0, (parseFloat(selectedVendor.total_billed || 0)) - (parseFloat(selectedVendor.paid_amount || 0)))
                            setEntryFormData(prev => ({ ...prev, amount: due.toFixed(2) }))
                          }}
                          style={{
                            height: '24px',
                            padding: '0 8px',
                            borderRadius: '6px',
                            border: '1px solid #fecaca',
                            background: isDarkMode ? 'rgba(220, 38, 38, 0.15)' : '#fef2f2',
                            fontSize: '11px',
                            fontWeight: 700,
                            color: '#dc2626',
                            cursor: 'pointer'
                          }}
                        >
                          Clear Due
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {(isOverDueAmount || dueLimitNotice) && activeDueLimit && (
                  <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#dc2626' }}>
                    {dueLimitNotice || `Amount cannot exceed ${activeDueLimit.label} (SAR ${safeFormatAmount(activeDueLimit.max)}).`}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: isMobileScreen ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '12px', alignItems: 'start' }}>
                  {renderPaymentModeField()}
                  {renderAccountChannelField()}
                </div>
              </>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: isMobileScreen ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '10px' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <div style={{ height: '18px', display: 'flex', alignItems: 'center', marginBottom: '5px' }}>
                      <label style={labelStyle}>
                        {entryType === 'in'
                          ? (entryFormData.is_creating_rough_job ? 'Amount Received (SAR) (0 if none)' : 'Amount Received (SAR) *')
                          : 'Paid Amount (SAR) *'}
                      </label>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min={entryType === 'out' && isCashStaff ? '0.01' : '0'}
                      max={activeDueLimit !== null ? activeDueLimit.max.toFixed(2) : undefined}
                      className={`cred-input ${(isInsufficientCashoutBalance || isOverDueAmount || dueLimitNotice) ? 'cb-input-error' : ''}`.trim()}
                      placeholder="0.00"
                      value={entryFormData.amount}
                      onChange={(e) => handlePaidAmountChange(e.target.value)}
                      required={!(entryType === 'in' && entryFormData.is_creating_rough_job)}
                      style={{
                        ...fieldInputStyle,
                        fontSize: '1.05rem',
                        fontWeight: 800,
                        border: (isInsufficientCashoutBalance || isOverDueAmount || dueLimitNotice) ? '2px solid #ef4444' : fieldInputStyle.border
                      }}
                    />
                  </div>

                  {renderPaymentModeField()}
                </div>

                {(isOverDueAmount || dueLimitNotice) && activeDueLimit && (
                  <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#dc2626' }}>
                    {dueLimitNotice || `Amount cannot exceed ${activeDueLimit.label} (SAR ${safeFormatAmount(activeDueLimit.max)}).`}
                  </div>
                )}
                {isInsufficientCashoutBalance && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 10px',
                    borderRadius: '8px',
                    background: isDarkMode ? 'rgba(239, 68, 68, 0.14)' : '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#dc2626',
                    fontSize: '12px',
                    fontWeight: 600
                  }}>
                    <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                    <span>
                      Insufficient balance in {selectedCashoutAccount?.name || 'account'} (Available: SAR {safeFormatAmount(currentCashoutAvailableBalance)}).
                    </span>
                  </div>
                )}

                {renderAccountChannelField()}
              </>
            )}

            {/* Dynamic Custom Form Fields */}
            <DynamicCustomFields
              formType="cashbook"
              values={entryFormData.custom_fields || {}}
              onChange={(fieldName, val) => {
                setEntryFormData(prev => ({
                  ...prev,
                  custom_fields: {
                    ...(prev.custom_fields || {}),
                    [fieldName]: val
                  }
                }))
              }}
            />
          </div>

          {/* RIGHT COLUMN: LIVE CONTEXT SUMMARY + FORECAST + ACTIONS */}
          <div style={{ minWidth: 0 }}>
            {renderSummaryCard()}
          </div>
        </div>
      </form>
    </Modal>
  )
}

export default CashbookEntryModal
