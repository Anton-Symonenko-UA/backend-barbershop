import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import { UsersRepository } from './users.repository.js';
import { CUSTOMER_SUB_PREFIX, type AppUser } from './user.js';

@Injectable()
export class JwtAuth extends JwtBearerProvider<AppUser> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  // Користувача й роль читаємо з бази на кожен запит: видалений акаунт чи змінена роль діють одразу
  validate({ sub }: JwtClaims) {
    if (!sub) return null;
    if (sub.startsWith(CUSTOMER_SUB_PREFIX)) {
      return this.users.findCustomer(sub.slice(CUSTOMER_SUB_PREFIX.length));
    }
    return this.users.findById(sub);
  }
}
