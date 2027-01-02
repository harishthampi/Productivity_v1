# PulsePlan blueprint

The product and engineering rules for PulsePlan, corrected from the original "Vibe Coding Blueprint" PDF to match the app that exists. Where the PDF and this file differ, this file wins. Details live in:

- [PROJECT_SPECIFICATION.md](PROJECT_SPECIFICATION.md): full requirements and test matrix
- [DATABASE.md](DATABASE.md): tables, access rules, functions
- [QA.md](QA.md) and [STORE_RELEASE.md](STORE_RELEASE.md): device testing and release
- [../AGENTS.md](../AGENTS.md): rules for contributors and coding agents

## What changed from the PDF

| PDF said | PulsePlan does | Why |
| --- | --- | --- |
| PGlite is the database on the phone | `expo-sqlite` storage on the phone; PGlite runs the database tests only | PGlite has no official React Native support |
| Tables `profiles`, `check_in_events`, `event_participants`, `sync_outbox` | `users`, `task_attempt_logs`, `event_invites`, and a queue inside the app's saved state | Same data under existing names; renaming would mean a migration with no user benefit |
| `/rpc/sync_push_batch` and `/rpc/sync_pull_deltas` | Direct table reads and writes, protected by row-level security and a database trigger | Same guarantees with less server code |
| `approve_event_time_change` checks `expected_updated_at` | `approve_time_change` only accepts a time that is still proposed on that invite | A withdrawn or already handled proposal is refused |
| Owner promotes a chosen bench member | `promote_next_bench` releases the next person in bench order | The order is set when the event is created |
| Email code sign-in only, other providers later | Email code, Apple and Google, plus guest accounts | Already built |
| Light palette only | One dark theme with stacked gradient cards | The approved redesign |
| Zod for payload validation | Database constraints and checks inside the functions | One place to enforce rules, and it cannot be bypassed |

## Product

- **Accountability loop:** a reminder at the start time, then a check-in (30 minutes later by default; 15, 60 or Off). Answers: completed, retry later, or missed.
- **Squads:** friend groups with Primary and Bench tiers, private invite links, RSVPs and time proposals.
- **Reliability profile:** on-time, late, retried and missed, plus streak and time of day. Private to the user.
- **Not in v1:** public social feeds, company or team hierarchies, third-party UI kits.

An unanswered check-in counts as missed 60 minutes after it was due. Retries neither extend nor break a streak.

## Design

- Dark theme only. Card color shows urgency: orange needs you now, amber is next, brown is later, grey is finished. See [the redesign](superpowers/specs/2027-01-01-stacked-card-redesign-design.md).
- Calm and non-punitive. Missed tasks are grey, never red. Red is only for destructive account actions.
- Check-in and RSVP answers are one tap away.
- Colors, radius and type helpers come from `mobile/src/theme.ts`. Use native `StyleSheet`.
- Tabular numerals for times and percentages. Touch targets at least 44 px, primary buttons at least 48 px.
- Never signal status by color alone.

## Sync

Solo tasks work offline. Squads, events and invites need a connection, and the server decides.

1. Every task change is saved on the phone and added to a queue in one write, then uploaded when possible. A check-in answer waits 10 seconds before uploading so it can be undone; leaving the app ends the wait.
2. When the app opens or the connection returns, it uploads the queue and then downloads the account's tasks and logs.
3. The newest edit wins, by `tasks.updated_at`. Unsent changes on the phone are never overwritten by a download.
4. Deleting is final. The server keeps an emptied row (`deleted_at`) so other phones remove the task too. A task is never removed just because it is missing from a download.
5. The app downloads before marking unanswered check-ins as missed. An automatic miss always loses to a real answer from another phone.
6. If two phones answer the same attempt, it counts once.

## Security

- Row-level security on every table. Solo data is visible only to its owner.
- Login sessions are kept in the iOS Keychain or Android Keystore (`mobile/src/core/secureSession.ts`).
- Invite links are random, belong to one invitee, and stop working 24 hours after the event starts. Events have no end time, so the start is the reference. Moving the event reopens its links.
- `SUPABASE_SERVICE_ROLE_KEY` never appears in the app. Only `EXPO_PUBLIC_*` values are bundled.
- Never log tokens, sign-in codes or invite links.
