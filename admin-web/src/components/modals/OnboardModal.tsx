import React, { useState } from 'react';
import { Upload, User, UserPlus, Check, Search, X, AlertCircle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Tag } from '../ui/Tag';
import { api } from '../../api';

interface OnboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: any[];
  loadUsers?: () => void;
  onSuccess: () => void;
  initialUserId?: number | '';
  initialFullname?: string;
  initialPhone?: string;
  initialEmail?: string;
}

export const OnboardModal: React.FC<OnboardModalProps> = ({
  isOpen,
  onClose,
  users,
  onSuccess,
  initialUserId = '',
  initialFullname = '',
  initialPhone = '',
  initialEmail = '',
}) => {
  const [onboardMode, setOnboardMode] = useState<'select_user' | 'new_user'>('select_user');
  const [selectedUserId, setSelectedUserId] = useState<number | ''>(initialUserId);
  const [onboardUserSearch, setOnboardUserSearch] = useState('');
  const [onboardFullname, setOnboardFullname] = useState(initialFullname);
  const [onboardPhone, setOnboardPhone] = useState(initialPhone);
  const [onboardEmail, setOnboardEmail] = useState(initialEmail);

  // Phương tiện
  const [onboardBrand, setOnboardBrand] = useState('Toyota');
  const [onboardModel, setOnboardModel] = useState('Innova Cross');
  const [onboardLicensePlate, setOnboardLicensePlate] = useState('');
  const [onboardColor, setOnboardColor] = useState('Trắng');
  const [onboardSeatCapacity, setOnboardSeatCapacity] = useState<number>(7);
  const [onboardManufactureYear, setOnboardManufactureYear] = useState<number>(2024);

  // Giấy tờ
  const [onboardDocType, setOnboardDocType] = useState('DRIVER_LICENSE');
  const [onboardDocNumber, setOnboardDocNumber] = useState('');
  const [onboardDocExpiry, setOnboardDocExpiry] = useState('');
  const [onboardFrontFile, setOnboardFrontFile] = useState<File | null>(null);
  const [onboardFrontPreview, setOnboardFrontPreview] = useState<string>('');
  const [onboardBackFile, setOnboardBackFile] = useState<File | null>(null);
  const [onboardBackPreview, setOnboardBackPreview] = useState<string>('');
  const [isOnboarding, setIsOnboarding] = useState(false);
  const [onboardAlert, setOnboardAlert] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Handle front file selection
  const handleFrontFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setOnboardFrontFile(file);
    if (file) {
      const url = URL.createObjectURL(file);
      setOnboardFrontPreview(url);
    } else {
      setOnboardFrontPreview('');
    }
  };

  // Handle back file selection
  const handleBackFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setOnboardBackFile(file);
    if (file) {
      const url = URL.createObjectURL(file);
      setOnboardBackPreview(url);
    } else {
      setOnboardBackPreview('');
    }
  };

  // Search passengers
  const searchedPassengers = users
    .filter((u) => u.account?.role === 'PASSENGER')
    .filter((u) => {
      if (!onboardUserSearch.trim()) return true;
      const q = onboardUserSearch.trim().toLowerCase();
      return (
        u.fullname?.toLowerCase().includes(q) ||
        u.account?.phone?.toLowerCase().includes(q) ||
        u.account?.email?.toLowerCase().includes(q) ||
        String(u.id).includes(q)
      );
    });

  const handleSubmit = async () => {
    setOnboardAlert(null);

    if (onboardMode === 'select_user') {
      if (!selectedUserId) {
        setOnboardAlert({ type: 'error', message: 'Vui lòng chọn người dùng từ danh sách' });
        return;
      }
    } else {
      if (!onboardPhone.trim()) {
        setOnboardAlert({ type: 'error', message: 'Vui lòng nhập số điện thoại của tài xế' });
        return;
      }
      if (!onboardFullname.trim()) {
        setOnboardAlert({ type: 'error', message: 'Vui lòng nhập họ và tên của tài xế' });
        return;
      }
    }

    if (!onboardBrand.trim() || !onboardModel.trim() || !onboardLicensePlate.trim()) {
      setOnboardAlert({
        type: 'error',
        message: 'Vui lòng nhập đầy đủ thông tin phương tiện (Hãng xe, Dòng xe, Biển số)',
      });
      return;
    }

    setIsOnboarding(true);

    try {
      let imageFrontUrl = '';
      let imageBackUrl = '';

      // 1. Tải ảnh mặt trước nếu có
      if (onboardFrontFile) {
        const frontFd = new FormData();
        frontFd.append('file', onboardFrontFile);
        const frontRes = await api.post('/admin/upload', frontFd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        imageFrontUrl = frontRes.data?.url || frontRes.data?.data?.url || '';
      }

      // 2. Tải ảnh mặt sau nếu có
      if (onboardBackFile) {
        const backFd = new FormData();
        backFd.append('file', onboardBackFile);
        const backRes = await api.post('/admin/upload', backFd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
        imageBackUrl = backRes.data?.url || backRes.data?.data?.url || '';
      }

      // 3. Chuẩn bị payload
      const payload: any = {
        brand: onboardBrand.trim(),
        model: onboardModel.trim(),
        licensePlate: onboardLicensePlate.trim().toUpperCase(),
        color: onboardColor.trim() || 'Trắng',
        seatCapacity: Number(onboardSeatCapacity),
        manufactureYear: Number(onboardManufactureYear),
      };

      if (onboardMode === 'select_user') {
        payload.userId = Number(selectedUserId);
      } else {
        payload.fullname = onboardFullname.trim();
        payload.phone = onboardPhone.trim();
        if (onboardEmail.trim()) payload.email = onboardEmail.trim();
      }

      if (onboardDocType) {
        payload.documentType = onboardDocType;
        if (onboardDocNumber.trim()) payload.documentNumber = onboardDocNumber.trim();
        if (onboardDocExpiry) payload.expiryDate = onboardDocExpiry;
        if (imageFrontUrl) payload.imageFrontUrl = imageFrontUrl;
        if (imageBackUrl) payload.imageBackUrl = imageBackUrl;
      }

      const res = await api.post('/admin/drivers/onboard', payload);

      setOnboardAlert({
        type: 'success',
        message: res.data?.message || 'Tiếp nhận hồ sơ và phê duyệt tài xế thành công!',
      });

      onSuccess();

      setTimeout(() => {
        onClose();
      }, 1400);
    } catch (err: any) {
      console.error(err);
      setOnboardAlert({
        type: 'error',
        message: err.response?.data?.message || 'Có lỗi xảy ra khi hoàn tất tiếp nhận hồ sơ',
      });
    } finally {
      setIsOnboarding(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Tiếp nhận hồ sơ trực tiếp & Đăng ký Đối tác Tài xế"
      description="Nghiệp vụ quầy: Quản trị viên đối chiếu hồ sơ gốc, nhập thông tin phương tiện, tải ảnh giấy tờ và kích hoạt đối tác."
      maxWidth="860px"
      footer={
        <>
          <Button type="button" variant="secondary" size="md" onClick={onClose} disabled={isOnboarding}>
            Hủy bỏ
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={isOnboarding}
            onClick={handleSubmit}
            icon={<Check size={16} />}
          >
            {isOnboarding ? 'Đang tải ảnh và đăng ký...' : 'Xác nhận & Kích hoạt Tài xế'}
          </Button>
        </>
      }
    >
      {onboardAlert && (
        <div
          className={`alert-box alert-${onboardAlert.type === 'success' ? 'success' : 'danger'}`}
          style={{ marginBottom: '16px' }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{onboardAlert.message}</span>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* PHẦN 1: THÔNG TIN TÀI KHOẢN */}
        <div className="modal-section">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '14px',
              paddingBottom: '8px',
              borderBottom: '1px solid var(--color-border-subtle)',
              flexWrap: 'wrap',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="step-square">1</span>
              <span className="modal-section-title">Thông tin tài khoản đối tác</span>
            </div>

            <div className="segmented-control">
              <button
                type="button"
                className={`segmented-btn ${onboardMode === 'select_user' ? 'active' : ''}`}
                onClick={() => setOnboardMode('select_user')}
              >
                <User size={13} />
                <span>Tài khoản có sẵn</span>
              </button>
              <button
                type="button"
                className={`segmented-btn ${onboardMode === 'new_user' ? 'active' : ''}`}
                onClick={() => {
                  setOnboardMode('new_user');
                  setSelectedUserId('');
                }}
              >
                <UserPlus size={13} />
                <span>Đăng ký mới tại quầy</span>
              </button>
            </div>
          </div>

          {onboardMode === 'select_user' ? (
            <div>
              {selectedUserId ? (
                <div
                  style={{
                    backgroundColor: 'var(--color-accent-light)',
                    border: '1px solid var(--color-accent-border)',
                    borderRadius: 'var(--radius-sm)',
                    padding: '12px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div
                      style={{
                        width: '32px',
                        height: '32px',
                        backgroundColor: '#FFFFFF',
                        border: '1px solid var(--color-accent-border)',
                        color: 'var(--color-accent)',
                        borderRadius: 'var(--radius-sm)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '13px',
                      }}
                    >
                      {onboardFullname ? onboardFullname.charAt(0).toUpperCase() : 'U'}
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <strong style={{ fontSize: '13.5px', color: 'var(--color-text)' }}>
                          {onboardFullname}
                        </strong>
                        <Tag variant="neutral">ID: #{selectedUserId}</Tag>
                        <Tag variant="success">Nâng cấp thành Tài xế</Tag>
                      </div>
                      <div style={{ fontSize: '12.5px', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                        <span className="font-mono">SĐT: {onboardPhone || '---'}</span>
                        {onboardEmail && <span> • Email: {onboardEmail}</span>}
                      </div>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSelectedUserId('');
                      setOnboardUserSearch('');
                    }}
                  >
                    Đổi người dùng
                  </Button>
                </div>
              ) : (
                <div>
                  <div style={{ position: 'relative', width: '100%', marginBottom: '8px' }}>
                    <Input
                      placeholder="Tìm theo Số điện thoại, Email hoặc Họ tên người dùng cần nâng cấp..."
                      value={onboardUserSearch}
                      onChange={(e) => setOnboardUserSearch(e.target.value)}
                      leftIcon={<Search size={14} />}
                      rightIcon={
                        onboardUserSearch ? (
                          <button
                            type="button"
                            onClick={() => setOnboardUserSearch('')}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                          >
                            <X size={14} />
                          </button>
                        ) : undefined
                      }
                      autoFocus
                    />
                  </div>

                  {/* List passenger search results */}
                  <div
                    style={{
                      maxHeight: '160px',
                      overflowY: 'auto',
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: '#FFFFFF',
                    }}
                  >
                    {searchedPassengers.length === 0 ? (
                      <div style={{ padding: '12px', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: '13px' }}>
                        {onboardUserSearch
                          ? `Không tìm thấy tài khoản Hành khách nào khớp với "${onboardUserSearch}"`
                          : 'Chưa có tài khoản Hành khách (PASSENGER) nào phù hợp.'}
                      </div>
                    ) : (
                      searchedPassengers.map((u) => (
                        <div
                          key={u.id}
                          onClick={() => {
                            setSelectedUserId(u.id);
                            setOnboardFullname(u.fullname || '');
                            setOnboardPhone(u.account?.phone || '');
                            setOnboardEmail(u.account?.email || '');
                            setOnboardUserSearch('');
                          }}
                          style={{
                            padding: '8px 12px',
                            borderBottom: '1px solid var(--color-border-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            cursor: 'pointer',
                            transition: 'background-color 0.12s',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)')}
                          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#FFFFFF')}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <div
                              style={{
                                width: '28px',
                                height: '28px',
                                borderRadius: 'var(--radius-sm)',
                                backgroundColor: '#F1F5F9',
                                color: '#475569',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 700,
                                fontSize: '12px',
                              }}
                            >
                              {u.fullname ? u.fullname.charAt(0).toUpperCase() : 'U'}
                            </div>
                            <div>
                              <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--color-text)' }}>
                                {u.fullname}{' '}
                                <span style={{ fontSize: '11px', color: 'var(--color-text-subtle)', fontWeight: 400 }}>
                                  #{u.id}
                                </span>
                              </div>
                              <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                                <span className="font-mono">{u.account?.phone || '---'}</span>
                                {u.account?.email && <> • {u.account?.email}</>}
                              </div>
                            </div>
                          </div>
                          <Button type="button" variant="secondary" size="sm">
                            Chọn
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
              <Input
                label="Họ và tên tài xế"
                required
                placeholder="VD: Nguyễn Văn Nam"
                value={onboardFullname}
                onChange={(e) => setOnboardFullname(e.target.value)}
              />
              <Input
                label="Số điện thoại"
                required
                type="tel"
                placeholder="VD: 0987654321"
                value={onboardPhone}
                onChange={(e) => setOnboardPhone(e.target.value)}
              />
              <Input
                label="Email liên hệ"
                type="email"
                placeholder="VD: nam.nguyen@email.com"
                value={onboardEmail}
                onChange={(e) => setOnboardEmail(e.target.value)}
              />
            </div>
          )}
        </div>

        {/* PHẦN 2: THÔNG TIN PHƯƠNG TIỆN */}
        <div className="modal-section">
          <div className="modal-section-header">
            <span className="step-square">2</span>
            <span className="modal-section-title">Thông tin phương tiện đăng ký</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '12px' }}>
            <Input
              label="Hãng xe"
              required
              placeholder="VD: Toyota, Hyundai, Honda..."
              value={onboardBrand}
              onChange={(e) => setOnboardBrand(e.target.value)}
            />
            <Input
              label="Dòng xe / Model"
              required
              placeholder="VD: Innova Cross, Accent, Xpander..."
              value={onboardModel}
              onChange={(e) => setOnboardModel(e.target.value)}
            />
            <Input
              label="Biển số xe"
              required
              placeholder="VD: 76A-123.45"
              value={onboardLicensePlate}
              onChange={(e) => setOnboardLicensePlate(e.target.value.toUpperCase())}
              style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
            <Input
              label="Màu sơn xe"
              placeholder="VD: Trắng, Bạc, Đen..."
              value={onboardColor}
              onChange={(e) => setOnboardColor(e.target.value)}
            />
            <Select
              label="Số chỗ ngồi"
              required
              value={onboardSeatCapacity}
              onChange={(e) => setOnboardSeatCapacity(Number(e.target.value))}
            >
              <option value={4}>4 chỗ (Sedan / Hatchback)</option>
              <option value={7}>7 chỗ (SUV / MPV)</option>
              <option value={10}>10 chỗ (Minibus)</option>
            </Select>
            <Input
              label="Năm sản xuất"
              type="number"
              placeholder="2024"
              value={onboardManufactureYear}
              onChange={(e) => setOnboardManufactureYear(Number(e.target.value))}
            />
          </div>
        </div>

        {/* PHẦN 3: GIẤY TỜ PHÁP LÝ */}
        <div className="modal-section">
          <div className="modal-section-header">
            <span className="step-square">3</span>
            <span className="modal-section-title">Giấy tờ pháp lý tiếp nhận tại quầy</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '14px' }}>
            <Select
              label="Loại giấy tờ"
              value={onboardDocType}
              onChange={(e) => setOnboardDocType(e.target.value)}
            >
              <option value="DRIVER_LICENSE">Giấy phép lái xe (GPLX)</option>
              <option value="VEHICLE_REGISTRATION">Đăng ký xe (Cà vẹt)</option>
              <option value="ID_CARD">Căn cước công dân (CCCD)</option>
              <option value="VEHICLE_INSURANCE">Bảo hiểm trách nhiệm dân sự</option>
              <option value="VEHICLE_INSPECTION">Đăng kiểm phương tiện</option>
            </Select>
            <Input
              label="Số hiệu giấy tờ"
              placeholder="VD: 790182948210"
              value={onboardDocNumber}
              onChange={(e) => setOnboardDocNumber(e.target.value)}
            />
            <Input
              label="Ngày hết hạn (nếu có)"
              type="date"
              value={onboardDocExpiry}
              onChange={(e) => setOnboardDocExpiry(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
                Ảnh chụp mặt trước
              </label>
              <label className="upload-dropzone-sharp">
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleFrontFileChange}
                />
                {onboardFrontPreview ? (
                  <div style={{ width: '100%' }}>
                    <div
                      style={{
                        borderRadius: 'var(--radius-sm)',
                        overflow: 'hidden',
                        height: '110px',
                        background: '#0F172A',
                        marginBottom: '6px',
                      }}
                    >
                      <img
                        src={onboardFrontPreview}
                        alt="Mặt trước"
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    </div>
                    <span style={{ fontSize: '12px', color: 'var(--color-accent)', fontWeight: 600 }}>
                      Thay đổi ảnh mặt trước
                    </span>
                  </div>
                ) : (
                  <div>
                    <Upload size={22} color="var(--color-text-muted)" style={{ marginBottom: '6px' }} />
                    <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)' }}>
                      Tải ảnh mặt trước
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--color-text-subtle)', marginTop: '2px' }}>
                      PNG, JPG, HEIC tối đa 10MB
                    </div>
                  </div>
                )}
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px' }}>
                Ảnh chụp mặt sau
              </label>
              <label className="upload-dropzone-sharp">
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handleBackFileChange}
                />
                {onboardBackPreview ? (
                  <div style={{ width: '100%' }}>
                    <div
                      style={{
                        borderRadius: 'var(--radius-sm)',
                        overflow: 'hidden',
                        height: '110px',
                        background: '#0F172A',
                        marginBottom: '6px',
                      }}
                    >
                      <img
                        src={onboardBackPreview}
                        alt="Mặt sau"
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      />
                    </div>
                    <span style={{ fontSize: '12px', color: 'var(--color-accent)', fontWeight: 600 }}>
                      Thay đổi ảnh mặt sau
                    </span>
                  </div>
                ) : (
                  <div>
                    <Upload size={22} color="var(--color-text-muted)" style={{ marginBottom: '6px' }} />
                    <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)' }}>
                      Tải ảnh mặt sau
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--color-text-subtle)', marginTop: '2px' }}>
                      PNG, JPG, HEIC tối đa 10MB
                    </div>
                  </div>
                )}
              </label>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
