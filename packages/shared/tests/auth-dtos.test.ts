import { describe, expect, it } from 'vitest';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  MagicLinkConsumeDto,
  MagicLinkRequestDto,
  RegisterDto,
  ResetPasswordDto,
  SwitchOrganizationDto,
  UpdateProfileDto,
  VerifyEmailConfirmDto,
} from '../src/index.js';

describe('auth DTOs', () => {
  describe('RegisterDto', () => {
    it('accepts a valid payload', () => {
      const parsed = RegisterDto.parse({
        email: 'miguel@example.com',
        password: 'correct-horse',
        name: 'Miguel',
      });
      expect(parsed.email).toBe('miguel@example.com');
    });

    it('normalises email to lowercase', () => {
      const parsed = RegisterDto.parse({
        email: 'MIGUEL@Example.COM',
        password: 'correct-horse',
        name: 'Miguel',
      });
      expect(parsed.email).toBe('miguel@example.com');
    });

    it('rejects a short password', () => {
      expect(() =>
        RegisterDto.parse({ email: 'a@b.com', password: 'short', name: 'X' }),
      ).toThrow();
    });

    it('rejects an invalid email', () => {
      expect(() =>
        RegisterDto.parse({
          email: 'not-an-email',
          password: 'correct-horse',
          name: 'X',
        }),
      ).toThrow();
    });

    it('rejects an empty name', () => {
      expect(() =>
        RegisterDto.parse({
          email: 'a@b.com',
          password: 'correct-horse',
          name: '',
        }),
      ).toThrow();
    });
  });

  describe('LoginDto', () => {
    it('accepts a valid payload', () => {
      const parsed = LoginDto.parse({
        email: 'a@b.com',
        password: 'correct-horse',
      });
      expect(parsed.password).toBe('correct-horse');
    });

    it('rejects missing password', () => {
      expect(() =>
        LoginDto.parse({ email: 'a@b.com' }),
      ).toThrow();
    });
  });

  describe('MagicLinkRequestDto', () => {
    it('accepts an email', () => {
      expect(
        MagicLinkRequestDto.parse({ email: 'a@b.com' }).email,
      ).toBe('a@b.com');
    });
  });

  describe('MagicLinkConsumeDto', () => {
    it('accepts a token', () => {
      expect(
        MagicLinkConsumeDto.parse({ token: 'abc123' }).token,
      ).toBe('abc123');
    });

    it('rejects empty token', () => {
      expect(() => MagicLinkConsumeDto.parse({ token: '' })).toThrow();
    });
  });

  describe('VerifyEmailConfirmDto', () => {
    it('accepts a token', () => {
      expect(
        VerifyEmailConfirmDto.parse({ token: 'abc' }).token,
      ).toBe('abc');
    });
  });

  describe('ForgotPasswordDto', () => {
    it('accepts an email', () => {
      expect(
        ForgotPasswordDto.parse({ email: 'a@b.com' }).email,
      ).toBe('a@b.com');
    });
  });

  describe('ResetPasswordDto', () => {
    it('accepts a token and new password', () => {
      const parsed = ResetPasswordDto.parse({
        token: 'abc',
        newPassword: 'brand-new-pw',
      });
      expect(parsed.newPassword).toBe('brand-new-pw');
    });

    it('rejects a short new password', () => {
      expect(() =>
        ResetPasswordDto.parse({ token: 'abc', newPassword: 'short' }),
      ).toThrow();
    });
  });

  describe('UpdateProfileDto', () => {
    it('accepts a valid name', () => {
      expect(UpdateProfileDto.parse({ name: 'Miguel A.' }).name).toBe(
        'Miguel A.',
      );
    });

    it('rejects empty name', () => {
      expect(() => UpdateProfileDto.parse({ name: '' })).toThrow();
    });
  });

  describe('ChangePasswordDto', () => {
    it('accepts a valid payload', () => {
      const parsed = ChangePasswordDto.parse({
        currentPassword: 'old-pw-long',
        newPassword: 'new-pw-long',
      });
      expect(parsed.newPassword).toBe('new-pw-long');
    });

    it('rejects a short new password', () => {
      expect(() =>
        ChangePasswordDto.parse({
          currentPassword: 'old-pw-long',
          newPassword: 'short',
        }),
      ).toThrow();
    });

    it('rejects missing current password', () => {
      expect(() =>
        ChangePasswordDto.parse({ newPassword: 'new-pw-long' }),
      ).toThrow();
    });
  });

  describe('SwitchOrganizationDto', () => {
    it('accepts an organizationId', () => {
      expect(
        SwitchOrganizationDto.parse({ organizationId: 'org_1' }).organizationId,
      ).toBe('org_1');
    });

    it('rejects empty organizationId', () => {
      expect(() =>
        SwitchOrganizationDto.parse({ organizationId: '' }),
      ).toThrow();
    });
  });
});
