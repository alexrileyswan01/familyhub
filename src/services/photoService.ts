import * as ImagePicker from 'expo-image-picker';
import { Alert } from '@/utils/alert';
import { Platform } from 'react-native';

/**
 * Profile photos. Asks the person whether to take a photo or choose one, handles permissions,
 * and returns a square-cropped image URI (or null if they cancel or deny access).
 *
 * Production note: picker URIs live in the app cache. When a backend exists, upload the image
 * (e.g. Supabase Storage) and store its URL instead, so photos sync to every family member.
 */
async function fromLibrary(): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return null;
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
  return r.canceled ? null : r.assets[0]?.uri ?? null;
}

async function fromCamera(): Promise<string | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) return null;
  const r = await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.7, cameraType: ImagePicker.CameraType.front });
  return r.canceled ? null : r.assets[0]?.uri ?? null;
}

export function pickProfilePhoto(opts: { hasPhoto: boolean; onPicked: (uri: string) => void; onRemove: () => void }) {
  // A browser has no camera sheet or action list: go straight to choosing a file.
  if (Platform.OS === 'web') { fromLibrary().then((uri) => uri && opts.onPicked(uri)).catch(() => undefined); return; }
  const run = (fn: () => Promise<string | null>) => () => { fn().then((uri) => uri && opts.onPicked(uri)).catch(() => undefined); };
  Alert.alert('Profile photo', undefined, [
    { text: 'Take a photo', onPress: run(fromCamera) },
    { text: 'Choose from library', onPress: run(fromLibrary) },
    ...(opts.hasPhoto ? [{ text: 'Remove photo', style: 'destructive' as const, onPress: opts.onRemove }] : []),
    { text: 'Cancel', style: 'cancel' as const },
  ]);
}
