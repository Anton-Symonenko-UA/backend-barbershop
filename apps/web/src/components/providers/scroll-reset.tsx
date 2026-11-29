'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

// Next 16 тримає попередні сторінки прихованими й відновлює їхню прокрутку, тож перехід
// на головну міг відкрити її посередині або біля підвалу. Нова сторінка завжди з початку,
// а «Назад» у браузері (popstate) лишає звичне відновлення позиції.
export function ScrollReset() {
  const pathname = usePathname();
  const fromHistory = useRef(false);
  const first = useRef(true);

  useEffect(() => {
    const onPop = () => {
      fromHistory.current = true;
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (fromHistory.current) {
      fromHistory.current = false;
      return;
    }
    if (!window.location.hash) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);

  return null;
}
