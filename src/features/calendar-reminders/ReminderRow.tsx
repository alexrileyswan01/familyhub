import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Avatar, Button, Chip, ChipRow, Field, Glass, Sheet } from '@/components/ui';
import { toast, undoToast } from '@/components/Toast';
import { haptics } from '@/services/haptics';
import { cancelReminder, describeScheduleFailure, scheduleReminder } from '@/services/notificationService';
import { dispatchZap, isZapConfigured } from '@/services/zapierService';
import { useAppStore, useCanChangeItem, useCanToggleReminder, useFamilyMembers } from '@/store/appStore';
import { NOT_YOURS_MESSAGE } from '@/services/editRights';
import { colors, radius, spacing, touch, type } from '@/theme';
import type { Recurrence, ReminderItem } from '@/types/models';
import { relativeDay } from './agenda';
import { WhenPicker } from './WhenPicker';

export function ReminderRow({ reminder, onEdit }: { reminder: ReminderItem; onEdit?: () => void }) {
  const toggle = useAppStore((s) => s.toggleReminder);
  const assignee = useAppStore((s) => (reminder.assignedMemberId ? s.users[reminder.assignedMemberId] : undefined));
  const canToggle = useCanToggleReminder()(reminder);
  const overdue = !reminder.completed && reminder.dueAt && new Date(reminder.dueAt) < new Date();
  return (
    // Glass, not a translucent fill + elevation: Android draws the shadow through see-through backgrounds as a stray stripe.
    <Glass rounded={radius.md} style={{ marginBottom: spacing.sm }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingRight: spacing.md }}>
      <Pressable onPress={() => { if (!canToggle) return toast(NOT_YOURS_MESSAGE, 'info'); reminder.completed ? haptics.tap() : haptics.success(); toggle(reminder.id); }}
        accessibilityRole="checkbox" accessibilityState={{ checked: reminder.completed, disabled: !canToggle }} accessibilityLabel={reminder.title}
        style={{ width: touch + 8, height: touch + 8, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={reminder.completed ? 'checkmark-circle' : 'ellipse-outline'} size={28} color={reminder.completed ? colors.sage : colors.border} />
      </Pressable>
      <Pressable style={{ flex: 1, paddingVertical: spacing.md }} onPress={onEdit} disabled={!onEdit}>
        <Text style={[type.label, reminder.completed && { textDecorationLine: 'line-through', color: colors.textMuted }]}>{reminder.title}</Text>
        <Text style={[type.small, overdue ? { color: colors.danger } : null]}>
          {reminder.dueAt ? `${relativeDay(reminder.dueAt)} · ${new Date(reminder.dueAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'No due date'}
          {reminder.recurrence !== 'none' ? ` · repeats ${reminder.recurrence}` : ''}{reminder.shared ? '' : ' · 🔒 personal'}
        </Text>
      </Pressable>
      {assignee && <Avatar user={assignee} size={32} />}
    </View>
    </Glass>
  );
}

const RECUR: Recurrence[] = ['none', 'daily', 'weekly', 'monthly', 'yearly'];

export function ReminderEditor({ visible, onClose, initial }: { visible: boolean; onClose: () => void; initial?: Partial<ReminderItem> }) {
  const members = useFamilyMembers();
  const { addReminder, updateReminder, deleteReminder, restoreReminder } = useAppStore();
  // Kids and guests can look at reminders others added, but not change, tick or delete them.
  const canChange = useCanChangeItem();
  const readOnly = Boolean(initial?.id) && !canChange(initial ?? {});
  const canTick = useCanToggleReminder()(initial ?? {});
  const [title, setTitle] = useState(initial?.title ?? '');
  const [due, setDue] = useState(initial?.dueAt ? new Date(initial.dueAt) : (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d; })());
  const [recurrence, setRecurrence] = useState<Recurrence>(initial?.recurrence ?? 'none');
  const [assignedMemberId, setAssigned] = useState(initial?.assignedMemberId);
  const [shared, setShared] = useState(initial?.shared ?? true);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!title.trim()) return toast('Give your reminder a name first.', 'warn');
    setBusy(true);
    const data = { title: title.trim(), dueAt: due.toISOString(), recurrence, assignedMemberId, shared, completed: initial?.completed ?? false };
    await cancelReminder(initial?.notificationId);
    const sched = await scheduleReminder({ ...data, id: initial?.id });
    const notificationId = sched.ok ? sched.id : undefined;
    const saved = initial?.id ? (updateReminder(initial.id, { ...data, notificationId }), { ...initial, ...data } as ReminderItem) : addReminder({ ...data, notificationId });
    // Remind someone else on their own device / inbox via Zapier when configured.
    const assignee = members.find((m) => m.id === assignedMemberId);
    if (assignee && isZapConfigured('reminder.dispatch')) dispatchZap({ type: 'reminder.dispatch', reminder: saved, assigneeName: assignee.name, assigneeEmail: assignee.email });
    setBusy(false);
    haptics.success();
    toast(describeScheduleFailure(sched) ?? 'Reminder set! 🔔', sched.ok ? 'success' : 'info');
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={!initial?.id ? 'New reminder' : readOnly ? 'Reminder' : 'Edit reminder'}>
      {readOnly && <Text style={[type.small, { marginBottom: spacing.md }]}>{canTick ? 'This one is assigned to you: you can tick it off from the list, but only the person who added it (or an adult) can change it.' : NOT_YOURS_MESSAGE} You can still see the details.</Text>}
      <View pointerEvents={readOnly ? 'none' : 'auto'} style={{ opacity: readOnly ? 0.7 : 1 }}>
      <Field label="What needs doing?" value={title} onChangeText={setTitle} placeholder="Buy Grandma’s birthday flowers" autoFocus={!initial?.id} editable={!readOnly} />
      <WhenPicker value={due} onChange={setDue} />
      <Text style={[type.label, { marginBottom: 6 }]}>Repeat</Text>
      <ChipRow>{RECUR.map((r) => <Chip key={r} label={r === 'none' ? 'Once' : r[0].toUpperCase() + r.slice(1)} selected={recurrence === r} onPress={() => setRecurrence(r)} />)}</ChipRow>
      <Text style={[type.label, { marginBottom: 6 }]}>Who’s on it?</Text>
      <ChipRow>
        <Chip label="Anyone" selected={!assignedMemberId} onPress={() => setAssigned(undefined)} />
        {members.map((m) => <Chip key={m.id} label={`${m.avatarEmoji} ${m.name}`} selected={assignedMemberId === m.id} onPress={() => setAssigned(m.id)} />)}
      </ChipRow>
      <ChipRow>
        <Chip label="👨‍👩‍👧 Shared with family" selected={shared} onPress={() => setShared(true)} />
        <Chip label="🔒 Just me" selected={!shared} onPress={() => setShared(false)} />
      </ChipRow>
      </View>
      {!readOnly && <Button label="Save reminder" onPress={save} loading={busy} />}
      {initial?.id && !readOnly && <Button label="Delete" variant="danger" style={{ marginTop: spacing.sm }} onPress={() => {
        const removed = useAppStore.getState().reminders.find((r) => r.id === initial.id);
        cancelReminder(initial.notificationId); deleteReminder(initial.id!); onClose();
        if (removed) undoToast('Reminder deleted', async () => {
          restoreReminder({ ...removed, notificationId: undefined });
          const sched = await scheduleReminder(removed); // bring its alert back too
          if (sched.ok) updateReminder(removed.id, { notificationId: sched.id });
        });
      }} />}
    </Sheet>
  );
}
