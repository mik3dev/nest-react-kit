import { describe, expect, it } from 'vitest';
import { Email, InvalidEmailError } from '../src/email.js';

describe('Email', () => {
  it('accepts a valid email', () => {
    const email = Email.create('miguel@example.com');
    expect(email.value).toBe('miguel@example.com');
  });

  it('lowercases the email', () => {
    const email = Email.create('Miguel@Example.COM');
    expect(email.value).toBe('miguel@example.com');
  });

  it('rejects an invalid email', () => {
    expect(() => Email.create('not-an-email')).toThrow(InvalidEmailError);
  });

  it('rejects empty string', () => {
    expect(() => Email.create('')).toThrow(InvalidEmailError);
  });

  it('is equal when values match', () => {
    expect(Email.create('a@b.com').equals(Email.create('A@B.COM'))).toBe(true);
  });
});
