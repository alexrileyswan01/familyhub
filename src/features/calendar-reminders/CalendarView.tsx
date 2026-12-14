import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AvatarStack, Button, Card, Chip, ChipRow, EmptyState, Field, Glass, IconButton, SectionHeader, Sheet } from '@/components/ui';
import { toast, undoToast } from '@/components/Toast';
import { syncEventToDevice, removeEventFromDevice } from '@/services/calendarService';
import { haptics } from '@/services/haptics';
import { dispatchZap, isZapConfigured } from '@/services/zapierService';
import { useAppStore, useCanChangeItem, useFamilyMembers } from '@/store/appStore';
import { NOT_YOURS_MESSAGE } from '@/services/editRights';
import { isGenericHoliday } from '@/features/plan/planLogic';
import { colors, fonts, radius, spacing, tabular, type } from '@/theme';
import type { EventKind, FamilyEvent } from '@/types/models';
import { AgendaItem, buildAgenda, kindStyle, relativeDay } from './agenda';
import { WhenPicker } from './WhenPicker';
import { EventBooking } from './EventBooking';
import { GuestLinkCard } from './GuestLinkCard';

import { EventReminderPicker } from './EventReminderPicker';
import { bookingLine, isBookableKind, summarizeRsvps, summarizeSlots } from './booking';

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Monday-first week that holds `d` (the Merrily board's week strip runs M → S). */
const weekOf = (d: Date) => {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
};

/** What Plan asked the calendar to do on arrival: jump to a day, and/or open a new event (optionally titled). */
export type CalendarRequest = { key: number; newEvent: boolean; date?: string; title?: string };

/**
 * Plan › Calendar: a week strip (or the whole month), the picked day's plans, then everything
 * coming up. Adding happens through the + in the tab bar (or the empty state), so there's no
 * second add button here. To-dos live in Plan › To-dos.
 */
export function CalendarView({ showMonth, request }: { showMonth: boolean; request?: CalendarRequest | null }) {
  const members = useFamilyMembers();
  const events = useAppStore((s) => s.events);
  const groups = useAppStore((s) => s.groups);
  const router = useRouter();
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const [selected, setSelected] = useState(new Date());
  const [editing, setEditing] = useState<Partial<FamilyEvent> | null>(null);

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
    return ahead.filter((e) => !isGenericHoliday(e) || allHolidays || ++h <= 2).slice(0, allHolidays ? 30 : 8);
  })();
  const moreHolidays = !allHolidays && ahead.filter(isGenericHoliday).length > 2;
  const selRel = relativeDay(selected.toISOString());
  const selDate = selected.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const dayTitle = selRel === 'Today' ? 'Today' : selRel === 'Tomorrow' ? `Tomorrow · ${selDate}` : selDate;

  const openNew = (day = selected, title?: string) => {
    const d = new Date(day); d.setHours(17, 0, 0, 0);
    setEditing({ start: d.toISOString(), kind: 'event', allDay: false, assignedMemberIds: [], title });
  };
  const pick = (d: Date) => { haptics.select(); setSelected(d); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); };
  const shiftWeek = (n: number) => pick(new Date(selected.getFullYear(), selected.getMonth(), selected.getDate() + n * 7));
  // Links from Home and the + drawer: jump to a day, and/or open a new event (optionally on that day, with a title).
  useEffect(() => {
    if (!request) return;
    const day = request.date ? new Date(request.date) : selected;
    if (request.date && !Number.isNaN(day.getTime())) { setSelected(day); setMonth(new Date(day.getFullYear(), day.getMonth(), 1)); }
    if (request.newEvent) openNew(Number.isNaN(day.getTime()) ? selected : day, request.title || undefined);
  }, [request?.key]);

  const openEvent = (e: AgendaItem) => (e.href ? router.push(e.href as never) : !e.virtual && setEditing(e));

  return (
    <>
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

      <SectionHeader title={dayTitle} />
      {dayEvents.length === 0
        ? <Text style={[type.small, { marginBottom: spacing.md }]}>Nothing planned. A free day! ☕</Text>
        : dayEvents.map((e, i) => <EventCard key={e.id} event={e} index={i} onPress={() => openEvent(e)} />)}

      <SectionHeader title="Coming up" />
      {upcoming.length === 0
        ? <EmptyState emoji="🗓️" title="Your calendar is wide open" body="Add a birthday, a family dinner or a soccer game." actionLabel="Add event" onAction={() => openNew()} />
        : upcoming.map((e, i) => <EventCard key={e.id} event={e} index={i} showDate onPress={() => openEvent(e)} />)}
      {(moreHolidays || allHolidays) && (
        <Button small variant="ghost" label={allHolidays ? 'Show fewer holidays' : 'Show all holidays'} icon={allHolidays ? 'chevron-up' : 'chevron-down'}
          onPress={() => { haptics.select(); setAllHolidays(!allHolidays); }} style={{ alignSelf: 'center' }} />
      )}

      {editing && <EventEditor initial={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** 44pt glass circle in the header (the board's round buttons). */
export function RoundButton({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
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

/** Event card (board): soft tile with its icon, time in coral, title, a detail line, and who's going. */
export function EventCard({ event, index, onPress, showDate }: { event: AgendaItem; index: number; onPress: () => void; showDate?: boolean }) {
  const members = useFamilyMembers();
  const rsvps = useAppStore((s) => s.rsvps);
  const slots = useAppStore((s) => s.slots);
  const meId = useAppStore((s) => s.currentUserId ?? undefined);
  const rsvp = event.virtual ? null : summarizeRsvps(rsvps, event.id, meId, members.map((m) => m.id));
  const booking = rsvp ? bookingLine(rsvp, summarizeSlots(slots, event.id, meId)) : '';
  // Once people have said they're going, the faces are the ones coming; until then, who it's for.
  const faces = rsvp && rsvp.going.length ? members.filter((m) => rsvp.going.includes(m.id)) : members.filter((m) => event.assignedMemberIds.includes(m.id));
  const k = kindStyle[event.kind];
  const rel = relativeDay(event.start);
  const day = rel === 'Today' || rel === 'Tomorrow' ? rel : new Date(event.start).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  const time = event.allDay ? 'All day' : timeOf(event.start);
  const when = showDate ? [day, event.allDay && event.virtual ? '' : time].filter(Boolean).join(' · ') : time;
  const detail = [
    booking,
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
        <AvatarStack users={faces} size={26} />
      </View>
    </Card>
  );
}


const KINDS: EventKind[] = ['event', 'birthday', 'holiday', 'gift-deadline'];

export function EventEditor({ initial, onClose }: { initial: Partial<FamilyEvent>; onClose: () => void }) {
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
  const bookingReady = useAppStore((s) => s.bookingReady);
  const isCloudFamily = useAppStore((s) => s.mode === 'cloud' && Boolean(s.family));
  const [draftSlots, setDraftSlots] = useState<string[]>([]);
  const showBooking = bookingReady && isBookableKind(kind);

  const save = async () => {
    if (!title.trim()) return toast('What should we call this event?', 'warn');
    setBusy(true);
    const data = { title: title.trim(), kind, start: start.toISOString(), allDay, assignedMemberIds: assigned, notes: notes || undefined };
    const saved: FamilyEvent = initial.id ? { ...(initial as FamilyEvent), ...data } : addEvent(data);
    if (initial.id) updateEvent(initial.id, data);
    if (!initial.id && showBooking && draftSlots.length) useAppStore.getState().addSlots(saved.id, draftSlots);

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
      {/* Outside the read-only wrapper: anyone can RSVP and claim a slot, even on an event they can't edit. */}
      {showBooking && <EventBooking eventId={initial.id} canHost={!readOnly} draft={draftSlots} onDraftChange={setDraftSlots} />}
      {/* Host only, signed-in families only; hidden until the database has guest links (migration 0022). */}
      {showBooking && initial.id && !readOnly && isCloudFamily && <GuestLinkCard eventId={initial.id} title={title} />}

      {/* Your own reminder for a saved event: anyone can set one, even on an event they can't edit. */}
      {initial.id && <EventReminderPicker eventId={initial.id} start={start.toISOString()} allDay={allDay} />}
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
