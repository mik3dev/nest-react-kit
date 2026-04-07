import { z } from 'zod';

export class InvalidEmailError extends Error {
  readonly code = 'invalid_email';
  constructor(value: string) {
    super(`Invalid email: ${value}`);
    this.name = 'InvalidEmailError';
  }
}

const schema = z.string().email();

export class Email {
  private constructor(public readonly value: string) {}

  static create(raw: string): Email {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) throw new InvalidEmailError(raw);
    return new Email(parsed.data.toLowerCase());
  }

  equals(other: Email): boolean {
    return this.value === other.value;
  }
}
