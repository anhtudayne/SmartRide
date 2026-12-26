import React from 'react';
import { Check, CheckCircle2 } from 'lucide-react';
import {
  formatVND,
  type PayoutBaseItem,
  type PayoutSummary,
} from './payout/bankUtils';
import { PayoutAvatarCell, PayoutTransferContentCell } from './payout/PayoutParts';
import { PayoutManagementView, type PayoutViewConfig } from './payout/PayoutManagementView';

export interface WithdrawalItem extends PayoutBaseItem {
  driverId: number;
  driverName: string;
  driverPhone?: string;
  driverAvatar?: string;
  walletBalance: number;
}

export type WithdrawalSummary = PayoutSummary;

export interface WithdrawalsViewProps {
  items: WithdrawalItem[];
  summary: WithdrawalSummary;
  isLoading: boolean;
  onRefresh: () => void;
}

const WITHDRAWALS_CONFIG: PayoutViewConfig<WithdrawalItem> = {
  pageTitle: 'Yêu cầu Rút tiền & Giải ngân',
  pageDescription:
    'Quản lý duyệt yêu cầu rút tiền từ ví tài xế, tự động khấu trừ ví và hỗ trợ xuất file Bulk Transfer chuyển khoản hàng loạt qua ngân hàng.',
  breadcrumbLeaf: 'Rút tiền đối tác',
  refreshIconSize: 13,
  apiBasePath: '/admin/withdrawals',
  getExportParams: (statusFilter) => ({
    status: statusFilter === 'COMPLETED' ? 'COMPLETED' : 'PENDING',
  }),
  exportFallbackFilename: () => 'SmartRide-Bulk-Transfer.csv',
  exportErrorMessage: (err) => 'Không thể xuất file: ' + (err?.message || 'Lỗi server'),
  bulkConfirmEmptyMessage:
    'Không có yêu cầu rút tiền chờ duyệt nào đã xuất file Bulk trong ngày hôm nay.',
  bulkConfirmPrompt: (count, todayYmd) =>
    `Xác nhận đã chuyển khoản thành công và trừ ví cho ${count} yêu cầu rút tiền đã xuất file Bulk trong ngày hôm nay (${todayYmd})?`,
  bulkConfirmErrorMessage: (err) =>
    'Lỗi xác nhận hàng loạt: ' + (err?.response?.data?.message || err?.message),
  kpiPendingTitle: 'Chờ giải ngân & chuyển khoản',
  kpiPendingSubColor: '#B45309',
  kpiCompletedTitle: 'Đã giải ngân thành công',
  kpiCompletedSubSuffix: 'yêu cầu đã hoàn tất trừ ví',
  getCompletedHeroStyle: () => ({
    background: 'linear-gradient(135deg, #064E3B 0%, #047857 100%)',
    boxShadow: '0 2px 8px rgba(4, 120, 87, 0.15)',
    border: '1px solid #059669',
  }),
  tableTitle: 'Danh sách Yêu cầu Rút tiền',
  searchPlaceholder: 'Tìm theo mã YC, tài xế, SĐT, STK...',
  completedTabLabel: 'Đã giải ngân',
  personColumnHeader: 'Tài xế yêu cầu',
  amountColumnHeader: 'Số tiền rút',
  noteColumnHeader: 'Nội dung chuyển khoản',
  loadingText: 'Đang tải dữ liệu yêu cầu rút tiền...',
  emptyTitle: 'Không có yêu cầu rút tiền nào',
  emptyDefaultDescription: 'Hiện tại chưa có yêu cầu rút tiền nào trong danh mục này.',
  matchesSearch: (item, q) =>
    item.requestCode.toLowerCase().includes(q) ||
    item.driverName.toLowerCase().includes(q) ||
    (item.driverPhone || '').toLowerCase().includes(q) ||
    item.bankAccount.toLowerCase().includes(q) ||
    item.bankName.toLowerCase().includes(q) ||
    item.accountHolder.toLowerCase().includes(q) ||
    (item.transferRef || '').toLowerCase().includes(q),
  renderPersonCell: (item) => (
    <PayoutAvatarCell
      avatar={item.driverAvatar}
      name={item.driverName}
      phone={item.driverPhone}
      extraLine={
        <div style={{ fontSize: '11px', color: '#059669', marginTop: '1px' }}>
          Ví: <strong>{formatVND(item.walletBalance)}</strong>
        </div>
      }
    />
  ),
  renderAmountCell: (item) => (
    <div style={{ fontWeight: 700, fontSize: '15px', color: '#DC2626' }}>
      -{formatVND(item.amount)}
    </div>
  ),
  renderTransferNoteCell: (item, copiedId, onCopy) => (
    <PayoutTransferContentCell
      itemId={item.id}
      transferContent={item.transferContent}
      transferRef={item.transferRef}
      copiedId={copiedId}
      onCopy={onCopy}
    />
  ),
  confirmActionIcon: <Check size={13} />,
  confirmActionLabel: 'Xác nhận đã chuyển',
  processedTimePrefix: 'Duyệt lúc:',
  getInitialTransferRef: () => `FT${Date.now().toString().slice(-8)}`,
  getInitialAdminNote: () => '',
  confirmShowSuccessAlert: false,
  confirmErrorMessage: (err) =>
    'Lỗi xác nhận chuyển khoản: ' + (err?.response?.data?.message || err?.message),
  confirmModalMaxWidth: '520px',
  confirmModalHeaderIcon: <CheckCircle2 size={18} color="#059669" />,
  confirmModalHeaderTitle: 'Xác nhận đã giải ngân & Trừ ví tài xế',
  renderConfirmTopBanner: () => (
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
  ),
  confirmPersonLabel: 'Tài xế:',
  getConfirmPersonValue: (item) => `${item.driverName} (${item.driverPhone})`,
  confirmExtraRowLabel: 'Số dư ví hiện tại:',
  renderConfirmExtraRowValue: (item) => (
    <span style={{ fontWeight: 600, color: '#059669' }}>{formatVND(item.walletBalance)}</span>
  ),
  confirmBankLabel: 'Ngân hàng thụ hưởng:',
  confirmAccountHolderLabel: 'Tên người thụ hưởng:',
  confirmAmountLabel: 'Số tiền cần chuyển:',
  confirmAmountColor: '#DC2626',
  confirmShowAccountCopy: false,
  confirmNotePlaceholder: 'Ghi chú đối soát của admin...',
  confirmSubmitLabel: 'Xác nhận trừ ví & Hoàn tất',
  rejectModalTitle: 'Từ chối yêu cầu rút tiền',
  renderRejectDescription: (item) => (
    <>
      Bạn đang từ chối yêu cầu rút <strong>{formatVND(item.amount)}</strong> của tài xế{' '}
      <strong>{item.driverName}</strong>. Số dư trong ví của tài xế sẽ được giữ nguyên.
    </>
  ),
  rejectReasonLabel: 'Lý do từ chối (Gửi thông báo tới tài xế) *',
  rejectReasonPlaceholder:
    'VD: Số tài khoản ngân hàng không chính xác, tên chủ thẻ không trùng khớp...',
  rejectValidationMessage: 'Vui lòng nhập lý do từ chối yêu cầu',
  rejectShowSuccessAlert: false,
  rejectErrorMessage: (err) =>
    'Lỗi từ chối yêu cầu: ' + (err?.response?.data?.message || err?.message),
  rejectSubmittingLabel: 'Đang gửi...',
};

export const WithdrawalsView: React.FC<WithdrawalsViewProps> = (props) => (
  <PayoutManagementView {...props} config={WITHDRAWALS_CONFIG} />
);
