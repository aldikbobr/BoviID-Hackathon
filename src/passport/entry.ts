// Ввод лечения и перемещения: подсказки и проверка введённого.
// Настоящая защита (кто может писать, автор записи) — в базе; здесь только понятные сообщения до отправки.

import { ru } from './history.ts';

export const DIAGNOSES = [
  'Мастит', 'Эндометрит', 'Кетоз', 'Задержание последа', 'Пододерматит', 'Ламинит', 'Болезнь Мортелларо',
  'Язва подошвы', 'Хромота', 'Прерывание стельности', 'Гипокальциемия', 'Родильный парез',
];

/** Причины перемещения, которые встречаются в журнале фермы. Можно ввести и свою. */
export const REASONS = [
  'по удою', 'перед отёлом', 'отёл', 'запуск', 'стельность', 'после лечения', 'лечение', 'после карантина', 'поступление', 'рождение',
];

/**
 * Курс и срок ожидания по молоку, как их ветеринары записывали для препарата раньше (по журналу фермы).
 * Это подсказка, не норма: срок нужно сверить с инструкцией препарата. У остальных препаратов
 * (обработка копыт) срок в журнале разный, поэтому для них поле остаётся пустым и заполняется вручную.
 */
export const DRUGS: Record<string, { course: number; wait: number }> = {
  'Мастиет форте': { course: 4, wait: 5 },
  'Кобактан 2,5%': { course: 3, wait: 1 },
  'Окситоцин': { course: 1, wait: 0 },
  'Метромакс': { course: 3, wait: 0 },
  'Пропиленгликоль': { course: 5, wait: 0 },
  'Кальция борглюконат 20%': { course: 1, wait: 0 },
};

/** `2026-11-01` — настоящая дата (а не 2026-02-31). */
export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

const whole = (s: string) => (/^\d{1,3}$/.test(s.trim()) ? Number(s) : null);

/** До какого дня (включительно) нельзя сдавать молоко. Та же формула, что в базе: дата + курс − 1 + ожидание. */
export function blockedUntil(date: string, courseDays: number, waitDays: number): string | null {
  if (waitDays <= 0) return null;
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(courseDays, 1) - 1 + waitDays);
  return d.toISOString().slice(0, 10);
}

/** Общая проверка даты записи: настоящая, не из будущего, не раньше рождения. */
function checkDate(date: string, today: string, birth: string | null): string[] {
  if (!isDate(date)) return ['Укажите дату.'];
  if (date > today) return ['Дата не может быть в будущем.'];
  if (birth && date < birth) return [`Дата раньше рождения животного (${ru(birth)}).`];
  return [];
}

export interface TreatmentInput { date: string; diagnosis: string; drug: string; dose: string; route: string; course: string; wait: string }

export function checkTreatment(i: TreatmentInput, today: string, birth: string | null): string[] {
  const out = checkDate(i.date, today, birth);
  if (!i.diagnosis.trim()) out.push('Укажите диагноз.');
  const course = whole(i.course);
  if (course === null || course < 1 || course > 60) out.push('Курс — целое число дней от 1 до 60.');
  if (i.wait.trim() === '') out.push('Укажите срок ожидания по молоку в днях. Если его нет — 0.');
  else {
    const wait = whole(i.wait);
    if (wait === null || wait > 60) out.push('Срок ожидания по молоку — целое число дней от 0 до 60.');
  }
  return out;
}

export interface MovementInput { date: string; to: string; reason: string }
export interface MovingAnimal { status: string; birth_date: string | null; current_group: string | null }

export function checkMovement(i: MovementInput, today: string, a: MovingAnimal, groups: string[], lastMove: string | null): string[] {
  if (a.status !== 'in_herd') return ['Перемещать можно только животных, которые числятся в стаде.'];
  const out = checkDate(i.date, today, a.birth_date);
  if (!i.to) out.push('Выберите группу, куда переводим.');
  else if (!groups.includes(i.to)) out.push('Такой группы нет в справочнике.');
  else if (i.to === a.current_group) out.push('Животное уже в этой группе.');
  if (out.length === 0 && lastMove && i.date < lastMove) out.push(`Уже есть перемещение от ${ru(lastMove)}. Укажите дату не раньше неё.`);
  return out;
}
