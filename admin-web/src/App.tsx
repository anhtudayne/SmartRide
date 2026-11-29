import { useState, useEffect } from 'react';
import { api, fetchSecureImageBlob } from './api';
import { Sidebar, type NavTab } from './components/Sidebar';
import { LoginView } from './components/LoginView';
import { VerificationsView } from './components/views/VerificationsView';
import { DriversView, type DriverAccount } from './components/views/DriversView';
import { UsersView } from './components/views/UsersView';
import { TransactionsView, type FinancialTransactionItem, type FinancialSummary } from './components/views/TransactionsView';
import { WithdrawalsView, type WithdrawalItem, type WithdrawalSummary } from './components/views/WithdrawalsView';
import { RefundsView, type RefundItem, type RefundSummary } from './components/views/RefundsView';
import { InspectionModal } from './components/modals/InspectionModal';
import { DriverDocsModal } from './components/modals/DriverDocsModal';
import { TransferModal } from './components/modals/TransferModal';
import { OnboardModal } from './components/modals/OnboardModal';

export default function App() {
  const [token, setToken] = useState<string | null>(
    localStorage.getItem('smartride_admin_token'),
  );
  const [activeTab, setActiveTab] = useState<NavTab>('verifications');

  // Data states
  const [verifications, setVerifications] = useState<any[]>([]);
  const [drivers, setDrivers] = useState<DriverAccount[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [financialSummary, setFinancialSummary] = useState<FinancialSummary>({
    totalRevenue: 0,
    totalDriverTopup: 0,
    paidBookingsCount: 0,
    totalTransactions: 0,
  });
  const [transactions, setTransactions] = useState<FinancialTransactionItem[]>([]);
  const [isLoadingTransactions, setIsLoadingTransactions] = useState(false);
  const [withdrawalItems, setWithdrawalItems] = useState<WithdrawalItem[]>([]);
  const [withdrawalSummary, setWithdrawalSummary] = useState<WithdrawalSummary>({
    pendingCount: 0,
    pendingAmount: 0,
    completedCount: 0,
    completedAmount: 0,
    rejectedCount: 0,
    rejectedAmount: 0,
  });
  const [isLoadingWithdrawals, setIsLoadingWithdrawals] = useState(false);
  const [refundItems, setRefundItems] = useState<RefundItem[]>([]);
  const [refundSummary, setRefundSummary] = useState<RefundSummary>({
    pendingCount: 0,
    pendingAmount: 0,
    completedCount: 0,
    completedAmount: 0,
    rejectedCount: 0,
    rejectedAmount: 0,
  });
  const [isLoadingRefunds, setIsLoadingRefunds] = useState(false);
  const [driverSearch, setDriverSearch] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Inspection modal state
  const [selectedVerif, setSelectedVerif] = useState<any | null>(null);
  const [frontBlobUrl, setFrontBlobUrl] = useState<string>('');
  const [backBlobUrl, setBackBlobUrl] = useState<string>('');
  const [activationAlert, setActivationAlert] = useState<string | null>(null);

  // Transfer modal state
  const [selectedDriverForTransfer, setSelectedDriverForTransfer] = useState<DriverAccount | null>(null);

  // Driver docs modal state
  const [selectedDriverForDocs, setSelectedDriverForDocs] = useState<DriverAccount | null>(null);
  const [driverDocsList, setDriverDocsList] = useState<any[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);

  // Onboard modal state
  const [isOnboardOpen, setIsOnboardOpen] = useState(false);
  const [onboardInitialUser, setOnboardInitialUser] = useState<{
    userId?: number | '';
    fullname?: string;
    phone?: string;
    email?: string;
  }>({});

  // Initial load
  useEffect(() => {
    if (token) {
      loadPendingVerifications();
      loadDrivers();
      loadUsers();
      loadTransactions();
      loadWithdrawals(true);
      loadRefunds(true);
    }
  }, [token]);

  useEffect(() => {
    if (token && activeTab === 'transactions') {
      loadTransactions();
    }
    if (token && activeTab === 'withdrawals') {
      loadWithdrawals(true);
    }
    if (token && activeTab === 'refunds') {
      loadRefunds(true);
    }
  }, [activeTab, token]);

  // Load image blobs when inspection modal opens
  useEffect(() => {
    if (selectedVerif) {
      setFrontBlobUrl('');
      setBackBlobUrl('');

      const loadImages = async () => {
        if (selectedVerif.document) {
          const front = await fetchSecureImageBlob(selectedVerif.document.imageFrontUrl);
          const back = await fetchSecureImageBlob(selectedVerif.document.imageBackUrl);
          setFrontBlobUrl(front);
          setBackBlobUrl(back);
        } else if (selectedVerif.vehicle) {
          if (selectedVerif.vehicle.registrationPaperUrl) {
            const front = await fetchSecureImageBlob(selectedVerif.vehicle.registrationPaperUrl);
            setFrontBlobUrl(front);
          }
          if (selectedVerif.vehicle.insurancePaperUrl) {
            const back = await fetchSecureImageBlob(selectedVerif.vehicle.insurancePaperUrl);
            setBackBlobUrl(back);
          }
        }
      };

      loadImages();
    }
  }, [selectedVerif]);

  const handleLogout = () => {
    localStorage.removeItem('smartride_admin_token');
    setToken(null);
  };

  const loadPendingVerifications = async () => {
    setIsLoading(true);
    try {
      const res = await api.get('/admin/verifications/pending');
      setVerifications(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadDrivers = async (query?: string) => {
    try {
      const q = typeof query === 'string' ? query : driverSearch;
      const res = await api.get('/admin/drivers', {
        params: { page: 1, limit: 50, search: q ? q.trim() : undefined },
      });
      setDrivers(res.data.data);
    } catch (err) {
      console.error(err);
    }
  };

  const loadUsers = async (query?: string) => {
    setIsLoading(true);
    try {
      const q = typeof query === 'string' ? query : userSearch;
      const res = await api.get('/admin/users', {
        params: { page: 1, limit: 50, search: q ? q.trim() : undefined },
      });
      setUsers(res.data.data);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  const loadTransactions = async () => {
    setIsLoadingTransactions(true);
    try {
      const res = await api.get('/admin/transactions');
      if (res.data?.summary) {
        setFinancialSummary(res.data.summary);
      }
      if (res.data?.items) {
        setTransactions(res.data.items);
      }
    } catch (err) {
      console.error('Lỗi tải danh sách giao dịch:', err);
    } finally {
      setIsLoadingTransactions(false);
    }
  };

  const loadWithdrawals = async (silent = false) => {
    if (!silent) setIsLoadingWithdrawals(true);
    try {
      const res = await api.get('/admin/withdrawals');
      if (res.data?.summary) {
        setWithdrawalSummary(res.data.summary);
      }
      if (res.data?.items) {
        setWithdrawalItems(res.data.items);
      }
    } catch (err) {
      console.error('Lỗi tải danh sách yêu cầu rút tiền:', err);
    } finally {
      if (!silent) setIsLoadingWithdrawals(false);
    }
  };

  const loadRefunds = async (silent = false) => {
    if (!silent) setIsLoadingRefunds(true);
    try {
      const res = await api.get('/admin/refunds');
      if (res.data?.summary) {
        setRefundSummary(res.data.summary);
      }
      if (res.data?.items) {
        setRefundItems(res.data.items);
      }
    } catch (err) {
      console.error('Lỗi tải danh sách yêu cầu hoàn tiền:', err);
    } finally {
      if (!silent) setIsLoadingRefunds(false);
    }
  };

  // Thao tác Loại bỏ tư cách tài xế (chuyển về Hành khách thường)
  const handleRevokeDriver = async (d: DriverAccount) => {
    const confirmed = window.confirm(
      `XÁC NHẬN LOẠI BỎ TƯ CÁCH TÀI XẾ:\n\n` +
      `Bạn có chắc chắn muốn hủy tư cách tài xế của "${d.fullname}" (SĐT: ${d.phone})?\n\n` +
      `• Tài khoản sẽ chuyển về vai trò PASSENGER (Hành khách).\n` +
      `• Tất cả phương tiện của tài xế này sẽ bị vô hiệu hóa.\n` +
      `• Tài khoản không thể đăng nhập vào ứng dụng tài xế để nhận chuyến nữa.`
    );
    if (!confirmed) return;

    try {
      const res = await api.patch(`/admin/drivers/${d.userId}/revoke`);
      alert(res.data?.message || `Đã loại bỏ tư cách tài xế của ${d.fullname}`);
      loadDrivers();
      loadUsers();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Có lỗi xảy ra khi loại bỏ tư cách tài xế');
    }
  };

  // Đổi trạng thái tài xế (Khóa/Mở khóa)
  const toggleDriverStatus = async (userId: number, currentStatus: string) => {
    const newStatus = currentStatus === 'BANNED' ? 'ACTIVE' : 'BANNED';
    const confirmMsg =
      newStatus === 'BANNED'
        ? 'Bạn có chắc chắn muốn KHÓA tài khoản tài xế này?'
        : 'Bạn có chắc chắn muốn MỞ KHÓA tài khoản tài xế này?';

    if (!window.confirm(confirmMsg)) return;

    try {
      await api.patch(`/admin/drivers/${userId}/status`, { status: newStatus });
      loadDrivers();
    } catch (err: any) {
      alert(err.response?.data?.message || 'Thao tác thất bại');
    }
  };

  // Tải danh sách giấy tờ của tài xế
  const loadDriverDocs = async (driverId: number) => {
    setIsLoadingDocs(true);
    try {
      const res = await api.get(`/admin/drivers/${driverId}/documents`);
      setDriverDocsList(res.data);
    } catch (err) {
      console.error('Lỗi tải giấy tờ tài xế:', err);
    } finally {
      setIsLoadingDocs(false);
    }
  };

  const handleOpenDriverDocsModal = (driver: DriverAccount) => {
    setSelectedDriverForDocs(driver);
    if (driver.driver?.id) {
      loadDriverDocs(driver.driver.id);
    }
  };

  const handleOpenOnboardGeneral = () => {
    setOnboardInitialUser({});
    loadUsers();
    setIsOnboardOpen(true);
  };

  const handleOpenOnboardForUser = (user: any) => {
    setOnboardInitialUser({
      userId: user.id,
      fullname: user.fullname || '',
      phone: user.account?.phone || '',
      email: user.account?.email || '',
    });
    loadUsers();
    setIsOnboardOpen(true);
  };

  // If not logged in, show Enterprise Login
  if (!token) {
    return <LoginView onLoginSuccess={(newToken) => setToken(newToken)} />;
  }

  return (
    <div className="app-container">
      {/* Sidebar 240px Enterprise */}
      <Sidebar
        activeTab={activeTab}
        onTabChange={(tab) => {
          setActiveTab(tab);
          if (tab === 'verifications') loadPendingVerifications();
          if (tab === 'drivers') loadDrivers();
          if (tab === 'users') loadUsers();
          if (tab === 'transactions') loadTransactions();
          if (tab === 'withdrawals') loadWithdrawals(true);
          if (tab === 'refunds') loadRefunds(true);
        }}
        pendingCount={verifications.length}
        pendingWithdrawalsCount={withdrawalSummary.pendingCount}
        pendingRefundsCount={refundSummary.pendingCount}
        onLogout={handleLogout}
      />

      {/* Main Content Area */}
      <div className="main-wrapper">
        {activeTab === 'verifications' && (
          <VerificationsView
            verifications={verifications}
            activeDriverCount={drivers.filter((d) => d.status === 'ACTIVE').length}
            isLoading={isLoading}
            activationAlert={activationAlert}
            onClearActivationAlert={() => setActivationAlert(null)}
            onRefresh={() => {
              loadPendingVerifications();
              loadDrivers();
            }}
            onSelectVerif={(item) => setSelectedVerif(item)}
          />
        )}

        {activeTab === 'drivers' && (
          <DriversView
            drivers={drivers}
            searchQuery={driverSearch}
            onSearchChange={setDriverSearch}
            onSearchSubmit={loadDrivers}
            onRefresh={() => loadDrivers()}
            onOpenOnboard={handleOpenOnboardGeneral}
            onOpenDocs={handleOpenDriverDocsModal}
            onOpenTransfer={(driver) => setSelectedDriverForTransfer(driver)}
            onToggleStatus={toggleDriverStatus}
            onRevokeDriver={handleRevokeDriver}
          />
        )}

        {activeTab === 'users' && (
          <UsersView
            users={users}
            searchQuery={userSearch}
            onSearchChange={setUserSearch}
            onSearchSubmit={loadUsers}
            onRefresh={() => loadUsers()}
            onOpenOnboard={handleOpenOnboardGeneral}
            onUpgradeUser={handleOpenOnboardForUser}
            onOpenTransfer={(driver) => setSelectedDriverForTransfer(driver)}
            onNavigateToDrivers={() => setActiveTab('drivers')}
          />
        )}

        {activeTab === 'transactions' && (
          <TransactionsView
            summary={financialSummary}
            items={transactions}
            isLoading={isLoadingTransactions}
            onRefresh={loadTransactions}
          />
        )}

        {activeTab === 'withdrawals' && (
          <WithdrawalsView
            items={withdrawalItems}
            summary={withdrawalSummary}
            isLoading={isLoadingWithdrawals}
            onRefresh={() => loadWithdrawals(false)}
          />
        )}

        {activeTab === 'refunds' && (
          <RefundsView
            items={refundItems}
            summary={refundSummary}
            isLoading={isLoadingRefunds}
            onRefresh={() => loadRefunds(false)}
          />
        )}
      </div>

      {/* Modal: Thẩm định hồ sơ */}
      {selectedVerif && (
        <InspectionModal
          item={selectedVerif}
          frontBlobUrl={frontBlobUrl}
          backBlobUrl={backBlobUrl}
          onClose={() => setSelectedVerif(null)}
          onApproved={(alertMsg) => {
            if (alertMsg) setActivationAlert(alertMsg);
            loadPendingVerifications();
            loadDrivers();
          }}
          onRejected={() => {
            loadPendingVerifications();
          }}
        />
      )}

      {/* Modal: Nạp tiền ví đối tác */}
      {selectedDriverForTransfer && (
        <TransferModal
          driver={selectedDriverForTransfer}
          onClose={() => setSelectedDriverForTransfer(null)}
          onSuccess={(newBalance) => {
            setDrivers((prev) =>
              prev.map((d) => {
                if (d.userId === selectedDriverForTransfer.userId) {
                  return {
                    ...d,
                    driver: {
                      ...d.driver,
                      id: d.driver?.id ?? 0,
                      wallet: {
                        id: d.driver?.wallet?.id ?? 0,
                        balance: newBalance,
                      },
                    },
                  };
                }
                return d;
              }),
            );
            setUsers((prev) =>
              prev.map((u) => {
                const uId = u.id || u.userId;
                const targetId = selectedDriverForTransfer.userId;
                if (uId === targetId) {
                  return {
                    ...u,
                    driver: {
                      ...u.driver,
                      wallet: {
                        ...u.driver?.wallet,
                        balance: newBalance,
                      },
                    },
                  };
                }
                return u;
              }),
            );
          }}
        />
      )}

      {/* Modal: Tiếp nhận & Quản lý giấy tờ đối tác */}
      {selectedDriverForDocs && (
        <DriverDocsModal
          driver={selectedDriverForDocs}
          docsList={driverDocsList}
          isLoadingDocs={isLoadingDocs}
          onClose={() => setSelectedDriverForDocs(null)}
          onRefreshDocs={loadDriverDocs}
          onSuccess={() => loadDrivers()}
        />
      )}

      {/* Modal: Tiếp nhận hồ sơ trực tiếp & Onboard đối tác */}
      {isOnboardOpen && (
        <OnboardModal
          isOpen={isOnboardOpen}
          onClose={() => setIsOnboardOpen(false)}
          users={users}
          loadUsers={loadUsers}
          initialUserId={onboardInitialUser.userId}
          initialFullname={onboardInitialUser.fullname}
          initialPhone={onboardInitialUser.phone}
          initialEmail={onboardInitialUser.email}
          onSuccess={() => {
            loadDrivers();
            loadUsers();
          }}
        />
      )}
    </div>
  );
}
