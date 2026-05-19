import type { IUserPayload } from './auth.js';

declare global {
  namespace Express {
    interface Locals {
      user: IUserPayload;
    }
  }
}
