import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState } from 'react-native';

/**
 * The FamilyHub Supabase project. The publishable key is meant to ship inside the app:
 * it only identifies the project. What anyone can read or change is decided by the
 * database's row-level security rules (supabase/migrations), not by keeping this secret.
 */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://rknsuewufjcaqwmdjyzs.supabase.co';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? 'sb_publishable_8YJT4SB4r6SHJIELpI_Lmg_xxFMcBoe';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

// Keep the sign-in fresh only while the app is open (Supabase's recommended React Native setup).
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});
