/**
 * SmartRide — Animated PromotionCarousel Component
 *
 * Carousel banner hiện đại, trẻ trung với:
 * - Hiệu ứng scale mượt theo vị trí cuộn ngang (`useAnimatedScrollHandler` + `interpolate`)
 * - Dấu chấm phân trang mở rộng dạng pill mượt mà
 * - Lớp họa tiết hình học kính mờ + biểu tượng vector sắc nét (không vỡ chữ, không cắt tiêu đề)
 */

import React, { useRef, useState, useEffect } from 'react';
import { View, Text, Pressable, StyleSheet, Dimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Percent,
  ClockCountdown,
  UsersThree,
  ArrowRight,
  Sparkle,
} from 'phosphor-react-native';
import Animated, {
  FadeInDown,
  useSharedValue,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  interpolate,
  Extrapolation,
  type SharedValue,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { FontFamily } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import type { Promotion } from '@/types/notification.types';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_GAP = 12;
const CARD_WIDTH = SCREEN_WIDTH - Spacing.base * 2;
const SNAP_INTERVAL = CARD_WIDTH + CARD_GAP;

interface PromotionCarouselProps {
  promotions: Promotion[];
  onPress?: (promotion: Promotion) => void;
}

function BannerEmblem({ iconType }: { iconType?: Promotion['iconType'] }) {
  if (iconType === 'clock') {
    return <ClockCountdown size={30} color="#FFFFFF" weight="duotone" />;
  }
  if (iconType === 'users') {
    return <UsersThree size={30} color="#FFFFFF" weight="duotone" />;
  }
  if (iconType === 'discount') {
    return <Percent size={30} color="#FFFFFF" weight="bold" />;
  }
  return <Sparkle size={28} color="#FFFFFF" weight="fill" />;
}

interface AnimatedBannerItemProps {
  item: Promotion;
  index: number;
  scrollX: SharedValue<number>;
  onPress?: (promotion: Promotion) => void;
}

function AnimatedBannerItem({
  item,
  index,
  scrollX,
  onPress,
}: AnimatedBannerItemProps) {
  const animStyle = useAnimatedStyle(() => {
    const inputRange = [
      (index - 1) * SNAP_INTERVAL,
      index * SNAP_INTERVAL,
      (index + 1) * SNAP_INTERVAL,
    ];
    const scale = interpolate(
      scrollX.value,
      inputRange,
      [0.95, 1, 0.95],
      Extrapolation.CLAMP,
    );
    const opacity = interpolate(
      scrollX.value,
      inputRange,
      [0.86, 1, 0.86],
      Extrapolation.CLAMP,
    );
    return {
      transform: [{ scale }],
      opacity,
    };
  });

  const badgeText =
    item.badge ||
    (item.discountPercent ? `TIẾT KIỆM -${item.discountPercent}%` : 'ƯU ĐÃI');

  return (
    <Animated.View style={[styles.cardWrap, animStyle]}>
      <Pressable
        onPress={() => {
          Haptics.selectionAsync();
          onPress?.(item);
        }}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.94 }]}
      >
        <LinearGradient
          colors={item.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.gradient}
        >
          {/* Họa tiết ánh sáng & vòng tròn kính mờ tạo chiều sâu */}
          <View style={styles.decorOrbLarge} pointerEvents="none" />
          <View style={styles.decorOrbSmall} pointerEvents="none" />
          <View style={styles.decorStripe} pointerEvents="none" />

          <View style={styles.cardRow}>
            <View style={styles.textCol}>
              <View style={styles.badgePill}>
                <Text style={styles.badgeText}>{badgeText}</Text>
              </View>

              <Text style={styles.promoTitle} numberOfLines={2}>
                {item.title}
              </Text>

              <Text style={styles.promoDesc} numberOfLines={2}>
                {item.description}
              </Text>

              <View style={styles.bottomRow}>
                <View style={styles.ctaPill}>
                  <Text style={styles.ctaText}>
                    {item.ctaText || 'Khám phá'}
                  </Text>
                  <ArrowRight size={12} color="#0F172A" weight="bold" />
                </View>
                <Text style={styles.validText}>Đến {item.validUntil}</Text>
              </View>
            </View>

            {/* Biểu tượng kính mờ nổi bật bên phải */}
            <View style={styles.emblemOuter}>
              <View style={styles.emblemInner}>
                <BannerEmblem iconType={item.iconType} />
              </View>
            </View>
          </View>
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}

