create type app.ownership_decision_action as enum('approve', 'reject', 'reconsider');

--> statement-breakpoint
create table app.ownership_decisions (
  id uuid primary key default uuidv7() not null,
  request_id uuid not null,
  admin_id uuid,
  action app.ownership_decision_action not null,
  reason text not null,
  decided_at timestamp with time zone not null,
  constraint ownership_decisions_request_id_ownership_requests_id_fk foreign key (request_id) references app.ownership_requests (id) on delete cascade,
  constraint ownership_decisions_admin_id_accounts_id_fk foreign key (admin_id) references app.accounts (id) on delete set null
);

--> statement-breakpoint
comment on column app.ownership_decisions.admin_id is 'Аккаунт автора решения до окончательного удаления его профиля';

comment on column app.ownership_decisions.action is 'Одобрение, отказ или подтверждение после пересмотра';

comment on column app.ownership_decisions.reason is 'Обоснование для администратора без документов и переписки';

--> statement-breakpoint
create index idx_ownership_decisions_request on app.ownership_decisions (request_id, decided_at);

create index idx_ownership_decisions_admin on app.ownership_decisions (admin_id);
