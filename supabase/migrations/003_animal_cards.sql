-- Животное вместе с текущей группой: берётся из последнего перемещения, а не из реестра
-- (в данных заказчика они расходятся). security_invoker: действуют права того, кто спрашивает.
create view animal_cards with (security_invoker = true) as
select a.*,
  case when a.status = 'in_herd' then coalesce(m.to_group, a.group_name) end as current_group
from animals a
left join lateral (
  select to_group from movements where animal_id = a.id order by date desc, id desc limit 1
) m on true;

revoke all on animal_cards from anon, authenticated;
grant select on animal_cards to authenticated;
