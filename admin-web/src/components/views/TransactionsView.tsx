import React, { useState } from 'react';
import { RotateCw, Search, X, CheckCircle2, Clock, DollarSign, ShieldCheck } from 'lucide-react';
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

      <div className="content-body">
        {/* ── KPI Cards ── */}
        <div className="stats-grid">
          {/* Card 1: Tổng doanh thu vé xe */}
          <div
            style={{
              background: 'linear-gradient(135deg, #064E3B 0%, #047857 100%)',
              borderRadius: 'var(--radius-sm)',
              padding: '18px 20px',
              color: '#FFFFFF',
              boxShadow: '0 2px 8px rgba(4, 120, 87, 0.15)',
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
                  borderRadius: 'var(--radius-sm)',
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
            <div style={{ fontSize: '12px', opacity: 0.85, marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <ShieldCheck size={14} /> Chuyển khoản thực tế qua VietQR PayOS
            </div>
          </div>

          {/* Card 2: Số vé đã thanh toán */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 'var(--radius-sm)',
              padding: '18px 20px',
              border: '1px solid var(--color-border)',
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '13px', color: 'var(--color-text-muted)', fontWeight: 500 }}>
                Vé xe thanh toán thành công
              </span>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: '#ECFDF5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CheckCircle2 size={18} color="#10B981" />
              </div>
            </div>
            <div style={{ fontSize: '24px', fontWeight: 700, color: 'var(--color-text)' }}>
              {summary.paidBookingsCount.toLocaleString('vi-VN')} <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--color-text-muted)' }}>vé</span>
            </div>
            <div style={{ fontSize: '12px', color: '#10B981', marginTop: '4px', fontWeight: 500 }}>
              Tự động cộng tiền vào ví đối tác
            </div>
          </div>
        </div>

        {/* ── Enterprise Card: Header with Toolbar & Data Table (matching Image 2) ── */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-group">
              <h2 className="card-title-text">Lịch sử Giao dịch & Vé xe</h2>
              <span className="count-badge">{filteredItems.length} giao dịch</span>
            </div>

            <div className="card-toolbar">
              <div className="search-input-wrapper">
                <span className="search-icon-left">
                  <Search size={14} />
                </span>
                <input
                  type="text"
                  className="search-input-field"
                  placeholder="Tìm theo mã vé, tên khách, SĐT, tài xế..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="search-clear-btn"
                    onClick={() => setSearchQuery('')}
                    title="Xóa tìm kiếm"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Status Filter Tabs */}
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() => setStatusFilter('ALL')}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: statusFilter === 'ALL' ? '1px solid #00B37D' : '1px solid var(--color-border)',
                    background: statusFilter === 'ALL' ? '#E6F9F2' : '#FFFFFF',
                    color: statusFilter === 'ALL' ? '#008055' : 'var(--color-text-muted)',
                    fontSize: '12px',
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
                    padding: '5px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: statusFilter === 'COMPLETED' ? '1px solid #10B981' : '1px solid var(--color-border)',
                    background: statusFilter === 'COMPLETED' ? '#ECFDF5' : '#FFFFFF',
                    color: statusFilter === 'COMPLETED' ? '#065F46' : 'var(--color-text-muted)',
                    fontSize: '12px',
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
                    padding: '5px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: statusFilter === 'PENDING' ? '1px solid #F59E0B' : '1px solid var(--color-border)',
                    background: statusFilter === 'PENDING' ? '#FFFBEB' : '#FFFFFF',
                    color: statusFilter === 'PENDING' ? '#92400E' : 'var(--color-text-muted)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Chờ thanh toán
                </button>
              </div>
            </div>
          </div>

          {/* ── Table Enterprise ── */}
          <div className="table-responsive">
            <table className="table-enterprise">
              <thead>
                <tr>
                  <th>Mã GD / Vé</th>
                  <th>Hành khách</th>
                  <th>Tài xế thụ hưởng</th>
                  <th>Lộ trình chuyến đi</th>
                  <th>Số tiền</th>
                  <th>Trạng thái</th>
                  <th>Thời gian</th>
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
                    <tr key={item.paymentId}>
                      {/* Mã GD & Vé */}
                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{item.bookingCode}</div>
                        <div style={{ fontSize: '11px', color: 'var(--color-text-subtle)', marginTop: '2px' }}>
                          ID #{item.paymentId}
                        </div>
                      </td>

                      {/* Khách hàng */}
                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>
                          {item.passenger?.fullname || 'Hành khách'}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                          {item.passenger?.phone || item.passenger?.email || '—'}
                        </div>
                      </td>

                      {/* Tài xế thụ hưởng */}
                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>
                          {item.driver?.fullname || 'Tài xế đối tác'}
                        </div>
                        <div style={{ fontSize: '11px', color: '#008055', fontWeight: 500, marginTop: '2px' }}>
                          {item.driver?.licensePlate ? `Xe: ${item.driver.licensePlate}` : ''}
                        </div>
                      </td>

                      {/* Lộ trình */}
                      <td style={{ verticalAlign: 'top', maxWidth: '280px' }}>
                        <div
                          style={{
                            fontSize: '12px',
                            color: 'var(--color-text)',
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
                            color: 'var(--color-text)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            marginTop: '2px',
                          }}
                          title={item.trip?.dropoffAddress}
                        >
                          <span style={{ color: '#EF4444', fontWeight: 600 }}>Đến:</span> {item.trip?.dropoffAddress || '—'}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--color-text-subtle)', marginTop: '2px' }}>
                          {item.trip?.passengerCount ? `${item.trip.passengerCount} ghế` : '1 ghế'}
                        </div>
                      </td>

                      {/* Số tiền */}
                      <td style={{ verticalAlign: 'top' }}>
                        <div style={{ fontWeight: 700, color: '#00B37D', fontSize: '13.5px' }}>
                          +{formatVND(item.amount)}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                          VietQR PayOS
                        </div>
                      </td>

                      {/* Trạng thái */}
                      <td style={{ verticalAlign: 'top' }}>
                        {item.status === 'COMPLETED' ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              backgroundColor: '#ECFDF5',
                              color: '#065F46',
                              border: '1px solid #A7F3D0',
                              padding: '2px 8px',
                              borderRadius: 'var(--radius-sm)',
                              fontSize: '11.5px',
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
                              padding: '2px 8px',
                              borderRadius: 'var(--radius-sm)',
                              fontSize: '11.5px',
                              fontWeight: 600,
                            }}
                          >
                            <Clock size={12} color="#F59E0B" /> Chờ thanh toán
                          </span>
                        )}
                      </td>

                      {/* Thời gian */}
                      <td style={{ verticalAlign: 'top', color: 'var(--color-text-muted)', fontSize: '12px' }}>
                        {formatDateTime(item.paidAt || item.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="table-footer">
            <span>Hiển thị {filteredItems.length} trên tổng số {items.length} giao dịch</span>
          </div>
        </div>
      </div>
    </>
  );
};