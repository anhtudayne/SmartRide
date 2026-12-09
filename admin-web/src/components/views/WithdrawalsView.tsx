import React, { useState } from 'react';
import {
  RotateCw,
  Search,
  X,
  CheckCircle2,
  Clock,
  XCircle,
  Copy,
  Check,
  Building,
  AlertTriangle,
  FileSpreadsheet,
  ShieldCheck,
} from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { BulkExportCell, getTodayLocalYmd, isSameLocalYmd } from '../ui/BulkExportCell';
import { api } from '../../api';

export interface WithdrawalItem {
  id: number;
  requestCode: string;
  driverId: number;
  driverName: string;
  driverPhone?: string;
  driverAvatar?: string;
  walletBalance: number;
  amount: number;
  bankName: string;
  bankAccount: string;
  accountHolder: string;
  bankBin?: string;
  status: 'PENDING' | 'COMPLETED' | 'REJECTED';
  adminNote?: string;
  transferRef?: string;
  bulkExportedAt?: string | null;
  createdAt: string;
  processedAt?: string;
  transferContent: string;
}

export interface WithdrawalSummary {
  pendingCount: number;
  pendingAmount: number;
  completedCount: number;
  completedAmount: number;
  rejectedCount: number;
  rejectedAmount: number;
}

const BANK_LOGOS: Record<string, string> = {
  vcb: 'https://cdn.vietqr.io/img/VCB.png',
  vietcombank: 'https://cdn.vietqr.io/img/VCB.png',
  '970436': 'https://cdn.vietqr.io/img/VCB.png',
  mb: 'https://cdn.vietqr.io/img/MB.png',
  mbbank: 'https://cdn.vietqr.io/img/MB.png',
  '970422': 'https://cdn.vietqr.io/img/MB.png',
  tcb: 'https://cdn.vietqr.io/img/TCB.png',
  techcombank: 'https://cdn.vietqr.io/img/TCB.png',
  '970407': 'https://cdn.vietqr.io/img/TCB.png',
  bidv: 'https://cdn.vietqr.io/img/BIDV.png',
  '970418': 'https://cdn.vietqr.io/img/BIDV.png',
  icb: 'https://cdn.vietqr.io/img/ICB.png',
  vietin: 'https://cdn.vietqr.io/img/ICB.png',
  vietinbank: 'https://cdn.vietqr.io/img/ICB.png',
  '970415': 'https://cdn.vietqr.io/img/ICB.png',
  acb: 'https://cdn.vietqr.io/img/ACB.png',
  '970416': 'https://cdn.vietqr.io/img/ACB.png',
  tpb: 'https://cdn.vietqr.io/img/TPB.png',
  tpbank: 'https://cdn.vietqr.io/img/TPB.png',
  '970423': 'https://cdn.vietqr.io/img/TPB.png',
  vpb: 'https://cdn.vietqr.io/img/VPB.png',
  vpbank: 'https://cdn.vietqr.io/img/VPB.png',
  '970432': 'https://cdn.vietqr.io/img/VPB.png',
  agribank: 'https://cdn.vietqr.io/img/VBA.png',
  vba: 'https://cdn.vietqr.io/img/VBA.png',
  '970405': 'https://cdn.vietqr.io/img/VBA.png',
  stb: 'https://cdn.vietqr.io/img/STB.png',
  sacombank: 'https://cdn.vietqr.io/img/STB.png',
  '970403': 'https://cdn.vietqr.io/img/STB.png',
  hdbank: 'https://cdn.vietqr.io/img/HDB.png',
  hdb: 'https://cdn.vietqr.io/img/HDB.png',
  '970437': 'https://cdn.vietqr.io/img/HDB.png',
  ocb: 'https://cdn.vietqr.io/img/OCB.png',
  '970448': 'https://cdn.vietqr.io/img/OCB.png',
  shb: 'https://cdn.vietqr.io/img/SHB.png',
  '970443': 'https://cdn.vietqr.io/img/SHB.png',
  vib: 'https://cdn.vietqr.io/img/VIB.png',
  '970441': 'https://cdn.vietqr.io/img/VIB.png',
};

