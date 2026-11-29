import { useState, type FormEvent } from 'react';
import { supabase } from '../supabase.ts';
import type { Role } from '../roles.ts';
import { isDate } from './entry.ts';
import { toNumber } from './cow-entry.ts';
import type { Animal } from './history.ts';
import './passport.css';

const today = () => new Date().toLocaleDateString('sv');
const explain = (message: string) => (/row-level security|permission denied/.test(message) ? 'У вас нет права на такую запись.' : `Не сохранено: ${message}`);
const EXIT_KINDS = ['продажа', 'продажа на племя', 'выбраковка (продажа)', 'вынужденная выбраковка', 'гибель'];

function dateProblems(date: string): string[] {
  if (!isDate(date)) return ['Укажите дату.'];
  return date > today() ? ['Дата не может быть в будущем.'] : [];
}

export function HospitalForm({ animal, onSaved }: { animal: Animal; onSaved: () => void }) {
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problems = dateProblems(date);
    setErrors(problems);
    if (problems.length) return;
    setBusy(true);
    const { error } = await supabase.rpc('to_hospital', { p_animal: animal.id, p_date: date, p_reason: reason });
    setBusy(false);
    if (error) return setErrors([explain(error.message)]);
    onSaved();
  }

  if (animal.current_group === 'Госпиталь') return <p className="muted">Животное уже в госпитале.</p>;
  return (
    <form className="entry" onSubmit={submit} noValidate>
      <label>Дата перевода<input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></label>
      <label>Основание<input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="лечение" /></label>
      <div className="wide">
        <button disabled={busy}>{busy ? 'Сохраняю…' : 'Перевести в госпиталь'}</button>
        {errors.length > 0 && <ul className="error" role="alert">{errors.map((m) => <li key={m}>{m}</li>)}</ul>}
      </div>
    </form>
  );
}

export function ExitForm({ animal, role, onSaved }: { animal: Animal; role: Role; onSaved: () => void }) {
  const kinds = role === 'vet' ? ['гибель'] : EXIT_KINDS;
  const [f, setF] = useState({ date: today(), kind: role === 'vet' ? 'гибель' : '', reason: '', weight: '', act: '', sure: false });
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof f>) => setF((old) => ({ ...old, ...patch }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problems = dateProblems(f.date);
    if (!f.kind) problems.push('Выберите вид выбытия.');
    if (!f.reason.trim()) problems.push('Укажите причину.');
    const weight = toNumber(f.weight);
    if (weight !== null && !(weight >= 1 && weight <= 1500)) problems.push('Живой вес — от 1 до 1500 кг.');
    if (!f.sure) problems.push('Отметьте, что животное действительно выбывает.');
    setErrors(problems);
    if (problems.length) return;
    setBusy(true);
    const { error } = await supabase.rpc('record_exit', {
      p_animal: animal.id, p_date: f.date, p_kind: f.kind, p_reason: f.reason, p_weight: weight, p_act: f.act,
    });
    setBusy(false);
    if (error) return setErrors([explain(error.message)]);
    onSaved();
  }

  return (
    <form className="entry" onSubmit={submit} noValidate>
      <label>Дата выбытия<input type="date" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} /></label>
      <label>Вид выбытия
        <select value={f.kind} onChange={(e) => set({ kind: e.target.value })}>
          {role !== 'vet' && <option value="">— выберите —</option>}
          {kinds.map((k) => <option key={k}>{k}</option>)}
        </select>
      </label>
      <label>Причина<input value={f.reason} onChange={(e) => set({ reason: e.target.value })} /></label>
      <label>Живой вес, кг<input inputMode="decimal" value={f.weight} onChange={(e) => set({ weight: e.target.value })} /></label>
      <label>Акт №<input value={f.act} onChange={(e) => set({ act: e.target.value })} /></label>
      <label className="wide check"><input type="checkbox" checked={f.sure} onChange={(e) => set({ sure: e.target.checked })} /> Животное действительно выбывает из стада. Через сайт это не отменить.</label>
      <div className="wide">
        <button disabled={busy}>{busy ? 'Сохраняю…' : 'Записать выбытие'}</button>
        {errors.length > 0 && <ul className="error" role="alert">{errors.map((m) => <li key={m}>{m}</li>)}</ul>}
      </div>
    </form>
  );
}
