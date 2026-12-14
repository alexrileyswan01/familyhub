-- Gift Exchange for any occasion (holidays, New Year’s, Secret Santa, birthdays, baby showers, office parties...).
-- Optional free-text occasion for a gift group, e.g. "Birthday", "New Year’s" or "Secret Santa". The app shows it
-- on the gift exchange screen; when it's empty the screen just says "Gift Exchange".
--
-- Numbering: 0018 (kids/guests edit own items) is already on main. Apply 0019 after 0018.
-- The app update that reads/writes this column needs 0019 applied first.

alter table public.gift_groups add column if not exists occasion_label text;

alter table public.gift_groups drop constraint if exists gift_groups_occasion_label_len;
alter table public.gift_groups add constraint gift_groups_occasion_label_len
  check (occasion_label is null or char_length(occasion_label) <= 40);

comment on column public.gift_groups.occasion_label is
  'Optional occasion for a gift exchange, e.g. Holiday, New Year’s, Secret Santa, Birthday. Null = plain Gift Exchange.';

-- No new policies: the existing gift_groups policies apply to every column
-- (family reads; members create; only the creator or an admin can edit).
