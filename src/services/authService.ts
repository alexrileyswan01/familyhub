/**
 * Auth abstraction. The app only talks to `authService`; swap MockAuthProvider for
 * Supabase / Firebase / Clerk by implementing AuthProvider.
 */
export interface AuthResult { ok: boolean; name?: string; email?: string; error?: string; message?: string }

export interface AuthProvider {
  signInWithPassword(email: string, password: string): Promise<AuthResult>;
  signUp(name: string, email: string, password: string): Promise<AuthResult>;
  sendMagicLink(email: string): Promise<AuthResult>;
  signInWithOAuth(provider: 'apple' | 'google'): Promise<AuthResult>;
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

class MockAuthProvider implements AuthProvider {
  async signInWithPassword(email: string, password: string) {
    await delay(500);
    if (!validEmail(email)) return { ok: false, error: 'That email doesn’t look quite right.' };
    if (password.length < 6) return { ok: false, error: 'Passwords need at least 6 characters.' };
    return { ok: true, email, name: email.split('@')[0].replace(/^\w/, (c) => c.toUpperCase()) };
  }
  async signUp(name: string, email: string, password: string) {
    if (!name.trim()) return { ok: false, error: 'What should we call you?' };
    const r = await this.signInWithPassword(email, password);
    return r.ok ? { ...r, name: name.trim() } : r;
  }
  async sendMagicLink(email: string) {
    await delay(500);
    if (!validEmail(email)) return { ok: false, error: 'That email doesn’t look quite right.' };
    return { ok: true, message: `Demo mode: no email sent. In production, ${email} gets a sign-in code.` };
  }
  async signInWithOAuth(provider: 'apple' | 'google') {
    await delay(400);
    return { ok: false, error: `${provider === 'apple' ? 'Apple' : 'Google'} sign-in is coming soon. Use email for now.` };
  }
}

export const authService: AuthProvider = new MockAuthProvider();
