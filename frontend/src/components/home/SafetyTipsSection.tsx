/**
 * SmartRide — SafetyTipsSection Component
 *
 * Expandable section hiển thị mẹo an toàn.
 */

import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { ShieldCheck, CaretDown, CaretUp, ShareNetwork, UserCheck, Star } from 'phosphor-react-native';
import Animated, { FadeInDown, FadeIn, FadeOut, Layout } from 'react-native-reanimated';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing, Radius } from '@/constants/spacing';

const TIPS = [
  {
    icon: ShareNetwork,
    text: 'Chia sẻ hành trình với người thân',
  },
  {
    icon: UserCheck,
    text: 'Xác minh tài xế trước khi lên xe',
  },
  {
    icon: Star,
    text: 'Đánh giá sau mỗi chuyến để cải thiện dịch vụ',
  },
];

export default function SafetyTipsSection() {
  const [expanded, setExpanded] = useState(false);

  return (
    <Animated.View entering={FadeInDown.duration(400).delay(600)} style={styles.wrapper}>
      <Pressable
        onPress={() => setExpanded(!expanded)}
        style={({ pressed }) => [styles.header, pressed && styles.headerPressed]}
      >
        <View style={styles.headerLeft}>
          <ShieldCheck size={22} color={BRAND_COLOR} weight="duotone" />
          <Text style={styles.headerTitle}>Mẹo an toàn</Text>
        </View>
        {expanded ? (
          <CaretUp size={18} color={Colors.neutral[500]} weight="bold" />
        ) : (
          <CaretDown size={18} color={Colors.neutral[500]} weight="bold" />
        )}
      </Pressable>

      {expanded && (
        <Animated.View
          entering={FadeIn.duration(300)}
          exiting={FadeOut.duration(200)}
          layout={Layout.springify()}
          style={styles.tipsContainer}
        >
          {TIPS.map((tip, index) => {
            const IconComponent = tip.icon;
            return (
              <View key={index} style={styles.tipRow}>
                <IconComponent size={18} color={Colors.primary[600]} weight="regular" />
                <Text style={styles.tipText}>{tip.text}</Text>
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
    marginHorizontal: Spacing.xl,
    backgroundColor: Colors.primary[50],
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.primary[100],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.base,
  },
  headerPressed: {
    backgroundColor: Colors.primary[100],
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  headerTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    color: Colors.primary[800],
  },
  tipsContainer: {
    paddingHorizontal: Spacing.base,
    paddingBottom: Spacing.base,
    gap: Spacing.md,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  tipText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.primary[900],
    flex: 1,
  },
});
