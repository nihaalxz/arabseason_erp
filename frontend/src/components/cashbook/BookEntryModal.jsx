import React, { useState, useEffect } from 'react'
import Modal from '../common/Modal'
import CashbookSelect from '../common/CashbookSelect'
import { Plus, Minus, AlertCircle, Trash2, Check, X } from '../icons'
import api from '../../api'
import { showSuccess, showError } from '../../utils/swal'

const DEFAULT_BOOK_CATEGORIES = [
  'General',
  'Food',
  'Petrol',
  'Sales',
  'Customer Payment',
  'Office Supplies',
  'Salary Advance',
  'Maintenance',
  'Rent',
  'Travel',
  'Utility',
  'Personal',
  'Other'
]

const PAYMENT_MODES = [
  'Petty Cash',
  'Cash in Hand',
  'Bank Transfer',
  'Card',
  'Cheque'
]

const safeFormatAmount = (val) => {
  const n = parseFloat(val)
  return isNaN(n) ? '0.00' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export default function BookEntryModal({
  isOpen,
  onClose,
  onSuccess,
  onDelete = null,
  book = null,
  initialType = 'in',
  editingEntry = null,
  pettyCashAccounts = [],
  banks = [],
  isDarkMode = false,
  isMobileScreen = false
}) {
  const isEdit = Boolean(editingEntry && editingEntry.id)

  const [entryType, setEntryType] = useState(initialType)
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [partyName, setPartyName] = useState('')
  const [category, setCategory] = useState('Sales')
  const [categoriesList, setCategoriesList] = useState(DEFAULT_BOOK_CATEGORIES)
  const [isAddingCategory, setIsAddingCategory] = useState(false)
  const [newCategoryInput, setNewCategoryInput] = useState('')

  const [paymentMode, setPaymentMode] = useState('Petty Cash')
  const [selectedPettyAccId, setSelectedPettyAccId] = useState('')
  const [selectedBankId, setSelectedBankId] = useState('')
  const [remark, setRemark] = useState('')
  const [referenceNumber, setReferenceNumber] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // Initialize or reset form state when modal opens or editingEntry changes
  useEffect(() => {
    if (!isOpen) return

    setErrorMsg('')
    setSubmitting(false)
    setIsAddingCategory(false)
    setNewCategoryInput('')

    const now = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    const curDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    const curTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`

    if (isEdit && editingEntry) {
      const type = editingEntry.entry_type || 'in'
      setEntryType(type)
      setAmount(editingEntry.amount != null ? String(editingEntry.amount) : '')
      setDate(editingEntry.date || curDate)
      setTime(editingEntry.time ? editingEntry.time.substring(0, 5) : curTime)
      setPartyName(editingEntry.party_name || '')

      const entryCat = editingEntry.category || (type === 'in' ? 'Sales' : 'Food')
      if (entryCat && !categoriesList.includes(entryCat)) {
        setCategoriesList(prev => [...prev, entryCat])
      }
      setCategory(entryCat)

      const mode = editingEntry.payment_mode || 'Petty Cash'
      setPaymentMode(mode)
      setSelectedPettyAccId(editingEntry.petty_cash_account ? String(editingEntry.petty_cash_account) : '')
      setSelectedBankId(editingEntry.bank_account ? String(editingEntry.bank_account) : '')
      setRemark(editingEntry.remark || '')
      setReferenceNumber(editingEntry.reference_number || '')
    } else {
      const type = initialType === 'out' ? 'out' : 'in'
      setEntryType(type)
      setAmount('')
      setDate(curDate)
      setTime(curTime)
      setPartyName('')
      setCategory(type === 'in' ? 'Sales' : 'Food')
      setPaymentMode('Petty Cash')

      if (pettyCashAccounts && pettyCashAccounts.length > 0) {
        setSelectedPettyAccId(String(pettyCashAccounts[0].id))
      } else {
        setSelectedPettyAccId('')
      }

      if (banks && banks.length > 0) {
        setSelectedBankId(String(banks[0].id))
      } else {
        setSelectedBankId('')
      }

      setRemark('')
      setReferenceNumber('')
    }
  }, [isOpen, isEdit, editingEntry, initialType, pettyCashAccounts, banks])

  const handleTypeChange = (newType) => {
    setEntryType(newType)
    if (!isEdit) {
      if (newType === 'in' && (category === 'Food' || !category)) {
        setCategory('Sales')
      } else if (newType === 'out' && category === 'Sales') {
        setCategory('Food')
      }
    }
  }

  const handleSaveCustomCategory = (e) => {
    e?.preventDefault()
    const trimmed = newCategoryInput.trim()
    if (!trimmed) return
    if (!categoriesList.includes(trimmed)) {
      setCategoriesList(prev => [...prev, trimmed])
    }
    setCategory(trimmed)
    setNewCategoryInput('')
    setIsAddingCategory(false)
  }

  const handleSubmit = async (e) => {
    e?.preventDefault()
    setErrorMsg('')

    if (!book || !book.id) {
      setErrorMsg('No active book selected.')
      return
    }

    const parsedAmount = parseFloat(amount)
    if (!amount || isNaN(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Please enter a valid amount greater than 0.')
      return
    }

    if (!date) {
      setErrorMsg('Please select a valid date.')
      return
    }

    const finalRemark = (remark || '').trim() || (entryType === 'in' ? 'Cash Inflow' : 'Cash Outflow')
    const formattedTime = time ? (time.length === 5 ? `${time}:00` : time) : null

    const payload = {
      cashbook: book.id,
      entry_type: entryType,
      amount: parsedAmount,
      date: date,
      time: formattedTime,
      category: category || (entryType === 'in' ? 'Sales' : 'General'),
      party_name: (partyName || '').trim(),
      remark: finalRemark,
      payment_mode: paymentMode,
      transaction_type: paymentMode,
      reference_number: (referenceNumber || '').trim(),
      debit_type: entryType === 'out' ? 'Personal Book' : ''
    }

    if (paymentMode === 'Petty Cash' && selectedPettyAccId) {
      const foundPca = (pettyCashAccounts || []).find(a => String(a.id) === String(selectedPettyAccId))
      payload.petty_cash_account = foundPca ? foundPca.id : null
      payload.petty_cash_account_name = foundPca ? foundPca.name : ''
    } else {
      payload.petty_cash_account = null
      payload.petty_cash_account_name = ''
    }

    if (paymentMode === 'Bank Transfer' && selectedBankId) {
      const foundBank = (banks || []).find(b => String(b.id) === String(selectedBankId))
      payload.bank_account = foundBank ? foundBank.id : null
      payload.bank_account_name = foundBank ? foundBank.bank_name : ''
    } else {
      payload.bank_account = null
      payload.bank_account_name = ''
    }

    setSubmitting(true)

    try {
      if (isEdit && editingEntry?.id) {
        await api.put(`cashbook-entries/${editingEntry.id}/`, payload)
        showSuccess('Transaction updated successfully')
      } else {
        await api.post('cashbook-entries/', payload)
        showSuccess(entryType === 'in' ? 'Credit entry recorded successfully' : 'Debit expense recorded successfully')
      }
      onSuccess?.()
    } catch (err) {
      console.error('Failed to save book entry:', err)
      const data = err.response?.data
      let message = 'Failed to save transaction. Please check your inputs.'
      if (typeof data === 'string') {
        message = data
      } else if (data?.detail) {
        message = data.detail
      } else if (data && typeof data === 'object') {
        const firstKey = Object.keys(data)[0]
        if (firstKey) {
          const val = data[firstKey]
          message = Array.isArray(val) ? val.join(', ') : String(val)
        }
      }
      setErrorMsg(message)
      showError('Save Failed', message)
    } finally {
      setSubmitting(false)
    }
  }

  const isIn = entryType === 'in'

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      className="cred-modal-shell"
      maxWidth="660px"
      title={isEdit ? 'Edit Transaction' : 'Add Transaction'}
      style={{
        borderRadius: '24px',
        background: isDarkMode ? '#141517' : '#FFFFFF',
        border: isDarkMode ? '1px solid #232528' : '1px solid var(--border, #E4E4E4)',
        color: isDarkMode ? '#FFFFFF' : '#0A0A0A',
        boxShadow: isDarkMode ? '0 24px 64px rgba(0, 0, 0, 0.8)' : '0 20px 48px rgba(0, 0, 0, 0.16)'
      }}
      footer={
        <div style={{
          display: 'flex',
          justifyContent: isEdit && onDelete ? 'space-between' : 'flex-end',
          alignItems: 'center',
          gap: '10px',
          width: '100%'
        }}>
          {isEdit && onDelete && (
            <button
              type="button"
              className="cred-modal-delete-btn"
              onClick={async () => {
                if (editingEntry?.id) {
                  await onDelete(editingEntry.id)
                }
              }}
              disabled={submitting}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                background: isDarkMode ? 'rgba(239, 68, 68, 0.15)' : '#fef2f2',
                border: isDarkMode ? '1px solid rgba(239, 68, 68, 0.35)' : '1px solid #fecaca',
                color: isDarkMode ? '#f87171' : '#dc2626',
                padding: '8px 18px',
                borderRadius: '999px',
                fontSize: '12.5px',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              title="Delete this entry"
            >
              <Trash2 size={14} />
              <span>Delete Entry</span>
            </button>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className="cred-modal-cancel-btn"
              onClick={onClose}
              disabled={submitting}
              style={{
                padding: '8px 22px',
                borderRadius: '9999px',
                fontSize: '13px',
                fontWeight: 500,
                border: isDarkMode ? '1px solid #2e323a' : '1px solid #e2e8f0',
                background: isDarkMode ? '#1a1c20' : '#ffffff',
                color: isDarkMode ? '#cbd5e1' : '#475569',
                cursor: 'pointer'
              }}
            >
              Cancel
            </button>

            <button
              type="submit"
              form="book-entry-form"
              disabled={submitting}
              className="cred-modal-submit-btn"
              style={{
                padding: '8px 22px',
                borderRadius: '9999px',
                fontSize: '13px',
                fontWeight: 600,
                border: 'none',
                cursor: submitting ? 'not-allowed' : 'pointer',
                opacity: submitting ? 0.7 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                ...(isIn ? {
                  background: isDarkMode ? '#ffffff' : '#0A0A0A',
                  color: isDarkMode ? '#0A0A0A' : '#ffffff',
                  boxShadow: '0 2px 8px rgba(10, 10, 10, 0.25)'
                } : {
                  background: '#dc2626',
                  color: '#ffffff',
                  boxShadow: '0 2px 8px rgba(220, 38, 38, 0.25)'
                })
              }}
            >
              {submitting ? (
                'Saving...'
              ) : isEdit ? (
                'Update Entry'
              ) : isIn ? (
                '+ Save Credit (Customer)'
              ) : (
                '— Save Debit (Expense)'
              )}
            </button>
          </div>
        </div>
      }
    >
      <form id="book-entry-form" onSubmit={handleSubmit} style={{ width: '100%', boxSizing: 'border-box' }}>
        {/* Error Alert */}
        {errorMsg && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.65rem 0.85rem',
            borderRadius: '10px',
            background: isDarkMode ? 'rgba(239, 68, 68, 0.15)' : '#fee2e2',
            border: '1px solid #ef4444',
            color: isDarkMode ? '#fca5a5' : '#b91c1c',
            fontSize: '0.82rem',
            marginBottom: '1rem'
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* 1. DESIGNATION (CREDIT / DEBIT) - EXACT CASH LEDGER PILL TRACK */}
        <div style={{ marginBottom: '16px', width: '100%', boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: '6px' }}>
            <label style={{
              margin: 0,
              fontSize: '11.5px',
              fontWeight: '700',
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              color: isDarkMode ? '#cbd5e1' : '#475569'
            }}>
              DESIGNATION (CREDIT / DEBIT)
            </label>
            <span style={{
              width: '5px',
              height: '5px',
              borderRadius: '50%',
              background: '#ef4444',
              marginLeft: '5px',
              display: 'inline-block'
            }} />
          </div>

          <div
            className="cb-designation-pill-track"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '12px',
              background: 'transparent',
              border: 'none',
              padding: 0,
              width: '100%',
              boxSizing: 'border-box'
            }}
          >
            <button
              type="button"
              className={`cb-designation-btn ${isIn ? 'active-credit' : ''}`}
              onClick={() => handleTypeChange('in')}
              style={{
                padding: '0 1rem',
                height: '42px',
                minHeight: '42px',
                borderRadius: '9999px',
                border: isIn ? 'none' : (isDarkMode ? '1.5px solid rgba(74, 222, 128, 0.35)' : '1.5px solid #86efac'),
                cursor: 'pointer',
                fontWeight: '600',
                fontSize: '13.5px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                background: isIn
                  ? '#16a34a'
                  : (isDarkMode ? '#141619' : '#ffffff'),
                color: isIn
                  ? '#ffffff'
                  : (isDarkMode ? '#86efac' : '#15803d'),
                boxShadow: 'none',
                transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)'
              }}
            >
              <Plus size={16} strokeWidth={2.5} /> Credit (Customer)
            </button>

            <button
              type="button"
              className={`cb-designation-btn ${!isIn ? 'active-debit' : ''}`}
              onClick={() => handleTypeChange('out')}
              style={{
                padding: '0 1rem',
                height: '42px',
                minHeight: '42px',
                borderRadius: '9999px',
                border: !isIn ? 'none' : (isDarkMode ? '1.5px solid rgba(248, 113, 113, 0.35)' : '1.5px solid #fca5a5'),
                cursor: 'pointer',
                fontWeight: '600',
                fontSize: '13.5px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                background: !isIn
                  ? '#dc2626'
                  : (isDarkMode ? '#141619' : '#ffffff'),
                color: !isIn
                  ? '#ffffff'
                  : (isDarkMode ? '#fca5a5' : '#b91c1c'),
                boxShadow: 'none',
                transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)'
              }}
            >
              <Minus size={16} strokeWidth={2.5} /> Debit (Expense)
            </button>
          </div>
        </div>

        {/* 2. FORM FIELDS - IDENTICAL TO CASH LEDGER MODAL DESIGN LANGUAGE */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Row 1: Party / Contact / Payee Name (Full width) */}
          <div>
            <div style={{ height: '20px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
              <label style={{
                margin: 0,
                fontSize: '11.5px',
                fontWeight: '700',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: isDarkMode ? '#cbd5e1' : '#475569',
                lineHeight: 1
              }}>
                {isIn ? 'CUSTOMER NAME *' : 'VENDOR / PAYEE NAME *'}
              </label>
            </div>
            <input
              type="text"
              className="cred-input"
              value={partyName}
              onChange={(e) => setPartyName(e.target.value)}
              placeholder={isIn ? 'e.g. jabir customer, ali...' : 'e.g. jabir vendor, company store...'}
              style={{
                height: '40px',
                borderRadius: '12px',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* Row 2: Date (Col 1) | Category (Col 2) */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: isMobileScreen ? '1fr' : '1fr 1fr',
            gap: '12px'
          }}>
            <div>
              <div style={{ height: '20px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                <label style={{
                  margin: 0,
                  fontSize: '11.5px',
                  fontWeight: '700',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  color: isDarkMode ? '#cbd5e1' : '#475569',
                  lineHeight: 1
                }}>
                  DATE *
                </label>
              </div>
              <input
                type="date"
                className="cred-input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
                style={{
                  height: '40px',
                  borderRadius: '12px',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            <div>
              <div style={{
                height: '20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '4px'
              }}>
                <label style={{
                  margin: 0,
                  fontSize: '11.5px',
                  fontWeight: '700',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  color: isDarkMode ? '#cbd5e1' : '#475569',
                  lineHeight: 1
                }}>
                  CATEGORY *
                </label>
                {!isAddingCategory && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddingCategory(true)
                      setNewCategoryInput('')
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: isDarkMode ? '#60a5fa' : '#0066FF',
                      fontSize: '11.5px',
                      fontWeight: '700',
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '2px'
                    }}
                  >
                    + Add
                  </button>
                )}
              </div>

              {isAddingCategory ? (
                <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', height: '40px' }}>
                  <input
                    type="text"
                    className="cred-input"
                    value={newCategoryInput}
                    onChange={(e) => setNewCategoryInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleSaveCustomCategory()
                      } else if (e.key === 'Escape') {
                        setIsAddingCategory(false)
                        setNewCategoryInput('')
                      }
                    }}
                    placeholder="New category..."
                    autoFocus
                    style={{
                      flex: 1,
                      height: '40px',
                      borderRadius: '12px',
                      boxSizing: 'border-box'
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleSaveCustomCategory}
                    disabled={!newCategoryInput.trim()}
                    style={{
                      background: isDarkMode ? '#ffffff' : '#0f172a',
                      color: isDarkMode ? '#0f172a' : '#ffffff',
                      border: 'none',
                      borderRadius: '10px',
                      padding: '0 0.75rem',
                      fontSize: '0.75rem',
                      fontWeight: '700',
                      cursor: newCategoryInput.trim() ? 'pointer' : 'not-allowed',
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
                      border: isDarkMode ? '1px solid #282a2e' : '1px solid #cbd5e1',
                      borderRadius: '10px',
                      padding: '0 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: '600',
                      cursor: 'pointer',
                      height: '40px'
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <CashbookSelect
                  value={category}
                  onChange={(val) => {
                    if (val === '__add_new__') {
                      setIsAddingCategory(true)
                      setNewCategoryInput('')
                    } else {
                      setCategory(val)
                    }
                  }}
                  options={[
                    ...categoriesList.map(c => ({ id: c, label: c })),
                    { id: '__add_new__', label: '+ Add New Category...' }
                  ]}
                  variant="modal-field"
                  ariaLabel="Category"
                  isDark={isDarkMode}
                />
              )}
            </div>
          </div>

          {/* Row 3: Remark / Description (Full width) */}
          <div>
            <div style={{ height: '20px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
              <label style={{
                margin: 0,
                fontSize: '11.5px',
                fontWeight: '700',
                letterSpacing: '0.04em',
                textTransform: 'uppercase',
                color: isDarkMode ? '#cbd5e1' : '#475569',
                lineHeight: 1
              }}>
                REMARK / DESCRIPTION *
              </label>
            </div>
            <input
              type="text"
              className="cred-input"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="Enter remark or description..."
              required
              style={{
                height: '40px',
                borderRadius: '12px',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* Row 4: Paid Amount (Col 1) | Payment Mode (Col 2) */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: isMobileScreen ? '1fr' : '1fr 1fr',
            gap: '12px'
          }}>
            <div>
              <div style={{ height: '20px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                <label style={{
                  margin: 0,
                  fontSize: '11.5px',
                  fontWeight: '700',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  color: isDarkMode ? '#cbd5e1' : '#475569',
                  lineHeight: 1
                }}>
                  PAID AMOUNT *
                </label>
              </div>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="cred-input"
                placeholder="e.g. 500"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                style={{
                  height: '40px',
                  borderRadius: '12px',
                  boxSizing: 'border-box',
                  fontSize: '1rem',
                  fontWeight: '700',
                  color: isDarkMode ? '#ffffff' : '#0f172a'
                }}
              />
            </div>

            <div>
              <div style={{ height: '20px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                <label style={{
                  margin: 0,
                  fontSize: '11.5px',
                  fontWeight: '700',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  color: isDarkMode ? '#cbd5e1' : '#475569',
                  lineHeight: 1
                }}>
                  PAYMENT MODE *
                </label>
              </div>
              <CashbookSelect
                value={paymentMode}
                onChange={(val) => setPaymentMode(val)}
                options={PAYMENT_MODES.map(m => ({ id: m, label: m }))}
                variant="modal-field"
                ariaLabel="Payment Mode"
                isDark={isDarkMode}
              />
            </div>
          </div>

          {/* Row 5: Account Channel (Petty Cash / Bank) (Col 1) | Time (Col 2) */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: isMobileScreen ? '1fr' : '1fr 1fr',
            gap: '12px'
          }}>
            {paymentMode === 'Petty Cash' && (
              <div>
                <div style={{
                  height: '20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '4px'
                }}>
                  <label style={{
                    margin: 0,
                    fontSize: '11.5px',
                    fontWeight: '700',
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    color: isDarkMode ? '#cbd5e1' : '#475569',
                    lineHeight: 1
                  }}>
                    PETTY CASH
                  </label>
                </div>
                <CashbookSelect
                  value={selectedPettyAccId}
                  onChange={(val) => setSelectedPettyAccId(val)}
                  options={[
                    { id: '', label: '-- General / No Wallet --' },
                    ...(pettyCashAccounts || []).map(a => ({
                      id: String(a.id),
                      label: `${a.name} (Bal: ${safeFormatAmount(a.balance)} SAR)`
                    }))
                  ]}
                  variant="modal-field"
                  ariaLabel="Petty Cash"
                  isDark={isDarkMode}
                />
              </div>
            )}

            {paymentMode === 'Bank Transfer' && (
              <div>
                <div style={{
                  height: '20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '4px'
                }}>
                  <label style={{
                    margin: 0,
                    fontSize: '11.5px',
                    fontWeight: '700',
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    color: isDarkMode ? '#cbd5e1' : '#475569',
                    lineHeight: 1
                  }}>
                    SELECT BANK
                  </label>
                </div>
                <CashbookSelect
                  value={selectedBankId}
                  onChange={(val) => setSelectedBankId(val)}
                  options={[
                    { id: '', label: '-- Select Bank --' },
                    ...(banks || []).map(b => ({
                      id: String(b.id),
                      label: b.bank_name || b.name
                    }))
                  ]}
                  variant="modal-field"
                  ariaLabel="Bank"
                  isDark={isDarkMode}
                />
              </div>
            )}

            {paymentMode !== 'Petty Cash' && paymentMode !== 'Bank Transfer' && (
              <div>
                <div style={{ height: '20px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                  <label style={{
                    margin: 0,
                    fontSize: '11.5px',
                    fontWeight: '700',
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    color: isDarkMode ? '#cbd5e1' : '#475569',
                    lineHeight: 1
                  }}>
                    RECEIPT # (OPTIONAL)
                  </label>
                </div>
                <input
                  type="text"
                  className="cred-input"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="e.g. REC-1029..."
                  style={{
                    height: '40px',
                    borderRadius: '12px',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            )}

            <div>
              <div style={{ height: '20px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                <label style={{
                  margin: 0,
                  fontSize: '11.5px',
                  fontWeight: '700',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  color: isDarkMode ? '#cbd5e1' : '#475569',
                  lineHeight: 1
                }}>
                  TIME
                </label>
              </div>
              <input
                type="time"
                className="cred-input"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                style={{
                  height: '40px',
                  borderRadius: '12px',
                  boxSizing: 'border-box'
                }}
              />
            </div>
          </div>

          {/* Row 6: Reference / Voucher if Petty Cash or Bank Transfer is active */}
          {(paymentMode === 'Petty Cash' || paymentMode === 'Bank Transfer') && (
            <div>
              <div style={{ height: '20px', display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                <label style={{
                  margin: 0,
                  fontSize: '11.5px',
                  fontWeight: '700',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  color: isDarkMode ? '#cbd5e1' : '#475569',
                  lineHeight: 1
                }}>
                  RECEIPT # / REFERENCE (OPTIONAL)
                </label>
              </div>
              <input
                type="text"
                className="cred-input"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                placeholder="e.g. REC-1029, Voucher Ref..."
                style={{
                  height: '40px',
                  borderRadius: '12px',
                  boxSizing: 'border-box'
                }}
              />
            </div>
          )}
        </div>
      </form>
    </Modal>
  )
}
