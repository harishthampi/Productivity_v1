# Stacked-card redesign: design and plan

Source: "PulsePlan app design" PDF. Goal: make the next action obvious at a glance, and settle the look before store screenshots. Approved 2027-01-01.

## Approach
Restyle the existing screens and keep their data and rules (chosen). Rejected: copying the draft literally, because shared squads, group chat and undoing a plan move would need new server features and would re-notify guests.

## Decisions
- Dark theme only, on black. Gradients: needs you now (orange), next (amber), later (brown), finished (grey). Main buttons are cream.
- Today and Plans buttons at the top replace the tab bar. The avatar opens Profile.
- Today: week strip and card stack. The due card has the countdown, "Yes, done", "Not yet" and Snooze. The notifications-off warning stays.
- Check in: 1 hour, 3 hours, tomorrow, another time, then "We'll ask again at…". No celebration screen; a haptic and the folded card confirm.
- Undo: 10 seconds on task answers. The answer is saved on the phone at once, but its upload waits. Closing the app or another answer ends the wait. Automatic misses have no Undo.
- Plans: days down the side, own squads below.
- Event: moving a plan still asks everyone else again, and has no Undo. Bench people show as "Waiting".
- Profile: score = on time / finished tasks, last 30 days, the same data as the three rings. The streak counts tasks, not days.

## Not included
Search, @handles, squads shared with members, group chat, custom font, per-task icons.

## Steps
1. `core/undo.ts`, `core/day.ts` with tests; hold and undo in `lib/store.ts`.
2. Theme, `components/ui.tsx`, `components/stack.tsx`, layouts.
3. Today, Check in, Plans, Event, Profile.
4. Docs, then all checks and a visual check of the web build.
