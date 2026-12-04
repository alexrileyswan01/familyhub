-- Live updates for gift swaps. Secret questions and "bought" ticks live in tables that phones can't
-- read directly (on purpose), so live updates can't come from those tables. Instead, any change
-- there touches the swap's row in gift_groups, which every family phone already listens to; the
-- app then refetches what it's allowed to see. The touch reveals only "something changed".

create or replace function private.touch_swap()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update gift_groups set updated_at = now() where id = coalesce(new.group_id, old.group_id);
  return null;
end $$;
revoke all on function private.touch_swap() from public, anon, authenticated;

create trigger swap_questions_touch after insert or update on public.swap_questions
  for each row execute function private.touch_swap();
create trigger gift_bought_touch after update of bought_at on public.gift_assignments
  for each row when (old.bought_at is distinct from new.bought_at) execute function private.touch_swap();
