/**
 * SmartRide — Card Component
 *
 * Card wrapper hiện đại:
 * - Nền trắng tinh (#FFFFFF)
 * - Bo góc vuông vức 12px (Radius.card)
 * - Viền mảnh 1px (#E2E8F0) chống nhòe
 * - Shadow cực nhẹ chuẩn thiết kế
 */

import React from 'react';
import { View, StyleSheet, ViewStyle, Pressable } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { Colors } from '@/constants/colors';
import { Radius, Spacing } from '@/constants/spacing';
import { Shadows } from '@/constants/shadows';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface CardProps {
  children: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
  shadow?: keyof typeof Shadows;
  padding?: number;
  noPadding?: boolean;
  bordered?: boolean;
}

const Card = React.memo<CardProps>(({
  children,
  onPress,
  style,
  shadow = 'subtle',
  padding,
  noPadding = false,
  bordered = true,
}) => {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (onPress) {
      scale.value = withSpring(0.985, { damping: 15, stiffness: 300 });
    }
  };

  const handlePressOut = () => {
    if (onPress) {
      scale.value = withSpring(1, { damping: 15, stiffness: 300 });
    }
  };

  const cardStyle: ViewStyle[] = [
    styles.card,
    Shadows[shadow] || Shadows.subtle,
    bordered ? styles.bordered : undefined,
    noPadding ? undefined : { padding: padding ?? Spacing.base },
    style,
  ].filter(Boolean) as ViewStyle[];

  if (onPress) {
    return (
      <AnimatedPressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[cardStyle, animatedStyle]}
      >
        {children}
      </AnimatedPressable>
    );
  }

  return <View style={cardStyle}>{children}</View>;
});

Card.displayName = 'Card';

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.card, // 12px
    overflow: 'hidden',
  },
  bordered: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
});

export { Card };
export type { CardProps };
