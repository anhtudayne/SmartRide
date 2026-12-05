import React, { useState, useMemo } from 'react';
import {
  RotateCw,
  TrendingUp,
  Car,
  Users,
  Ticket,
  Download,
  AlertCircle,
  Star,
  MapPin,
  ArrowRight,
  Calendar,
} from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import type { NavTab } from '../Sidebar';

export interface StatisticsDailyPoint {
  date: string;
  label: string;
  revenue: number;
  refunds: number;
  withdrawals: number;
  trips: number;
  bookings: number;
}

export interface StatisticsData {
  period: {
    range: string;
    from: string;
    to: string;
  };
  kpis: {
    grossRevenue: number;
    refundedAmount: number;
    netRevenue: number;
    withdrawnAmount: number;
    totalTrips: number;
    completedTrips: number;
    cancelledTrips: number;
    avgSeatOccupancyPct: number;
    totalBookings: number;
    cancelledBookings: number;
    cancellationRatePct: number;
    newUsers: number;
    newDrivers: number;
  };
  dailySeries: StatisticsDailyPoint[];
  tripStatusBreakdown: {
    COMPLETED: number;
    IN_PROGRESS: number;
    PUBLISHED: number;
    CANCELLED: number;
    OTHER: number;
  };
  topRoutes: Array<{
    route: string;
    tripCount: number;
    passengerCount: number;
    revenue: number;
  }>;
  topDrivers: Array<{
    driverId: number;
    fullname: string;
    phone: string;
    avatarUrl: string | null;
    tripCount: number;
    completedTrips: number;
    revenue: number;
    ratingAvg: number | null;
  }>;
  pendingAlerts: {
    pendingVerifications: number;
    pendingWithdrawals: number;
    pendingRefunds: number;
  };
}

export interface StatisticsViewProps {
  data: StatisticsData | null;
  isLoading: boolean;
  range: string;
  fromDate: string;
  toDate: string;
  onChangeFilter: (next: { range: string; from?: string; to?: string }) => void;
  onRefresh: () => void;
  onNavigateTab: (tab: NavTab) => void;
}

