# supabase/

- `migrations/` — every `.sql` file here is a migration and may be applied to the live database by tooling or by hand, in order.
- `functions/` — edge functions.
- `tests/` — SQL tests that run on plain Postgres (see `docs/BACKEND.md`).

## Do not move `docs-internal/security/recommended-fixes.sql` into `migrations/`

`docs-internal/security/recommended-fixes.sql` holds **recommendations that have not been reviewed or approved**. It must **not** be moved, copied or renamed into `supabase/migrations/`, because anything there can be applied automatically.

If a recommendation is accepted:
1. Try it on a staging project or a Supabase branch first and run `supabase/tests/*.sql`.
2. Turn only the accepted block into a new, numbered migration (next free number) in its own branch and pull request.
3. Apply it to the live project only when Alex asks.

See `docs-internal/security/README.md` for the gaps each block addresses.
