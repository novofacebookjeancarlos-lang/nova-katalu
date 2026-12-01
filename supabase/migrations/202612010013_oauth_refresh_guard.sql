-- OAuth providers rotate refresh tokens. Record one irreversible refresh claim
-- before contacting them; never replay an unknown-outcome token exchange.
-- A failed/ambiguous refresh requires reauthorization by the merchant.
alter table public.commerce_connections
  add column refresh_started_at timestamptz;
comment on column public.commerce_connections.refresh_started_at is
  'Guard against duplicate refresh requests after a lost or ambiguous provider response. Clear only after successful atomic credential replacement or a new OAuth authorization.';
