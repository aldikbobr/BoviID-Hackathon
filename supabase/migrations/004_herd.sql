-- Картина по стаду: по строке на каждое животное в стаде.
-- Группа и состав стада — текущие; стельность, лечение и запрет по молоку — на выбранную дату.
-- security invoker (по умолчанию): действуют права того, кто спрашивает.
create function herd_state(on_date date)
returns table (
  id uuid, inv_no int, name text, inj text, current_group text,
  pregnant boolean, treated boolean, blocked_until date,
  no_inj boolean, no_birth boolean, no_mother boolean, no_father boolean, group_mismatch boolean
)
language sql stable set search_path = public
as $$
  select a.id, a.inv_no, a.name, a.inj, a.current_group,
    -- стельная: последнее УЗИ «стельная» и после того осеменения не было отёла
    coalesce((
      select i.usg_result = 'pregnant'
        and not exists (select 1 from calvings c where c.animal_id = a.id and c.date > i.date and c.date <= on_date)
      from inseminations i
      where i.animal_id = a.id and i.date <= on_date
      order by i.date desc, i.id desc limit 1
    ), false),
    exists (select 1 from treatments t where t.animal_id = a.id and t.date <= on_date and t.date + (greatest(t.course_days, 1) - 1) >= on_date),
    (select max(t.milk_blocked_until) from treatments t where t.animal_id = a.id and t.date <= on_date and t.milk_blocked_until >= on_date),
    a.inj is null, a.birth_date is null, a.mother_id is null, a.father_code is null,
    coalesce(a.group_name <> a.current_group, false)
  from animal_cards a
  where a.status = 'in_herd'
  order by a.inv_no, a.id
$$;

revoke execute on function herd_state(date) from public, anon;
grant execute on function herd_state(date) to authenticated;

-- Записи ветжурнала, не привязанные к корове, касаются и молока: их должны видеть все, кто с ним работает.
create policy unmatched_vet_journal on import_issues for select to authenticated
  using (sheet = 'Ветжурнал' and level = 'skipped' and (select private.my_role()) is not null);
