export type Timestamp = Date;

export interface Clock {
  now(): Timestamp;
}
