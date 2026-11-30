import { useEffect, useRef } from 'react';
import { ru } from '../passport/history.ts';
import { useDate, useHerd } from './data.ts';
import { DatePicker } from './DatePicker.tsx';
import { byGroup, count, FILTERS, groupOf, type Filter } from './herd.ts';
import './herd.css';

const link = (filter: Filter, group?: string) => `#/herd?${new URLSearchParams(group ? { filter, group } : { filter })}`;
const CARDS: Filter[] = ['all', 'pregnant', 'treated', 'blocked'];
const CHECKS: Filter[] = ['no_inj', 'no_birth', 'no_mother', 'no_father', 'group_mismatch'];

/**
 * Откуда цифры. Все считаются из одной выборки herd_state(дата) — supabase/migrations/004_herd.sql,
 * по строке на каждое животное со статусом in_herd; здесь они только подсчитываются.
 * - «Сейчас в стаде»: animals.status = 'in_herd'.
 * - «Стельные»: inseminations.usg_result = 'pregnant' у последнего осеменения до даты и нет отёла (calvings) после него.
 * - «На лечении»: дата попадает в курс из treatments (date … date + course_days − 1).
 * - «Под запретом»: treatments.milk_blocked_until не раньше даты (date + course_days − 1 + milk_wait_days).
 * - «Неполная история»: нет ИНЖ, даты рождения, матери или отца, либо animals.group_name ≠ группе из movements.
 *
 * `query` — часть адреса после `?`: какой список открыт.
 */
export function HerdPage({ query }: { query: string }) {
  const [date, setDate] = useDate();
  const { cows, error, lastTreatment } = useHerd(date);
  const params = new URLSearchParams(query);
  const filter = (params.get('filter') ?? '') as Filter;
  const group = params.get('group');
  const open = Object.hasOwn(FILTERS, filter);
  const list = useRef<HTMLElement>(null);
  const ready = !!cows;

  useEffect(() => { if (open && ready) list.current?.scrollIntoView({ behavior: 'smooth' }); }, [query, open, ready]);

  const selected = open && cows ? cows.filter((c) => FILTERS[filter].test(c) && (!group || groupOf(c) === group)) : [];
  const n = (value: number, f: Filter, g?: string) => (value ? <a href={link(f, g)}>{value.toLocaleString('ru')}</a> : 0);

  const groups = cows ? byGroup(cows) : [];
  const biggest = Math.max(1, ...groups.map((g) => g.heads));

  return (
    <>
      <div className="titlebar">
        <h1>Стадо</h1>
        <DatePicker date={date} onChange={setDate} lastTreatment={lastTreatment} />
      </div>
      <p className="info">Состав и группы — текущие. Стельность, лечение и запрет по молоку — на {ru(date)}.</p>
      {error && <p className="error" role="alert">Не удалось посчитать стадо: {error}</p>}
      {!cows && !error && <p role="status">Считаю стадо…</p>}
      {cows && (
        <>
          <div className="cards">
            {CARDS.map((f) => {
              const value = count(cows, f);
              return (
                <a key={f} href={link(f)} className={f === 'blocked' && value ? 'card bad' : 'card'}>
                  <span>{f === 'all' ? 'Сейчас в стаде' : FILTERS[f].title}</span>
                  <strong>{value.toLocaleString('ru')}</strong>
                </a>
              );
            })}
          </div>

          <div className="herd">
            <div className="scroll">
              <table className="numbers">
                <thead><tr><th>Группа</th><th className="barcell" aria-hidden="true" /><th>Голов</th><th>Стельных</th><th>На лечении</th><th>Под запретом</th><th>Неполная история</th></tr></thead>
                <tbody>
                  {groups.map((g) => (
                    <tr key={g.name}>
                      <td><a href={link('all', g.name)}>{g.name}</a></td>
                      <td className="barcell" aria-hidden="true"><span className="bar" style={{ width: `${(g.heads / biggest) * 100}%` }} /></td>
                      <td data-label="Голов">{g.heads}</td><td data-label="Стельных">{n(g.pregnant, 'pregnant', g.name)}</td>
                      <td data-label="На лечении">{n(g.treated, 'treated', g.name)}</td>
                      <td data-label="Под запретом">{n(g.blocked, 'blocked', g.name)}</td>
                      <td data-label="Неполная история">{n(g.incomplete, 'incomplete', g.name)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <section className="warn">
              <h2>Что проверить</h2>
              <ul className="checks">
                {CHECKS.map((f) => <li key={f}><span>{FILTERS[f].title}</span><b>{n(count(cows, f), f)}</b></li>)}
              </ul>
            </section>
          </div>

          {open && (
            <section ref={list}>
              <h2>{FILTERS[filter].title}{group ? ` — ${group}` : ''}: {selected.length}</h2>
              <p><a href="#/herd">Закрыть список</a></p>
              <div className="scroll">
                <table>
                  <thead><tr><th>Инв. №</th><th>Кличка</th><th>ИНЖ</th><th>Группа</th></tr></thead>
                  <tbody>
                    {selected.map((c) => (
                      <tr key={c.id}>
                        <td><a href={`#/animal/${c.id}`}>{c.inv_no ?? '—'}</a></td>
                        <td>{c.name ?? '—'}</td><td>{c.inj ?? '—'}</td><td>{groupOf(c)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
