-- Отёл и телёнок одной записью: телёнок сразу попадает в реестр (в данных заказчика 316 телят там нет).
-- Оператор не может добавлять животных напрямую, поэтому функция проверяет роль сама и делает всё разом.
create function register_calving(
  p_mother uuid, p_date date, p_lactation int, p_ease text,
  p_calf_sex text, p_calf_weight numeric, p_note text, p_calf_inv int
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  mother public.animals;
  calf uuid;
begin
  if coalesce(private.my_role() not in ('head', 'zoo', 'operator'), true) then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  select * into mother from public.animals where id = p_mother;
  if mother.id is null then raise exception 'Корова не найдена'; end if;
  if mother.sex <> 'f' or mother.status <> 'in_herd' then raise exception 'Отёл записывают только корове, которая в стаде'; end if;
  if p_date is null or p_date > (now() at time zone 'Asia/Almaty')::date then raise exception 'Дата отёла не может быть пустой или в будущем'; end if;
  if p_date < mother.birth_date then raise exception 'Дата раньше рождения коровы'; end if;
  if p_lactation not between 1 and 20 then raise exception 'Номер лактации — от 1 до 20'; end if;
  if p_calf_weight not between 5 and 100 then raise exception 'Вес телёнка — от 5 до 100 кг'; end if;

  if p_calf_inv is null then
    if exists (select 1 from public.calvings where animal_id = p_mother and date = p_date) then
      raise exception 'Отёл этой коровы на эту дату уже записан';
    end if;
  else
    if p_calf_sex is null then raise exception 'Укажите пол телёнка'; end if;
    -- номера на ферме выдают повторно, но двух животных с одним номером в стаде быть не должно
    if exists (select 1 from public.animals where inv_no = p_calf_inv and status = 'in_herd') then
      raise exception 'Номер % уже есть у животного в стаде', p_calf_inv;
    end if;
    insert into public.animals (inv_no, sex, birth_date, mother_id, origin)
    values (p_calf_inv, p_calf_sex, p_date, p_mother, 'собственного воспроизводства')
    returning id into calf;
    insert into public.movements (animal_id, date, to_group, reason)
    select calf, p_date, name, 'рождение' from public.groups where name = 'Профилакторий';
  end if;

  insert into public.calvings (animal_id, date, lactation, ease, calf_sex, calf_weight, calf_id, note)
  values (p_mother, p_date, p_lactation, p_ease, p_calf_sex, p_calf_weight, calf, nullif(trim(p_note), ''));
  return calf;
end $$;

revoke execute on function register_calving(uuid, date, int, text, text, numeric, text, int) from public, anon;
grant execute on function register_calving(uuid, date, int, text, text, numeric, text, int) to authenticated;
