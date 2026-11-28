import { useEffect, useState } from 'react';
import { supabase } from '../supabase.ts';
import { parse, type Parsed } from './parse.ts';
import { load } from './load.ts';

const TITLES: Record<keyof Parsed, string> = {
  groups: 'Группы', bulls: 'Быки', animals: 'Животные', inseminations: 'Осеменения', calvings: 'Отёлы',
  milk_tests: 'Контрольные дойки', treatments: 'Лечения', vet_events: 'Ветмероприятия', movements: 'Перемещения',
  exits: 'Выбытие', import_issues: 'Замечания к данным',
};
const SHOWN = 200;

export function ImportPage() {
  const [data, setData] = useState<Parsed>();
  const [inBase, setInBase] = useState<number | null>(null);
  const [progress, setProgress] = useState<[number, number]>();
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function countAnimals() {
    const { count, error } = await supabase.from('animals').select('id', { count: 'exact', head: true });
    if (error) setError(`База недоступна: ${error.message}`);
    setInBase(count);
  }
  useEffect(() => { countAnimals(); }, []);

  async function pick(file: File | undefined) {
    if (!file) return;
    setData(undefined); setError(''); setMessage(''); setProgress(undefined);
    setBusy('Читаю файл…');
    try {
      // библиотека Excel большая — загружаем только когда нужна
      const { readWorkbook } = await import('./workbook.ts');
      setData(parse(readWorkbook(await file.arrayBuffer())));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось прочитать файл');
    }
    setBusy('');
  }

  async function upload() {
    if (!data) return;
    setBusy('Загружаю в базу…'); setError('');
    try {
      await load(data, async (table, rows) => {
        const { error } = await supabase.from(table).insert(rows);
        if (error) throw new Error(`${TITLES[table]}: ${error.message}`);
      }, (done, total) => setProgress([done, total]));
      setMessage('Данные перенесены.');
    } catch (e) {
      setError(`Загрузка прервана, база заполнена частично. ${(e as Error).message}`);
    }
    setBusy('');
    countAnimals();
  }

  return (
    <>
      <h1>Перенос данных из Excel</h1>
      <p>Животных в базе: <b>{inBase ?? '…'}</b></p>
      <label>Файл .xlsx с девятью листами
        <input type="file" accept=".xlsx" disabled={!!busy} onChange={(e) => pick(e.target.files?.[0])} />
      </label>

      {busy && <p role="status">{busy}</p>}
      {progress && <progress value={progress[0]} max={progress[1]} />}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="ok" role="status">{message}</p>}

      {data && (
        <>
          <h2>Что найдено в файле</h2>
          <table>
            <tbody>
              {(Object.keys(TITLES) as (keyof Parsed)[]).map((k) => (
                <tr key={k}><td>{TITLES[k]}</td><td className="num">{data[k].length.toLocaleString('ru')}</td></tr>
              ))}
            </tbody>
          </table>
          <button onClick={upload} disabled={!!busy || inBase !== 0}>Загрузить в базу</button>
          {inBase !== null && inBase > 0 && <p>В базе уже есть данные, повторная загрузка отключена, чтобы не создать дубли.</p>}
          <Issues data={data} />
        </>
      )}
    </>
  );
}

function Issues({ data }: { data: Parsed }) {
  const list = data.import_issues;
  const skipped = list.filter((i) => i.level === 'skipped').length;
  return (
    <>
      <h2>Замечания к данным</h2>
      <p>Не загружено строк: <b>{skipped}</b>. Загружено, но стоит проверить: <b>{list.length - skipped}</b>. Все замечания сохраняются в базе.</p>
      <div className="scroll">
        <table>
          <thead><tr><th>Лист</th><th>Строка</th><th>Что не так</th><th>Содержимое</th></tr></thead>
          <tbody>
            {[...list].sort((a, b) => b.level.localeCompare(a.level)).slice(0, SHOWN).map((i, n) => (
              <tr key={n} className={i.level}>
                <td>{i.sheet}</td><td className="num">{i.row_no}</td><td>{i.problem}</td>
                <td>{i.raw.filter((c) => c !== null).slice(0, 4).join(' · ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.length > SHOWN && <p>Показаны первые {SHOWN} из {list.length}.</p>}
    </>
  );
}
