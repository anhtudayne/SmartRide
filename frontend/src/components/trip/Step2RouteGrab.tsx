/**
 * SmartRide — Step2RouteGrab Component
 *
 * Màn hình hiển thị DUY NHẤT 1 TUYẾN ĐƯỜNG TỐI ƯU NHẤT CHO XE Ô TÔ:
 * - Bản đồ 2D VietMap toàn màn hình hiển thị trọn vẹn lộ trình tối ưu nhất
 * - Khung Bottom Sheet gọn gàng hiển thị thông số: Thời gian, Khoảng cách, Cao tốc, Điểm đón & trả
 * - Camera bản đồ ỔN ĐỊNH: Không bị zoom ra zoom vào giật lag
 * - Nút Quay lại & Tiếp tục tích hợp cố định ở đáy Bottom Sheet
 */

import React, { useRef, useMemo, useEffect, useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import polyline from '@mapbox/polyline';

import {
  BRAND_COLOR,
  TEXT_PRIMARY,
  TEXT_SECONDARY,
  Colors,
} from '@/constants/colors';
import { Shadows } from '@/constants/shadows';
import { VIETMAP_CONFIG } from '@/constants/config';
import { SmartMapView, SmartMapViewRefHandle, MarkerPoint } from '@/components/map/SmartMapView';
import { CustomBottomSheet } from '@/components/common/CustomBottomSheet';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

// Snap points cho Bottom Sheet hiển thị 1 tuyến tối ưu
const SHEET_COLLAPSED_HEIGHT = 220;
const SHEET_EXPANDED_HEIGHT = 340;

export interface Step2RouteGrabProps {
  routeOptions?: any;
  isLoading: boolean;
  selectedIndex: number;
  onSelect: (index: number) => void;
  origin: {
    address: string;
    lat: number;
    lng: number;
  };
  destination: {
    address: string;
    lat: number;
    lng: number;
  };
  onBack: () => void;
  onNext: () => void;
  onRetry?: () => void;
  insetsBottom?: number;
}

export const Step2RouteGrab: React.FC<Step2RouteGrabProps> = ({
  routeOptions,
  isLoading,
  selectedIndex,
  onSelect,
  origin,
  destination,
  onBack,
  onNext,
  onRetry,
  insetsBottom = 0,
}) => {
  const mapRef = useRef<SmartMapViewRefHandle>(null);

  // Chuẩn hoá danh sách các tuyến đường (chỉ lấy tuyến đầu tiên tối ưu nhất)
  const routes = useMemo(() => {
    if (!routeOptions) return [];
    if (Array.isArray(routeOptions)) return routeOptions;
    if (Array.isArray(routeOptions.routes)) return routeOptions.routes;
    return [];
  }, [routeOptions]);

  // Luôn luôn là tuyến tối ưu nhất (index 0)
  const selectedRoute = routes[0];

  // Tự động set selectedIndex = 0 nếu chưa được set
  useEffect(() => {
    if (routes.length > 0 && selectedIndex !== 0) {
      onSelect(0);
    }
  }, [routes.length, selectedIndex, onSelect]);

  // Giải mã Polyline tuyến đường tối ưu (hỗ trợ an toàn cả dạng chuỗi mã hoá và mảng toạ độ)
  const routeCoordinates = useMemo<[number, number][]>(() => {
    if (!selectedRoute?.polyline) return [];
    if (Array.isArray(selectedRoute.polyline)) {
      return selectedRoute.polyline.map((pt: any) => {
        if (Array.isArray(pt)) {
          // Chuẩn [lng, lat]: nếu pt[0] > 50 (Việt Nam lng ~102-110, lat ~8-24)
          return (pt[0] > 50 ? [pt[0], pt[1]] : [pt[1], pt[0]]) as [number, number];
        }
        if (pt && typeof pt === 'object' && 'lat' in pt && 'lng' in pt) {
          return [pt.lng, pt.lat] as [number, number];
        }
        return pt;
      });
    }
    if (typeof selectedRoute.polyline === 'string') {
      try {
        const decoded = polyline.decode(selectedRoute.polyline);
        return decoded.map(([lat, lng]: [number, number]) => [lng, lat] as [number, number]);
      } catch {
        return [];
      }
    }
    return [];
  }, [selectedRoute?.polyline]);

  // Markers cho điểm xuất phát và điểm đến
  const mapMarkers = useMemo<MarkerPoint[]>(() => {
    const list: MarkerPoint[] = [];
    if (origin.lat && origin.lng) {
      list.push({
        id: 'step2_origin',
        lat: origin.lat,
        lng: origin.lng,
        title: origin.address || 'Điểm xuất phát',
        type: 'origin',
        color: '#10B981',
      });
    }
    if (destination.lat && destination.lng) {
      list.push({
        id: 'step2_dest',
        lat: destination.lat,
        lng: destination.lng,
        title: destination.address || 'Điểm đến',
        type: 'destination',
        color: '#EF4444',
      });
    }
    return list;
  }, [origin, destination]);

  // Căn chỉnh camera vừa vặn toàn bộ tuyến đường (CỐ ĐỊNH padding, KHÔNG phụ thuộc kéo sheet)
  const fitRouteOnMap = useCallback(() => {
    if (!mapRef.current) return;

    if (routeCoordinates.length > 1) {
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;

      routeCoordinates.forEach(([lng, lat]) => {
        if (lng < minLng) minLng = lng;
        if (lng > maxLng) maxLng = lng;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      });

      // Padding cố định để route nằm gọn phía trên Bottom Sheet
      mapRef.current.fitBounds(
        [maxLng, maxLat],
        [minLng, minLat],
        [80, 50, SHEET_COLLAPSED_HEIGHT + 30, 50],
        900
      );
    } else if (origin.lat && origin.lng && destination.lat && destination.lng) {
      const ne: [number, number] = [
        Math.max(origin.lng, destination.lng),
        Math.max(origin.lat, destination.lat),
      ];
      const sw: [number, number] = [
        Math.min(origin.lng, destination.lng),
        Math.min(origin.lat, destination.lat),
      ];
      mapRef.current.fitBounds(ne, sw, [80, 50, SHEET_COLLAPSED_HEIGHT + 30, 50], 900);
    }
  }, [routeCoordinates, origin, destination]);

  // Chỉ fitBounds 1 lần khi vừa tải lộ trình
  useEffect(() => {
    const timer = setTimeout(() => {
      fitRouteOnMap();
    }, 400);
    return () => clearTimeout(timer);
  }, [routeCoordinates.length]);

  if (isLoading) {
    return (
      <View style={styles.loadingWrapper}>
        <ActivityIndicator size="large" color={BRAND_COLOR} />
        <Text style={styles.loadingTitle}>Đang tải tuyến đường tối ưu...</Text>
        <Text style={styles.loadingSubtitle}>
          Đang tính toán lộ trình nhanh nhất cho xe ô tô qua VietMap Engine
        </Text>
      </View>
    );
  }

  const isInvalidRoute =
    !selectedRoute ||
    (selectedRoute.distanceM || 0) === 0 ||
    !selectedRoute.polyline ||
    (Array.isArray(selectedRoute.polyline) && selectedRoute.polyline.length === 0);

  if (isInvalidRoute) {
    return (
      <View style={styles.emptyWrapper}>
        <Ionicons name="warning-outline" size={48} color={Colors.warning.main} />
        <Text style={styles.emptyTitle}>Không tìm thấy tuyến đường hợp lệ</Text>
        <Text style={styles.emptySubtitle}>
          Không thể tính toán khoảng cách hoặc lộ trình phù hợp giữa hai điểm đã chọn (khoảng cách 0.0 km hoặc toạ độ trùng lặp). Vui lòng chọn lại điểm đi và điểm đến.
        </Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {onRetry && (
            <TouchableOpacity
              style={[
                styles.emptyBackBtn,
                { backgroundColor: '#F3F4F6', borderWidth: 1, borderColor: '#D1D5DB' },
              ]}
              onPress={onRetry}
            >
              <Ionicons name="refresh" size={18} color={TEXT_PRIMARY} style={{ marginRight: 6 }} />
              <Text style={[styles.emptyBackBtnText, { color: TEXT_PRIMARY }]}>Thử lại</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.emptyBackBtn} onPress={onBack}>
            <Ionicons name="arrow-back" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.emptyBackBtnText}>Quay lại Bước 1</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* ─── 1. BẢN ĐỒ 2D VIETMAP TOÀN MÀN HÌNH ─── */}
      <View style={styles.mapContainer}>
        <SmartMapView
          ref={mapRef}
          styleURL={VIETMAP_CONFIG.STYLE_URL}
          initialCenter={origin.lng && origin.lat ? [origin.lng, origin.lat] : [108.7924, 15.1205]}
          initialZoom={7}
          markers={mapMarkers}
          routeCoordinates={routeCoordinates}
          routeColor={BRAND_COLOR}
        />

        {/* Nút thao tác nhanh trên bản đồ (Phía trên bên phải) */}
        <View style={styles.mapFloatingActions}>
          <TouchableOpacity
            style={styles.floatingActionBtn}
            onPress={fitRouteOnMap}
            activeOpacity={0.8}
          >
            <Ionicons name="locate-outline" size={20} color={BRAND_COLOR} />
          </TouchableOpacity>
        </View>

        {/* Badge tóm tắt thông số tuyến đường nổi trên bản đồ */}
        <View style={styles.topRoutePill}>
          <View style={styles.topRoutePillDot} />
          <Text style={styles.topRoutePillText}>
            {(selectedRoute.distanceM / 1000).toFixed(1)} km •{' '}
            {Math.floor(selectedRoute.durationSec / 3600) > 0
              ? `${Math.floor(selectedRoute.durationSec / 3600)}h${Math.round((selectedRoute.durationSec % 3600) / 60)}p`
              : `${Math.round(selectedRoute.durationSec / 60)} phút`}
          </Text>
        </View>
      </View>

      {/* ─── 2. KHUNG BOTTOM SHEET HIỂN THỊ TUYẾN ĐƯỜNG TỐI ƯU DUY NHẤT ─── */}
      <CustomBottomSheet
        snapPoints={[SHEET_COLLAPSED_HEIGHT, SHEET_EXPANDED_HEIGHT]}
        initialIndex={0}
        renderHeader={(isExpanded, toggleSnap) => (
          <TouchableOpacity
            style={styles.sheetHeader}
            onPress={toggleSnap}
            activeOpacity={0.85}
          >
            <View style={styles.sheetHeaderLeft}>
              <View style={styles.headerIconWrap}>
                <Ionicons name="navigate" size={18} color={BRAND_COLOR} />
              </View>
              <View>
                <Text style={styles.sheetTitle}>Tuyến đường tối ưu cho ô tô</Text>
                <Text style={styles.sheetSubtitle}>
                  {isExpanded
                    ? 'Vuốt xuống để thu gọn Bottom Sheet'
                    : 'Lộ trình nhanh nhất được tính toán tự động'}
                </Text>
              </View>
            </View>

            <View style={styles.toggleChevron}>
              <Ionicons
                name={isExpanded ? 'chevron-down' : 'chevron-up'}
                size={20}
                color="#6B7280"
              />
            </View>
          </TouchableOpacity>
        )}
        renderFooter={() => (
          <View style={[styles.actionButtonsRow, { paddingBottom: Math.max(insetsBottom, 14) }]}>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={onBack}
              activeOpacity={0.75}
            >
              <Ionicons name="chevron-back" size={18} color={BRAND_COLOR} />
              <Text style={styles.backBtnText}>Quay lại</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.nextBtn}
              onPress={onNext}
              activeOpacity={0.85}
            >
              <Text style={styles.nextBtnText}>Tiếp tục</Text>
              <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        )}
      >
        {/* Nội dung chi tiết tuyến tối ưu duy nhất */}
        <ScrollView
          style={styles.sheetScrollView}
          contentContainerStyle={styles.sheetScrollContent}
          showsVerticalScrollIndicator={false}
        >
          {(() => {
            const km = (selectedRoute.distanceM / 1000).toFixed(1);
            const hours = Math.floor(selectedRoute.durationSec / 3600);
            const mins = Math.round((selectedRoute.durationSec % 3600) / 60);

            return (
              <View style={[styles.routeCard, styles.routeCardSelected]}>
                {/* Header thẻ: Tên tuyến & Huy hiệu tối ưu */}
                <View style={styles.routeCardHeader}>
                  <View style={[styles.routeBadge, styles.routeBadgeSelected]}>
                    <Text style={[styles.routeBadgeText, styles.routeBadgeTextSelected]}>
                      🚀 Tuyến tối ưu nhất (Khuyên dùng)
                    </Text>
                  </View>
                  <Ionicons
                    name="checkmark-circle"
                    size={22}
                    color={BRAND_COLOR}
                  />
                </View>

                {/* Thông số: Thời gian & Cự ly */}
                <View style={styles.routeStatsRow}>
                  <View style={styles.routeStatItem}>
                    <Ionicons
                      name="time"
                      size={18}
                      color={BRAND_COLOR}
                    />
                    <Text style={[styles.routeStatText, { color: BRAND_COLOR }]}>
                      {hours > 0 ? `${hours}h${mins > 0 ? `${mins}p` : ''}` : `${mins}p`}
                    </Text>
                  </View>

                  <View style={styles.routeStatDivider} />

                  <View style={styles.routeStatItem}>
                    <Ionicons
                      name="navigate-circle"
                      size={18}
                      color={BRAND_COLOR}
                    />
                    <Text style={[styles.routeStatText, { color: BRAND_COLOR }]}>
                      {km} km
                    </Text>
                  </View>
                </View>

                {/* Nhãn tính chất: Cao tốc & Thông thoáng */}
                <View style={styles.routeTagsRow}>
                  {selectedRoute.hasToll && (
                    <View style={styles.tagToll}>
                      <Text style={styles.tagTollText}>💰 Cao tốc</Text>
                    </View>
                  )}
                  {!selectedRoute.hasToll && (
                    <View style={styles.tagNoToll}>
                      <Text style={styles.tagNoTollText}>🛣️ Tuyến tiêu chuẩn</Text>
                    </View>
                  )}
                  {selectedRoute.hasCongestion ? (
                    <View style={styles.tagCongested}>
                      <Text style={styles.tagCongestedText}>⚠️ Có kẹt xe</Text>
                    </View>
                  ) : (
                    <View style={styles.tagClear}>
                      <Text style={styles.tagClearText}>✅ Thông thoáng</Text>
                    </View>
                  )}
                </View>

                {/* Chặng hành trình chi tiết */}
                <View style={styles.routePointsInfo}>
                  <View style={styles.routePointItem}>
                    <View style={styles.originPointDot} />
                    <Text style={styles.routePointText} numberOfLines={1}>
                      {origin.address || 'Điểm xuất phát'}
                    </Text>
                  </View>
                  <View style={styles.routePointConnector} />
                  <View style={styles.routePointItem}>
                    <View style={styles.destPointDot} />
                    <Text style={styles.routePointText} numberOfLines={1}>
                      {destination.address || 'Điểm đến'}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })()}
        </ScrollView>
      </CustomBottomSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#F9FAFB',
  },
  mapContainer: {
    flex: 1,
    position: 'relative',
  },
  loadingWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    padding: 24,
  },
  loadingTitle: {
    marginTop: 16,
    fontSize: 16,
    fontWeight: '700',
    color: TEXT_PRIMARY,
  },
  loadingSubtitle: {
    marginTop: 6,
    fontSize: 13,
    color: TEXT_SECONDARY,
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyWrapper: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    padding: 32,
  },
  emptyTitle: {
    marginTop: 16,
    fontSize: 18,
    fontWeight: '700',
    color: TEXT_PRIMARY,
  },
  emptySubtitle: {
    marginTop: 8,
    fontSize: 14,
    color: TEXT_SECONDARY,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  emptyBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  emptyBackBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 15,
  },

  // Nút nổi trên bản đồ
  mapFloatingActions: {
    position: 'absolute',
    right: 16,
    top: 20,
    gap: 10,
    zIndex: 10,
  },
  floatingActionBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    ...Shadows.md,
  },
  topRoutePill: {
    position: 'absolute',
    top: 20,
    left: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    zIndex: 10,
    ...Shadows.sm,
  },
  topRoutePillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: BRAND_COLOR,
    marginRight: 8,
  },
  topRoutePillText: {
    fontSize: 13,
    fontWeight: '700',
    color: TEXT_PRIMARY,
  },

  // Bottom Sheet Header
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 10,
  },
  sheetHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  headerIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#ECFDF5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  sheetTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: TEXT_PRIMARY,
  },
  sheetSubtitle: {
    fontSize: 12,
    color: TEXT_SECONDARY,
    marginTop: 1,
  },
  toggleChevron: {
    padding: 6,
  },

  // Thẻ tuyến tối ưu
  sheetScrollView: {
    flex: 1,
  },
  sheetScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 8,
  },
  routeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E5E7EB',
    padding: 14,
  },
  routeCardSelected: {
    borderColor: BRAND_COLOR,
    backgroundColor: '#F0FDF4',
  },
  routeCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  routeBadge: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  routeBadgeSelected: {
    backgroundColor: '#D1FAE5',
  },
  routeBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
  },
  routeBadgeTextSelected: {
    color: '#065F46',
  },
  routeStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  routeStatItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  routeStatText: {
    fontSize: 16,
    fontWeight: '700',
    color: TEXT_PRIMARY,
  },
  routeStatDivider: {
    width: 1,
    height: 14,
    backgroundColor: '#D1D5DB',
    marginHorizontal: 12,
  },
  routeTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  tagToll: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagTollText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#92400E',
  },
  tagNoToll: {
    backgroundColor: '#E0E7FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagNoTollText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#3730A3',
  },
  tagCongested: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagCongestedText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#991B1B',
  },
  tagClear: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagClearText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#065F46',
  },

  // Chi tiết chặng
  routePointsInfo: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  routePointItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  originPointDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  destPointDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  routePointConnector: {
    width: 1.5,
    height: 8,
    backgroundColor: '#D1D5DB',
    marginLeft: 3.2,
    marginVertical: 1,
  },
  routePointText: {
    fontSize: 12,
    color: '#4B5563',
    flex: 1,
  },

  // Nút hành động
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    gap: 12,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: BRAND_COLOR,
    backgroundColor: '#FFFFFF',
    gap: 4,
  },
  backBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: BRAND_COLOR,
  },
  nextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    borderRadius: 12,
    backgroundColor: BRAND_COLOR,
    gap: 6,
    ...Shadows.sm,
  },
  nextBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
