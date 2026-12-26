import React from 'react';
import {
  CheckCircle2,
  Clock,
  XCircle,
  Copy,
  Check,
  Building,
  ShieldCheck,
} from 'lucide-react';
import {
  formatVND,
  getBankLogo,
  type PayoutStatus,
  type PayoutSummary,
  type StatusFilter,
} from './bankUtils';

export interface PayoutKpiCardsProps {
  summary: PayoutSummary;
  statusFilter: StatusFilter;
  onSelectStatus: (next: StatusFilter) => void;
  pendingTitle: string;
  pendingSubColor?: string;
  completedTitle: string;
  completedSubSuffix: string;
  completedHeroStyle: React.CSSProperties;
}

export const PayoutKpiCards: React.FC<PayoutKpiCardsProps> = ({
  summary,
  statusFilter,
  onSelectStatus,
  pendingTitle,
  pendingSubColor = '#B45309',
  completedTitle,
  completedSubSuffix,
  completedHeroStyle,
}) => {
  const toggleFilter = (target: PayoutStatus) => {
    onSelectStatus(statusFilter === target ? 'ALL' : target);
  };

  return (
    <div className="stats-grid">
      <button
        type="button"
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 'var(--radius-sm)',
          padding: '18px 20px',
          border: statusFilter === 'PENDING' ? '2px solid #F59E0B' : '1px solid var(--color-border)',
          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          textAlign: 'left',
          width: '100%',
        }}
        onClick={() => toggleFilter('PENDING')}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <span style={{ fontSize: '13px', color: 'var(--color-text-muted)', fontWeight: 500 }}>
            {pendingTitle}
          </span>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: '#FEF3C7',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Clock size={18} color="#D97706" />
          </div>
        </div>
        <div style={{ fontSize: '24px', fontWeight: 700, color: '#D97706', letterSpacing: '-0.5px' }}>
          {formatVND(summary.pendingAmount)}
        </div>
        <div style={{ fontSize: '12px', color: pendingSubColor, marginTop: '4px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}>
          <strong>{summary.pendingCount}</strong> yêu cầu đang chờ Admin chuyển khoản
        </div>
      </button>

      <button
        type="button"
        style={{
          borderRadius: 'var(--radius-sm)',
          padding: '18px 20px',
          color: '#FFFFFF',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          textAlign: 'left',
          width: '100%',
          ...completedHeroStyle,
        }}
        onClick={() => toggleFilter('COMPLETED')}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <span style={{ fontSize: '13px', opacity: 0.9, fontWeight: 500 }}>
            {completedTitle}
          </span>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'rgba(255, 255, 255, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CheckCircle2 size={18} color="#FFFFFF" />
          </div>
        </div>
        <div style={{ fontSize: '24px', fontWeight: 700, letterSpacing: '-0.5px' }}>
          {formatVND(summary.completedAmount)}
        </div>
        <div style={{ fontSize: '12px', opacity: 0.85, marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
          <ShieldCheck size={14} /> {summary.completedCount} {completedSubSuffix}
        </div>
      </button>

      <button
        type="button"
        style={{
          backgroundColor: '#FFFFFF',
          borderRadius: 'var(--radius-sm)',
          padding: '18px 20px',
          border: statusFilter === 'REJECTED' ? '2px solid #EF4444' : '1px solid var(--color-border)',
          boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          textAlign: 'left',
          width: '100%',
        }}
        onClick={() => toggleFilter('REJECTED')}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <span style={{ fontSize: '13px', color: 'var(--color-text-muted)', fontWeight: 500 }}>
            Yêu cầu bị từ chối
          </span>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: '#FEE2E2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <XCircle size={18} color="#DC2626" />
          </div>
        </div>
        <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--color-text)', letterSpacing: '-0.5px' }}>
          {summary.rejectedCount}{' '}
          <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--color-text-muted)' }}>lượt</span>
        </div>
        <div style={{ fontSize: '12px', color: '#991B1B', marginTop: '4px', fontWeight: 500 }}>
          Tổng tiền từ chối: {formatVND(summary.rejectedAmount)}
        </div>
      </button>
    </div>
  );
};

interface FilterTabConfig {
  key: StatusFilter;
  label: string;
  activeBorder: string;
  activeBg: string;
  activeColor: string;
}

export interface PayoutStatusFilterTabsProps {
  statusFilter: StatusFilter;
  onChange: (next: StatusFilter) => void;
  totalCount: number;
  summary: PayoutSummary;
  completedLabel: string;
}

