import { useEffect, useState } from 'react';
import { supabase } from '../supabase.ts';
import { ROLES, type Role } from '../roles.ts';
import {
  KINDS, lactations, milkBlockedUntil, ru, SEX, STATUS, timeline, warnings,
  type Animal, type Kind, type Records,
} from './history.ts';
import { MovementForm, TreatmentForm } from './EntryForms.tsx';
import { CalvingForm, MilkForm } from './CowForms.tsx';
import { ExitForm, HospitalForm } from './VetForms.tsx';
import { EditForm } from './AnimalForms.tsx';
import { InseminationForm, UsgForm, VetEventForm } from './BreedingForms.tsx';
import { AiSummary } from './AiSummary.tsx';

/** Разделы, скрытые от роли (повторяет правила в базе: там и есть настоящая защита). */
const HIDDEN: Record<Role, (keyof Records)[]> = { head: [], zoo: [], vet: [], operator: ['inseminations', 'vet_events', 'exits'] };
const HIDDEN_TITLES: Partial<Record<keyof Records, string>> = { inseminations: 'осеменения', vet_events: 'вакцинации и анализы', exits: 'выбытие' };

type Short = Pick<Animal, 'id' | 'inv_no' | 'name' | 'inj'>;
interface Passport {
  animal: Animal; records: Records; mother: Short | null; calves: Short[];
  bulls: Map<string, string | null>; authors: Map<string, string>; groups: string[];
}

const title = (a: Short) => [a.inv_no && `№ ${a.inv_no}`, a.name].filter(Boolean).join(' ') || a.inj || 'без номера';

async function fetchPassport(id: string): Promise<Passport> {
  const must = async <T,>(request: PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
    const { data, error } = await request;
    if (error) throw new Error(error.message);
    return data as T;
  };
  const events = <T,>(table: string) => must<T[]>(supabase.from(table).select('*').eq('animal_id', id).order('date'));
  const animal = await must<Animal | null>(supabase.from('animal_cards').select('*').eq('id', id).maybeSingle());
  if (!animal) throw new Error('Животное не найдено');
  const short = 'id, inv_no, name, inj';
  const [inseminations, calvings, milk_tests, treatments, vet_events, movements, exits, mother, calves, bulls, profiles, groups] = await Promise.all([
    events<Records['inseminations'][number]>('inseminations'), events<Records['calvings'][number]>('calvings'),
    events<Records['milk_tests'][number]>('milk_tests'), events<Records['treatments'][number]>('treatments'),
    events<Records['vet_events'][number]>('vet_events'), events<Records['movements'][number]>('movements'),
    events<Records['exits'][number]>('exits'),
    animal.mother_id ? must<Short | null>(supabase.from('animals').select(short).eq('id', animal.mother_id).maybeSingle()) : null,
    must<Short[]>(supabase.from('animals').select(short).eq('mother_id', id).order('birth_date')),
    must<{ code: string; name: string | null }[]>(supabase.from('bulls').select('code, name')),
    must<{ user_id: string; role: Role; full_name: string | null }[]>(supabase.from('profiles').select('user_id, role, full_name')),
    must<{ name: string }[]>(supabase.from('groups').select('name').order('name')),
  ]);
  return {
    animal, mother, calves,
    records: { inseminations, calvings, milk_tests, treatments, vet_events, movements, exits },
    bulls: new Map(bulls.map((b) => [b.code, b.name])),
    authors: new Map(profiles.map((p) => [p.user_id, p.full_name ?? ROLES[p.role]])),
    groups: groups.map((g) => g.name),
  };
}

