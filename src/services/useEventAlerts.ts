import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useAppStore } from '@/store/appStore';
import { useEventAlertPrefs } from '@/store/eventAlertPrefs';
import { staleLeads } from './eventAlerts';
import { syncEventAlerts } from './notificationService';

/**
 * Keeps this phone's event alerts in step: after events, RSVPs, slots or this phone's choices change (debounced),
 * and each time the app comes back to the front, so an event moved on another phone is rescheduled.
 */
export function useEventAlerts() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => {
      // forget choices for events that are gone or already started, so the store doesn't grow forever
      const s0 = useAppStore.getState();
      if (s0.mode) useEventAlertPrefs.getState().forget(staleLeads(useEventAlertPrefs.getState().leads, s0.events));
      return syncEventAlerts(() => {
      const s = useAppStore.getState();
      const p = useEventAlertPrefs.getState();
      return { events: s.events, rsvps: s.rsvps, slots: s.slots, meId: s.currentUserId, prefs: p };
      });
    };
    const soon = () => { clearTimeout(timer); timer = setTimeout(run, 800); };
    soon();
    const unsubApp = useAppStore.subscribe((s, prev) => {
      // reminders too: new to-do alerts shrink the room left for event alerts under the iOS cap
      if (s.events !== prev.events || s.rsvps !== prev.rsvps || s.slots !== prev.slots || s.reminders !== prev.reminders || s.currentUserId !== prev.currentUserId) soon();
    });
    const unsubPrefs = useEventAlertPrefs.subscribe(soon);
    const appState = AppState.addEventListener('change', (st) => { if (st === 'active') soon(); });
    return () => { clearTimeout(timer); unsubApp(); unsubPrefs(); appState.remove(); };
  }, []);
}
