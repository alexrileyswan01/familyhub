/**
 * How many digits the emailed sign-in code has. This MUST match the email OTP length set in Supabase
 * (Authentication → Providers → Email → "Email OTP length"), which only Alex changes. The app never changes it.
 * Set EXPO_PUBLIC_OTP_LENGTH if that setting changes; the default is 6.
 * Up to 8 digits get one box each; anything outside 6–8 falls back to a single code field.
 */
export const DEFAULT_OTP_LENGTH = 6;
export const MAX_BOXES = 8;

/** Reads the configured length; anything missing or odd falls back to 6. */
export function otpLength(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 6 && n <= 10 ? n : DEFAULT_OTP_LENGTH;
}

export const OTP_LENGTH = otpLength(process.env.EXPO_PUBLIC_OTP_LENGTH);
/** Boxes for 6–8 digits; a plain field for longer codes. */
export const boxesFit = (length: number) => length <= MAX_BOXES;

/** Seconds before "Send a new code" works again. Matches Supabase's default 60 s email rate limit. */
export const RESEND_SECONDS = 60;
/** Supabase's "too many requests / wait N seconds" errors, matched on the message (requestCode is unchanged). */
export const isRateLimit = (message?: string) => !!message && /rate limit|too many|seconds|429/i.test(message);
export const formatWait = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

/**
 * Should a code be sent for checking now? Only once it's complete, not while a check is running,
 * and never the same wrong code twice (paste and autofill can both fill the boxes).
 */
export function shouldAutoSubmit(code: string, length: number, busy: boolean, lastTried: string | null): boolean {
  return code.length === length && !busy && code !== lastTried;
}
