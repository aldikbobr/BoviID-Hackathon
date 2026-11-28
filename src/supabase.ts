import { createClient } from '@supabase/supabase-js';

// Адрес и publishable-ключ открыты по замыслу Supabase: доступ закрывают правила в базе (RLS).
// Секретный ключ service_role сюда не добавлять никогда.
export const supabase = createClient(
  'https://wgknqsxrhzjycdywuang.supabase.co',
  'sb_publishable_GArXE9slxogbUWCC6M28Hw_-2wBSVc1',
);
