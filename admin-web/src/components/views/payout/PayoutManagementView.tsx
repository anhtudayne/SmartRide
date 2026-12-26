import React, { useState } from 'react';
import { RotateCw, Search, X, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { PageHeader } from '../../ui/PageHeader';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { BulkExportCell, getTodayLocalYmd, isSameLocalYmd } from '../../ui/BulkExportCell';
import { api } from '../../../api';
import {
  downloadCsvContent,
  formatDateTime,
  type PayoutBaseItem,
  type PayoutSummary,
  type StatusFilter,
} from './bankUtils';
import {
  PayoutBankCell,
  PayoutKpiCards,
  PayoutStatusBadge,
  PayoutStatusFilterTabs,
} from './PayoutParts';
import { PayoutConfirmModal, PayoutRejectModal } from './PayoutModals';

export interface PayoutViewConfig<T extends PayoutBaseItem> {
  pageTitle: string;
  pageDescription: string;
  breadcrumbLeaf: string;
  refreshIconSize?: number;
  apiBasePath: string;
  getExportParams: (statusFilter: StatusFilter) => Record<string, string | undefined>;
  exportFallbackFilename: () => string;
  exportEmptyMessage?: string;
  exportErrorMessage: (err: any) => string;
  bulkConfirmEmptyMessage: string;
  bulkConfirmPrompt: (count: number, todayYmd: string) => string;
  bulkConfirmErrorMessage: (err: any) => string;
  kpiPendingTitle: string;
  kpiPendingSubColor?: string;
  kpiCompletedTitle: string;
  kpiCompletedSubSuffix: string;
  getCompletedHeroStyle: (statusFilter: StatusFilter) => React.CSSProperties;
  tableTitle: string;
  searchPlaceholder: string;
  completedTabLabel: string;
  personColumnHeader: string;
  amountColumnHeader: string;
  noteColumnHeader: string;
  loadingText: string;
  emptyTitle: string;
  emptyDefaultDescription: string;
  matchesSearch: (item: T, query: string) => boolean;
  renderPersonCell: (item: T) => React.ReactNode;
  renderAmountCell: (item: T) => React.ReactNode;
  renderTransferNoteCell: (
    item: T,
    copiedId: string | null,
    onCopy: (text: string, id: string) => void,
  ) => React.ReactNode;
  confirmActionIcon: React.ReactNode;
  confirmActionLabel: string;
  processedTimePrefix: string;
  getInitialTransferRef: (item: T) => string;
  getInitialAdminNote: () => string;
  confirmShowSuccessAlert?: boolean;
  confirmSuccessFallback?: string;
  confirmErrorMessage: (err: any) => string;
  confirmModalMaxWidth: string;
  confirmModalHeaderIcon: React.ReactNode;
  confirmModalHeaderTitle: string;
  renderConfirmTopBanner: (item: T) => React.ReactNode;
  confirmPersonLabel: string;
  getConfirmPersonValue: (item: T) => string;
  confirmExtraRowLabel: string;
  renderConfirmExtraRowValue: (item: T) => React.ReactNode;
  confirmBankLabel: string;
  confirmAccountHolderLabel: string;
  confirmAmountLabel: string;
  confirmAmountColor: string;
  confirmShowAccountCopy?: boolean;
  confirmNotePlaceholder: string;
  confirmSubmitLabel: string;
  rejectModalTitle: string;
  renderRejectDescription: (item: T) => React.ReactNode;
  rejectReasonLabel: string;
  rejectReasonPlaceholder: string;
  rejectValidationMessage: string;
  rejectShowSuccessAlert?: boolean;
  rejectSuccessFallback?: string;
  rejectErrorMessage: (err: any) => string;
  rejectSubmittingLabel: string;
}

export interface PayoutManagementViewProps<T extends PayoutBaseItem> {
  items: T[];
  summary: PayoutSummary;
  isLoading: boolean;
  onRefresh: () => void;
  config: PayoutViewConfig<T>;
}

export function PayoutManagementView<T extends PayoutBaseItem>({
  items,
  summary,
  isLoading,
  onRefresh,
  config,
}: Readonly<PayoutManagementViewProps<T>>) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const [confirmModalItem, setConfirmModalItem] = useState<T | null>(null);
  const [transferRefInput, setTransferRefInput] = useState('');
  const [adminNoteInput, setAdminNoteInput] = useState('');
  const [isSubmittingConfirm, setIsSubmittingConfirm] = useState(false);

  const [rejectModalItem, setRejectModalItem] = useState<T | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [isSubmittingReject, setIsSubmittingReject] = useState(false);
  const [isBulkConfirming, setIsBulkConfirming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const todayYmd = getTodayLocalYmd();
  const todayExportedPendingCount = items.filter(
    (item) => item.status === 'PENDING' && isSameLocalYmd(item.bulkExportedAt, todayYmd),
  ).length;

  const copyToClipboard = (text: string, id: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredItems = items.filter((item) => {
    if (statusFilter !== 'ALL' && item.status !== statusFilter) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return config.matchesSearch(item, q);
  });

  const handleExportBulk = async () => {
    try {
      const res = await api.get(`${config.apiBasePath}/export-bulk`, {
        params: config.getExportParams(statusFilter),
      });
      const data = res.data;
      if (!data?.csv) {
        if (config.exportEmptyMessage) alert(config.exportEmptyMessage);
        return;
      }
      downloadCsvContent(data.csv, data.filename || config.exportFallbackFilename());
      onRefresh();
    } catch (err: any) {
      alert(config.exportErrorMessage(err));
    }
  };

  const handleConfirmBulkExported = async () => {
    if (todayExportedPendingCount === 0) {
      alert(config.bulkConfirmEmptyMessage);
      return;
    }
    const ok = window.confirm(config.bulkConfirmPrompt(todayExportedPendingCount, todayYmd));
    if (!ok) return;

    setIsBulkConfirming(true);
    try {
      const res = await api.post(`${config.apiBasePath}/confirm-bulk-exported`, {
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
      alert(config.bulkConfirmErrorMessage(err));
    } finally {
      setIsBulkConfirming(false);
    }
  };

  const openConfirmModal = (item: T) => {
    setConfirmModalItem(item);
    setTransferRefInput(config.getInitialTransferRef(item));
    setAdminNoteInput(config.getInitialAdminNote());
  };

  const handleConfirmSubmit = async () => {
    if (!confirmModalItem) return;
    setIsSubmittingConfirm(true);
    try {
      const res = await api.post(`${config.apiBasePath}/${confirmModalItem.id}/confirm`, {
        transferRef: transferRefInput.trim(),
        note: adminNoteInput.trim(),
      });
      if (config.confirmShowSuccessAlert) {
        alert(res.data?.message || config.confirmSuccessFallback || 'Đã xác nhận thành công!');
      }
      setConfirmModalItem(null);
      onRefresh();
    } catch (err: any) {
      alert(config.confirmErrorMessage(err));
    } finally {
      setIsSubmittingConfirm(false);
    }
  };

  const openRejectModal = (item: T) => {
    setRejectModalItem(item);
    setRejectReasonInput('');
  };

  const handleRejectSubmit = async () => {
    if (!rejectModalItem) return;
    if (!rejectReasonInput.trim()) {
      alert(config.rejectValidationMessage);
      return;
    }
    setIsSubmittingReject(true);
    try {
      const res = await api.post(`${config.apiBasePath}/${rejectModalItem.id}/reject`, {
        reason: rejectReasonInput.trim(),
      });
      if (config.rejectShowSuccessAlert) {
        alert(res.data?.message || config.rejectSuccessFallback || 'Đã từ chối yêu cầu');
      }
      setRejectModalItem(null);
      onRefresh();
    } catch (err: any) {
      alert(config.rejectErrorMessage(err));
    } finally {
      setIsSubmittingReject(false);
    }
  };

  const renderActionCell = (item: T) => {
    if (item.status === 'PENDING') {
      return (
        <div style={{ display: 'inline-flex', gap: '6px', justifyContent: 'flex-end' }}>
          <Button
            variant="primary"
            size="sm"
            icon={config.confirmActionIcon}
            onClick={() => openConfirmModal(item)}
            style={{
              backgroundColor: '#059669',
              borderColor: '#059669',
              padding: '5px 10px',
              fontSize: '12px',
            }}
          >
            {config.confirmActionLabel}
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
      );
    }
    if (item.status === 'COMPLETED') {
      return (
        <span style={{ fontSize: '11px', color: 'var(--color-text-muted)' }}>
          {config.processedTimePrefix} {formatDateTime(item.processedAt)}
        </span>
      );
    }
    return (
      <span style={{ fontSize: '11px', color: '#991B1B' }}>
        {item.adminNote ? `Lý do: ${item.adminNote}` : 'Đã từ chối'}
      </span>
    );
  };

  const renderTableBody = () => {
    if (isLoading && items.length === 0) {
      return (
        <tr>
          <td colSpan={8} style={{ textAlign: 'center', padding: '40px', color: 'var(--color-text-muted)' }}>
            <RotateCw size={24} className="spin-anim" style={{ margin: '0 auto 8px' }} />
            <div>{config.loadingText}</div>
          </td>
        </tr>
      );
    }
    if (filteredItems.length === 0) {
      return (
        <tr>
          <td colSpan={8} style={{ padding: '40px' }}>
            <EmptyState
              title={config.emptyTitle}
              description={
                searchQuery
                  ? 'Không tìm thấy kết quả phù hợp với từ khoá tìm kiếm.'
                  : config.emptyDefaultDescription
              }
            />
          </td>
        </tr>
      );
    }
    return filteredItems.map((item) => (
      <tr key={item.id}>
        <td>
          <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{item.requestCode}</div>
          <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
            {formatDateTime(item.createdAt)}
          </div>
        </td>
        <td>{config.renderPersonCell(item)}</td>
        <td>
          <PayoutBankCell
            itemId={item.id}
            bankName={item.bankName}
            bankBin={item.bankBin}
            bankAccount={item.bankAccount}
            accountHolder={item.accountHolder}
            copiedId={copiedId}
            onCopy={copyToClipboard}
          />
        </td>
        <td>{config.renderAmountCell(item)}</td>
        <td style={{ maxWidth: '240px' }}>
          {config.renderTransferNoteCell(item, copiedId, copyToClipboard)}
        </td>
        <td>
          <PayoutStatusBadge
            status={item.status}
            completedLabel={config.completedTabLabel}
            adminNote={item.adminNote}
          />
        </td>
        <td>
          <BulkExportCell bulkExportedAt={item.bulkExportedAt} formatDateTime={formatDateTime} />
        </td>
        <td style={{ textAlign: 'right' }}>{renderActionCell(item)}</td>
      </tr>
    ));
  };

  return (
    <div>
      <PageHeader
        title={config.pageTitle}
        description={config.pageDescription}
        breadcrumbs={[{ label: 'Tài chính' }, { label: config.breadcrumbLeaf }]}
        actions={
          <div style={{ display: 'flex', gap: '8px' }}>
            <Button
              variant="secondary"
              size="sm"
              icon={
                <RotateCw
                  size={config.refreshIconSize ?? 13}
                  className={isLoading ? 'spin-anim' : ''}
                />
              }
              onClick={onRefresh}
              disabled={isLoading}
            >
              Làm mới
            </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<FileSpreadsheet size={14} />}
              onClick={handleExportBulk}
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
        <PayoutKpiCards
          summary={summary}
          statusFilter={statusFilter}
          onSelectStatus={setStatusFilter}
          pendingTitle={config.kpiPendingTitle}
          pendingSubColor={config.kpiPendingSubColor}
          completedTitle={config.kpiCompletedTitle}
          completedSubSuffix={config.kpiCompletedSubSuffix}
          completedHeroStyle={config.getCompletedHeroStyle(statusFilter)}
        />

        <div className="card">
          <div className="card-header">
            <div className="card-title-group">
              <h2 className="card-title-text">{config.tableTitle}</h2>
              <span className="count-badge">{filteredItems.length} yêu cầu</span>
            </div>

            <div className="card-toolbar">
              <div className="search-input-wrapper">
                <span className="search-icon-left">
                  <Search size={14} />
                </span>
                <input
                  type="text"
                  className="search-input-field"
                  placeholder={config.searchPlaceholder}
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

              <PayoutStatusFilterTabs
                statusFilter={statusFilter}
                onChange={setStatusFilter}
                totalCount={items.length}
                summary={summary}
                completedLabel={config.completedTabLabel}
              />
            </div>
          </div>

          <div className="table-responsive">
            <table className="table-enterprise">
              <thead>
                <tr>
                  <th style={{ width: '130px' }}>Mã YC / Ngày tạo</th>
                  <th>{config.personColumnHeader}</th>
                  <th>Tài khoản ngân hàng nhận</th>
                  <th style={{ width: '140px' }}>{config.amountColumnHeader}</th>
                  <th>{config.noteColumnHeader}</th>
                  <th style={{ width: '130px' }}>Trạng thái</th>
                  <th style={{ width: '140px' }}>Xuất file Bulk</th>
                  <th style={{ textAlign: 'right', minWidth: '170px' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>{renderTableBody()}</tbody>
            </table>
          </div>
        </div>
      </div>

      <PayoutConfirmModal
        item={confirmModalItem}
        maxWidth={config.confirmModalMaxWidth}
        headerIcon={config.confirmModalHeaderIcon}
        headerTitle={config.confirmModalHeaderTitle}
        topBanner={confirmModalItem ? config.renderConfirmTopBanner(confirmModalItem) : null}
        personLabel={config.confirmPersonLabel}
        personValue={confirmModalItem ? config.getConfirmPersonValue(confirmModalItem) : ''}
        extraRowLabel={config.confirmExtraRowLabel}
        extraRowValue={confirmModalItem ? config.renderConfirmExtraRowValue(confirmModalItem) : null}
        bankLabel={config.confirmBankLabel}
        accountHolderLabel={config.confirmAccountHolderLabel}
        amountLabel={config.confirmAmountLabel}
        amountColor={config.confirmAmountColor}
        showAccountCopy={config.confirmShowAccountCopy}
        notePlaceholder={config.confirmNotePlaceholder}
        submitLabel={config.confirmSubmitLabel}
        transferRefInput={transferRefInput}
        onTransferRefChange={setTransferRefInput}
        adminNoteInput={adminNoteInput}
        onAdminNoteChange={setAdminNoteInput}
        isSubmitting={isSubmittingConfirm}
        copiedId={copiedId}
        onCopy={copyToClipboard}
        onClose={() => setConfirmModalItem(null)}
        onSubmit={handleConfirmSubmit}
      />

      <PayoutRejectModal
        isOpen={Boolean(rejectModalItem)}
        title={config.rejectModalTitle}
        description={rejectModalItem ? config.renderRejectDescription(rejectModalItem) : null}
        reasonLabel={config.rejectReasonLabel}
        reasonPlaceholder={config.rejectReasonPlaceholder}
        reasonInput={rejectReasonInput}
        onReasonChange={setRejectReasonInput}
        isSubmitting={isSubmittingReject}
        submittingLabel={config.rejectSubmittingLabel}
        onClose={() => setRejectModalItem(null)}
        onSubmit={handleRejectSubmit}
      />
    </div>
  );
}
