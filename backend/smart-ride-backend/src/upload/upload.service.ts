import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { fileTypeFromBuffer } from 'file-type';
import { Role } from '@prisma/client';
import { CloudinaryService, CloudinaryUploadResult } from './cloudinary.service.js';
import 'multer';

export interface UploadResult {
  /** URL công khai trên Cloudinary CDN */
  url: string;
  /** Public ID trên Cloudinary (dùng để xoá/transform) */
  publicId: string;
  /** Tên file gốc */
  originalName: string;
  /** Kích thước bytes */
  size: number;
  /** MIME type */
  mimeType: string;
}

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);
  private readonly maxFileSize = 5 * 1024 * 1024; // 5 MB
  private readonly allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];

  constructor(
    private readonly cloudinary: CloudinaryService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Validate file buffer bằng Magic Bytes (chống giả mạo extension)
   * và kiểm tra kích thước tối đa.
   */
  async validateFile(file: Express.Multer.File): Promise<{ ext: string; mime: string }> {
    if (!file || !file.buffer) {
      throw new BadRequestException('Không tìm thấy tệp tải lên');
    }

    if (file.size > this.maxFileSize) {
      throw new BadRequestException('Dung lượng ảnh tối đa là 5MB');
    }

    // Quét Magic Bytes nhị phân thực tế của file
    const detectedType = await fileTypeFromBuffer(file.buffer);

    if (!detectedType || !this.allowedMimes.includes(detectedType.mime)) {
      throw new BadRequestException(
        'Định dạng ảnh không hợp lệ hoặc bị giả mạo. Chỉ chấp nhận JPG, PNG, WEBP.',
      );
    }

    return detectedType;
  }

  /**
   * Upload ảnh công khai (Avatar, ảnh xe) → Cloudinary folder /public
   * Trả về HTTPS URL của Cloudinary CDN
   */
  async uploadPublic(file: Express.Multer.File): Promise<UploadResult> {
    await this.validateFile(file);

    const result: CloudinaryUploadResult = await this.cloudinary.uploadPublicImage(file);

    this.logger.log(`✅ Public upload OK — publicId: ${result.publicId}`);

    return {
      url: result.url,
      publicId: result.publicId,
      originalName: result.originalName,
      size: result.size,
      mimeType: result.mimeType,
    };
  }

  /**
   * Upload tài liệu nhạy cảm PII (GPLX, CCCD, Cavet) → Cloudinary folder /secure
   * Access được kiểm soát bởi Guard; Cloudinary URL không index bởi search engines
   */
  async uploadSecure(file: Express.Multer.File): Promise<UploadResult> {
    await this.validateFile(file);

    const result: CloudinaryUploadResult = await this.cloudinary.uploadSecureDocument(file);

    this.logger.log(`🔒 Secure upload OK — publicId: ${result.publicId}`);

    return {
      url: result.url,
      publicId: result.publicId,
      originalName: result.originalName,
      size: result.size,
      mimeType: result.mimeType,
    };
  }

  /**
   * Kiểm tra quyền truy cập tài liệu nhạy cảm (Admin hoặc chính chủ sở hữu).
   * Trả về URL để redirect hoặc proxy.
   * @deprecated Với Cloudinary, không cần stream file — dùng URL trực tiếp.
   *             Giữ lại method này để backward compatibility với controller hiện có.
   */
  async getSecureDocumentAccess(
    publicId: string,
    userId: number,
    role: Role,
  ): Promise<{ cloudinaryUrl: string }> {
    // Admin có toàn quyền truy cập
    if (role === Role.ADMIN) {
      // Reconstruct URL từ publicId — Cloudinary URL pattern
      const url = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/${publicId}`;
      return { cloudinaryUrl: url };
    }

    // Kiểm tra tài xế có sở hữu tài liệu này không
    // Tìm theo publicId (URL chứa publicId)
    const doc = await this.prisma.driverDocument.findFirst({
      where: {
        driver: { userId },
        OR: [
          { imageFrontUrl: { contains: publicId } },
          { imageBackUrl: { contains: publicId } },
        ],
      },
    });

    if (!doc) {
      throw new ForbiddenException('Bạn không có quyền truy cập vào tài liệu này');
    }

    const url = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload/${publicId}`;
    return { cloudinaryUrl: url };
  }
}
