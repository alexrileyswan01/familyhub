import { Stack } from 'expo-router';
import { Platform } from 'react-native';

// Same page transition as the rest of the app (see app/_layout.tsx).
export default function AuthLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: Platform.OS === 'ios' ? 'default' : 'slide_from_right' }} />;
}