function getBankLogo(bankName?: string, bankBin?: string): string | null {
  if (bankBin && BANK_LOGOS[bankBin]) return BANK_LOGOS[bankBin];
  if (!bankName) return null;
  const clean = bankName.toLowerCase().replace(/[^a-z0-9]/g, '');
  return BANK_LOGOS[clean] || BANK_LOGOS[bankName.toLowerCase()] || null;
}

export interface WithdrawalsViewProps {
  items: WithdrawalItem[];
  summary: WithdrawalSummary;
  isLoading: boolean;
  onRefresh: () => void;
}

export const WithdrawalsView: React.FC<WithdrawalsViewProps> = ({
  items,
  summary,
  isLoading,
  onRefresh,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'COMPLETED' | 'REJECTED'>('ALL');

  // Modals state
  const [confirmModalItem, setConfirmModalItem] = useState<WithdrawalItem | null>(null);
  const [transferRefInput, setTransferRefInput] = useState('');
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [isSubmittingConfirm, setIsSubmittingConfirm] = useState(false);

  const [rejectModalItem, setRejectModalItem] = useState<WithdrawalItem | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [isSubmittingReject, setIsSubmittingReject] = useState(false);
  const [isBulkConfirming, setIsBulkConfirming] = useState(false);

  const todayYmd = getTodayLocalYmd();
  const todayExportedPendingCount = items.filter(
    (item) => item.status === 'PENDING' && isSameLocalYmd(item.bulkExportedAt, todayYmd),
  ).length;

  // Copied state
  const [copiedId, setCopiedId] = useState<string | null>(null);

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

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Filtered items (client-side for real-time responsiveness)
  const filteredItems = items.filter((item) => {
    if (statusFilter !== 'ALL' && item.status !== statusFilter) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      item.requestCode.toLowerCase().includes(q) ||
      item.driverName.toLowerCase().includes(q) ||
      (item.driverPhone || '').toLowerCase().includes(q) ||
      item.bankAccount.toLowerCase().includes(q) ||
      item.bankName.toLowerCase().includes(q) ||
      item.accountHolder.toLowerCase().includes(q) ||
      (item.transferRef || '').toLowerCase().includes(q)
    );
  });

  // Download Bulk Transfer CSV
  const handleExportBulkTransfer = async () => {
    try {
      const res = await api.get('/admin/withdrawals/export-bulk', {
        params: {
          status: statusFilter === 'COMPLETED' ? 'COMPLETED' : 'PENDING',
        },
      });
      if (res.data && res.data.csv) {
        const blob = new Blob([res.data.csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', res.data.filename || 'SmartRide-Bulk-Transfer.csv');
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        onRefresh();
      }
    } catch (err: any) {
      alert('Không thể xuất file: ' + (err?.message || 'Lỗi server'));
    }
  };

  // Xác nhận đã chuyển khoản hàng loạt cho tất cả yêu cầu đã xuất file Bulk hôm nay
  const handleConfirmBulkExported = async () => {
    if (todayExportedPendingCount === 0) {
      alert('Không có yêu cầu rút tiền chờ duyệt nào đã xuất file Bulk trong ngày hôm nay.');
      return;
    }
    const ok = window.confirm(
      `Xác nhận đã chuyển khoản thành công và trừ ví cho ${todayExportedPendingCount} yêu cầu rút tiền đã xuất file Bulk trong ngày hôm nay (${todayYmd})?`,
    );
    if (!ok) return;

    setIsBulkConfirming(true);
    try {
      const res = await api.post('/admin/withdrawals/confirm-bulk-exported', {
        date: todayYmd,
      });
      const data = res.data;
      let msg = data?.message || 'Đã xử lý xác nhận hàng loạt.';
      if (data?.failedCount > 0 && Array.isArray(data?.failedItems)) {
        msg +=
          '\n\nCác yêu cầu lỗi:\n' +
          data.failedItems.map((f: any) => `- ${f.requestCode}: ${f.reason}`).join('\n');
      }
      alert(msg);
      onRefresh();
    } catch (err: any) {
      alert('Lỗi xác nhận hàng loạt: ' + (err?.response?.data?.message || err?.message));
    } finally {
      setIsBulkConfirming(false);
    }
  };

  // Open Confirm Modal
  const openConfirmModal = (item: WithdrawalItem) => {
    setConfirmModalItem(item);
    setTransferRefInput(`FT${Date.now().toString().slice(-8)}`);
    setAdminNoteInput('');
  };

  // Submit Confirm
  const handleConfirmSubmit = async () => {
    if (!confirmModalItem) return;
    setIsSubmittingConfirm(true);
    try {
      await api.post(`/admin/withdrawals/${confirmModalItem.id}/confirm`, {
        transferRef: transferRefInput,
        note: adminNoteInput,
      });
      setConfirmModalItem(null);
      onRefresh();
    } catch (err: any) {
      alert('Lỗi xác nhận chuyển khoản: ' + (err?.response?.data?.message || err?.message));
    } finally {
      setIsSubmittingConfirm(false);
    }
  };

  // Open Reject Modal
  const openRejectModal = (item: WithdrawalItem) => {
    setRejectModalItem(item);
    setRejectReasonInput('');
  };

  // Submit Reject
  const handleRejectSubmit = async () => {
    if (!rejectModalItem) return;
    if (!rejectReasonInput.trim()) {
      alert('Vui lòng nhập lý do từ chối yêu cầu');
      return;
    }
    setIsSubmittingReject(true);
    try {
      await api.post(`/admin/withdrawals/${rejectModalItem.id}/reject`, {
        reason: rejectReasonInput.trim(),
      });
      setRejectModalItem(null);
      onRefresh();
    } catch (err: any) {
      alert('Lỗi từ chối yêu cầu: ' + (err?.response?.data?.message || err?.message));
    } finally {
      setIsSubmittingReject(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Yêu cầu Rút tiền & Giải ngân"
        description="Quản lý duyệt yêu cầu rút tiền từ ví tài xế, tự động khấu trừ ví và hỗ trợ xuất file Bulk Transfer chuyển khoản hàng loạt qua ngân hàng."
        breadcrumbs={[
          { label: 'Tài chính' },
          { label: 'Rút tiền đối tác' },
        ]}
        actions={
          <div style={{ display: 'flex', gap: '8px' }}>
            <Button
              variant="secondary"
              size="sm"
              icon={<RotateCw size={13} className={isLoading ? 'spin-anim' : ''} />}
              onClick={onRefresh}
              disabled={isLoading}
            >
              Làm mới
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<FileSpreadsheet size={14} />}
              onClick={handleExportBulkTransfer}
              style={{ backgroundColor: '#059669', borderColor: '#059669' }}
            >
              Xuất file Bulk Transfer (Excel/CSV)
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<CheckCircle2 size={14} />}
              onClick={handleConfirmBulkExported}
              disabled={isBulkConfirming || todayExportedPendingCount === 0}
              style={{
                backgroundColor: todayExportedPendingCount > 0 ? '#1D4ED8' : undefined,
                borderColor: todayExportedPendingCount > 0 ? '#1D4ED8' : undefined,
              }}
            >
              {isBulkConfirming
                ? 'Đang xác nhận...'
                : `Xác nhận đã chuyển hôm nay (${todayExportedPendingCount})`}
            </Button>
          </div>
        }
      />

      <div className="content-body">
        {/* ── KPI Cards ── */}
        <div className="stats-grid">
          {/* Card 1: Chờ xử lý */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 'var(--radius-sm)',
              padding: '18px 20px',
              border: statusFilter === 'PENDING' ? '2px solid #F59E0B' : '1px solid var(--color-border)',
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onClick={() => setStatusFilter(statusFilter === 'PENDING' ? 'ALL' : 'PENDING')}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '13px', color: 'var(--color-text-muted)', fontWeight: 500 }}>
                Chờ giải ngân & chuyển khoản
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
            <div style={{ fontSize: '12px', color: '#B45309', marginTop: '4px', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}>
              <strong>{summary.pendingCount}</strong> yêu cầu đang chờ Admin chuyển khoản
            </div>
          </div>

          {/* Card 2: Đã giải ngân (Hero Card matching TransactionsView) */}
          <div
            style={{
              background: 'linear-gradient(135deg, #064E3B 0%, #047857 100%)',
              borderRadius: 'var(--radius-sm)',
              padding: '18px 20px',
              color: '#FFFFFF',
              boxShadow: '0 2px 8px rgba(4, 120, 87, 0.15)',
              border: '1px solid #059669',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onClick={() => setStatusFilter(statusFilter === 'COMPLETED' ? 'ALL' : 'COMPLETED')}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '13px', opacity: 0.9, fontWeight: 500 }}>
                Đã giải ngân thành công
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
              <ShieldCheck size={14} /> {summary.completedCount} yêu cầu đã hoàn tất trừ ví
            </div>
          </div>

          {/* Card 3: Từ chối */}
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 'var(--radius-sm)',
              padding: '18px 20px',
              border: statusFilter === 'REJECTED' ? '2px solid #EF4444' : '1px solid var(--color-border)',
              boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onClick={() => setStatusFilter(statusFilter === 'REJECTED' ? 'ALL' : 'REJECTED')}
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
              {summary.rejectedCount} <span style={{ fontSize: '14px', fontWeight: 500, color: 'var(--color-text-muted)' }}>lượt</span>
            </div>
            <div style={{ fontSize: '12px', color: '#991B1B', marginTop: '4px', fontWeight: 500 }}>
              Tổng tiền từ chối: {formatVND(summary.rejectedAmount)}
            </div>
          </div>
        </div>

        {/* ── Enterprise Card: Header with Toolbar & Data Table ── */}
        <div className="card">
          <div className="card-header">
            <div className="card-title-group">
              <h2 className="card-title-text">Danh sách Yêu cầu Rút tiền</h2>
              <span className="count-badge">{filteredItems.length} yêu cầu</span>
            </div>

            <div className="card-toolbar">
              {/* Search input field */}
              <div className="search-input-wrapper">
                <span className="search-icon-left">
                  <Search size={14} />
                </span>
                <input
                  type="text"
                  className="search-input-field"
                  placeholder="Tìm theo mã YC, tài xế, SĐT, STK..."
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
                  Chờ duyệt ({summary.pendingCount})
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
                  Đã giải ngân ({summary.completedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('REJECTED')}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: statusFilter === 'REJECTED' ? '1px solid #EF4444' : '1px solid var(--color-border)',
                    background: statusFilter === 'REJECTED' ? '#FEF2F2' : '#FFFFFF',
                    color: statusFilter === 'REJECTED' ? '#991B1B' : 'var(--color-text-muted)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Từ chối ({summary.rejectedCount})
                </button>
              </div>
            </div>
          </div>

          {/* ── Table Enterprise ── */}
          <div className="table-responsive">
            <table className="table-enterprise">
              <thead>
                <tr>
                  <th style={{ width: '130px' }}>Mã YC / Ngày tạo</th>
                  <th>Tài xế yêu cầu</th>
                  <th>Tài khoản ngân hàng nhận</th>
                  <th style={{ width: '140px' }}>Số tiền rút</th>
                  <th>Nội dung chuyển khoản</th>
                  <th style={{ width: '130px' }}>Trạng thái</th>
                  <th style={{ width: '140px' }}>Xuất file Bulk</th>
                  <th style={{ textAlign: 'right', minWidth: '170px' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {isLoading && items.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--color-text-muted)' }}>
                      <RotateCw size={24} className="spin-anim" style={{ margin: '0 auto 8px' }} />
                      <div>Đang tải dữ liệu yêu cầu rút tiền...</div>
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '40px' }}>
                      <EmptyState
                        title="Không có yêu cầu rút tiền nào"
                        description={
                          searchQuery
                            ? 'Không tìm thấy kết quả phù hợp với từ khoá tìm kiếm.'
                            : 'Hiện tại chưa có yêu cầu rút tiền nào trong danh mục này.'
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => (
                    <tr key={item.id}>
                      {/* Mã YC & Thời gian */}
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{item.requestCode}</div>
                        <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                          {formatDateTime(item.createdAt)}
                        </div>
                      </td>

                      {/* Tài xế */}
                      <td>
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
                            {item.driverAvatar ? (
                              <img src={item.driverAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              item.driverName.charAt(0)
                            )}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{item.driverName}</div>
                            <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>{item.driverPhone || '—'}</div>
                            <div style={{ fontSize: '11px', color: '#059669', marginTop: '1px' }}>
                              Ví: <strong>{formatVND(item.walletBalance)}</strong>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Thông tin ngân hàng nhận */}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {getBankLogo(item.bankName, item.bankBin) ? (
                            <img
                              src={getBankLogo(item.bankName, item.bankBin)!}
                              alt=""
                              style={{ width: '22px', height: '22px', objectFit: 'contain', borderRadius: '4px' }}
                            />
                          ) : (
                            <Building size={14} color="#6366F1" />
                          )}
                          <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>{item.bankName}</span>
                          {item.bankBin && (
                            <span style={{ fontSize: '10px', background: '#EEF2FF', color: '#4F46E5', padding: '1px 5px', borderRadius: '4px', fontWeight: 600 }}>
                              {item.bankBin}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px' }}>
                          <span style={{ fontFamily: 'var(--font-mono, monospace)', fontWeight: 600, fontSize: '13px', color: 'var(--color-text)' }}>
                            {item.bankAccount}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(item.bankAccount, `acc-${item.id}`)}
                            title="Sao chép số tài khoản"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: 'var(--color-text-muted)' }}
                          >
                            {copiedId === `acc-${item.id}` ? <Check size={12} color="#10B981" /> : <Copy size={12} />}
                          </button>
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', textTransform: 'uppercase', marginTop: '1px', fontWeight: 500 }}>
                          {item.accountHolder}
                        </div>
                      </td>

                      {/* Số tiền */}
                      <td>
                        <div style={{ fontWeight: 700, fontSize: '15px', color: '#DC2626' }}>
                          -{formatVND(item.amount)}
                        </div>
                      </td>

                      {/* Nội dung chuyển khoản */}
                      <td style={{ maxWidth: '240px' }}>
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
                            {item.transferContent}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(item.transferContent, `cnt-${item.id}`)}
                            title="Sao chép nội dung chuyển khoản"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: 'var(--color-text-muted)', flexShrink: 0 }}
                          >
                            {copiedId === `cnt-${item.id}` ? <Check size={12} color="#10B981" /> : <Copy size={12} />}
                          </button>
                        </div>
                        {item.transferRef && (
                          <div style={{ fontSize: '11px', color: '#059669', marginTop: '4px' }}>
                            Mã GD: <strong>{item.transferRef}</strong>
                          </div>
                        )}
                      </td>

                      {/* Trạng thái */}
                      <td>
                        {item.status === 'PENDING' && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: 'var(--radius-sm)',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              backgroundColor: '#FFFBEB',
                              color: '#92400E',
                              border: '1px solid #FDE68A',
                            }}
                          >
                            <Clock size={11} />
                            Chờ duyệt
                          </span>
                        )}
                        {item.status === 'COMPLETED' && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: 'var(--radius-sm)',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              backgroundColor: '#ECFDF5',
                              color: '#065F46',
                              border: '1px solid #A7F3D0',
                            }}
                          >
                            <CheckCircle2 size={11} />
                            Đã giải ngân
                          </span>
                        )}
                        {item.status === 'REJECTED' && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: 'var(--radius-sm)',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              backgroundColor: '#FEF2F2',
                              color: '#991B1B',
                              border: '1px solid #FECACA',
                            }}
                            title={item.adminNote || 'Từ chối yêu cầu'}
                          >
                            <XCircle size={11} />
                            Đã từ chối
                          </span>
                        )}
                      </td>

                      {/* Xuất file Bulk */}
                      <td>
                        <BulkExportCell
                          bulkExportedAt={item.bulkExportedAt}
                          formatDateTime={formatDateTime}
                        />
                      </td>

                      {/* Thao tác */}
                      <td style={{ textAlign: 'right' }}>
                        {item.status === 'PENDING' ? (
                          <div style={{ display: 'inline-flex', gap: '6px', justifyContent: 'flex-end' }}>
                            <Button
                              variant="primary"
                              size="sm"
                              icon={<Check size={13} />}
                              onClick={() => openConfirmModal(item)}
                              style={{ backgroundColor: '#059669', borderColor: '#059669', padding: '5px 10px', fontSize: '12px' }}
                            >
                              Xác nhận đã chuyển
                            </Button>
                            <Button
                              variant="danger-outline"
                              size="sm"
                              icon={<X size={13} />}
                              onClick={() => openRejectModal(item)}
                              style={{ padding: '5px 10px', fontSize: '12px' }}
                            >
                              Từ chối
                            </Button>
                          </div>
                        ) : item.status === 'COMPLETED' ? (
                          <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
                            Duyệt lúc: {formatDateTime(item.processedAt)}
                          </span>
                        ) : (
                          <span style={{ fontSize: '11px', color: '#991B1B' }}>
                            {item.adminNote ? `Lý do: ${item.adminNote}` : 'Đã từ chối'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ─── Modal: Xác nhận chuyển khoản & Trừ ví ─── */}
      {confirmModalItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '16px',
          }}
        >
          <div
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 'var(--radius-sm, 8px)',
              maxWidth: '520px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              overflow: 'hidden',
              border: '1px solid var(--color-border)',
            }}
          >
            {/* Header */}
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
                <CheckCircle2 size={18} color="#059669" />
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: 'var(--color-text)' }}>
                  Xác nhận đã giải ngân & Trừ ví tài xế
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModalItem(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '20px' }}>
              <div
                style={{
                  backgroundColor: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  borderRadius: 'var(--radius-sm, 6px)',
                  padding: '12px 16px',
                  marginBottom: '16px',
                }}
              >
                <div style={{ fontSize: '13px', color: '#065F46', lineHeight: 1.5 }}>
                  Admin hãy đảm bảo <strong>đã hoàn tất chuyển khoản</strong> số tiền dưới đây qua ứng dụng ngân hàng / PayOS trước khi xác nhận. Hệ thống sẽ tự động trừ tiền trong ví của tài xế và gửi thông báo tức thì.
                </div>
              </div>

              {/* Thông tin đối soát */}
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
                  <span style={{ color: 'var(--color-text-muted)' }}>Tài xế:</span>
                  <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>
                    {confirmModalItem.driverName} ({confirmModalItem.driverPhone})
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Số dư ví hiện tại:</span>
                  <span style={{ fontWeight: 600, color: '#059669' }}>{formatVND(confirmModalItem.walletBalance)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Ngân hàng thụ hưởng:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {getBankLogo(confirmModalItem.bankName, confirmModalItem.bankBin) && (
                      <img
                        src={getBankLogo(confirmModalItem.bankName, confirmModalItem.bankBin)!}
                        alt=""
                        style={{ width: '20px', height: '20px', objectFit: 'contain' }}
                      />
                    )}
                    <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>{confirmModalItem.bankName}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Số tài khoản:</span>
                  <span style={{ fontWeight: 700, fontFamily: 'var(--font-mono, monospace)', color: 'var(--color-text)' }}>
                    {confirmModalItem.bankAccount}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Tên người thụ hưởng:</span>
                  <span style={{ fontWeight: 600, color: 'var(--color-text)', textTransform: 'uppercase' }}>
                    {confirmModalItem.accountHolder}
                  </span>
                </div>
                <div style={{ height: '1px', backgroundColor: 'var(--color-border)', margin: '4px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: 'var(--color-text)', fontWeight: 600 }}>Số tiền cần chuyển:</span>
                  <span style={{ fontWeight: 700, fontSize: '18px', color: '#DC2626' }}>
                    {formatVND(confirmModalItem.amount)}
                  </span>
                </div>
              </div>

              {/* Input Mã giao dịch ngân hàng */}
              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                  Mã giao dịch ngân hàng / Ref chuyển khoản
                </label>
                <input
                  type="text"
                  value={transferRefInput}
                  onChange={(e) => setTransferRefInput(e.target.value)}
                  placeholder="VD: FT123456789 hoặc mã GD ngân hàng"
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    fontSize: '13px',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-sm, 6px)',
                    outline: 'none',
                  }}
                />
              </div>

              {/* Ghi chú */}
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                  Ghi chú nội bộ (Tùy chọn)
                </label>
                <input
                  type="text"
                  value={adminNoteInput}
                  onChange={(e) => setAdminNoteInput(e.target.value)}
                  placeholder="Ghi chú đối soát của admin..."
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    fontSize: '13px',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-sm, 6px)',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '14px 20px',
                borderTop: '1px solid var(--color-border)',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '8px',
                backgroundColor: '#F8FAFC',
              }}
            >
              <Button variant="secondary" size="sm" onClick={() => setConfirmModalItem(null)}>
                Hủy bỏ
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleConfirmSubmit}
                disabled={isSubmittingConfirm}
                style={{ backgroundColor: '#059669', borderColor: '#059669' }}
              >
                {isSubmittingConfirm ? 'Đang xử lý...' : 'Xác nhận trừ ví & Hoàn tất'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal: Từ chối yêu cầu ─── */}
      {rejectModalItem && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '16px',
          }}
        >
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
            {/* Header */}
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
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: '#991B1B' }}>
                  Từ chối yêu cầu rút tiền
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRejectModalItem(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-text-muted)' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '20px' }}>
              <p style={{ fontSize: '13px', color: 'var(--color-text-muted)', marginTop: 0, marginBottom: '14px' }}>
                Bạn đang từ chối yêu cầu rút <strong>{formatVND(rejectModalItem.amount)}</strong> của tài xế <strong>{rejectModalItem.driverName}</strong>. Số dư trong ví của tài xế sẽ được giữ nguyên.
              </p>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#334155', marginBottom: '6px' }}>
                  Lý do từ chối (Gửi thông báo tới tài xế) *
                </label>
                <textarea
                  rows={3}
                  value={rejectReasonInput}
                  onChange={(e) => setRejectReasonInput(e.target.value)}
                  placeholder="VD: Số tài khoản ngân hàng không chính xác, tên chủ thẻ không trùng khớp..."
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    fontSize: '13px',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-sm, 6px)',
                    outline: 'none',
                    resize: 'vertical',
                  }}
                />
              </div>
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '14px 20px',
                borderTop: '1px solid var(--color-border)',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '8px',
                backgroundColor: '#F8FAFC',
              }}
            >
              <Button variant="secondary" size="sm" onClick={() => setRejectModalItem(null)}>
                Hủy bỏ
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={handleRejectSubmit}
                disabled={isSubmittingReject}
              >
                {isSubmittingReject ? 'Đang gửi...' : 'Xác nhận từ chối'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
