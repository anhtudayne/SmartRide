import { IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';
import { Type } from 'class-transformer';

export class AutocompleteDto {
  @IsOptional()
  @IsString()
  text?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  focusLat?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  focusLng?: number;

  @IsOptional()
  @IsString()
  circleCenter?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  circleRadius?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  displayType?: number = 2;
}

