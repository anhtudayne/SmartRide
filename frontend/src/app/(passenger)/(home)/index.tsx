/**
 * SmartRide — Passenger Home Screen
 *
 * Bố cục khoa học, hiện đại và đồng bộ hệ thống giao diện SmartRide:
 * 1. Header Gradient Cyan -> Emerald bo góc (Lời chào gọn + Vị trí + Thông báo)
 * 2. Thẻ Tìm kiếm nổi gối lên đường cong Header (Bạn muốn đi tới đâu? + Đặt hộ + Điểm đến nhanh)
 * 3. Thẻ Chuyến đi đang chạy / Sắp tới (nếu có) — nhấn mở trực tiếp Theo dõi hoặc Vé
 * 4. Carousel Banner Ưu đãi & Tiện ích (hiệu ứng scale + phân trang mượt)
 * 5. Chuyến đi gần đây (định dạng ngày giờ VN chuẩn + nút Đặt lại nhanh)
 * 6. Tuyến phổ biến (thẻ nền sáng hiện đại + nhấn tìm tuyến ngay)
 * 7. Mẹo di chuyển an toàn (mở rộng mượt)
 * 8. Tại sao chọn SmartRide?
 */

import React, { useCallback } from 'react';
import {
  ScrollView,
  View,
  RefreshControl,
  StyleSheet,
  Text,
} from 'react-native';
import LottieView from 'lottie-react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { useHomeStore } from '@/stores/useHomeStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type {
  PopularRoute,
  Promotion,
  RecentTrip,
} from '@/types/notification.types';
import {
  HomeHeader,
  SearchBarButton,
  ActiveTripCard,
  PromotionCarousel,
  RecentTripChips,
  PopularRouteCard,
  SafetyTipsSection,
  WhySmartRideSection,
  SectionHeader,
} from '@/components/home';

const SCREEN_BG = '#F3F7F6';

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const {
    popularRoutes,
    recentTrips,
    activeTrip,
    promotions,
    isLoading,
    isRefreshing,
    fetchHomeData,
    refreshHomeData,
  } = useHomeStore();

  const { unreadCount, fetchUnreadCount } = useNotificationStore();
  const user = useAuthStore((s) => s.user);

  useFocusEffect(
    useCallback(() => {
      fetchHomeData();
      fetchUnreadCount();
    }, [fetchHomeData, fetchUnreadCount]),
  );

  const onRefresh = useCallback(() => {
    refreshHomeData();
    fetchUnreadCount();
  }, [refreshHomeData, fetchUnreadCount]);

  // Navigation handlers
  const handleSearchPress = () => {
    router.push('/(passenger)/(home)/search' as any);
  };

  const handleBookForOther = () => {
    router.push({
      pathname: '/(passenger)/(home)/search' as any,
      params: { bookForOther: 'true' },
    });
  };

  const handleQuickDestination = (dest: string) => {
    router.push({
      pathname: '/(passenger)/(home)/search' as any,
      params: { destination: dest },
    });
  };

  const handlePromotionPress = (promo: Promotion) => {
    if (promo.iconType === 'users') {
      handleBookForOther();
    } else {
      handleSearchPress();
    }
  };

  const handleRecentTripPress = (trip: RecentTrip) => {
    const dest = trip.rawDestination || trip.destination;
    if (dest) {
      handleQuickDestination(dest);
    } else {
      handleSearchPress();
    }
  };

  const handlePopularRoutePress = (route: PopularRoute) => {
    handleQuickDestination(route.destination);
  };

  const handleBellPress = () => {
    router.push('/(passenger)/notifications');
  };

  const handleAvatarPress = () => {
    router.push('/(passenger)/profile');
  };

  const handleActiveTripPress = () => {
    if (
      activeTrip &&
      (activeTrip.status === 'IN_PROGRESS' ||
        activeTrip.status === 'PICKED_UP' ||
        activeTrip.status === 'DRIVER_ARRIVING') &&
      activeTrip.tripId
    ) {
      router.push({
        pathname: '/(passenger)/trips/live-tracking' as any,
        params: {
          bookingId: String(activeTrip.id),
          tripId: String(activeTrip.tripId),
        },
      });
      return;
    }
    router.push('/(passenger)/trips' as any);
  };

  if (isLoading) {
    return (
      <View style={[styles.loadingContainer, { paddingTop: insets.top }]}>
        <LottieView
          source={require('@/assets/lottie/car_loading.json')}
          autoPlay
          loop
          style={styles.loadingLottie}
        />
        <Text style={styles.loadingText}>Đang tải dữ liệu chuyến đi...</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + 98 },
        ]}
        showsVerticalScrollIndicator={false}
        bounces
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            tintColor={BRAND_COLOR}
            colors={[BRAND_COLOR]}
          />
        }
      >
        {/* ─── 1. Header Gradient bo góc đồng bộ ─── */}
        <HomeHeader
          userName={user?.fullname || 'Bạn'}
          avatarUrl={user?.avatarUrl || undefined}
          unreadCount={unreadCount}
          topInset={insets.top}
          onBellPress={handleBellPress}
          onAvatarPress={handleAvatarPress}
        />

        {/* ─── 2. Thẻ Tìm kiếm nổi gối lên Header ─── */}
        <SearchBarButton
          onPress={handleSearchPress}
          onBookForOtherPress={handleBookForOther}
          onQuickDestinationPress={handleQuickDestination}
        />

        {/* ─── 3. Thẻ Chuyến đi hoạt động / Sắp tới ─── */}
        {activeTrip && (
          <ActiveTripCard trip={activeTrip} onPress={handleActiveTripPress} />
        )}

        {/* ─── 4. Carousel Banner Ưu đãi & Tiện ích ─── */}
        {promotions.length > 0 && (
          <PromotionCarousel
            promotions={promotions}
            onPress={handlePromotionPress}
          />
        )}

        {/* ─── 5. Chuyến đi gần đây ─── */}
        {recentTrips.length > 0 && (
          <View style={styles.section}>
            <SectionHeader
              title="Chuyến đi gần đây"
              actionText="Xem tất cả"
              onAction={() => router.push('/(passenger)/trips')}
            />
            <RecentTripChips
              trips={recentTrips}
              onPress={handleRecentTripPress}
            />
          </View>
        )}

        {/* ─── 6. Tuyến phổ biến ─── */}
        {popularRoutes.length > 0 && (
          <View style={styles.section}>
            <SectionHeader
              title="Tuyến phổ biến"
              subtitle="Chọn nhanh tuyến xe ghép đang mở chỗ"
              actionText="Tìm thêm"
              onAction={handleSearchPress}
            />
            {popularRoutes.map((route, index) => (
              <PopularRouteCard
                key={route.id}
                route={route}
                index={index}
                onPress={handlePopularRoutePress}
              />
            ))}
          </View>
        )}

        {/* ─── 7. Mẹo an toàn ─── */}
        <View style={styles.section}>
          <SafetyTipsSection />
        </View>

        {/* ─── 8. Tại sao chọn SmartRide? ─── */}
        <View style={styles.section}>
          <SectionHeader title="Tại sao chọn SmartRide?" />
          <WhySmartRideSection />
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: SCREEN_BG,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SCREEN_BG,
    gap: Spacing.md,
  },
  loadingLottie: {
    width: 140,
    height: 140,
  },
  loadingText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[600],
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  section: {
    marginBottom: 20,
  },
});
