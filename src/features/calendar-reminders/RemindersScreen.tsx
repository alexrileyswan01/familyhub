import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Button, Chip, ChipRow, EmptyState, Screen, SectionHeader } from '@/components/ui';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import type { ReminderItem } from '@/types/models';
import { ReminderEditor, ReminderRow } from './ReminderRow';

type Filter = 'all' | 'mine' | 'done';

export default function RemindersScreen() {
  const me = useCurrentUser();
  const reminders = useAppStore((s) => s.reminders);
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Partial<ReminderItem> | null>(null);
  const { new: openNew } = useLocalSearchParams<{ new?: string }>();
  useEffect(() => { if (openNew) setEditing({}); }, [openNew]); // from the + drawer

  const visible = useMemo(() => reminders
    .filter((r) => r.shared || r.createdBy === me?.id)
    .filter((r) => (filter === 'done' ? r.completed : !r.completed))
    .filter((r) => filter !== 'mine' || r.assignedMemberId === me?.id || (!r.shared && r.createdBy === me?.id))
    .sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9')), [reminders, filter, me?.id]);

  return (
    <Screen edges={[]}>
      <ChipRow>
        <Chip label="To do" selected={filter === 'all'} onPress={() => setFilter('all')} />
        <Chip label="Assigned to me" selected={filter === 'mine'} onPress={() => setFilter('mine')} />
        <Chip label="Done" selected={filter === 'done'} onPress={() => setFilter('done')} />
      </ChipRow>
      <Button label="New reminder" icon="add" onPress={() => setEditing({})} />
      <SectionHeader title={filter === 'done' ? 'Finished' : 'Up next'} />
      {visible.length === 0
        ? <EmptyState emoji={filter === 'done' ? '🌱' : '🎉'} title={filter === 'done' ? 'Nothing checked off yet' : 'Nothing to do!'} body="Reminders you add show up here, and ring on your phone at the right time." />
        : visible.map((r) => <ReminderRow key={r.id} reminder={r} onEdit={() => setEditing(r)} />)}
      {editing && <ReminderEditor visible onClose={() => setEditing(null)} initial={editing} />}
    </Screen>
  );
}
