import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { ZodValidationPipe } from '../../src/common/zod-validation.pipe.js';

const schema = z.object({
  name: z.string().min(1),
  age: z.number().int().positive(),
});

describe('ZodValidationPipe', () => {
  it('returns the parsed value when valid', () => {
    const pipe = new ZodValidationPipe(schema);
    const result = pipe.transform({ name: 'Miguel', age: 30 });
    expect(result).toEqual({ name: 'Miguel', age: 30 });
  });

  it('applies zod transforms (not just validation)', () => {
    const transforming = z.object({
      email: z.string().email().transform((v) => v.toLowerCase()),
    });
    const pipe = new ZodValidationPipe(transforming);
    const result = pipe.transform({ email: 'MIGUEL@Example.COM' });
    expect(result).toEqual({ email: 'miguel@example.com' });
  });

  it('throws BadRequestException with a structured error body on invalid input', () => {
    const pipe = new ZodValidationPipe(schema);
    let caught: unknown;
    try {
      pipe.transform({ name: '', age: -1 });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(BadRequestException);
    const response = (caught as BadRequestException).getResponse() as {
      error: string;
      details: Array<{ path: string; message: string }>;
    };
    expect(response.error).toBe('validation_failed');
    expect(response.details.length).toBeGreaterThan(0);
    expect(response.details[0]).toHaveProperty('path');
    expect(response.details[0]).toHaveProperty('message');
  });

  it('throws BadRequestException when input is not an object', () => {
    const pipe = new ZodValidationPipe(schema);
    expect(() => pipe.transform('not-an-object' as unknown)).toThrow(
      BadRequestException,
    );
  });
});
