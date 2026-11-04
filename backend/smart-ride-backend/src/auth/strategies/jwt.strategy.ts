import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service.js';

interface JwtPayload {
  sub: number;
  accountId: number;
  role: string;
  phone: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET')!,
    });
  }

  async validate(payload: JwtPayload) {
    let account = await this.prisma.userAccount.findUnique({
      where: { id: payload.accountId },
      include: {
        user: {
          include: { driver: true },
        },
      },
    });

    // Nếu DB vừa re-seed khiến accountId thay đổi, tìm lại theo số điện thoại trong token
    if ((!account || (payload.phone && account.phone !== payload.phone)) && payload.phone) {
      account = await this.prisma.userAccount.findUnique({
        where: { phone: payload.phone },
        include: {
          user: {
            include: { driver: true },
          },
        },
      });
    }

    if (!account || account.status !== 'ACTIVE') {
      throw new UnauthorizedException('Tài khoản không hợp lệ');
    }

    return {
      userId: account.userId,
      accountId: account.id,
      phone: account.phone,
      role: account.role,
      fullname: account.user.fullname,
      driverId: account.user.driver?.id || null,
    };
  }
}
