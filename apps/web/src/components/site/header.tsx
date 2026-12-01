'use client';

import { LogOutIcon, MenuIcon, UserIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { cn } from 'cn';
import { buttonVariants } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { nav, site } from '@/config/site';
import { track } from '@/lib/analytics';
import { WHO_COOKIE, type Who } from '@/lib/session-cookies';
import { signOut } from '@/lib/sign-out';

// Cookie змінюється лише разом із переходом на іншу сторінку, тож підписка не потрібна
const subscribeNever = () => () => {};

function readWho(): Who | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${WHO_COOKIE}=(customer|staff)`));
  return (m?.[1] as Who | undefined) ?? null;
}

export function Header() {
  const [scrolled, setScrolled] = useState(false);
  // Хто увійшов: з cookie без секретів, щоб показати «Кабінет» замість «Увійти»
  const who = useSyncExternalStore(subscribeNever, readWho, () => null);
  const account =
    who === 'staff'
      ? { href: '/admin/bookings', label: 'Адмінка' }
      : who === 'customer'
        ? { href: '/account', label: 'Мої записи' }
        : { href: '/login', label: 'Увійти' };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300',
        scrolled
          ? 'border-border bg-background/75 border-b backdrop-blur-md'
          : 'border-b border-transparent',
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-8">
        <Link
          href="/"
          className="font-heading focus-visible:outline-ring text-[0.8rem] font-bold tracking-[0.08em] whitespace-nowrap uppercase focus-visible:outline-2 focus-visible:outline-offset-4 sm:text-lg sm:tracking-[0.14em]"
          aria-label={`${site.name}, на головну`}
        >
          <span className="flex flex-col leading-[0.95] sm:flex-row sm:gap-[0.4em] sm:leading-normal">
            <span>{site.logoLines[0]}</span>
            <span>{site.logoLines[1]}</span>
          </span>
        </Link>

        <nav aria-label="Основна навігація" className="hidden lg:block">
          <ul className="flex items-center gap-8">
            {nav.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  className="eyebrow text-foreground/70 hover:text-foreground focus-visible:text-foreground transition-colors focus-visible:outline-none"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-1 sm:gap-2">
          <a
            href={site.phoneHref}
            onClick={() => track({ name: 'phone_click', params: { location: 'header' } })}
            className="text-foreground/70 hover:text-foreground hidden text-sm whitespace-nowrap tabular-nums transition-colors xl:block"
          >
            {site.phone}
          </a>
          <Link
            href={account.href}
            className={cn(
              buttonVariants({ variant: 'ghost' }),
              'h-10 rounded-full px-3 text-[0.8rem] sm:px-4',
            )}
          >
            <UserIcon aria-hidden className="size-4" />
            <span className="sr-only sm:not-sr-only">{account.label}</span>
          </Link>
          {who && (
            // На телефоні «Вийти» в меню: у шапці на 360px немає місця
            <form action={signOut} className="hidden sm:block">
              <button
                type="submit"
                aria-label="Вийти"
                title="Вийти"
                className={cn(
                  buttonVariants({ variant: 'ghost', size: 'icon-lg' }),
                  'size-10 rounded-full',
                )}
              >
                <LogOutIcon aria-hidden className="size-4" />
              </button>
            </form>
          )}
          <Link
            href="/booking"
            className={cn(
              buttonVariants(),
              'h-10 rounded-full px-4 text-[0.8rem] font-semibold sm:px-5',
            )}
          >
            Записатися
          </Link>

          <Sheet>
            <SheetTrigger
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'icon-lg' }),
                'size-11 lg:hidden',
              )}
              aria-label="Відкрити меню"
            >
              <MenuIcon className="size-5" />
            </SheetTrigger>
            <SheetContent side="right" className="bg-background w-full max-w-sm">
              <SheetHeader>
                <SheetTitle className="font-heading tracking-[0.14em] uppercase">
                  {site.name}
                </SheetTitle>
              </SheetHeader>
              <nav aria-label="Мобільна навігація" className="px-4">
                <ul className="flex flex-col">
                  {nav.map((item, i) => (
                    <li key={item.href} className="border-border border-b">
                      <SheetClose
                        nativeButton={false}
                        render={<a href={item.href} />}
                        className="font-heading flex items-baseline gap-4 py-5 text-2xl"
                      >
                        <span className="eyebrow text-muted-foreground">0{i + 1}</span>
                        {item.label}
                      </SheetClose>
                    </li>
                  ))}
                </ul>
                <SheetClose
                  nativeButton={false}
                  render={<Link href={account.href} />}
                  className="font-heading mt-8 flex items-center gap-3 text-xl"
                >
                  <UserIcon aria-hidden className="size-5" />
                  {account.label}
                </SheetClose>
                {who && (
                  <form action={signOut} className="mt-5">
                    <button
                      type="submit"
                      className="text-muted-foreground hover:text-foreground flex items-center gap-3 text-lg"
                    >
                      <LogOutIcon aria-hidden className="size-5" />
                      Вийти
                    </button>
                  </form>
                )}
                <a
                  href={site.phoneHref}
                  onClick={() =>
                    track({ name: 'phone_click', params: { location: 'mobile_menu' } })
                  }
                  className="text-muted-foreground mt-8 block tabular-nums"
                >
                  {site.phone}
                </a>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
