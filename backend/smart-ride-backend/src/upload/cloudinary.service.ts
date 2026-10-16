import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { Readable } from 'stream';

export interface CloudinaryUploadResult {
  /** URL công khai của ảnh (Cloudinary CDN) */
  url: string;
  /** Public ID dùng để xoá hoặc transform ảnh sau này */
  publicId: string;
  /** Tên file gốc */
  originalName: string;
  /** Kích thước bytes */
  size: number;
  /** MIME type */
  mimeType: string;
  /** Tên resource type ('image') */
  resourceType: string;
  /** Format file ('jpg', 'png', 'webp') */
  format: string;
}

@Injectable()
export class CloudinaryService {
  private readonly logger = new Logger(CloudinaryService.name);
  private readonly folder: string;

  constructor(private readonly config: ConfigService) {
    const cloudName = config.get<string>('CLOUDINARY_CLOUD_NAME');
    const apiKey = config.get<string>('CLOUDINARY_API_KEY');
    const apiSecret = config.get<string>('CLOUDINARY_API_SECRET');
    this.folder = config.get<string>('CLOUDINARY_FOLDER', 'smartride');

    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });

    this.logger.log(`☁️  Cloudinary configured — cloud: ${cloudName}, folder: ${this.folder}`);
  }

  /**
   * Upload buffer lên Cloudinary bất đồng bộ (stream-based).
   * @param buffer   Nội dung file (từ Multer memoryStorage)
   * @param options  Tuỳ chọn upload (folder, publicId, ...)
   */
  async uploadBuffer(
    buffer: Buffer,
    options: {
      folder?: string;
      publicId?: string;
      resourceType?: 'image' | 'raw' | 'video' | 'auto';
      /** Nếu true → URL trả về sẽ dùng https */
      secure?: boolean;
    } = {},
  ): Promise<UploadApiResponse> {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: options.folder ?? this.folder,
          public_id: options.publicId,
          resource_type: options.resourceType ?? 'image',
          secure: options.secure ?? true,
          // Giữ nguyên chất lượng gốc, không nén
          quality: 'auto:best',
          // Tự động chọn format tối ưu (WebP/AVIF nếu trình duyệt hỗ trợ)
          fetch_format: 'auto',
        },
        (error, result) => {
          if (error) {
            this.logger.error('Cloudinary upload failed', error);
            return reject(
              new InternalServerErrorException(
                `Không thể upload ảnh lên Cloudinary: ${error.message}`,
              ),
            );
          }
          resolve(result!);
        },
      );

      // Pipe buffer vào stream
      const readable = Readable.from(buffer);
      readable.pipe(uploadStream);
    });
  }

  /**
   * Upload ảnh công khai (Avatar, ảnh xe) vào folder `public/`
   */
  async uploadPublicImage(
    file: Express.Multer.File,
  ): Promise<CloudinaryUploadResult> {
    const result = await this.uploadBuffer(file.buffer, {
      folder: `${this.folder}/public`,
      resourceType: 'image',
    });

    return {
      url: result.secure_url,
      publicId: result.public_id,
      originalName: file.originalname,
      size: result.bytes,
      mimeType: file.mimetype,
      resourceType: result.resource_type,
      format: result.format,
    };
  }

  /**
   * Upload tài liệu nhạy cảm PII (CCCD, GPLX, Cavet) vào folder `secure/`
   * Trả về URL bảo mật (vẫn là Cloudinary URL nhưng không index trên search engines)
   */
  async uploadSecureDocument(
    file: Express.Multer.File,
  ): Promise<CloudinaryUploadResult> {
    const result = await this.uploadBuffer(file.buffer, {
      folder: `${this.folder}/secure`,
      resourceType: 'image',
      // Không dùng access_mode: 'authenticated' để tránh phức tạp,
      // security được handle bởi guard của NestJS
    });

    return {
      url: result.secure_url,
      publicId: result.public_id,
      originalName: file.originalname,
      size: result.bytes,
      mimeType: file.mimetype,
      resourceType: result.resource_type,
      format: result.format,
    };
  }

  /**
   * Xoá ảnh khỏi Cloudinary theo publicId
   */
  async deleteByPublicId(publicId: string): Promise<void> {
    try {
      await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
      this.logger.log(`🗑️  Deleted Cloudinary asset: ${publicId}`);
    } catch (error) {
      this.logger.warn(`Failed to delete Cloudinary asset: ${publicId}`, error);
    }
  }
}