export function PassportPage({ id, role }: { id: string; role: Role }) {
  const [data, setData] = useState<Passport>();
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Kind | 'Все'>('Все');

  useEffect(() => {
    let stale = false;
    setData(undefined); setError(''); setFilter('Все');
    window.scrollTo(0, 0);
    fetchPassport(id).then((d) => !stale && setData(d), (e: Error) => !stale && setError(e.message));
    return () => { stale = true; };
  }, [id]);

  /** После новой записи перечитываем паспорт, не сбрасывая страницу. */
  const reload = () => fetchPassport(id).then(setData, (e: Error) => setError(e.message));

  if (error) return <p className="error" role="alert">Не удалось открыть паспорт: {error}</p>;
  if (!data) return <p role="status">Открываю паспорт…</p>;

  const { animal: a, records, mother, calves, bulls, authors, groups } = data;
  const hidden = HIDDEN[role];
  const bull = (code: string | null, raw: string | null) => (code ? [bulls.get(code), code].filter(Boolean).join(' ') : raw ?? 'не указан');
  const notes = warnings(a, hidden.includes('exits') ? null : records.exits);
  const blocked = milkBlockedUntil(records.treatments, new Date().toLocaleDateString('sv'));
  const history = timeline(records, bull).filter((e) => filter === 'Все' || e.kind === filter);
  const milk = lactations(records.calvings, records.milk_tests);
  const byId = new Map(calves.map((c) => [c.id, c]));
  // последнее осеменение без результата УЗИ
  const awaitingUsg = records.inseminations.filter((i) => !i.usg_result).at(-1);
  const breeder = role === 'head' || role === 'zoo';

  const facts: [string, React.ReactNode][] = [
    ['ИНЖ', a.inj ?? '—'], ['Инвентарный номер', a.inv_no ?? '—'], ['Пол', SEX[a.sex]], ['Порода', a.breed ?? '—'],
    ['Дата рождения', ru(a.birth_date)], ['Статус', STATUS[a.status]], ['Группа', a.current_group ?? '—'],
    ['Мать', mother ? <a href={`#/animal/${mother.id}`}>{title(mother)}</a> : '—'],
    ['Отец', bull(a.father_code, a.father_raw)], ['Происхождение', a.origin ?? '—'],
    ...(a.origin_number ? [['Номер страны происхождения', a.origin_number] as [string, string]] : []),
    ...(a.arrival_date ? [['Поступило на комплекс', ru(a.arrival_date)] as [string, string]] : []),
  ];

  return (
    <article>
      <p className="noprint"><a href="#/">← К списку</a></p>
      <div className="titlebar">
        <h1>Паспорт: {title(a)}</h1>
        <button className="noprint" onClick={() => window.print()}>Печать / PDF</button>
      </div>

      {blocked && <p className="alert" role="alert">Молоко не сдавать до {ru(blocked)} включительно</p>}

      <dl>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>

      {notes.length > 0 && (
        <section className="warn">
          <h2>Что проверить</h2>
          <ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </section>
      )}

      {role !== 'operator' && <AiSummary key={a.id} animalId={a.id} />}

      {calves.length > 0 && (
        <section>
          <h2>Потомство ({calves.length})</h2>
          <p>{calves.map((c) => <a key={c.id} className="chip" href={`#/animal/${c.id}`}>{title(c)}</a>)}</p>
        </section>
      )}

      {milk.length > 0 && (
        <section>
          <h2>Удои по лактациям</h2>
          <div className="scroll">
            <table>
              <thead><tr><th>Лактация</th><th>Отёл</th><th>Доек</th><th>Средний удой, кг</th><th>Максимум</th><th>Жир, %</th><th>Белок, %</th><th>Соматика, посл.</th></tr></thead>
              <tbody>
                {milk.map((l) => (
                  <tr key={l.from ?? 'before'}>
                    <td>{l.label}</td><td>{ru(l.from)}</td><td className="num">{l.tests}</td><td className="num">{l.avgMilk ?? '—'}</td>
                    <td className="num">{l.maxMilk ?? '—'}</td><td className="num">{l.fat ?? '—'}</td><td className="num">{l.protein ?? '—'}</td><td className="num">{l.lastScc ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(role === 'vet' || role === 'head') && (
        <details className="add noprint">
          <summary>Записать лечение</summary>
          <TreatmentForm animal={a} role={role} authors={authors} onSaved={reload} />
        </details>
      )}
      {(role === 'zoo' || role === 'head') && (
        <details className="add noprint">
          <summary>Записать перемещение</summary>
          <MovementForm animal={a} groups={groups} lastMove={records.movements.at(-1)?.date ?? null} onSaved={reload} />
        </details>
      )}

      {a.sex === 'f' && a.status === 'in_herd' && (role === 'operator' || role === 'zoo' || role === 'head') && (
        <details className="add noprint">
          <summary>Записать отёл</summary>
          <CalvingForm key={records.calvings.length} animal={a} calvings={records.calvings} onSaved={reload} />
        </details>
      )}
      {a.sex === 'f' && a.status === 'in_herd' && (role === 'operator' || role === 'head') && (
        <details className="add noprint">
          <summary>Записать контрольную дойку</summary>
          <MilkForm animal={a} calvings={records.calvings} treatments={records.treatments} onSaved={reload} />
        </details>
      )}

      {a.status === 'in_herd' && role === 'vet' && (
        <details className="add noprint">
          <summary>Перевести в госпиталь</summary>
          <HospitalForm key={records.movements.length} animal={a} onSaved={reload} />
        </details>
      )}
      {a.status === 'in_herd' && role !== 'operator' && (
        <details className="add noprint">
          <summary>{role === 'vet' ? 'Записать гибель' : 'Записать выбытие'}</summary>
          <ExitForm animal={a} role={role} onSaved={reload} />
        </details>
      )}

      {breeder && (
        <details className="add noprint">
          <summary>Исправить данные паспорта</summary>
          <EditForm key={a.id} animal={a} motherInv={mother?.inv_no ?? null} onSaved={reload} />
        </details>
      )}
      {breeder && a.sex === 'f' && a.status === 'in_herd' && (
        <details className="add noprint">
          <summary>Записать осеменение</summary>
          <InseminationForm key={records.inseminations.length} animal={a} onSaved={reload} />
        </details>
      )}
      {breeder && awaitingUsg && a.status === 'in_herd' && (
        <details className="add noprint">
          <summary>Записать результат УЗИ</summary>
          <UsgForm key={awaitingUsg.id} insemination={awaitingUsg} onSaved={reload} />
        </details>
      )}
      {(role === 'head' || role === 'vet') && a.status === 'in_herd' && (
        <details className="add noprint">
          <summary>Записать вакцинацию или анализ</summary>
          <VetEventForm key={records.vet_events.length} animal={a} onSaved={reload} />
        </details>
      )}

      <section>
        <h2>История</h2>
        {hidden.length > 0 && <p className="muted">Для роли «{ROLES[role]}» скрыты: {hidden.map((h) => HIDDEN_TITLES[h]).join(', ')}.</p>}
        <p className="noprint">
          {(['Все', ...KINDS] as const).map((k) => (
            <button key={k} className={k === filter ? 'chip on' : 'chip'} aria-pressed={k === filter} onClick={() => setFilter(k)}>{k}</button>
          ))}
        </p>
        {history.length === 0 ? <p>Записей нет.</p> : (
          <div className="scroll">
            <table>
              <thead><tr><th>Дата</th><th>Событие</th><th>Подробности</th><th>Кто и когда внёс</th></tr></thead>
              <tbody>
                {history.map((e, i) => (
                  <tr key={i}>
                    <td>{ru(e.date)}</td><td>{e.kind}</td>
                    <td>{e.text}{e.calfId && byId.has(e.calfId) && <> · <a href={`#/animal/${e.calfId}`}>телёнок {title(byId.get(e.calfId)!)}</a></>}</td>
                    <td className="muted">{(e.stamp.created_by && authors.get(e.stamp.created_by)) || '—'}, {ru(e.stamp.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </article>
  );
}
