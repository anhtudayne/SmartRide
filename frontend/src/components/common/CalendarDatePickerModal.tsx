import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Pressable,
} from 'react-native';
import {
  CalendarBlank,
  CaretLeft,
  CaretRight,
  X,
  Check,
} from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import {
  format,
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  isBefore,
  startOfDay,
  addDays,
} from 'date-fns';
import { vi } from 'date-fns/locale';
import { Colors, BRAND_COLOR } from '@/constants/colors';
import { FontFamily } from '@/constants/typography';

interface CalendarDatePickerModalProps {
  visible: boolean;
  selectedDate: Date;
  onSelectDate: (date: Date) => void;
  onClose: () => void;
  minDate?: Date;
  title?: string;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export const CalendarDatePickerModal: React.FC<CalendarDatePickerModalProps> = ({
  visible,
  selectedDate,
  onSelectDate,
  onClose,
  minDate,
  title = 'Chọn ngày khởi hành',
}) => {
  const todayStart = useMemo(() => startOfDay(minDate || new Date()), [minDate]);
  const [currentMonth, setCurrentMonth] = useState<Date>(() =>
    startOfMonth(selectedDate || new Date()),
  );
  const [tempDate, setTempDate] = useState<Date>(() =>
    startOfDay(selectedDate || new Date()),
  );

  useEffect(() => {
    if (visible && selectedDate) {
      const normalized = startOfDay(selectedDate);
      const validDate = isBefore(normalized, todayStart) ? todayStart : normalized;
      setTempDate(validDate);
      setCurrentMonth(startOfMonth(validDate));
    }
  }, [visible, selectedDate, todayStart]);

  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: gridStart, end: gridEnd });
  }, [currentMonth]);

  const canGoPrevMonth = useMemo(() => {
    const prevMonthEnd = endOfMonth(subMonths(currentMonth, 1));
    return !isBefore(prevMonthEnd, todayStart);
  }, [currentMonth, todayStart]);

  const handlePrevMonth = () => {
    if (!canGoPrevMonth) return;
    Haptics.selectionAsync();
    setCurrentMonth((prev) => subMonths(prev, 1));
  };

  const handleNextMonth = () => {
    Haptics.selectionAsync();
    setCurrentMonth((prev) => addMonths(prev, 1));
  };

  const handlePickDay = (day: Date) => {
    const dayStart = startOfDay(day);
    if (isBefore(dayStart, todayStart)) return;
    Haptics.selectionAsync();
    setTempDate(dayStart);
    if (!isSameMonth(dayStart, currentMonth)) {
      setCurrentMonth(startOfMonth(dayStart));
    }
  };

  const handleConfirm = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onSelectDate(tempDate);
    onClose();
  };

  const quickShortcuts = useMemo(() => {
    const actualToday = startOfDay(new Date());
    const labelFor = (d: Date) => {
      if (isSameDay(d, actualToday)) return 'Hôm nay';
      if (isSameDay(d, addDays(actualToday, 1))) return 'Ngày mai';
      if (isSameDay(d, addDays(actualToday, 2))) return 'Ngày kia';
      return format(d, 'dd/MM');
    };
    const d0 = todayStart;
    const d1 = addDays(todayStart, 1);
    const d2 = addDays(todayStart, 2);
    const d7 = addDays(todayStart, 7);
    return [
      { label: labelFor(d0), date: d0 },
      { label: labelFor(d1), date: d1 },
      { label: labelFor(d2), date: d2 },
      { label: '+7 ngày', date: d7 },
    ];
  }, [todayStart]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerTitleWrap}>
              <View style={styles.headerIconBox}>
                <CalendarBlank size={18} color={BRAND_COLOR} weight="bold" />
              </View>
              <View>
                <Text style={styles.headerTitle}>{title}</Text>
                <Text style={styles.headerSubtitle}>
                  Chỉ cho phép chọn từ hôm nay ({format(todayStart, 'dd/MM/yyyy')})
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <X size={18} color={Colors.neutral[600]} weight="bold" />
            </TouchableOpacity>
          </View>

          {/* Quick Shortcuts */}
          <View style={styles.quickRow}>
            {quickShortcuts.map((item, idx) => {
              const active = isSameDay(tempDate, item.date);
              return (
                <TouchableOpacity
                  key={idx}
                  style={[styles.quickChip, active && styles.quickChipActive]}
                  onPress={() => handlePickDay(item.date)}
                >
                  <Text
                    style={[
                      styles.quickChipLabel,
                      active && styles.quickChipLabelActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                  <Text
                    style={[
                      styles.quickChipSub,
                      active && styles.quickChipSubActive,
                    ]}
                  >
                    {format(item.date, 'dd/MM')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Month Navigation */}
          <View style={styles.monthNavRow}>
            <TouchableOpacity
              onPress={handlePrevMonth}
              disabled={!canGoPrevMonth}
              style={[
                styles.monthNavBtn,
                !canGoPrevMonth && styles.monthNavBtnDisabled,
              ]}
            >
              <CaretLeft
                size={18}
                color={canGoPrevMonth ? Colors.neutral[800] : Colors.neutral[300]}
                weight="bold"
              />
            </TouchableOpacity>

            <Text style={styles.monthTitle}>
              {format(currentMonth, "'Tháng' MM, yyyy", { locale: vi })}
            </Text>

            <TouchableOpacity onPress={handleNextMonth} style={styles.monthNavBtn}>
              <CaretRight size={18} color={Colors.neutral[800]} weight="bold" />
            </TouchableOpacity>
          </View>

          {/* Weekday Headers */}
          <View style={styles.weekHeaderRow}>
            {WEEKDAYS.map((w) => (
              <View key={w} style={styles.weekHeaderCell}>
                <Text
                  style={[
                    styles.weekHeaderText,
                    (w === 'T7' || w === 'CN') && { color: '#008055' },
                  ]}
                >
                  {w}
                </Text>
              </View>
            ))}
          </View>

          {/* Days Grid */}
          <View style={styles.daysGrid}>
            {calendarDays.map((day, index) => {
              const dayStart = startOfDay(day);
              const isPast = isBefore(dayStart, todayStart);
              const inMonth = isSameMonth(dayStart, currentMonth);
              const isSelected = isSameDay(dayStart, tempDate);
              const isToday = isSameDay(dayStart, todayStart);

              return (
                <TouchableOpacity
                  key={index}
                  disabled={isPast}
                  onPress={() => handlePickDay(dayStart)}
                  style={styles.dayCellWrapper}
                  activeOpacity={0.75}
                >
                  <View
                    style={[
                      styles.dayCell,
                      isToday && !isSelected && styles.dayCellToday,
                      isSelected && styles.dayCellSelected,
                      isPast && styles.dayCellDisabled,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        !inMonth && styles.dayTextOutside,
                        isToday && !isSelected && styles.dayTextToday,
                        isSelected && styles.dayTextSelected,
                        isPast && styles.dayTextDisabled,
                      ]}
                    >
                      {format(dayStart, 'd')}
                    </Text>
                    {isToday && (
                      <View
                        style={[
                          styles.todayDot,
                          isSelected && { backgroundColor: '#FFFFFF' },
                        ]}
                      />
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Selected Date Summary + Confirm Button */}
          <View style={styles.footerRow}>
            <View style={styles.selectedPreviewBox}>
              <Text style={styles.selectedPreviewLabel}>Ngày đã chọn</Text>
              <Text style={styles.selectedPreviewValue}>
                {format(tempDate, "EEEE, dd/MM/yyyy", { locale: vi })}
              </Text>
            </View>

            <TouchableOpacity
              onPress={handleConfirm}
              style={styles.confirmBtn}
              activeOpacity={0.85}
            >
              <Check size={16} color="#FFFFFF" weight="bold" />
              <Text style={styles.confirmBtnText}>Chọn ngày</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  sheet: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  headerIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#E6F9F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: Colors.neutral[900],
  },
  headerSubtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 11.5,
    color: Colors.neutral[500],
    marginTop: 1,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  quickChip: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: '#F8FAF9',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
  },
  quickChipActive: {
    backgroundColor: '#E6F9F2',
    borderColor: BRAND_COLOR,
  },
  quickChipLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: Colors.neutral[700],
  },
  quickChipLabelActive: {
    color: '#008055',
    fontFamily: FontFamily.bold,
  },
  quickChipSub: {
    fontFamily: FontFamily.regular,
    fontSize: 10.5,
    color: Colors.neutral[500],
    marginTop: 1,
  },
  quickChipSubActive: {
    color: '#008055',
  },
  monthNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  monthNavBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavBtnDisabled: {
    opacity: 0.4,
  },
  monthTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: Colors.neutral[900],
  },
  weekHeaderRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekHeaderCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  weekHeaderText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: Colors.neutral[500],
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 14,
  },
  dayCellWrapper: {
    width: '14.2857%',
    aspectRatio: 1,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCell: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCellToday: {
    borderWidth: 1.5,
    borderColor: BRAND_COLOR,
    backgroundColor: '#F0FBF7',
  },
  dayCellSelected: {
    backgroundColor: BRAND_COLOR,
    shadowColor: BRAND_COLOR,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 3,
  },
  dayCellDisabled: {
    opacity: 0.32,
  },
  dayText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: Colors.neutral[900],
  },
  dayTextOutside: {
    color: Colors.neutral[400],
  },
  dayTextToday: {
    color: '#008055',
    fontFamily: FontFamily.bold,
  },
  dayTextSelected: {
    color: '#FFFFFF',
    fontFamily: FontFamily.bold,
  },
  dayTextDisabled: {
    color: Colors.neutral[400],
  },
  todayDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: BRAND_COLOR,
    marginTop: 1,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 12,
  },
  selectedPreviewBox: {
    flex: 1,
  },
  selectedPreviewLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Colors.neutral[500],
  },
  selectedPreviewValue: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: Colors.neutral[900],
    textTransform: 'capitalize',
    marginTop: 1,
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_COLOR,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 12,
  },
  confirmBtnText: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
});
