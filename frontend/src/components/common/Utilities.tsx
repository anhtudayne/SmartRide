/**
 * SmartRide — Divider, LoadingSpinner, ScreenWrapper Components
 */

import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator, ViewStyle, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily, FontSize, LineHeight } from '@/constants/typography';
import { Spacing, Layout } from '@/constants/spacing';

// ═══════════════════════════════════════════
// DIVIDER
// ═══════════════════════════════════════════

interface DividerProps {
  text?: string;
  style?: ViewStyle;
}

const Divider = React.memo<DividerProps>(({ text, style }) => {
  if (text) {
    return (
      <View style={[styles.dividerRow, style]}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>{text}</Text>
        <View style={styles.dividerLine} />
      </View>
    );
  }
  return <View style={[styles.dividerSimple, style]} />;
});

Divider.displayName = 'Divider';

// ═══════════════════════════════════════════
// LOADING SPINNER
// ═══════════════════════════════════════════

interface LoadingSpinnerProps {
  size?: 'small' | 'large';
  color?: string;
  fullScreen?: boolean;
  message?: string;
}

const LoadingSpinner = React.memo<LoadingSpinnerProps>(({
  size = 'large',
  color = BRAND_COLOR,
  fullScreen = false,
  message,
}) => {
  if (fullScreen) {
    return (
      <View style={styles.fullScreenLoader}>
        <ActivityIndicator size={size} color={color} />
        {message && <Text style={styles.loadingText}>{message}</Text>}
      </View>
    );
  }

  return (
    <View style={styles.inlineLoader}>
      <ActivityIndicator size={size} color={color} />
      {message && <Text style={styles.loadingText}>{message}</Text>}
    </View>
  );
});

LoadingSpinner.displayName = 'LoadingSpinner';

// ═══════════════════════════════════════════
// SCREEN WRAPPER
// ═══════════════════════════════════════════

interface ScreenWrapperProps {
  children: React.ReactNode;
  scrollable?: boolean;
  padded?: boolean;
  style?: ViewStyle;
  safeArea?: boolean;
}

const ScreenWrapper = React.memo<ScreenWrapperProps>(({
  children,
  scrollable = false,
  padded = true,
  style,
  safeArea = true,
}) => {
  const Container = safeArea ? SafeAreaView : View;
  const contentStyle: ViewStyle[] = [
    styles.screen,
    padded && styles.padded,
    style,
  ].filter(Boolean) as ViewStyle[];

  if (scrollable) {
    return (
      <Container style={styles.safeArea}>
        <ScrollView
          style={styles.screen}
          contentContainerStyle={[padded && styles.padded, styles.scrollContent, style]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </Container>
    );
  }

  return (
    <Container style={styles.safeArea}>
      <View style={contentStyle}>{children}</View>
    </Container>
  );
});

ScreenWrapper.displayName = 'ScreenWrapper';

// ═══════════════════════════════════════════
// SECTION HEADER
// ═══════════════════════════════════════════

interface SectionHeaderProps {
  title: string;
  actionText?: string;
  onAction?: () => void;
  style?: ViewStyle;
}

const SectionHeader = React.memo<SectionHeaderProps>(({
  title,
  actionText,
  onAction,
  style,
}) => (
  <View style={[styles.sectionHeader, style]}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {actionText && onAction && (
      <Text style={styles.sectionAction} onPress={onAction}>
        {actionText}
      </Text>
    )}
  </View>
));

SectionHeader.displayName = 'SectionHeader';

// ═══════════════════════════════════════════
// STYLES
// ═══════════════════════════════════════════

const styles = StyleSheet.create({
  // Divider
  dividerSimple: {
    height: 1,
    backgroundColor: Colors.neutral[200],
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.neutral[200],
  },
  dividerText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    lineHeight: LineHeight.bodySm,
    color: Colors.neutral[500],
  },

  // Loading
  fullScreenLoader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.neutral[0],
    gap: Spacing.md,
  },
  inlineLoader: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing['2xl'],
    gap: Spacing.sm,
  },
  loadingText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyMd,
    color: Colors.neutral[600],
  },

  // Screen
  safeArea: {
    flex: 1,
    backgroundColor: Colors.neutral[0],
  },
  screen: {
    flex: 1,
    backgroundColor: Colors.neutral[0],
  },
  padded: {
    paddingHorizontal: Layout.screenPaddingH,
  },
  scrollContent: {
    flexGrow: 1,
  },

  // Section Header
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: FontSize.bodyMd,
    lineHeight: LineHeight.bodyMd,
    color: Colors.neutral[900],
  },
  sectionAction: {
    fontFamily: FontFamily.medium,
    fontSize: FontSize.bodyMd,
    color: BRAND_COLOR,
  },
});

export { Divider, LoadingSpinner, ScreenWrapper, SectionHeader };
export type { DividerProps, LoadingSpinnerProps, ScreenWrapperProps, SectionHeaderProps };
