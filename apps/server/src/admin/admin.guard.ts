import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

// 管理端守卫：用 ADMIN_JWT_SECRET 验签（与 C 端 JWT_SECRET 隔离），并要求 role=admin
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) throw new UnauthorizedException('未登录');
    try {
      const payload = this.jwt.verify(token);
      if (payload?.role !== 'admin') throw new Error('not admin');
      req.admin = payload;
      return true;
    } catch {
      throw new UnauthorizedException('token 无效或已过期');
    }
  }
}
