import { useState, useEffect, useRef, useMemo } from 'react'
import { MessageCircle, X, ArrowUp } from 'lucide-react'

const QUICK_PROMPTS = [
  'Petty cash balance',
  'Who owes the most?',
  'Cash out this month',
  'Who deleted an entry?',
]

const getDummyAssistantReply = (prompt) => {
  const q = String(prompt || '').toLowerCase()

  if (q.includes('petty') || q.includes('balance') || q.includes('cash in hand')) {
    return (
      'Dummy preview — Cash & Bank Snapshot:\n' +
      '• Main Petty Cash: SAR 13,168.00\n' +
      '• Secondary Cashbox: SAR 5,450.00\n' +
      '• Company Bank Balance: SAR 48,250.00\n' +
      'Total available liquidity: SAR 66,868.00.'
    )
  }

  if (q.includes('owe') || q.includes('due') || q.includes('receivable') || q.includes('customer')) {
    return (
      'Dummy preview — Top Customer Balances Due:\n' +
      '1. TCS — SAR 7,000.00 due (#JOB0035)\n' +
      '2. Al Noor Contracting — SAR 4,500.00 due\n' +
      '3. Gulf Retail LLC — SAR 2,150.00 due'
    )
  }

  if (q.includes('cash out') || q.includes('month') || q.includes('expense') || q.includes('spend')) {
    return (
      'Dummy preview — Cash Out This Month:\n' +
      'Total outflows: SAR 14,820.00\n' +
      '• Vendor Bills & Payouts: SAR 9,400.00\n' +
      '• Materials & Supplies: SAR 3,220.00\n' +
      '• Labour & Site Expenses: SAR 2,200.00'
    )
  }

  if (q.includes('delete') || q.includes('edit') || q.includes('audit') || q.includes('who')) {
    return (
      'Dummy preview — Recent Ledger Activity:\n' +
      '• 0 entries deleted today.\n' +
      '• Latest update: Cashbook Vendor Bill (#JOB10014) recorded by admin.\n' +
      '• Deleted items can always be reviewed under Recycle Bin.'
    )
  }

  if (q.includes('hr') || q.includes('salary') || q.includes('payroll') || q.includes('staff')) {
    return (
      'Dummy preview — HR & Payroll Overview:\n' +
      '• Salary & Payroll is now under the HR module in the top switcher.\n' +
      '• Active cycle has 1 processed voucher and 0 pending attendance disputes.'
    )
  }

  return (
    `Dummy assistant reply for "${prompt.trim()}":\n` +
    'This is a placeholder assistant UI preview. Live book queries will be connected in a future update — try clicking one of the quick prompts below or asking about petty cash, dues, expenses, audit entries, or HR.'
  )
}

