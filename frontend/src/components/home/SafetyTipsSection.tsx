/**
 * SmartRide — SafetyTipsSection Component
 *
 * Thẻ Mẹo an toàn có hiệu ứng xoay mũi tên và mở rộng mượt mà.
 */

import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import {
  ShieldCheck,
  CaretDown,
  ShareNetwork,
  UserCheck,
  Star,
} from 'phosphor-react-native';
import Animated, {
  FadeInDown,
  FadeIn,
  FadeOut,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { FontFamily } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';

const TIPS = [
  {
    icon: UserCheck,
    title: 'Đối chiếu biển số & tài xế',
    text: 'Kiểm tra đúng biển số xe hiển thị trên vé trước khi lên xe',
  },
  {
    icon: ShareNetwork,
    title: 'Theo dõi hành trình trực tiếp',
    text: 'Mở màn hình theo dõi để biết thời gian xe đến đón chính xác',
  },
  {
    icon: Star,
    title: 'Đánh giá sau chuyến đi',
    text: 'Đóng góp nhận xét giúp cộng đồng SmartRide ngày càng an toàn hơn',
  },
];

export default function SafetyTipsSection() {
  const [expanded, setExpanded] = useState(false);
  const rotation = useSharedValue(0);

  const toggleExpand = () => {
    Haptics.selectionAsync();
    const next = !expanded;
    setExpanded(next);
    rotation.value = withTiming(next ? 180 : 0, { duration: 220 });
  };

  const caretAnimStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }],
  }));

  return (
    <Animated.View
      entering={FadeInDown.duration(400).delay(320)}
      style={styles.wrapper}
    >
      <Pressable
        onPress={toggleExpand}
        style={({ pressed }) => [
          styles.header,
          pressed && { backgroundColor: '#F8FAFC' },
        ]}
      >
        <View style={styles.headerLeft}>
          <View style={styles.shieldBox}>
            <ShieldCheck size={20} color="#059669" weight="fill" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Mẹo di chuyển an toàn</Text>
            <Text style={styles.headerSub}>
              3 lưu ý nhanh cho mọi chuyến đi cùng SmartRide
            </Text>
          </View>
        </View>

        <Animated.View style={[styles.caretCircle, caretAnimStyle]}>
          <CaretDown size={15} color="#475569" weight="bold" />
        </Animated.View>
      </Pressable>

      {expanded && (
        <Animated.View
          entering={FadeIn.duration(220)}
          exiting={FadeOut.duration(160)}
          style={styles.tipsContainer}
        >
          {TIPS.map((tip, index) => {
            const IconComponent = tip.icon;
            return (
              <View key={index} style={styles.tipRow}>
                <View style={styles.tipIconWrap}>
                  <IconComponent size={16} color="#047857" weight="duotone" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.tipTitle}>{tip.title}</Text>
                  <Text style={styles.tipText}>{tip.text}</Text>
                </View>
              </View>
            );
          })}
        </Animated.View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginHorizontal: Spacing.base,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    flex: 1,
  },
  shieldBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 14.5,
    color: '#0F172A',
  },
  headerSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  caretCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipsContainer: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 10,
    gap: 11,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  tipIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  tipTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 12.5,
    color: '#0F172A',
  },
  tipText: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: '#64748B',
    lineHeight: 16,
    marginTop: 1,
  },
});
