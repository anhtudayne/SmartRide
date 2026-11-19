import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class UpdateBankAccountDto {
  @IsString()
  @IsNotEmpty({ message: 'Tên ngân hàng không được để trống' })
  bankName: string;

  @IsString()
  @IsNotEmpty({ message: 'Số tài khoản không được để trống' })
  bankAccountNumber: string;

  @IsString()
  @IsNotEmpty({ message: 'Tên chủ tài khoản không được để trống' })
  bankAccountName: string;

  @IsString()
  @IsOptional()
  bankBin?: string;
}
