import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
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

export const WithdrawalsView: React.FC = () => {
  const [items, setItems] = useState<WithdrawalItem[]>([]);
  const [summary, setSummary] = useState<WithdrawalSummary>({
    pendingCount: 0,
    pendingAmount: 0,
    completedCount: 0,
    completedAmount: 0,
    rejectedCount: 0,
    rejectedAmount: 0,
  });
  const [isLoading, setIsLoading] = useState(false);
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

  const loadWithdrawals = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/admin/withdrawals', {
        params: {
          search: searchQuery || undefined,
          status: statusFilter !== 'ALL' ? statusFilter : undefined,
        },
      });
      if (res.data) {
        setItems(res.data.items || []);
        if (res.data.summary) {
          setSummary(res.data.summary);
        }
      }
    } catch (err) {
      console.error('Failed to load withdrawals:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadWithdrawals();
  }, [statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadWithdrawals();
  };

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
      }
    } catch (err: any) {
      alert('Không thể xuất file: ' + (err?.message || 'Lỗi server'));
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
      loadWithdrawals();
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
      loadWithdrawals();
    } catch (err: any) {
      alert('Lỗi từ chối yêu cầu: ' + (err?.response?.data?.message || err?.message));
    } finally {
      setIsSubmittingReject(false);
    }
  };

  return (
    <div className="view-container">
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
              icon={<RotateCw size={14} className={isLoading ? 'spin-anim' : ''} />}
              onClick={loadWithdrawals}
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
          </div>
        }
      />

      <div className="content-body">
        {/* KPI Summary Cards */}
        <div className="stats-grid" style={{ marginBottom: '24px' }}>
          {/* Card 1: Chờ xử lý */}
          <div
            className="kpi-card"
            style={{
              borderLeft: '4px solid #F59E0B',
              backgroundColor: '#FFFDF5',
              cursor: 'pointer',
            }}
            onClick={() => setStatusFilter('PENDING')}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span className="kpi-label" style={{ color: '#B45309' }}>
                  Chờ giải ngân & chuyển khoản
                </span>
                <div className="kpi-value" style={{ color: '#92400E', marginTop: '6px' }}>
                  {formatVND(summary.pendingAmount)}
                </div>
              </div>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  backgroundColor: '#FEF3C7',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#D97706',
                }}
              >
                <Clock size={18} />
              </div>
            </div>
            <div style={{ fontSize: '12px', color: '#B45309', marginTop: '10px', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <strong>{summary.pendingCount}</strong> yêu cầu đang chờ Admin chuyển khoản
            </div>
          </div>

          {/* Card 2: Đã giải ngân */}
          <div
            className="kpi-card"
            style={{
              borderLeft: '4px solid #10B981',
              backgroundColor: '#F0FDF4',
              cursor: 'pointer',
            }}
            onClick={() => setStatusFilter('COMPLETED')}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span className="kpi-label" style={{ color: '#047857' }}>
                  Đã giải ngân thành công
                </span>
                <div className="kpi-value" style={{ color: '#065F46', marginTop: '6px' }}>
                  {formatVND(summary.completedAmount)}
                </div>
              </div>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  backgroundColor: '#D1FAE5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#059669',
                }}
              >
                <CheckCircle2 size={18} />
              </div>
            </div>
            <div style={{ fontSize: '12px', color: '#047857', marginTop: '10px' }}>
              <strong>{summary.completedCount}</strong> yêu cầu đã hoàn tất trừ ví
            </div>
          </div>

          {/* Card 3: Từ chối */}
          <div
            className="kpi-card"
            style={{
              borderLeft: '4px solid #64748B',
              backgroundColor: '#F8FAFC',
              cursor: 'pointer',
            }}
            onClick={() => setStatusFilter('REJECTED')}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span className="kpi-label" style={{ color: '#475569' }}>
                  Yêu cầu bị từ chối
                </span>
                <div className="kpi-value" style={{ color: '#334155', marginTop: '6px' }}>
                  {summary.rejectedCount} <span style={{ fontSize: '15px', fontWeight: 500 }}>lượt</span>
                </div>
              </div>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  backgroundColor: '#E2E8F0',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#64748B',
                }}
              >
                <XCircle size={18} />
              </div>
            </div>
            <div style={{ fontSize: '12px', color: '#64748B', marginTop: '10px' }}>
              Tổng tiền từ chối: {formatVND(summary.rejectedAmount)}
            </div>
          </div>
        </div>

        {/* Card Data Table */}
        <div className="card" style={{ padding: '0', overflow: 'hidden' }}>
          {/* Toolbar */}
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '16px 20px',
              borderBottom: '1px solid #E2E8F0',
              gap: '12px',
              backgroundColor: '#FFFFFF',
            }}
          >
            {/* Filter Tabs */}
            <div style={{ display: 'flex', gap: '6px', background: '#F1F5F9', padding: '4px', borderRadius: '8px' }}>
              {[
                { id: 'ALL', label: 'Tất cả' },
                { id: 'PENDING', label: `Chờ duyệt (${summary.pendingCount})` },
                { id: 'COMPLETED', label: `Đã giải ngân (${summary.completedCount})` },
                { id: 'REJECTED', label: `Từ chối (${summary.rejectedCount})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id as any)}
                  style={{
                    border: 'none',
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontSize: '13px',
                    fontWeight: statusFilter === tab.id ? 600 : 500,
                    backgroundColor: statusFilter === tab.id ? '#FFFFFF' : 'transparent',
                    color: statusFilter === tab.id ? '#0F172A' : '#64748B',
                    boxShadow: statusFilter === tab.id ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search */}
            <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '8px', minWidth: '320px' }}>
              <div style={{ position: 'relative', flex: 1 }}>
                <Search
                  size={15}
                  style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8' }}
                />
                <input
                  type="text"
                  placeholder="Tìm theo mã YC, tài xế, SĐT, STK..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '7px 12px 7px 32px',
                    fontSize: '13px',
                    border: '1px solid #CBD5E1',
                    borderRadius: '6px',
                    outline: 'none',
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      loadWithdrawals();
                    }}
                    style={{
                      position: 'absolute',
                      right: '8px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#94A3B8',
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              <Button type="submit" variant="secondary" size="sm">
                Tìm
              </Button>
            </form>
          </div>

          {/* Table */}
          <div style={{ overflowX: 'auto' }}>
            <table className="enterprise-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#F8FAFC', borderBottom: '1px solid #E2E8F0', textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: 600, color: '#475569' }}>MÃ YC / NGÀY TẠO</th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: 600, color: '#475569' }}>TÀI XẾ YÊU CẦU</th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: 600, color: '#475569' }}>TÀI KHOẢN NGÂN HÀNG NHẬN</th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: 600, color: '#475569' }}>SỐ TIỀN RÚT</th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: 600, color: '#475569' }}>NỘI DUNG CHUYỂN KHOẢN</th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: 600, color: '#475569' }}>TRẠNG THÁI</th>
                  <th style={{ padding: '12px 16px', fontSize: '12px', fontWeight: 600, color: '#475569', textAlign: 'right' }}>THAO TÁC</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: '#64748B' }}>
                      <RotateCw size={24} className="spin-anim" style={{ margin: '0 auto 8px' }} />
                      <div>Đang tải dữ liệu yêu cầu rút tiền...</div>
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '40px' }}>
                      <EmptyState
                        title="Không có yêu cầu rút tiền nào"
                        description={
                          searchQuery
                            ? 'Không tìm thấy kết quả phù hợp với từ khoá tìm kiếm.'
                            : 'Hiện tại chưa có yêu cầu rút tiền nào từ các đối tác tài xế.'
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  items.map((item) => (
                    <tr
                      key={item.id}
                      style={{
                        borderBottom: '1px solid #F1F5F9',
                        transition: 'background-color 0.15s ease',
                      }}
                      className="hover-row"
                    >
                      {/* Mã YC & Thời gian */}
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                        <div style={{ fontWeight: 600, fontSize: '13px', color: '#0F172A' }}>{item.requestCode}</div>
                        <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>{formatDateTime(item.createdAt)}</div>
                      </td>

                      {/* Tài xế */}
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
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
                            }}
                          >
                            {item.driverAvatar ? (
                              <img src={item.driverAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            ) : (
                              item.driverName.charAt(0)
                            )}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '13px', color: '#0F172A' }}>{item.driverName}</div>
                            <div style={{ fontSize: '12px', color: '#64748B' }}>{item.driverPhone || '—'}</div>
                            <div style={{ fontSize: '11px', color: '#059669', marginTop: '1px' }}>
                              Ví: <strong>{formatVND(item.walletBalance)}</strong>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Thông tin ngân hàng */}
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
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
                          <span style={{ fontWeight: 600, fontSize: '13px', color: '#1E293B' }}>{item.bankName}</span>
                          {item.bankBin && (
                            <span style={{ fontSize: '10px', background: '#EEF2FF', color: '#4F46E5', padding: '1px 5px', borderRadius: '4px' }}>
                              {item.bankBin}
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '3px' }}>
                          <span style={{ fontFamily: 'monospace', fontWeight: 600, fontSize: '13px', color: '#0F172A' }}>
                            {item.bankAccount}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(item.bankAccount, `acc-${item.id}`)}
                            title="Sao chép số tài khoản"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748B' }}
                          >
                            {copiedId === `acc-${item.id}` ? <Check size={12} color="#10B981" /> : <Copy size={12} />}
                          </button>
                        </div>
                        <div style={{ fontSize: '11px', color: '#64748B', textTransform: 'uppercase', marginTop: '2px' }}>
                          {item.accountHolder}
                        </div>
                      </td>

                      {/* Số tiền */}
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                        <div style={{ fontWeight: 700, fontSize: '15px', color: '#DC2626' }}>
                          -{formatVND(item.amount)}
                        </div>
                      </td>

                      {/* Nội dung chuyển khoản */}
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle', maxWidth: '220px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            style={{
                              fontFamily: 'monospace',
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
                            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px', color: '#64748B', flexShrink: 0 }}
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
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle' }}>
                        {item.status === 'PENDING' && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '4px 10px',
                              borderRadius: '12px',
                              fontSize: '12px',
                              fontWeight: 600,
                              backgroundColor: '#FEF3C7',
                              color: '#B45309',
                            }}
                          >
                            <Clock size={12} />
                            Chờ duyệt
                          </span>
                        )}
                        {item.status === 'COMPLETED' && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '4px 10px',
                              borderRadius: '12px',
                              fontSize: '12px',
                              fontWeight: 600,
                              backgroundColor: '#D1FAE5',
                              color: '#065F46',
                            }}
                          >
                            <CheckCircle2 size={12} />
                            Đã giải ngân
                          </span>
                        )}
                        {item.status === 'REJECTED' && (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '4px 10px',
                              borderRadius: '12px',
                              fontSize: '12px',
                              fontWeight: 600,
                              backgroundColor: '#FEE2E2',
                              color: '#991B1B',
                            }}
                            title={item.adminNote || 'Từ chối yêu cầu'}
                          >
                            <XCircle size={12} />
                            Đã từ chối
                          </span>
                        )}
                      </td>

                      {/* Thao tác */}
                      <td style={{ padding: '14px 16px', verticalAlign: 'middle', textAlign: 'right' }}>
                        {item.status === 'PENDING' ? (
                          <div style={{ display: 'inline-flex', gap: '6px', justifyContent: 'flex-end' }}>
                            <Button
                              variant="primary"
                              size="sm"
                              icon={<Check size={14} />}
                              onClick={() => openConfirmModal(item)}
                              style={{ backgroundColor: '#059669', borderColor: '#059669', padding: '6px 12px' }}
                            >
                              Xác nhận đã chuyển
                            </Button>
                            <Button
                              variant="danger-outline"
                              size="sm"
                              icon={<X size={14} />}
                              onClick={() => openRejectModal(item)}
                              style={{ color: '#DC2626', borderColor: '#FECACA' }}
                            >
                              Từ chối
                            </Button>
                          </div>
                        ) : item.status === 'COMPLETED' ? (
                          <span style={{ fontSize: '11px', color: '#64748B' }}>
                            Duyệt lúc {formatDateTime(item.processedAt)}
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
              borderRadius: '12px',
              maxWidth: '520px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #E2E8F0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#F8FAFC',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={18} color="#059669" />
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#0F172A' }}>
                  Xác nhận đã giải ngân & Trừ ví tài xế
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModalItem(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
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
                  borderRadius: '8px',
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
                  borderRadius: '8px',
                  padding: '14px',
                  marginBottom: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  fontSize: '13px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748B' }}>Tài xế:</span>
                  <span style={{ fontWeight: 600, color: '#0F172A' }}>{confirmModalItem.driverName} ({confirmModalItem.driverPhone})</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748B' }}>Số dư ví hiện tại:</span>
                  <span style={{ fontWeight: 600, color: '#059669' }}>{formatVND(confirmModalItem.walletBalance)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#64748B' }}>Ngân hàng thụ hưởng:</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {getBankLogo(confirmModalItem.bankName, confirmModalItem.bankBin) && (
                      <img
                        src={getBankLogo(confirmModalItem.bankName, confirmModalItem.bankBin)!}
                        alt=""
                        style={{ width: '20px', height: '20px', objectFit: 'contain' }}
                      />
                    )}
                    <span style={{ fontWeight: 600, color: '#0F172A' }}>{confirmModalItem.bankName}</span>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748B' }}>Số tài khoản:</span>
                  <span style={{ fontWeight: 700, fontFamily: 'monospace', color: '#0F172A' }}>{confirmModalItem.bankAccount}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#64748B' }}>Tên người thụ hưởng:</span>
                  <span style={{ fontWeight: 600, color: '#0F172A', textTransform: 'uppercase' }}>{confirmModalItem.accountHolder}</span>
                </div>
                <div style={{ height: '1px', backgroundColor: '#E2E8F0', margin: '4px 0' }} />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#0F172A', fontWeight: 600 }}>Số tiền cần chuyển:</span>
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
                    border: '1px solid #CBD5E1',
                    borderRadius: '6px',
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
                    border: '1px solid #CBD5E1',
                    borderRadius: '6px',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '14px 20px',
                borderTop: '1px solid #E2E8F0',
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
              borderRadius: '12px',
              maxWidth: '460px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '16px 20px',
                borderBottom: '1px solid #E2E8F0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: '#FEF2F2',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={18} color="#DC2626" />
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 600, color: '#991B1B' }}>
                  Từ chối yêu cầu rút tiền
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRejectModalItem(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748B' }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '20px' }}>
              <p style={{ fontSize: '13px', color: '#475569', marginTop: 0, marginBottom: '14px' }}>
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
                    border: '1px solid #CBD5E1',
                    borderRadius: '6px',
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
                borderTop: '1px solid #E2E8F0',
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
    </div>
  );
};
