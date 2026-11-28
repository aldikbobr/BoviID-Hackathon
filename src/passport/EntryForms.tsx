import { useState, type FormEvent } from 'react';
import { supabase } from '../supabase.ts';
import { ROLES, type Role } from '../roles.ts';
import { ru, type Animal } from './history.ts';
import {
  blockedUntil, checkMovement, checkTreatment, DIAGNOSES, DRUGS, REASONS,
  type MovementInput, type TreatmentInput,
} from './entry.ts';
import './passport.css';

const today = () => new Date().toLocaleDateString('sv');

/** Понятное сообщение вместо технического текста базы. */
const explain = (message: string) => (/row-level security|permission denied/.test(message) ? 'У вас нет права на такую запись.' : `Не удалось сохранить: ${message}`);

/** Имя автора для поля «ветврач»: из профиля, иначе название роли. */
async function whoAmI(role: Role, authors: Map<string, string>) {
  const { data } = await supabase.auth.getUser();
  return (data.user && authors.get(data.user.id)) || ROLES[role];
}

interface Props { animal: Animal; role: Role; authors: Map<string, string>; onSaved: () => void }

const emptyTreatment = (): TreatmentInput => ({ date: today(), diagnosis: '', drug: '', dose: '', route: '', course: '1', wait: '' });

export function TreatmentForm({ animal, role, authors, onSaved }: Props) {
  const [f, setF] = useState<TreatmentInput>(emptyTreatment);
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<TreatmentInput>) => { setF((old) => ({ ...old, ...patch })); setDone(false); };

  /** Выбран знакомый препарат — подставляем курс и срок ожидания, как их писали раньше. Их можно поменять. */
  const pickDrug = (drug: string) => {
    const known = DRUGS[drug];
    set(known ? { drug, course: String(known.course), wait: String(known.wait) } : { drug });
  };

  const course = Number(f.course);
  const wait = f.wait.trim() === '' ? null : Number(f.wait);
  const until = wait !== null && Number.isInteger(wait) && wait >= 0 && Number.isInteger(course) && /^\d{4}-\d{2}-\d{2}$/.test(f.date)
    ? blockedUntil(f.date, course, wait) : undefined;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problems = checkTreatment(f, today(), animal.birth_date);
    setErrors(problems);
    if (problems.length) return;
    setBusy(true);
    const vet = await whoAmI(role, authors);
    const { error } = await supabase.from('treatments').insert({
      animal_id: animal.id, date: f.date, diagnosis: f.diagnosis.trim(), drug: f.drug.trim() || null, dose: f.dose.trim() || null,
      route: f.route.trim() || null, course_days: Number(f.course), milk_wait_days: Number(f.wait), vet,
    });
    setBusy(false);
    if (error) return setErrors([explain(error.message)]);
    setF(emptyTreatment());
    setDone(true);
    onSaved();
  }

  return (
    <form className="entry" onSubmit={submit} noValidate>
      <label>Дата лечения<input type="date" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} required /></label>
      <label>Диагноз<input list="diagnoses" value={f.diagnosis} onChange={(e) => set({ diagnosis: e.target.value })} required /></label>
      <label>Препарат<input list="drugs" value={f.drug} onChange={(e) => pickDrug(e.target.value)} /></label>
      <label>Доза<input value={f.dose} onChange={(e) => set({ dose: e.target.value })} placeholder="Например, 40 мл" /></label>
      <label>Способ введения<input value={f.route} onChange={(e) => set({ route: e.target.value })} placeholder="в/м, местно…" /></label>
      <label>Курс, дней<input type="number" min={1} max={60} value={f.course} onChange={(e) => set({ course: e.target.value })} required /></label>
      <label>Ожидание по молоку, дней
        <input type="number" min={0} max={60} value={f.wait} onChange={(e) => set({ wait: e.target.value })} required aria-describedby="wait-hint" />
      </label>
      <datalist id="diagnoses">{DIAGNOSES.map((d) => <option key={d} value={d} />)}</datalist>
      <datalist id="drugs">{Object.keys(DRUGS).map((d) => <option key={d} value={d} />)}</datalist>

      <p id="wait-hint" className="muted wide">
        {until === undefined && 'Введите срок ожидания: если его нет, поставьте 0. Пустое поле запись не принимает, чтобы «срок неизвестен» не выглядел как «чисто».'}
        {until === null && 'Ограничений по молоку нет.'}
        {until && <b>Молоко не сдавать до {ru(until)} включительно.</b>}
        {DRUGS[f.drug.trim()] && ' Курс и срок подставлены по прежним записям фермы: сверьте с инструкцией препарата.'}
      </p>
      <Result errors={errors} done={done} busy={busy} text="Записать лечение" />
    </form>
  );
}

export function MovementForm({ animal, groups, lastMove, onSaved }: { animal: Animal; groups: string[]; lastMove: string | null; onSaved: () => void }) {
  const empty = (): MovementInput => ({ date: today(), to: '', reason: '' });
  const [f, setF] = useState<MovementInput>(empty);
  const [errors, setErrors] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<MovementInput>) => { setF((old) => ({ ...old, ...patch })); setDone(false); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problems = checkMovement(f, today(), animal, groups, lastMove);
    setErrors(problems);
    if (problems.length) return;
    setBusy(true);
    const { error } = await supabase.from('movements').insert({
      animal_id: animal.id, date: f.date, from_group: animal.current_group, to_group: f.to, reason: f.reason.trim() || null,
    });
    setBusy(false);
    if (error) return setErrors([explain(error.message)]);
    setF(empty());
    setDone(true);
    onSaved();
  }

  if (animal.status !== 'in_herd') return <p className="muted">Перемещать можно только животных, которые числятся в стаде.</p>;
  return (
    <form className="entry" onSubmit={submit} noValidate>
      <p className="wide">Сейчас в группе: <b>{animal.current_group ?? 'не указана'}</b></p>
      <label>Дата перевода<input type="date" value={f.date} max={today()} onChange={(e) => set({ date: e.target.value })} required /></label>
      <label>Куда
        <select value={f.to} onChange={(e) => set({ to: e.target.value })} required>
          <option value="">— выберите группу —</option>
          {groups.filter((g) => g !== animal.current_group).map((g) => <option key={g}>{g}</option>)}
        </select>
      </label>
      <label>Основание<input list="reasons" value={f.reason} onChange={(e) => set({ reason: e.target.value })} placeholder="Можно выбрать или написать своё" /></label>
      <datalist id="reasons">{REASONS.map((r) => <option key={r} value={r} />)}</datalist>
      <Result errors={errors} done={done} busy={busy} text="Записать перемещение" />
    </form>
  );
}

function Result({ errors, done, busy, text }: { errors: string[]; done: boolean; busy: boolean; text: string }) {
  return (
    <div className="wide">
      <button disabled={busy}>{busy ? 'Сохраняю…' : text}</button>
      {done && <p className="ok" role="status">Запись добавлена. Автор и время поставлены автоматически.</p>}
      {errors.length > 0 && <ul className="error" role="alert">{errors.map((m) => <li key={m}>{m}</li>)}</ul>}
    </div>
  );
}
