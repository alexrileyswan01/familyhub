// Merrily: permanently deletes the signed-in person's account.
// Called from the app with the person's own session (supabase.functions.invoke('delete-account')).
// Deployed with verify_jwt off because it checks the session itself, with Supabase Auth:
// 1. Checks the session (so only you can delete you).
// 2. Removes your family data (public.delete_account_data, see migration 0011).
// 3. Removes your profile photos from storage.
// 4. Deletes your sign-in, so the email can't be used to get back in.
import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Please sign in again, then try deleting your account.' }, 401);

  let body: { confirm?: string } = {};
  try { body = await req.json(); } catch { /* empty body */ }
  if (body.confirm !== 'DELETE') return json({ error: 'Account deletion wasn’t confirmed.' }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: { user }, error: authError } = await admin.auth.getUser(token);
  if (authError || !user) return json({ error: 'Your sign-in has expired. Sign in again, then try once more.' }, 401);

  const { data: photos, error: dataError } = await admin.rpc('delete_account_data', { target: user.id });
  if (dataError) {
    console.error('delete_account_data failed', user.id, dataError);
    return json({ error: 'Couldn’t delete your account just now. Nothing was removed; please try again.' }, 500);
  }

  if (Array.isArray(photos) && photos.length) {
    const { error: photoError } = await admin.storage.from('avatars').remove(photos as string[]);
    if (photoError) console.error('photo removal failed', user.id, photoError); // data is gone; don't block the account delete
  }

  const { error: userError } = await admin.auth.admin.deleteUser(user.id);
  if (userError) {
    console.error('deleteUser failed', user.id, userError);
    return json({ error: 'Your data was removed, but your sign-in couldn’t be deleted. Please try again.' }, 500);
  }

  return json({ ok: true });
});
