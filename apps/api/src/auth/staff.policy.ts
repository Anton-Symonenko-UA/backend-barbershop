import { Policy, type PolicyBefore } from '@nestjs/authorization';
import type { AppUser } from './user.js';

const isStaff = (user: AppUser | null) => user?.kind === 'staff';

// Хто що може в адмінці. ADMIN може все; BARBER працює лише зі своїми записами й графіком.
// Клієнти (kind: 'customer') сюди не проходять.
@Policy()
export class StaffPolicy implements PolicyBefore<AppUser> {
  before(user: AppUser | null) {
    if (user?.kind === 'staff' && user.role === 'ADMIN') return true;
  }

  /** Будь-хто з персоналу */
  staff(user: AppUser | null) {
    return isStaff(user);
  }

  /** Послуги, майстри, відгуки: лише адміністратор (before() вже пропустив ADMIN) */
  manage(_user: AppUser | null) {
    return false;
  }

  /** Розклад і вихідні конкретного майстра */
  manageBarber(user: AppUser | null, barberId: string) {
    return user?.kind === 'staff' && user.barberId === barberId;
  }

  /** Запис: майстер бачить і змінює лише свої */
  manageBooking(user: AppUser, booking: { barberId: string }) {
    return user.kind === 'staff' && user.barberId === booking.barberId;
  }
}

// Окремо від StaffPolicy, бо її before() пускає адміністратора скрізь
@Policy()
export class CustomerPolicy {
  /** Клієнт, що увійшов за кодом із SMS */
  customer(user: AppUser | null) {
    return user?.kind === 'customer';
  }
}
