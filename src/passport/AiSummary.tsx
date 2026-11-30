// Кнопка «ИИ-разбор паспорта». Сам запрос к модели делает функция на сервере (supabase/functions/passport-ai).
import { useState } from 'react';
import { supabase } from '../supabase.ts';

const ERRORS: Record<string, string> = {
  not_configured: 'ИИ ещё не настроен: на сервере нет ключа.',
  ai_limit: 'Лимит запросов к ИИ исчерпан. Попробуйте через минуту.',
  ai_timeout: 'ИИ не ответил вовремя. Попробуйте ещё раз.',
  role: 'Для вашей роли разбор недоступен.',
};

export function AiSummary({ animalId }: { animalId: string }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true); setError(''); setText('');
    const { data, error } = await supabase.functions.invoke('passport-ai', { body: { animal_id: animalId } });
    setBusy(false);
    if (!error) return setText((data as { text: string }).text);
    const code = await (error as { context?: Response }).context?.json?.().then((b) => b.error as string, () => '');
    setError(ERRORS[code ?? ''] ?? 'ИИ сейчас недоступен. Паспорт работает без него.');
  }

  return (
    <section className="ai noprint">
      <button onClick={run} disabled={busy}>{busy ? 'ИИ читает паспорт…' : 'ИИ-разбор паспорта'}</button>
      <p className="muted">Записи этого животного без имён сотрудников отправляются в Google Gemini.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {text && (
        <div className="ai-text" role="status">
          <p>{text}</p>
          <p className="muted">Подсказка ИИ, может ошибаться. Это не назначение врача: проверьте по записям.</p>
        </div>
      )}
    </section>
  );
}
