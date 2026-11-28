import type { Metadata } from 'next';
import { ActionForm } from '@/components/admin/action-form';
import { AdminField, inputClass } from '@/components/admin/field';
import { changePassword } from '@/lib/admin/actions';

export const metadata: Metadata = { title: 'Пароль' };

export default function AccountPage() {
  return (
    <>
      <h1 className="font-heading text-3xl font-black uppercase sm:text-4xl">Зміна пароля</h1>
      <ActionForm
        action={changePassword}
        submitLabel="Змінити пароль"
        className="mt-8 grid max-w-sm gap-4"
        resetOnSuccess
      >
        <AdminField label="Поточний пароль">
          <input
            name="currentPassword"
            type="password"
            required
            autoComplete="current-password"
            className={inputClass}
          />
        </AdminField>
        <AdminField label="Новий пароль (від 10 символів)">
          <input
            name="newPassword"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            className={inputClass}
          />
        </AdminField>
        <AdminField label="Новий пароль ще раз">
          <input
            name="repeatPassword"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            className={inputClass}
          />
        </AdminField>
      </ActionForm>
    </>
  );
}
