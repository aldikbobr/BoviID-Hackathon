-- Через приложение никто не удаляет: ошибки исправляются, прежнее значение остаётся в audit_log.
-- Очистка перед повторным переносом — только supabase/reset.sql.
do $$
declare t text;
begin
  foreach t in array array['groups','bulls','animals','inseminations','calvings','milk_tests','treatments','vet_events','movements','exits','import_issues']
  loop
    execute format('drop policy remove on public.%I', t);
    execute format('revoke delete on public.%I from authenticated', t);
  end loop;
end $$;

-- Автора и время ставит база: подделать их из приложения нельзя.
create function stamp_author() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.created_by := auth.uid();
      new.created_at := now();
    else
      new.created_by := old.created_by;
      new.created_at := old.created_at;
    end if;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['animals','inseminations','calvings','milk_tests','treatments','vet_events','movements','exits','import_issues']
  loop
    execute format('create trigger author before insert or update on public.%I for each row execute function public.stamp_author()', t);
  end loop;
end $$;

-- Имена коллег видны всем, у кого есть роль (иначе в паспорте не показать, кто внёс запись).
create schema private;
grant usage on schema private to authenticated;
alter function public.my_role() set schema private;
alter function private.my_role() security definer;

drop policy own_profile on public.profiles;
create policy staff on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.my_role()) is not null);
