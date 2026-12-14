import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { EmptyState } from '@/components/ui';
import { haptics } from '@/services/haptics';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { colors, fonts, spacing, type } from '@/theme';
import type { ReminderItem } from '@/types/models';
import { filterTodos, type TodoFilter } from '@/features/plan/planLogic';
import { ReminderEditor, ReminderRow } from './ReminderRow';

/**
 * Plan › To-dos: the one place for the family's to-dos (it replaces the old Reminders screen,
 * the Today to-do card and the Highlights to-do card). Open / Mine / Done, soonest first.
 * New to-dos come from the + in the tab bar, or the button in an empty list.
 */
export function TodosView({ request }: { request?: { key: number } | null }) {
  const me = useCurrentUser();
  const reminders = useAppStore((s) => s.reminders);
  const [filter, setFilter] = useState<TodoFilter>('open');
  const [editing, setEditing] = useState<Partial<ReminderItem> | null>(null);
  useEffect(() => { if (request) setEditing({}); }, [request?.key]);

  const openCount = useMemo(() => filterTodos(reminders, me?.id, 'open').length, [reminders, me?.id]);
  const visible = useMemo(() => filterTodos(reminders, me?.id, filter), [reminders, filter, me?.id]);
  const options: { id: TodoFilter; label: string }[] = [
    { id: 'open', label: openCount ? `Open · ${openCount}` : 'Open' },
    { id: 'mine', label: 'Mine' },
    { id: 'done', label: 'Done' },
  ];

  return (
    <>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md }}>
        {options.map((o) => {
          const on = o.id === filter;
          return (
            <Pressable key={o.id} onPress={() => { haptics.select(); setFilter(o.id); }} accessibilityRole="tab" accessibilityState={{ selected: on }} hitSlop={4}
              style={({ pressed }) => ({ minHeight: 36, paddingHorizontal: 16, borderRadius: 18, justifyContent: 'center', opacity: pressed ? 0.7 : 1,
                backgroundColor: on ? colors.accent : colors.surfaceAlt })}>
              <Text textBreakStrategy="simple" numberOfLines={1} style={{ fontFamily: fonts.bodyBold, fontSize: 14, color: on ? colors.onAccent : colors.textMuted }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {visible.length === 0 ? (
        <EmptyState emoji={filter === 'done' ? '🌱' : '🎉'}
          title={filter === 'done' ? 'Nothing checked off yet' : filter === 'mine' ? 'Nothing on your plate' : 'Nothing to do!'}
          body="To-dos you add show up here, and ring on your phone at the right time."
          actionLabel={filter === 'done' ? undefined : 'Add a to-do'} onAction={filter === 'done' ? undefined : () => setEditing({})} />
      ) : (
        <>
          {visible.map((r) => <ReminderRow key={r.id} reminder={r} onEdit={() => setEditing(r)} />)}
          {filter !== 'done' && <Text style={[type.small, { textAlign: 'center', marginTop: spacing.sm }]}>Add a to-do with the + button.</Text>}
        </>
      )}
      {editing && <ReminderEditor visible onClose={() => setEditing(null)} initial={editing.id ? editing : undefined} />}
    </>
  );
}