export default function AskAssistantWidget({
  currentUser = null,
  isDarkMode = false,
  isMobile = false,
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [input, setInput] = useState('')
  const [isTyping, setIsTyping] = useState(false)
  const endRef = useRef(null)
  const inputRef = useRef(null)

  const displayName = useMemo(() => {
    const raw = currentUser?.first_name || currentUser?.username || 'there'
    const clean = String(raw).trim()
    return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : 'there'
  }, [currentUser])

  const [messages, setMessages] = useState(() => [
    {
      id: 'welcome',
      role: 'assistant',
      text: `Hi ${displayName}. Ask me about cash, what customers owe, expenses, who edited or deleted an entry, or HR.`,
    },
  ])

  useEffect(() => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === 'welcome'
          ? {
              ...m,
              text: `Hi ${displayName}. Ask me about cash, what customers owe, expenses, who edited or deleted an entry, or HR.`,
            }
          : m
      )
    )
  }, [displayName])

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' })
      setTimeout(() => inputRef.current?.focus(), 60)
    }
  }, [isOpen, messages, isTyping])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen])

  const sendPrompt = (text) => {
    const trimmed = String(text || '').trim()
    if (!trimmed || isTyping) return

    const userMsg = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
    }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setIsTyping(true)

    setTimeout(() => {
      const replyText = getDummyAssistantReply(trimmed)
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: replyText,
        },
      ])
      setIsTyping(false)
    }, 360)
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    sendPrompt(input)
  }

  const bottomOffset = isMobile ? '76px' : '24px'
  const rightOffset = isMobile ? '14px' : '24px'

  const surfaceBg = isDarkMode ? '#141417' : '#F8F8FA'
  const footerBg = isDarkMode ? '#18181B' : '#FFFFFF'
  const borderCol = isDarkMode ? '#27272A' : '#E4E4E7'
  const bubbleBg = isDarkMode ? '#1F1F24' : '#FFFFFF'
  const textCol = isDarkMode ? '#F4F4F5' : '#111827'
  const mutedCol = isDarkMode ? '#A1A1AA' : '#6B7280'

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label="Ask assistant"
        style={{
          position: 'fixed',
          bottom: bottomOffset,
          right: rightOffset,
          zIndex: 1300,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '9px',
          height: '44px',
          padding: '0 18px',
          borderRadius: '999px',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          background: '#0A0A0A',
          color: '#FFFFFF',
          fontSize: '13.5px',
          fontWeight: 600,
          letterSpacing: '-0.01em',
          cursor: 'pointer',
          boxShadow: '0 10px 26px rgba(0, 0, 0, 0.24)',
          transition: 'transform 0.15s ease, box-shadow 0.15s ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.transform = 'translateY(-1px)'
          e.currentTarget.style.boxShadow = '0 14px 30px rgba(0, 0, 0, 0.3)'
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = 'translateY(0)'
          e.currentTarget.style.boxShadow = '0 10px 26px rgba(0, 0, 0, 0.24)'
        }}
      >
        <MessageCircle size={16} strokeWidth={2.1} />
        <span>Ask assistant</span>
      </button>
    )
  }

  return (
    <div
      role="dialog"
      aria-label="Arab Season Assistant"
      style={{
        position: 'fixed',
        bottom: bottomOffset,
        right: rightOffset,
        zIndex: 1300,
        width: 'min(392px, calc(100vw - 24px))',
        height: 'min(548px, calc(100vh - 92px))',
        borderRadius: '18px',
        overflow: 'hidden',
        border: `1px solid ${borderCol}`,
        background: surfaceBg,
        boxShadow: '0 22px 54px rgba(0, 0, 0, 0.24)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Black Top Header */}
      <div
        style={{
          background: '#0A0A0A',
          color: '#FFFFFF',
          padding: '13px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '11px', minWidth: 0 }}>
          <div
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '10px',
              background: '#FFFFFF',
              color: '#0A0A0A',
              fontSize: '12.5px',
              fontWeight: 800,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              letterSpacing: '-0.02em',
            }}
          >
            AI
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '14.5px', fontWeight: 700, color: '#FFFFFF', lineHeight: 1.2 }}>
              arab season assistant
            </div>
            <div style={{ fontSize: '11.5px', color: '#9CA3AF', marginTop: '2px', lineHeight: 1.2 }}>
              Asks your books, not the internet
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-label="Close assistant"
          title="Close"
          style={{
            width: '30px',
            height: '30px',
            borderRadius: '50%',
            border: 'none',
            background: 'rgba(255, 255, 255, 0.12)',
            color: '#E5E7EB',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            flexShrink: 0,
            transition: 'background 0.15s ease',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'rgba(255, 255, 255, 0.22)' }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'rgba(255, 255, 255, 0.12)' }}
        >
          <X size={15} />
        </button>
      </div>

      {/* Chat Conversation Stream */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          background: surfaceBg,
        }}
      >
        {messages.map((msg) => {
          const isUser = msg.role === 'user'
          return (
            <div
              key={msg.id}
              style={{
                display: 'flex',
                justifyContent: isUser ? 'flex-end' : 'flex-start',
              }}
            >
              <div
                style={{
                  maxWidth: '88%',
                  padding: '11px 14px',
                  borderRadius: isUser ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                  background: isUser ? '#0A0A0A' : bubbleBg,
                  color: isUser ? '#FFFFFF' : textCol,
                  border: isUser ? 'none' : `1px solid ${borderCol}`,
                  fontSize: '13.5px',
                  lineHeight: 1.48,
                  whiteSpace: 'pre-line',
                  boxShadow: isUser ? 'none' : '0 1px 3px rgba(0, 0, 0, 0.03)',
                }}
              >
                {msg.text}
              </div>
            </div>
          )
        })}

        {isTyping && (
          <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
            <div
              style={{
                padding: '10px 14px',
                borderRadius: '14px 14px 14px 4px',
                background: bubbleBg,
                border: `1px solid ${borderCol}`,
                color: mutedCol,
                fontSize: '12.5px',
              }}
            >
              Checking your books...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Quick Prompts & Input Footer */}
      <div
        style={{
          background: footerBg,
          borderTop: `1px solid ${borderCol}`,
          padding: '12px 14px 14px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '7px', marginBottom: '10px' }}>
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => sendPrompt(q)}
              disabled={isTyping}
              style={{
                padding: '6px 12px',
                borderRadius: '999px',
                border: `1px solid ${borderCol}`,
                background: footerBg,
                color: textCol,
                fontSize: '12.5px',
                fontWeight: 500,
                cursor: isTyping ? 'not-allowed' : 'pointer',
                transition: 'border-color 0.15s ease, background 0.15s ease',
              }}
              onMouseEnter={(e) => {
                if (!isTyping) e.currentTarget.style.borderColor = isDarkMode ? '#71717A' : '#0A0A0A'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = borderCol
              }}
            >
              {q}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about cash, dues, entries, HR..."
            style={{
              flex: 1,
              height: '40px',
              padding: '0 13px',
              borderRadius: '12px',
              border: `1px solid ${borderCol}`,
              background: isDarkMode ? '#111114' : '#FFFFFF',
              color: textCol,
              fontSize: '13px',
              outline: 'none',
            }}
          />
          <button
            type="submit"
            disabled={!input.trim() || isTyping}
            aria-label="Send message"
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              border: 'none',
              background: '#0A0A0A',
              color: '#FFFFFF',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: !input.trim() || isTyping ? 'not-allowed' : 'pointer',
              opacity: !input.trim() || isTyping ? 0.55 : 1,
              flexShrink: 0,
              transition: 'opacity 0.15s ease',
            }}
          >
            <ArrowUp size={16} strokeWidth={2.2} />
          </button>
        </form>
      </div>
    </div>
  )
}
