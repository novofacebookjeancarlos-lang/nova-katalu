create schema if not exists legal_private;
revoke all on schema legal_private from public, anon, authenticated;

create table legal_private.signup_terms_receipts (
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null check (version = 'commercial-v1'),
  accepted_at timestamptz not null default statement_timestamp(),
  primary key (user_id, version)
);
alter table legal_private.signup_terms_receipts enable row level security;
revoke all on table legal_private.signup_terms_receipts from public, anon, authenticated;

create function legal_private.record_signup_terms_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into legal_private.signup_terms_receipts (user_id, version)
  values (new.id, 'commercial-v1')
  on conflict (user_id, version) do nothing;
  return new;
end
$$;

revoke all on function legal_private.record_signup_terms_receipt() from public, anon, authenticated;

create trigger record_signup_terms_receipt
after insert on auth.users
for each row when (to_jsonb(new) #>> '{raw_user_meta_data,accepted_terms_version}' = 'commercial-v1')
execute function legal_private.record_signup_terms_receipt();
