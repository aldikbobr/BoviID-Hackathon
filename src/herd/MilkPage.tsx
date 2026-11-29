import { useEffect, useState } from 'react';
import { supabase } from '../supabase.ts';
import type { Cell } from '../import/normalize.ts';
import { ru } from '../passport/history.ts';
import { useDate, useHerd } from './data.ts';
import { DatePicker } from './DatePicker.tsx';
import { activeUnmatched, groupOf } from './herd.ts';
import './herd.css';

interface Reason { animal_id: string; diagnosis: string; drug: string | null; milk_blocked_until: string }

const cowsWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'корова' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'коровы' : 'коров');

export function MilkPage() {
  const [date, setDate] = useDate();
  const { cows, error, lastTreatment } = useHerd(date);
  const [reasons, setReasons] = useState<Reason[]>();
  const [journal, setJournal] = useState<Cell[][]>();
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let stale = false;
    setReasons(undefined); setLoadError('');
    supabase.from('treatments').select('animal_id, diagnosis, drug, milk_blocked_until').lte('date', date).gte('milk_blocked_until', date)
      .then(({ data, error }) => {
        if (stale) return;
        if (error) setLoadError(error.message); else setReasons(data as Reason[]);
      });
    return () => { stale = true; };
  }, [date]);

  useEffect(() => {
    supabase.from('import_issues').select('raw').eq('sheet', 'Ветжурнал').eq('level', 'skipped').limit(1000)
      .then(({ data, error }) => {
        if (error) setLoadError(error.message); else setJournal(data.map((r) => r.raw as Cell[]));
      });
  }, []);

  const failed = error || loadError;
  // пока не пришли все три ответа, ничего не показываем: неполный список выглядел бы как «можно доить»
  const ready = !failed && cows && reasons && journal;
  const blocked = ready ? cows.filter((c) => c.blocked_until) : [];
  const unmatched = ready ? activeUnmatched(journal, date) : [];
  // самое длинное из действующих лечений объясняет срок
  const reason = (id: string) => reasons?.filter((r) => r.animal_id === id).sort((a, b) => b.milk_blocked_until.localeCompare(a.milk_blocked_until))[0];

  return (
    <>
      <div className="titlebar">
        <h1>Молоко под запретом</h1>
        <div className="datebar">
          <DatePicker date={date} onChange={setDate} lastTreatment={lastTreatment} />
          <button className="noprint" onClick={() => window.print()}>Печать</button>
        </div>
      </div>
      <p className="muted">На {ru(date)}. Срок: дата лечения + курс − 1 + дни ожидания.</p>
      {failed && <p className="alert" role="alert">Список не загрузился, проверьте по ветжурналу. {failed}</p>}
      {!ready && !failed && <p role="status">Проверяю…</p>}
      {ready && (
        <>
          {blocked.length > 0
            ? <p className="alert">Не сливать в общий танк: {blocked.length} {cowsWord(blocked.length)}</p>
            : <p className="empty">По записям ветжурнала на эту дату запретов нет.</p>}
          {blocked.length > 0 && (
            <table className="milk">
              <thead><tr><th>Инв. №</th><th>Кличка</th><th>Группа</th><th>Диагноз</th><th>Препарат</th><th>Не сдавать до</th></tr></thead>
              <tbody>
                {blocked.map((c) => (
                  <tr key={c.id}>
                    <td className="big"><a href={`#/animal/${c.id}`}>{c.inv_no ?? '—'}</a></td>
                    <td data-label="Кличка">{c.name ?? '—'}</td><td data-label="Группа">{groupOf(c)}</td>
                    <td data-label="Диагноз">{reason(c.id)?.diagnosis ?? '—'}</td><td data-label="Препарат">{reason(c.id)?.drug ?? '—'}</td>
                    <td data-label="Не сдавать до" className="big">{ru(c.blocked_until)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <section className="warn">
            <h2>Проверить вручную: {unmatched.length}</h2>
            <p>
              Записи ветжурнала, где корову не удалось определить (всего таких {journal.length}).
              {unmatched.length ? ' По этим запрет на выбранную дату ещё действует:' : ' На выбранную дату действующих запретов среди них нет.'}
            </p>
            {unmatched.length > 0 && (
              <ul>{unmatched.map((u, i) => <li key={i}><b>{u.animal}</b> · {ru(u.date)} · {u.diagnosis} · {u.drug} · до {ru(u.until)}</li>)}</ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
