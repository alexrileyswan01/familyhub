-- Secret questions in a gift swap: a giver asks the person they drew a question ("What size are
-- you?") and that person answers without ever learning who asked. Works in the app and on the
-- match link page. Nobody reads the table directly; only the functions below touch it.

create table public.swap_questions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.gift_groups(id) on delete cascade,
  family_id uuid not null references public.families(id) on delete cascade,
  asker_id uuid not null references public.members(id) on delete cascade,
  receiver_id uuid not null references public.members(id) on delete cascade,
  question text not null check (char_length(question) between 1 and 200),
  answer text check (char_length(answer) <= 300),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index swap_questions_group on public.swap_questions (group_id, receiver_id);
alter table public.swap_questions enable row level security;

-- What one person sees in one swap: questions they asked their match (with answers), and questions
-- people asked them (never who asked). Questions from before a redraw drop out on both sides.
create or replace function private.swap_qa(p_group uuid, p_member uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'asked', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'answer', q.answer) order by q.created_at)
      from swap_questions q
      join gift_assignments a on a.group_id = q.group_id and a.giver_id = q.asker_id and a.receiver_id = q.receiver_id
      where q.group_id = p_group and q.asker_id = p_member), '[]'::jsonb),
    'inbox', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'answer', q.answer) order by q.created_at)
      from swap_questions q
      join gift_assignments a on a.group_id = q.group_id and a.giver_id = q.asker_id and a.receiver_id = q.receiver_id
      where q.group_id = p_group and q.receiver_id = p_member), '[]'::jsonb));
$$;

-- Shared by the app and the link page: ask your current match a question.
create or replace function private.ask(p_group uuid, p_asker uuid, p_question text)
returns uuid language plpgsql security definer set search_path = public as $$
declare a gift_assignments; qid uuid; q text := btrim(p_question);
begin
  if q is null or q = '' then raise exception 'Type a question first'; end if;
  if char_length(q) > 200 then raise exception 'Keep it under 200 characters'; end if;
  select * into a from gift_assignments where group_id = p_group and giver_id = p_asker;
  if not found then raise exception 'Names haven''t been drawn for you yet'; end if;
  if (select count(*) from swap_questions s where s.group_id = p_group and s.asker_id = p_asker and s.answer is null) >= 5 then
    raise exception 'Wait for an answer before asking more (5 at a time)';
  end if;
  insert into swap_questions (group_id, family_id, asker_id, receiver_id, question)
    values (p_group, a.family_id, p_asker, a.receiver_id, q) returning id into qid;
  return qid;
end $$;

-- Shared: answer a question that was asked of you.
create or replace function private.answer(p_question uuid, p_member uuid, p_answer text)
returns boolean language plpgsql security definer set search_path = public as $$
declare t text := btrim(p_answer);
begin
  if char_length(t) > 300 then raise exception 'Keep it under 300 characters'; end if;
  update swap_questions set answer = nullif(t, ''), answered_at = case when nullif(t, '') is null then null else now() end
    where id = p_question and receiver_id = p_member;
  return found;
end $$;

revoke all on function private.swap_qa(uuid, uuid), private.ask(uuid, uuid, text), private.answer(uuid, uuid, text) from public, anon, authenticated;

-- In the app (signed in):
create or replace function public.swap_questions_for(group_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare g gift_groups;
begin
  select * into g from gift_groups gg where gg.id = $1;
  if not found or not private.is_member(g.family_id) then raise exception 'Not your group'; end if;
  return private.swap_qa(g.id, private.my_member_id(g.family_id));
end $$;

create or replace function public.ask_match_question(group_id uuid, question text)
returns uuid language plpgsql security definer set search_path = public as $$
declare g gift_groups;
begin
  select * into g from gift_groups gg where gg.id = $1;
  if not found or not private.is_member(g.family_id) then raise exception 'Not your group'; end if;
  return private.ask(g.id, private.my_member_id(g.family_id), $2);
end $$;

create or replace function public.answer_swap_question(question_id uuid, answer text)
returns boolean language plpgsql security definer set search_path = public as $$
declare fam uuid;
begin
  select q.family_id into fam from swap_questions q where q.id = $1;
  if fam is null or not private.is_member(fam) then return false; end if;
  return private.answer($1, private.my_member_id(fam), $2);
end $$;

-- On the match link page (no sign-in; the token is the permission):
create or replace function public.ask_question_by_link(token text, question text)
returns uuid language plpgsql security definer set search_path = public as $$
declare l match_links;
begin
  select * into l from match_links where match_links.token = $1 and char_length($1) >= 20;
  if not found then raise exception 'This link didn''t work'; end if;
  return private.ask(l.group_id, l.giver_id, $2);
end $$;

create or replace function public.answer_question_by_link(token text, question_id uuid, answer text)
returns boolean language plpgsql security definer set search_path = public as $$
declare l match_links;
begin
  select * into l from match_links where match_links.token = $1 and char_length($1) >= 20;
  if not found then return false; end if;
  return private.answer($2, l.giver_id, $3);
end $$;

-- The link page also gets the questions (asked and received) for that person.
create or replace function public.reveal_match(token text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare l match_links; a gift_assignments; g gift_groups; giver members; receiver members; wishes jsonb;
begin
  if token is null or char_length(token) < 20 then return null; end if;
  select * into l from match_links where match_links.token = reveal_match.token;
  if not found then return null; end if;
  select * into a from gift_assignments where group_id = l.group_id and giver_id = l.giver_id;
  if not found then return null; end if; -- the swap was reset and not drawn again yet
  select * into g from gift_groups where id = l.group_id;
  select * into giver from members where id = l.giver_id;
  select * into receiver from members where id = a.receiver_id;

  select coalesce(jsonb_agg(jsonb_build_object(
      'title', i.title, 'notes', i.notes, 'link', i.link, 'price_min', i.price_min, 'price_max', i.price_max, 'priority', i.priority)
      order by (i.priority = 'high') desc, i.created_at desc), '[]'::jsonb)
    into wishes
    from gift_ideas i
    where i.for_member_id = receiver.id and i.group_id is null;

  update match_links set opened_at = coalesce(opened_at, now()) where match_links.token = reveal_match.token;

  return jsonb_build_object(
    'giver', giver.name,
    'receiver', receiver.name,
    'receiver_emoji', receiver.avatar_emoji,
    'group', g.name,
    'group_emoji', g.emoji,
    'budget', g.budget_cap,
    'date', g.date,
    'bought', a.bought_at is not null,
    'wishlist', wishes)
    || private.swap_qa(g.id, giver.id);
end $$;

revoke execute on function public.swap_questions_for(uuid), public.ask_match_question(uuid, text), public.answer_swap_question(uuid, text) from public, anon;
grant execute on function public.swap_questions_for(uuid), public.ask_match_question(uuid, text), public.answer_swap_question(uuid, text) to authenticated;
revoke execute on function public.ask_question_by_link(text, text), public.answer_question_by_link(text, uuid, text) from public;
grant execute on function public.ask_question_by_link(text, text), public.answer_question_by_link(text, uuid, text) to anon, authenticated;
