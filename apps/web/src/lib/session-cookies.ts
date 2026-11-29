// Імена cookie сесій. Токени лише в httpOnly-cookie; kremen_who без секретів і читається в браузері,
// щоб шапка знала, показувати «Увійти» чи «Кабінет».
export const ADMIN_COOKIE = 'kremen_admin';
export const CUSTOMER_COOKIE = 'kremen_customer';
export const WHO_COOKIE = 'kremen_who';
export type Who = 'customer' | 'staff';
