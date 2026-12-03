alter table public.subscriptions add column cancellation_requested_at timestamptz,
  add column cancellation_confirmed_at timestamptz;
create index subscriptions_cancellation_queue on public.subscriptions(id)
  where cancellation_requested_at is not null and cancellation_confirmed_at is null;

