import { IsNotEmpty, IsString } from 'class-validator';

export class PlaceDetailDto {
  @IsString()
  @IsNotEmpty()
  refid: string;
}
