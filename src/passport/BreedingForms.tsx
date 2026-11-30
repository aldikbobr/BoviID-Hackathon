// Осеменение и УЗИ (руководитель, зоотехник), вакцинации и анализы (руководитель, ветврач).
import { useEffect, useState } from 'react';
import { supabase } from '../supabase.ts';
import { checkEventDate, VET_KINDS } from './animal-entry.ts';
import { useSave } from './CowForms.tsx';
import { ru, type Animal, type Insemination } from './history.ts';
import './passport.css';

const today = () => new Date().toLocaleDateString('sv');

export function InseminationForm({ animal, onSaved }: { animal: Animal; onSaved: () => void }) {
  const [bulls, setBulls] = useState<{ code: string; name: string | null }[]>([]);
  useEffect(() => {
    supabase.from('bulls').select('code, name').order('name').then(({ data }) => setBulls(data ?? []));
  }, []);
  const { f, set, submit, result } = useSave(
    () => ({ date: today(), bull: '', sexed: false, technician: '', heat: 'наблюдение' }),
    (i) => [...checkEventDate(i.date, today(), animal.birth_date), ...(i.bull ? [] : ['Выберите быка.'])],
    async (i) => {
      const { error } = await supabase.from('inseminations').insert({
        animal_id: animal.id, date: i.date, bull_code: i.bull, sexed: i.sexed,
        technician: i.technician.trim() || null, heat_method: i.heat,
      });
      return error?.message ?? null;
    },
    onSaved,
  );

  return (
    <form className="entry" onSubmit={submit} noValidate>
      <label>Дата осеменения<input type="date" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} /></label>
      <label>Бык
        <select value={f.bull} onChange={(e) => set({ bull: e.target.value })}>
          <option value="">— выберите —</option>
          {bulls.map((b) => <option key={b.code} value={b.code}>{[b.name, b.code].filter(Boolean).join(' ')}</option>)}
        </select>
      </label>
      <label>Техник<input value={f.technician} onChange={(e) => set({ technician: e.target.value })} /></label>
      <label>Как выявили готовность
        <select value={f.heat} onChange={(e) => set({ heat: e.target.value })}><option>наблюдение</option><option>синхронизация</option></select>
      </label>
      <label className="wide check"><input type="checkbox" checked={f.sexed} onChange={(e) => set({ sexed: e.target.checked })} /> Семя с заданным полом</label>
      {result('Записать осеменение')}
    </form>
  );
}

/** Результат УЗИ дописывается к осеменению, у которого его ещё нет. */
export function UsgForm({ insemination, onSaved }: { insemination: Insemination & { id: number }; onSaved: () => void }) {
  const { f, set, submit, result } = useSave(
    () => ({ date: today(), result: '' }),
    (i) => [...checkEventDate(i.date, today(), insemination.date), ...(i.result ? [] : ['Выберите результат.'])],
    async (i) => {
      const { data, error } = await supabase.from('inseminations')
        .update({ usg_date: i.date, usg_result: i.result }).eq('id', insemination.id).is('usg_result', null).select('id');
      if (error) return error.message;
      return data.length ? null : 'Результат уже записан или нет права';
    },
    onSaved,
  );

  return (
    <form className="entry" onSubmit={submit} noValidate>
      <p className="wide">Осеменение от <b>{ru(insemination.date)}</b>, результата УЗИ ещё нет.</p>
      <label>Дата УЗИ<input type="date" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} /></label>
      <label>Результат
        <select value={f.result} onChange={(e) => set({ result: e.target.value })}>
          <option value="">— выберите —</option><option value="pregnant">стельная</option><option value="open">яловая</option>
        </select>
      </label>
      {result('Записать результат УЗИ')}
    </form>
  );
}

export function VetEventForm({ animal, onSaved }: { animal: Animal; onSaved: () => void }) {
  const { f, set, submit, result } = useSave(
    () => ({ date: today(), kind: '', product: '', series: '', result: '' }),
    (i) => [...checkEventDate(i.date, today(), animal.birth_date), ...(i.kind.trim() ? [] : ['Укажите мероприятие.'])],
    async (i) => {
      const { error } = await supabase.from('vet_events').insert({
        animal_id: animal.id, date: i.date, kind: i.kind.trim(), product: i.product.trim() || null,
        series: i.series.trim() || null, result: i.result || null,
      });
      return error?.message ?? null;
    },
    onSaved,
  );

  return (
    <form className="entry" onSubmit={submit} noValidate>
      <label>Дата<input type="date" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} /></label>
      <label>Мероприятие<input list="vet-kinds" value={f.kind} onChange={(e) => set({ kind: e.target.value })} placeholder="Выберите или напишите" /></label>
      <datalist id="vet-kinds">{VET_KINDS.map((k) => <option key={k} value={k} />)}</datalist>
      <label>Препарат или метод<input value={f.product} onChange={(e) => set({ product: e.target.value })} /></label>
      <label>Серия<input value={f.series} onChange={(e) => set({ series: e.target.value })} /></label>
      <label>Результат (для анализов)
        <select value={f.result} onChange={(e) => set({ result: e.target.value })}>
          <option value="">— нет —</option><option value="neg">отрицательно</option><option value="pos">положительно</option>
        </select>
      </label>
      {result('Записать мероприятие')}
    </form>
  );
}
