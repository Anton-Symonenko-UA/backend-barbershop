// Імена cookie сесій. Токени лише в httpOnly-cookie; bc_who без секретів і читається в браузері,
// щоб шапка знала, показувати «Увійти» чи «Кабінет».
export const ADMIN_COOKIE = 'bc_admin';
export const CUSTOMER_COOKIE = 'bc_customer';
export const WHO_COOKIE = 'bc_who';
export type Who = 'customer' | 'staff';
