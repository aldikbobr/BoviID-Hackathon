import { useEffect, useState } from 'react';
import { supabase } from '../supabase.ts';
import type { Cow } from './herd.ts';

/** Сегодня по местному времени, `ГГГГ-ММ-ДД`. */
export const today = () => new Date().toLocaleDateString('sv');

/** Выбранная дата общая для «Стада» и «Молока», переживает переход в паспорт и обратно. */
export function useDate() {
  const [date, setDate] = useState(() => sessionStorage.getItem('date') ?? today());
  return [date, (value: string) => {
    if (!value) return;
    sessionStorage.setItem('date', value);
    setDate(value);
  }] as const;
}

/** База отдаёт не больше 1000 строк за запрос, а стадо больше. */
async function fetchHerd(on: string): Promise<Cow[]> {
  const all: Cow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.rpc('herd_state', { on_date: on }).range(from, from + 999);
    if (error) throw new Error(error.message);
    all.push(...(data as Cow[]));
    if (data.length < 1000) return all;
  }
}

export function useHerd(on: string) {
  const [cows, setCows] = useState<Cow[]>();
  const [error, setError] = useState('');
  const [lastTreatment, setLastTreatment] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    setCows(undefined); setError('');
    fetchHerd(on).then((c) => !stale && setCows(c), (e: Error) => !stale && setError(e.message));
    return () => { stale = true; };
  }, [on]);

  useEffect(() => {
    supabase.from('treatments').select('date').order('date', { ascending: false }).limit(1)
      .then(({ data }) => setLastTreatment(data?.[0]?.date ?? null));
  }, []);

  return { cows, error, lastTreatment };
}
