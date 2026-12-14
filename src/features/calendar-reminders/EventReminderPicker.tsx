import React from 'react';
import { Platform, Text, View } from 'react-native';
import { Chip, ChipRow } from '@/components/ui';
import { toast } from '@/components/Toast';
import { EVENT_LEADS, leadSkippedByQuietHours, type EventLead } from '@/services/eventAlerts';
import { ensurePermission } from '@/services/notificationService';
import { useEventAlertPrefs } from '@/store/eventAlertPrefs';
import { spacing, type } from '@/theme';
import type { ID } from '@/types/models';

/**
 * "Remind me" in the event sheet: just for you, on this phone. Off by default. The notification permission is only
 * asked the first time someone turns a reminder on; if they say no, the choice stays visibly off.
 */
export function EventReminderPicker({ eventId, start, allDay }: { eventId: ID; start: string; allDay: boolean }) {
  const lead = useEventAlertPrefs((s) => s.leads[eventId] ?? 'off');
  const quiet = useEventAlertPrefs((s) => s.quiet);
  const quietStart = useEventAlertPrefs((s) => s.quietStart);
  const quietEnd = useEventAlertPrefs((s) => s.quietEnd);
  const skipped = leadSkippedByQuietHours({ start, allDay }, lead, { quiet, quietStart, quietEnd });
  const setLead = useEventAlertPrefs((s) => s.setLead);

  const pick = async (next: EventLead) => {
    if (next === 'off' || next === lead) return setLead(eventId, 'off');
    if (Platform.OS === 'web') return toast('Reminders work in the Merrily app on your phone.', 'info');
    if (!(await ensurePermission())) return toast('Turn on notifications for Merrily in your phone’s settings to get reminders.', 'warn');
    setLead(eventId, next);
  };

  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={[type.label, { marginBottom: 2 }]} accessibilityRole="header">Remind me</Text>
      <Text style={[type.small, { marginBottom: spacing.sm }]}>Just for you, on this phone. Alerts can arrive a few minutes late.</Text>
      <ChipRow>
        {EVENT_LEADS.map((o) => <Chip key={o.id} label={o.label} selected={lead === o.id} onPress={() => pick(o.id)} />)}
      </ChipRow>
      {skipped && <Text style={type.small}>This one lands in your quiet hours too close to the start, so it will be skipped. Pick “At the time” or turn off quiet hours in Settings.</Text>}
    </View>
  );
}
