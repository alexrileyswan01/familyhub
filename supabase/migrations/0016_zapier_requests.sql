-- Per-user usage log for the zapier-relay edge function (supabase/functions/zapier-relay).
-- The function writes one row per relayed event and counts recent rows to rate-limit each person.
-- Only the function (service role) touches this table: RLS is on with no policies, and the app's
-- roles get no privileges, so a signed-in user can't read or edit anyone's usage.
create table public.zapier_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null,
  at timestamptz not null default now()
);
create index zapier_requests_user_at on public.zapier_requests (user_id, at desc);
alter table public.zapier_requests enable row level security;
revoke all on public.zapier_requests from anon, authenticated;
