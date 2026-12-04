import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AvatarStack, Button, Card, Chip, ChipRow, EmptyState, Field, IconButton, Screen, SectionHeader, Sheet } from '@/components/ui';
import { toast, undoToast } from '@/components/Toast';
import { syncEventToDevice, removeEventFromDevice } from '@/services/calendarService';
import { haptics } from '@/services/haptics';
import { dispatchZap, isZapConfigured } from '@/services/zapierService';
import { useAppStore, useFamilyMembers } from '@/store/appStore';
import { colors, fonts, radius, spacing, tabular, type } from '@/theme';
import type { EventKind, FamilyEvent } from '@/types/models';
import { AgendaItem, buildAgenda, kindStyle, relativeDay } from './agenda';
import { TodayCards } from './TodayCards';
import { WhenPicker } from './WhenPicker';

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function CalendarScreen() {
  const members = useFamilyMembers();
  const events = useAppStore((s) => s.events);
  const groups = useAppStore((s) => s.groups);
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const [selected, setSelected] = useState(new Date());
  const [editing, setEditing] = useState<Partial<FamilyEvent> | null>(null);

  const all = useMemo(() => {
    const start = new Date(month.getFullYear(), month.getMonth() - 1, 1);
    return buildAgenda(events, members, start, 120, groups);
  }, [events, members, month, groups]);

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
  const dayTitle = selRel === 'Today' || selRel === 'Tomorrow' ? `${selRel} · ${selDate}` : selDate;

  const openNew = () => {
    const d = new Date(selected); d.setHours(17, 0, 0, 0);
    setEditing({ start: d.toISOString(), kind: 'event', allDay: false, assignedMemberIds: [] });
  };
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

  return (
    <Screen>
      <TodayCards />
      <SectionHeader title="Calendar" action="+ Add event" onAction={openNew} />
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
                  backgroundColor: isSel ? colors.primary : isToday ? colors.surfaceAlt : 'transparent' }}>
                  <Text style={[tabular, { fontFamily: isToday || isSel ? fonts.bodyBold : fonts.body, fontSize: 15, color: isSel ? colors.onPrimary : colors.text }]}>{d.getDate()}</Text>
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

      <SectionHeader title={dayTitle} action="+ Add" onAction={openNew} />
      {dayEvents.length === 0
        ? <Text style={[type.small, { marginBottom: spacing.md }]}>Nothing planned. A free day! ☕</Text>
        : dayEvents.map((e, i) => <EventCard key={e.id} event={e} index={i} onPress={() => (e.href ? router.push(e.href as never) : !e.virtual && setEditing(e))} />)}

      <SectionHeader title="Upcoming" />
      {upcoming.length === 0
        ? <EmptyState emoji="🗓️" title="Your calendar is wide open" body="Add a birthday, holiday dinner or soccer game." actionLabel="Add event" onAction={openNew} />
        : upcoming.map((e, i) => <EventCard key={e.id} event={e} index={i} onPress={() => (e.href ? router.push(e.href as never) : !e.virtual && setEditing(e))} />)}
      {(moreHolidays || allHolidays) && (
        <Button small variant="ghost" label={allHolidays ? 'Show fewer holidays' : 'Show all holidays'} icon={allHolidays ? 'chevron-up' : 'chevron-down'}
          onPress={() => { haptics.select(); setAllHolidays(!allHolidays); }} style={{ alignSelf: 'center' }} />
      )}

      {editing && <EventEditor initial={editing} onClose={() => setEditing(null)} />}
    </Screen>
  );
}

function EventCard({ event, index, onPress }: { event: AgendaItem; index: number; onPress: () => void }) {
  const members = useFamilyMembers();
  const k = kindStyle[event.kind];
  return (
    <Card index={index} onPress={onPress}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: k.color + '1A', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 22 }}>{event.emoji ?? k.emoji}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text textBreakStrategy="simple" style={type.label}>{event.title}</Text>
          <Text textBreakStrategy="simple" style={type.small}>
            {[
              relativeDay(event.start) === 'Today' || relativeDay(event.start) === 'Tomorrow' ? relativeDay(event.start) : new Date(event.start).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
              event.allDay ? (event.virtual ? '' : 'all day') : new Date(event.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
              event.virtual ? (event.kind === 'holiday' ? 'holiday' : event.href ? 'gift swap' : 'from profile') : '',
              event.deviceCalendarEventId ? '📱 synced' : '',
            ].filter(Boolean).join(' · ')}
          </Text>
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
      else toast(r.reason === 'denied' ? 'Saved in FamilyHub. Allow calendar access in Settings to copy it to your phone.' : 'Saved in FamilyHub (phone calendar isn’t available here).', 'info');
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
    <Sheet visible onClose={onClose} title={initial.id ? 'Edit event' : 'New event'}>
      <Field label="Title" value={title} onChangeText={setTitle} placeholder="Holiday dinner at Grandma’s" />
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
      <Button label="Save event" onPress={save} loading={busy} />
      {initial.id && <Button label="Delete event" variant="danger" style={{ marginTop: spacing.sm }}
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
