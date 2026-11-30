import { useEffect, useState } from 'react';
import { supabase } from '../supabase.ts';
import type { Role } from '../roles.ts';
import { ru, SEX, STATUS, type Animal } from './history.ts';

const LIMIT = 50;

export function SearchPage({ role }: { role: Role }) {
  const [query, setQuery] = useState(() => sessionStorage.getItem('search') ?? '');
  const [found, setFound] = useState<{ rows: Animal[]; total: number }>();
  const [error, setError] = useState('');

  useEffect(() => {
    sessionStorage.setItem('search', query);
    let stale = false;
    const timer = setTimeout(async () => {
      // знаки, ломающие фильтр PostgREST, убираем
      const q = query.replace(/[,()%*"\\]/g, '').trim();
      let request = supabase.from('animal_cards').select('*', { count: 'exact' });
      if (!q) request = request.eq('status', 'in_herd');
      else request = request.or(/^\d{1,6}$/.test(q) ? `inv_no.eq.${q},inj.ilike.*${q}*` : `inj.ilike.*${q}*,name.ilike.*${q}*`);
      const { data, count, error } = await request.order('inv_no').order('birth_date', { ascending: false }).limit(LIMIT);
      if (stale) return;
      setError(error ? `Не удалось найти: ${error.message}` : '');
      setFound({ rows: (data as Animal[]) ?? [], total: count ?? 0 });
    }, 250);
    return () => { stale = true; clearTimeout(timer); };
  }, [query]);

  return (
    <>
      <div className="titlebar">
        <h1>Животные</h1>
        {(role === 'head' || role === 'zoo') && <a className="add-button" href="#/new">+ Добавить животное</a>}
      </div>
      <label>Инвентарный номер, ИНЖ или кличка
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Например, 1001 или Зорька" autoFocus />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      {found && (
        <>
          <p>{query.trim() ? 'Найдено' : 'Сейчас в стаде'}: <b>{found.total.toLocaleString('ru')}</b>{found.total > LIMIT && `, показаны первые ${LIMIT}`}</p>
          <div className="scroll">
            <table>
              <thead><tr><th>Инв. №</th><th>Кличка</th><th>ИНЖ</th><th>Пол</th><th>Родилось</th><th>Группа</th><th>Статус</th></tr></thead>
              <tbody>
                {found.rows.map((a) => (
                  <tr key={a.id}>
                    <td><a href={`#/animal/${a.id}`}>{a.inv_no ?? '—'}</a></td>
                    <td>{a.name ?? '—'}</td><td>{a.inj ?? '—'}</td><td>{SEX[a.sex]}</td><td>{ru(a.birth_date)}</td>
                    <td>{a.current_group ?? '—'}</td><td>{STATUS[a.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
