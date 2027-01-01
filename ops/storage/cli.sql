grant connect on database kps to cli;

grant usage on schema app to cli;

grant
select
  (
    id,
    first_name,
    last_name,
    email,
    registered_at,
    deletion_requested_at
  ) on app.accounts to cli;

grant
select
  (id, name) on app.settlements to cli;

grant
select
  on app.ownership_requests,
  app.ownership_decisions to cli;

grant
update (status, decided_at) on app.ownership_requests to cli;

grant insert (request_id, admin_id, action, reason, decided_at) on app.ownership_decisions to cli;
