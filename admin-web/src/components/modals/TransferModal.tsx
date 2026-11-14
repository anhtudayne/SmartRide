import React, { useState } from 'react';
import { Check, AlertCircle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { api } from '../../api';

interface TransferModalProps {
  driver: any;
  onClose: () => void;
  onSuccess: (newBalance: number, amount: number) => void;
}

export const TransferModal: React.FC<TransferModalProps> = ({
  driver,
  onClose,
  onSuccess,
}) => {
  const [transferAmount, setTransferAmount] = useState<number>(500000);
  const [transferNote, setTransferNote] = useState<string>('Admin nạp tiền vào ví đối tác');
  const [isTransferring, setIsTransferring] = useState<boolean>(false);
  const [transferAlert, setTransferAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  if (!driver) return null;

  const quickAmounts = [100000, 200000, 500000, 1000000, 2000000, 5000000];

  const handleTransfer = async () => {
    if (!transferAmount || transferAmount <= 0) {
      alert('Vui lòng nhập số tiền nạp hợp lệ lớn hơn 0');
      return;
    }

    setIsTransferring(true);
    setTransferAlert(null);

    try {
      const res = await api.post(`/admin/drivers/${driver.userId}/wallet/transfer`, {
        amount: Number(transferAmount),
        note: transferNote || 'Admin nạp tiền vào ví đối tác',
      });

      const updatedBalance = res.data?.newBalance ?? (Number(driver.driver?.wallet?.balance || 0) + Number(transferAmount));

      setTransferAlert({
        type: 'success',
        message:
          res.data?.message ||
          `Đã chuyển ${Number(transferAmount).toLocaleString('vi-VN')} đ vào ví tài xế thành công.`,
      });

      onSuccess(updatedBalance, Number(transferAmount));

      setTimeout(() => {
        onClose();
      }, 1400);
    } catch (err: any) {
      setTransferAlert({
        type: 'error',
        message: err.response?.data?.message || 'Có lỗi xảy ra khi nạp tiền vào ví đối tác.',
      });
    } finally {
      setIsTransferring(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(driver)}
      onClose={onClose}
      title="Nạp tiền vào Ví Đối tác Tài xế"
      description="Hệ thống tự động hạch toán doanh thu và hiển thị biến động số dư cho đối tác."
      maxWidth="500px"
      footer={
        <>
          <Button type="button" variant="secondary" size="md" onClick={onClose} disabled={isTransferring}>
            Hủy bỏ
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            icon={<Check size={15} />}
            loading={isTransferring}
            onClick={handleTransfer}
          >
            {isTransferring ? 'Đang thực hiện chuyển tiền...' : 'Xác nhận Nạp tiền'}
          </Button>
        </>
      }
    >
      {transferAlert && (
        <div
          className={`alert-box alert-${transferAlert.type === 'success' ? 'success' : 'danger'}`}
          style={{ marginBottom: '16px' }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{transferAlert.message}</span>
        </div>
      )}

      {/* Target Driver Summary Card */}
      <div
        style={{
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-sm)',
          backgroundColor: 'var(--color-surface-subtle)',
          padding: '14px 16px',
          marginBottom: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          fontSize: '13px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--color-text-muted)' }}>Đối tác nhận:</span>
          <strong>{driver.fullname}</strong>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span style={{ color: 'var(--color-text-muted)' }}>Số điện thoại:</span>
          <span className="font-mono">{driver.phone}</span>
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            borderTop: '1px solid var(--color-border-subtle)',
            paddingTop: '8px',
            marginTop: '2px',
          }}
        >
          <span style={{ color: 'var(--color-text-muted)' }}>Số dư hiện tại:</span>
          <strong className="font-mono" style={{ color: 'var(--color-accent)', fontSize: '15px' }}>
            {Number(driver.driver?.wallet?.balance || 0).toLocaleString('vi-VN')} đ
          </strong>
        </div>
      </div>

      {/* Quick Amount Options */}
      <div style={{ marginBottom: '16px' }}>
        <label
          style={{
            display: 'block',
            fontSize: '13px',
            fontWeight: 500,
            color: 'var(--color-text)',
            marginBottom: '8px',
          }}
        >
          Chọn nhanh mức tiền
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {quickAmounts.map((amt) => {
            const isSelected = transferAmount === amt;
            return (
              <button
                key={amt}
                type="button"
                onClick={() => setTransferAmount(amt)}
                style={{
                  height: '30px',
                  padding: '0 10px',
                  borderRadius: 'var(--radius-sm)',
                  border: `1px solid ${isSelected ? 'var(--color-accent)' : 'var(--color-border)'}`,
                  backgroundColor: isSelected ? 'var(--color-accent-light)' : '#FFFFFF',
                  color: isSelected ? 'var(--color-accent)' : 'var(--color-text)',
                  fontSize: '12.5px',
                  fontFamily: 'var(--font-mono)',
                  cursor: 'pointer',
                  fontWeight: isSelected ? 600 : 400,
                  transition: 'all 0.12s ease',
                }}
              >
                +{amt.toLocaleString('vi-VN')} đ
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <Input
          label="Số tiền nạp (VNĐ)"
          type="number"
          min={10000}
          step={10000}
          value={transferAmount}
          onChange={(e) => setTransferAmount(Number(e.target.value))}
          placeholder="Nhập số tiền..."
          required
        />

        <Input
          label="Ghi chú giao dịch"
          type="text"
          value={transferNote}
          onChange={(e) => setTransferNote(e.target.value)}
          placeholder="Ví dụ: Nạp tiền thưởng sự kiện, hỗ trợ đối tác..."
        />
      </div>
    </Modal>
  );
};
