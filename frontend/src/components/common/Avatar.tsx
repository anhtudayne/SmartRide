/**
 * SmartRide — Avatar Component
 */

import React from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';
import { ComponentHeight, Radius } from '@/constants/spacing';

type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

interface AvatarProps {
  uri?: string | null;
  name?: string;
  size?: AvatarSize;
  style?: ViewStyle;
  showOnline?: boolean;
}

const sizeMap: Record<AvatarSize, number> = {
  sm: ComponentHeight.avatarSm,
  md: ComponentHeight.avatarMd,
  lg: ComponentHeight.avatarLg,
  xl: ComponentHeight.avatarXl,
};

const fontSizeMap: Record<AvatarSize, number> = {
  sm: 14,
  md: 16,
  lg: 20,
  xl: 24,
};

/** Lấy 2 chữ cái đầu từ tên */
function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.substring(0, 2).toUpperCase();
}

const Avatar = React.memo<AvatarProps>(({
  uri,
  name = '',
  size = 'md',
  style,
  showOnline = false,
}) => {
  const dimension = sizeMap[size];
  const fontSize = fontSizeMap[size];

  return (
    <View style={[{ width: dimension, height: dimension }, style]}>
      {uri ? (
        <Image
          source={{ uri }}
          style={[
            styles.image,
            { width: dimension, height: dimension, borderRadius: dimension / 2 },
          ]}
          contentFit="cover"
          transition={200}
          placeholder={{ blurhash: 'LEHV6nWB2yk8pyo0adR*.7kCMdnj' }}
        />
      ) : (
        <View
          style={[
            styles.placeholder,
            { width: dimension, height: dimension, borderRadius: dimension / 2 },
          ]}
        >
          <Text style={[styles.initials, { fontSize }]}>
            {getInitials(name)}
          </Text>
        </View>
      )}

      {/* Online dot */}
      {showOnline && (
        <View
          style={[
            styles.onlineDot,
            {
              width: dimension * 0.28,
              height: dimension * 0.28,
              borderRadius: dimension * 0.14,
              borderWidth: dimension * 0.06,
            },
          ]}
        />
      )}
    </View>
  );
});

Avatar.displayName = 'Avatar';

const styles = StyleSheet.create({
  image: {
    backgroundColor: Colors.neutral[200],
  },
  placeholder: {
    backgroundColor: Colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontFamily: FontFamily.semiBold,
    color: Colors.primary[700],
  },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: Colors.success.main,
    borderColor: Colors.neutral[0],
  },
});

export { Avatar };
export type { AvatarProps, AvatarSize };
