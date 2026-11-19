/**
 * SmartRide — PromotionCarousel Component
 *
 * Auto-scroll banner carousel cho khuyến mãi.
 */

import React, { useRef, useState, useEffect } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, Dimensions } from 'react-native';
import { Tag } from 'phosphor-react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import type { Promotion } from '@/types/notification.types';

import LottieView from 'lottie-react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = SCREEN_WIDTH - Spacing.base * 2; // 16px chuẩn hai bên

interface PromotionCarouselProps {
  promotions: Promotion[];
  onPress?: (promotion: Promotion) => void;
}

export default function PromotionCarousel({ promotions, onPress }: PromotionCarouselProps) {
  const flatListRef = useRef<FlatList>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  // Auto-scroll every 4s
  useEffect(() => {
    if (promotions.length <= 1) return;
    const timer = setInterval(() => {
      const nextIndex = (activeIndex + 1) % promotions.length;
      flatListRef.current?.scrollToIndex({ index: nextIndex, animated: true });
      setActiveIndex(nextIndex);
    }, 4000);
    return () => clearInterval(timer);
  }, [activeIndex, promotions.length]);

  const renderItem = ({ item }: { item: Promotion }) => (
    <Pressable
      onPress={() => onPress?.(item)}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <LinearGradient
        colors={item.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradient}
      >
        <View style={styles.cardRow}>
          <View style={styles.cardContent}>
            <View style={styles.tagRow}>
              <Tag size={16} color={Colors.neutral[0]} weight="fill" />
              {item.discountPercent && (
                <Text style={styles.discount}>-{item.discountPercent}%</Text>
              )}
            </View>
            <Text style={styles.promoTitle} numberOfLines={1}>{item.title}</Text>
            <Text style={styles.promoDesc} numberOfLines={1}>{item.description}</Text>
            <Text style={styles.promoValid}>Đến {item.validUntil}</Text>
          </View>
          <View style={styles.lottieContainer}>
            <LottieView
              source={require('@/assets/lottie/gift_box.json')}
              autoPlay
              loop
              style={styles.lottieGift}
            />
          </View>
        </View>
      </LinearGradient>
    </Pressable>
  );

  return (
    <Animated.View entering={FadeInDown.duration(400).delay(400)} style={styles.container}>
      <FlatList
        ref={flatListRef}
        data={promotions}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        snapToInterval={CARD_WIDTH + Spacing.md}
        decelerationRate="fast"
        contentContainerStyle={styles.listContent}
        onMomentumScrollEnd={(e) => {
          const newIndex = Math.round(
            e.nativeEvent.contentOffset.x / (CARD_WIDTH + Spacing.md),
          );
          setActiveIndex(newIndex);
        }}
      />
      {/* Pagination dots */}
      {promotions.length > 1 && (
        <View style={styles.pagination}>
          {promotions.map((_, index) => (
            <View
              key={index}
              style={[
                styles.dot,
                index === activeIndex ? styles.dotActive : styles.dotInactive,
              ]}
            />
          ))}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: Spacing.lg,
  },
  listContent: {
    paddingHorizontal: Spacing.base,
    gap: Spacing.md,
  },
  card: {
    width: CARD_WIDTH,
    borderRadius: Radius.card, // 12px
    overflow: 'hidden',
  },
  cardPressed: {
    opacity: 0.95,
  },
  gradient: {
    borderRadius: Radius.card,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.lg,
  },
  cardContent: {
    flex: 1,
    gap: 6,
    minHeight: 100,
    justifyContent: 'center',
  },
  lottieContainer: {
    width: 76,
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lottieGift: {
    width: 88,
    height: 88,
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  discount: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[0],
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  promoTitle: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.neutral[0],
  },
  promoDesc: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: 'rgba(255,255,255,0.85)',
  },
  promoValid: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: 'rgba(255,255,255,0.6)',
    marginTop: 4,
  },
  pagination: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginTop: Spacing.sm,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotActive: {
    backgroundColor: Colors.primary[500],
    width: 18,
  },
  dotInactive: {
    backgroundColor: Colors.neutral[300],
  },
});
