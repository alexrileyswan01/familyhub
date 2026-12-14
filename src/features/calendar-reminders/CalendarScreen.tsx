import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AvatarStack, Button, Card, Chip, ChipRow, EmptyState, Field, Glass, IconButton, Screen, SectionHeader, Sheet } from '@/components/ui';
import { toast, undoToast } from '@/components/Toast';
import { syncEventToDevice, removeEventFromDevice } from '@/services/calendarService';
import { haptics } from '@/services/haptics';
import { dispatchZap, isZapConfigured } from '@/services/zapierService';
import { useAppStore, useCanChangeItem, useCanToggleReminder, useCurrentUser, useFamilyMembers } from '@/store/appStore';
import { NOT_YOURS_MESSAGE } from '@/services/editRights';
import { colors, fonts, radius, spacing, tabular, type } from '@/theme';
import type { EventKind, FamilyEvent, ReminderItem } from '@/types/models';
import { AgendaItem, buildAgenda, kindStyle, relativeDay } from './agenda';
import { ReminderEditor } from './ReminderRow';
import { TodayCards } from './TodayCards';
import { WhenPicker } from './WhenPicker';

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Monday-first week that holds `d` (the Merrily board's week strip runs M → S). */
const weekOf = (d: Date) => {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
};

/**
 * Today (Merrily board): title + date with a round +, a week strip, the day's plans as cards with
 * time and people, and a to-do card with checkboxes. The month grid, highlight cards and the
 * upcoming list are all still here, below (the calendar button swaps the week strip for the month).
 */
export default function CalendarScreen() {
  const members = useFamilyMembers();
  const me = useCurrentUser();
  const events = useAppStore((s) => s.events);
  const groups = useAppStore((s) => s.groups);
  const reminders = useAppStore((s) => s.reminders);
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const [selected, setSelected] = useState(new Date());
  const [editing, setEditing] = useState<Partial<FamilyEvent> | null>(null);
  const [showMonth, setShowMonth] = useState(false);
  const [todoEditing, setTodoEditing] = useState<Partial<ReminderItem> | null>(null);
  const [justDone, setJustDone] = useState<Set<string>>(new Set()); // ticked this visit: stay visible, struck through

  const all = useMemo(() => {
    // From the earlier of last month and the selected week, so the week strip's dots are right across month edges.
    const wk = weekOf(selected)[0];
    const m = new Date(month.getFullYear(), month.getMonth() - 1, 1);
    return buildAgenda(events, members, wk < m ? wk : m, 120, groups);
  }, [events, members, month, groups, selected]);

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array(first.getDay()).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1))];
  }, [month]);

  const dayEvents = all.filter((e) => sameDay(new Date(e.start), selected));
  const [allHolidays, setAllHolidays] = useState(false);
  const ahead = all.filter((e) => new Date(e.start) >= new Date(new Date().setHours(0, 0, 0, 0)));
  // The family's own plans first in mind: holidays only fill in (the next two), unless asked for all of them.
  const upcoming = (() => {
    let h = 0;
    return ahead.filter((e) => e.kind !== 'holiday' || allHolidays || ++h <= 2).slice(0, allHolidays ? 30 : 8);
  })();
  const moreHolidays = !allHolidays && ahead.filter((e) => e.kind === 'holiday').length > 2;
  const selRel = relativeDay(selected.toISOString());
  const selDate = selected.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const dayTitle = selRel === 'Today' ? 'Today' : selRel === 'Tomorrow' ? `Tomorrow · ${selDate}` : selDate;
  const longDate = selected.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

  // Open to-dos I can see (shared, or mine), soonest first; ones ticked just now stay put so they can be unticked.
  const todos = reminders
    .filter((r) => (r.shared || r.createdBy === me?.id) && (!r.completed || justDone.has(r.id)))
    .sort((a, b) => (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999'))
    .slice(0, 4);

  const openNew = () => {
    const d = new Date(selected); d.setHours(17, 0, 0, 0);
    setEditing({ start: d.toISOString(), kind: 'event', allDay: false, assignedMemberIds: [] });
  };
  const pick = (d: Date) => { haptics.select(); setSelected(d); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); };
  const shiftWeek = (n: number) => pick(new Date(selected.getFullYear(), selected.getMonth(), selected.getDate() + n * 7));
  // Links from Home and the + drawer: ?date= jumps to a day, ?new=1 opens a new event (optionally on that day, with a title).
  const { new: newParam, date: dateParam, title: titleParam } = useLocalSearchParams<{ new?: string; date?: string; title?: string }>();
  const router = useRouter();
  useEffect(() => {
    if (!newParam && !dateParam) return;
    const day = dateParam ? new Date(dateParam) : selected;
    if (dateParam) { setSelected(day); setMonth(new Date(day.getFullYear(), day.getMonth(), 1)); }
    if (newParam) {
      const d = new Date(day); d.setHours(17, 0, 0, 0);
      setEditing({ start: d.toISOString(), kind: 'event', allDay: false, assignedMemberIds: [], title: titleParam || undefined });
    }
    router.setParams({ new: undefined, date: undefined, title: undefined });
  }, [newParam, dateParam]);

  const openEvent = (e: AgendaItem) => (e.href ? router.push(e.href as never) : !e.virtual && setEditing(e));

  return (
    <Screen title="Today" subtitle={longDate} right={
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <RoundButton icon={showMonth ? 'calendar' : 'calendar-outline'} label={showMonth ? 'Show the week' : 'Show the whole month'} onPress={() => setShowMonth(!showMonth)} />
        <RoundButton icon="add" label="Add event" onPress={openNew} />
      </View>
    }>
      {showMonth ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm }}>
            <IconButton icon="chevron-back" label="Previous month" onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} />
            <Text style={[type.h2, { flex: 1, textAlign: 'center' }]}>{month.toLocaleDateString([], { month: 'long', year: 'numeric' })}</Text>
            <IconButton icon="chevron-forward" label="Next month" onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} />
          </View>
          <View style={{ flexDirection: 'row' }}>
            {WEEK.map((d, i) => <Text key={i} style={[type.small, { flex: 1, textAlign: 'center', fontFamily: fonts.semibold }]}>{d}</Text>)}
          </View>
          {/* One row per week, each day flex: 1. (Percent widths wrap early on Android, which dropped Saturday.) */}
          {Array.from({ length: Math.ceil(cells.length / 7) }, (_, w) => cells.slice(w * 7, w * 7 + 7)).map((week, w) => (
          <View key={w} style={{ flexDirection: 'row', marginTop: w ? 0 : spacing.xs }}>
            {[...week, ...Array(7 - week.length).fill(null)].map((d, i) => {
              if (!d) return <View key={`b${w}-${i}`} style={{ flex: 1, aspectRatio: 1 }} />;
              const evts = all.filter((e) => sameDay(new Date(e.start), d));
              const isSel = sameDay(d, selected);
              const isToday = sameDay(d, new Date());
              return (
                <Pressable key={d.toISOString()} onPress={() => { haptics.select(); setSelected(d); }}
                  accessibilityRole="button" accessibilityLabel={`${d.toDateString()}, ${evts.length} events`}
                  style={{ flex: 1, aspectRatio: 1, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: isSel ? colors.accent : isToday ? colors.surfaceAlt : 'transparent' }}>
                    <Text style={[tabular, { fontFamily: isToday || isSel ? fonts.bodyBold : fonts.body, fontSize: 15, color: isSel ? colors.onAccent : colors.text }]}>{d.getDate()}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 2, height: 6 }}>
                    {evts.slice(0, 3).map((e) => <View key={e.id} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: kindStyle[e.kind].color }} />)}
                  </View>
                </Pressable>
              );
            })}
          </View>
          ))}
        </Card>
      ) : (
        <WeekStrip selected={selected} all={all} onPick={pick} onShift={shiftWeek} />
      )}

      <SectionHeader title={dayTitle} action="+ Add" onAction={openNew} />
      {dayEvents.length === 0
        ? <Text style={[type.small, { marginBottom: spacing.md }]}>Nothing planned. A free day! ☕</Text>
        : dayEvents.map((e, i) => <EventCard key={e.id} event={e} index={i} onPress={() => openEvent(e)} />)}

      <SectionHeader title="To-dos" action="See all" onAction={() => router.push('/reminders')} />
      <TodoCard todos={todos} onToggle={(id) => setJustDone((s) => new Set(s).add(id))} onEdit={(r) => setTodoEditing(r)} onAdd={() => setTodoEditing({})} />

      <SectionHeader title="Highlights" />
      <TodayCards heading={false} />

      <SectionHeader title="Upcoming" />
      {upcoming.length === 0
        ? <EmptyState emoji="🗓️" title="Your calendar is wide open" body="Add a birthday, holiday dinner or soccer game." actionLabel="Add event" onAction={openNew} />
        : upcoming.map((e, i) => <EventCard key={e.id} event={e} index={i} showDate onPress={() => openEvent(e)} />)}
      {(moreHolidays || allHolidays) && (
        <Button small variant="ghost" label={allHolidays ? 'Show fewer holidays' : 'Show all holidays'} icon={allHolidays ? 'chevron-up' : 'chevron-down'}
          onPress={() => { haptics.select(); setAllHolidays(!allHolidays); }} style={{ alignSelf: 'center' }} />
      )}

      {editing && <EventEditor initial={editing} onClose={() => setEditing(null)} />}
      {todoEditing && <ReminderEditor visible initial={todoEditing.id ? todoEditing : undefined} onClose={() => setTodoEditing(null)} />}
    </Screen>
  );
}

