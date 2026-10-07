/**
 * SmartRide — RecentTripChips Component
 *
 * Horizontal scroll chips cho "Chuyến đi gần đây".
 * Bo góc tự nhiên (16px), nền xanh ngọc dịu mắt (#E6F9F2).
 */

import React from 'react';
import { View, Text, FlatList, Pressable, StyleSheet } from 'react-native';
import { MapPin } from 'phosphor-react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import type { RecentTrip } from '@/types/notification.types';
import * as Haptics from 'expo-haptics';

interface RecentTripChipsProps {
  trips: RecentTrip[];
  onPress?: (trip: RecentTrip) => void;
}

export default function RecentTripChips({ trips, onPress }: RecentTripChipsProps) {
  const renderItem = ({ item, index }: { item: RecentTrip; index: number }) => (
    <Animated.View entering={FadeInRight.duration(400).delay(index * 80)}>
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onPress?.(item);
        }}
        style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
      >
        <View style={styles.chipHeader}>
          <MapPin size={16} color={BRAND_COLOR} weight="fill" />
          <Text style={styles.destination} numberOfLines={1}>{item.destination}</Text>
        </View>
        <Text style={styles.price}>{formatPrice(item.price)}</Text>
        <Text style={styles.date}>{item.date}</Text>
      </Pressable>
    </Animated.View>
  );

  return (
    <FlatList
      data={trips}
      renderItem={renderItem}
      keyExtractor={(item) => item.id}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.listContent}
    />
  );
}

function formatPrice(price: number): string {
  return price.toLocaleString('vi-VN') + 'đ';
}

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: Spacing.xl,
    gap: Spacing.md,
  },
  chip: {
    backgroundColor: Colors.primary[50], // Soft Emerald (#E6F9F2)
    borderWidth: 1,
    borderColor: Colors.primary[200], // Soft border (#80E1C3)
    borderRadius: Radius.lg, // 16px bo góc tự nhiên
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.md,
    width: 135,
    gap: 6,
  },
  chipPressed: {
    backgroundColor: Colors.primary[100],
    transform: [{ scale: 0.97 }],
  },
  chipHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  destination: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[900],
    flex: 1,
  },
  price: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.bodySm,
    color: Colors.primary[700],
  },
  date: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
  },
});
