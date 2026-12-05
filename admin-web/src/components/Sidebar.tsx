import React from 'react';
import { FileCheck, Car, Users, LogOut, CreditCard, ArrowUpRight, RotateCcw, BarChart3 } from 'lucide-react';

export type NavTab = 'statistics' | 'verifications' | 'drivers' | 'users' | 'transactions' | 'withdrawals' | 'refunds';

interface SidebarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  pendingCount: number;
  pendingWithdrawalsCount?: number;
  pendingRefundsCount?: number;
  onLogout: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  pendingCount,
  pendingWithdrawalsCount = 0,
  pendingRefundsCount = 0,
  onLogout,
}) => {
  return (
    <aside className="sidebar">
      {/* Brand Header */}
      <div className="logo-area">
        <div className="logo-badge">SR</div>
        <div className="logo-text">
          <h2>SmartRide</h2>
          <span>Admin Center</span>
        </div>
      </div>

      {/* Navigation List */}
      <ul className="nav-menu">
        <li
          className={`nav-item ${activeTab === 'statistics' ? 'active' : ''}`}
          onClick={() => onTabChange('statistics')}
        >
          <div className="nav-item-left">
            <BarChart3 size={16} />
            <span>Thống kê</span>
          </div>
        </li>

        <li
          className={`nav-item ${activeTab === 'verifications' ? 'active' : ''}`}
          onClick={() => onTabChange('verifications')}
        >
          <div className="nav-item-left">
            <FileCheck size={16} />
            <span>Duyệt Giấy tờ</span>
          </div>
          {pendingCount > 0 && <span className="nav-badge">{pendingCount}</span>}
        </li>

        <li
          className={`nav-item ${activeTab === 'drivers' ? 'active' : ''}`}
          onClick={() => onTabChange('drivers')}
        >
          <div className="nav-item-left">
            <Car size={16} />
            <span>Đối tác Tài xế</span>
          </div>
        </li>

        <li
          className={`nav-item ${activeTab === 'users' ? 'active' : ''}`}
          onClick={() => onTabChange('users')}
        >
          <div className="nav-item-left">
            <Users size={16} />
            <span>Người dùng</span>
          </div>
        </li>

        <li
          className={`nav-item ${activeTab === 'transactions' ? 'active' : ''}`}
          onClick={() => onTabChange('transactions')}
        >
          <div className="nav-item-left">
            <CreditCard size={16} />
            <span>Giao dịch & Doanh thu</span>
          </div>
        </li>

        <li
          className={`nav-item ${activeTab === 'withdrawals' ? 'active' : ''}`}
          onClick={() => onTabChange('withdrawals')}
        >
          <div className="nav-item-left">
            <ArrowUpRight size={16} />
            <span>Rút tiền Đối tác</span>
          </div>
          {pendingWithdrawalsCount > 0 && (
            <span className="nav-badge" style={{ backgroundColor: '#F59E0B' }}>
              {pendingWithdrawalsCount}
            </span>
          )}
        </li>

        <li
          className={`nav-item ${activeTab === 'refunds' ? 'active' : ''}`}
          onClick={() => onTabChange('refunds')}
        >
          <div className="nav-item-left">
            <RotateCcw size={16} />
            <span>Hoàn tiền Khách</span>
          </div>
          {pendingRefundsCount > 0 && (
            <span className="nav-badge" style={{ backgroundColor: '#EF4444' }}>
              {pendingRefundsCount}
            </span>
          )}
        </li>
      </ul>

      {/* Footer Profile & Logout */}
      <div className="sidebar-footer">
        <div className="user-info">
          <div className="avatar-placeholder">AD</div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#FFFFFF', lineHeight: 1.2 }}>
              Quản trị viên
            </span>
            <span style={{ fontSize: '11px', color: '#94A3B8' }}>Super Admin</span>
          </div>
        </div>
        <button
          type="button"
          className="btn-logout"
          onClick={onLogout}
          title="Đăng xuất khỏi hệ thống"
          aria-label="Đăng xuất"
        >
          <LogOut size={15} />
        </button>
      </div>
    </aside>
  );
};

