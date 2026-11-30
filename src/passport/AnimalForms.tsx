// Новое животное и исправление паспорта (руководитель, зоотехник).
import { useEffect, useState } from 'react';
import { supabase } from '../supabase.ts';
import { checkAnimal, cleanInj, type AnimalInput } from './animal-entry.ts';
import { useSave } from './CowForms.tsx';
import type { Animal } from './history.ts';
import './passport.css';

const today = () => new Date().toLocaleDateString('sv');

interface Lists { groups: string[]; bulls: { code: string; name: string | null }[] }

function useLists(): Lists {
  const [lists, setLists] = useState<Lists>({ groups: [], bulls: [] });
  useEffect(() => {
    Promise.all([supabase.from('groups').select('name').order('name'), supabase.from('bulls').select('code, name').order('name')])
      .then(([g, b]) => setLists({ groups: (g.data ?? []).map((x) => x.name as string), bulls: (b.data ?? []) as Lists['bulls'] }));
  }, []);
  return lists;
}

type Set = (patch: Partial<AnimalInput>) => void;

/** Поля паспорта, общие для создания и правки. */
function Fields({ f, set, bulls }: { f: AnimalInput; set: Set; bulls: Lists['bulls'] }) {
  return (
    <>
      <label>ИНЖ<input value={f.inj} onChange={(e) => set({ inj: e.target.value })} placeholder="KZT123456789" /></label>
      <label>Кличка<input value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
      <label>Порода<input value={f.breed} onChange={(e) => set({ breed: e.target.value })} list="breeds" /></label>
      <datalist id="breeds">{['Голштинская', 'Чёрно-пёстрая', 'Помесь', 'Помесь (ангус)'].map((b) => <option key={b} value={b} />)}</datalist>
      <label>Дата рождения<input type="date" value={f.birth} max={today()} onChange={(e) => set({ birth: e.target.value })} /></label>
      <label>Происхождение<input value={f.origin} onChange={(e) => set({ origin: e.target.value })} placeholder="покупка, Казахстан" /></label>
      <label>Номер страны происхождения<input value={f.originNumber} onChange={(e) => set({ originNumber: e.target.value })} /></label>
      <label>Инв. № матери (если она у нас)<input inputMode="numeric" value={f.motherInv} onChange={(e) => set({ motherInv: e.target.value })} /></label>
      <label>Отец
        <select value={f.father} onChange={(e) => set({ father: e.target.value })}>
          <option value="">— не указан —</option>
          {bulls.map((b) => <option key={b.code} value={b.code}>{[b.name, b.code].filter(Boolean).join(' ')}</option>)}
        </select>
      </label>
    </>
  );
}

const blank = (): AnimalInput => ({ inj: '', inv: '', name: '', sex: '', breed: '', birth: '', arrival: today(), origin: '', originNumber: '', group: '', motherInv: '', father: '', note: '' });

export function NewAnimalPage() {
  const { groups, bulls } = useLists();
  const [created, setCreated] = useState('');
  const { f, set, submit, result } = useSave<AnimalInput>(
    blank,
    (i) => checkAnimal(i, today(), true),
    async (i) => {
      const { data, error } = await supabase.rpc('add_animal', {
        p_inj: cleanInj(i.inj), p_inv: Number(i.inv), p_name: i.name, p_sex: i.sex, p_breed: i.breed,
        p_birth: i.birth || null, p_arrival: i.arrival || null, p_origin: i.origin, p_origin_number: i.originNumber,
        p_group: i.group, p_mother_inv: i.motherInv.trim() ? Number(i.motherInv) : null, p_father: i.father,
      });
      if (!error) setCreated(data as string);
      return error?.message ?? null;
    },
    () => {},
  );
  useEffect(() => { if (created) location.hash = `#/animal/${created}`; }, [created]);

  return (
    <>
      <p><a href="#/">← К списку</a></p>
      <h1>Новое животное</h1>
      <form className="entry" onSubmit={submit} noValidate>
        <label>Инвентарный номер *<input inputMode="numeric" value={f.inv} onChange={(e) => set({ inv: e.target.value })} /></label>
        <label>Пол *
          <select value={f.sex} onChange={(e) => set({ sex: e.target.value })}>
            <option value="">— выберите —</option><option value="f">самка</option><option value="m">самец</option>
          </select>
        </label>
        <label>Группа *
          <select value={f.group} onChange={(e) => set({ group: e.target.value })}>
            <option value="">— выберите —</option>
            {groups.map((g) => <option key={g}>{g}</option>)}
          </select>
        </label>
        <label>Дата поступления<input type="date" value={f.arrival} max={today()} onChange={(e) => set({ arrival: e.target.value })} /></label>
        <Fields f={f} set={set} bulls={bulls} />
        {result('Создать паспорт')}
      </form>
    </>
  );
}

export function EditForm({ animal, motherInv, onSaved }: { animal: Animal; motherInv: number | null; onSaved: () => void }) {
  const { bulls } = useLists();
  const { f, set, submit, result } = useSave<AnimalInput>(
    () => ({
      ...blank(), inj: animal.inj ?? '', name: animal.name ?? '', breed: animal.breed ?? '', birth: animal.birth_date ?? '', arrival: '',
      origin: animal.origin ?? '', originNumber: animal.origin_number ?? '', motherInv: motherInv ? String(motherInv) : '',
      father: animal.father_code ?? '', note: animal.note ?? '',
    }),
    (i) => checkAnimal(i, today(), false),
    async (i) => {
      // мать меняем, только если номер изменили: старый номер мог достаться другому животному
      let mother = animal.mother_id;
      if (i.motherInv.trim() !== (motherInv ? String(motherInv) : '')) {
        mother = null;
        if (i.motherInv.trim()) {
          const { data } = await supabase.from('animals').select('id').eq('inv_no', Number(i.motherInv)).eq('sex', 'f').eq('status', 'in_herd').limit(1);
          if (!data?.length || data[0].id === animal.id) return `Матери с номером ${i.motherInv} в стаде нет`;
          mother = data[0].id as string;
        }
      }
      const { data, error } = await supabase.from('animals').update({
        inj: cleanInj(i.inj) || null, name: i.name.trim() || null, breed: i.breed.trim() || null, birth_date: i.birth || null,
        origin: i.origin.trim() || null, origin_number: i.originNumber.trim() || null, father_code: i.father || null,
        mother_id: mother, note: i.note.trim() || null,
      }).eq('id', animal.id).select('id');
      if (error) return /duplicate key/.test(error.message) ? 'Такой ИНЖ уже есть у другого животного' : error.message;
      return data.length ? null : 'permission denied';
    },
    onSaved,
  );

  return (
    <form className="entry" onSubmit={submit} noValidate>
      <Fields f={f} set={set} bulls={bulls} />
      <label className="wide">Примечание<input value={f.note} onChange={(e) => set({ note: e.target.value })} /></label>
      <p className="muted wide">Прежние значения сохраняются в журнале исправлений. Группу меняют через «Перемещение».</p>
      {result('Сохранить изменения')}
    </form>
  );
}
