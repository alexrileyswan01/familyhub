import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, Screen, Segmented, SectionHeader } from '@/components/ui';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { spacing } from '@/theme';
import type { ReminderItem } from '@/types/models';
import { ReminderEditor, ReminderRow } from './ReminderRow';

type Filter = 'all' | 'mine' | 'done';

export default function RemindersScreen() {
  const me = useCurrentUser();
  const reminders = useAppStore((s) => s.reminders);
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Partial<ReminderItem> | null>(null);
  const { new: openNew } = useLocalSearchParams<{ new?: string }>();
  const router = useRouter();
  // From the + drawer. Clear the flag after opening, so the editor doesn't pop up again on the next visit,
  // and tapping + > Reminder a second time opens it again.
  useEffect(() => { if (openNew) { setEditing({}); router.setParams({ new: undefined }); } }, [openNew]);

  const visible = useMemo(() => reminders
    .filter((r) => r.shared || r.createdBy === me?.id)
    .filter((r) => (filter === 'done' ? r.completed : !r.completed))
    .filter((r) => filter !== 'mine' || r.assignedMemberId === me?.id || (!r.shared && r.createdBy === me?.id))
    .sort((a, b) => (a.dueAt ?? '9').localeCompare(b.dueAt ?? '9')), [reminders, filter, me?.id]);

  return (
    <Screen edges={[]}>
      <Segmented value={filter} onChange={setFilter} style={{ marginTop: spacing.md }}
        options={[{ id: 'all', label: 'To do' }, { id: 'mine', label: 'Assigned to me' }, { id: 'done', label: 'Done' }]} />
      <Button label="New reminder" icon="add" onPress={() => setEditing({})} />
      <SectionHeader title={filter === 'done' ? 'Finished' : 'Up next'} />
      {visible.length === 0
        ? <EmptyState emoji={filter === 'done' ? '🌱' : '🎉'} title={filter === 'done' ? 'Nothing checked off yet' : 'Nothing to do!'} body="Reminders you add show up here, and ring on your phone at the right time." />
        : visible.map((r) => <ReminderRow key={r.id} reminder={r} onEdit={() => setEditing(r)} />)}
      {editing && <ReminderEditor visible onClose={() => setEditing(null)} initial={editing} />}
    </Screen>
  );
}
