import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, IconButton, Segmented, Sheet } from '@/components/ui';
import { colors, radius, spacing, type } from '@/theme';
import type { BusyMark, BusyStatus } from '@/types/models';
import { addDays, daysBetween, dayKey, keyToDate, MAX_MARK_SPAN } from './availability';

/**
 * "Mark myself busy" (issue #59): whole days, Busy or Maybe busy, one day or several. No reason is ever asked for or saved.
 * Saving and removing happen straight away; the caller shows a toast with Undo (no "Are you sure?" pop-up, so it works on web too).
 */
export type MarkBusyRequest = { mark?: BusyMark; day: string };

const dayText = (key: string) => keyToDate(key).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const longDay = (key: string) => keyToDate(key).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

function DayStepper({ label, value, onPrev, onNext }: { label: string; value: string; onPrev: () => void; onNext: () => void }) {
  return (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={[type.label, { marginBottom: 6 }]}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.md, borderCurve: 'continuous', padding: spacing.sm }}>
        <IconButton icon="chevron-back" label={label + ': one day earlier'} onPress={onPrev} />
        <Text style={[type.h2, { flex: 1, textAlign: 'center', fontSize: 17 }]} accessibilityLabel={label + ' ' + longDay(value)} accessibilityLiveRegion="polite">{dayText(value)}</Text>
        <IconButton icon="chevron-forward" label={label + ': one day later'} onPress={onNext} />
      </View>
    </View>
  );
}

export function MarkBusySheet({ request, onClose, onSave, onRemove }: {
  request: MarkBusyRequest | null;
  onClose: () => void;
  onSave: (mark: Pick<BusyMark, 'fromDay' | 'toDay' | 'status'> & { id?: string }) => void;
  onRemove: (mark: BusyMark) => void;
}) {
  const editing = request?.mark;
  const [status, setStatus] = useState<BusyStatus>('busy');
  const [from, setFrom] = useState(dayKey(new Date()));
  const [to, setTo] = useState(dayKey(new Date()));

  // Fill the sheet each time it opens: the mark being changed, or the day that was tapped.
  useEffect(() => {
    if (!request) return;
    setStatus(request.mark?.status ?? 'busy');
    setFrom(request.mark?.fromDay ?? request.day);
    setTo(request.mark?.toDay ?? request.day);
  }, [request]);

  // New marks start today or later; a mark that already started can keep its start day.
  const today = dayKey(new Date());
  const earliest = editing && editing.fromDay < today ? editing.fromDay : today;
  const moveFrom = (n: number) => {
    const next = addDays(from, n);
    if (next < earliest) return;
    setFrom(next);
    if (to < next) setTo(next);
    else if (daysBetween(next, to) > MAX_MARK_SPAN) setTo(addDays(next, MAX_MARK_SPAN));
  };
  const moveTo = (n: number) => {
    const next = addDays(to, n);
    if (next < from || daysBetween(from, next) > MAX_MARK_SPAN) return;
    setTo(next);
  };
  const count = daysBetween(from, to) + 1;

  return (
    <Sheet visible={Boolean(request)} onClose={onClose} title={editing ? 'Change busy days' : 'Mark myself busy'}>
      <Text style={[type.small, { marginBottom: spacing.md }]}>Your family sees only ✕ or ~ on Who’s free. No reason is saved.</Text>
      <Segmented value={status} onChange={setStatus} options={[{ id: 'busy', label: '✕ Busy' }, { id: 'maybe', label: '~ Maybe busy' }]} />
      <DayStepper label="Busy from" value={from} onPrev={() => moveFrom(-1)} onNext={() => moveFrom(1)} />
      <DayStepper label="to" value={to} onPrev={() => moveTo(-1)} onNext={() => moveTo(1)} />
      <Text style={[type.small, { marginBottom: spacing.md }]}>
        Whole days · pick one day or several (up to {MAX_MARK_SPAN + 1}) · {count} {count === 1 ? 'day' : 'days'} will show {status === 'busy' ? '✕' : '~'} on your row.
      </Text>
      <Button label={editing ? 'Save changes' : status === 'busy' ? 'Mark busy' : 'Mark maybe busy'}
        onPress={() => onSave({ id: editing?.id, fromDay: from, toDay: to, status })} />
      {editing ? <Button label="Remove this mark" variant="danger" onPress={() => onRemove(editing)} style={{ marginTop: spacing.sm }} /> : null}
    </Sheet>
  );
}
