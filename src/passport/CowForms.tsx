import { useState, type FormEvent, type ReactNode } from 'react';
import { supabase } from '../supabase.ts';
import { checkCalving, checkMilk, daysInMilk, toNumber, type CalvingInput, type MilkInput } from './cow-entry.ts';
import { blockedUntil } from './entry.ts';
import { ru, type Animal, type Calving, type Treatment } from './history.ts';
import './passport.css';

const today = () => new Date().toLocaleDateString('sv');

/** Понятное сообщение вместо технического. Свои тексты база присылает по-русски — их показываем как есть. */
const explain = (message: string) => (/row-level security|permission denied/.test(message) ? 'У вас нет права на такую запись.' : `Не сохранено: ${message}`);

/** Общая часть формы: проверка, отправка, сообщения. */
export function useSave<T>(empty: () => T, check: (f: T) => string[], send: (f: T) => Promise<string | null>, onSaved: () => void) {
  const [f, setF] = useState<T>(empty);
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<T>) => { setF((old) => ({ ...old, ...patch })); setDone(false); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problems = check(f);
    setErrors(problems);
    if (problems.length) return;
    setBusy(true);
    const error = await send(f);
    setBusy(false);
    if (error) return setErrors([explain(error)]);
    setF(empty());
    setDone(true);
    onSaved();
  }

  const result = (button: string): ReactNode => (
    <div className="wide">
      <button disabled={busy}>{busy ? 'Сохраняю…' : button}</button>
      {done && <p className="ok" role="status">Запись добавлена. Автор и время поставлены автоматически.</p>}
      {errors.length > 0 && <ul className="error" role="alert">{errors.map((m) => <li key={m}>{m}</li>)}</ul>}
    </div>
  );
  return { f, set, submit, result };
}

export function CalvingForm({ animal, calvings, onSaved }: { animal: Animal; calvings: Calving[]; onSaved: () => void }) {
  const nextLactation = Math.max(0, ...calvings.map((c) => c.lactation ?? 0)) + 1;
  const { f, set, submit, result } = useSave<CalvingInput>(
    () => ({ date: today(), lactation: String(nextLactation), ease: 'лёгкий', sex: '', weight: '', inv: '', note: '' }),
    (i) => checkCalving(i, today(), animal.birth_date),
    async (i) => {
      const { error } = await supabase.rpc('register_calving', {
        p_mother: animal.id, p_date: i.date, p_lactation: Number(i.lactation), p_ease: i.ease,
        p_calf_sex: i.sex || null, p_calf_weight: toNumber(i.weight), p_note: i.note, p_calf_inv: toNumber(i.inv),
      });
      return error?.message ?? null;
    },
    onSaved,
  );

  return (
    <form className="entry" onSubmit={submit} noValidate>
      <label>Дата отёла<input type="date" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} /></label>
      <label>Номер лактации<input inputMode="numeric" value={f.lactation} onChange={(e) => set({ lactation: e.target.value })} /></label>
      <label>Ход отёла
        <select value={f.ease} onChange={(e) => set({ ease: e.target.value })}>
          <option>лёгкий</option><option>с помощью</option><option>тяжёлый</option>
        </select>
      </label>
      <label>Пол телёнка
        <select value={f.sex} onChange={(e) => set({ sex: e.target.value })}>
          <option value="">— не указан —</option><option value="f">тёлочка</option><option value="m">бычок</option>
        </select>
      </label>
      <label>Вес телёнка, кг<input inputMode="decimal" value={f.weight} onChange={(e) => set({ weight: e.target.value })} /></label>
      <label>Инв. № телёнка<input inputMode="numeric" value={f.inv} onChange={(e) => set({ inv: e.target.value })} /></label>
      <label className="wide">Примечание<input value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="Например: двойня, задержание последа" /></label>
      <p className="muted wide">Если указан номер, телёнок сразу появится в реестре в группе «Профилакторий». Без номера (не выжил) записывается только отёл.</p>
      {result('Записать отёл')}
    </form>
  );
}

export function MilkForm({ animal, calvings, treatments, onSaved }: { animal: Animal; calvings: Calving[]; treatments: Treatment[]; onSaved: () => void }) {
  const { f, set, submit, result } = useSave<MilkInput>(
    () => ({ date: today(), milk: '', fat: '', protein: '', scc: '' }),
    (i) => checkMilk(i, today(), animal.birth_date),
    async (i) => {
      const { error } = await supabase.from('milk_tests').insert({
        animal_id: animal.id, date: i.date, milk_kg: toNumber(i.milk), fat: toNumber(i.fat), protein: toNumber(i.protein),
        scc: toNumber(i.scc), dim: daysInMilk(i.date, calvings.map((c) => c.date)),
      });
      return error?.message ?? null;
    },
    onSaved,
  );
  // запрет по молоку на дату дойки — оператор должен увидеть его до того, как сольёт молоко
  const ends = treatments.map((t) => ({ from: t.date, to: t.milk_wait_days === null ? '' : blockedUntil(t.date, t.course_days, t.milk_wait_days) ?? '' }));
  const blocked = ends.some((e) => e.from <= f.date && e.to >= f.date);
  const until = ends.map((e) => e.to).sort().at(-1);
  const unknown = treatments.some((t) => t.milk_wait_days === null && t.date <= f.date && daysInMilk(f.date, [t.date])! <= 30);

  return (
    <form className="entry" onSubmit={submit} noValidate>
      {blocked && until && <p className="alert wide" role="alert">Молоко этой коровы не сливать в общий танк до {ru(until)}</p>}
      {unknown && <p className="alert wide" role="alert">У этой коровы есть лечение с неизвестным сроком ожидания: уточните у ветврача</p>}
      <label>Дата дойки<input type="date" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} /></label>
      <label>Удой за сутки, кг<input inputMode="decimal" value={f.milk} onChange={(e) => set({ milk: e.target.value })} /></label>
      <label>Жир, %<input inputMode="decimal" value={f.fat} onChange={(e) => set({ fat: e.target.value })} /></label>
      <label>Белок, %<input inputMode="decimal" value={f.protein} onChange={(e) => set({ protein: e.target.value })} /></label>
      <label>Соматические клетки, тыс./мл<input inputMode="numeric" value={f.scc} onChange={(e) => set({ scc: e.target.value })} /></label>
      {result('Записать дойку')}
    </form>
  );
}
