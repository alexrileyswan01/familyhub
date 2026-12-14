import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Has this phone seen the welcome screen? Kept apart from the app store on purpose: signing out
 * clears the app store, and someone signing out should go straight to the sign-in form, not the welcome again.
 * Set when the person taps "Get started" or "I have a family code" (not on first render, so an app killed
 * mid-load still shows it next time). Reinstalling the app shows it again.
 */
type WelcomeSeenState = { seen: boolean; hydrated: boolean; markSeen: () => void };

export const useWelcomeSeen = create<WelcomeSeenState>()(
  persist(
    (set) => ({ seen: false, hydrated: false, markSeen: () => set({ seen: true }) }),
    {
      name: 'merrily-welcome-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ seen }) => ({ seen }),
      onRehydrateStorage: () => () => useWelcomeSeen.setState({ hydrated: true }),
    },
  ),
);
