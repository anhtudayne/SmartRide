import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface PlaceSuggestion {
  refid: string;
  name: string;
  address: string;
  display: string;
  distance?: number;
}

export interface PlaceDetailResult {
  refid: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  city?: string;
  district?: string;
  ward?: string;
  display?: string;
  hs_num?: string;
  street?: string;
}

export interface ReverseGeocodeResult {
  address: string;
  lat: number;
  lng: number;
  name?: string;
  display?: string;
  ref_id?: string;
  city?: string;
  district?: string;
  ward?: string;
  data_old?: {
    address: string;
    lat: number;
    lng: number;
    name?: string;
    display?: string;
    ref_id?: string;
  } | null;
}

@Injectable()
export class GeoService {
  private readonly logger = new Logger(GeoService.name);
  private readonly apiKey: string;
  private readonly baseUrl = 'https://maps.vietmap.vn/api';

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('VIETMAP_API_KEY') || '';
    if (!this.apiKey) {
      this.logger.warn('VIETMAP_API_KEY is not configured in environment!');
    }
  }

  private readonly autocompleteCache = new Map<string, { data: PlaceSuggestion[]; exp: number }>();
  private readonly placeDetailCache = new Map<string, { data: PlaceDetailResult; exp: number }>();

  /**
   * VietMap Autocomplete API v4 — Tìm kiếm POI theo từ khóa + mã danh mục (`cats`) trong vòng tròn bán kính
   * Ví dụ tìm Trạm xăng: text='xăng', layers='POI', cats='10009', radiusM=3000
   */
  async searchPoiNearby(params: {
    text: string;
    lat: number;
    lng: number;
    radiusM?: number;
    cats?: string;
    layers?: string;
    limit?: number;
    displayType?: number;
  }): Promise<PlaceSuggestion[]> {
    const cleanText = params.text ? params.text.trim() : '';
    if (cleanText.length < 2 || !this.apiKey) {
      return [];
    }

    const radiusM = params.radiusM ?? 3000;
    const layers = params.layers ?? 'POI';
    const cats = params.cats ?? '';
    const limit = params.limit ?? 8;
    const displayType = params.displayType ?? 2;
    const center = `${params.lat},${params.lng}`;

    const cacheKey = `poi:${cleanText.toLowerCase()}:${params.lat.toFixed(4)},${params.lng.toFixed(4)}:${radiusM}:${layers}:${cats}:${displayType}`;
    const cached = this.autocompleteCache.get(cacheKey);
    if (cached && cached.exp > Date.now()) {
      return cached.data.slice(0, limit);
    }

    try {
      const url = new URL(`${this.baseUrl}/autocomplete/v4`);
      url.searchParams.set('apikey', this.apiKey);
      url.searchParams.set('text', cleanText);
      url.searchParams.set('focus', center);
      url.searchParams.set('circle_center', center);
      url.searchParams.set('circle_radius', String(radiusM));
      url.searchParams.set('layers', layers);
      url.searchParams.set('display_type', String(displayType));
      if (cats) {
        url.searchParams.set('cats', cats);
      }

      const response = await fetch(url.toString());
      if (response.status === 429) {
        this.logger.warn(`VietMap rate limit hit (429) in searchPoiNearby("${cleanText}")`);
        return cached?.data.slice(0, limit) ?? [];
      }
      if (!response.ok) {
        throw new Error(`VietMap POI API returned status ${response.status}`);
      }

      const json = await response.json();
      const rawList = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];

      const result: PlaceSuggestion[] = rawList.slice(0, 10).map((item: any) => ({
        refid: item.ref_id || item.refid || '',
        name: item.name || '',
        address: item.address || item.display || '',
        display: item.display || item.address || item.name || '',
        distance: typeof item.distance === 'number' ? Math.round(item.distance * 1000) / 1000 : undefined,
      }));

      // Cache POI trong 30 phút
      this.autocompleteCache.set(cacheKey, {
        data: result,
        exp: Date.now() + 30 * 60 * 1000,
      });

      return result.slice(0, limit);
    } catch (err: any) {
      this.logger.warn(`searchPoiNearby error ("${cleanText}"): ${err.message}`);
      return cached?.data.slice(0, limit) ?? [];
    }
  }

  /**
   * VietMap Autocomplete API v4
   * Hỗ trợ tìm kiếm theo từ khoá, toạ độ focus, vòng tròn bán kính circle_center & circle_radius,
   * trả về tối đa 10 Search Results.
   */
  async autocomplete(
    text: string,
    focusLat?: number,
    focusLng?: number,
    circleCenter?: string,
    circleRadius?: number,
    displayType: number = 2,
  ): Promise<PlaceSuggestion[]> {
    let cleanText = text ? text.trim() : '';

    // Nếu không có text nhưng có toạ độ vòng tròn (chọn điểm từ bản đồ), lấy địa chỉ đảo làm từ khoá
    if (cleanText.length < 2 && circleCenter) {
      const [cLat, cLng] = circleCenter.split(',').map((s) => parseFloat(s.trim()));
      if (!isNaN(cLat) && !isNaN(cLng) && cLat >= 7 && cLat <= 25 && cLng >= 100 && cLng <= 112) {
        try {
          const rev = await this.reverseGeocode(cLat, cLng);
          cleanText = rev.name || rev.address.split(',')[0] || 'đường';
        } catch {
          cleanText = 'đường';
        }
      } else {
        cleanText = 'đường';
      }
    }

    if (cleanText.length < 2) {
      return [];
    }

    const cacheKey = `${cleanText.toLowerCase()}_${focusLat ?? ''}_${focusLng ?? ''}_${circleCenter ?? ''}_${circleRadius ?? ''}_${displayType}`;
    const cached = this.autocompleteCache.get(cacheKey);
    if (cached && cached.exp > Date.now()) {
      return cached.data;
    }

    try {
      const url = new URL(`${this.baseUrl}/autocomplete/v4`);
      url.searchParams.set('apikey', this.apiKey);
      url.searchParams.set('text', cleanText);
      url.searchParams.set('display_type', String(displayType || 2));

      if (focusLat !== undefined && focusLng !== undefined) {
        url.searchParams.set('focus', `${focusLat},${focusLng}`);
      }

      if (circleCenter && circleRadius) {
        url.searchParams.set('circle_center', circleCenter);
        url.searchParams.set('circle_radius', String(circleRadius));
      }

      const response = await fetch(url.toString());
      if (response.status === 429) {
        this.logger.warn(`VietMap rate limit hit (429) for "${cleanText}", using fallback`);
        return cached?.data ?? [];
      }
      if (!response.ok) {
        throw new Error(`VietMap API returned status ${response.status}`);
      }

      const json = await response.json();
      const rawList = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : [];

      const result: PlaceSuggestion[] = rawList.slice(0, 10).map((item: any) => ({
        refid: item.ref_id || item.refid || '',
        name: item.name || '',
        address: item.address || item.display || '',
        display: item.display || item.address || item.name || '',
        distance: typeof item.distance === 'number' ? Math.round(item.distance * 10) / 10 : undefined,
      }));

      // Cache trong 10 phút
      this.autocompleteCache.set(cacheKey, {
        data: result,
        exp: Date.now() + 10 * 60 * 1000,
      });

      return result;
    } catch (err: any) {
      this.logger.error(`Autocomplete v4 error: ${err.message}`);
      return cached?.data ?? [];
    }
  }

  /**
   * VietMap Place Detail v4
   * https://maps.vietmap.vn/docs/vi/map-api/place-v4/
   */
  async placeDetail(refid: string): Promise<PlaceDetailResult> {
    if (!refid) {
      throw new HttpException('refid không được để trống', HttpStatus.BAD_REQUEST);
    }

    const cached = this.placeDetailCache.get(refid);
    if (cached && cached.exp > Date.now()) {
      return cached.data;
    }

    try {
      const url = new URL(`${this.baseUrl}/place/v4`);
      url.searchParams.set('apikey', this.apiKey);
      url.searchParams.set('refid', refid);

      const response = await fetch(url.toString());
      if (!response.ok) {
        throw new Error(`VietMap API returned status ${response.status}`);
      }

      const data = await response.json();
      const detail: PlaceDetailResult = {
        refid: data.ref_id || refid,
        name: data.name || data.display || data.address || '',
        address: data.display || data.address || '',
        lat: Number(data.lat),
        lng: Number(data.lng),
        city: data.city || undefined,
        district: data.district || undefined,
        ward: data.ward || undefined,
        display: data.display || undefined,
        hs_num: data.hs_num || undefined,
        street: data.street || undefined,
      };
      this.placeDetailCache.set(refid, {
        data: detail,
        exp: Date.now() + 24 * 60 * 60 * 1000,
      });
      return detail;
    } catch (err: any) {
      this.logger.error(`Place detail v4 error: ${err.message}`);
      throw new HttpException(
        `Lỗi lấy chi tiết địa điểm: ${err.message}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /**
   * VietMap Reverse Geocode v4
   * https://maps.vietmap.vn/docs/vi/map-api/reverse-v4/
   */
  async reverseGeocode(
    lat: number,
    lng: number,
    displayType = 2,
  ): Promise<ReverseGeocodeResult> {
    if (!lat || !lng || isNaN(lat) || isNaN(lng) || lat < 7 || lat > 25 || lng < 100 || lng > 112) {
      return {
        address: `${lat || 0}, ${lng || 0}`,
        lat: lat || 0,
        lng: lng || 0,
        name: '',
        display: `${lat || 0}, ${lng || 0}`,
        data_old: null,
      };
    }

    try {
      const url = new URL(`${this.baseUrl}/reverse/v4`);
      url.searchParams.set('apikey', this.apiKey);
      url.searchParams.set('lat', String(lat));
      url.searchParams.set('lng', String(lng));
      url.searchParams.set('display_type', String(displayType || 2));

      const response = await fetch(url.toString());
      if (!response.ok) {
        throw new Error(`VietMap API returned status ${response.status}`);
      }

      const data = await response.json();
      const first = Array.isArray(data) ? data[0] : data;

      if (!first) {
        return {
          address: `${lat}, ${lng}`,
          lat,
          lng,
        };
      }

      const oldObj = first.data_old;

      return {
        address: first.display || first.address || `${lat}, ${lng}`,
        lat: Number(first.lat) || lat,
        lng: Number(first.lng) || lng,
        name: first.name || '',
        display: first.display || '',
        ref_id: first.ref_id,
        city: first.city || undefined,
        district: first.district || undefined,
        ward: first.ward || undefined,
        data_old: oldObj
          ? {
              address: oldObj.display || oldObj.address || '',
              lat: Number(oldObj.lat) || lat,
              lng: Number(oldObj.lng) || lng,
              name: oldObj.name || '',
              display: oldObj.display || '',
              ref_id: oldObj.ref_id,
            }
          : null,
      };
    } catch (err: any) {
      this.logger.error(`Reverse geocode v4 error: ${err.message}`);
      throw new HttpException(
        `Lỗi giải mã toạ độ sang địa chỉ: ${err.message}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /**
   * VietMap Geocode v3 (tìm toạ độ từ địa chỉ chuỗi)
   */
  async geocode(address: string): Promise<PlaceDetailResult[]> {
    if (!address || address.trim().length === 0) {
      return [];
    }

    try {
      const url = new URL(`${this.baseUrl}/search/v3`);
      url.searchParams.set('apikey', this.apiKey);
      url.searchParams.set('text', address.trim());

      const response = await fetch(url.toString());
      if (!response.ok) {
        throw new Error(`VietMap API returned status ${response.status}`);
      }

      const data = await response.json();
      if (!Array.isArray(data)) {
        return [];
      }

      return data.map((item: any) => ({
        refid: item.ref_id || '',
        name: item.name || '',
        address: item.address || item.display || '',
        lat: Number(item.lat),
        lng: Number(item.lng),
        city: item.city,
        district: item.district,
        ward: item.ward,
      }));
    } catch (err: any) {
      this.logger.error(`Geocode error: ${err.message}`);
      throw new HttpException(
        `Lỗi tra cứu toạ độ từ địa chỉ: ${err.message}`,
        HttpStatus.BAD_GATEWAY,
      );
    }
  }
}
