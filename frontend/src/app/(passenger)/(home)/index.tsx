/**
 * SmartRide — Passenger Home Screen (Stage 3A)
 *
 * Màn hình chính hành khách — 8 sections:
 * 1. Header (Avatar + Greeting + Bell)
 * 2. Search Bar (Pressable)
 * 3. Active Trip Card (conditional)
 * 4. Promotions Carousel
 * 5. Recent Trips (horizontal chips)
 * 6. Popular Routes (vertical cards)
 * 7. Safety Tips (expandable)
 * 8. Why SmartRide (feature cards)
 */

import React, { useCallback } from 'react';
import { ScrollView, View, RefreshControl, StyleSheet, Text } from 'react-native';
import LottieView from 'lottie-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect } from 'expo-router';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { useHomeStore } from '@/stores/useHomeStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useAuthStore } from '@/stores/useAuthStore';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // Stores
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

  // Fetch data on screen focus
  useFocusEffect(
    useCallback(() => {
      fetchHomeData();
      fetchUnreadCount();
    }, []),
  );

  // Pull-to-Refresh
  const onRefresh = useCallback(() => {
    refreshHomeData();
    fetchUnreadCount();
  }, []);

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

  const handleBellPress = () => {
    router.push('/(passenger)/notifications');
  };

  const handleAvatarPress = () => {
    router.push('/(passenger)/profile');
  };

  const handleActiveTripPress = () => {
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
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* ─── Ambient Top Aura (Be & GreenSM style) ─── */}
      <LinearGradient
        colors={['rgba(0, 179, 125, 0.15)', 'rgba(0, 179, 125, 0.03)', 'transparent']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.ambientAura}
        pointerEvents="none"
      />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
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
        {/* ─── Section 1: Header ─── */}
        <HomeHeader
          userName={user?.fullname?.split(' ').pop() || 'Bạn'}
          avatarUrl={user?.avatarUrl || undefined}
          unreadCount={unreadCount}
          onBellPress={handleBellPress}
          onAvatarPress={handleAvatarPress}
        />

        {/* ─── Section 2: Search Bar ─── */}
        <SearchBarButton
          onPress={handleSearchPress}
          onBookForOtherPress={handleBookForOther}
          onQuickDestinationPress={handleQuickDestination}
        />

        {/* ─── Section 3: Active Trip Card (conditional) ─── */}
        {activeTrip && (
          <ActiveTripCard trip={activeTrip} onPress={handleActiveTripPress} />
        )}

        {/* ─── Section 4: Promotions Carousel ─── */}
        {promotions.length > 0 && (
          <PromotionCarousel promotions={promotions} />
        )}

        {/* ─── Section 5: Recent Trips ─── */}
        {recentTrips.length > 0 && (
          <View style={styles.section}>
            <SectionHeader
              title="Chuyến đi gần đây"
              actionText="Xem tất cả"
              onAction={() => router.push('/(passenger)/trips')}
            />
            <RecentTripChips trips={recentTrips} />
          </View>
        )}

        {/* ─── Section 6: Popular Routes ─── */}
        {popularRoutes.length > 0 && (
          <View style={styles.section}>
            <SectionHeader
              title="Tuyến phổ biến"
              actionText="Xem tất cả"
              onAction={() => {}}
            />
            {popularRoutes.map((route, index) => (
              <PopularRouteCard key={route.id} route={route} index={index} />
            ))}
          </View>
        )}

        {/* ─── Section 7: Safety Tips ─── */}
        <View style={styles.section}>
          <SafetyTipsSection />
        </View>

        {/* ─── Section 8: Why SmartRide ─── */}
        <View style={styles.section}>
          <SectionHeader title="Tại sao chọn SmartRide?" />
          <WhySmartRideSection />
        </View>

        {/* Bottom padding (avoid tab bar overlap) */}
        <View style={styles.bottomPadding} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAF9', // Porcelain white-mint background
  },
  ambientAura: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 300,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.neutral[50],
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
    paddingBottom: 20,
  },
  section: {
    marginBottom: Spacing.lg,
  },
  bottomPadding: {
    height: 96, // Tab bar height + safe area
  },
});
