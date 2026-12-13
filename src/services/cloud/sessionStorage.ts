import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createChunkedStorage, type KeyValueBackend } from './chunkedStorage';

/**
 * Where the Supabase sign-in (access + refresh token) is kept.
 * - iOS / Android: the Keychain / Keystore through expo-secure-store, in pieces (see chunkedStorage).
 *   A sign-in saved in AsyncStorage by an older version is moved over the first time it's read.
 * - Web (and anywhere SecureStore isn't available): AsyncStorage, which is the browser's localStorage there.
 */
const secure: KeyValueBackend = {
  getItem: (k) => SecureStore.getItemAsync(k),
  setItem: (k, v) => SecureStore.setItemAsync(k, v),
  removeItem: (k) => SecureStore.deleteItemAsync(k),
};

export const sessionStorage: KeyValueBackend = Platform.OS === 'web'
  ? AsyncStorage
  : createChunkedStorage(secure, AsyncStorage);
