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
comment on column app.accounts.id is 'Внутренний идентификатор аккаунта';

--> statement-breakpoint
comment on column app.accounts.yandex_id is 'Идентификатор пользователя в Яндексе';

--> statement-breakpoint
comment on column app.accounts.version is 'Версия сессий для выхода на всех устройствах';

--> statement-breakpoint
comment on column app.accounts.first_name is 'Имя в профиле';

--> statement-breakpoint
comment on column app.accounts.last_name is 'Фамилия в профиле';

--> statement-breakpoint
comment on column app.accounts.email is 'Последний известный основной адрес почты из Яндекса';

--> statement-breakpoint
comment on column app.accounts.avatar_id is 'Идентификатор аватара в Яндексе';

--> statement-breakpoint
comment on column app.accounts.registered_at is 'Время регистрации на сайте';

--> statement-breakpoint
comment on column app.accounts.last_login_at is 'Время последнего успешного входа';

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
comment on column app.security_events.id is 'Идентификатор события безопасности';

--> statement-breakpoint
comment on column app.security_events.account_id is 'Аккаунт, к которому относится событие';

--> statement-breakpoint
comment on column app.security_events.kind is 'Тип события: регистрация, вход или выход';

--> statement-breakpoint
comment on column app.security_events.occurred_at is 'Время события';

--> statement-breakpoint
comment on column app.security_events.ip is 'IP-адрес подключения к API';

--> statement-breakpoint
comment on column app.security_events.user_agent is 'Заголовок User-Agent клиента';

--> statement-breakpoint
alter table "app"."security_events"
add constraint "security_events_account_id_accounts_id_fk" foreign key ("account_id") references "app"."accounts" ("id") on delete no action on update no action;

--> statement-breakpoint
create index "idx_security_events_occurred_at" on "app"."security_events" using btree ("occurred_at");

--> statement-breakpoint
create index "idx_security_events_account_id" on "app"."security_events" using btree ("account_id");

--> statement-breakpoint
grant
select
  on app.accounts to api;

--> statement-breakpoint
grant insert (
  yandex_id,
  first_name,
  last_name,
  email,
  avatar_id
) on app.accounts to api;

--> statement-breakpoint
grant
update (
  version,
  first_name,
  last_name,
  email,
  avatar_id,
  last_login_at
) on app.accounts to api;

--> statement-breakpoint
grant insert (account_id, kind, ip, user_agent) on app.security_events to api;
