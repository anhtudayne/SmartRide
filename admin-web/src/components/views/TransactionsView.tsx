import React, { useState } from 'react';
import { RotateCw, Search, X, CreditCard, CheckCircle2, Clock, DollarSign, ShieldCheck } from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';

export interface FinancialTransactionItem {
  paymentId: number;
  bookingId: number;
  bookingCode: string;
  amount: number;
  status: 'COMPLETED' | 'PENDING' | string;
  paidAt: string | null;
  createdAt: string;
  type: string;
  typeLabel: string;
  passenger: {
    id: number;
    fullname: string;
    phone?: string;
    email?: string;
  } | null;
  driver: {
    id: number;
    fullname: string;
    phone?: string;
    licensePlate?: string;
    model?: string;
  } | null;
  trip: {
    tripId: number;
    pickupAddress: string;
    dropoffAddress: string;
    passengerCount: number;
  } | null;
}

export interface FinancialSummary {
  totalRevenue: number;
  totalDriverTopup: number;
  paidBookingsCount: number;
  totalTransactions: number;
}

interface TransactionsViewProps {
  summary: FinancialSummary;
  items: FinancialTransactionItem[];
  isLoading: boolean;
  onRefresh: () => void;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  summary,
  items,
  isLoading,
  onRefresh,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'COMPLETED' | 'PENDING'>('ALL');

  const formatVND = (amount: number) => {
    return (amount || 0).toLocaleString('vi-VN') + ' ₫';
  };

