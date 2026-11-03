import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { GeoService } from './geo.service.js';
import { AutocompleteDto } from './dto/autocomplete.dto.js';
import { PlaceDetailDto } from './dto/place-detail.dto.js';
import { ReverseGeocodeDto } from './dto/reverse-geocode.dto.js';
import { GeocodeDto } from './dto/geocode.dto.js';

@ApiTags('Geo')
@Public()
@Controller(['v1/geo', 'geo'])
export class GeoController {
  constructor(private readonly geoService: GeoService) {}

  @Get('autocomplete')
  @ApiOperation({ summary: 'Gợi ý địa chỉ bằng VietMap Autocomplete v4 theo chuẩn cũ 3 cấp (tối đa 10 kết quả)' })
  @ApiResponse({ status: 200, description: 'Danh sách gợi ý địa điểm' })
  async autocomplete(@Query() dto: AutocompleteDto) {
    return this.geoService.autocomplete(
      dto.text ?? '',
      dto.focusLat,
      dto.focusLng,
      dto.circleCenter,
      dto.circleRadius,
      dto.displayType ?? 2,
    );
  }

  @Get('place')
  @ApiOperation({ summary: 'Chi tiết địa điểm và toạ độ từ refid' })
  @ApiResponse({ status: 200, description: 'Toạ độ và chi tiết địa điểm' })
  async placeDetail(@Query() dto: PlaceDetailDto) {
    return this.geoService.placeDetail(dto.refid);
  }

  @Get('reverse')
  @ApiOperation({ summary: 'Giải mã toạ độ sang địa chỉ bằng VietMap Reverse v4 theo chuẩn cũ 3 cấp' })
  @ApiResponse({ status: 200, description: 'Địa chỉ tương ứng với toạ độ (định dạng cũ 3 cấp: Phường, Quận, Tỉnh/TP)' })
  async reverseGeocode(@Query() dto: ReverseGeocodeDto) {
    return this.geoService.reverseGeocode(dto.lat, dto.lng, dto.displayType ?? 2);
  }

  @Get('geocode')
  @ApiOperation({ summary: 'Tra cứu toạ độ từ địa chỉ bằng VietMap Geocode v3' })
  @ApiResponse({ status: 200, description: 'Danh sách toạ độ tìm thấy' })
  async geocode(@Query() dto: GeocodeDto) {
    return this.geoService.geocode(dto.address);
  }
}