/** 44pt glass circle in the header (the board's round +). */
function RoundButton({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={() => { haptics.tap(); onPress(); }} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
      <Glass rounded={22} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={20} color={colors.text} />
      </Glass>
    </Pressable>
  );
}

/** Seven days, Monday first; the picked day sits on the dark accent pill. Dots show there's something on. */
function WeekStrip({ selected, all, onPick, onShift }: { selected: Date; all: AgendaItem[]; onPick: (d: Date) => void; onShift: (n: number) => void }) {
  const days = weekOf(selected);
  const today = new Date();
  const label = `${days[0].toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${days[6].toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
  return (
    <View style={{ marginBottom: spacing.xs }}>
      <Glass rounded={radius.md} style={{ flexDirection: 'row', padding: 6, gap: 4 }}>
        {days.map((d) => {
          const on = sameDay(d, selected);
          const isToday = sameDay(d, today);
          const first = all.find((e) => sameDay(new Date(e.start), d));
          const n = all.filter((e) => sameDay(new Date(e.start), d)).length;
          return (
            <Pressable key={d.toISOString()} onPress={() => onPick(d)} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}${isToday ? ', today' : ''}, ${n} ${n === 1 ? 'plan' : 'plans'}`}
              style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 8, borderRadius: 16, borderCurve: 'continuous', backgroundColor: on ? colors.accent : 'transparent' }}>
              <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fonts.body, fontSize: 11, lineHeight: 18, color: on ? colors.onAccent : colors.textMuted }}>
                {WEEK[d.getDay()]}
              </Text>
              <Text maxFontSizeMultiplier={1.2} style={[tabular, { fontFamily: fonts.bodyBold, fontSize: 16, lineHeight: 20, color: on ? colors.onAccent : isToday ? colors.primaryDark : colors.text }]}>
                {d.getDate()}
              </Text>
              <View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 2,
                backgroundColor: on ? colors.onAccent : first ? kindStyle[first.kind].color : colors.border }} />
            </Pressable>
          );
        })}
      </Glass>
      {/* earlier / later weeks, quietly under the strip */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
        <Pressable onPress={() => onShift(-1)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Previous week" style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Ionicons name="chevron-back" size={14} color={colors.textMuted} />
          <Text style={[type.small, { fontFamily: fonts.semibold }]}>Last week</Text>
        </Pressable>
        <Text style={type.small}>{label}</Text>
        <Pressable onPress={() => onShift(1)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Next week" style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <Text style={[type.small, { fontFamily: fonts.semibold }]}>Next week</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}

/** One glass card of to-dos with square checkboxes; tap the box to tick, the words to edit. */
function TodoCard({ todos, onToggle, onEdit, onAdd }: { todos: ReminderItem[]; onToggle: (id: string) => void; onEdit: (r: ReminderItem) => void; onAdd: () => void }) {
  const toggle = useAppStore((s) => s.toggleReminder);
  const users = useAppStore((s) => s.users);
  const canToggle = useCanToggleReminder();
  if (todos.length === 0) {
    return (
      <Card onPress={onAdd} style={{ paddingVertical: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Ionicons name="checkmark-done-outline" size={22} color={colors.sage} />
          <View style={{ flex: 1 }}>
            <Text style={[type.label, { fontSize: 15 }]}>All caught up</Text>
            <Text style={type.small}>Tap to add a to-do for the family</Text>
          </View>
          <Ionicons name="add" size={20} color={colors.primaryDark} />
        </View>
      </Card>
    );
  }
  return (
    <Glass rounded={radius.md} style={{ paddingHorizontal: spacing.lg, paddingVertical: 4, marginBottom: spacing.md }}>
      {todos.map((r, i) => {
        const done = r.completed;
        const who = r.assignedMemberId ? users[r.assignedMemberId]?.name?.replace(/^(Grandma|Grandpa)\s+/, '') : undefined;
        const overdue = !done && r.dueAt && new Date(r.dueAt) < new Date();
        const when = r.dueAt ? `${relativeDay(r.dueAt)} · ${timeOf(r.dueAt)}` : 'No due date';
        const sub = [when, r.recurrence !== 'none' ? `repeats ${r.recurrence}` : '', who, r.shared ? '' : '🔒 personal'].filter(Boolean).join(' · ');
        return (
          <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10,
            borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
            <Pressable onPress={() => { if (!canToggle(r)) return toast(NOT_YOURS_MESSAGE, 'info'); done ? haptics.tap() : haptics.success(); onToggle(r.id); toggle(r.id); }} hitSlop={11}
              accessibilityRole="checkbox" accessibilityState={{ checked: done, disabled: !canToggle(r) }} accessibilityLabel={r.title}
              style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
                borderColor: done ? colors.sage : colors.textMuted, backgroundColor: done ? colors.sage : 'transparent' }}>
              {done && <Ionicons name="checkmark" size={18} color={colors.white} />}
            </Pressable>
            <Pressable style={{ flex: 1 }} onPress={() => onEdit(r)} accessibilityRole="button" accessibilityHint="Edit this to-do">
              <Text textBreakStrategy="simple" numberOfLines={2}
                style={{ fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 20, color: done ? colors.textMuted : colors.text, textDecorationLine: done ? 'line-through' : 'none' }}>
                {r.title}
              </Text>
              <Text textBreakStrategy="simple" numberOfLines={1} style={[type.small, { lineHeight: 18 }, overdue ? { color: colors.danger } : null]}>{sub}</Text>
            </Pressable>
          </View>
        );
      })}
    </Glass>
  );
}

/** Event card (board): soft tile with its icon, time in coral, title, a detail line, and who's going. */
function EventCard({ event, index, onPress, showDate }: { event: AgendaItem; index: number; onPress: () => void; showDate?: boolean }) {
  const members = useFamilyMembers();
  const k = kindStyle[event.kind];
  const rel = relativeDay(event.start);
  const day = rel === 'Today' || rel === 'Tomorrow' ? rel : new Date(event.start).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const time = event.allDay ? 'All day' : timeOf(event.start);
  const when = showDate ? [day, event.allDay && event.virtual ? '' : time].filter(Boolean).join(' · ') : time;
  const detail = [
    event.notes?.split('\n')[0],
    event.virtual ? (event.kind === 'holiday' ? 'Holiday' : event.href ? 'Gift exchange' : 'From their profile') : '',
    event.deviceCalendarEventId ? '📱 synced' : '',
  ].filter(Boolean).join(' · ');
  // Plans alternate lavender / peach tiles like the board; birthdays, holidays and gift days are peach.
  const tile = event.kind === 'event' ? (index % 2 ? colors.sun : colors.sky) : colors.sun;
  return (
    <Card index={index} onPress={onPress} style={{ paddingVertical: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, borderCurve: 'continuous', backgroundColor: tile, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 21 }}>{event.emoji ?? k.emoji}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text textBreakStrategy="simple" numberOfLines={1} style={[tabular, { fontFamily: fonts.bodyBold, fontSize: 12, lineHeight: 18, color: colors.primaryDark }]}>{when}</Text>
          <Text textBreakStrategy="simple" numberOfLines={2} style={{ fontFamily: fonts.bodyBold, fontSize: 15, lineHeight: 20, color: colors.text }}>{event.title}</Text>
          {detail ? <Text textBreakStrategy="simple" numberOfLines={1} style={[type.small, { lineHeight: 18 }]}>{detail}</Text> : null}
        </View>
        <AvatarStack users={members.filter((m) => event.assignedMemberIds.includes(m.id))} size={26} />
      </View>
    </Card>
  );
}


const KINDS: EventKind[] = ['event', 'birthday', 'holiday', 'gift-deadline'];

function EventEditor({ initial, onClose }: { initial: Partial<FamilyEvent>; onClose: () => void }) {
  const members = useFamilyMembers();
  const { addEvent, updateEvent, deleteEvent, restoreEvent, family } = useAppStore();
  // Kids and guests can look at events others added, but not change or delete them.
  const canChange = useCanChangeItem();
  const readOnly = Boolean(initial.id) && !canChange(initial);
  const [title, setTitle] = useState(initial.title ?? '');
  const [kind, setKind] = useState<EventKind>(initial.kind ?? 'event');
  const [start, setStart] = useState(new Date(initial.start ?? Date.now()));
  const [allDay, setAllDay] = useState(initial.allDay ?? false);
  const [assigned, setAssigned] = useState<string[]>(initial.assignedMemberIds ?? []);
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [syncDevice, setSyncDevice] = useState(Boolean(initial.deviceCalendarEventId));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!title.trim()) return toast('What should we call this event?', 'warn');
    setBusy(true);
    const data = { title: title.trim(), kind, start: start.toISOString(), allDay, assignedMemberIds: assigned, notes: notes || undefined };
    const saved: FamilyEvent = initial.id ? { ...(initial as FamilyEvent), ...data } : addEvent(data);
    if (initial.id) updateEvent(initial.id, data);

    if (syncDevice) {
      const r = await syncEventToDevice(saved);
      if (r.ok) updateEvent(saved.id, { deviceCalendarEventId: r.deviceEventId });
      else toast(r.reason === 'denied' ? 'Saved in Merrily. Allow calendar access in Settings to copy it to your phone.' : 'Saved in Merrily (phone calendar isn’t available here).', 'info');
    } else if (initial.deviceCalendarEventId) {
      await removeEventFromDevice(initial.deviceCalendarEventId);
      updateEvent(saved.id, { deviceCalendarEventId: undefined });
    }
    if (isZapConfigured('event.sync')) dispatchZap({ type: 'event.sync', event: saved, familyName: family?.name ?? '' });
    setBusy(false);
    haptics.success();
    toast('Event saved! 📅', 'success');
    onClose();
  };

  return (
    <Sheet visible onClose={onClose} title={!initial.id ? 'New event' : readOnly ? 'Event' : 'Edit event'}>
      {readOnly && <Text style={[type.small, { marginBottom: spacing.md }]}>{NOT_YOURS_MESSAGE} You can still see the details.</Text>}
      <View pointerEvents={readOnly ? 'none' : 'auto'} accessibilityElementsHidden={false} style={{ opacity: readOnly ? 0.7 : 1 }}>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="Holiday dinner at Grandma’s" editable={!readOnly} />
      <ChipRow>{KINDS.map((k) => <Chip key={k} label={`${kindStyle[k].emoji} ${kindStyle[k].label}`} selected={kind === k} color={kindStyle[k].color} onPress={() => { setKind(k); if (k !== 'event') setAllDay(true); }} />)}</ChipRow>
      <WhenPicker value={start} onChange={setStart} allDay={allDay} onAllDayChange={setAllDay} />
      <Text style={[type.label, { marginBottom: 6 }]}>Who’s involved?</Text>
      <ChipRow>
        <Chip label="Everyone" selected={assigned.length === members.length} onPress={() => setAssigned(assigned.length === members.length ? [] : members.map((m) => m.id))} />
        {members.map((m) => <Chip key={m.id} label={`${m.avatarEmoji} ${m.name}`} selected={assigned.includes(m.id)}
          onPress={() => setAssigned(assigned.includes(m.id) ? assigned.filter((x) => x !== m.id) : [...assigned, m.id])} />)}
      </ChipRow>
      <Field label="Notes (optional)" value={notes} onChangeText={setNotes} multiline placeholder="Bring the flan!" />
      <View style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md }}>
        <Chip label={syncDevice ? '📱 Also on my phone’s calendar ✓' : '📱 Also add to my phone’s calendar'} selected={syncDevice} onPress={() => setSyncDevice(!syncDevice)} color={colors.sage} />
      </View>
      </View>
      {!readOnly && <Button label="Save event" onPress={save} loading={busy} />}
      {initial.id && !readOnly && <Button label="Delete event" variant="danger" style={{ marginTop: spacing.sm }}
        onPress={() => {
          const removed = useAppStore.getState().events.find((e) => e.id === initial.id);
          removeEventFromDevice(initial.deviceCalendarEventId); deleteEvent(initial.id!); onClose();
          if (removed) undoToast('Event deleted', async () => {
            restoreEvent({ ...removed, deviceCalendarEventId: undefined });
            if (removed.deviceCalendarEventId) { // it was on the phone calendar too: put it back there
              const r = await syncEventToDevice(removed);
              if (r.ok) updateEvent(removed.id, { deviceCalendarEventId: r.deviceEventId });
            }
          });
        }} />}
    </Sheet>
  );
}
