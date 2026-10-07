/**
 * SmartRide — HomeHeader Component
 *
 * Header chính: Avatar + Greeting + Location + Notification Bell
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet, Image } from 'react-native';
import { Bell, MapPin } from 'phosphor-react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize } from '@/constants/typography';
import { Spacing } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';

interface HomeHeaderProps {
  userName: string;
  location?: string;
  avatarUrl?: string;
  unreadCount: number;
  onBellPress: () => void;
  onAvatarPress: () => void;
}

export default function HomeHeader({
  userName,
  location = 'TP. Hồ Chí Minh',
  avatarUrl,
  unreadCount,
  onBellPress,
  onAvatarPress,
}: HomeHeaderProps) {
  return (
    <Animated.View entering={FadeInDown.duration(400).delay(100)} style={styles.container}>
      {/* Avatar + Greeting */}
      <Pressable onPress={onAvatarPress} style={styles.leftSection}>
        <View style={styles.avatarContainer}>
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarText}>{userName.charAt(0).toUpperCase()}</Text>
            </View>
          )}
          <View style={styles.onlineDot} />
        </View>
        <View style={styles.greetingContainer}>
          <Text style={styles.greeting}>
            Xin chào, <Text style={styles.userName}>{userName}</Text>! 👋
          </Text>
          <View style={styles.locationRow}>
            <MapPin size={14} color={BRAND_COLOR} weight="fill" />
            <Text style={styles.location} numberOfLines={1}>{location}</Text>
          </View>
        </View>
      </Pressable>

      {/* Bell Icon */}
      <Pressable
        onPress={onBellPress}
        style={({ pressed }) => [styles.bellButton, pressed && styles.bellPressed]}
        hitSlop={8}
      >
        <Bell size={24} color={Colors.neutral[800]} weight="regular" />
        {unreadCount > 0 && (
          <Animated.View entering={FadeInDown.duration(300)} style={styles.badge}>
            <Text style={styles.badgeText}>
              {unreadCount > 9 ? '9+' : unreadCount}
            </Text>
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: Spacing.md,
  },
  avatarContainer: {
    position: 'relative',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.neutral[200],
  },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary[100],
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.neutral[0],
    ...Shadows.sm,
  },
  avatarText: {
    fontFamily: FontFamily.bold,
    fontSize: FontSize.h4,
    color: Colors.primary[700],
  },
  onlineDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.success.main,
    borderWidth: 2,
    borderColor: Colors.neutral[0],
  },
  greetingContainer: {
    flex: 1,
    gap: 2,
  },
  greeting: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[700],
  },
  userName: {
    fontFamily: FontFamily.semiBold,
    color: Colors.neutral[900],
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  location: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    color: Colors.neutral[500],
    flex: 1,
  },
  bellButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.neutral[0],
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
    ...Shadows.sm,
  },
  bellPressed: {
    backgroundColor: Colors.neutral[100],
    transform: [{ scale: 0.95 }],
  },
  badge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.error.main,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: Colors.neutral[0],
  },
  badgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: Colors.neutral[0],
    lineHeight: 12,
  },
});
