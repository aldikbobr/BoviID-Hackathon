-- Цифровой паспорт КРС: модель данных и права ролей.

create table profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('head', 'zoo', 'vet', 'operator')),
  full_name text
);

create table groups (name text primary key);

create table bulls (
  code text primary key,
  name text,
  breed text,
  supplier text,
  country text
);

-- Ключ животного — внутренний id: инвентарные номера на ферме выдаются повторно.
create table animals (
  id uuid primary key default gen_random_uuid(),
  inj text unique,
  inv_no int,
  name text,
  sex text not null check (sex in ('f', 'm')),
  breed text,
  birth_date date,
  mother_id uuid references animals (id),
  father_code text references bulls (code),
  father_raw text,
  origin text,
  origin_number text,
  arrival_date date,
  group_name text references groups (name),
  status text not null default 'in_herd' check (status in ('in_herd', 'sold', 'culled', 'dead', 'left')),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table inseminations (
  id bigint generated always as identity primary key,
  animal_id uuid not null references animals (id),
  date date not null,
  bull_code text references bulls (code),
  bull_raw text,
  sexed boolean not null default false,
  technician text,
  heat_method text,
  usg_date date,
  usg_result text check (usg_result in ('pregnant', 'open')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table calvings (
  id bigint generated always as identity primary key,
  animal_id uuid not null references animals (id),
  date date not null,
  lactation int,
  ease text,
  calf_sex text check (calf_sex in ('f', 'm')),
  calf_weight numeric,
  calf_id uuid references animals (id),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table milk_tests (
  id bigint generated always as identity primary key,
  animal_id uuid not null references animals (id),
  date date not null,
  milk_kg numeric check (milk_kg >= 0),
  fat numeric,
  protein numeric,
  scc int,
  dim int,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table treatments (
  id bigint generated always as identity primary key,
  animal_id uuid not null references animals (id),
  date date not null,
  diagnosis text not null,
  diagnosis_raw text,
  drug text,
  dose text,
  route text,
  course_days int not null default 1,
  milk_wait_days int not null default 0,
  vet text,
  -- «Молоко под запретом»: дата + курс − 1 + ожидание. Формулу подтвердить у ментора.
  milk_blocked_until date generated always as (
    case when milk_wait_days > 0 then date + (greatest(course_days, 1) - 1 + milk_wait_days) end
  ) stored,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table vet_events (
  id bigint generated always as identity primary key,
  animal_id uuid not null references animals (id),
  date date not null,
  kind text not null,
  product text,
  series text,
  result text check (result in ('neg', 'pos')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table movements (
  id bigint generated always as identity primary key,
  animal_id uuid not null references animals (id),
  date date not null,
  from_group text references groups (name),
  to_group text references groups (name),
  reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table exits (
  id bigint generated always as identity primary key,
  animal_id uuid not null references animals (id),
  date date not null,
  kind text not null,
  reason text,
  weight_kg numeric,
  act_no text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- Всё, что не удалось разобрать или вызывает сомнения при переносе.
create table import_issues (
  id bigint generated always as identity primary key,
  sheet text not null,
  row_no int not null,
  level text not null check (level in ('skipped', 'check')),
  problem text not null,
  raw jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- Кто и когда исправил или удалил запись (кто добавил — в created_by).
create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  table_name text not null,
  action text not null,
  old_row jsonb not null
);

create index on animals (inv_no);
create index on animals (group_name) where status = 'in_herd';
create index on animals (mother_id);
create index on inseminations (animal_id, date);
create index on calvings (animal_id, date);
create index on milk_tests (animal_id, date);
create index on treatments (animal_id, date);
create index on treatments (milk_blocked_until) where milk_blocked_until is not null;
create index on vet_events (animal_id, date);
create index on movements (animal_id, date);
create index on exits (animal_id);

create function my_role() returns text
language sql stable set search_path = ''
as $$ select role from public.profiles where user_id = (select auth.uid()) $$;

create function log_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.audit_log (user_id, table_name, action, old_row)
  values (auth.uid(), tg_table_name, tg_op, to_jsonb(old));
  return coalesce(new, old);
end $$;
revoke execute on function log_change() from public, anon, authenticated;

-- Права. Кто читает и кто вносит; удалять может только руководитель.
alter table profiles enable row level security;
create policy own_profile on profiles for select to authenticated using (user_id = (select auth.uid()));

alter table audit_log enable row level security;
create policy head_reads on audit_log for select to authenticated using ((select my_role()) = 'head');

do $$
declare r record;
begin
  for r in select * from (values
    ('groups',        '{head,zoo,vet,operator}', '{head,zoo}'),
    ('bulls',         '{head,zoo,vet,operator}', '{head,zoo}'),
    ('animals',       '{head,zoo,vet,operator}', '{head,zoo}'),
    ('inseminations', '{head,zoo,vet}',          '{head,zoo}'),
    ('calvings',      '{head,zoo,vet,operator}', '{head,zoo,operator}'),
    ('milk_tests',    '{head,zoo,vet,operator}', '{head,operator}'),
    ('treatments',    '{head,zoo,vet,operator}', '{head,vet}'),
    ('vet_events',    '{head,zoo,vet}',          '{head,vet}'),
    ('movements',     '{head,zoo,vet,operator}', '{head,zoo}'),
    ('exits',         '{head,zoo,vet}',          '{head,zoo}'),
    ('import_issues', '{head,zoo}',              '{head}')
  ) as t(tbl, readers, writers)
  loop
    execute format('alter table %I enable row level security', r.tbl);
    execute format('create policy read on %I for select to authenticated using ((select my_role()) = any (%L::text[]))', r.tbl, r.readers);
    execute format('create policy add on %I for insert to authenticated with check ((select my_role()) = any (%L::text[]))', r.tbl, r.writers);
    execute format('create policy edit on %I for update to authenticated using ((select my_role()) = any (%L::text[])) with check ((select my_role()) = any (%L::text[]))', r.tbl, r.writers, r.writers);
    execute format('create policy remove on %I for delete to authenticated using ((select my_role()) = ''head'')', r.tbl);
    execute format('create trigger audit after update or delete on %I for each row execute function log_change()', r.tbl);
  end loop;
end $$;

revoke all on all tables in schema public from anon, authenticated;
grant select on profiles, audit_log to authenticated;
grant select, insert, update, delete on
  groups, bulls, animals, inseminations, calvings, milk_tests, treatments,
  vet_events, movements, exits, import_issues
to authenticated;
