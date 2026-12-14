import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEFAULT_EVENT_ALERT_PREFS, type EventAlertPrefs, type EventLead } from '@/services/eventAlerts';
import type { ID } from '@/types/models';

/**
 * This phone's event-alert choices (per person, per device). Kept in on-device storage only and never sent to
 * Supabase, so "nothing leaves the phone" stays true and no migration is needed.
 */
interface EventAlertPrefsState extends EventAlertPrefs {
  setLead: (eventId: ID, lead: EventLead) => void;
  setPref: (patch: Partial<Pick<EventAlertPrefs, 'slots' | 'quiet' | 'details'>>) => void;
  /** Forget choices for these events (gone or already started). */
  forget: (eventIds: ID[]) => void;
  /** Back to defaults: on sign-out, so the next person on this phone doesn't inherit these choices. */
  reset: () => void;
}

export const useEventAlertPrefs = create<EventAlertPrefsState>()(
  persist(
    (set) => ({
      ...DEFAULT_EVENT_ALERT_PREFS,
      setLead: (eventId, lead) => set((s) => {
        const leads = { ...s.leads };
        if (lead === 'off') delete leads[eventId]; else leads[eventId] = lead;
        return { leads };
      }),
      setPref: (patch) => set(patch),
      forget: (eventIds) => set((s) => {
        if (!eventIds.length) return {};
        const leads = { ...s.leads };
        for (const id of eventIds) delete leads[id];
        return { leads };
      }),
      reset: () => set({ ...DEFAULT_EVENT_ALERT_PREFS, leads: {} }),
    }),
    { name: 'merrily-event-alerts-v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
