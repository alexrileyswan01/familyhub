import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useAppStore } from '@/store/appStore';
import { useEventAlertPrefs } from '@/store/eventAlertPrefs';
import { syncEventAlerts } from './notificationService';

/**
 * Keeps this phone's event alerts in step: after events, RSVPs, slots or this phone's choices change (debounced),
 * and each time the app comes back to the front, so an event moved on another phone is rescheduled.
 */
export function useEventAlerts() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = () => syncEventAlerts(() => {
      const s = useAppStore.getState();
      const p = useEventAlertPrefs.getState();
      return { events: s.events, rsvps: s.rsvps, slots: s.slots, meId: s.currentUserId, prefs: p };
    });
    const soon = () => { clearTimeout(timer); timer = setTimeout(run, 800); };
    soon();
    const unsubApp = useAppStore.subscribe((s, prev) => {
      if (s.events !== prev.events || s.rsvps !== prev.rsvps || s.slots !== prev.slots || s.currentUserId !== prev.currentUserId) soon();
    });
    const unsubPrefs = useEventAlertPrefs.subscribe(soon);
    const appState = AppState.addEventListener('change', (st) => { if (st === 'active') soon(); });
    return () => { clearTimeout(timer); unsubApp(); unsubPrefs(); appState.remove(); };
  }, []);
}
