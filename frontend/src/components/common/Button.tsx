/**
 * SmartRide — Button Component
 *
 * 5 variants: primary, secondary, outline, ghost, danger
 * 3 sizes: sm (36px), md (48px), lg (56px)
 * States: default, pressed, disabled, loading
 */

import React, { useCallback } from 'react';
import {
  Pressable,
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
} from 'react-native-reanimated';
import { Colors, BRAND_COLOR, DARK_BG } from '@/constants/colors';
import { FontFamily, FontSize, LineHeight } from '@/constants/typography';
import { Radius } from '@/constants/spacing';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// ─── Types ───
type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  icon?: React.ReactNode;
  style?: ViewStyle;
}

// ─── Style Maps ───
const variantStyles: Record<ButtonVariant, { bg: string; text: string; border?: string; pressedBg: string }> = {
  primary: {
    bg: BRAND_COLOR,
    text: Colors.neutral[0],
    pressedBg: Colors.primary[600],
  },
  secondary: {
    bg: 'transparent',
    text: BRAND_COLOR,
    border: BRAND_COLOR,
    pressedBg: Colors.primary[50],
  },
  outline: {
    bg: 'transparent',
    text: Colors.secondary[500],
    border: Colors.neutral[300],
    pressedBg: Colors.neutral[100],
  },
  ghost: {
    bg: 'transparent',
    text: Colors.neutral[600],
    pressedBg: Colors.neutral[100],
  },
  danger: {
    bg: Colors.error.main,
    text: Colors.neutral[0],
    pressedBg: Colors.error.dark,
  },
};

const sizeStyles: Record<ButtonSize, { height: number; paddingH: number; fontSize: number; lineHeight: number }> = {
  sm: { height: 36, paddingH: 16, fontSize: FontSize.bodyMd, lineHeight: LineHeight.bodyMd },
  md: { height: 48, paddingH: 20, fontSize: FontSize.bodyLg, lineHeight: LineHeight.bodyLg },
  lg: { height: 56, paddingH: 24, fontSize: FontSize.bodyLg, lineHeight: LineHeight.bodyLg },
};

// ─── Component ───
const Button = React.memo<ButtonProps>(({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  fullWidth = true,
  icon,
  style,
}) => {
  const scale = useSharedValue(1);
  const vStyle = variantStyles[variant];
  const sStyle = sizeStyles[size];

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = useCallback(() => {
    scale.value = withSpring(0.97, { damping: 15, stiffness: 300 });
  }, []);

  const handlePressOut = useCallback(() => {
    scale.value = withSpring(1, { damping: 15, stiffness: 300 });
  }, []);

  const handlePress = useCallback(() => {
    if (!disabled && !loading) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onPress();
    }
  }, [disabled, loading, onPress]);

  const isDisabled = disabled || loading;

  const containerStyle: ViewStyle[] = [
    styles.base,
    {
      height: sStyle.height,
      paddingHorizontal: sStyle.paddingH,
      backgroundColor: isDisabled ? Colors.neutral[300] : vStyle.bg,
      borderRadius: Radius.md,
    },
    vStyle.border && !isDisabled
      ? { borderWidth: 1.5, borderColor: vStyle.border }
      : undefined,
    fullWidth ? styles.fullWidth : undefined,
    style,
  ].filter(Boolean) as ViewStyle[];

  const textStyle: TextStyle = {
    fontFamily: FontFamily.semiBold,
    fontSize: sStyle.fontSize,
    lineHeight: sStyle.lineHeight,
    color: isDisabled ? Colors.neutral[500] : vStyle.text,
  };

  return (
    <AnimatedPressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={isDisabled}
      style={[containerStyle, animatedStyle]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={isDisabled ? Colors.neutral[500] : vStyle.text}
        />
      ) : (
        <>
          {icon && icon}
          <Text style={textStyle}>{title}</Text>
        </>
      )}
    </AnimatedPressable>
  );
});

Button.displayName = 'Button';

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  fullWidth: {
    width: '100%',
  },
});

export { Button };
export type { ButtonProps, ButtonVariant, ButtonSize };
