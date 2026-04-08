import { Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';

export interface JwtAccessTokenSignerConfig {
  secret: string;
  ttlSeconds: number;
  issuer: string;
}

export interface AccessTokenClaims {
  sub: string;
  sid: string;
  org: string;
}

export interface VerifiedAccessToken extends AccessTokenClaims {
  iat: number;
  exp: number;
  iss: string;
}

@Injectable()
export class JwtAccessTokenSigner {
  private readonly key: Uint8Array;

  constructor(private readonly config: JwtAccessTokenSignerConfig) {
    this.key = new TextEncoder().encode(config.secret);
  }

  async sign(claims: AccessTokenClaims): Promise<string> {
    return new SignJWT({ ...claims })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(claims.sub)
      .setIssuer(this.config.issuer)
      .setIssuedAt()
      .setExpirationTime(`${this.config.ttlSeconds}s`)
      .sign(this.key);
  }

  async verify(token: string): Promise<VerifiedAccessToken> {
    const { payload } = await jwtVerify(token, this.key, {
      issuer: this.config.issuer,
    });
    return payload as unknown as VerifiedAccessToken;
  }
}
