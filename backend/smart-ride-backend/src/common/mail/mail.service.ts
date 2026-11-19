import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { Transporter } from 'nodemailer';

export interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter;
  private readonly fromAddress: string;
  private readonly fromName: string;

  constructor(private configService: ConfigService) {
    const host = this.configService.get<string>('SMTP_HOST', 'smtp.gmail.com');
    const port = Number(this.configService.get<number>('SMTP_PORT', 465));
    const user = this.configService.get<string>('SMTP_USER', '');
    const pass = this.configService.get<string>('SMTP_PASSWORD', '');

    this.fromAddress =
      this.configService.get<string>('EMAIL_FROM_ADDRESS') ||
      user ||
      'no-reply@smartride.vn';
    this.fromName =
      this.configService.get<string>('EMAIL_FROM_NAME') || 'SMART RIDE CSKH';

    const isSecure = port === 465;

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: isSecure,
      auth: user && pass ? { user, pass } : undefined,
    });
  }

  /**
   * Gửi email chung
   */
  async sendMail(options: SendMailOptions): Promise<{ messageId: string }> {
    const from = `"${this.fromName}" <${this.fromAddress}>`;

    const info = await this.transporter.sendMail({
      from,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
    });

    this.logger.log(
      `📧 [SMTP MAIL] Đã gửi email tới "${options.to}" | Tiêu đề: "${options.subject}" | MessageId: ${info.messageId}`,
    );

    return { messageId: info.messageId };
  }

  /**
   * Gửi email chứa mã OTP xác thực tài khoản SmartRide
   */
  async sendOtpEmail(
    to: string,
    otp: string,
    expiryMinutes = 10,
  ): Promise<{ messageId: string }> {
    const subject = `[SmartRide] Mã xác thực OTP của bạn: ${otp}`;

    const html = `
      <!DOCTYPE html>
      <html lang="vi">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Mã xác thực OTP - SmartRide</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            background-color: #F8FAF9;
            margin: 0;
            padding: 24px;
            color: #1E293B;
          }
          .container {
            max-width: 520px;
            margin: 0 auto;
            background: #FFFFFF;
            border-radius: 16px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
            overflow: hidden;
            border: 1px solid #E2E8F0;
          }
          .header {
            background: linear-gradient(135deg, #00B37D 0%, #009668 100%);
            padding: 32px 24px;
            text-align: center;
            color: #FFFFFF;
          }
          .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 700;
            letter-spacing: 0.5px;
          }
          .header p {
            margin: 6px 0 0;
            font-size: 13px;
            opacity: 0.9;
          }
          .content {
            padding: 32px 24px;
          }
          .greeting {
            font-size: 16px;
            font-weight: 600;
            margin-bottom: 12px;
            color: #0F172A;
          }
          .desc {
            font-size: 14px;
            line-height: 1.6;
            color: #475569;
            margin-bottom: 24px;
          }
          .otp-box {
            background-color: #F0FDF4;
            border: 2px dashed #00B37D;
            border-radius: 12px;
            padding: 20px;
            text-align: center;
            margin: 24px 0;
          }
          .otp-code {
            font-family: 'Courier New', Courier, monospace;
            font-size: 36px;
            font-weight: 800;
            letter-spacing: 10px;
            color: #00B37D;
            display: inline-block;
            margin-left: 10px;
          }
          .notice {
            background-color: #FEF3C7;
            border-left: 4px solid #F59E0B;
            padding: 12px 16px;
            border-radius: 6px;
            font-size: 13px;
            color: #92400E;
            line-height: 1.5;
            margin-bottom: 24px;
          }
          .footer {
            border-top: 1px solid #E2E8F0;
            padding: 20px 24px;
            background-color: #F8FAFC;
            text-align: center;
            font-size: 12px;
            color: #94A3B8;
            line-height: 1.5;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>SMARTRIDE</h1>
            <p>Nền tảng Chia sẻ Chuyến đi & Đặt vé Thông minh</p>
          </div>
          <div class="content">
            <div class="greeting">Xin chào quý khách,</div>
            <div class="desc">
              Bạn đang thực hiện yêu cầu xác thực tài khoản trên ứng dụng <strong>SmartRide</strong>. Dưới đây là mã xác thực OTP của bạn:
            </div>
            <div class="otp-box">
              <div class="otp-code">${otp}</div>
            </div>
            <div class="notice">
              ⏳ Mã OTP có hiệu lực trong vòng <strong>${expiryMinutes} phút</strong>.<br>
              🔒 <strong>Cảnh báo bảo mật:</strong> Tuyệt đối không chia sẻ mã này với bất kỳ ai, kể cả nhân viên hỗ trợ của SmartRide.
            </div>
            <div class="desc" style="margin-bottom: 0;">
              Nếu bạn không yêu cầu mã này, vui lòng bỏ qua email hoặc liên hệ ngay với chúng tôi để được hỗ trợ.
            </div>
          </div>
          <div class="footer">
            Email này được gửi tự động từ hệ thống chăm sóc khách hàng SmartRide.<br>
            Hỗ trợ CSKH: ${this.fromAddress} | © ${new Date().getFullYear()} SmartRide Vietnam.
          </div>
        </div>
      </body>
      </html>
    `;

    const text = `
[SmartRide] Mã xác thực OTP của bạn là: ${otp}
Mã xác thực này có hiệu lực trong vòng ${expiryMinutes} phút.
Vui lòng không cung cấp mã OTP này cho bất kỳ ai để đảm bảo an toàn cho tài khoản của bạn.

Hỗ trợ CSKH: ${this.fromAddress}
    `.trim();

    return this.sendMail({
      to,
      subject,
      html,
      text,
    });
  }

  /**
   * Gửi email chứa mã OTP đặt lại mật khẩu SmartRide
   */
  async sendResetPasswordOtpEmail(
    to: string,
    otp: string,
    expiryMinutes = 10,
  ): Promise<{ messageId: string }> {
    const subject = `[SmartRide] Mã xác thực OTP đặt lại mật khẩu: ${otp}`;

    const html = `
      <!DOCTYPE html>
      <html lang="vi">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Đặt lại mật khẩu - SmartRide</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            background-color: #F8FAF9;
            margin: 0;
            padding: 24px;
            color: #1E293B;
          }
          .container {
            max-width: 520px;
            margin: 0 auto;
            background: #FFFFFF;
            border-radius: 16px;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06);
            overflow: hidden;
            border: 1px solid #E2E8F0;
          }
          .header {
            background: linear-gradient(135deg, #00B37D 0%, #009668 100%);
            padding: 32px 24px;
            text-align: center;
            color: #FFFFFF;
          }
          .header h1 {
            margin: 0;
            font-size: 24px;
            font-weight: 700;
            letter-spacing: 0.5px;
          }
          .header p {
            margin: 6px 0 0;
            font-size: 13px;
            opacity: 0.9;
          }
          .content {
            padding: 32px 24px;
          }
          .greeting {
            font-size: 16px;
            font-weight: 600;
            margin-bottom: 12px;
            color: #0F172A;
          }
          .desc {
            font-size: 14px;
            line-height: 1.6;
            color: #475569;
            margin-bottom: 24px;
          }
          .otp-box {
            background-color: #F0FDF4;
            border: 2px dashed #00B37D;
            border-radius: 12px;
            padding: 20px;
            text-align: center;
            margin: 24px 0;
          }
          .otp-code {
            font-family: 'Courier New', Courier, monospace;
            font-size: 36px;
            font-weight: 800;
            letter-spacing: 10px;
            color: #00B37D;
            display: inline-block;
            margin-left: 10px;
          }
          .notice {
            background-color: #FEF3C7;
            border-left: 4px solid #F59E0B;
            padding: 12px 16px;
            border-radius: 6px;
            font-size: 13px;
            color: #92400E;
            line-height: 1.5;
            margin-bottom: 24px;
          }
          .footer {
            border-top: 1px solid #E2E8F0;
            padding: 20px 24px;
            background-color: #F8FAFC;
            text-align: center;
            font-size: 12px;
            color: #94A3B8;
            line-height: 1.5;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>SMARTRIDE</h1>
            <p>Nền tảng Chia sẻ Chuyến đi & Đặt vé Thông minh</p>
          </div>
          <div class="content">
            <div class="greeting">Xin chào quý khách,</div>
            <div class="desc">
              Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản <strong>SmartRide</strong> của bạn. Dưới đây là mã xác thực OTP của bạn:
            </div>
            <div class="otp-box">
              <div class="otp-code">${otp}</div>
            </div>
            <div class="notice">
              ⏳ Mã OTP có hiệu lực trong vòng <strong>${expiryMinutes} phút</strong>.<br>
              🔒 <strong>Cảnh báo bảo mật:</strong> Nếu bạn KHÔNG thực hiện yêu cầu này, vui lòng bỏ qua email này để bảo vệ tài khoản.
            </div>
            <div class="desc" style="margin-bottom: 0;">
              Mọi thắc mắc xin vui lòng liên hệ bộ phận hỗ trợ khách hàng của chúng tôi.
            </div>
          </div>
          <div class="footer">
            Email này được gửi tự động từ hệ thống chăm sóc khách hàng SmartRide.<br>
            Hỗ trợ CSKH: ${this.fromAddress} | © ${new Date().getFullYear()} SmartRide Vietnam.
          </div>
        </div>
      </body>
      </html>
    `;

    const text = `
[SmartRide] Mã xác thực OTP đặt lại mật khẩu của bạn là: ${otp}
Mã này có hiệu lực trong vòng ${expiryMinutes} phút.
Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.

Hỗ trợ CSKH: ${this.fromAddress}
    `.trim();

    return this.sendMail({
      to,
      subject,
      html,
      text,
    });
  }
}
