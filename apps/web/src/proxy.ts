import { NextResponse, type NextRequest } from 'next/server';
import { ADMIN_COOKIE, CUSTOMER_COOKIE } from '@/lib/session-cookies';

// Оптимістична перевірка: без cookie сесії одразу на сторінку входу.
// Справжню перевірку токена й ролі робить API на кожен запит.
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const toLogin = (params: Record<string, string>) => {
    const url = new URL('/login', request.url);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    return NextResponse.redirect(url);
  };

  // Стара адреса входу для персоналу
  if (pathname.startsWith('/admin/login')) {
    const next = request.nextUrl.searchParams.get('next');
    return toLogin({ as: 'staff', ...(next ? { next } : {}) });
  }
  if (pathname.startsWith('/admin') && !request.cookies.has(ADMIN_COOKIE)) {
    return toLogin({ as: 'staff', ...(pathname !== '/admin' ? { next: pathname + search } : {}) });
  }
  // Записатися може лише клієнт, що увійшов: гостя на вхід, потім назад до запису.
  // API теж не прийме запис без сесії, тож це не лише приховування кнопки.
  if (pathname === '/booking' && !request.cookies.has(CUSTOMER_COOKIE)) {
    return toLogin({ next: pathname + search });
  }
  if (
    pathname.startsWith('/account') &&
    !pathname.startsWith('/account/api') &&
    !request.cookies.has(CUSTOMER_COOKIE)
  ) {
    return toLogin({ next: '/account' });
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/admin', '/admin/:path*', '/account', '/account/:path*', '/booking'],
};
