import React, { useState } from 'react';
import { Check, AlertCircle, Loader2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Tag } from '../ui/Tag';
import { api } from '../../api';

interface DriverDocsModalProps {
  driver: any;
  docsList: any[];
  isLoadingDocs: boolean;
  onClose: () => void;
  onRefreshDocs: (driverId: number) => void;
  onSuccess: () => void;
}

export const DriverDocsModal: React.FC<DriverDocsModalProps> = ({
  driver,
  docsList,
  isLoadingDocs,
  onClose,
  onRefreshDocs,
  onSuccess,
}) => {
  const [newDocType, setNewDocType] = useState('DRIVER_LICENSE');
  const [newDocNumber, setNewDocNumber] = useState('');
  const [newDocExpiry, setNewDocExpiry] = useState('');
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [isSavingDoc, setIsSavingDoc] = useState(false);
  const [docAlert, setDocAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  if (!driver) return null;

  const handleSubmit = async () => {
    if (!driver.driver?.id) {
      alert('Không tìm thấy ID đối tác tài xế');
      return;
    }
    if (!newDocNumber.trim()) {
      alert('Vui lòng nhập số hiệu giấy tờ (ví dụ: Số GPLX, Số CCCD...)');
      return;
    }
    if (!frontFile) {
      alert('Vui lòng chọn tệp ảnh chụp mặt trước giấy tờ');
      return;
    }

    setIsSavingDoc(true);
    setDocAlert(null);

    try {
      // 1. Upload front image
      const frontFormData = new FormData();
      frontFormData.append('file', frontFile);
      const frontRes = await api.post('/admin/upload', frontFormData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const imageFrontUrl = frontRes.data?.url || frontRes.data?.data?.url;

      // 2. Upload back image
      let imageBackUrl = imageFrontUrl;
      if (backFile) {
        const backFormData = new FormData();
        backFormData.append('file', backFile);
        const backRes = await api.post('/admin/upload', backFormData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        imageBackUrl = backRes.data?.url || backRes.data?.data?.url;
      }

      // 3. Post doc info
      await api.post(`/admin/drivers/${driver.driver.id}/documents`, {
        documentType: newDocType,
        documentNumber: newDocNumber.trim(),
        expiryDate: newDocExpiry || undefined,
        imageFrontUrl,
        imageBackUrl,
      });

      setDocAlert({
        type: 'success',
        message: 'Đã nộp và phê duyệt giấy tờ cho tài xế thành công!',
      });
      setNewDocNumber('');
      setNewDocExpiry('');
      setFrontFile(null);
      setBackFile(null);
      onRefreshDocs(driver.driver.id);
      onSuccess();
    } catch (err: any) {
      console.error(err);
      setDocAlert({
        type: 'error',
        message: err.response?.data?.message || 'Có lỗi xảy ra khi nộp giấy tờ',
      });
    } finally {
      setIsSavingDoc(false);
    }
  };

  const getDocTypeName = (type: string) => {
    switch (type) {
      case 'DRIVER_LICENSE':
        return 'Giấy phép lái xe (GPLX)';
      case 'VEHICLE_REGISTRATION':
        return 'Đăng ký xe (Cà vẹt)';
      case 'ID_CARD':
        return 'Căn cước công dân (CCCD)';
      case 'VEHICLE_INSURANCE':
        return 'Bảo hiểm trách nhiệm dân sự';
      case 'VEHICLE_INSPECTION':
        return 'Đăng kiểm phương tiện';
      default:
        return type;
    }
  };

  return (
    <Modal
      isOpen={Boolean(driver)}
      onClose={onClose}
      title="Tiếp nhận & Quản lý Giấy tờ Đối tác"
      description={`Tài xế: ${driver.fullname} • Số điện thoại: ${driver.phone}`}
      maxWidth="860px"
      footer={
        <>
          <Button type="button" variant="secondary" size="md" onClick={onClose} disabled={isSavingDoc}>
            Đóng
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            icon={<Check size={15} />}
            loading={isSavingDoc}
            onClick={handleSubmit}
          >
            {isSavingDoc ? 'Đang tải ảnh và lưu...' : 'Lưu & Xác nhận giấy tờ'}
          </Button>
        </>
      }
    >
      {docAlert && (
        <div
          className={`alert-box alert-${docAlert.type === 'success' ? 'success' : 'danger'}`}
          style={{ marginBottom: '16px' }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{docAlert.message}</span>
        </div>
      )}

      {/* Danh sách giấy tờ hiện tại */}
      <div style={{ marginBottom: '20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
          <span className="step-square">1</span>
          <span className="modal-section-title">Danh sách giấy tờ hiện có</span>
        </div>

        {isLoadingDocs ? (
          <div
            style={{
              padding: '24px',
              textAlign: 'center',
              color: 'var(--color-text-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
          >
            <Loader2 size={16} className="spin-animate" />
            <span>Đang tải danh sách giấy tờ...</span>
          </div>
        ) : docsList.length === 0 ? (
          <div
            style={{
              padding: '16px',
              textAlign: 'center',
              backgroundColor: 'var(--color-surface-subtle)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-sm)',
              color: 'var(--color-text-muted)',
              fontSize: '13px',
            }}
          >
            Đối tác chưa có giấy tờ nào trong hệ thống. Quản trị viên vui lòng tiếp nhận giấy tờ bên dưới.
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))',
              gap: '12px',
            }}
          >
            {docsList.map((doc) => (
              <div
                key={doc.id}
                style={{
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '12px',
                  backgroundColor: '#FFFFFF',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '8px',
                  }}
                >
                  <strong style={{ fontSize: '13.5px', color: 'var(--color-text)' }}>
                    {getDocTypeName(doc.documentType)}
                  </strong>
                  <Tag variant="success">Đã duyệt</Tag>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginBottom: '8px' }}>
                  Số hiệu: <span className="font-mono" style={{ color: 'var(--color-text)', fontWeight: 600 }}>{doc.documentNumber}</span>
                  {doc.expiryDate && (
                    <> • HSD: {new Date(doc.expiryDate).toLocaleDateString('vi-VN')}</>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {doc.imageFrontUrl && (
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginBottom: '2px' }}>
                        Mặt trước:
                      </div>
                      <img
                        src={doc.imageFrontUrl}
                        alt="Mặt trước"
                        style={{
                          width: '100%',
                          height: '90px',
                          objectFit: 'contain',
                          backgroundColor: '#0F172A',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--color-border)',
                        }}
                      />
                    </div>
                  )}
                  {doc.imageBackUrl && (
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: '11px', color: 'var(--color-text-muted)', marginBottom: '2px' }}>
                        Mặt sau:
                      </div>
                      <img
                        src={doc.imageBackUrl}
                        alt="Mặt sau"
                        style={{
                          width: '100%',
                          height: '90px',
                          objectFit: 'contain',
                          backgroundColor: '#0F172A',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--color-border)',
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Form tiếp nhận giấy tờ */}
      <div className="modal-section" style={{ margin: 0 }}>
        <div className="modal-section-header">
          <span className="step-square">2</span>
          <span className="modal-section-title">Tiếp nhận & Bổ sung giấy tờ tại quầy</span>
        </div>
        <p style={{ fontSize: '12.5px', color: 'var(--color-text-muted)', marginBottom: '14px' }}>
          Tài xế mang bản gốc đến văn phòng SmartRide. Quản trị viên đối chiếu và tải ảnh giấy tờ trực tiếp lên hệ thống.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
          <Select
            label="Loại giấy tờ tiếp nhận"
            required
            value={newDocType}
            onChange={(e) => setNewDocType(e.target.value)}
          >
            <option value="DRIVER_LICENSE">Giấy phép lái xe (GPLX)</option>
            <option value="VEHICLE_REGISTRATION">Đăng ký xe (Cà vẹt)</option>
            <option value="ID_CARD">Căn cước công dân (CCCD)</option>
            <option value="VEHICLE_INSURANCE">Bảo hiểm trách nhiệm dân sự</option>
            <option value="VEHICLE_INSPECTION">Giấy chứng nhận đăng kiểm</option>
          </Select>

          <Input
            label="Số hiệu giấy tờ"
            required
            placeholder="Ví dụ: 790182948210..."
            value={newDocNumber}
            onChange={(e) => setNewDocNumber(e.target.value)}
          />
        </div>

        <div style={{ marginBottom: '12px' }}>
          <Input
            label="Ngày hết hạn (để trống nếu không thời hạn)"
            type="date"
            value={newDocExpiry}
            onChange={(e) => setNewDocExpiry(e.target.value)}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
              Ảnh chụp mặt trước <span style={{ color: 'var(--color-error)' }}>*</span>
            </label>
            <Input
              type="file"
              accept="image/*"
              onChange={(e) => setFrontFile(e.target.files?.[0] || null)}
            />
            {frontFile && (
              <span style={{ fontSize: '12px', color: 'var(--color-accent)', display: 'block', marginTop: '4px' }}>
                Đã chọn: {frontFile.name} ({(frontFile.size / 1024).toFixed(0)} KB)
              </span>
            )}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
              Ảnh chụp mặt sau (tùy chọn)
            </label>
            <Input
              type="file"
              accept="image/*"
              onChange={(e) => setBackFile(e.target.files?.[0] || null)}
            />
            {backFile && (
              <span style={{ fontSize: '12px', color: 'var(--color-accent)', display: 'block', marginTop: '4px' }}>
                Đã chọn: {backFile.name} ({(backFile.size / 1024).toFixed(0)} KB)
              </span>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