  const formatDateTime = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const filteredItems = items.filter((item) => {
    // Status filter
    if (statusFilter !== 'ALL' && item.status !== statusFilter) {
      return false;
    }

    // Search filter
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      item.bookingCode.toLowerCase().includes(q) ||
      String(item.paymentId).includes(q) ||
      item.passenger?.fullname?.toLowerCase().includes(q) ||
      item.passenger?.phone?.toLowerCase().includes(q) ||
      item.driver?.fullname?.toLowerCase().includes(q) ||
      item.driver?.licensePlate?.toLowerCase().includes(q) ||
      item.trip?.pickupAddress?.toLowerCase().includes(q) ||
      item.trip?.dropoffAddress?.toLowerCase().includes(q)
    );
  });

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Tài chính' }, { label: 'Giao dịch & Doanh thu' }]}
        title="Lịch sử Giao dịch & Doanh thu Hệ thống"
        description="Theo dõi toàn bộ dòng tiền thanh toán vé xe của khách hàng chuyển trực tiếp vào tài khoản ngân hàng của Admin (PayOS VietQR) và cộng tiền vào ví đối tác."
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<RotateCw size={13} className={isLoading ? 'spin' : ''} />}
            onClick={onRefresh}
            disabled={isLoading}
          >
            Làm mới
          </Button>
        }
      />

      {/* ── KPI Cards ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        {/* Card 1: Tổng doanh thu vé xe */}
        <div
          style={{
            background: 'linear-gradient(135deg, #064E3B 0%, #047857 100%)',
            borderRadius: '12px',
            padding: '20px',
            color: '#FFFFFF',
            boxShadow: '0 4px 12px rgba(4, 120, 87, 0.15)',
            border: '1px solid #059669',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '13px', opacity: 0.9, fontWeight: 500 }}>
              Doanh thu vé xe (Tài khoản Admin)
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: 'rgba(255, 255, 255, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <DollarSign size={18} color="#FFFFFF" />
            </div>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, letterSpacing: '-0.5px' }}>
            {formatVND(summary.totalRevenue)}
          </div>
          <div style={{ fontSize: '12px', opacity: 0.8, marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <ShieldCheck size={14} /> Chuyển khoản thực tế qua VietQR PayOS
          </div>
        </div>

        {/* Card 2: Số vé đã thanh toán */}
        <div
          style={{
            background: '#FFFFFF',
            borderRadius: '12px',
            padding: '20px',
            border: '1px solid #E2E8F0',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '13px', color: '#64748B', fontWeight: 500 }}>
              Vé xe thanh toán thành công
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: '#ECFDF5',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CheckCircle2 size={18} color="#10B981" />
            </div>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, color: '#0F172A' }}>
            {summary.paidBookingsCount.toLocaleString('vi-VN')} <span style={{ fontSize: '14px', fontWeight: 500, color: '#64748B' }}>vé</span>
          </div>
          <div style={{ fontSize: '12px', color: '#10B981', marginTop: '4px', fontWeight: 500 }}>
            Tự động cộng tiền vào ví đối tác
          </div>
        </div>

        {/* Card 3: Nạp ví đối tác */}
        <div
          style={{
            background: '#FFFFFF',
            borderRadius: '12px',
            padding: '20px',
            border: '1px solid #E2E8F0',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '13px', color: '#64748B', fontWeight: 500 }}>
              Tổng tiền nạp ví tài xế
            </span>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: '#EFF6FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CreditCard size={18} color="#3B82F6" />
            </div>
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, color: '#0F172A' }}>
            {formatVND(summary.totalDriverTopup)}
          </div>
          <div style={{ fontSize: '12px', color: '#3B82F6', marginTop: '4px', fontWeight: 500 }}>
            Duy trì ký quỹ & số dư tối thiểu
          </div>
        </div>
      </div>

      {/* ── Filters & Search ── */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1, minWidth: '280px', maxWidth: '480px' }}>
          <div
            style={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              width: '100%',
            }}
          >
            <Search size={15} style={{ position: 'absolute', left: '12px', color: '#94A3B8' }} />
            <input
              type="text"
              placeholder="Tìm theo mã vé, tên khách, số điện thoại, tài xế..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '9px 36px 9px 36px',
                borderRadius: '8px',
                border: '1px solid #CBD5E1',
                fontSize: '13px',
                outline: 'none',
              }}
            />
            {searchQuery && (
              <X
                size={14}
                style={{ position: 'absolute', right: '12px', cursor: 'pointer', color: '#94A3B8' }}
                onClick={() => setSearchQuery('')}
              />
            )}
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              border: statusFilter === 'ALL' ? '1px solid #00B37D' : '1px solid #E2E8F0',
              background: statusFilter === 'ALL' ? '#E6F9F2' : '#FFFFFF',
              color: statusFilter === 'ALL' ? '#008055' : '#64748B',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Tất cả ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('COMPLETED')}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              border: statusFilter === 'COMPLETED' ? '1px solid #10B981' : '1px solid #E2E8F0',
              background: statusFilter === 'COMPLETED' ? '#ECFDF5' : '#FFFFFF',
              color: statusFilter === 'COMPLETED' ? '#065F46' : '#64748B',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Thành công
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('PENDING')}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              border: statusFilter === 'PENDING' ? '1px solid #F59E0B' : '1px solid #E2E8F0',
              background: statusFilter === 'PENDING' ? '#FFFBEB' : '#FFFFFF',
              color: statusFilter === 'PENDING' ? '#92400E' : '#64748B',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Chờ thanh toán
          </button>
        </div>
      </div>

      {/* ── Transactions Table ── */}
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: '12px',
          border: '1px solid #E2E8F0',
          boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
          overflow: 'hidden',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
            <thead>
              <tr style={{ background: '#F8FAF9', borderBottom: '1px solid #E2E8F0', color: '#475569' }}>
                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Mã GD / Vé</th>
                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Hành khách</th>
                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Tài xế thụ hưởng</th>
                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Lộ trình chuyến đi</th>
                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Số tiền</th>
                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Trạng thái</th>
                <th style={{ padding: '12px 16px', fontWeight: 600 }}>Thời gian</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '36px', textAlign: 'center' }}>
                    <EmptyState
                      title="Không có giao dịch nào"
                      description="Chưa tìm thấy bản ghi giao dịch nào phù hợp với bộ lọc hiện tại."
                    />
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr
                    key={item.paymentId}
                    style={{
                      borderBottom: '1px solid #F1F5F9',
                      transition: 'background-color 0.15s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F8FAF9')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#FFFFFF')}
                  >
                    {/* Mã GD & Vé */}
                    <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 600, color: '#0F172A' }}>{item.bookingCode}</div>
                      <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                        ID #{item.paymentId}
                      </div>
                    </td>

                    {/* Khách hàng */}
                    <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 600, color: '#0F172A' }}>
                        {item.passenger?.fullname || 'Hành khách'}
                      </div>
                      <div style={{ fontSize: '12px', color: '#64748B', marginTop: '2px' }}>
                        {item.passenger?.phone || item.passenger?.email || '—'}
                      </div>
                    </td>

                    {/* Tài xế thụ hưởng */}
                    <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 600, color: '#0F172A' }}>
                        {item.driver?.fullname || 'Tài xế đối tác'}
                      </div>
                      <div style={{ fontSize: '11px', color: '#008055', fontWeight: 500, marginTop: '2px' }}>
                        {item.driver?.licensePlate ? `Xe: ${item.driver.licensePlate}` : ''}
                      </div>
                    </td>

                    {/* Lộ trình */}
                    <td style={{ padding: '14px 16px', verticalAlign: 'top', maxWidth: '280px' }}>
                      <div
                        style={{
                          fontSize: '12px',
                          color: '#334155',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                        title={item.trip?.pickupAddress}
                      >
                        <span style={{ color: '#00B37D', fontWeight: 600 }}>Từ:</span> {item.trip?.pickupAddress || '—'}
                      </div>
                      <div
                        style={{
                          fontSize: '12px',
                          color: '#334155',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          marginTop: '2px',
                        }}
                        title={item.trip?.dropoffAddress}
                      >
                        <span style={{ color: '#EF4444', fontWeight: 600 }}>Đến:</span> {item.trip?.dropoffAddress || '—'}
                      </div>
                      <div style={{ fontSize: '11px', color: '#94A3B8', marginTop: '2px' }}>
                        {item.trip?.passengerCount ? `${item.trip.passengerCount} ghế` : '1 ghế'}
                      </div>
                    </td>

                    {/* Số tiền */}
                    <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                      <div style={{ fontWeight: 700, color: '#00B37D', fontSize: '14px' }}>
                        +{formatVND(item.amount)}
                      </div>
                      <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                        VietQR PayOS
                      </div>
                    </td>

                    {/* Trạng thái */}
                    <td style={{ padding: '14px 16px', verticalAlign: 'top' }}>
                      {item.status === 'COMPLETED' ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            backgroundColor: '#ECFDF5',
                            color: '#065F46',
                            border: '1px solid #A7F3D0',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: 600,
                          }}
                        >
                          <CheckCircle2 size={12} color="#10B981" /> Thành công
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            backgroundColor: '#FFFBEB',
                            color: '#92400E',
                            border: '1px solid #FDE68A',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: 600,
                          }}
                        >
                          <Clock size={12} color="#F59E0B" /> Đang chờ
                        </span>
                      )}
                    </td>

                    {/* Thời gian */}
                    <td style={{ padding: '14px 16px', verticalAlign: 'top', color: '#64748B', fontSize: '12px' }}>
                      {formatDateTime(item.paidAt || item.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
};
