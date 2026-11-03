import { IsNotEmpty, IsNumber, IsOptional } from 'class-validator';
import { Type } from 'class-transformer';

export class ReverseGeocodeDto {
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  lat: number;

  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  lng: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  displayType?: number = 2;
}