export const PayoutStatusFilterTabs: React.FC<PayoutStatusFilterTabsProps> = ({
  statusFilter,
  onChange,
  totalCount,
  summary,
  completedLabel,
}) => {
  const tabs: FilterTabConfig[] = [
    {
      key: 'ALL',
      label: `Tất cả (${totalCount})`,
      activeBorder: '#00B37D',
      activeBg: '#E6F9F2',
      activeColor: '#008055',
    },
    {
      key: 'PENDING',
      label: `Chờ duyệt (${summary.pendingCount})`,
      activeBorder: '#F59E0B',
      activeBg: '#FFFBEB',
      activeColor: '#92400E',
    },
    {
      key: 'COMPLETED',
      label: `${completedLabel} (${summary.completedCount})`,
      activeBorder: '#10B981',
      activeBg: '#ECFDF5',
      activeColor: '#065F46',
    },
    {
      key: 'REJECTED',
      label: `Từ chối (${summary.rejectedCount})`,
      activeBorder: '#EF4444',
      activeBg: '#FEF2F2',
      activeColor: '#991B1B',
    },
  ];

  return (
    <div style={{ display: 'flex', gap: '6px' }}>
      {tabs.map((tab) => {
        const isActive = statusFilter === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onChange(tab.key)}
            style={{
              padding: '5px 12px',
              borderRadius: 'var(--radius-sm)',
              border: isActive ? `1px solid ${tab.activeBorder}` : '1px solid var(--color-border)',
              background: isActive ? tab.activeBg : '#FFFFFF',
              color: isActive ? tab.activeColor : 'var(--color-text-muted)',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
};

export const PayoutStatusBadge: React.FC<{
  status: PayoutStatus;
  completedLabel: string;
  adminNote?: string;
}> = ({ status, completedLabel, adminNote }) => {
  const baseStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '3px 8px',
    borderRadius: 'var(--radius-sm)',
    fontSize: '11.5px',
    fontWeight: 600,
  };

  if (status === 'PENDING') {
    return (
      <span style={{ ...baseStyle, backgroundColor: '#FFFBEB', color: '#92400E', border: '1px solid #FDE68A' }}>
        <Clock size={11} />
        Chờ duyệt
      </span>
    );
  }
  if (status === 'COMPLETED') {
    return (
      <span style={{ ...baseStyle, backgroundColor: '#ECFDF5', color: '#065F46', border: '1px solid #A7F3D0' }}>
        <CheckCircle2 size={11} />
        {completedLabel}
      </span>
    );
  }
  return (
    <span
      style={{ ...baseStyle, backgroundColor: '#FEF2F2', color: '#991B1B', border: '1px solid #FECACA' }}
      title={adminNote || 'Từ chối yêu cầu'}
    >
      <XCircle size={11} />
      Đã từ chối
    </span>
  );
};

export const PayoutAvatarCell: React.FC<{
  avatar?: string;
  name: string;
  phone?: string;
  extraLine: React.ReactNode;
}> = ({ avatar, name, phone, extraLine }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
    <div
      style={{
        width: '32px',
        height: '32px',
        borderRadius: '50%',
        backgroundColor: '#E2E8F0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 600,
        fontSize: '12px',
        color: '#334155',
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      {avatar ? (
        <img src={avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        name.charAt(0)
      )}
    </div>
    <div>
      <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{name}</div>
      <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>{phone || '—'}</div>
      {extraLine}
    </div>
  </div>
);

export const PayoutBankCell: React.FC<{
  itemId: number;
  bankName: string;
  bankBin?: string;
  bankAccount: string;
  accountHolder: string;
  copiedId: string | null;
  onCopy: (text: string, id: string) => void;
}> = ({ itemId, bankName, bankBin, bankAccount, accountHolder, copiedId, onCopy }) => {
  const logoUrl = getBankLogo(bankName, bankBin);
  const copyKey = `acc-${itemId}`;

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {logoUrl ? (
          <img
            src={logoUrl}
            alt=""
            style={{ width: '22px', height: '22px', objectFit: 'contain', borderRadius: '4px' }}
          />
        ) : (
          <Building size={14} color="#6366F1" />
        )}
        <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>{bankName}</span>
        {bankBin && (
          <span
            style={{
              fontSize: '10px',
              background: '#EEF2FF',
              color: '#4F46E5',
              padding: '1px 5px',
              borderRadius: '4px',
              fontWeight: 600,
            }}
          >
            {bankBin}
          </span>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px' }}>
        <span
          style={{
            fontFamily: 'var(--font-mono, monospace)',
            fontWeight: 600,
            fontSize: '13px',
            color: 'var(--color-text)',
          }}
        >
          {bankAccount}
        </span>
        <button
          type="button"
          onClick={() => onCopy(bankAccount, copyKey)}
          title="Sao chép số tài khoản"
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: '2px',
            color: 'var(--color-text-muted)',
          }}
        >
          {copiedId === copyKey ? <Check size={12} color="#10B981" /> : <Copy size={12} />}
        </button>
      </div>
      <div
        style={{
          fontSize: '11px',
          color: 'var(--color-text-muted)',
          textTransform: 'uppercase',
          marginTop: '1px',
          fontWeight: 500,
        }}
      >
        {accountHolder}
      </div>
    </>
  );
};

export const PayoutTransferContentCell: React.FC<{
  itemId: number;
  transferContent: string;
  transferRef?: string;
  topReason?: string;
  copiedId: string | null;
  onCopy: (text: string, id: string) => void;
}> = ({ itemId, transferContent, transferRef, topReason, copiedId, onCopy }) => {
  const copyKey = `cnt-${itemId}`;

  return (
    <>
      {topReason && (
        <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--color-text)', marginBottom: '4px' }}>
          {topReason}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <span
          style={{
            fontFamily: 'var(--font-mono, monospace)',
            fontSize: '11px',
            background: '#F1F5F9',
            padding: '3px 6px',
            borderRadius: '4px',
            color: '#334155',
            wordBreak: 'break-all',
          }}
        >
          {transferContent}
        </span>
        <button
          type="button"
          onClick={() => onCopy(transferContent, copyKey)}
          title="Sao chép nội dung chuyển khoản"
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: '2px',
            color: 'var(--color-text-muted)',
            flexShrink: 0,
          }}
        >
          {copiedId === copyKey ? <Check size={12} color="#10B981" /> : <Copy size={12} />}
        </button>
      </div>
      {transferRef && (
        <div style={{ fontSize: '11px', color: '#059669', marginTop: '4px' }}>
          Mã GD: <strong>{transferRef}</strong>
        </div>
      )}
    </>
  );
};
