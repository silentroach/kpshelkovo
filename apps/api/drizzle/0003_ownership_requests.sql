create table app.settlements (
  id uuid primary key default uuidv7() not null,
  name text not null,
  is_active boolean default true not null,
  constraint settlements_name_unique unique (name)
);

--> statement-breakpoint
comment on column app.settlements.is_active is 'Можно ли подавать новые заявки в этом посёлке';

--> statement-breakpoint
insert into
  app.settlements (id, name)
values
  ('01a2a874-c8f9-70a5-a767-e5f60ea86343', 'Шелково'),
  (
    '01a2a8a8-6f7c-7a55-b12d-efe601e0d8b2',
    'Бекетово Парк'
  ),
  (
    '01a2a8a8-6f7d-7313-9d1f-8957e6cf4582',
    'Вайт Парк'
  ),
  (
    '01a2a8a8-6f7d-7a3f-b11c-4aab269439c8',
    'Грин Парк'
  ),
  (
    '01a2a8a8-6f7d-74c5-9e36-fb4a0fb856bf',
    'Грин Ривер'
  ),
  (
    '01a2a8a8-6f7d-759c-bac1-2a882a41553b',
    'Грин Форест'
  ),
  ('01a2a8a8-6f7d-7164-bdac-a525d5322146', 'Гринвуд'),
  (
    '01a2a8a8-6f7d-7575-aa07-b72c08ad7121',
    'Панорама Ривер'
  ),
  (
    '01a2a8a8-6f7d-7202-9da1-3a9d4a8e4611',
    'Ривер (Парк и Вуд)'
  );

--> statement-breakpoint
create type app.ownership_request_status as enum('pending', 'confirmed', 'rejected', 'revoked');

--> statement-breakpoint
create table app.ownership_requests (
  id uuid primary key default uuidv7() not null,
  number text not null,
  account_id uuid not null,
  settlement_id uuid not null,
  code text,
  cadastral_number text,
  created_at timestamp with time zone default clock_timestamp() not null,
  status app.ownership_request_status default 'pending' not null,
  decided_at timestamp with time zone,
  closed_at timestamp with time zone,
  expired_at timestamp with time zone,
  constraint ownership_requests_account_id_accounts_id_fk foreign key (account_id) references app.accounts (id) on delete cascade,
  constraint ownership_requests_settlement_id_settlements_id_fk foreign key (settlement_id) references app.settlements (id),
  constraint ownership_requests_number_unique unique (number)
);

--> statement-breakpoint
comment on column app.ownership_requests.number is 'Номер для связи с администратором без разделительного дефиса';

comment on column app.ownership_requests.code is 'Основной код позиции генплана Шелково на момент подачи';

comment on column app.ownership_requests.cadastral_number is 'Кадастровый номер одного участка Шелково на момент подачи';

comment on column app.ownership_requests.decided_at is 'Время последнего решения администратора';

comment on column app.ownership_requests.closed_at is 'Когда пользователь отменил заявку или снял привязку, сохранив прежний статус';

comment on column app.ownership_requests.expired_at is 'Когда очистка скрыла отказ или отзыв и разрешила повторную подачу';

--> statement-breakpoint
create index idx_ownership_requests_account_id on app.ownership_requests (account_id);

create index idx_ownership_requests_expiry on app.ownership_requests (decided_at)
where
  closed_at is null
  and expired_at is null
  and status in ('rejected', 'revoked');

create unique index idx_ownership_requests_active_parcel on app.ownership_requests (account_id, cadastral_number)
where
  closed_at is null
  and status in ('pending', 'confirmed')
  and cadastral_number is not null;

create unique index idx_ownership_requests_active_settlement on app.ownership_requests (account_id, settlement_id)
where
  closed_at is null
  and status in ('pending', 'confirmed')
  and cadastral_number is null;

--> statement-breakpoint
grant
select
  on app.settlements,
  app.ownership_requests to api;

grant insert (
  number,
  account_id,
  settlement_id,
  code,
  cadastral_number
) on app.ownership_requests to api;

grant
update (closed_at) on app.ownership_requests to api;

--> statement-breakpoint
create or replace function app.cleanup () returns table (accounts_deleted bigint, events_deleted bigint) language plpgsql security definer
set
  search_path = pg_catalog,
  pg_temp as $$
begin
  delete from app.accounts
  where deletion_requested_at <= now() - interval '24 hours';
  get diagnostics accounts_deleted = row_count;

  delete from app.security_events
  where occurred_at <= now() - interval '2160 hours';
  get diagnostics events_deleted = row_count;

  update app.ownership_requests
  set expired_at = now()
  where closed_at is null
    and expired_at is null
    and status in ('rejected', 'revoked')
    and decided_at <= now() - interval '720 hours';

  return next;
end;
$$;
