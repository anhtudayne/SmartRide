import React from 'react';
import { X, AlertTriangle, Copy, Check } from 'lucide-react';
import { Button } from '../../ui/Button';
import { formatVND, getBankLogo, type PayoutBaseItem } from './bankUtils';

const MODAL_BACKDROP_STYLE: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'rgba(15, 23, 42, 0.6)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 9999,
  padding: '16px',
};

const INPUT_STYLE: React.CSSProperties = {
  width: '100%',
  padding: '8px 12px',
  fontSize: '13px',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm, 6px)',
  outline: 'none',
};

const MODAL_FOOTER_STYLE: React.CSSProperties = {
  padding: '14px 20px',
  borderTop: '1px solid var(--color-border)',
  display: 'flex',
  justifyContent: 'flex-end',
  gap: '8px',
  backgroundColor: '#F8FAFC',
};

export interface PayoutConfirmModalProps<T extends PayoutBaseItem> {
  item: T | null;
  maxWidth: string;
  headerIcon: React.ReactNode;
  headerTitle: string;
  topBanner: React.ReactNode;
  personLabel: string;
  personValue: string;
  extraRowLabel: string;
  extraRowValue: React.ReactNode;
  bankLabel: string;
  accountHolderLabel: string;
  amountLabel: string;
  amountColor: string;
  showAccountCopy?: boolean;
  notePlaceholder: string;
  submitLabel: string;
  transferRefInput: string;
  onTransferRefChange: (value: string) => void;
  adminNoteInput: string;
  onAdminNoteChange: (value: string) => void;
  isSubmitting: boolean;
  copiedId: string | null;
  onCopy: (text: string, id: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}

export function PayoutConfirmModal<T extends PayoutBaseItem>({
  item,
  maxWidth,
  headerIcon,
  headerTitle,
  topBanner,
  personLabel,
  personValue,
  extraRowLabel,
  extraRowValue,
  bankLabel,
  accountHolderLabel,
  amountLabel,
  amountColor,
  showAccountCopy = false,
  notePlaceholder,
  submitLabel,
  transferRefInput,
  onTransferRefChange,
  adminNoteInput,
  onAdminNoteChange,
  isSubmitting,
  copiedId,
  onCopy,
  onClose,
  onSubmit,
}: Readonly<PayoutConfirmModalProps<T>>) {
  if (!item) return null;

  const bankLogo = getBankLogo(item.bankName, item.bankBin);

  return (
    <div style={MODAL_BACKDROP_STYLE}>
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 'var(--radius-sm, 8px)',
          maxWidth,
          width: '100%',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
          overflow: 'hidden',
          border: '1px solid var(--color-border)',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: '#F8FAFC',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {headerIcon}
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: 'var(--color-text)' }}>
              {headerTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '20px', overflowY: 'auto' }}>
          {topBanner}

          <div
            style={{
              backgroundColor: '#F8FAFC',
              borderRadius: 'var(--radius-sm, 6px)',
              border: '1px solid var(--color-border)',
              padding: '14px',
              marginBottom: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              fontSize: '13px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-muted)' }}>{personLabel}</span>
              <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>{personValue}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-muted)' }}>{extraRowLabel}</span>
              {extraRowValue}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--color-text-muted)' }}>{bankLabel}</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {bankLogo && (
                  <img
                    src={bankLogo}
                    alt=""
                    style={{ width: '20px', height: '20px', objectFit: 'contain' }}
                  />
                )}
                <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>{item.bankName}</span>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--color-text-muted)' }}>Số tài khoản:</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span
                  style={{
                    fontWeight: 700,
                    fontFamily: 'var(--font-mono, monospace)',
                    color: 'var(--color-text)',
                  }}
                >
                  {item.bankAccount}
                </span>
                {showAccountCopy && (
                  <button
                    type="button"
                    onClick={() => onCopy(item.bankAccount, 'modal-acc')}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      padding: '2px',
                      color: 'var(--color-text-muted)',
                    }}
                  >
                    {copiedId === 'modal-acc' ? <Check size={12} color="#10B981" /> : <Copy size={12} />}
                  </button>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--color-text-muted)' }}>{accountHolderLabel}</span>
              <span style={{ fontWeight: 600, color: 'var(--color-text)', textTransform: 'uppercase' }}>
                {item.accountHolder}
              </span>
            </div>
            <div style={{ height: '1px', backgroundColor: 'var(--color-border)', margin: '4px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--color-text)', fontWeight: 600 }}>{amountLabel}</span>
              <span style={{ fontWeight: 700, fontSize: '18px', color: amountColor }}>
                {formatVND(item.amount)}
              </span>
            </div>
          </div>

          <div style={{ marginBottom: '14px' }}>
            <label
              htmlFor="payout-transfer-ref"
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 600,
                color: '#334155',
                marginBottom: '6px',
              }}
            >
              Mã giao dịch ngân hàng / Ref chuyển khoản
            </label>
            <input
              id="payout-transfer-ref"
              type="text"
              value={transferRefInput}
              onChange={(e) => onTransferRefChange(e.target.value)}
              placeholder="VD: FT123456789 hoặc mã GD ngân hàng"
              style={INPUT_STYLE}
            />
          </div>

          <div>
            <label
              htmlFor="payout-admin-note"
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 600,
                color: '#334155',
                marginBottom: '6px',
              }}
            >
              Ghi chú nội bộ (Tùy chọn)
            </label>
            <input
              id="payout-admin-note"
              type="text"
              value={adminNoteInput}
              onChange={(e) => onAdminNoteChange(e.target.value)}
              placeholder={notePlaceholder}
              style={INPUT_STYLE}
            />
          </div>
        </div>

        <div style={MODAL_FOOTER_STYLE}>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Hủy bỏ
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={onSubmit}
            disabled={isSubmitting}
            style={{ backgroundColor: '#059669', borderColor: '#059669' }}
          >
            {isSubmitting ? 'Đang xử lý...' : submitLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export interface PayoutRejectModalProps {
  isOpen: boolean;
  title: string;
  description: React.ReactNode;
  reasonLabel: string;
  reasonPlaceholder: string;
  reasonInput: string;
  onReasonChange: (value: string) => void;
  isSubmitting: boolean;
  submittingLabel: string;
  onClose: () => void;
  onSubmit: () => void;
}

export const PayoutRejectModal: React.FC<PayoutRejectModalProps> = ({
  isOpen,
  title,
  description,
  reasonLabel,
  reasonPlaceholder,
  reasonInput,
  onReasonChange,
  isSubmitting,
  submittingLabel,
  onClose,
  onSubmit,
}) => {
  if (!isOpen) return null;

  return (
    <div style={MODAL_BACKDROP_STYLE}>
      <div
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 'var(--radius-sm, 8px)',
          maxWidth: '460px',
          width: '100%',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
          overflow: 'hidden',
          border: '1px solid var(--color-border)',
        }}
      >
        <div
          style={{
            padding: '16px 20px',
            borderTop: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: '#FEF2F2',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertTriangle size={18} color="#DC2626" />
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#991B1B' }}>{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '20px' }}>
          <p style={{ fontSize: '13px', color: 'var(--color-text-muted)', marginTop: 0, marginBottom: '14px' }}>
            {description}
          </p>

          <div>
            <label
              htmlFor="payout-reject-reason"
              style={{
                display: 'block',
                fontSize: '12px',
                fontWeight: 600,
                color: '#334155',
                marginBottom: '6px',
              }}
            >
              {reasonLabel}
            </label>
            <textarea
              id="payout-reject-reason"
              rows={3}
              value={reasonInput}
              onChange={(e) => onReasonChange(e.target.value)}
              placeholder={reasonPlaceholder}
              style={{ ...INPUT_STYLE, resize: 'vertical' }}
            />
          </div>
        </div>

        <div style={MODAL_FOOTER_STYLE}>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Hủy bỏ
          </Button>
          <Button variant="danger" size="sm" onClick={onSubmit} disabled={isSubmitting}>
            {isSubmitting ? submittingLabel : 'Xác nhận từ chối'}
          </Button>
        </div>
      </div>
    </div>
  );
};
