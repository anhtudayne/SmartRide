/**
 * SmartRide — Auth Validation Schemas (Zod)
 *
 * Validate form input trước khi gửi API
 * Hỗ trợ tiếng Việt cho error messages
 */

import { z } from 'zod/v4';

// ─── Regex patterns ───
const PHONE_REGEX = /^(0[3|5|7|8|9])+([0-9]{8})$/;
const PASSWORD_MIN_LENGTH = 8;

// ─── Login Schema ───
export const loginSchema = z.object({
  phoneOrEmail: z
    .string()
    .min(1, 'Vui lòng nhập số điện thoại hoặc email')
    .refine(
      (val) => PHONE_REGEX.test(val) || z.string().email().safeParse(val).success,
      'Số điện thoại hoặc email không hợp lệ'
    ),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Mật khẩu tối thiểu ${PASSWORD_MIN_LENGTH} ký tự`),
});

export type LoginFormData = z.infer<typeof loginSchema>;

// ─── Register Schema ───
export const registerSchema = z
  .object({
    fullname: z
      .string()
      .min(2, 'Họ tên tối thiểu 2 ký tự')
      .max(50, 'Họ tên tối đa 50 ký tự'),
    phone: z
      .string()
      .min(1, 'Vui lòng nhập số điện thoại')
      .regex(PHONE_REGEX, 'Số điện thoại không hợp lệ (VD: 0912345678)'),
    email: z
      .string()
      .min(1, 'Vui lòng nhập email')
      .email('Email không hợp lệ'),
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `Mật khẩu tối thiểu ${PASSWORD_MIN_LENGTH} ký tự`)
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
        'Mật khẩu phải chứa ít nhất 1 chữ hoa, 1 chữ thường và 1 chữ số'
      ),
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu'),
    acceptTerms: z.boolean().refine((val) => val === true, {
      message: 'Bạn phải đồng ý điều khoản sử dụng',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['confirmPassword'],
  });

export type RegisterFormData = z.infer<typeof registerSchema>;

// ─── OTP Schema ───
export const otpSchema = z.object({
  code: z
    .string()
    .length(6, 'Mã OTP phải có 6 chữ số')
    .regex(/^\d{6}$/, 'Mã OTP chỉ chứa chữ số'),
});

export type OtpFormData = z.infer<typeof otpSchema>;

// ─── Forgot Password Schema ───
export const forgotPasswordSchema = z.object({
  phoneOrEmail: z
    .string()
    .min(1, 'Vui lòng nhập số điện thoại hoặc email')
    .refine(
      (val) => PHONE_REGEX.test(val) || z.string().email().safeParse(val).success,
      'Số điện thoại hoặc email không hợp lệ'
    ),
});

export type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>;

// ─── Reset Password Schema (với OTP) ───
export const resetPasswordSchema = z
  .object({
    code: z
      .string()
      .min(1, 'Vui lòng nhập mã OTP')
      .length(6, 'Mã OTP phải có đúng 6 chữ số'),
    newPassword: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `Mật khẩu tối thiểu ${PASSWORD_MIN_LENGTH} ký tự`)
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
        'Mật khẩu phải chứa ít nhất 1 chữ hoa, 1 chữ thường và 1 chữ số'
      ),
    confirmPassword: z.string().min(1, 'Vui lòng xác nhận mật khẩu mới'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Mật khẩu xác nhận không khớp',
    path: ['confirmPassword'],
  });

export type ResetPasswordFormData = z.infer<typeof resetPasswordSchema>;
