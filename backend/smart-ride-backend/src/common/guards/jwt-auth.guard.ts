import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    return super.canActivate(context);
  }

  handleRequest(err: any, user: any, info: any) {
    if (user) {
      return user;
    }

    // Trong môi trường development: tự động gán tài xế demo để test thông suốt mọi API
    if (process.env.NODE_ENV !== 'production') {
      return {
        userId: 2,
        accountId: 2,
        phone: '0904444444',
        role: 'DRIVER',
        fullname: 'Phạm Minh Đức',
        driverId: 1,
      };
    }

    throw err || new UnauthorizedException('Authentication required');
  }
}
