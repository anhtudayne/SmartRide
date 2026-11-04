/**
 * SmartRide — Passenger Trips Screen (Chuyến đi của bạn)
 *
 * Hiển thị danh sách đặt chỗ thực tế của Hành khách từ PostgreSQL (GET /api/bookings/me):
 * - Phân loại tab: Sắp khởi hành | Đã hoàn thành / Đã huỷ
 * - Thông tin chi tiết: Mã đặt chỗ, Giờ đón dự kiến, Điểm đón/trả, Tài xế & Xe đăng ký, Tổng tiền
 * - Cho phép huỷ đặt chỗ (POST /api/bookings/:id/cancel) và làm mới dữ liệu khi focus màn hình
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Clock,
  MapPin,
  Car,
  ShieldCheck,
  Users,
  Phone,
  XCircle,
  CheckCircle,
  Compass,
  MagnifyingGlass,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { tripService } from '@/services/tripService';

type PassengerBookingTab = 'UPCOMING' | 'HISTORY';

function formatVNTime(isoStr?: string): string {
  if (!isoStr) return '--:--';
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return isoStr;
  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  const month = (d.getMonth() + 1).toString().padStart(2, '0');
  const year = d.getFullYear();
  return `${hh}:${mm} • ${day}/${month}/${year}`;
}

export default function PassengerTripsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<PassengerBookingTab>('UPCOMING');
  const [bookings, setBookings] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const loadBookings = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const list = await tripService.getMyBookings();
      setBookings(list);
    } catch (err) {
      console.error('[PassengerTrips] Error loading bookings:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadBookings();
    }, [loadBookings]),
  );

  const onRefresh = useCallback(() => {
    setIsRefreshing(true);
    loadBookings(true);
  }, [loadBookings]);

  const handleCancelBooking = (bookingId: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert(
      'Huỷ đặt chỗ',
      'Bạn có chắc chắn muốn huỷ đặt chỗ trên chuyến xe này không?',
      [
        { text: 'Không', style: 'cancel' },
        {
          text: 'Xác nhận huỷ',
          style: 'destructive',
          onPress: async () => {
            try {
              await tripService.cancelBooking(bookingId, 'Hành khách đổi lịch trình');
              Toast.show({
                type: 'success',
                text1: 'Đã huỷ đặt chỗ',
                text2: `Booking #SR-${bookingId} đã được huỷ thành công`,
              });
              loadBookings(true);
            } catch (err: any) {
              Toast.show({
                type: 'error',
                text1: 'Không thể huỷ đặt chỗ',
                text2: err?.message || 'Vui lòng thử lại sau',
              });
            }
          },
        },
      ],
    );
  };

  const filteredBookings = bookings.filter((b) => {
    const isHistory =
      b.status === 'COMPLETED' ||
      b.status === 'CANCELLED' ||
      b.status === 'DROPPED_OFF' ||
      b.trip?.status === 'COMPLETED' ||
      b.trip?.status === 'CANCELLED';
    return activeTab === 'HISTORY' ? isHistory : !isHistory;
  });

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <LinearGradient
        colors={['rgba(0, 179, 125, 0.15)', 'rgba(0, 179, 125, 0.03)', 'transparent']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.ambientAura}
        pointerEvents="none"
      />

      {/* Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.headerTitle}>Chuyến đi của bạn</Text>
          <Text style={styles.headerSub}>Theo dõi vé đặt chỗ & lịch trình di chuyển</Text>
        </View>
        <Pressable
          onPress={() => router.push('/(passenger)/(home)/search' as any)}
          style={styles.findTripBtn}
        >
          <MagnifyingGlass size={16} color={Colors.neutral[0]} weight="bold" />
          <Text style={styles.findTripText}>Tìm chuyến</Text>
        </Pressable>
      </View>

      {/* Tabs */}
      <View style={styles.tabContainer}>
        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            setActiveTab('UPCOMING');
          }}
          style={[styles.tabBtn, activeTab === 'UPCOMING' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'UPCOMING' && styles.tabTextActive]}>
            Sắp khởi hành ({bookings.filter((b) => b.status !== 'COMPLETED' && b.status !== 'CANCELLED').length})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            Haptics.selectionAsync();
            setActiveTab('HISTORY');
          }}
          style={[styles.tabBtn, activeTab === 'HISTORY' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'HISTORY' && styles.tabTextActive]}>
            Lịch sử ({bookings.filter((b) => b.status === 'COMPLETED' || b.status === 'CANCELLED').length})
          </Text>
        </Pressable>
      </View>

      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={BRAND_COLOR} />
          <Text style={styles.loadingText}>Đang tải danh sách đặt chỗ...</Text>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={onRefresh}
              tintColor={BRAND_COLOR}
              colors={[BRAND_COLOR]}
            />
          }
        >
          {filteredBookings.length === 0 ? (
            <View style={styles.emptyBox}>
              <Compass size={60} color={BRAND_COLOR} weight="duotone" />
              <Text style={styles.emptyTitle}>
                {activeTab === 'UPCOMING'
                  ? 'Chưa có chuyến đi sắp tới'
                  : 'Chưa có lịch sử chuyến đi'}
              </Text>
              <Text style={styles.emptySub}>
                {activeTab === 'UPCOMING'
                  ? 'Hãy tìm và đặt chỗ trên các chuyến xe ghép liên tỉnh tối ưu lộ trình!'
                  : 'Các chuyến đi đã hoàn thành hoặc đã huỷ sẽ hiển thị tại đây.'}
              </Text>
              {activeTab === 'UPCOMING' && (
                <Pressable
                  onPress={() => router.push('/(passenger)/(home)/search' as any)}
                  style={styles.emptyActionBtn}
                >
                  <Text style={styles.emptyActionText}>Tìm chuyến ngay</Text>
                </Pressable>
              )}
            </View>
          ) : (
            filteredBookings.map((b) => {
              const driverName = b.trip?.driver?.user?.fullname || 'Tài xế SmartRide';
              const driverPhone = b.trip?.driver?.user?.account?.phone || '0904444444';
              const vehicle = b.trip?.vehicle;
              const vehicleLabel = vehicle
                ? `${vehicle.brand} ${vehicle.model} • ${vehicle.licensePlate}`
                : 'Xe 7 chỗ đã xác minh';
              const isCancelled = b.status === 'CANCELLED';
              const isCompleted = b.status === 'COMPLETED' || b.trip?.status === 'COMPLETED';
              const pickupTimeStr = formatVNTime(
                b.estimatedPickupTime || b.trip?.departureTime,
              );

              return (
                <View key={b.id} style={styles.bookingCard}>
                  {/* Top Bar: Booking ID + Status Badge */}
                  <View style={styles.cardTopRow}>
                    <View style={styles.codeBadge}>
                      <Clock size={14} color={BRAND_COLOR} weight="bold" />
                      <Text style={styles.codeText}>
                        Mã vé: SR-{b.id} • {pickupTimeStr}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusBadge,
                        isCancelled
                          ? styles.statusCancelled
                          : isCompleted
                          ? styles.statusCompleted
                          : styles.statusConfirmed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusText,
                          isCancelled
                            ? styles.statusTextCancelled
                            : isCompleted
                            ? styles.statusTextCompleted
                            : styles.statusTextConfirmed,
                        ]}
                      >
                        {isCancelled
                          ? 'Đã huỷ'
                          : isCompleted
                          ? 'Hoàn thành'
                          : 'Đã xác nhận'}
                      </Text>
                    </View>
                  </View>

                  {/* Route Box */}
                  <View style={styles.routeBox}>
                    <View style={styles.routeItem}>
                      <View style={[styles.dot, { backgroundColor: BRAND_COLOR }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.routeLabel}>Điểm đón</Text>
                        <Text style={styles.routeAddress} numberOfLines={2}>
                          {b.pickupAddress || b.trip?.originAddress}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.routeLine} />
                    <View style={styles.routeItem}>
                      <View style={[styles.dot, { backgroundColor: Colors.error.main }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.routeLabel}>Điểm trả</Text>
                        <Text style={styles.routeAddress} numberOfLines={2}>
                          {b.dropoffAddress || b.trip?.destinationAddress}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Driver & Vehicle Info */}
                  <View style={styles.driverBox}>
                    <View style={styles.driverAvatar}>
                      <Text style={styles.driverInitial}>
                        {driverName.charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.driverNameRow}>
                        <Text style={styles.driverName}>{driverName}</Text>
                        <ShieldCheck size={15} color={BRAND_COLOR} weight="fill" />
                      </View>
                      <View style={styles.vehicleRow}>
                        <Car size={14} color={Colors.neutral[600]} weight="duotone" />
                        <Text style={styles.vehicleText}>{vehicleLabel}</Text>
                      </View>
                    </View>
                    <Pressable
                      onPress={() =>
                        Toast.show({
                          type: 'info',
                          text1: `Liên hệ tài xế ${driverName}`,
                          text2: `Số điện thoại: ${driverPhone}`,
                        })
                      }
                      style={styles.callBtn}
                    >
                      <Phone size={16} color={BRAND_COLOR} weight="fill" />
                    </Pressable>
                  </View>

                  {/* Footer: Seats + Total Price + Cancel Button */}
                  <View style={styles.cardFooter}>
                    <View>
                      <View style={styles.seatsRow}>
                        <Users size={14} color={Colors.neutral[600]} weight="bold" />
                        <Text style={styles.seatsText}>
                          {b.passengerCount || 1} hành khách • Đón tận nơi
                        </Text>
                      </View>
                      <Text style={styles.totalPrice}>
                        {Number(b.totalPrice || 0).toLocaleString('vi-VN')} đ
                      </Text>
                    </View>

                    {!isCancelled && !isCompleted && (
                      <Pressable
                        onPress={() => handleCancelBooking(b.id)}
                        style={styles.cancelBtn}
                      >
                        <XCircle size={16} color={Colors.error.main} weight="bold" />
                        <Text style={styles.cancelBtnText}>Huỷ vé</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })
          )}

          <View style={{ height: 100 }} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAF9',
  },
  ambientAura: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 260,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.xl,
    paddingTop: Spacing.md,
    marginBottom: Spacing.md,
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h2,
    color: Colors.neutral[900],
  },
  headerSub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
    marginTop: 2,
  },
  findTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  findTripText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[0],
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: Colors.neutral[100],
    borderRadius: Radius.lg,
    marginHorizontal: Spacing.xl,
    padding: 4,
    marginBottom: Spacing.base,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: Radius.md,
  },
  tabBtnActive: {
    backgroundColor: Colors.neutral[0],
    ...Shadows.xs,
  },
  tabText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  tabTextActive: {
    fontFamily: FontFamily.bold,
    color: BRAND_COLOR,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[600],
  },
  scrollContent: {
    paddingHorizontal: Spacing.xl,
  },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.neutral[800],
    textAlign: 'center',
  },
  emptySub: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[500],
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyActionBtn: {
    marginTop: 8,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: Radius.full,
  },
  emptyActionText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[0],
  },
  bookingCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    marginBottom: Spacing.base,
    gap: 12,
    ...Shadows.xs,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  codeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  codeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: Colors.primary[800],
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  statusConfirmed: {
    backgroundColor: '#E6F9F2',
  },
  statusCompleted: {
    backgroundColor: '#EBF4FF',
  },
  statusCancelled: {
    backgroundColor: '#FEE2E2',
  },
  statusText: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
  },
  statusTextConfirmed: {
    color: '#008055',
  },
  statusTextCompleted: {
    color: '#1D4ED8',
  },
  statusTextCancelled: {
    color: '#DC2626',
  },
  routeBox: {
    gap: 6,
    paddingLeft: 4,
  },
  routeItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 5,
  },
  routeLine: {
    width: 2,
    height: 16,
    backgroundColor: Colors.neutral[200],
    marginLeft: 4,
  },
  routeLabel: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  routeAddress: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  driverBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAF9',
    padding: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: '#E8F0EC',
  },
  driverAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverInitial: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.primary[800],
  },
  driverNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  driverName: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  vehicleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  vehicleText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
  },
  callBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.primary[50],
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
    paddingTop: 10,
  },
  seatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  seatsText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[600],
  },
  totalPrice: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: BRAND_COLOR,
    marginTop: 2,
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  cancelBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: Colors.error.main,
  },
});
