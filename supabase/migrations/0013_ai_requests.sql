-- Per-user usage log for the ai-proxy edge function (supabase/functions/ai-proxy).
-- The function writes one row per assistant request and counts recent rows to rate-limit each person.
-- Only the function (service role) touches this table: RLS is on with no policies, and the app's
-- roles get no privileges, so a signed-in user can't read or edit anyone's usage.
create table public.ai_requests (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create index ai_requests_user_at on public.ai_requests (user_id, at desc);
alter table public.ai_requests enable row level security;
revoke all on public.ai_requests from anon, authenticated;
