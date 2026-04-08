import { Injectable } from '@nestjs/common';

import { EnvService } from '../config/env.service.js';

export interface CookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax' | 'strict' | 'none';
  path: string;
  maxAge: number;
}

@Injectable()
export class CookieService {
  constructor(private readonly env: EnvService) {}

  private get isProd(): boolean {
    return this.env.get('NODE_ENV') === 'production';
  }

  accessTokenCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.isProd,
      sameSite: 'lax',
      path: '/',
      maxAge: this.env.get('JWT_ACCESS_TTL_SECONDS') * 1000,
    };
  }

  refreshTokenCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.isProd,
      sameSite: 'lax',
      path: '/auth',
      maxAge: this.env.get('SESSION_REFRESH_TTL_DAYS') * 86_400 * 1000,
    };
  }

  clearAccessTokenCookieOptions(): CookieOptions {
    return { ...this.accessTokenCookieOptions(), maxAge: 0 };
  }

  clearRefreshTokenCookieOptions(): CookieOptions {
    return { ...this.refreshTokenCookieOptions(), maxAge: 0 };
  }

  csrfTokenCookieOptions(): CookieOptions {
    return {
      httpOnly: false,
      secure: this.isProd,
      sameSite: 'lax',
      path: '/',
      maxAge: this.env.get('SESSION_REFRESH_TTL_DAYS') * 86_400 * 1000,
    };
  }

  clearCsrfTokenCookieOptions(): CookieOptions {
    return { ...this.csrfTokenCookieOptions(), maxAge: 0 };
  }
}
