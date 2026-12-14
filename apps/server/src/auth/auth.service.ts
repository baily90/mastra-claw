import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashPassword, verifyPassword } from './password.js';
import { PLAN_KEYS, DEFAULT_PLANS } from '../plans.js';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
  ) {}

  private sign(user: { id: string; email: string }) {
    return this.jwt.sign({ email: user.email, sub: user.id });
  }

  async register(email: string, password: string) {
    const exists = await this.prisma.user.findUnique({ where: { email } });
    if (exists) throw new ConflictException('该邮箱已注册');
    const freeSetting = await this.prisma.setting.findUnique({ where: { key: PLAN_KEYS.free } });
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash: hashPassword(password),
        plan: 'free',
        dailyTokenLimit: Number(freeSetting?.value ?? DEFAULT_PLANS.free),
      },
    });
    return { token: this.sign(user), user: { id: user.id, email: user.email, plan: user.plan } };
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new UnauthorizedException('邮箱或密码错误');
    }
    return { token: this.sign(user), user: { id: user.id, email: user.email, plan: user.plan } };
  }
}
