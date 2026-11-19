/**
 * SmartRide — Input Component
 *
 * Floating label input field theo Material Design
 * States: default, focused, filled, error, disabled
 * Features: password toggle, left/right icons, error message
 */

import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  TextInput,
  Text,
  StyleSheet,
  Pressable,
  TextInputProps,
  ViewStyle,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  interpolate,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Colors, BRAND_COLOR, BORDER_COLOR } from '@/constants/colors';
import { FontFamily, FontSize, LineHeight } from '@/constants/typography';
import { Radius, Spacing, ComponentHeight } from '@/constants/spacing';

interface InputProps extends Omit<TextInputProps, 'style'> {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  error?: string;
  disabled?: boolean;
  secureTextEntry?: boolean;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  onRightIconPress?: () => void;
  containerStyle?: ViewStyle;
}

const Input = React.memo<InputProps>(({
  label,
  value,
  onChangeText,
  error,
  disabled = false,
  secureTextEntry: secureTextEntryProp = false,
  leftIcon,
  rightIcon,
  onRightIconPress,
  containerStyle,
  ...textInputProps
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [isSecureVisible, setIsSecureVisible] = useState(!secureTextEntryProp);
  const inputRef = useRef<TextInput>(null);

  // Label float animation
  const labelPosition = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    if (isFocused || value) {
      labelPosition.value = withTiming(1, { duration: 200 });
    } else {
      labelPosition.value = withTiming(0, { duration: 200 });
    }
  }, [isFocused, value]);

  const labelAnimatedStyle = useAnimatedStyle(() => {
    const top = interpolate(labelPosition.value, [0, 1], [18, 6]);
    const fontSize = interpolate(labelPosition.value, [0, 1], [16, 12]);

    return {
      top,
      fontSize,
    };
  });

  const handleFocus = useCallback(() => {
    setIsFocused(true);
  }, []);

  const handleBlur = useCallback(() => {
    setIsFocused(false);
  }, []);

  const toggleSecure = useCallback(() => {
    setIsSecureVisible((prev) => !prev);
  }, []);

  // Border color logic
  const borderColor = error
    ? Colors.error.main
    : isFocused
    ? BRAND_COLOR
    : BORDER_COLOR;

  const borderWidth = isFocused || error ? 2 : 1.5;

  // Label color
  const labelColor = error
    ? Colors.error.main
    : isFocused
    ? BRAND_COLOR
    : Colors.neutral[600];

  return (
    <View style={containerStyle}>
      <Pressable
        onPress={() => inputRef.current?.focus()}
        style={[
          styles.container,
          {
            borderColor,
            borderWidth,
            backgroundColor: disabled ? Colors.neutral[100] : Colors.neutral[0],
          },
        ]}
      >
        {/* Left Icon */}
        {leftIcon && (
          <Ionicons
            name={leftIcon}
            size={20}
            color={isFocused ? BRAND_COLOR : Colors.neutral[400]}
            style={styles.leftIcon}
          />
        )}

        {/* Input area */}
        <View style={styles.inputWrapper}>
          {/* Floating label */}
          <Animated.Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[
              styles.label,
              labelAnimatedStyle,
              { color: labelColor },
              leftIcon ? { left: 0 } : undefined,
            ]}
          >
            {label}
          </Animated.Text>

          {/* TextInput */}
          <TextInput
            ref={inputRef}
            value={value}
            onChangeText={onChangeText}
            onFocus={handleFocus}
            onBlur={handleBlur}
            editable={!disabled}
            secureTextEntry={secureTextEntryProp && !isSecureVisible}
            style={[
              styles.input,
              { color: disabled ? Colors.neutral[400] : Colors.neutral[900] },
            ]}
            placeholderTextColor={Colors.neutral[400]}
            selectionColor={BRAND_COLOR}
            {...textInputProps}
          />
        </View>

        {/* Right Icon / Password Toggle */}
        {secureTextEntryProp && (
          <Pressable onPress={toggleSecure} style={styles.rightIcon} hitSlop={8}>
            <Ionicons
              name={isSecureVisible ? 'eye-outline' : 'eye-off-outline'}
              size={20}
              color={Colors.neutral[400]}
            />
          </Pressable>
        )}
        {rightIcon && !secureTextEntryProp && (
          <Pressable
            onPress={onRightIconPress}
            style={styles.rightIcon}
            hitSlop={8}
          >
            <Ionicons name={rightIcon} size={20} color={Colors.neutral[400]} />
          </Pressable>
        )}
      </Pressable>

      {/* Error message */}
      {error && (
        <View style={styles.errorRow}>
          <Ionicons name="alert-circle" size={14} color={Colors.error.main} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}
    </View>
  );
});

Input.displayName = 'Input';

const styles = StyleSheet.create({
  container: {
    height: ComponentHeight.input,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.base,
  },
  inputWrapper: {
    flex: 1,
    justifyContent: 'center',
    height: '100%',
  },
  label: {
    position: 'absolute',
    fontFamily: FontFamily.regular,
    color: Colors.neutral[600],
    backgroundColor: Colors.neutral[0],
    paddingHorizontal: 2,
  },
  input: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodyLg,
    lineHeight: LineHeight.bodyLg,
    paddingTop: 14,
    paddingBottom: 4,
    height: '100%',
  },
  leftIcon: {
    marginRight: Spacing.sm,
  },
  rightIcon: {
    marginLeft: Spacing.sm,
    padding: 4,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    paddingHorizontal: 4,
  },
  errorText: {
    fontFamily: FontFamily.regular,
    fontSize: FontSize.bodySm,
    lineHeight: LineHeight.bodySm,
    color: Colors.error.main,
  },
});

export { Input };
export type { InputProps };
