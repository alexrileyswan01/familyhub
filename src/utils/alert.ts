import { Alert as NativeAlert, Platform } from 'react-native';
import { webAlert, type AlertButton } from './alertLogic';

/**
 * Drop-in for react-native's Alert.alert. On iOS and Android it is the native Alert, unchanged.
 * In a browser it uses window.alert / window.confirm, because the native one does nothing there.
 */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    if (Platform.OS !== 'web') return NativeAlert.alert(title, message, buttons);
    if (typeof window === 'undefined') return undefined;
    return webAlert({ alert: (m) => window.alert(m), confirm: (m) => window.confirm(m) }, title, message, buttons);
  },
};
