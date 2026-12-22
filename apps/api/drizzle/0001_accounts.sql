create type "app"."event_kind" as enum('created', 'login', 'logout', 'logout_all');

--> statement-breakpoint
create table "app"."accounts" (
  "id" uuid primary key default uuidv7() not null,
  "yandex_id" text not null,
  "version" integer default 1 not null,
  "first_name" text,
  "last_name" text,
  "email" text,
  "avatar_id" text,
  "registered_at" timestamp with time zone default now() not null,
  "last_login_at" timestamp with time zone default now() not null,
  constraint "accounts_yandex_id_unique" unique ("yandex_id")
);

--> statement-breakpoint
comment on column app.accounts.version is 'Смена версии отзывает все сессии аккаунта';

comment on column app.accounts.email is 'Последний известный основной адрес почты из Яндекса';

comment on column app.accounts.avatar_id is 'Идентификатор аватара в Яндексе';

--> statement-breakpoint
create table "app"."security_events" (
  "id" uuid primary key default uuidv7() not null,
  "account_id" uuid not null,
  "kind" "app"."event_kind" not null,
  "occurred_at" timestamp with time zone default now() not null,
  "ip" "inet" not null,
  "user_agent" varchar(512)
);

--> statement-breakpoint
comment on column app.security_events.ip is 'IP-адрес подключения к API, без учёта заголовков прокси';

comment on column app.security_events.user_agent is 'User-Agent без управляющих символов';

--> statement-breakpoint
alter table "app"."security_events"
add constraint "security_events_account_id_accounts_id_fk" foreign key ("account_id") references "app"."accounts" ("id") on delete no action on update no action;

--> statement-breakpoint
create index "idx_security_events_occurred_at" on "app"."security_events" using btree ("occurred_at");

create index "idx_security_events_account_id" on "app"."security_events" using btree ("account_id");

--> statement-breakpoint
grant
select
  on app.accounts to api;

grant insert (
  yandex_id,
  first_name,
  last_name,
  email,
  avatar_id
) on app.accounts to api;

grant
update (
  version,
  first_name,
  last_name,
  email,
  avatar_id,
  last_login_at
) on app.accounts to api;

grant insert (account_id, kind, ip, user_agent) on app.security_events to api;
