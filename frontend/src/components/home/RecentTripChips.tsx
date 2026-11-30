/**
 * SmartRide — RecentTripChips Component
 *
 * Danh sách thẻ chuyến đi gần đây cuộn ngang:
 * - Định dạng ngày giờ chuẩn Việt Nam (`DD/MM • HH:MM`), không hiển thị chuỗi ISO thô
 * - Tên tỉnh/thành gọn gàng, bấm vào để đặt lại nhanh điểm đến
 */

import React from 'react';
import { View, Text, FlatList, Pressable, StyleSheet } from 'react-native';
import { MapPin, Clock, ArrowRight } from 'phosphor-react-native';
import Animated, { FadeInRight } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { FontFamily } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';
import type { RecentTrip } from '@/types/notification.types';

interface RecentTripChipsProps {
  trips: RecentTrip[];
  onPress?: (trip: RecentTrip) => void;
}

function formatPrice(price: number): string {
  return `${Math.round(price).toLocaleString('vi-VN')}đ`;
}

function formatVNShortDate(dateInput?: string): string {
  if (!dateInput) return '';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return dateInput;

  try {
    const parts = new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(d);
    const dd = parts.find((p) => p.type === 'day')?.value ?? '01';
    const MM = parts.find((p) => p.type === 'month')?.value ?? '01';
    const hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return `${dd}/${MM} • ${hh}:${mm}`;
  } catch {
    const vn = new Date(d.getTime() + 7 * 3600 * 1000);
    const dd = String(vn.getUTCDate()).padStart(2, '0');
    const MM = String(vn.getUTCMonth() + 1).padStart(2, '0');
    const hh = String(vn.getUTCHours()).padStart(2, '0');
    const mm = String(vn.getUTCMinutes()).padStart(2, '0');
    return `${dd}/${MM} • ${hh}:${mm}`;
  }
}

export default function RecentTripChips({
  trips,
  onPress,
}: RecentTripChipsProps) {
  const renderItem = ({ item, index }: { item: RecentTrip; index: number }) => (
    <Animated.View entering={FadeInRight.duration(380).delay(index * 70)}>
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onPress?.(item);
        }}
        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      >
        <View style={styles.topRow}>
          <View style={styles.pinCircle}>
            <MapPin size={14} color="#059669" weight="fill" />
          </View>
          <Text style={styles.destination} numberOfLines={1}>
            {item.destination}
          </Text>
        </View>

        <View style={styles.dateRow}>
          <Clock size={11} color="#94A3B8" weight="bold" />
          <Text style={styles.dateText} numberOfLines={1}>
            {formatVNShortDate(item.date)}
          </Text>
        </View>

        <View style={styles.footerRow}>
          <Text style={styles.price}>{formatPrice(item.price)}</Text>
          <View style={styles.rebookPill}>
            <Text style={styles.rebookText}>Đặt lại</Text>
            <ArrowRight size={10} color="#047857" weight="bold" />
          </View>
        </View>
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

const styles = StyleSheet.create({
  listContent: {
    paddingHorizontal: Spacing.base,
    gap: 10,
  },
  card: {
    width: 176,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 7,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardPressed: {
    backgroundColor: '#F8FAFC',
    transform: [{ scale: 0.97 }],
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  pinCircle: {
    width: 26,
    height: 26,
    borderRadius: 9,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  destination: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#0F172A',
    flex: 1,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dateText: {
    fontFamily: FontFamily.medium,
    fontSize: 11.5,
    color: '#64748B',
    flex: 1,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  price: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#059669',
  },
  rebookPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  rebookText: {
    fontFamily: FontFamily.bold,
    fontSize: 10.5,
    color: '#047857',
  },
});
