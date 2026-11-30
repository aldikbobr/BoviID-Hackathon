import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase.ts';
import { ImportPage } from './import/ImportPage.tsx';
import { SearchPage } from './passport/SearchPage.tsx';
import { PassportPage } from './passport/PassportPage.tsx';
import { NewAnimalPage } from './passport/AnimalForms.tsx';
import { HerdPage } from './herd/HerdPage.tsx';
import { MilkPage } from './herd/MilkPage.tsx';
import { ROLES, type Role } from './roles.ts';

/** Адрес после # — чтобы работали ссылки и кнопка «Назад». */
function useHash() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const change = () => setHash(location.hash);
    addEventListener('hashchange', change);
    return () => removeEventListener('hashchange', change);
  }, []);
  return hash;
}

export function App() {
  const [session, setSession] = useState<Session | null>();
  const [role, setRole] = useState<Role | null>();
  const userId = session?.user.id;
  const [offline, setOffline] = useState(false);
  const hash = useHash();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setRole(undefined);
    setOffline(false);
    if (!userId) return;
    supabase.from('profiles').select('role').eq('user_id', userId).maybeSingle()
      .then(({ data, error }) => (error ? setOffline(true) : setRole((data?.role as Role) ?? null)));
  }, [userId]);

  if (session === undefined) return null;
  if (!session) return <Login />;
  const animalId = hash.startsWith('#/animal/') ? hash.slice('#/animal/'.length) : undefined;
  const importing = hash === '#/import' && role === 'head';
  const [path, query = ''] = hash.split('?');
  // оператор не видит осеменения и выбытие, поэтому сводка по стаду ему не показывается
  const herd = path === '#/herd' && role !== 'operator';
  const milk = path === '#/milk';
  const adding = path === '#/new' && (role === 'head' || role === 'zoo');
  const current = (on: boolean) => (on ? 'page' as const : undefined);
  return (
    <>
      <header>
        <strong>BoviID</strong>
        {role && (
          <nav>
            <a href="#/" aria-current={current(!importing && !herd && !milk && !animalId)}>Животные</a>
            {role !== 'operator' && <a href="#/herd" aria-current={current(herd)}>Стадо</a>}
            <a href="#/milk" aria-current={current(milk)}>Молоко под запретом</a>
            {role === 'head' && <a href="#/import" aria-current={current(importing)}>Перенос данных</a>}
          </nav>
        )}
        <span className="who">{role ? ROLES[role] : session.user.email}</span>
        <button onClick={() => supabase.auth.signOut()}>Выйти</button>
      </header>
      <main>
        {role === null && <p className="error">Этой учётной записи не назначена роль. Обратитесь к руководителю.</p>}
        {offline && <p className="error" role="alert">Нет связи с базой. Проверьте интернет и обновите страницу.</p>}
        {role && (importing ? <ImportPage /> : herd ? <HerdPage query={query} /> : milk ? <MilkPage />
          : adding ? <NewAnimalPage /> : animalId ? <PassportPage id={animalId} role={role} /> : <SearchPage role={role} />)}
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
