import { ru } from '../passport/history.ts';
import { today } from './data.ts';

/** Выбор даты. Если свежих записей о лечении на неё нет, предлагает дату последней. */
export function DatePicker({ date, onChange, lastTreatment }: { date: string; onChange: (d: string) => void; lastTreatment: string | null }) {
  return (
    <div className="datebar noprint">
      <label>На дату:<input type="date" value={date} onChange={(e) => onChange(e.target.value)} /></label>
      {date !== today() && <button className="chip" onClick={() => onChange(today())}>Сегодня</button>}
      {lastTreatment && lastTreatment < date && (
        <button className="chip" onClick={() => onChange(lastTreatment)}>Последнее лечение в базе: {ru(lastTreatment)}</button>
      )}
    </div>
  );
}
