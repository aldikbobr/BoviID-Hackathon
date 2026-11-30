-- Паспорт купленного животного: карточка и первое перемещение «поступление» одной операцией.
-- security invoker: действуют обычные права (руководитель и зоотехник).
create function add_animal(
  p_inj text, p_inv int, p_name text, p_sex text, p_breed text, p_birth date, p_arrival date,
  p_origin text, p_origin_number text, p_group text, p_mother_inv int, p_father text
) returns uuid
language plpgsql set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Almaty')::date;
  new_id uuid := gen_random_uuid();
  mother uuid;
  new_inj text := nullif(upper(replace(trim(p_inj), ' ', '')), '');
begin
  if p_inv is null then raise exception 'Укажите инвентарный номер'; end if;
  if coalesce(p_sex not in ('f', 'm'), true) then raise exception 'Укажите пол'; end if;
  if new_inj is not null and new_inj !~ '^KZT[0-9]{9}$' then raise exception 'ИНЖ — это KZT и 9 цифр'; end if;
  if new_inj is not null and exists (select 1 from public.animals where inj = new_inj) then
    raise exception 'Животное с ИНЖ % уже есть', new_inj;
  end if;
  if exists (select 1 from public.animals where inv_no = p_inv and status = 'in_herd') then
    raise exception 'Номер % уже есть у животного в стаде', p_inv;
  end if;
  if p_birth > today or p_arrival > today then raise exception 'Дата не может быть в будущем'; end if;
  if p_arrival < p_birth then raise exception 'Поступление раньше рождения'; end if;
  if not exists (select 1 from public.groups where name = p_group) then raise exception 'Выберите группу'; end if;
  if p_mother_inv is not null then
    select id into mother from public.animals where inv_no = p_mother_inv and sex = 'f' and status = 'in_herd';
    if mother is null then raise exception 'Матери с номером % в стаде нет', p_mother_inv; end if;
  end if;

  insert into public.animals (id, inj, inv_no, name, sex, breed, birth_date, arrival_date, origin, origin_number, group_name, mother_id, father_code)
  values (new_id, new_inj, p_inv, nullif(trim(p_name), ''), p_sex, nullif(trim(p_breed), ''), p_birth, p_arrival,
          nullif(trim(p_origin), ''), nullif(trim(p_origin_number), ''), p_group, mother, nullif(p_father, ''));
  insert into public.movements (animal_id, date, to_group, reason)
  values (new_id, coalesce(p_arrival, today), p_group, 'поступление');
  return new_id;
end $$;

revoke execute on function add_animal(text, int, text, text, text, date, date, text, text, text, int, text) from public, anon;
grant execute on function add_animal(text, int, text, text, text, date, date, text, text, text, int, text) to authenticated;
