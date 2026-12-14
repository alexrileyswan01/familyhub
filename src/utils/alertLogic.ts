/**
 * The browser version of Alert. React Native Web's Alert does nothing, so on the web we turn the same
 * call into window.alert / window.confirm. This file is the pure part, so it can be tested.
 * Native phones never go through here: see alert.ts.
 */
export type AlertButton = { text?: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: (value?: string) => void };

export type BrowserDialogs = { alert: (message: string) => void; confirm: (message: string) => boolean };

const textOf = (title: string, message?: string) => (message ? title + '\n\n' + message : title);

export function webAlert(dialogs: BrowserDialogs, title: string, message?: string, buttons?: AlertButton[]) {
  const all = buttons ?? [];
  const cancel = all.find((b) => b.style === 'cancel');
  // Destructive choices are asked last, so a plain OK never lands on the riskiest one first.
  const actions = all.filter((b) => b !== cancel).sort((a, b) => Number(a.style === 'destructive') - Number(b.style === 'destructive'));
  // Info only (no buttons, or just an OK button): show it, then run the button if there is one.
  if (actions.length === 0) {
    dialogs.alert(textOf(title, message));
    cancel?.onPress?.();
    return;
  }
  if (actions.length === 1 && !cancel && actions[0].style !== 'destructive') {
    dialogs.alert(textOf(title, message));
    actions[0].onPress?.();
    return;
  }
  // A choice: ask about each action in turn (OK runs it). Declining all of them counts as Cancel.
  // Nothing risky runs without its own OK. With one action this is the usual OK / Cancel box.
  for (const a of actions) {
    const ask = actions.length === 1 ? textOf(title, message) : textOf(title, message) + '\n\n' + (a.text ?? 'OK') + '?';
    if (dialogs.confirm(ask)) {
      a.onPress?.();
      return;
    }
  }
  cancel?.onPress?.();
}
