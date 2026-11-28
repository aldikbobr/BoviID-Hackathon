// Порядок записи в базу: сначала то, на что ссылаются остальные.
import type { Parsed } from './parse.ts';

export type Write = (table: keyof Parsed, rows: object[]) => Promise<void>;

const CHUNK = 1000;
const ORDER = ['groups', 'bulls', 'animals', 'inseminations', 'calvings', 'milk_tests', 'treatments', 'vet_events', 'movements', 'exits', 'import_issues'] as const;

/** Матери раньше дочерей, чтобы ссылка на мать уже существовала. */
function ancestorsFirst(animals: Parsed['animals']) {
  const byId = new Map(animals.map((a) => [a.id, a]));
  const depth = (a: Parsed['animals'][number]) => {
    const seen = new Set<string>();
    for (let m = a.mother_id; m && !seen.has(m); m = byId.get(m)?.mother_id ?? null) seen.add(m);
    return seen.size;
  };
  return [...animals].sort((a, b) => depth(a) - depth(b));
}

export async function load(data: Parsed, write: Write, progress: (done: number, total: number) => void = () => {}) {
  const total = ORDER.reduce((sum, t) => sum + data[t].length, 0);
  let done = 0;
  for (const table of ORDER) {
    const rows: object[] = table === 'animals' ? ancestorsFirst(data.animals) : data[table];
    for (let i = 0; i < rows.length; i += CHUNK) {
      const part = rows.slice(i, i + CHUNK);
      await write(table, part);
      progress((done += part.length), total);
    }
  }
}
