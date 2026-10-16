import {
  Controller,
  Post,
  Get,
  Param,
  UseInterceptors,
  UploadedFile,
  Res,
  HttpCode,
  HttpStatus,
  BadRequestException,
  Req,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiConsumes,
  ApiBearerAuth,
  ApiBody,
  ApiParam,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { UploadService } from './upload.service.js';
import { CurrentUser, Public } from '../common/decorators/index.js';
import { Role } from '@prisma/client';
import 'multer';

@ApiTags('Upload')
@Controller('upload')
export class UploadController {
  constructor(private readonly uploadService: UploadService) {}

  /**
   * Upload ảnh công khai (Avatar, ảnh xe) → lưu trên Cloudinary CDN
   */
  @Public()
  @Post('public')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ summary: 'Upload ảnh công khai (Avatar, xe) — lưu trên Cloudinary CDN' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Upload thành công, trả về URL Cloudinary CDN',
    schema: {
      example: {
        url: 'https://res.cloudinary.com/dzewcloj7/image/upload/v1234567890/smartride/public/uuid.jpg',
        publicId: 'smartride/public/uuid',
        originalName: 'photo.jpg',
        size: 123456,
        mimeType: 'image/jpeg',
      },
    },
  })
  @ApiResponse({ status: 400, description: 'File không hợp lệ hoặc giả mạo định dạng' })
  async uploadPublic(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn tệp để tải lên');
    }
    return this.uploadService.uploadPublic(file);
  }

  /**
   * Upload tài liệu nhạy cảm PII (CCCD, GPLX, Cavet) → lưu trên Cloudinary (folder secure/)
   */
  @Public()
  @Post('secure')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Upload giấy tờ nhạy cảm PII (CCCD, GPLX) — lưu trên Cloudinary',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Upload thành công, trả về URL và publicId Cloudinary',
    schema: {
      example: {
        url: 'https://res.cloudinary.com/dzewcloj7/image/upload/v1234567890/smartride/secure/uuid.jpg',
        publicId: 'smartride/secure/uuid',
        originalName: 'cccd.jpg',
        size: 98765,
        mimeType: 'image/jpeg',
      },
    },
  })
  async uploadSecure(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn tài liệu để tải lên');
    }
    return this.uploadService.uploadSecure(file);
  }

  /**
   * Kiểm tra quyền xem tài liệu nhạy cảm và redirect về Cloudinary URL
   * Bắt buộc JWT Token: chỉ Admin hoặc chính chủ sở hữu tài liệu mới truy cập được.
   *
   * @note Với Cloudinary, không stream file về server mà redirect thẳng đến CDN URL.
   *       Điều này cải thiện hiệu năng đáng kể so với approach stream cũ.
   */
  @Get('secure/*publicId')
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary:
      'Kiểm tra quyền xem giấy tờ nhạy cảm và redirect về Cloudinary URL (yêu cầu JWT)',
  })
  @ApiParam({ name: 'publicId', description: 'Cloudinary public_id của tài liệu' })
  @ApiResponse({ status: 302, description: 'Redirect đến Cloudinary URL sau khi xác thực quyền' })
  @ApiResponse({ status: 401, description: 'Chưa đăng nhập' })
  @ApiResponse({ status: 403, description: 'Không có quyền xem tài liệu này' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy tài liệu' })
  async accessSecureDocument(
    @Param('publicId') publicIdParam: string,
    @Req() req: any,
    @CurrentUser('userId') userId: number,
    @CurrentUser('role') role: Role,
    @Res() res: Response,
  ) {
    const publicId = publicIdParam || req?.params?.['publicId'] || req?.params?.['0'];
    const { cloudinaryUrl } = await this.uploadService.getSecureDocumentAccess(
      publicId,
      userId,
      role,
    );

    // Redirect về Cloudinary CDN với cache ngắn (5 phút) để bảo mật hơn
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.redirect(302, cloudinaryUrl);
  }
}