const formatVND = (amount: number) => (amount || 0).toLocaleString('vi-VN') + ' ₫';
const formatShortVND = (amount: number) => {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1).replace(/\.0$/, '')}tr`;
  if (amount >= 1_000) return `${Math.round(amount / 1_000)}k`;
  return String(amount);
};

export const StatisticsView: React.FC<StatisticsViewProps> = ({
  data,
  isLoading,
  range,
  fromDate,
  toDate,
  onChangeFilter,
  onRefresh,
  onNavigateTab,
}) => {
  const [hoveredCashIdx, setHoveredCashIdx] = useState<number | null>(null);
  const [hoveredTripIdx, setHoveredTripIdx] = useState<number | null>(null);
  const [customFrom, setCustomFrom] = useState(fromDate);
  const [customTo, setCustomTo] = useState(toDate);

  const series = data?.dailySeries || [];

  const maxCash = useMemo(() => {
    let maxVal = 100_000;
    for (const pt of series) {
      maxVal = Math.max(maxVal, pt.revenue, pt.refunds, pt.withdrawals);
    }
    return maxVal;
  }, [series]);

  const maxTripCount = useMemo(() => {
    let maxVal = 4;
    for (const pt of series) {
      maxVal = Math.max(maxVal, pt.trips, pt.bookings);
    }
    return maxVal;
  }, [series]);

  const handleExportCsv = () => {
    if (!data || series.length === 0) {
      alert('Không có dữ liệu thống kê để xuất.');
      return;
    }
    const headers = [
      'Ngay',
      'Doanh thu ve (VND)',
      'Hoan tien khach (VND)',
      'Giai ngan tai xe (VND)',
      'So chuyen di',
      'So luot dat ve',
    ];
    const rows = series.map((pt) =>
      [pt.date, pt.revenue, pt.refunds, pt.withdrawals, pt.trips, pt.bookings].join(','),
    );
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `SmartRide-Statistics-${data.period.from}-to-${data.period.to}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Donut segments for trip status
  const statusSegments = useMemo(() => {
    const bd = data?.tripStatusBreakdown;
    if (!bd) return [];
    const items = [
      { key: 'COMPLETED', label: 'Hoàn thành', count: bd.COMPLETED, color: '#059669' },
      { key: 'IN_PROGRESS', label: 'Đang chạy', count: bd.IN_PROGRESS, color: '#2563EB' },
      { key: 'PUBLISHED', label: 'Đang mở đặt', count: bd.PUBLISHED, color: '#0EA5E9' },
      { key: 'CANCELLED', label: 'Đã huỷ', count: bd.CANCELLED, color: '#EF4444' },
      { key: 'OTHER', label: 'Nháp / Hết hạn', count: bd.OTHER, color: '#94A3B8' },
    ];
    const total = items.reduce((s, i) => s + i.count, 0);
    let offset = 0;
    const circumference = 2 * Math.PI * 52;
    return items.map((item) => {
      const pct = total > 0 ? item.count / total : 0;
      const dash = pct * circumference;
      const seg = { ...item, pct: Math.round(pct * 100), dash, offset, circumference };
      offset += dash;
      return seg;
    });
  }, [data]);

  const totalTripsForDonut = useMemo(
    () => statusSegments.reduce((s, i) => s + i.count, 0),
    [statusSegments],
  );

  const labelStep = Math.max(1, Math.ceil(series.length / 8));

  return (
    <>
      <PageHeader
        title="Thống kê & Phân tích Vận hành"
        description="Theo dõi doanh thu, dòng tiền, hiệu suất chuyến đi, tỷ lệ lấp đầy ghế và top tuyến đường / tài xế nổi bật."
        breadcrumbs={[{ label: 'Hệ thống' }, { label: 'Thống kê' }]}
        actions={
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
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
              icon={<Download size={14} />}
              onClick={handleExportCsv}
              disabled={!data}
              style={{ backgroundColor: '#059669', borderColor: '#059669' }}
            >
              Xuất báo cáo (CSV)
            </Button>
          </div>
        }
      />

      <div className="content-body">
        {/* ── Thanh lọc thời gian ── */}
        <div
          className="card"
          style={{
            padding: '12px 16px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Calendar size={14} color="#059669" />
              Khoảng thời gian:
            </span>
            {[
              { id: 'today', label: 'Hôm nay' },
              { id: '7d', label: '7 ngày qua' },
              { id: '30d', label: '30 ngày qua' },
              { id: 'month', label: 'Tháng này' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeFilter({ range: opt.id })}
                style={{
                  padding: '6px 12px',
                  borderRadius: 'var(--radius-sm)',
                  border: range === opt.id ? '1px solid #059669' : '1px solid var(--color-border)',
                  background: range === opt.id ? '#ECFDF5' : '#FFFFFF',
                  color: range === opt.id ? '#065F46' : 'var(--color-text-muted)',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              style={{
                padding: '5px 8px',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                fontSize: '12.5px',
              }}
            />
            <span style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>đến</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              style={{
                padding: '5px 8px',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                fontSize: '12.5px',
              }}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                if (customFrom && customTo) {
                  onChangeFilter({ range: 'custom', from: customFrom, to: customTo });
                }
              }}
            >
              Áp dụng
            </Button>
          </div>
        </div>

        {/* ── Cảnh báo việc cần xử lý ── */}
        {data &&
          (data.pendingAlerts.pendingVerifications > 0 ||
            data.pendingAlerts.pendingWithdrawals > 0 ||
            data.pendingAlerts.pendingRefunds > 0) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                flexWrap: 'wrap',
                padding: '10px 16px',
                marginBottom: '20px',
                backgroundColor: '#FFFBEB',
                border: '1px solid #FDE68A',
                borderRadius: 'var(--radius-sm)',
                fontSize: '13px',
                color: '#92400E',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                <AlertCircle size={15} />
                Cần xử lý ngay:
              </span>
              {data.pendingAlerts.pendingVerifications > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('verifications')}
                  style={alertPillStyle}
                >
                  {data.pendingAlerts.pendingVerifications} hồ sơ tài xế chờ duyệt <ArrowRight size={12} />
                </button>
              )}
              {data.pendingAlerts.pendingWithdrawals > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('withdrawals')}
                  style={alertPillStyle}
                >
                  {data.pendingAlerts.pendingWithdrawals} yêu cầu rút tiền chờ chuyển <ArrowRight size={12} />
                </button>
              )}
              {data.pendingAlerts.pendingRefunds > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('refunds')}
                  style={alertPillStyle}
                >
                  {data.pendingAlerts.pendingRefunds} yêu cầu hoàn tiền khách <ArrowRight size={12} />
                </button>
              )}
            </div>
          )}

        {/* ── 4 KPI Cards ── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: '16px',
            marginBottom: '20px',
          }}
        >
          {/* KPI 1: Doanh thu ròng */}
          <div
            style={{
              background: 'linear-gradient(135deg, #064E3B 0%, #047857 100%)',
              borderRadius: 'var(--radius-sm)',
              padding: '18px 20px',
              color: '#FFFFFF',
              border: '1px solid #059669',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '13px', opacity: 0.9, fontWeight: 500 }}>Doanh thu ròng</span>
              <TrendingUp size={18} />
            </div>
            <div style={{ fontSize: '23px', fontWeight: 700, letterSpacing: '-0.5px' }}>
              {formatVND(data?.kpis.netRevenue || 0)}
            </div>
            <div style={{ fontSize: '11.5px', opacity: 0.88, marginTop: '6px' }}>
              Thu vé: {formatVND(data?.kpis.grossRevenue || 0)} • Hoàn: {formatVND(data?.kpis.refundedAmount || 0)}
            </div>
          </div>

          {/* KPI 2: Chuyến đi & Tỷ lệ lấp đầy */}
          <div style={kpiCardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '13px', color: 'var(--color-text-muted)', fontWeight: 500 }}>
                Chuyến đi & Lấp đầy ghế
              </span>
              <div style={kpiIconBox('#EFF6FF')}>
                <Car size={17} color="#2563EB" />
              </div>
            </div>
            <div style={{ fontSize: '23px', fontWeight: 700, color: 'var(--color-text)' }}>
              {data?.kpis.totalTrips || 0}{' '}
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#2563EB' }}>
                ({data?.kpis.avgSeatOccupancyPct || 0}% lấp đầy)
              </span>
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--color-text-muted)', marginTop: '6px' }}>
              Hoàn thành: <strong>{data?.kpis.completedTrips || 0}</strong> • Huỷ:{' '}
              <strong>{data?.kpis.cancelledTrips || 0}</strong>
            </div>
          </div>

          {/* KPI 3: Đặt vé & Tỷ lệ huỷ */}
          <div style={kpiCardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '13px', color: 'var(--color-text-muted)', fontWeight: 500 }}>
                Lượt đặt vé & Huỷ vé
              </span>
              <div style={kpiIconBox('#FEF3C7')}>
                <Ticket size={17} color="#D97706" />
              </div>
            </div>
            <div style={{ fontSize: '23px', fontWeight: 700, color: 'var(--color-text)' }}>
              {data?.kpis.totalBookings || 0}{' '}
              <span style={{ fontSize: '13px', fontWeight: 600, color: '#D97706' }}>
                ({data?.kpis.cancellationRatePct || 0}% huỷ)
              </span>
            </div>
            <div style={{ fontSize: '11.5px', color: 'var(--color-text-muted)', marginTop: '6px' }}>
              Đã giải ngân tài xế: <strong>{formatVND(data?.kpis.withdrawnAmount || 0)}</strong>
            </div>
          </div>

          {/* KPI 4: Người dùng & Tài xế mới */}
          <div style={kpiCardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
              <span style={{ fontSize: '13px', color: 'var(--color-text-muted)', fontWeight: 500 }}>
                Người dùng & Tài xế mới
              </span>
              <div style={kpiIconBox('#ECFDF5')}>
                <Users size={17} color="#059669" />
              </div>
            </div>
            <div style={{ fontSize: '23px', fontWeight: 700, color: 'var(--color-text)' }}>
              +{data?.kpis.newUsers || 0}{' '}
              <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--color-text-muted)' }}>người dùng</span>
            </div>
            <div style={{ fontSize: '11.5px', color: '#059669', marginTop: '6px', fontWeight: 500 }}>
              Trong đó <strong>+{data?.kpis.newDrivers || 0}</strong> đối tác tài xế mới
            </div>
          </div>
        </div>

        {/* ── Hàng Biểu đồ: Dòng tiền theo ngày + Cơ cấu trạng thái chuyến ── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '2fr 1fr',
            gap: '16px',
            marginBottom: '20px',
          }}
        >
          {/* Biểu đồ Dòng tiền theo ngày */}
          <div className="card" style={{ padding: '18px 20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: 'var(--color-text)' }}>
                  Dòng tiền theo ngày
                </h3>
                <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                  So sánh doanh thu vé, hoàn tiền khách và giải ngân tài xế
                </div>
              </div>
              <div style={{ display: 'flex', gap: '12px', fontSize: '11.5px', fontWeight: 600 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#059669' }}>
                  <span style={{ width: 9, height: 9, borderRadius: 2, background: '#059669' }} /> Thu vé
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#D97706' }}>
                  <span style={{ width: 9, height: 9, borderRadius: 2, background: '#F59E0B' }} /> Hoàn khách
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#2563EB' }}>
                  <span style={{ width: 9, height: 9, borderRadius: 2, background: '#3B82F6' }} /> Rút tiền TX
                </span>
              </div>
            </div>

            {series.length === 0 ? (
              <EmptyState title="Chưa có dữ liệu" description="Không có phát sinh dòng tiền trong khoảng thời gian này." />
            ) : (
              <div style={{ position: 'relative' }}>
                <svg viewBox="0 0 680 230" style={{ width: '100%', height: '230px', overflow: 'visible' }}>
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = 185 - ratio * 155;
                    return (
                      <g key={ratio}>
                        <line x1="48" y1={y} x2="668" y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                        <text x="42" y={y + 4} textAnchor="end" fontSize="10" fill="#64748B">
                          {formatShortVND(Math.round(maxCash * ratio))}
                        </text>
                      </g>
                    );
                  })}

                  {series.map((pt, idx) => {
                    const groupW = 620 / series.length;
                    const x0 = 48 + idx * groupW;
                    const barW = Math.max(2, Math.min(10, (groupW - 4) / 3));
                    const centerOffset = (groupW - barW * 3) / 2;

                    const hRev = (pt.revenue / maxCash) * 155;
                    const hRef = (pt.refunds / maxCash) * 155;
                    const hWith = (pt.withdrawals / maxCash) * 155;

                    return (
                      <g
                        key={pt.date}
                        onMouseEnter={() => setHoveredCashIdx(idx)}
                        onMouseLeave={() => setHoveredCashIdx(null)}
                        style={{ cursor: 'pointer' }}
                      >
                        <rect
                          x={x0}
                          y={20}
                          width={groupW}
                          height={170}
                          fill={hoveredCashIdx === idx ? 'rgba(15, 23, 42, 0.04)' : 'transparent'}
                        />
                        <rect
                          x={x0 + centerOffset}
                          y={185 - hRev}
                          width={barW}
                          height={Math.max(hRev, pt.revenue > 0 ? 2 : 0)}
                          rx="2"
                          fill="#059669"
                        />
                        <rect
                          x={x0 + centerOffset + barW}
                          y={185 - hRef}
                          width={barW}
                          height={Math.max(hRef, pt.refunds > 0 ? 2 : 0)}
                          rx="2"
                          fill="#F59E0B"
                        />
                        <rect
                          x={x0 + centerOffset + barW * 2}
                          y={185 - hWith}
                          width={barW}
                          height={Math.max(hWith, pt.withdrawals > 0 ? 2 : 0)}
                          rx="2"
                          fill="#3B82F6"
                        />
                        {idx % labelStep === 0 && (
                          <text x={x0 + groupW / 2} y="205" textAnchor="middle" fontSize="10" fill="#64748B">
                            {pt.label}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>

                {hoveredCashIdx !== null && series[hoveredCashIdx] && (
                  <div style={tooltipBoxStyle}>
                    <strong>Ngày {series[hoveredCashIdx].label}</strong> ({series[hoveredCashIdx].date}) — Thu:{' '}
                    <span style={{ color: '#059669', fontWeight: 700 }}>
                      {formatVND(series[hoveredCashIdx].revenue)}
                    </span>{' '}
                    | Hoàn:{' '}
                    <span style={{ color: '#D97706', fontWeight: 700 }}>
                      {formatVND(series[hoveredCashIdx].refunds)}
                    </span>{' '}
                    | Rút TX:{' '}
                    <span style={{ color: '#2563EB', fontWeight: 700 }}>
                      {formatVND(series[hoveredCashIdx].withdrawals)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Biểu đồ Tròn Trạng thái Chuyến đi */}
          <div className="card" style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column' }}>
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: 'var(--color-text)' }}>
              Cơ cấu Trạng thái Chuyến
            </h3>
            <div style={{ fontSize: '12px', color: 'var(--color-text-muted)', marginBottom: '12px' }}>
              Tổng cộng {totalTripsForDonut} chuyến trong kỳ
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '8px 0 16px' }}>
              <svg width="140" height="140" viewBox="0 0 140 140">
                <circle cx="70" cy="70" r="52" fill="none" stroke="#F1F5F9" strokeWidth="18" />
                {totalTripsForDonut > 0 &&
                  statusSegments.map((seg) => (
                    <circle
                      key={seg.key}
                      cx="70"
                      cy="70"
                      r="52"
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="18"
                      strokeDasharray={`${seg.dash} ${seg.circumference - seg.dash}`}
                      strokeDashoffset={-seg.offset}
                      transform="rotate(-90 70 70)"
                    />
                  ))}
                <text x="70" y="68" textAnchor="middle" fontSize="20" fontWeight="700" fill="#0F172A">
                  {totalTripsForDonut}
                </text>
                <text x="70" y="84" textAnchor="middle" fontSize="11" fill="#64748B">
                  chuyến
                </text>
              </svg>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: 'auto' }}>
              {statusSegments.map((seg) => (
                <div
                  key={seg.key}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px' }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--color-text)' }}>
                    <span style={{ width: 10, height: 10, borderRadius: '50%', background: seg.color }} />
                    {seg.label}
                  </span>
                  <span style={{ fontWeight: 600, color: 'var(--color-text)' }}>
                    {seg.count} <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>({seg.pct}%)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ── Biểu đồ Chuyến đi & Lượt đặt vé theo ngày ── */}
        <div className="card" style={{ padding: '18px 20px', marginBottom: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 700, color: 'var(--color-text)' }}>
                Số Chuyến đi & Lượt đặt vé theo ngày
              </h3>
              <div style={{ fontSize: '12px', color: 'var(--color-text-muted)' }}>
                Theo dõi xu hướng nhu cầu đặt xe của hành khách
              </div>
            </div>
            <div style={{ display: 'flex', gap: '14px', fontSize: '11.5px', fontWeight: 600 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#2563EB' }}>
                <span style={{ width: 12, height: 3, background: '#2563EB' }} /> Chuyến đi
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#059669' }}>
                <span style={{ width: 12, height: 3, background: '#059669' }} /> Lượt đặt vé
              </span>
            </div>
          </div>

          {series.length > 0 && (
            <div style={{ position: 'relative' }}>
              <svg viewBox="0 0 960 190" style={{ width: '100%', height: '190px', overflow: 'visible' }}>
                {[0, 0.5, 1].map((ratio) => {
                  const y = 150 - ratio * 125;
                  return (
                    <g key={ratio}>
                      <line x1="36" y1={y} x2="944" y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                      <text x="30" y={y + 4} textAnchor="end" fontSize="10" fill="#64748B">
                        {Math.round(maxTripCount * ratio)}
                      </text>
                    </g>
                  );
                })}

                {series.length > 1 && (
                  <>
                    <polyline
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth="2.5"
                      points={series
                        .map((pt, idx) => {
                          const x = 36 + (idx / (series.length - 1)) * 908;
                          const y = 150 - (pt.trips / maxTripCount) * 125;
                          return `${x},${y}`;
                        })
                        .join(' ')}
                    />
                    <polyline
                      fill="none"
                      stroke="#059669"
                      strokeWidth="2.5"
                      points={series
                        .map((pt, idx) => {
                          const x = 36 + (idx / (series.length - 1)) * 908;
                          const y = 150 - (pt.bookings / maxTripCount) * 125;
                          return `${x},${y}`;
                        })
                        .join(' ')}
                    />
                  </>
                )}

                {series.map((pt, idx) => {
                  const x =
                    series.length === 1
                      ? 490
                      : 36 + (idx / (series.length - 1)) * 908;
                  const yTrip = 150 - (pt.trips / maxTripCount) * 125;
                  const yBook = 150 - (pt.bookings / maxTripCount) * 125;
                  return (
                    <g
                      key={pt.date}
                      onMouseEnter={() => setHoveredTripIdx(idx)}
                      onMouseLeave={() => setHoveredTripIdx(null)}
                      style={{ cursor: 'pointer' }}
                    >
                      <circle cx={x} cy={yTrip} r={hoveredTripIdx === idx ? 5 : 3} fill="#2563EB" />
                      <circle cx={x} cy={yBook} r={hoveredTripIdx === idx ? 5 : 3} fill="#059669" />
                      {idx % labelStep === 0 && (
                        <text x={x} y="172" textAnchor="middle" fontSize="10" fill="#64748B">
                          {pt.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {hoveredTripIdx !== null && series[hoveredTripIdx] && (
                <div style={tooltipBoxStyle}>
                  <strong>Ngày {series[hoveredTripIdx].label}</strong> ({series[hoveredTripIdx].date}) — Chuyến đi:{' '}
                  <strong style={{ color: '#2563EB' }}>{series[hoveredTripIdx].trips}</strong> | Lượt đặt vé:{' '}
                  <strong style={{ color: '#059669' }}>{series[hoveredTripIdx].bookings}</strong>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Top 5 Tuyến đường & Top 5 Tài xế ── */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '16px',
          }}
        >
          {/* Top Tuyến đường */}
          <div className="card">
            <div className="card-header">
              <div className="card-title-group">
                <h2 className="card-title-text" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <MapPin size={16} color="#059669" />
                  Top Tuyến đường Phổ biến
                </h2>
              </div>
            </div>
            <div className="table-responsive">
              <table className="table-enterprise">
                <thead>
                  <tr>
                    <th>Tuyến đường</th>
                    <th style={{ textAlign: 'right' }}>Chuyến</th>
                    <th style={{ textAlign: 'right' }}>Khách</th>
                    <th style={{ textAlign: 'right' }}>Doanh thu</th>
                  </tr>
                </thead>
                <tbody>
                  {!data || data.topRoutes.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', padding: '24px', color: 'var(--color-text-muted)' }}>
                        Chưa có dữ liệu tuyến đường trong kỳ
                      </td>
                    </tr>
                  ) : (
                    data.topRoutes.map((r, i) => (
                      <tr key={r.route}>
                        <td style={{ fontWeight: 600 }}>
                          <span style={{ color: 'var(--color-text-muted)', marginRight: '6px' }}>#{i + 1}</span>
                          {r.route}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>{r.tripCount}</td>
                        <td style={{ textAlign: 'right' }}>{r.passengerCount}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#059669' }}>
                          {formatVND(r.revenue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top Tài xế */}
          <div className="card">
            <div className="card-header">
              <div className="card-title-group">
                <h2 className="card-title-text" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <Star size={16} color="#D97706" />
                  Top Đối tác Tài xế Nổi bật
                </h2>
              </div>
            </div>
            <div className="table-responsive">
              <table className="table-enterprise">
                <thead>
                  <tr>
                    <th>Tài xế</th>
                    <th style={{ textAlign: 'right' }}>Chuyến</th>
                    <th style={{ textAlign: 'right' }}>Đánh giá</th>
                    <th style={{ textAlign: 'right' }}>Doanh thu</th>
                  </tr>
                </thead>
                <tbody>
                  {!data || data.topDrivers.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', padding: '24px', color: 'var(--color-text-muted)' }}>
                        Chưa có dữ liệu tài xế trong kỳ
                      </td>
                    </tr>
                  ) : (
                    data.topDrivers.map((d) => (
                      <tr key={d.driverId}>
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{d.fullname}</div>
                          <div style={{ fontSize: '11.5px', color: 'var(--color-text-muted)' }}>{d.phone || '—'}</div>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 600 }}>
                          {d.completedTrips}/{d.tripCount}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {d.ratingAvg !== null ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 600, color: '#D97706' }}>
                              <Star size={12} fill="#F59E0B" color="#F59E0B" />
                              {d.ratingAvg}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--color-text-muted)' }}>—</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: '#059669' }}>
                          {formatVND(d.revenue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

const kpiCardStyle: React.CSSProperties = {
  backgroundColor: '#FFFFFF',
  borderRadius: 'var(--radius-sm)',
  padding: '18px 20px',
  border: '1px solid var(--color-border)',
  boxShadow: '0 1px 2px rgba(0, 0, 0, 0.04)',
};

const kpiIconBox = (bg: string): React.CSSProperties => ({
  width: '32px',
  height: '32px',
  borderRadius: 'var(--radius-sm)',
  backgroundColor: bg,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
});

const alertPillStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  padding: '4px 10px',
  borderRadius: '999px',
  border: '1px solid #F59E0B',
  backgroundColor: '#FFFFFF',
  color: '#92400E',
  fontSize: '12px',
  fontWeight: 600,
  cursor: 'pointer',
};

const tooltipBoxStyle: React.CSSProperties = {
  marginTop: '6px',
  padding: '6px 10px',
  backgroundColor: '#F8FAFC',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  fontSize: '12px',
  color: 'var(--color-text)',
};
