export interface ApiErrorBody {
  error: string;
  details?: Array<{ path: string; message: string }> | Record<string, unknown>;
  [key: string]: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly body: ApiErrorBody;

  constructor(status: number, body: ApiErrorBody) {
    super(body.error ?? `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.code = body.error ?? 'unknown_error';
    this.body = body;
  }

  is(code: string): boolean {
    return this.code === code;
  }
}
