import * as XLSX from 'xlsx';
import type { Sheets } from './parse.ts';

/** Файл .xlsx → листы как массивы строк. Даты остаются числами Excel. */
export function readWorkbook(data: ArrayBuffer | Uint8Array): Sheets {
  const wb = XLSX.read(data);
  return Object.fromEntries(wb.SheetNames.map((name) => [
    name,
    XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: null }),
  ])) as Sheets;
}
