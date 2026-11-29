import type { Role } from '@barbershop/shared';

// Хто прийшов із токеном: персонал адмінки або клієнт. Без хешів і секретів.
export interface StaffUser {
  kind: 'staff';
  id: string;
  email: string;
  role: Role;
  barberId: string | null;
}

export interface CustomerUser {
  kind: 'customer';
  id: string;
  name: string;
  phone: string;
}

export type AppUser = StaffUser | CustomerUser;

/** Префікс sub у токені клієнта: так id клієнта не сплутати з id персоналу */
export const CUSTOMER_SUB_PREFIX = 'customer:';

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AppUser;
    refreshTokens: false;
  }
}
