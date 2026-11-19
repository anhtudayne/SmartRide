/**
 * SmartRide — LocationInput Component
 *
 * Ô tìm kiếm & gợi ý địa chỉ tái sử dụng:
 * - Debounce 300ms khi gõ
 * - Gọi BE proxy /api/v1/geo/autocomplete -> VietMap Autocomplete v3
 * - Chọn gợi ý -> gọi BE proxy /api/v1/geo/place -> trả toạ độ chính xác {lat, lng, address}
 * - Các phím tắt nhanh: 📍 Vị trí hiện tại, 🗺️ Chọn trên bản đồ
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { Radius, BRAND_COLOR, BRAND_DARK, BRAND_SOFT, BORDER_COLOR } from '@/constants';
import { geoService, PlaceSuggestion } from '@/services/geoService';
import {
  useAutocomplete,
  useFetchPlaceDetailMutation,
  useReverseGeocodeMutation,
} from '@/hooks/useGeo';

export interface SelectedLocation {
  address: string;
  lat: number;
  lng: number;
  name?: string;
}

export interface LocationInputProps {
  placeholder?: string;
  initialValue?: string;
  focusLat?: number;
  focusLng?: number;
  onSelectLocation: (location: SelectedLocation) => void;
  onPressMapPicker?: () => void;
}

export const LocationInput: React.FC<LocationInputProps> = ({
  placeholder = 'Nhập điểm đón hoặc điểm đến...',
  initialValue = '',
  focusLat,
  focusLng,
  onSelectLocation,
  onPressMapPicker,
}) => {
  const [query, setQuery] = useState(initialValue);
  const [debouncedQuery, setDebouncedQuery] = useState(initialValue);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isManualLoading, setIsManualLoading] = useState(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // TanStack Query: Autocomplete v4 tự động cache kết quả, huỷ query cũ khi đang gõ tiếp
  const { data: suggestions = [], isFetching: isSearching } = useAutocomplete(
    debouncedQuery,
    focusLat,
    focusLng,
    undefined,
    undefined,
    { enabled: showDropdown },
  );

  const placeDetailMutation = useFetchPlaceDetailMutation();
  const reverseMutation = useReverseGeocodeMutation();

  const isLoading = isSearching || placeDetailMutation.isPending || isManualLoading;

  useEffect(() => {
    setQuery(initialValue);
    setDebouncedQuery(initialValue);
  }, [initialValue]);

  const handleTextChange = (text: string) => {
    setQuery(text);
    if (text.trim().length < 2) {
      setShowDropdown(false);
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
      return;
    }

    setShowDropdown(true);

    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    debounceTimer.current = setTimeout(() => {
      setDebouncedQuery(text.trim());
    }, 300);
  };

  const handleSelectSuggestion = async (item: PlaceSuggestion) => {
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }
    Keyboard.dismiss();
    setQuery(item.name || item.address);
    setShowDropdown(false);

    try {
      if (item.refid) {
        const detail = await placeDetailMutation.mutateAsync(item.refid);
        onSelectLocation({
          address: detail.address || item.address,
          lat: detail.lat,
          lng: detail.lng,
          name: detail.name || item.name,
        });
      } else {
        const list = await geoService.geocode(item.address);
        if (list.length > 0) {
          onSelectLocation({
            address: list[0].address,
            lat: list[0].lat,
            lng: list[0].lng,
            name: list[0].name,
          });
        }
      }
    } catch {
      // ignore
    }
  };

  const handleUseCurrentLocation = async () => {
    Keyboard.dismiss();
    setShowDropdown(false);
    setIsManualLoading(true);

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setIsManualLoading(false);
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const { latitude, longitude } = loc.coords;
      const rev = await reverseMutation.mutateAsync({ lat: latitude, lng: longitude });

      setQuery(rev.address);
      onSelectLocation({
        address: rev.address,
        lat: latitude,
        lng: longitude,
        name: 'Vị trí hiện tại của bạn',
      });
    } catch {
      // fallback
    } finally {
      setIsManualLoading(false);
    }
  };

  const handleClear = () => {
    setQuery('');
    setDebouncedQuery('');
    setShowDropdown(false);
  };

  return (
    <View style={styles.container}>
      {/* Ô nhập input */}
      <View style={styles.inputBox}>
        <Ionicons name="search" size={20} color="#666" style={styles.searchIcon} />
        <TextInput
          style={styles.textInput}
          placeholder={placeholder}
          placeholderTextColor="#999"
          value={query}
          onChangeText={handleTextChange}
          onFocus={() => setShowDropdown(true)}
        />
        {isLoading ? (
          <ActivityIndicator size="small" color="#0066FF" style={styles.trailingIcon} />
        ) : query.length > 0 ? (
          <TouchableOpacity onPress={handleClear} style={styles.trailingIcon}>
            <Ionicons name="close-circle" size={18} color="#999" />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Menu thả xuống gợi ý */}
      {showDropdown && (
        <View style={styles.dropdown}>
          {/* 2 phím tắt trên cùng */}
          <TouchableOpacity
            style={styles.actionRow}
            onPress={handleUseCurrentLocation}
          >
            <View style={[styles.actionIconBox, { backgroundColor: BRAND_SOFT }]}>
              <Ionicons name="navigate" size={18} color={BRAND_COLOR} />
            </View>
            <Text style={[styles.actionText, { color: BRAND_DARK }]}>Sử dụng vị trí hiện tại</Text>
          </TouchableOpacity>

          {onPressMapPicker && (
            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => {
                setShowDropdown(false);
                onPressMapPicker();
              }}
            >
              <View style={[styles.actionIconBox, { backgroundColor: BRAND_SOFT }]}>
                <Ionicons name="map" size={18} color={BRAND_COLOR} />
              </View>
              <Text style={[styles.actionText, { color: BRAND_DARK }]}>Chọn điểm trên bản đồ</Text>
            </TouchableOpacity>
          )}

          {/* Danh sách địa chỉ VietMap Autocomplete v4 (tối đa 10 kết quả) */}
          {suggestions.length > 0 ? (
            suggestions.slice(0, 10).map((item, index) => (
              <TouchableOpacity
                key={`${item.refid}_${index}`}
                style={styles.suggestionRow}
                onPress={() => handleSelectSuggestion(item)}
              >
                <Ionicons name="location-outline" size={20} color="#666" style={styles.itemIcon} />
                <View style={styles.suggestionContent}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={[styles.suggestionName, { flex: 1 }]} numberOfLines={1}>
                      {item.name || item.display}
                    </Text>
                    {typeof item.distance === 'number' && (
                      <Text style={{ fontSize: 11, color: '#008055', fontWeight: '600', marginLeft: 6 }}>
                        {item.distance} km
                      </Text>
                    )}
                  </View>
                  <Text style={styles.suggestionAddress} numberOfLines={2}>
                    {item.address}
                  </Text>
                </View>
              </TouchableOpacity>
            ))
          ) : query.trim().length >= 2 && !isLoading ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyText}>Không tìm thấy địa điểm phù hợp</Text>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    zIndex: 10,
    width: '100%',
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.input,
    paddingHorizontal: 12,
    height: 48,
    borderWidth: 1,
    borderColor: BORDER_COLOR,
  },
  searchIcon: {
    marginRight: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: '#1C1C1E',
    paddingVertical: 0,
  },
  trailingIcon: {
    marginLeft: 8,
  },
  dropdown: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.card,
    marginTop: 6,
    maxHeight: 280,
    borderWidth: 1,
    borderColor: BORDER_COLOR,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
    overflow: 'hidden',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0F0F0',
  },
  actionIconBox: {
    width: 32,
    height: 32,
    borderRadius: Radius.chip,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  actionText: {
    fontSize: 14,
    color: '#0066FF',
    fontWeight: '600',
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0F0F0',
  },
  itemIcon: {
    marginRight: 10,
  },
  suggestionContent: {
    flex: 1,
  },
  suggestionName: {
    fontSize: 14,
    color: '#1C1C1E',
    fontWeight: '600',
    marginBottom: 2,
  },
  suggestionAddress: {
    fontSize: 12,
    color: '#666',
  },
  emptyBox: {
    padding: 16,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: '#8E8E93',
  },
});
