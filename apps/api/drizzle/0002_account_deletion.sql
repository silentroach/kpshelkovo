alter type app.event_kind
add value 'deletion_verified';

alter type app.event_kind
add value 'deletion_requested';

alter type app.event_kind
add value 'deletion_cancelled';

--> statement-breakpoint
alter table app.accounts
add column deletion_requested_at timestamp with time zone;

comment on column app.accounts.deletion_requested_at is 'Время подтверждения действующего запроса на удаление';

--> statement-breakpoint
alter table app.security_events
drop constraint security_events_account_id_accounts_id_fk,
add constraint security_events_account_id_accounts_id_fk foreign key (account_id) references app.accounts (id) on delete cascade;

--> statement-breakpoint
create index idx_accounts_deletion on app.accounts (deletion_requested_at)
where
  deletion_requested_at is not null;

--> statement-breakpoint
create function app.cleanup () returns table (accounts_deleted bigint, events_deleted bigint) language plpgsql security definer
set
  search_path = pg_catalog,
  pg_temp as $$
begin
  -- SECURITY DEFINER позволяет запускать очистку по этим правилам без прямого
  -- доступа к таблицам. Из рабочих ролей право вызова есть только у worker.
  delete from app.accounts
  where deletion_requested_at <= now() - interval '24 hours';
  get diagnostics accounts_deleted = row_count;

  delete from app.security_events
  where occurred_at <= now() - interval '2160 hours';
  get diagnostics events_deleted = row_count;
  return next;
end;
$$;

--> statement-breakpoint
revoke all on function app.cleanup ()
from
  public;

grant usage on schema app to worker;

grant
execute on function app.cleanup () to worker;

grant
update (deletion_requested_at) on app.accounts to api;
