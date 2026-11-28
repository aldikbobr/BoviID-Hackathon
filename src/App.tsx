import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase.ts';
import { ImportPage } from './import/ImportPage.tsx';

export type Role = 'head' | 'zoo' | 'vet' | 'operator';
const ROLES: Record<Role, string> = { head: 'Руководитель', zoo: 'Зоотехник', vet: 'Ветврач', operator: 'Оператор' };

export function App() {
  const [session, setSession] = useState<Session | null>();
  const [role, setRole] = useState<Role | null>();
  const userId = session?.user.id;

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setRole(undefined);
    if (!userId) return;
    supabase.from('profiles').select('role').eq('user_id', userId).maybeSingle()
      .then(({ data }) => setRole((data?.role as Role) ?? null));
  }, [userId]);

  if (session === undefined) return null;
  if (!session) return <Login />;
  return (
    <>
      <header>
        <strong>BoviID</strong>
        <span>{role ? ROLES[role] : session.user.email}</span>
        <button onClick={() => supabase.auth.signOut()}>Выйти</button>
      </header>
      <main>
        {role === null && <p className="error">Этой учётной записи не назначена роль. Обратитесь к руководителю.</p>}
        {role === 'head' && <ImportPage />}
        {role && role !== 'head' && <p>Разделы для вашей роли появятся в следующей версии.</p>}
      </main>
    </>
  );
}

function Login() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: String(form.get('email')), password: String(form.get('password')) });
    setBusy(false);
    setError(error ? 'Не удалось войти. Проверьте почту и пароль.' : '');
  }

  return (
    <main className="login">
      <h1>BoviID</h1>
      <p>Цифровой паспорт крупного рогатого скота</p>
      <form onSubmit={submit}>
        <label>Почта<input name="email" type="email" autoComplete="username" required /></label>
        <label>Пароль<input name="password" type="password" autoComplete="current-password" required /></label>
        <button disabled={busy}>Войти</button>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </main>
  );
}
