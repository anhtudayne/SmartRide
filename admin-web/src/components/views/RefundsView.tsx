import React from 'react';
import { QrCode, ArrowDownLeft } from 'lucide-react';
import {
  formatVND,
  getBankQrId,
  type PayoutBaseItem,
  type PayoutSummary,
} from './payout/bankUtils';
import { PayoutAvatarCell, PayoutTransferContentCell } from './payout/PayoutParts';
import { PayoutManagementView, type PayoutViewConfig } from './payout/PayoutManagementView';

export interface RefundItem extends PayoutBaseItem {
  bookingId: number;
  bookingCode: string;
  passengerId: number;
  passengerName: string;
  passengerPhone?: string;
  passengerAvatar?: string;
  reason?: string;
  tripRoute?: string;
  departureTime?: string;
}

export type RefundSummary = PayoutSummary;

export interface RefundsViewProps {
  items: RefundItem[];
  summary: RefundSummary;
  isLoading: boolean;
  onRefresh: () => void;
}

const REFUNDS_CONFIG: PayoutViewConfig<RefundItem> = {
  pageTitle: 'Yêu cầu Hoàn tiền Khách hàng',
  pageDescription:
    'Quản lý duyệt yêu cầu hoàn tiền khi khách huỷ vé trước 24 giờ, hỗ trợ chuyển khoản VietQR và xuất file Bulk Transfer.',
  breadcrumbLeaf: 'Hoàn tiền Khách hàng',
  refreshIconSize: 14,
  apiBasePath: '/admin/refunds',
  getExportParams: (statusFilter) => ({
    status: statusFilter === 'ALL' ? undefined : statusFilter,
  }),
  exportFallbackFilename: () => `SmartRide-Bulk-Refunds-${Date.now()}.csv`,
  exportEmptyMessage: 'Không có dữ liệu hoàn tiền để xuất file.',
  exportErrorMessage: (err) =>
    err?.response?.data?.message || 'Có lỗi xảy ra khi xuất file danh sách hoàn tiền',
  bulkConfirmEmptyMessage:
    'Không có yêu cầu hoàn tiền chờ duyệt nào đã xuất file Bulk trong ngày hôm nay.',
  bulkConfirmPrompt: (count, todayYmd) =>
    `Xác nhận đã chuyển khoản hoàn tiền thành công cho ${count} yêu cầu đã xuất file Bulk trong ngày hôm nay (${todayYmd})?`,
  bulkConfirmErrorMessage: (err) =>
    err?.response?.data?.message || 'Có lỗi xảy ra khi xác nhận hoàn tiền hàng loạt',
  kpiPendingTitle: 'Chờ hoàn tiền & chuyển khoản',
  kpiPendingSubColor: 'var(--color-text-muted)',
  kpiCompletedTitle: 'Đã hoàn tiền thành công',
  kpiCompletedSubSuffix: 'yêu cầu đã hoàn tất chuyển khoản',
  getCompletedHeroStyle: (statusFilter) => ({
    backgroundColor: '#006644',
    boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
    border: statusFilter === 'COMPLETED' ? '2px solid #34D399' : '1px solid transparent',
  }),
  tableTitle: 'Danh sách Yêu cầu Hoàn tiền',
  searchPlaceholder: 'Tìm theo mã YC, mã vé, khách hàng, SĐT, STK...',
  completedTabLabel: 'Đã hoàn tiền',
  personColumnHeader: 'Khách hàng & Vé',
  amountColumnHeader: 'Số tiền hoàn',
  noteColumnHeader: 'Lý do huỷ vé',
  loadingText: 'Đang tải dữ liệu yêu cầu hoàn tiền...',
  emptyTitle: 'Không có yêu cầu hoàn tiền nào',
  emptyDefaultDescription: 'Hiện tại chưa có yêu cầu hoàn tiền nào trong danh mục này.',
  matchesSearch: (item, q) =>
    item.requestCode.toLowerCase().includes(q) ||
    item.bookingCode.toLowerCase().includes(q) ||
    item.passengerName.toLowerCase().includes(q) ||
    (item.passengerPhone || '').toLowerCase().includes(q) ||
    item.bankAccount.toLowerCase().includes(q) ||
    item.bankName.toLowerCase().includes(q) ||
    item.accountHolder.toLowerCase().includes(q) ||
    (item.transferRef || '').toLowerCase().includes(q) ||
    (item.reason || '').toLowerCase().includes(q),
  renderPersonCell: (item) => (
    <PayoutAvatarCell
      avatar={item.passengerAvatar}
      name={item.passengerName}
      phone={item.passengerPhone}
      extraLine={
        <div style={{ fontSize: '11px', color: '#0284C7', marginTop: '1px' }}>
          Vé: <strong>#{item.bookingCode}</strong>
        </div>
      }
    />
  ),
  renderAmountCell: (item) => (
    <>
      <div style={{ fontWeight: 700, fontSize: '15px', color: '#059669' }}>
        {formatVND(item.amount)}
      </div>
      <span
        style={{
          fontSize: '11px',
          color: '#16A34A',
          background: '#DCFCE7',
          padding: '1px 6px',
          borderRadius: '4px',
          fontWeight: 600,
        }}
      >
        Hoàn 100%
      </span>
    </>
  ),
  renderTransferNoteCell: (item, copiedId, onCopy) => (
    <PayoutTransferContentCell
      itemId={item.id}
      transferContent={item.transferContent}
      transferRef={item.transferRef}
      topReason={item.reason || 'Huỷ trước 24h'}
      copiedId={copiedId}
      onCopy={onCopy}
    />
  ),
  confirmActionIcon: <QrCode size={13} />,
  confirmActionLabel: 'Chuyển khoản QR',
  processedTimePrefix: 'Hoàn lúc:',
  getInitialTransferRef: (item) => `RF-REF-${item.id}-${Date.now().toString().slice(-4)}`,
  getInitialAdminNote: () => 'Admin xác nhận chuyển khoản hoàn tiền thành công',
  confirmShowSuccessAlert: true,
  confirmSuccessFallback: 'Đã xác nhận hoàn tiền thành công!',
  confirmErrorMessage: (err) =>
    err?.response?.data?.message || 'Có lỗi xảy ra khi xác nhận hoàn tiền',
  confirmModalMaxWidth: '560px',
  confirmModalHeaderIcon: <ArrowDownLeft size={18} color="#059669" />,
  confirmModalHeaderTitle: 'Xác nhận hoàn tiền cho hành khách',
  renderConfirmTopBanner: (item) => (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        backgroundColor: '#F8FAFC',
        borderRadius: 'var(--radius-sm, 6px)',
        border: '1px solid var(--color-border)',
        padding: '16px',
        marginBottom: '16px',
      }}
    >
      <div style={{ fontSize: '12px', fontWeight: 600, color: '#475569', marginBottom: '8px' }}>
        Quét mã VietQR bằng App Ngân hàng để chuyển khoản ngay
      </div>
      <img
        src={`https://img.vietqr.io/image/${getBankQrId(item.bankName, item.bankBin)}-${item.bankAccount}-compact2.png?amount=${item.amount}&addInfo=${encodeURIComponent(item.transferContent)}&accountName=${encodeURIComponent(item.accountHolder)}`}
        alt="VietQR Transfer"
        style={{
          width: '220px',
          height: '220px',
          objectFit: 'contain',
          borderRadius: '8px',
          border: '1px solid #E2E8F0',
          backgroundColor: '#FFFFFF',
        }}
        onError={(e) => {
          (e.target as HTMLElement).style.display = 'none';
        }}
      />
      <div style={{ fontSize: '11px', color: '#64748B', marginTop: '6px' }}>
        Mã QR tự động điền STK, số tiền {formatVND(item.amount)} và nội dung
      </div>
    </div>
  ),
  confirmPersonLabel: 'Hành khách:',
  getConfirmPersonValue: (item) => `${item.passengerName} (${item.passengerPhone || '—'})`,
  confirmExtraRowLabel: 'Vé huỷ:',
  renderConfirmExtraRowValue: (item) => (
    <span style={{ fontWeight: 600, color: '#0284C7' }}>#{item.bookingCode}</span>
  ),
  confirmBankLabel: 'Ngân hàng nhận:',
  confirmAccountHolderLabel: 'Tên chủ tài khoản:',
  confirmAmountLabel: 'Số tiền hoàn trả:',
  confirmAmountColor: '#059669',
  confirmShowAccountCopy: true,
  confirmNotePlaceholder: 'Ghi chú đối soát hoàn tiền của admin...',
  confirmSubmitLabel: 'Xác nhận đã chuyển khoản',
  rejectModalTitle: 'Từ chối yêu cầu hoàn tiền',
  renderRejectDescription: (item) => (
    <>
      Bạn đang từ chối yêu cầu hoàn <strong>{formatVND(item.amount)}</strong> cho vé{' '}
      <strong>#{item.bookingCode}</strong> của hành khách <strong>{item.passengerName}</strong>.
    </>
  ),
  rejectReasonLabel: 'Lý do từ chối (Gửi thông báo tới hành khách) *',
  rejectReasonPlaceholder:
    'VD: Thông tin số tài khoản không hợp lệ, không liên hệ được khách hàng...',
  rejectValidationMessage: 'Vui lòng nhập lý do từ chối yêu cầu hoàn tiền',
  rejectShowSuccessAlert: true,
  rejectSuccessFallback: 'Đã từ chối yêu cầu hoàn tiền',
  rejectErrorMessage: (err) =>
    err?.response?.data?.message || 'Có lỗi xảy ra khi từ chối yêu cầu',
  rejectSubmittingLabel: 'Đang xử lý...',
};

export const RefundsView: React.FC<RefundsViewProps> = (props) => (
  <PayoutManagementView {...props} config={REFUNDS_CONFIG} />
);
