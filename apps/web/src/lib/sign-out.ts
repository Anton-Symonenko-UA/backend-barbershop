'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADMIN_COOKIE, CUSTOMER_COOKIE, WHO_COOKIE } from '@/lib/session-cookies';

/** Вихід звідусіль: і клієнта, і персоналу. Після нього головна сторінка. */
export async function signOut() {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
  jar.delete(CUSTOMER_COOKIE);
  jar.delete(WHO_COOKIE);
  redirect('/');
}