function PaginationDot({
  index,
  scrollX,
}: {
  index: number;
  scrollX: SharedValue<number>;
}) {
  const dotStyle = useAnimatedStyle(() => {
    const inputRange = [
      (index - 1) * SNAP_INTERVAL,
      index * SNAP_INTERVAL,
      (index + 1) * SNAP_INTERVAL,
    ];
    const width = interpolate(
      scrollX.value,
      inputRange,
      [6, 22, 6],
      Extrapolation.CLAMP,
    );
    const opacity = interpolate(
      scrollX.value,
      inputRange,
      [0.32, 1, 0.32],
      Extrapolation.CLAMP,
    );
    return { width, opacity };
  });

  return <Animated.View style={[styles.dot, dotStyle]} />;
}

export default function PromotionCarousel({
  promotions,
  onPress,
}: PromotionCarouselProps) {
  const listRef = useRef<any>(null);
  const scrollX = useSharedValue(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const isUserDraggingRef = useRef(false);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x;
    },
  });

  useEffect(() => {
    if (promotions.length <= 1) return;
    const timer = setInterval(() => {
      if (isUserDraggingRef.current) return;
      const nextIndex = (activeIndex + 1) % promotions.length;
      listRef.current?.scrollToOffset({
        offset: nextIndex * SNAP_INTERVAL,
        animated: true,
      });
      setActiveIndex(nextIndex);
    }, 5000);
    return () => clearInterval(timer);
  }, [activeIndex, promotions.length]);

  return (
    <Animated.View
      entering={FadeInDown.duration(440).delay(200)}
      style={styles.container}
    >
      <Animated.FlatList
        ref={listRef}
        data={promotions}
        keyExtractor={(item) => item.id}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={SNAP_INTERVAL}
        decelerationRate="fast"
        bounces={false}
        contentContainerStyle={styles.listContent}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          isUserDraggingRef.current = true;
        }}
        onMomentumScrollEnd={(e) => {
          isUserDraggingRef.current = false;
          const newIndex = Math.max(
            0,
            Math.min(
              promotions.length - 1,
              Math.round(e.nativeEvent.contentOffset.x / SNAP_INTERVAL),
            ),
          );
          setActiveIndex(newIndex);
        }}
        renderItem={({ item, index }) => (
          <AnimatedBannerItem
            item={item}
            index={index}
            scrollX={scrollX}
            onPress={onPress}
          />
        )}
      />

      {promotions.length > 1 && (
        <View style={styles.pagination}>
          {promotions.map((item, idx) => (
            <PaginationDot key={item.id} index={idx} scrollX={scrollX} />
          ))}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 20,
  },
  listContent: {
    paddingHorizontal: Spacing.base,
    gap: CARD_GAP,
  },
  cardWrap: {
    width: CARD_WIDTH,
  },
  card: {
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 5,
  },
  gradient: {
    minHeight: 158,
    paddingHorizontal: 18,
    paddingVertical: 16,
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  decorOrbLarge: {
    position: 'absolute',
    right: -28,
    top: -36,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  decorOrbSmall: {
    position: 'absolute',
    right: 48,
    bottom: -44,
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  decorStripe: {
    position: 'absolute',
    left: '48%',
    top: -30,
    width: 44,
    height: 220,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    transform: [{ rotate: '22deg' }],
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  textCol: {
    flex: 1,
    gap: 6,
  },
  badgePill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  badgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  promoTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17.5,
    color: '#FFFFFF',
    lineHeight: 22.5,
    letterSpacing: -0.2,
  },
  promoDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.9)',
    lineHeight: 16.5,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  ctaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  ctaText: {
    fontFamily: FontFamily.bold,
    fontSize: 11.5,
    color: '#0F172A',
  },
  validText: {
    fontFamily: FontFamily.medium,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.8)',
  },
  emblemOuter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emblemInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  dot: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#059669',
  },
});
