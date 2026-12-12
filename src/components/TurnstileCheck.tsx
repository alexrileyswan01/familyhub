import React, { useMemo } from 'react';
import { View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

/**
 * Cloudflare Turnstile "are you a person?" check, required by Supabase CAPTCHA protection.
 * The site key is public (safe in the app). The secret key lives only in Supabase.
 * The page loads with baseUrl https://localhost, which is the hostname set on the Turnstile widget.
 * Each token works once, so the screen remounts this component (new `key`) after every use.
 */
export const TURNSTILE_SITE_KEY = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY ?? '0x4AAAAAAGsqJat3ra32MH46';

type Props = {
  onToken: (token: string | null) => void;
  onError?: (message: string) => void;
};

const page = (siteKey: string) => `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?onload=start&render=explicit" async defer></script>
<style>html,body{margin:0;padding:0;background:transparent;}#t{display:flex;justify-content:center;}</style>
</head><body><div id="t"></div>
<script>
  function send(m){ window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  function start(){
    turnstile.render('#t', {
      sitekey: ${JSON.stringify(siteKey)},
      size: 'flexible',
      callback: function (token) { send({ type: 'token', token: token }); },
      'expired-callback': function () { send({ type: 'expired' }); },
      'error-callback': function (code) { send({ type: 'error', code: String(code) }); }
    });
  }
</script>
</body></html>`;

export function TurnstileCheck({ onToken, onError }: Props) {
  const html = useMemo(() => page(TURNSTILE_SITE_KEY), []);

  const onMessage = (e: WebViewMessageEvent) => {
    try {
      const m = JSON.parse(e.nativeEvent.data) as { type: string; token?: string; code?: string };
      if (m.type === 'token' && m.token) onToken(m.token);
      else if (m.type === 'expired') onToken(null);
      else if (m.type === 'error') {
        onToken(null);
        onError?.('We couldn’t check that you’re a person. Check your internet and try again.');
      }
    } catch { /* ignore anything that isn't ours */ }
  };

  return (
    <View style={{ height: 72, marginBottom: 8 }}>
      <WebView
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://localhost' }}
        onMessage={onMessage}
        onError={() => onError?.('We couldn’t load the person check. Check your internet and try again.')}
        javaScriptEnabled
        scrollEnabled={false}
        style={{ backgroundColor: 'transparent' }}
        containerStyle={{ backgroundColor: 'transparent' }}
      />
    </View>
  );
}
