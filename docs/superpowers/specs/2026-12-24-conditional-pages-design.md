# Conditional pages

Status: draft for the owner, 2026-12-24. Size: a small change (panel and editor, no Android code).

## Intent

A page should be able to **stay out of the rotation when it has nothing to show**: a page of PC widgets while the
computer is off (today it shows "is offline" on every turn), or a morning page in the evening.

**Goals**
- Each page has a **Show** rule: always (the default), between two times of day, or while the selected computer answers.
- Automatic rotation skips a page whose rule fails.
- A swipe still reaches every page, and the dots still count every page.

**Non-goals**
- Days of the week, dates, or several windows per page.
- Choosing which computer a page waits for: it is the selected one, the one the PC widgets show.
- Leaving a page the moment its rule stops holding: it finishes its duration.
- Showing the rule in the editor's page list.

**Anti-goals**
- A panel stuck on a blank or missing page because every rule fails.
- A layout refused because a rule is malformed.
- Network traffic to the computers at night or with the screen off.

## Behaviour

- **Layout:** a page may carry `show`: `{when: "hours", from: "HH:MM", to: "HH:MM"}` or `{when: "pc"}`. No `show`,
  or anything malformed, means always. The window is `[from, to)` in the tablet's local time and may cross midnight,
  like the night schedule; equal times mean always.
- **Rotation:** when the current page has run its duration, rotation goes to the next page whose rule holds. If the
  current page is the only one whose rule holds, it runs its duration again. If no page's rule holds, all pages rotate as if there were
  no rules. Rules are read when a page is due, never on a timer of their own.
- **Swipes** go to the neighbouring page whatever its rule; it runs its duration, then rotation moves on.
- **The first page** shows when the panel starts, whatever its rule.
- **Computer:** the panel asks the app's `pc.list` every 10 seconds, only when a page has the rule and rotation is
  on, and not at night or with the screen off. `pc.list` answers from what the app already knows and probes a computer in the background at
  most every 30 seconds (docs/bridge.md), so a page can come or go about a turn late. The rule holds while the
  **selected** computer is online. Until the first answer, and outside the app, the state is not known and the page
  shows; with no paired computer it is skipped.
- **Slide:** the panel keeps the two neighbours of the current page painted off screen. The page rotation is about to
  show (5 seconds ahead, when its widgets are warmed) is now painted too, since it may not be a neighbour: three pages
  at most, for 5 seconds.
- **Editor:** the page panel gains a **Show** row under "Shown for": Always, At set hours (with From and To), When
  the PC is on.

## Calls made (owner may override)

- The selected computer, not "any paired computer": the PC widgets show the selected one.
- A rule that fails everywhere falls back to rotating every page, not to staying on one.
- New hours default to 08:00 to 18:00.
- No Android change: the app stores any schema-1 layout, and the panel already keeps a page's other fields.

## Testing

- Node (`tests/web/`): rotation skips, comes back, stays on the only page, falls back when no rule holds, swipes reach
  every page, `upcoming` names the page that will show; the rule itself (hours across midnight, computer on, off, not
  known); the layout keeps a well-formed rule and drops a malformed one.
- On the K1 (docs/device-checks.md, "Conditional pages"): a skip slides smoothly, the computer rule follows the agent,
  memory stays level.
