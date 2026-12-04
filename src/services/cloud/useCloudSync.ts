import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAppStore } from '@/store/appStore';
import { cloudAuth, subscribeToFamily } from './index';

/**
 * Mounted once at the app root. In a shared (cloud) family it:
 *  - checks the sign-in is still valid when the app starts, then pulls the latest data
 *  - listens for changes made on other phones and pulls them in live
 *  - catches up whenever the app comes back to the foreground
 * Does nothing in demo mode.
 */
export function useCloudSync() {
  const hydrated = useAppStore((s) => s.hydrated);
  const mode = useAppStore((s) => s.mode);
  const familyId = useAppStore((s) => s.family?.id);

  useEffect(() => {
    if (!hydrated || mode !== 'cloud') return;
    let cancelled = false;
    (async () => {
      const user = await cloudAuth.currentUser();
      if (cancelled) return;
      if (!user) useAppStore.setState({ currentUserId: null, family: null, mode: null }); // sign-in expired
      else useAppStore.getState().refreshFromCloud();
    })();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') useAppStore.getState().refreshFromCloud();
    });
    return () => { cancelled = true; sub.remove(); };
  }, [hydrated, mode]);

  useEffect(() => {
    if (!hydrated || mode !== 'cloud' || !familyId) return;
    return subscribeToFamily(familyId, () => useAppStore.getState().refreshFromCloud());
  }, [hydrated, mode, familyId]);
}
