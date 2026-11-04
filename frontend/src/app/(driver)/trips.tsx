/**
 * SmartRide — Driver Trips Screen (Quản lý chuyến xe)
 *
 * Màn hình danh sách và quản lý các chuyến xe của Tài xế:
 * - Tabs lọc: Sắp chạy | Đang chạy | Lịch sử
 * - Thông tin chi tiết chuyến: Lộ trình, giờ xuất bến, tỷ lệ lấp đầy ghế, doanh thu
 * - Danh sách hành khách trên chuyến & nút gọi điện/nhắn tin
 */

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Clock,
  Users,
  MapPin,
  Phone,
  ChatCircle,
  CaretRight,
  Plus,
} from 'phosphor-react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useRouter, useFocusEffect } from 'expo-router';
import * as Haptics from 'expo-haptics';
import Toast from 'react-native-toast-message';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';
import { getDriverTrips, type DriverTrip } from '@/services/driverService';

type TripTab = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED';

export default function DriverTripsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TripTab>('SCHEDULED');
  const [trips, setTrips] = useState<DriverTrip[]>([]);

  const loadTrips = useCallback(async () => {
    try {
      const list = await getDriverTrips();
      setTrips(list);
    } catch (err) {
      console.error('[DriverTrips] Error loading trips:', err);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadTrips();
    }, [loadTrips]),
  );

  const filteredTrips = trips.filter((t) => t.status === activeTab);

  const handleTabChange = (tab: TripTab) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setActiveTab(tab);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Top Ambient Aura */}
      <LinearGradient
        colors={['rgba(0, 179, 125, 0.15)', 'rgba(0, 179, 125, 0.03)', 'transparent']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.ambientAura}
        pointerEvents="none"
      />

      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>Chuyến xe của tôi</Text>
        <Pressable
          onPress={() => router.push('/(driver)/publish' as any)}
          style={styles.addTripBtn}
        >
          <Plus size={16} color={Colors.neutral[0]} weight="bold" />
          <Text style={styles.addTripText}>Tạo chuyến</Text>
        </Pressable>
      </View>

      {/* Tabs Switcher */}
      <View style={styles.tabContainer}>
        <Pressable
          onPress={() => handleTabChange('SCHEDULED')}
          style={[styles.tabBtn, activeTab === 'SCHEDULED' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'SCHEDULED' && styles.tabTextActive]}>
            Sắp chạy
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleTabChange('IN_PROGRESS')}
          style={[styles.tabBtn, activeTab === 'IN_PROGRESS' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'IN_PROGRESS' && styles.tabTextActive]}>
            Đang chạy
          </Text>
        </Pressable>

        <Pressable
          onPress={() => handleTabChange('COMPLETED')}
          style={[styles.tabBtn, activeTab === 'COMPLETED' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'COMPLETED' && styles.tabTextActive]}>
            Đã hoàn thành
          </Text>
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {filteredTrips.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyEmoji}>🚗</Text>
            <Text style={styles.emptyTitle}>Chưa có chuyến xe nào</Text>
            <Text style={styles.emptySubtitle}>
              Bấm "Tạo chuyến" để mở bán ghế cho hành khách liên tỉnh
            </Text>
          </View>
        ) : (
          filteredTrips.map((trip, idx) => (
            <Animated.View
              key={trip.id}
              entering={FadeInDown.duration(400).delay(idx * 100)}
              style={styles.tripCard}
            >
              <View style={styles.cardHeader}>
                <View style={styles.timeTag}>
                  <Clock size={14} color={BRAND_COLOR} weight="bold" />
                  <Text style={styles.timeText}>{trip.departureTime}</Text>
                </View>
                <View style={styles.seatsTag}>
                  <Users size={14} color={Colors.primary[700]} weight="fill" />
                  <Text style={styles.seatsText}>
                    {trip.bookedSeats}/{trip.totalSeats} ghế
                  </Text>
                </View>
              </View>

              {/* Lộ trình */}
              <View style={styles.routeBox}>
                <View style={styles.routePoint}>
                  <View style={[styles.dot, { backgroundColor: BRAND_COLOR }]} />
                  <Text style={styles.pointText} numberOfLines={1}>{trip.origin}</Text>
                </View>
                <View style={styles.line} />
                <View style={styles.routePoint}>
                  <View style={[styles.dot, { backgroundColor: Colors.error.main }]} />
                  <Text style={styles.pointText} numberOfLines={1}>{trip.destination}</Text>
                </View>
              </View>

              {/* Progress bar ghế ngồi */}
              <View style={styles.progressContainer}>
                <View style={styles.progressBarBg}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { width: `${(trip.bookedSeats / trip.totalSeats) * 100}%` },
                    ]}
                  />
                </View>
                <Text style={styles.progressText}>
                  Đã lấp đầy {Math.round((trip.bookedSeats / trip.totalSeats) * 100)}%
                </Text>
              </View>

              {/* Danh sách hành khách (nếu có) */}
              {trip.passengers.length > 0 && (
                <View style={styles.passengerSection}>
                  <Text style={styles.passengerTitle}>Hành khách đã đặt vé:</Text>
                  {trip.passengers.map((p) => (
                    <View key={p.id} style={styles.passengerRow}>
                      <View style={styles.passengerCol}>
                        <Text style={styles.passengerName}>{p.name} ({p.seats} vé)</Text>
                        <Text style={styles.passengerPickup} numberOfLines={1}>
                          Đón: {p.pickupLocation}
                        </Text>
                      </View>
                      <View style={styles.contactActions}>
                        <Pressable
                          onPress={() => Toast.show({ type: 'info', text1: `Gọi điện cho ${p.name}: ${p.phone}` })}
                          style={styles.iconBtn}
                        >
                          <Phone size={16} color={BRAND_COLOR} weight="fill" />
                        </Pressable>
                        <Pressable
                          onPress={() => Toast.show({ type: 'info', text1: `Mở chat với ${p.name}` })}
                          style={styles.iconBtn}
                        >
                          <ChatCircle size={16} color="#0284C7" weight="fill" />
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {/* Doanh thu */}
              <View style={styles.cardFooter}>
                <View>
                  <Text style={styles.earnLabel}>Dự thu ({trip.pricePerSeat.toLocaleString('vi-VN')}đ/vé)</Text>
                  <Text style={styles.earnValue}>
                    {trip.estimatedEarnings.toLocaleString('vi-VN')}đ
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    router.push('/(driver)/active-trip' as any);
                  }}
                  style={styles.manageBtn}
                >
                  <Text style={styles.manageText}>Bắt đầu / Quản lý hành trình</Text>
                  <CaretRight size={14} color={BRAND_COLOR} weight="bold" />
                </Pressable>
              </View>
            </Animated.View>
          ))
        )}

        <View style={styles.bottomPadding} />
      </ScrollView>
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
  addTripBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  addTripText: {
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
  scrollContent: {
    paddingHorizontal: Spacing.xl,
  },
  tripCard: {
    backgroundColor: Colors.neutral[0],
    borderRadius: Radius.lg,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.neutral[200],
    marginBottom: Spacing.base,
    gap: 12,
    ...Shadows.xs,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary[50],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  timeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.caption,
    color: Colors.primary[800],
  },
  seatsTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.neutral[100],
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  seatsText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.caption,
    color: Colors.neutral[700],
  },
  routeBox: {
    gap: 6,
    paddingLeft: 4,
  },
  routePoint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  line: {
    width: 2,
    height: 12,
    backgroundColor: Colors.neutral[300],
    marginLeft: 3,
  },
  pointText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
    flex: 1,
  },
  progressContainer: {
    gap: 4,
  },
  progressBarBg: {
    height: 6,
    backgroundColor: Colors.neutral[200],
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: BRAND_COLOR,
    borderRadius: 3,
  },
  progressText: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  passengerSection: {
    backgroundColor: Colors.neutral[50],
    borderRadius: Radius.md,
    padding: 10,
    gap: 8,
  },
  passengerTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Colors.neutral[700],
  },
  passengerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: Colors.neutral[200],
  },
  passengerCol: {
    flex: 1,
    gap: 2,
  },
  passengerName: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[900],
  },
  passengerPickup: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  contactActions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.neutral[0],
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.xs,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.neutral[100],
  },
  earnLabel: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
  earnValue: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: BRAND_COLOR,
  },
  manageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  manageText: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodySm,
    color: BRAND_COLOR,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 8,
  },
  emptyEmoji: {
    fontSize: 48,
  },
  emptyTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[800],
  },
  emptySubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[500],
    textAlign: 'center',
    paddingHorizontal: 40,
  },
  bottomPadding: {
    height: 96,
  },
});
