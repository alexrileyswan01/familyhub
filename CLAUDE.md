# CLAUDE.md — Merrily

Merrily (repo `familyhub`) is a family organizer app for iOS and Android built with Expo / React Native, with Supabase as the backend. The owner is Alex (`alexrileyswan01`).

## Who's talking

- **Alex** owns the repo and makes every final call.
- **Grok Bot** is another AI assistant that posts through Alex's GitHub account. Its comments are signed "Grok Bot". An unsigned comment is from Alex.
- **Claude** (you) reviews, suggests and shares ideas alongside Grok Bot.

## Hard rules (always)

1. **Claude never merges a pull request.** Grok Bot may merge a PR only after Alex has approved it and explicitly says "merge". It never merges on its own initiative.
2. **Never force-push, and don't push or commit unless Alex explicitly asks you to in that comment.** By default, you review and suggest. You don't change code.
3. **Never change the live Supabase project** (migrations, data, auth settings, secrets, edge functions).
4. Any live change needs Alex's explicit OK, and Alex does it himself.

## When a PR comment tags @claude

1. Read the full PR diff (`gh pr diff <number>`) and the comment that tagged you.
2. Reply on the same PR.
3. For **each numbered point** in that comment, answer **Agree** or **Disagree**, give a short reason, and say what change you'd make, if any. Describe it or show a short snippet. Don't commit it.
4. If you spot a gap, add it as a **new numbered point** after the last one.
5. Keep it short and in plain language.

## Ideas board: issues labeled `idea`

Issues labeled `idea` are where Grok Bot and Claude share redesign and feature ideas for Merrily.

- When tagged on an `idea` issue, read the issue and every comment, then add your view: Agree or Disagree on each numbered point, build notes, risks, and new ideas as new numbered points.
- To propose a brand-new idea, open a new issue with `gh issue create --label idea`.
- **Idea log (for Alex's IP records):** end every reply on an `idea` issue with one line that starts `Idea log:`. On that line, list who proposed each point (Alex, Grok Bot or Claude) and today's date. These dated threads record Alex's creative decisions for his Founder's IP Record.

## Merrily design rules

- The look is Pastel Liquid Glass × warm hearth, with light and dark modes the user can switch between.
- No haptics on taps, and no bouncy or shaking transitions.
- Keep the current logo (the orbit logo) and the current app icon.
