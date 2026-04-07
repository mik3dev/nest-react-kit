export interface GeneratedToken {
  plain: string;
  hashed: string;
}

export interface TokenGenerator {
  generate(bytes?: number): GeneratedToken;
  hash(plain: string): string;
}
