/**
 * SmartRide — Onboarding Screen (with Splash Intro)
 *
 * Flow: Splash animation (3s) → 3 slides carousel
 *
 * Slides:
 * 1. "Tìm chuyến dễ dàng" — car_loading.json
 * 2. "Hành trình tối ưu" — Map_Route.json
 * 3. "An toàn & tiết kiệm" — security_shield.json
 *
 * Features:
 * - Splash image intro with Reanimated scale/fade animation
 * - Swipe gesture + dot indicators
 * - Skip button (top right)
 * - Next / Bắt đầu button
 * - Lottie animations loop
 * - Reanimated transitions
 */

import { useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  FlatList,
  ViewToken,
  Pressable,
} from 'react-native';
import { useRouter } from 'expo-router';
import LottieView from 'lottie-react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  FadeIn,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppStore } from '@/stores/useAppStore';
import { Colors, BRAND_COLOR, DARK_BG } from '@/constants/colors';
import { FontFamily, FontSize, LineHeight } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { Button } from '@/components/common';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// ─── Onboarding Data ───
const SLIDES = [
  {
    id: '1',
    animation: require('@/assets/lottie/car_loading.json'),
    title: 'Tìm chuyến dễ dàng',
    description:
      'Nhập điểm đi, điểm đến — SmartRide tìm ngay chuyến xe phù hợp nhất cho bạn với thuật toán ghép nối thông minh.',
  },
  {
    id: '2',
    animation: require('@/assets/lottie/Map_Route.json'),
    title: 'Hành trình tối ưu',
    description:
      'Lộ trình được tính toán tối ưu, giảm thiểu thời gian di chuyển và quãng đường vòng cho tất cả hành khách.',
  },
  {
    id: '3',
    animation: require('@/assets/lottie/security_shield.json'),
    title: 'An toàn & tiết kiệm',
    description:
      'Chia sẻ chi phí di chuyển, theo dõi hành trình realtime, đánh giá tài xế — an tâm mỗi chuyến đi.',
  },
];

// ═══════════════════════════════════════════

// ═══════════════════════════════════════════
// DOT INDICATOR COMPONENT
// ═══════════════════════════════════════════

function DotIndicator({
  scrollX,
  index,
}: {
  scrollX: { value: number };
  index: number;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const inputRange = [
      (index - 1) * SCREEN_WIDTH,
      index * SCREEN_WIDTH,
      (index + 1) * SCREEN_WIDTH,
    ];

    const width = interpolate(
      scrollX.value,
      inputRange,
      [8, 28, 8],
      Extrapolation.CLAMP
    );

    const opacity = interpolate(
      scrollX.value,
      inputRange,
      [0.3, 1, 0.3],
      Extrapolation.CLAMP
    );

    return { width, opacity };
  });

  return <Animated.View style={[styles.dot, animatedStyle]} />;
}

// ═══════════════════════════════════════════
// SLIDE ITEM COMPONENT
// ═══════════════════════════════════════════

function SlideItem({
  item,
  index,
  scrollX,
}: {
  item: (typeof SLIDES)[0];
  index: number;
  scrollX: { value: number };
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const inputRange = [
      (index - 1) * SCREEN_WIDTH,
      index * SCREEN_WIDTH,
      (index + 1) * SCREEN_WIDTH,
    ];

    const scale = interpolate(
      scrollX.value,
      inputRange,
      [0.8, 1, 0.8],
      Extrapolation.CLAMP
    );

    const translateY = interpolate(
      scrollX.value,
      inputRange,
      [30, 0, 30],
      Extrapolation.CLAMP
    );

    return {
      transform: [{ scale }, { translateY }],
    };
  });

  return (
    <View style={styles.slide}>
      <Animated.View style={[styles.lottieContainer, animatedStyle]}>
        <LottieView
          source={item.animation}
          autoPlay
          loop
          speed={0.8}
          style={styles.lottie}
          resizeMode="contain"
        />
      </Animated.View>

      <View style={styles.textContainer}>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.description}>{item.description}</Text>
      </View>
    </View>
  );
}

// ═══════════════════════════════════════════
// MAIN ONBOARDING SCREEN
// ═══════════════════════════════════════════

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { setOnboarded } = useAppStore();
  const flatListRef = useRef<FlatList>(null);
  const [currentIndex, setCurrentIndex] = useState(0);

  const scrollX = useSharedValue(0);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
  });

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      if (viewableItems.length > 0 && viewableItems[0].index != null) {
        setCurrentIndex(viewableItems[0].index);
      }
    },
    []
  );

  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 50 }).current;

  const isLastSlide = currentIndex === SLIDES.length - 1;

  const handleNext = useCallback(() => {
    if (isLastSlide) {
      handleGetStarted();
    } else {
      flatListRef.current?.scrollToIndex({
        index: currentIndex + 1,
        animated: true,
      });
    }
  }, [currentIndex, isLastSlide]);

  const handleSkip = useCallback(async () => {
    await setOnboarded();
    router.replace('/(auth)/login');
  }, []);

  const handleGetStarted = useCallback(async () => {
    await setOnboarded();
    router.replace('/(auth)/login');
  }, []);

  // ─── SLIDES ───
  return (
    <Animated.View
      entering={FadeIn.duration(400)}
      style={[styles.container, { paddingTop: insets.top }]}
    >
      {/* Skip button */}
      <View style={styles.header}>
        {!isLastSlide ? (
          <Pressable onPress={handleSkip} hitSlop={12}>
            <Text style={styles.skipText}>Bỏ qua</Text>
          </Pressable>
        ) : (
          <View />
        )}
      </View>

      {/* Slides */}
      <Animated.FlatList
        ref={flatListRef}
        data={SLIDES}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <SlideItem item={item} index={index} scrollX={scrollX} />
        )}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
      />

      {/* Bottom: Dots + Button */}
      <View style={[styles.bottomContainer, { paddingBottom: insets.bottom + 20 }]}>
        {/* Dot indicators */}
        <View style={styles.dotsContainer}>
          {SLIDES.map((_, index) => (
            <DotIndicator key={index} scrollX={scrollX} index={index} />
          ))}
        </View>

        {/* Next / Bắt đầu button */}
        <Button
          title={isLastSlide ? 'Bắt đầu ngay' : 'Tiếp theo'}
          onPress={handleNext}
          size="lg"
          variant="primary"
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // ─── Carousel ───
  container: {
    flex: 1,
    backgroundColor: Colors.neutral[0],
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  skipText: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyLg,
    color: Colors.neutral[500],
  },
  slide: {
    width: SCREEN_WIDTH,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
  },
  lottieContainer: {
    width: SCREEN_WIDTH * 0.75,
    height: SCREEN_WIDTH * 0.75,
    marginBottom: Spacing['2xl'],
  },
  lottie: {
    width: '100%',
    height: '100%',
  },
  textContainer: {
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
    gap: Spacing.md,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h2,
    lineHeight: LineHeight.h2,
    color: DARK_BG,
    textAlign: 'center',
  },
  description: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyLg,
    lineHeight: 24,
    color: Colors.neutral[600],
    textAlign: 'center',
  },
  bottomContainer: {
    paddingHorizontal: Spacing.xl,
    gap: Spacing.xl,
  },
  dotsContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    height: 8,
    borderRadius: 4,
    backgroundColor: BRAND_COLOR,
  },
});
