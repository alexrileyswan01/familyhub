import React from 'react';
import { Platform, Text, View } from 'react-native';
import { Chip, ChipRow } from '@/components/ui';
import { toast } from '@/components/Toast';
import { EVENT_LEADS, type EventLead } from '@/services/eventAlerts';
import { ensurePermission } from '@/services/notificationService';
import { useEventAlertPrefs } from '@/store/eventAlertPrefs';
import { spacing, type } from '@/theme';
import type { ID } from '@/types/models';

/**
 * "Remind me" in the event sheet: just for you, on this phone. Off by default. The notification permission is only
 * asked the first time someone turns a reminder on; if they say no, the choice stays visibly off.
 */
export function EventReminderPicker({ eventId }: { eventId: ID }) {
  const lead = useEventAlertPrefs((s) => s.leads[eventId] ?? 'off');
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
    </View>
  );
}
