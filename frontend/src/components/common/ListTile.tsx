/**
 * SmartRide — ListTile Component
 *
 * Chuẩn hoá hàng hiển thị cài đặt/chức năng:
 * - Icon với nền soft (primarySoft hoặc neutralSoft)
 * - Title + Subtitle
 * - Trailing action / Chevron / Switch
 */

import React from 'react';
import { View, Text, StyleSheet, Pressable, ViewStyle } from 'react-native';
import { CaretRight } from 'phosphor-react-native';
import { Colors } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Radius, Spacing } from '@/constants/spacing';

interface ListTileProps {
  title: string;
  subtitle?: string;
  leftIcon?: React.ReactNode;
  iconBgColor?: string;
  trailing?: React.ReactNode;
  showChevron?: boolean;
  onPress?: () => void;
  destructive?: boolean;
  style?: ViewStyle;
}

export const ListTile = React.memo<ListTileProps>(({
  title,
  subtitle,
  leftIcon,
  iconBgColor,
  trailing,
  showChevron = true,
  onPress,
  destructive = false,
  style,
}) => {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.container,
        pressed && styles.pressed,
        style,
      ]}
    >
      {leftIcon ? (
        <View
          style={[
            styles.iconWrapper,
            { backgroundColor: iconBgColor || (destructive ? '#FEF2F2' : '#F1F5F9') },
          ]}
        >
          {leftIcon}
        </View>
      ) : null}

      <View style={styles.contentWrap}>
        <Text
          numberOfLines={1}
          style={[
            styles.title,
            destructive && { color: Colors.error.main },
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={2} style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {trailing ? (
        <View style={styles.trailingWrap}>{trailing}</View>
      ) : showChevron && onPress ? (
        <CaretRight size={18} color={Colors.neutral[400]} weight="bold" />
      ) : null}
    </Pressable>
  );
});

ListTile.displayName = 'ListTile';

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.base,
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: Spacing.sm,
  },
  pressed: {
    backgroundColor: '#F8FAF9',
  },
  iconWrapper: {
    width: 40,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  contentWrap: {
    flex: 1,
  },
  title: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.body,
    color: Colors.neutral[900],
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.caption,
    color: Colors.neutral[500],
    marginTop: 2,
  },
  trailingWrap: {
    marginLeft: Spacing.sm,
  },
});
