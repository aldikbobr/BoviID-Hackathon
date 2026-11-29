-- 1. Неизвестный срок ожидания по молоку — это «неизвестно», а не ноль («можно сдавать»).
alter table treatments alter column milk_wait_days drop default;
alter table treatments alter column milk_wait_days drop not null;

-- 2. Выбытие: акт и статус животного меняются вместе, чтобы не расходились.
--    Ветврач может записать только гибель.
create function record_exit(p_animal uuid, p_date date, p_kind text, p_reason text, p_weight numeric, p_act text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  my text := private.my_role();
  a public.animals;
begin
  if coalesce(my not in ('head', 'zoo', 'vet'), true) or (my = 'vet' and p_kind is distinct from 'гибель') then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if coalesce(p_kind not in ('продажа', 'продажа на племя', 'выбраковка (продажа)', 'вынужденная выбраковка', 'гибель'), true) then
    raise exception 'Неизвестный вид выбытия';
  end if;
  select * into a from public.animals where id = p_animal for update;
  if a.id is null or a.status <> 'in_herd' then raise exception 'Животное не числится в стаде'; end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Almaty')::date then raise exception 'Дата не может быть пустой или в будущем'; end if;
  if p_date < a.birth_date then raise exception 'Дата раньше рождения животного'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Укажите причину'; end if;
  if p_weight not between 1 and 1500 then raise exception 'Живой вес — от 1 до 1500 кг'; end if;

  insert into public.exits (animal_id, date, kind, reason, weight_kg, act_no)
  values (p_animal, p_date, p_kind, trim(p_reason), p_weight, nullif(trim(p_act), ''));
  update public.animals
  set status = case when p_kind = 'гибель' then 'dead' when p_kind like '%выбраковка%' then 'culled' else 'sold' end
  where id = p_animal;
end $$;

-- 3. Перевод в госпиталь: его может записать и ветврач.
create function to_hospital(p_animal uuid, p_date date, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  a public.animals;
  now_group text;
begin
  if coalesce(private.my_role() not in ('head', 'zoo', 'vet'), true) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  select * into a from public.animals where id = p_animal;
  if a.id is null or a.status <> 'in_herd' then raise exception 'Животное не числится в стаде'; end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Almaty')::date then raise exception 'Дата не может быть пустой или в будущем'; end if;
  if p_date < a.birth_date then raise exception 'Дата раньше рождения животного'; end if;
  if p_date < (select max(date) from public.movements where animal_id = p_animal) then
    raise exception 'Уже есть более позднее перемещение';
  end if;
  select current_group into now_group from public.animal_cards where id = p_animal;
  if now_group = 'Госпиталь' then raise exception 'Животное уже в госпитале'; end if;

  insert into public.groups (name) values ('Госпиталь') on conflict do nothing;
  insert into public.movements (animal_id, date, from_group, to_group, reason)
  values (p_animal, p_date, now_group, 'Госпиталь', coalesce(nullif(trim(p_reason), ''), 'лечение'));
end $$;

revoke execute on function record_exit(uuid, date, text, text, numeric, text) from public, anon;
revoke execute on function to_hospital(uuid, date, text) from public, anon;
grant execute on function record_exit(uuid, date, text, text, numeric, text) to authenticated;
grant execute on function to_hospital(uuid, date, text) to authenticated;
