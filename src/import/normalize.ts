// Приведение «грязных» значений к одному виду.

export type Cell = string | number | boolean | null | undefined;

export const text = (v: Cell): string | null => {
  const s = v == null ? '' : String(v).trim();
  return s === '' || s === '-' ? null : s;
};

export const num = (v: Cell): number | null => {
  const s = text(v);
  if (s === null) return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

const key = (s: string) => s.toLowerCase().replaceAll('ё', 'е').replace(/\s+/g, ' ').trim();

/** Число Excel, `18.04.2022`, `23.04.22`, `23/04/2022` или `2022-05-12` → `2022-04-18`. */
export function date(v: Cell): string | null {
  if (typeof v === 'number') {
    if (v < 20000 || v > 80000) return null;
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10);
  }
  const s = text(v);
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else {
    m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/);
    if (!m) return null;
    [d, mo, y] = [+m[1], +m[2], +m[3]];
    if (y < 100) y += 2000;
  }
  const real = new Date(Date.UTC(y, mo - 1, d));
  if (real.getUTCMonth() !== mo - 1 || real.getUTCDate() !== d) return null;
  return real.toISOString().slice(0, 10);
}

/** `KZT123456789`, `T123456789`, `KZ T1 23456789`, `kzt…` → `KZT123456789`. */
export function inj(v: Cell): string | null {
  const s = text(v);
  if (!s) return null;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 9 ? 'KZT' + digits.slice(-9) : null;
}

const GROUPS: Record<string, string> = {
  'раздой': 'Раздой',
  'дойное 1': 'Дойная 1', 'дойная гр. 1': 'Дойная 1', 'дойн.1': 'Дойная 1',
  'дойное 2': 'Дойная 2', 'дойная гр. 2': 'Дойная 2',
  'новотельные': 'Новотельные',
  'сухостой': 'Сухостойные', 'сухостойные': 'Сухостойные',
  'нетели': 'Нетели',
  'родильное': 'Родильное',
  'профилакторий': 'Профилакторий',
  'госпиталь': 'Госпиталь',
  'карантин': 'Карантин',
  'телята до 3 мес': 'Телята до 3 мес',
  'телки 3-6 мес': 'Тёлки 3–6 мес',
  'телки 6-12 мес': 'Тёлки 6–12 мес', 'телки 6-12 мес.': 'Тёлки 6–12 мес',
  'телки случного возраста': 'Тёлки случного возраста',
};
/** `known: false` — такого написания нет в словаре, значение сохраняется как есть. */
export function group(v: Cell): { name: string | null; known: boolean } {
  const s = text(v);
  if (!s) return { name: null, known: true };
  const name = GROUPS[key(s)];
  return name ? { name, known: true } : { name: s, known: false };
}

export function breed(v: Cell): string | null {
  const s = text(v);
  if (!s) return null;
  const k = key(s);
  if (k.includes('ангус')) return 'Помесь (ангус)';
  if (k.startsWith('помесь')) return 'Помесь';
  if (k.startsWith('голшт')) return 'Голштинская';
  if (k === 'ч/п' || k.startsWith('черно-пестр')) return 'Чёрно-пёстрая';
  return s;
}

const DIAGNOSES: [RegExp, string][] = [
  [/мастит/, 'Мастит'],
  [/эндометрит/, 'Эндометрит'],
  [/кетоз/, 'Кетоз'],
];
export function diagnosis(v: Cell): string | null {
  const s = text(v);
  if (!s) return null;
  return DIAGNOSES.find(([re]) => re.test(key(s)))?.[1] ?? s;
}

export function sex(v: Cell): 'f' | 'm' | null {
  const k = key(text(v) ?? '');
  if (k.startsWith('б')) return 'm';
  if (k.startsWith('т')) return 'f';
  return null;
}

export type Status = 'in_herd' | 'sold' | 'culled' | 'dead' | 'left';

export function status(v: Cell): Status | null {
  const k = key(text(v) ?? '');
  if (k === 'в стаде') return 'in_herd';
  if (k.startsWith('продан')) return 'sold';
  if (k.startsWith('выбракован')) return 'culled';
  if (k.startsWith('погиб')) return 'dead';
  if (k.startsWith('выбыл')) return 'left';
  return null;
}

export function exitStatus(kind: string): Status {
  const k = key(kind);
  if (k.includes('гибель')) return 'dead';
  if (k.includes('выбраковка')) return 'culled';
  if (k.includes('продажа')) return 'sold';
  return 'left';
}

export function labResult(v: Cell): 'neg' | 'pos' | null {
  const raw = v == null ? '' : String(v).trim();
  const k = key(raw);
  if (k === '-' || k.startsWith('отр')) return 'neg';
  if (k.startsWith('пол')) return 'pos';
  return null;
}

export const bullKey = key;
