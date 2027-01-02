# Plan: Game Score Tracker (Phase 1)

- **Source:** `docs/spec.md` (approved 2026-11-16), `docs/intent.md`, `docs/mockup/*.dc.html`
- **Date:** 2026-11-17
- **Status:** Complete. Phase 1 released as 1.0.0 on 2026-11-18. All milestones M0–M14 and the fix PRs are built and checked by the owner on the iPhone and iPad. Decisions A-1 to A-6, A-12 and R-1 are settled (marked ✅). Every other item in §1 uses its proposed default.

## 0. How to read this plan

- There are 13 milestones (M0 to M12). Each one is a single branch and a single PR, and each leaves the app **installable and usable on an iPhone** before the next one starts.
- Every milestone lists the files it creates or changes, the order of work, the FRs and NFRs it covers, and the tests that prove it.
- Every PR has to pass the **Definition of done** in §4. Items in §1 marked ✅ were settled by the owner. The remaining proposed defaults stand unless the owner overrules them.

---

## 1. Spec issues to resolve first

Each issue has a proposed default. I'll build to the default unless the owner overrules it, and the spec should be amended to match.

### 1a. Ambiguities

| ID | Issue | Proposed default | Blocks |
| --- | --- | --- | --- |
| A-1 ✅ | **The neutral and dark-mode tokens are missing from §6.** CLAUDE.md says "tokens from spec §6 only", but §6 only says "white / near-black" and "neutral charcoal". The mockups use `#1F2430` (charcoal text and buttons), `#5F6470` (secondary text), `#E4E6EA` (borders), `#F2F3F5` (surfaces) and `#1E3A8A` (link hover). The mockups are light-only, so no dark values are given. | Add a neutral token table to §6 using the mockup values, plus dark equivalents (bg `#0B0B0D`, surface `#1C1C1E`, border `#2C2C2E`, text `#F2F3F5`, secondary `#A1A1AA`, charcoal button `#3A3A3C`). **Approved.** The table is now in spec §6. | M0 |
| A-2 ✅ | **The ×2 card in Flip 7 (C-7).** | **Confirmed** by the publisher's FAQ: ×2 doubles the number cards only, not the modifiers. No constant, and tests cover only this reading. | M8 |
| A-3 ✅ | **Official tie rules for Flip 7 and Dutch Blitz (C-4).** | **Resolved:** Dutch Blitz's official rule (if more than one player reaches 75 in the same hand, the highest score wins) matches FR-11 AC-1. FR-11 AC-1 is its generalization for handicap targets. Flip 7 uses FR-11 AC-1, and per its official FAQ a remaining tie defaults to "Play another round" for all players, repeated until the tie is broken (FR-11 AC-4). Shared win and the outside tie-breaker stay available. Any other exact tie goes to the tie screen (AC-3). | M7, M8 |
| A-4 ✅ | **"Fewest rounds to reach 200" (FR-8 AC-5, FR-14)** is unclear under handicap targets. Does it mean a total of 200, or the player's own target? | Count it only for players whose target was exactly 200, grouped by player count. Use the round in which their total first reached 200 or more. **Approved.** | M8, M10 |
| A-5 ✅ | **"Overall win comparison across all games" (FR-14 AC-1)** has no formula. Pooled win % lets the most-played game dominate, which goes against the intent ("fair, weighted by games played"). | **Approved:** the mean of the player's per-game win %, counting only games where they've reached the minimum. No "wins vs expected" figure in Phase 1. | M10 |
| A-6 ✅ | **How shared wins count in stats** isn't defined. | A shared win among k players counts as 1/k of a win for each of them in win %. History shows "Shared win". **Approved.** | M2, M10 |
| A-7 | **"Average margin" for the placement games** (Parcheesi, Monopoly) is undefined, since they have no scores. Margin is also undefined for Ticket to Ride. | Placement games: average placement only, no margin. Ticket to Ride: winner's score minus runner-up's. Target games: margin past target. | M10 |
| A-8 | **Head-to-head (FR-14 AC-4)**: it isn't said who "beats" whom in a game with several players. | In any game both played, whoever placed higher gets the H2H win. A shared placement counts as a tie. | M10 |
| A-9 | **FR-18 AC-3** ("Tapping a number directly opens the iOS number pad") reads as if it conflicts with the custom keypad in AC-2. | Use the custom keypad by default. Tapping the displayed value field focuses a hidden `<input inputmode="numeric">`, which brings up the iOS pad. Both routes write to the same value. | M6 |
| A-10 | **The Ticket to Ride final round after an edit.** If someone edits a logged turn so the trigger player's trains go back above 2, should the Final Round banner go away? Route buttons longer than the trains left aren't mentioned either. | Work out the final-round state again from the log after every edit. Disable any route length greater than the trains left. | M9 |
| A-11 | **Editing a finished Ticket to Ride game.** FR-12 AC-2 allows edits from History, but FR-7 AC-8 deletes the turn log. | A finished Ticket to Ride game can only edit the end-game breakdown: route points total, tickets, longest path. | M9 |
| A-12 ✅ | **Player range override against colors.** Ticket to Ride has 5 train colors and Parcheesi has 4 pawn colors, so an override past those limits breaks FR-4 AC-3. The palette also has only 8 colors, but Flip 7 is "2+". | The override can't go past the number of colors available: Parcheesi 4, Ticket to Ride 5, the rest 8. Flip 7's practical maximum is therefore 8. **Approved.** | M2 |
| A-13 | **Screens with no mockup:** tie screen, rounds list and round edit, More menu, pause state, notes sheet, cancel confirm, game detail, profile editor, player merge tool, Monopoly bankrupt and net worth, merge preview, and the 8-player Flip 7 layout. | Design these from existing mockup patterns (pills, charcoal bottom toolbar, sheets), then review them in each PR's screenshots. | various |
| A-14 | **Recharts has no chart in the mockups.** The Stats mockup uses only bars built from divs. | Use Recharts only for trend charts that come from FR-14 (for example, win % over time per game). Load it lazily on the Stats route so the main bundle stays small. | M10 |
| A-15 | **Guests' storage.** The model has `Player.isGuest`. | Guests are `Player` rows with `isGuest: true`. They're hidden from the Players screen and pickers, are exported, and are never counted in stats. | M2 |
| A-16 | **Parts of the mockup that aren't in the spec:** the Dutch Blitz "Blitz!" chip (blitz pile reaches 0), Results "Edit scores", and the tab bar (Home, History, Stats, Players) with Settings on Home. | Keep them. They're consistent with the spec and add nothing to the data model. | M3, M7 |

### 1b. Risks

| ID | Risk | Mitigation |
| --- | --- | --- |
| R-1 | **NFR-2 can't be met literally.** Dutch Blitz steppers need one tap per card (for example 12 taps for a Dutch pile of 12), and Flip 7 Number mode needs several digit taps. | Read NFR-2 as "one *entry* per player plus a confirm". Tapping a stepper's value opens the number pad (FR-18 AC-3), so 12 takes 2 taps. ✅ **Approved by the owner.** |
| R-2 | **8 players plus a keypad on a 375×667 screen.** Eight 56 px pills is about 500 px, and the Flip 7 keypad takes another ~300 px. | Rounds screen at 8 players: compact pills (still ≥44 pt), a scrolling list, and the keypad as a bottom sheet over the toolbar. The active player auto-scrolls into view. Screenshot it at 375×667 with 8 players. |
| R-3 | **Fonts in screenshot tests.** SF Pro Rounded isn't on Linux runners, so wrapping in CI won't match the iPhone exactly. | (1) Run Playwright in **WebKit** with a fallback font stack that's at least as wide as SF Rounded. (2) Add an automated `[data-nowrap]` check (§3) on top of the visual review. (3) Spot-check on a real iPhone in each milestone's manual check. |
| R-4 | **iOS PWA update behavior (FR-1 AC-2).** iOS standalone apps can keep an old service worker running. | `registerType: 'autoUpdate'`, an update check on `visibilitychange`, and a `skipWaiting` reload only when no game screen is active (game state is in IndexedDB anyway). Show the version in Settings so updates can be verified. |
| R-5 | **iOS data eviction (C-2).** | `navigator.storage.persist()` on first launch (FR-1 AC-3), export early (M4), and the backup reminder. |
| R-6 | **Timer accuracy when iOS suspends the app.** | Never count ticks. Store `startedAt`, `pausedDurationMs` and `pausedAt`, and derive elapsed time from the clock. Persist on `pagehide`. |
| R-7 | **Losing a game in progress** (the app gets killed). | Write every tap to Dexie straight away (the reducer then the repo). The screen reads with `useLiveQuery`, so there's no in-memory-only state. |
| R-8 | **GitHub Pages sub-path and deep links.** | `base: '/game-score-tracker/'`, a matching manifest `scope` and `start_url`, and `HashRouter` so a relaunch on any route never 404s. |
| R-9 | **Merge collisions (FR-16).** Merging two players who both appear in the same match would give one player two seats. | Block or skip merging players who appear in the same match, and show why. Tests cover it. |
| R-10 | **Committing user data by accident** (the repo is public, C-6). | Fixtures are synthetic and live only under `e2e/fixtures/`. `.gitignore` covers `*.backup.json` and `exports/`. A CI step fails if a JSON file with an export `schemaVersion` key appears outside fixtures. |
| R-11 | **Share sheet export on iOS.** | `navigator.share({ files })` where `canShare` allows it, otherwise a download through a Blob link. |

---

## 2. Architecture

```
index.html                  apple-mobile-web-app meta, theme-color (light/dark), viewport-fit=cover
vite.config.ts              base path, vite-plugin-pwa (manifest, Workbox precache)
(Tailwind v4: tokens live in src/styles/index.css, no tailwind.config)
src/
  main.tsx, App.tsx         HashRouter, tab layout, SW update hook
  styles/index.css          tokens + CSS variables for light/dark (prefers-color-scheme), reduced-motion rules
  db/
    schema.ts               Dexie db, versioned stores (players, matches, matchPlayers, rounds, turnLogs, settings)
    record.ts               newRecord()/touch()/softDelete(): uuid, createdAt, updatedAt, deletedAt (NFR-5)
    repos/*.ts              players, matches, rounds, turnLogs, settings
  domain/
    types.ts                Player, Match, MatchPlayer, Round, TurnLog, Settings, GameDefinition
    colors.ts               FR-4 assignment
    timer.ts                elapsed / pause math
    winner.ts               FR-11 ranking + tie detection (pure)
    stats/*.ts              FR-14 (pure, over plain arrays)
    backup/export.ts, restore.ts, merge.ts   FR-15/16 (pure planners + thin Dexie appliers)
  games/
    registry.ts             GameDefinition[] (FR-3 AC-1 ranges, targets, pieceColors, tieBreakers)
    parcheesi/ monopoly/ dutchBlitz/ flip7/ ticketToRide/
      definition.ts, scoring.ts (pure), scoring.test.ts
  components/               PlayerPill, Button, BottomToolbar, TabBar, Stepper, Keypad, Sheet,
                            ConfirmDialog, TimerChip, Podium, TieScreen, EmojiPicker, ColorPicker, NoWrap
  screens/                  Home, GamePicker, GameSetup, PlacementScoring, RoundsScoring, RoundsList,
                            TtrTurns, TtrEndGame, Results, History, MatchDetail, Stats, Players,
                            PlayerEdit, Settings
  dev/seed.ts               synthetic fixture loader, only in test builds (import.meta.env.MODE === 'test')
e2e/
  screens.spec.ts           one test per screen x 3 viewports x 2 themes
  helpers/noWrap.ts         automated wrap/overflow assertions
  fixtures/*.ts             synthetic players and matches
.github/workflows/ci.yml    typecheck, lint, vitest, playwright (webkit) on PRs
.github/workflows/deploy.yml build + deploy to Pages on push to main
```

Principles: scoring and stats are **pure functions** tested in Vitest. Screens are thin. Every write goes through `record.ts`, so the sync-ready fields are never forgotten.

---

## 3. Testing approach (applies to every milestone)

- **Vitest:** colocated `*.test.ts` for everything in `domain/` and `games/*/scoring.ts`, using `fake-indexeddb` for repo tests.
- **Playwright (NFR-7):** projects for `iphone-375` 375×667, `iphone-390` 390×844 and `ipad-820` 820×1180, each run with `colorScheme: 'light'` and `'dark'`, so 6 renders per screen. CI runs them in **WebKit and Chromium**, with reduced motion forced on for stable images. Screens are seeded through test-only hooks (`src/dev/testHooks.ts`, left out of production builds) and reached through hash routes.
  - Text is rendered with Inter, a test-only stand-in font whose widths are close to SF Pro (R-3), so wrapping checks give the same result on every machine.
  - Every screenshot is saved as a CI artifact (`screenshots/<project>/<screen>.png`) and reviewed before merge. *(Changed in M0: no committed pixel baselines. WebKit baselines can't be generated outside CI, and the automated checks below catch the layout faults that matter.)*
  - The `noWrap` helper runs on every screen:
    1. every `[data-nowrap]` element has a single line box (`getClientRects().length === 1` and height ≤ 1.5× line-height),
    2. there's no horizontal page scroll (`scrollWidth ≤ innerWidth`),
    3. no `[data-nowrap]` element is clipped unless it has the `truncate` class,
    4. every `button` and `[role=button]` is at least 44×44 px,
    5. *(added in M7)* no fixed label is truncated or spills out of its button, chip or pill. Only text people type (marked `data-user-text`, such as player names) may end in an ellipsis.
  - Every short label (buttons, chips, pills, tile and stat labels, toolbar items) gets `data-nowrap`, through the shared components.
- **Manual iPhone check:** each PR description includes a short device checklist, run on the deployed preview after merge, before the next milestone starts.

## 4. Definition of done (every PR)

1. Typecheck, lint, Vitest and Playwright pass in CI.
2. I've looked at the screenshots for every new or changed screen and fixed any wrapping, overflow or clipping (NFR-6 order: shorten, re-layout, truncate).
3. Animations respect `prefers-reduced-motion` (FR-19 AC-3).
4. No user data in the diff.
5. Deployed to Pages, and the milestone's iPhone check passes.

---

## 5. Milestones

### M0 · Foundation: installable empty app

**Usable result:** add it to the Home Screen from the Pages URL and launch it full-screen in airplane mode. The tab bar shows empty Home, History, Stats and Players screens.

**Covers:** FR-1 (AC-1, AC-2, AC-3), NFR-1, NFR-3, NFR-4, NFR-5 (schema), NFR-6 and NFR-7 (harness), FR-19 AC-3 (global reduced-motion rule), A-1, R-3, R-4, R-8, R-10.

**Order of work:**
1. Scaffold Vite + React + TS, ESLint, Prettier and `.gitignore`.
2. Tailwind v4 tokens in `src/styles/index.css` (CSS-first config, default palette cleared), holding only the §6 palette plus the A-1 neutrals in light and dark. Font stack `ui-rounded, 'SF Pro Rounded', system-ui`, plus the `tabular-nums` utility.
3. Shared primitives: `Button` (charcoal), `BottomToolbar`, `TabBar`, `PlayerPill` (white text on color), `NoWrap`.
4. Dexie `schema.ts` v1 with every table, `record.ts`, and the Settings singleton.
5. vite-plugin-pwa: manifest, icons and the update flow. `storage.persist()` on first launch.
6. HashRouter, the tab layout and empty-state screens.
7. Vitest and Playwright config, the `noWrap` helper, and the seed hook.
8. GitHub Actions `ci.yml` and `deploy.yml`, plus the Pages setup.

**Files:** `package.json`, `vite.config.ts`, `tsconfig.json`, `eslint.config.js`, `index.html`, `public/icons/*`, `src/main.tsx`, `src/App.tsx`, `src/styles/index.css`, `src/db/schema.ts`, `src/db/record.ts`, `src/db/repos/settings.ts`, `src/components/{Button,BottomToolbar,TabBar,PlayerPill,NoWrap}.tsx`, `src/screens/{Home,History,Stats,Players}.tsx` (empty states), `vitest.config.ts`, `playwright.config.ts`, `e2e/helpers/noWrap.ts`, `e2e/screens.spec.ts`, `.github/workflows/{ci,deploy}.yml`, `.gitignore`, `docs/spec.md` (only if token values change during build).

**Tests:**
- Vitest: `record.test.ts` (uuid and timestamps set, `touch` bumps `updatedAt`, `softDelete` sets `deletedAt`). `schema.test.ts` (opens with fake-indexeddb, all stores exist).
- Playwright: 4 empty screens × 6 renders, with noWrap passing. A test that the manifest is served with the correct `scope` and `start_url`. An offline test: load, then `context.setOffline(true)`, then reload, and the app still renders.
- Manual: install on iPhone, airplane mode, relaunch. Push a trivial change and confirm the app picks it up on next launch.

### M1 · Player profiles

**Usable result:** create, edit and delete the family's profiles.

**Covers:** FR-2 AC-1, AC-2 (the flag only; stats come in M10), the emoji part of §6.

**Order:** players repo (CRUD + soft delete), then `EmojiPicker` and `ColorPicker` (8-color palette), then the `PlayerEdit` sheet, then the Players list (mockup `Players.dc.html`, with stats columns showing "–" until M10).

**Files:** `src/db/repos/players.ts`, `src/domain/types.ts`, `src/components/{EmojiPicker,ColorPicker,Sheet,ConfirmDialog}.tsx`, `src/screens/{Players,PlayerEdit}.tsx`, `e2e/fixtures/players.ts`.

**Tests:**
- Vitest: repo create, update and soft-delete. The list excludes deleted and guest players. Hide-from-stats is persisted.
- Playwright: Players list (4 and 8 profiles, one hidden), the PlayerEdit sheet, and the delete confirm.
- noWrap on long names (for example, "Christopher") in pills: truncates with an ellipsis.

### M2 · Game setup + Parcheesi end to end

**Usable result:** play and finish a real Parcheesi game. The result is saved.

**Covers:** FR-2 AC-3 (guests), FR-3 (AC-1, AC-4; AC-2 and AC-3 are stored generically and exercised in M7 and M8), FR-4 (AC-1 to AC-3), FR-5 AC-3 (cancel), AC-4 (undo), AC-5 (first player shown), FR-6 (AC-1 to AC-4), FR-11 AC-3 (tie screen component), FR-12 (AC-1 static podium, AC-2 finalize), FR-18 AC-1 (Stepper), A-6, A-12, A-15.

**Order:**
1. `games/registry.ts` with all 5 definitions.
2. `domain/colors.ts` (assign the next free color, palette and piece sets).
3. `GamePicker`.
4. `GameSetup`: select players, add a guest, drag to reorder plus Randomize, first player, range enforcement with override (capped per A-12), and per-game settings.
5. Matches repo (create, inProgress, cancel), with the timer started at Start.
6. `parcheesi/scoring.ts` (stepper → auto-placement → the last player placed automatically).
7. `PlacementScoring` screen with undo and cancel.
8. `domain/winner.ts` (ranking and tie detection), `Results` with a static `Podium`, then Finalize. *(Changed: `TieScreen` moved to M6, since Parcheesi can't tie. The basic In progress card on Home moved here from M3, so a started game can be resumed.)*

**Files:** `src/games/registry.ts`, `src/games/parcheesi/*`, `src/domain/{colors,winner,timer}.ts`, `src/db/repos/matches.ts`, `src/components/{Stepper,Podium,TieScreen,TimerChip}.tsx`, `src/screens/{GamePicker,GameSetup,PlacementScoring,Results}.tsx`.

**Tests:**
- Vitest:
  - `colors.test.ts`: a profile color clash gives the next free color, a manual change only to an unused color, Ticket to Ride and Parcheesi piece sets, never a duplicate (property test over random player sets).
  - `registry.test.ts`: every range and default target.
  - `parcheesi/scoring.test.ts`: places assigned in the order players reach 4, the last player placed automatically, undo un-places a player, steps clamped to 0–4.
  - `winner.test.ts`: placement winner, and a shared-win flag.
  - `timer.test.ts`.
- Playwright: GamePicker, GameSetup (4 players with a guest, the color-changed note, and an override warning), Placement mid-game (mockup state), Results.

### M3 · Game lifecycle and Home

**Usable result:** pause, save and exit, and resume Parcheesi from Home. Notes work, and Home lists recent games.

**Covers:** FR-5 (AC-1, AC-2, AC-6), FR-3 AC-4 (paused time excluded), the Home mockup (In progress card, Recent games), A-16 (Settings button on Home), R-6, R-7.

**Order:** pause and resume in the timer and repo, then the pause overlay, then Back pausing and returning Home (FR-5 AC-2; Save and Exit was dropped after batch 1 review), then the In progress card's progress line, then the notes sheet (in game and on Results), then Recent games.

**Files:** `src/domain/timer.ts`, `src/db/repos/matches.ts`, `src/components/{MoreMenu,NotesSheet}.tsx`, `src/screens/Home.tsx`, scoring screens (toolbar wiring).

**Tests:**
- Vitest: elapsed time excludes paused intervals across several pauses. Resuming after a simulated suspend (clock jump) gives the correct elapsed time. Cancelled matches are excluded from recents.
- Playwright: Home with an In progress card and recents, Home empty, the pause state, the notes sheet. An e2e test: start Parcheesi, tap Back, reload, then resume to the same state.

### M4 · Backup: export, restore, reminder, Settings

Pulled early because real data now exists (C-2, R-5).

**Usable result:** back up to Files or AirDrop and restore on another device.

**Covers:** FR-15 (AC-1, AC-2), FR-17 AC-1, the Settings mockup (the statsMinGames stepper is stored now and used in M10), R-10, R-11.

**Order:** `backup/export.ts` (all tables including soft-deleted rows, plus `schemaVersion`), then `restore.ts` (validate, confirm, replace in a transaction), then share-sheet export, then `lastBackupAt` and the reminder logic, then the Settings screen and the Home reminder banner.

**Files:** `src/domain/backup/{export,restore,format}.ts`, `src/db/repos/settings.ts`, `src/screens/Settings.tsx`, `src/components/BackupBanner.tsx`, `.github/workflows/ci.yml` (the R-10 guard).

**Tests:**
- Vitest: export then restore round-trips identically (soft-deleted rows included). Restore rejects a bad or future `schemaVersion`. Reminder fires after N games or 1 month, and not before.
- Playwright: Settings, the restore confirm, the Home reminder banner.

### M5 · History and game detail

**Usable result:** browse past Parcheesi games, filter them, open one and edit it.

**Covers:** FR-13 (AC-1, AC-2), FR-12 AC-2 (edit a finished game), FR-2 AC-1 (deleted players still show in history).

**Order:** history query (finished games, newest first, filters by game and player), then `History` (grouped by week and month, as in the mockup), then `MatchDetail` with a per-game breakdown renderer registry, then editing through the game's scoring screen in "edit finished" mode, which works out the winner again.

**Files:** `src/db/repos/matches.ts` (queries), `src/screens/{History,MatchDetail}.tsx`, `src/games/*/Breakdown.tsx` (Parcheesi now, the rest added in each game's milestone).

*Built (M5):* editing works on a draft copy and saves with `saveFinishedEdit`. For Parcheesi, the editor uses the game's entry log: Undo steps back to reopen places, and Save needs a complete finishing order. Home's Recent games rows and "See all" now open History.

**Tests:**
- Vitest: filter and sort query, and soft-deleted players still resolve in history.
- Playwright: History (all, filtered, empty), MatchDetail for Parcheesi (with notes and with a deleted player).

### M6 · Monopoly + custom keypad

**Usable result:** play Monopoly to the last player standing, or end it early by net worth.

**Covers:** FR-10 (AC-1 to AC-4), FR-18 (AC-2 base keypad, AC-3 native pad), A-9.

Also adds the generic `TieScreen` (FR-11 AC-3), used first for a Monopoly net-worth tie (moved from M2).

**Order:** `Keypad` component (digits, delete, slots for game keys) with a hidden numeric input, then `monopoly/scoring.ts` (bankrupt order with timestamps, last one standing, early-end ranking), then the Monopoly variant of `PlacementScoring` (Bankrupt button), then the early-end net worth entry and drag ranking, then the Monopoly breakdown.

**Files:** `src/components/Keypad.tsx`, `src/games/monopoly/*`, `src/screens/{PlacementScoring,MonopolyEndEarly}.tsx`.

*Built (M6):* the end-early net worth, order and tie decision are one entry in `Match.log`, so Undo and editing from History both work. A shared outcome layer (`games/outcome.ts`) now drives Results, History and the editor for every game, and `SortableList` holds the drag-to-reorder used for ranking.

**Tests:**
- Vitest: bankruptcy order sets placements from the bottom up. The last remaining player wins. Early end ranks remaining players by net worth above bankrupt players, and a manual reorder is kept. Undo of a bankruptcy. Length excludes pauses.
- Playwright: Monopoly mid-game at 8 players at 375×667 (R-2), net worth entry with the keypad, the drag ranking screen, and the breakdown.

### M7 · Dutch Blitz + the Rounds template

**Usable result:** play Dutch Blitz with handicap targets to a winner.

**Covers:** FR-9 (AC-1 to AC-3), FR-3 AC-2 (per-player targets), FR-5 AC-4 (open and edit any past round), FR-11 AC-1 (margin then total, then the tie screen), A-3, A-16 ("Blitz!" chip), R-1, R-2.

**Order:**
1. Generic rounds engine: `Round` repo, confirm, undo the last round, edit round N, recompute totals.
2. `dutchBlitz/scoring.ts`.
3. `winner.ts` target-game rules.
4. `RoundsScoring` screen with Dutch and Blitz steppers (value tap opens the number pad) and a live round score.
5. `RoundsList` and the edit sheet.
6. Per-player target editing in setup.
7. Results showing margins.

**Files:** `src/db/repos/rounds.ts`, `src/domain/rounds.ts`, `src/games/dutchBlitz/*`, `src/screens/{RoundsScoring,RoundsList}.tsx`, `src/screens/GameSetup.tsx`, `src/domain/winner.ts`.

*Built (M7):* the draft round is held on screen and saved on every change. It never reloads from database updates, which can arrive late and overwrite newer taps; only Confirm (start blank) and Undo (load the reopened round) replace it. This fixed two races found by the tests. Results waits for a tie decision when one is needed. Finished rounds games are edited round by round from History.

**Tests:**
- Vitest:
  - Round score is Dutch ×1 − Blitz ×2.
  - The game ends after the round in which anyone reaches their target, not mid-round.
  - Winner: largest margin past own target. A margin tie goes to the higher total. A full tie goes to the tie screen.
  - Editing a past round recomputes totals and can change the winner or the end state.
- Playwright: Dutch Blitz at 4 players (mockup) and at 8 players at 375×667, RoundsList, the round edit sheet, setup with handicap targets, Results with margins and the 250 handicap note.

### M8 · Flip 7

**Usable result:** play a full Flip 7 game in either entry mode.

**Covers:** FR-8 (AC-1 to AC-5), FR-11 AC-4 (Flip 7 tie, play another round), FR-3 AC-3 (entry mode, changeable mid-game), FR-5 AC-5 (dealer rotation), FR-18 AC-2 (Next player, Bust and Flip 7! keys), A-4, R-2.

**Order:** `flip7/scoring.ts` (number mode, cards mode, duplicate means bust, auto Flip 7 detection), then keypad game keys, then the Number/Cards toggle and the card grid, then dealer rotation, then the "fewest rounds to 200" record, then the breakdown.

**Files:** `src/games/flip7/*`, `src/components/{Keypad,CardGrid}.tsx`, `src/screens/RoundsScoring.tsx`.

*Built (M8):* the entry mode is a game setting that can be switched from the keypad at any time. The round being entered is held on screen as in M7. "Play another round" is an entry in `Match.log` after the confirmed round count, so editing the rounds re-evaluates it. Rounds logic for all target games now lives in `games/rounds.ts`.

**Tests:**
- Vitest:
  - Number mode: score, Bust gives 0, the Flip 7! box adds +15.
  - Cards mode: sum of numbers, ×2 doubles number cards only, never modifiers (A-2), modifiers, 7 unique numbers gives +15 and auto-detection, a duplicate tap asks to bust.
  - Switching mode mid-game keeps earlier rounds.
  - Tie on margin and total: the tie screen defaults to "Play another round". It continues with all players, the winner is decided again after that round, and it repeats when the tie remains (FR-11 AC-4). Shared win and the outside tie-breaker are still offered.
  - Dealer rotates every round.
  - flip7Count. Fewest rounds to 200, grouped by player count (A-4).
- Playwright: Main mockup state (Number mode with the keypad), Cards mode, the bust prompt, 8 players at 375×667 with the keypad sheet, and Results.

### M9 · Ticket to Ride

**Usable result:** track a whole Ticket to Ride game turn by turn, then score it at the end.

**Covers:** FR-7 (AC-1 to AC-8), FR-11 AC-2 (tickets, then longest path, then the tie screen), FR-4 AC-2 (train colors, black outline in dark mode), A-10, A-11.

**Order:**
1. `ticketToRide/scoring.ts` (route table, trains, final-round state machine derived from the log).
2. TurnLog repo.
3. `TtrTurns` screen (current player, route buttons disabled above trains left, draws, scoreboard, last turns).
4. Turn log sheet with editing.
5. Final Round banner.
6. `TtrEndGame` (tickets per player, longest path with multiple picks allowed, running total).
7. Tie-breakers, then finalize, which deletes the turn log and keeps the breakdown.

**Files:** `src/games/ticketToRide/*`, `src/db/repos/turnLogs.ts`, `src/screens/{TtrTurns,TtrEndGame}.tsx`, `src/components/TurnLogSheet.tsx`, `src/domain/winner.ts`.

*Built (M9):* the turn log is one TurnLog record per game, replayed by `ttrState`. End-of-game tickets and the longest path are saved to each seat's `details` as they're entered (held on screen as in M7). Finalize soft-deletes the turn log in the same transaction. The tie decision is the latest `tieDecision` entry, and it is ignored if it no longer matches the tied players.

**Tests:**
- Vitest:
  - Route points are 1, 2, 4, 7, 10, 15, and each route subtracts its trains.
  - A player ending a turn at ≤2 trains triggers the final round. Every player, the trigger player included, gets exactly one more turn.
  - Editing the log recomputes the final round (A-10).
  - Ticket ±value. Longest path gives +10 to each tied player.
  - Tie-breaks: total, then completed tickets, then longest path, then the tie screen.
  - Finalize removes the TurnLog and keeps `details`.
- Playwright: turn tracker (mockup state), the Final Round banner, the turn log sheet, end-game entry (mockup), 5 players at 375×667, and dark mode with a black player pill outlined.

### M10 · Stats

**Usable result:** per-game and overall stats, head-to-head, and game-specific records.

**Covers:** FR-14 (AC-1 to AC-5), FR-2 AC-2 and AC-3 (hidden players and guests excluded), the Players-screen stat columns, A-5 to A-8, A-14.

**Order:** pure `stats/` modules (win %, average margin, average placement, eligibility by minimum games, H2H, the game-specific stats), then the `Stats` screen (game chips, win rate bars, "3 of 5 games played", H2H picker, records), then the Players-screen columns, then a lazy-loaded Recharts trend chart.

**Files:** `src/domain/stats/{core,eligibility,headToHead,perGame}.ts`, `src/screens/{Stats,Players}.tsx`, `src/components/charts/WinTrend.tsx`.

*Built (M10):* `domain/stats.ts` holds every figure as a pure function over plain game records (`db/repos/stats.ts` loads them). Recharts is lazy-loaded in its own chunk, and Workbox still precaches it for offline use. The chip rows on Stats and History wrap rather than scroll sideways, so no chip sits off screen.

**Tests:**
- Vitest, over a synthetic history:
  - Rates, not totals. Shared wins count 1/k.
  - Eligibility at the minimum and at the minimum − 1. Changing the setting changes who's shown.
  - Hidden players and guests are excluded. Deleted players are kept in history but not in leaderboards.
  - H2H counts only games both played.
  - Each game-specific stat: Parcheesi pawns, Ticket to Ride completion rate and longest-path wins, Flip 7 count, bust rate and fewest rounds, Dutch Blitz rounds, Monopoly length.
  - The overall figure is the mean of per-game win % over eligible games only (A-5).
- Playwright: Stats for every game, Stats empty or under the minimum, H2H, Players with stats.

### M11 · Merge import and player merge

**Usable result:** combine the iPhone and iPad histories safely.

**Covers:** FR-16 (AC-1 to AC-4), R-9.

Also adds the Settings "Merge a file" button (moved from M4).

**Order:** pure `merge.ts` planner (new, skip, conflict with newer `updatedAt` winning, deletions carried over) for each table, then the preview counts, then an automatic backup (an export kept in an IndexedDB `backups` store, keeping the last 3), then apply in one transaction, then detect same-name players and show "Merge these?", then the Settings player-merge tool (reassign MatchPlayers, soft-delete the duplicate, block same-match collisions).

**Files:** `src/domain/backup/{merge,playerMerge}.ts`, `src/db/schema.ts` (v2: `backups` store, plus a migration test), `src/screens/{MergePreview,PlayerMerge,Settings}.tsx`.

*Built (M11):*
- The merge is planned by a pure function (`domain/backup/merge.ts`): previewed against the current data, then planned again and applied inside one transaction, after the automatic backup.
- The guarantees asked for are each tested: a backup before applying, a preview that changes nothing, and a second run that changes nothing (in Vitest, and in Playwright by comparing the whole database before and after).
- The global Reduce Motion rule now switches transitions and animations off entirely instead of shortening them, found when a frozen-clock test caught a colour transition stuck mid-way.

**Tests:**
- Vitest:
  - Disjoint merge. Identical-ID skip. A conflict where the newer one wins, both ways. Deletions on either side carry over.
  - Preview counts match what's applied. A backup is created before apply. Merging is idempotent (merging twice changes nothing).
  - Same-name detection. Player merge rewrites references. Collision blocked.
  - Dexie v1 → v2 migration keeps all data.
- Playwright: merge preview, the "Merge these?" prompt, the player-merge tool.

### M12 · Motion, celebrations, final audit

**Usable result:** the finished feel. Phase 1 is complete.

**Covers:** FR-19 (AC-1 to AC-3), FR-12 AC-1 (animated podium), C-3 (light tap feedback where supported), plus a full NFR audit.

**Order:** a `useReducedMotion` hook and a motion utility, then score count-up and pill reordering (FLIP technique), then the lead-change crown, then the celebrations (Flip 7, Ticket to Ride final round, Monopoly bankruptcy, all 4 Parcheesi pawns home), then the podium animation. Last, a full screenshot pass of all 13 mockup screens plus the extras in A-13, checked against NFR-6, and a 44 pt audit.

**Files:** `src/hooks/useReducedMotion.ts`, `src/components/{CountUp,Celebration,Crown}.tsx`, `src/components/{PlayerPill,Podium}.tsx`, scoring screens.

*Built (M12):* the motion is CSS keyframes (celebrations, crown, podium), the Web Animations API (rows sliding, using FLIP) and a requestAnimationFrame count-up. The CSS is switched off by the global Reduce Motion rule; the JavaScript checks `useReducedMotion`. Icons given an `aria-label` are no longer hidden from VoiceOver (the Leader and Winner crowns).

**Tests:**
- Vitest: lead-change detection (which player gets the crown), and the event → celebration mapping.
- Playwright: with reduced motion set, there are no running animations (`document.getAnimations().length === 0` after interactions). Final-frame screenshots of the podium and celebrations. The complete NFR-7 matrix for every screen.
- Manual: a full game of each of the five on an iPhone (the intent's success criteria) and an iPad layout check.

---

### M13 · Flip 7 entry, colors, stats, Ticket to Ride ticket keypad

**Usable result:** Flip 7 is played on the card selector (mockup `Flip7Cards`), with any score typed from the keypad (`Flip7Keypad`). There are new Flip 7 stats, and tickets can be marked from the keypad.

**Covers:** FR-3 AC-3, FR-8 (AC-1, AC-2, AC-7 to AC-9), FR-7 AC-6, FR-14 AC-5, §6 Flip 7 tokens.

**Order:**
1. Flip 7 tokens, limited to the Flip 7 entry components.
2. The card selector (number and modifier cards, Bust, Clear, Next player, the sum line).
3. The round-score chip on each pill, which opens the keypad, with Back to cards.
4. Remove the entry-mode setting from setup and play. Old saved games load unchanged.
5. The past-round editor opens on the keypad.
6. Per-player Flip 7 rate and bust rate (% of rounds played, minimum-games rule).
7. Completed and Failed on the ticket keypad.

**Files:** `src/games/flip7/{CardsPad,Flip7Row,Flip7Keypad}.tsx`, `src/screens/{Flip7Scoring,GameSetup}.tsx`, `src/games/RoundEditor.tsx`, `src/styles/index.css` (Flip 7 tokens), `src/domain/stats.ts`, `src/screens/Stats.tsx`, `src/games/ticketToRide/FinalForm.tsx`.

*Built (M13):*
- One `EntryPanel` (card selector plus keypad) is shared by play and the past-round editor.
- Each round entry keeps the mode it was made with (cards or typed), so saved rounds of either kind load and save unchanged. The old `entryMode` setting is ignored, not deleted. Opening a cards round in the editor shows its score on the keypad, and saving without a change keeps the cards.
- The Flip 7 tokens live in `games/flip7/tokens.ts`, used only by the entry panel.

**Tests:**
- Vitest: the new stats (rates over rounds played, the minimum-games rule); old saved rounds (number and cards raw entries, and an old `entryMode` setting) still score and load.
- Playwright: the keypad opens from a score chip and Back to cards returns; the card colors match the tokens; the ticket keypad's Completed and Failed set the status; an old saved Flip 7 game loads and plays; NFR-6 and 44 pt at every size.

### M14 · iPad landscape and keyboard shortcuts

**Usable result:** the app works well on the iPad in landscape with a keyboard. Two-pane scoring, side-by-side History and Stats, and FR-20 shortcuts.

**Covers:** NFR-3 (landscape), NFR-7 (1180×820), FR-20.

**Order:**
1. Add the 1180×820 landscape project to the screenshot matrix.
2. Two-pane scoring layouts (players and scoreboard left, entry panel right) for Flip 7, Dutch Blitz, Ticket to Ride, Parcheesi and Monopoly.
3. History and Stats list beside detail.
4. A shared shortcut layer (a registry where screens register keys; ignored while typing except Enter and Esc).
5. Each game's keys.
6. The ? overlay listing the active keys.
7. Visible focus rings.
8. Check ⌘Z and Space in the installed app and record any alternatives in the spec.

**Files:** `src/hooks/useShortcuts.ts`, `src/components/ShortcutsOverlay.tsx`, the scoring screens, `src/screens/{History,Stats}.tsx`, `src/styles/index.css`, `playwright.config.ts`.

**Tests:**
- Playwright: a keyboard test per game covering the main shortcuts, the ? overlay, and that shortcuts don't fire while typing in a text field.
- The full screenshot matrix, now with landscape.

**Built (M14):**
- `useLandscape()` (`(min-width: 1024px) and (orientation: landscape)`) switches each scoring screen to a separate two-pane tree (`TwoPaneGame`), so portrait and iPhone layouts are untouched. Flip 7 shows the player rows left and the entry panel right. Dutch Blitz, Parcheesi and Monopoly show a compact standings list left and the per-player entry cards right. Ticket to Ride shows the current turn, scoreboard and last turns left, and the route and draw buttons right.
- History selects a game in place and shows its detail beside the list (`MatchDetailPanel`). Stats lists the games down the left, with game counts, and shows the selected game's stats on the right.
- The shortcut layer is `src/hooks/useShortcuts.ts` (layers pushed by screens, panels and sheets; a sheet or dialog is a modal layer that hides the ones below it) and `src/components/ShortcutsOverlay.tsx` (the one key listener and the ? overlay). The overlay lists what's live when it opens.
- Focus rings: a 3 px outline in the Text color on keyboard focus (`:focus-visible`), for buttons and tabs. Text fields keep their own focus look.
- Playwright: `ipad-1180` joins the screenshot matrix (light and dark, both browsers), plus a `shortcuts-overlay` screen. `keyboard.spec.ts` runs in a `<browser>-keyboard` project at 1180×820. Vitest covers the registry.
- Decisions are in spec FR-20 AC-7.

### M15–M20 · Custom decks and table mode (FR-21, 2026-12-31)

Each milestone is one PR. CLAUDE.md's definition of done applies: tsc, lint, Vitest, the full Playwright run, reviewed screenshots, no wrapped labels, 44 pt targets and the ring check.

**Screenshot matrix for every milestone:** 375×667, 390×844 and 1180×820, in light and dark. The table screens also run with 2, 3 and 4 players.

#### M15 · Deck model, builder, shuffle, storage, backup and merge (no UI)
- **Code:**
  - `src/domain/decks/` with `types.ts`, `build.ts` (`expandRange`, `addRange`, `totalCards`, the 500 cap, `duplicateDeck`, `toCards` expanding types into a card list), `presets.ts` (Standard 52) and `shuffle.ts` (seeded PRNG plus Fisher–Yates; the runtime seed comes from `crypto.getRandomValues`).
  - Dexie **v3** adds `decks: 'id, updatedAt'`.
  - `src/db/repos/decks.ts` through `record.ts`.
  - `domain/backup/format.ts`: SCHEMA_VERSION 2 and `decks`, still accepting version 1.
  - `MERGED_TABLES` gets `decks`, and the preview counts new decks.
- **Unit tests:**
  - Ranges: ascending, descending, steps of 2 and 3, negatives (−5 to 5), ranges through 0, prefixes and suffixes ("+2"…"+10", "×2"), the 4-character refusal, the "−" sign.
  - Counts: a count of 0 is kept in the list but out of the cards; the 500 cap applies to + and to Add range.
  - Duplicating a deck or a type gives new ids.
  - The Standard 52 preset has 52 cards.
  - Shuffle: the same seed gives the same order, and the result is a permutation.
  - Backup and merge: export and restore round trip, a version 1 file restoring with no decks, merges adding, keeping and taking decks by `updatedAt`, soft deletes carrying over, and a second merge changing nothing.

#### M16 · Decks list and deck editor
- **Screens:** `src/screens/Decks.tsx` and `src/screens/DeckEditor.tsx`, at routes `/decks` and `/decks/:deckId/edit`.
- **Components:** `src/components/DeckCard.tsx`.
- **Reused:** the Decks button on Home, `SortableList`, `CountStepper`/`Stepper`, the palette color picker in `Pickers.tsx`, `Sheet` (Add range), `ConfirmDialog`, `NoWrap`.
- **Playwright** (`decks.spec.ts`):
  - Create a deck with Add card and two ranges (one with cycling colors), then reorder, duplicate a type, set a count to 0, and save.
  - The list shows the right total.
  - Duplicate a preset, edit the copy, delete it with confirm.
  - The preset has no Edit.
  - Hitting the 500 cap.
  - The unsaved-changes confirm.
- **Screenshots:** decks-list, deck-editor (with 4-character labels), add-range, cap-reached.

#### M17 · Solo play
- **Code:** `src/screens/DeckSolo.tsx` (`/decks/:deckId/play`, presets by key). The state is a small pure reducer in `src/domain/decks/solo.ts`.
- **Unit tests:** flip, Undo returning the card to the top, Shuffle in, Reset, flipping from an empty deck.
- **Playwright:** flip several cards, check the strip order, Undo, Shuffle in, Reset (with its confirm), the empty-deck state.
- **Screenshots:** solo-fresh, solo-mid, solo-empty.

#### M18 · Table engine (pure, no UI)
- **Code:** `src/domain/decks/table.ts`, a reducer over `{ deck, discard, hands, status, active, starter, round, last }`.
  - **Actions:** draw, goOut, discard, give, deal(n, to), putOut(to), skip, endRound, undo.
  - Undo keeps a snapshot of the state before the last action.
  - Also exports `acceptTap(lastAt, now)` for the 500 ms debounce.
- **Unit tests:** one or more per rule.
  - Turn order clockwise from the starter, skipping players who are out (including several in a row).
  - Draw passes the turn; going out passes the turn; Discard, Give and Deal don't.
  - A deal of 1, 2 or 3 cards to yourself or another player, in order.
  - Put out on yourself (passes the turn) and on another player (keeps it). Players who are out can't receive a Give, Deal or Put out.
  - Skip.
  - Everyone out enables End round but doesn't end the round. End round moves every hand to the discard pile, brings everyone back, and makes the next starter the player after the last one. Undo end round restores everything.
  - Undo for every action restores the exact previous state, deck order included. Undo works one step only. An undone draw puts the same card back on top.
  - An empty deck reshuffles the discard pile (seeded, so testable), during a draw and in the middle of a deal. With no cards anywhere, nothing happens.
  - The debounce accepts a tap at 500 ms and rejects one at 499 ms.

#### M19 · Table setup, Seats, layouts, draw and go out
- **Code:**
  - `src/screens/TableSetup.tsx` reuses the setup player picker and first-player choice.
  - `src/screens/Table.tsx` (`/decks/:deckId/table`) with `TableArea.tsx` (rotation, ring, lighter active background, status tag, hand, newest-card highlight).
  - The Seats step.
  - The center deck button (opens nothing yet).
  - Draw on tap with the debounce.
  - Hold to go out, with a pointer-position ring built from the existing `HoldButton` timing.
  - Wake lock (`src/hooks/useWakeLock.ts`).
  - The leave confirm.
- **Playwright** (`table.spec.ts`):
  - Setup with seats: rotating each area changes its transform.
  - Only the active area draws.
  - A double tap within 500 ms draws once.
  - A hold of 0.6 s goes out; releasing at 0.3 s doesn't; holding a card does nothing.
  - The turn order skips players who are out.
  - Back asks to confirm.
- **Screenshots:** table-seats, table-play and table-hold-ring, for 2, 3 and 4 players. Every area is checked by `expectLayoutClean`, including rotated areas.

#### M20 · Card actions, center menu, undo, end of round, reshuffle
- **Code:**
  - Lift, then Discard, Give or ✕.
  - The center menu: Deal to… (count picker, "Tap to deal N" targets, the paced animation, "Dealt N by [Name]"), Put out… and Skip.
  - The labeled Undo button on the acting player's area.
  - The "Everyone's out · End round" box facing each side, and "Undo end round".
  - The "Reshuffled" and "No cards left" notes.
- **Playwright:** a full round with 3 players. Draw, lift and discard, give, deal 2 to another player and check the turn stays, put out, skip, undo each kind once, everyone out, end round, undo end round, end round again, and check the next round's starter. A small deck forces a reshuffle.
- **Screenshots:** table-lifted, table-deal-targets, table-dealt-note, table-undo, table-end-round and table-reshuffled, for 2, 3 and 4 players.
- **Wrap-up:** add the new screens to the full NFR-6 and 44 pt audit, update the traceability rows, and send the version code and the phone checklist once it's live.

**Decisions** (approved 2026-12-31)
1. **iPad landscape:** the layouts turn to the top and bottom edges (AC-8).
2. **Undo is one step** (AC-15).
3. **Session copy:** the table state is mirrored to `sessionStorage` on every action, so it survives an iOS reload. It's cleared on leaving (the Back confirm) and when the table closes. This replaces AC-18's "memory only": "Nothing is saved" still holds, since nothing goes to IndexedDB, backups or history. It's built in M19.
4. **Wake lock:** where the API is missing, the screen just sleeps as usual, with no error.
5. **Standard 52** uses four palette colors.

### M21–M26 · Deck editor fixes, hand order and Deck rules (FR-21, FR-22, 2026-12-31)

One PR per milestone, M21 first. Every milestone meets the definition of done at 375×667, 390×844 and iPad landscape (1180×820), in light and dark mode. Decisions (2026-12-31): leaving a rules game mid-way asks Save as ended early / Discard / Keep playing; Stats has one entry per deck; Swap lets you pick both cards. Revision (2026-12-31): **Allow manual actions**, a Rules tab setting off by default. Off: the manual tools (Discard, Give, Deal to…, Put out…, Skip) are hidden in rules games, and only rules and action cards move cards or change turns; Undo and hold to stay always work. On: the tools work as in FR-21, and each use is marked "manual" in the round's stored details. Cards from Deal to… resolve as if drawn, following the interaction rules (chain cap, a bust stops the forced draws, Keep cards go to the hand). Everything is named generically, with no rule presets and no fixture configuring an existing game.

#### M21 · Editor fixes (first)
- **Palette:**
  - `src/domain/decks/palette.ts`: `DeckColor`, `DECK_HEX`, `DECK_ORDER` (the 20 hues, then the neutrals), `labelColor(c)` (computed from WCAG contrast; ≥3:1 means white) and `contrast()`.
  - `CardType.color: DeckColor`. `PaletteColor` values remain valid, so no migration is needed.
- **Components:**
  - `DeckCard` uses `labelColor` and the light-card outline.
  - A new `DeckColorGrid` (6 columns, 44 pt or larger, check mark) replaces the deck color picker in `DeckEditor.tsx`'s LabelSheet. The player `Pickers.tsx` is untouched.
  - `build.ts`: `newType` gets `label: ''`, `nextColor` follows `DECK_ORDER`, and the range "Cycle colors" uses the hue list.
- **Editor behavior** (`DeckEditor.tsx`):
  - Add card opens the label sheet with an autofocused empty input with "?" as its placeholder.
  - An existing label selects all of its text on focus.
  - The row shows "Add a label".
  - `validateDeck` in `db/repos/decks.ts` returns 'Add a label'.
- **Tests:**
  - **Vitest:** `labelColor` for all 24 colors (the table above), contrast at least 3:1 for the chosen label color, the empty-label refusal, and old decks keeping their colors.
  - **Playwright:** Add card focuses an empty label, typing "7" gives "7", tapping an existing label selects all of it, the swatch grid has 24 swatches with a check, and saving with an empty label shows the message.
- **Screenshots:** deck-editor (new palette), deck-label-sheet (grid).

#### M22 · Hand order
- **Code:**
  - `src/domain/decks/handOrder.ts`: `cardValue(card, type)` and `sortHand(cards, types, order)`, a stable sort. The type id is derived from the card id (`typeId#k`).
  - `Deck.handOrder` (default 'draw') is set from a Segmented control on the Cards tab.
  - It's applied in `TableArea` hands (Table.tsx `shown()`) and in DeckSolo's recent strip. The `newest` highlight is keyed by card id, so it follows the card.
- **Tests:**
  - **Vitest:** each order, negative and "+4"/"×2" labels, non-numeric labels last and alphabetical, Grouped kinds, and stability.
  - **Playwright:** a high-to-low table hand sorts on a draw, and the highlighted card is the new one.
- **Screenshots:** table-sorted-3.

#### M23 · Card properties and Rules tab (model and editor; no play yet)
- **Model:**
  - Types in `types.ts`: `CardKind`, `Modifier`, `ActionSpec`, `DeckRules`.
  - `DEFAULT_RULES`, `normalizeType` and `normalizeDeck` fill defaults for older records and backups.
  - Backups: SCHEMA_VERSION 3, with a migration test from v1 and v2 files.
- **Editor:**
  - Cards | Rules tabs.
  - The **card properties sheet** extends LabelSheet with Kind as a Segmented control and per-kind fields (points stepper, modifier op/N, and the effect, When drawn and Target pickers).
  - The **Rules tab** is a form with the Use rules toggle and the AC-3 sections, including the **Allow manual actions** toggle (off by default). Options are disabled until Use rules is on.
  - Validation follows AC-4.
- **Presets:** Kind is Number, points come from the label, and rules are null.
- **Tests:**
  - **Vitest:** defaults, normalization, validation, and the backup round trip.
  - **Vitest (manual setting):** `allowManual` defaults to false in `DEFAULT_RULES` and for older records, and survives the backup round trip.
  - **Playwright:** editing each kind's properties, then the rules (including turning Allow manual actions on), then saving and reopening.
- **Screenshots:** deck-rules-tab (off and on), card-props-number, card-props-modifier, card-props-action.

#### M24 · Rules engine (pure, seeded; no UI)
- **Code:** `src/domain/decks/rules/`.
  - `engine.ts`: a reducer over `RulesTable`, which is the FR-21 `TableCore` plus:
    - `banked` and `rounds[]`.
    - Per round, per player: `shields`, `skipNext`, `bust: reason | null` and `stayed`.
    - `chain: { queue, forced, count } | null` and `pending` (a target or card choice).
    - The round-end reason, and `gameOver`.
  - **Actions:** draw, stay, use (a kept card), choose (a player or a card), discard, give, deal, putOut, skip, endRound, nextRound and undo.
  - **Undo** snapshots at the start of each user action, so a chain with its choices undoes as one step.
  - `scoring.ts` holds the round score (AC-5), bust checks and game end with tie rounds.
  - It reuses `takeTop`, `nextIn` and `seeded` from `table.ts` and `shuffle.ts`. They're exported as needed, and the FR-21 reducer is unchanged.
- **Unit tests:**
  - Every option: turns, each bust type, bust score, each round end, the bonus, the scope, game end, winner direction and ties.
  - All 13 interaction rules, each with its own test, including the chain cap of 10.
  - Every effect × target type, including the fallbacks.
  - Modifier order.
  - Undoing a whole chain.
  - **Allow manual actions, off:** the reducer refuses discard, give, deal, putOut and skip (state unchanged), while draw, stay, use, choose and undo still work.
  - **Allow manual actions, on:** each manual action applies with rules (a give that causes a duplicate busts the receiver, or is saved by their Shield; a deal resolves each dealt action card as if drawn (chain cap of 10, a bust stops the rest of the deal unless a Shield cancels it, Keep cards and Shields go to the hand); put out keeps the round score; skip passes to the next player in) and is logged as manual in that round's details. Undo reverses it.
  - Hand order combined with the engine.

#### M25 · Table with rules on
- **Code:** `Table.tsx` and `TableArea.tsx` switch on `rules?.useRules`.
  - The header shows totals, the status (including Bust), the reason, shields and the modifier note.
  - Targeting labels.
  - Use for kept cards.
  - Card picking for swap and discard.
  - Stay on hold.
  - The round-end reason box.
  - The round result overlay, facing each player, with Next round.
  - The session copy carries the rules state.
- **Manual tools:** shown or hidden by `rules.allowManual` (AC-8): the lift panel, the deck menu and their targeting.
- **Playwright (manual setting):**
  - **Off:** the lift panel has no Discard or Give, the deck button opens no menu, and Undo and hold to stay still work.
  - **On:** Discard, Give, Deal to…, Put out… and Skip all work, and a give that makes a duplicate busts the receiver.
  - **On, Deal to…:** dealing 3 on a seeded synthetic deck resolves an action among them (its target prompt appears, the card goes to the discard pile), a Keep card lands in the hand, and a bust partway stops the deal with the rest left in the deck. Undo puts all of it back.
  - **Rules off:** the FR-21 table tests still pass unchanged.
- **Playwright:** a scripted, seeded 3-player game on a synthetic deck. It covers a bust, a Shield save, a forced draw chain that includes an action, the fallback target, a kept action used on a later turn, the unique numbers bonus, a round end and a game end.
- **Screenshots:** table-rules-{2,3,4}, table-rules-bust, table-rules-target, table-round-result-{2,3,4}, table-rules-lifted (manual off) and table-rules-lifted-manual (manual on).

#### M26 · History, Stats and Results for deck games
- **Code:**
  - `GameKey 'deck'`, and a synthesized `GameDefinition` from `match.settings` (the name is the deck name). It's a `deckGame(match)` helper used where `requireGame` is called today: History rows, MatchDetail, Results and Stats.
  - Write the match, players and rounds at game end, or on Save as ended early. This uses the existing repos (`db/repos/matches`, rounds).
  - The leave confirm gets three choices.
  - **Stats:** a dynamic `StatKey` `deck:<deckId>` listed after the built-in games, named from the latest snapshot. It reuses the rounds-game stat functions in `domain/stats.ts`.
  - **History:** a deck-game filter. MatchDetail is read-only (notes and Delete).
- **Tests:**
  - **Vitest:** outcome and stats for deck games, that the snapshot doesn't change when the deck is edited, and that manual actions are saved in the round details only for decks that allow them.
  - **Playwright:** finishing a rules game, which appears in History and Stats, with a manual give listed under its round when manual actions are on; ending early with save and with discard; and rules-off play still saving nothing.
- **Screenshots:** results-deck-game, history-deck-game, stats-deck.
- **Wrap-up:** the NFR-6 and 44 pt audit of all new screens, traceability rows, and the version code and phone checklist once it's live.

*Built (2026-12-31):* M21–M26 are merged one PR at a time. Notes from building them:
- **Rules table layout (M25):** a single info line under the name holds the totals, the shield and the bust reason or modifier note. The note truncates as a last resort in narrow strips (NFR-6); the status tag already says Bust. Each player's round result carries its own Next round (Results at the game's end), and Undo end round is the center button, so nothing covers the results with 3 or 4 players.
- **Deck results (M26):** a rules game is saved finished when it ends, so the Results screen shows it read-only, with Play again (back to the table) and Done. MatchDetail has no Edit for deck games. The app has no notes or Delete UI for any game yet, so none was added here.
- **History:** one **Decks** filter covers every deck's games. Stats lists each deck separately.

#### M27 · More action effects and table layouts (2026-12-31, after M26)
One PR after M26, merged once CI passes. The spec changes are FR-21 AC-7, AC-8 and AC-9, and FR-22 AC-2, AC-3, AC-5, AC-6 and AC-7.
- **Model:** the effects `steal`, `allOrNothing` and `discardAll`. `ActionSpec` gets `discardWhat` and `asNumber`, and `DeckRules` gets `stealShields` (default true). There's a `numberValue()` helper, a `numberBadge()` helper, and `rulesWarning()` for the All or nothing warning. Steal normalizes "Yourself" to "Another player".
- **Scoring:** cards that count as numbers (Number cards, and actions with a Number value) feed the total, duplicates, unique numbers and "N cards". Duplicates against an action's value always compare values.
- **Engine:**
  - `spend()` sends a finished action card to the discard pile, or into its owner's hand as a used number.
  - `spent` lists the used number cards.
  - `aon` marks All or nothing players: a stay is refused, and `roundResult` scores 0 unless they reached the bonus.
  - `takeable()` applies Shields can be stolen to Steal and Swap.
  - Steal waits on a card pick.
  - Discard all removes the matching cards.
- **Editor:** the new effects, the Discard setting, the Also counts as a number toggle and Number value, and the corner badge on the card sheet. The Rules tab gets the Shields can be stolen toggle, and both the tab and the card sheet show the warning.
- **Table:** "Tap to steal", "Tap for all or nothing" and "Tap to discard all". Cards that can't be taken are dimmed. There's an All or nothing badge, and hold does nothing for those players. Hands show corner badges.
- **Layouts:** `LayoutId` (Long sides, Short ends, Strips, Around).
  - The portrait Short ends and Around layouts are turned a quarter clockwise for landscape.
  - Areas can span grid cells, and grid tracks can have their own sizes. The center copies face the layout's ends.
  - `session.layout`. The last layout per player count is kept in localStorage.
  - The Seats step gets a Layout picker with thumbnails.
  - The narrow-area header stacks the name over the status.
- **Tests:**
  - **Vitest** (effects.test.ts and seating.test.ts): every case listed in the request, including Undo for each effect.
  - **Playwright** (effects.spec.ts): steal with card picking, an All or nothing win via the bonus and a loss to another player's bonus, Discard all with a Number value, a bust from a number-badged action, and each layout picked in Seats, then a turn played and a round ended.
  - **Screenshots:** table-steal-target, table-effects (the All or nothing badge and a corner badge), deck-rules-aon-warning, card-props-numbered, card-props-aon, and table-seats-{n}-{layout} and table-layout-{n}-{layout} for every layout.

#### M28 · The Resolving slot, the Swap fix, targets per effect and simpler hand order (2026-12-31, after M27)
One PR after M27, merged once CI passes. The spec changes are FR-21 AC-20 and FR-22 AC-2, AC-6 (rule 6), AC-7 and AC-8.
- **Resolving slot:**
  - **Engine:** `RulesCore.resolved` lists the no-choice actions (and Shields triggering) of the last user action, in order. It's reset at the start of each action and each choice.
  - **Table:** `TableArea` takes a `resolving` card, shown beside the hand (or above it when the area is under 300 pt across) and sized to its room. `RulesBoard` plays `resolved` one at a time for 1 s each (`RESOLVE_MS`), then shows the action waiting on a choice with its step ("Tap a player", "Tap their card", "Tap one of yours"). Done cards slide to the discard pile or into a hand over 300 ms; with Reduce Motion they just disappear.
- **Swap fix:** the take step moves the card, then waits on the give step whenever the drawer has another card that may change hands (`giveable()`, which follows Shields can be stolen). Busts are checked once the swap is complete, and the Swap card is spent only then, so the turn moves on after the give.
- **Targets per effect:** `targetsOffered()` gives Another player and Next player for Swap, Steal and Give; all four for the other targeted effects; and only the drawer for Shield, Draw again and All or nothing (now fixed too). `normalizeAction()` already maps a target that isn't offered to Another player, on every read and restore.
- **Hand order:** Draw order, High to low and Low to high. Both value orders group Number cards (and number-valued actions), then modifiers, then actions in draw order. `handOrderOf()` maps the retired Grouped to Low to high, and `normalizeDeck()` applies it on read.
- **Tests:**
  - **Vitest:** Swap with and without cards to give (Shields with the setting on and off, the taken card not givable, no bust before the give, Undo), targets per effect and their migration, the Grouped migration on restore, and each hand order with numbers, modifiers, actions and number-valued actions mixed.
  - **Playwright** (resolving.spec.ts): each Swap step in the slot, the slide to the discard pile and Reduce Motion, a no-choice action shown for about 1 s, a chain shown in order, and the Target picker per effect.
  - **Screenshots:** table-resolving-{2,3,4} and card-props-target-swap.

#### M29 · Modifiers on other players, and cards that target out players (2026-12-31, after M28)
One PR after M28, merged once CI passes. The spec changes are FR-22 AC-2, AC-3, AC-5, AC-6 (rules 4 and 14), AC-7 and AC-8.
- **Model:** `Modifier.goesTo` (`self` is Drawer, the default, stored as none) and `targetOut`; `ActionSpec.targetOut`; `DeckRules.outTargets` (`off`, `all`, `perCard`; default `off`). `OUT_ELIGIBLE`, `modifierSpec()` (a placed modifier targets as a Give this card), `outEligibleType()` and `targetsOut()`. `normalizeMod()` drops a Drawer target and a stray toggle.
- **Engine:**
  - `targetsFor()` counts stayed and put-out players as valid when `targetsOut()` applies; bust players never.
  - `afterCardIn()` checks any player who isn't bust, so a card reaching an out player can bust them, be cancelled by their Shield, or give them the bonus.
  - Draw N on an out player queues `out` draws: they draw but stay out.
  - `placeModifier()`: a drawn modifier with Goes to waits on a pick (`pending.place`), is placed on the next player (shown in `resolved`), or goes to the drawer with no valid recipient.
- **Editor:** Goes to on the modifier sheet; the per-card toggle on eligible cards under Per card; the Rules tab's Cards can target out players (Off, All cards, Per card).
- **Table:** "Tap to give +8" and the modifier's label as the Resolving slot's title; Out areas are targets where allowed.
- **Tests:**
  - **Vitest** (outTargets.test.ts): each Goes to option, +N and ×N in the recipient's total in both scopes, bust players excluded, the fallback to the drawer, Undo; all three settings (Per card with the toggle on and off), each eligible card on an out player, a modifier changing a stayed player's score, a bust, a Shield save, the bonus ending the round, Draw N keeping them out, and Undo.
  - **Playwright** (outTargets.spec.ts): a −5 given to another player; a swap into a stayed player that busts them, under All cards and under Per card.
  - **Screenshots:** card-props-goes-to, card-props-out-toggle, deck-rules-out-targets, table-modifier-resolving and table-out-target.
- **Added to the same PR (2026-12-31):**
  - **Next-round starter** (FR-21 AC-10, AC-16): `lastOut` is recorded on going out, staying, busting and being put out, and `lastBy` on each user action. `nextStarter()` (no rules) and `nextStarterOf()` (rules) pick the player after the last one out, or after whoever acted last for other round endings. The chip's `setStarter` action sets `starterPick`; it isn't an Undo step, and Undo end round restores it. `StartsChip` is in both end-of-round boxes. Unit tests are in starter.test.ts; Playwright is in starter.spec.ts; the screenshots are table-round-end-{n}-{layout}.
  - **Draw N bug** (FR-22 AC-6 rule 1, AC-7): the reproduction (drawN.test.ts) found that the Draw N card was discarded before its draws, so a reshuffle mid-draw dealt it back and it resolved again, stopping the deal. A `spend` task now follows the draws, and a stopped chain drops it to the discard pile. The table paces several new cards in one hand 150 ms apart. Tests: N = 1–5 under both Turns settings, self and other targets, a kept Draw 3, an action mid-draw, a reshuffle, each early stop, and a Playwright Draw 3.

## 6. Changes made during batch 1 (M0–M4)

*Batch 2 review (after M7), owner request:* a small PR before M8 adds Parcheesi triple doublets (spec FR-6 AC-6) and hold-to-repeat on every stepper (FR-18 AC-1). M10 adds the matching Parcheesi stat to FR-14 AC-5.


- **Screenshots:** saved as CI artifacts for review, not compared against stored reference images (§3).
- **Test font:** Inter stands in for SF Pro Rounded in tests, so wrapping checks are the same on every machine (§3, R-3).
- **Tokens:** color tokens live in the stylesheet, `src/styles/index.css` (Tailwind v4 CSS-first config).
- **Tie screen:** moved from M2 to M6.
- **"Merge a file" button:** moved from M4 to M11.
- **In progress card:** moved from M3 to M2.
- **Save and Exit removed:** Back pauses and returns Home (spec FR-5 AC-2). The More menu holds Cancel game, plus Notes on screens whose toolbar has no room for it.
- **Undo log:** placement games keep their entries in `Match.log` (spec §5).

## 6b. Final fixes before 1.0.0 (2026-11-18)

- Notes removed from every screen (spec FR-5 AC-6, FR-13 AC-2). Stored notes are kept and the schema is unchanged. The More menu and the Game options sheet are gone: the toolbar's Cancel (×) goes straight to the confirmation (FR-5 AC-3).
- A temporary **Clear all data** in Settings (spec FR-21) let the owner clear test data; it was removed in the 1.0.0 PR, and FR-21 with it. (FR-21 is now Custom decks, 2026-12-31.)
- Flip 7 has no dealer (FR-5 AC-5, FR-8 AC-3, FR-11 AC-4). New rounds save `dealerPlayerId: null`, and old rounds keep theirs, unused.
- Dutch Blitz keeps the true minus sign in "Blitz −2" (FR-9 AC-1).
- Ticket to Ride: the ticket list sits above the keypad in a fixed-height scrolling box (FR-7 AC-6).
- Monopoly net worth is shown in dollars, e.g. $2,000 (FR-10 AC-3). Stored values are unchanged.

## 6c. After 1.0.0

- **Flip 7: 12 Days of Flipmas edition (2026-12-18).** An Edition choice in setup, defaulting to the last Flip 7 game's (spec FR-3 AC-5). The Gift Card +10 modifier appears in Flipmas games only, saved as its own `giftCard` flag, with G on the keyboard (FR-8 AC-10, FR-20 AC-2, §6). The other Flipmas rules need no app change (FR-8 AC-11). Both editions count together in Stats.

## 7. Traceability

| Requirement | Milestone(s) |
| --- | --- |
| FR-1 | M0 |
| FR-2 | M1, M2 (guests), M10 (hide from stats) |
| FR-3 | M2, M7 (targets), M8 (entry mode) |
| FR-4 | M2, M9 (train colors) |
| FR-5 | M2, M3, M7 (edit rounds), M8 (dealer) |
| FR-6 | M2 |
| FR-7 | M9 |
| FR-8 | M8 |
| FR-9 | M7 |
| FR-10 | M6 |
| FR-11 | M2 (tie screen), M7 (targets), M9 (Ticket to Ride) |
| FR-12 | M2, M5 (edit), M12 (animation) |
| FR-13 | M5, with breakdowns added in M6 to M9 |
| FR-14 | M10 |
| FR-15 | M4 |
| FR-16 | M11 |
| FR-17 | M4 |
| FR-18 | M2 (stepper), M6 (keypad, native pad), M8 (game keys) |
| FR-19 | M0 (reduced-motion base), M12 |
| FR-20 | M14 |
| FR-3 AC-3, FR-8 AC-7 to AC-9 (card selector, keypad from the score chip) | M13 |
| FR-7 AC-6 (ticket keypad Completed / Failed) | M13 |
| FR-14 AC-5 (Flip 7 rate, bust rate) | M13 |
| NFR-1 | M0, checked offline in each milestone |
| NFR-2 | M7, M8 (R-1) |
| NFR-3 | M0, plus a 44 pt check in every milestone |
| NFR-4 | M0, plus a dark render in every milestone |
| NFR-5 | M0 (`record.ts`), M11 (relies on it) |
| NFR-6, NFR-7 | M0 harness, enforced in every milestone, full audit in M12, landscape added in M14 |
| NFR-3 (iPad landscape) | M14 |
| FR-21 AC-1 to AC-6 | M15 (model, backup, merge), M16 (list, editor), M17 (solo) |
| FR-21 AC-7 to AC-12, AC-18, AC-19 | M19 |
| FR-21 AC-13 to AC-17 | M18 (engine), M20 (UI) |
| FR-15 AC-3, FR-16 (decks) | M15 |
| FR-21 AC-5a | M21 |
| FR-21 AC-20 | M22 |
| FR-22 AC-1 to AC-4 | M23 |
| FR-22 AC-5 to AC-7 | M24 |
| FR-22 AC-8 | M25 |
| FR-22 AC-9 | M26 |
| FR-21 AC-7 to AC-9 (layouts, 2026-12-31), FR-22 AC-2, AC-3, AC-5 to AC-7 (more effects) | M27 |
| FR-21 AC-20 (grouping by kind), FR-22 AC-2 (targets per effect), AC-6 rule 6, AC-7 (Swap), AC-8 (Resolving slot) | M28 |
| FR-22 AC-2, AC-3, AC-5 to AC-8 (modifiers on other players, out players as targets), FR-21 AC-10, AC-16 (next starter), FR-22 AC-6, AC-7 (Draw N) | M29 |
| FR-21 AC-11, AC-13 (hold to pick, tap to draw), FR-22 AC-2, AC-5 to AC-8 (×N range, combos, Bonus points) | M30 |
| FR-21 AC-9, AC-16 (stable header, end-of-round box once), FR-22 AC-3, AC-5 to AC-8 (bonus choice, moving action cards, negatives on a bust) | M31 |
| FR-22 AC-2, AC-6, AC-7, AC-8 (Swap between any two players) | M32 |
| §6 (area tints), FR-21 AC-9, FR-22 AC-8 (out and bust tints) | M33 |
| FR-22 AC-5, AC-7, AC-8 (All or nothing with Give −X) | M34 |
| FR-12 AC-3, FR-3 AC-6 (Results buttons), FR-21 AC-5 (counts) | M35 |
| FR-22 AC-7 (tap to take), AC-3 and AC-10 (regret tracker) | M36 |
| FR-21 AC-19 (layout stability, Layout debug), NFR-7 (stress test) | M37 |
| FR-13 AC-3 (delete games) | M38 |
| FR-22 AC-11 (auto-resolve), AC-6 rule 4 (Discard targets) | M39 |

### M30 · ×N range, combo cards, Bonus points, hold to pick, tap anywhere to draw (2026-12-31)
- **Model** (`rules/model.ts`): `Step`, `StepTarget` ('same1', 'same2'), `ActionSpec.then` (steps 2 and 3; step 1 stays in the card's own fields, so older cards are 1-step cards unchanged), `stepsOf`/`withSteps`, `stepTargetsOffered`, `stepEffects` (no Shield in a combo, Give this card only last), `normalizeStep`. The `bonus` effect (n −99 to 99). ×N is −5 to 5 with 2 decimals (`timesLabel`, `timesOfLabel`).
- **Scoring:** `roundAway` rounds the round total once at the end, halves away from zero. Bonus points are a `points` record on the table, added after multipliers, dropped on a bust.
- **Engine:** a `step` task runs each step; what follows a step is queued before it runs, so Draw N's draws and anything drawn during them come first, then the next step, then `spend`. `picks` records each step's player for the Same as step targets. A bust skips the later steps on that player. A combo counts once toward the chain cap.
- **Editor:** a Steps list (`StepEditor`: a row per step, opening to its Effect, settings, Target and Move up/down/Delete), Add step up to 3, `TimesField` for ×N (0.25 steps, typed decimals), the default ×N label following the value.
- **Table:** `HoldTarget` in `TableArea`: picking a player is a 0.6 s hold with the ring, on both boards; "Hold to …" labels. The Resolving slot shows "Step 2 of 3". The "+10 bonus" note. With manual actions off, a tap on a hand card draws (a kept action opens Use).
- **Tests:** combos.test.ts (×N boundaries, decimals, rounding, scopes; 1 to 3 steps, every target option, skip after a bust, no target, an action mid-step, Keep then Use, the chain cap, where the card goes, Undo; Bonus points; migration). combos.spec.ts (building a 3-step card, the two combos, ×0.5, hold vs tap vs early release, tap to draw on and off). Existing flows now hold to pick (`helpers/hold.ts`).
- **Screenshots:** card-props-steps, card-props-step-target, table-combo-step, table-bonus-note, table-hold-pick.

### M31 · Shield flutter fix, unique bonus choice, one end-of-round box, moving action cards, negatives on a bust (2026-12-31)
- **Header** (`TableArea`): whether to stack comes from an off-screen measure of the unstacked row (emoji, name, status, header Undo), so it can't depend on itself. The info line has a fixed height; the hand box never scrolls sideways and hides its scrollbar. An optional second info line (`info2`) holds a long bust note.
- **Model:** `DeckRules.bonusTo` ('self' | 'choice', default 'self') and `negOnBust` (default false), set on the Rules tab (Scoring: Bonus goes to; Bust: Negative modifiers count on a bust).
- **Engine:** with Your choice, reaching the bonus sets `bonusChoice {by, x}` and drops the chain; nothing else happens until a `bonusChoice` action (Take, or Give to any other player), which ends the round as its own Undo step. A Give is stored in `minus`/`minusFrom` and comes off the receiver's round after scoring. `bustRound` scores a bust (with negatives counted once, in full, when `negOnBust`); negative Bonus points are tracked in `negPoints`. A manual Give of a Shield follows "Shields can be stolen". With `negOnBust`, `targetsFor` also lets negative cards (a placed −N modifier, a negative Bonus points step, including Same as step N after a bust) reach busted players. Number-valued and kept actions already moved by the AC-6 rule 6 rules; tests now cover them.
- **Table:** the Bonus panel (Take +X / Give −X, then Hold to give −X on everyone else); "−X from Name" in the round result; real minus signs on negative totals. The end-of-round box shows once, facing the next starter, on both boards (`data-end-box`). The bust note shows the score ("Bust · duplicate 5 · −5") on its own line.
- **Tests:** bonusChoice.test.ts (the choice: Take, Give to stayed, put-out and bust players, below 0, a forced draw on another player, Undo; moving number-valued, kept and Shield cards with the setting on and off; negatives on a bust on and off, 0 and kept-percentage bust scores, several negatives, negative Bonus points, positives ignored, All or nothing, with Give −X). Playwright: headerStable.spec.ts (every 2- to 4-player layout at 375×667, long names, 1 and 2 Shields, sampled for 1 s), bonusChoice.spec.ts (Give −10 to a busted player, the box once and turning with the chip on both boards, a stolen kept action used, a −5 bust, a −3 given to a busted player). Unit tests also cover negative cards on busted players (modifier and Bonus points, other cards excluded, the setting off, a combo step, Undo).
- **Screenshots:** table-bonus-choice, table-shields-3, table-shields-4, table-bust-negative, table-bust-target; the table-round-end screens now show the single box.

### M32 · Swap between any two players (2026-12-31)
- **Model:** `pickTwo('swap')`: Swap has no Target setting and stores `target: 'any'`; `normalizeStep` drops an older saved Target on read (decks and restored backups). Swap steps never offer Same as step N.
- **Engine:** `startSwap` offers the players (in, or out where the card allows; never bust) with swappable cards; with fewer than two, a one-way move from the one player with cards to any other eligible player; else no target. Pending `target`/`take` carry `swap: { first?, oneWay? }`: pick A, tap A's card, pick B (not A), tap B's card, then both cards move and busts are checked. The first pick is recorded for a later Same as step N. The old give-back step (`giveBack`) is gone.
- **Editor:** "Pick any two players" in place of Swap's Target; the step row reads "Swap · Any two".
- **Table:** the Resolving slot's steps ("Hold a player", "Tap their card", "Hold another player"), and "Swap · one-way". In the drawer's own area the hold label moves over the hand, so the slot stays readable.
- **Tests:** swap.test.ts (drawer and another, two others, never the same player, out players on and off, bust excluded, Shields on and off, one-way, no move, a bust for either player, number-valued and kept cards, a combo with Same as step 1, Undo, migration). Existing Swap tests updated. Playwright swap.spec.ts (two other players, same player twice, one-way); resolving and outTargets updated.
- **Screenshots:** table-swap-1 to table-swap-4, table-swap-one-way; card-props-target-swap shows "Pick any two players".

### M33 · Out and bust area tints (2027-01-02)
- **Tokens** (`styles/index.css`, §6): `--area-out-*` and `--area-bust-*` (bg, border, note) in light and dark, and the `tag-out` / `tag-bust` status tag colors.
- **Table** (`TableArea`): a `tone` prop ('out' | 'bust'), from `areaLook` (`components/areaTone.ts`): the background, a 1.5 pt inset border (drawn under the hold target), the status tag, the note color (set as the area's secondary text color) and the hand's opacity (55% on a bust). A 150 ms transition, off with Reduce Motion. Table.tsx sets Out; RulesBoard sets Out (stayed, put out) and Bust, and colors the totals of an Out area.
- **Tests:** areaTone.test.ts (each state's tokens; the token values in both themes; WCAG AA for the notes, Text and tags). Playwright areaTint.spec.ts (staying turns an area blue, a bust red with faded cards, Undo reverts, the next round clears both, rules off, the target ring over an Out tint; light and dark). `helpers/contrast.ts` checks every text on a tint in every screenshot.
- **Screenshots:** table-tint-4 (active, waiting, out, bust), table-tint-ends-out, table-tint-ends-bust.

### M34 · Fix: All or nothing scores 0 when the unique bonus is given away (2027-01-02)
- **Bug:** `roundResult` treated an All or nothing player as a winner only if they held the bonus (`bonus > 0`), so Give −X scored 0.
- **Engine:** `bonusBy` records who reached the unique numbers bonus (Yourself, Take or Give); cleared each round. An All or nothing player scores their round (+X if they took it) when `bonusBy` is them; anything else is still 0. The result adds `aonWon` and `gave { x, to }`.
- **Table:** the round result reads "All or nothing · won", and the giver's shows "Gave −10 to [Name]".
- **Tests:** bonusChoice.test.ts (Take and Give wins, Give to a busted player, other endings still 0, a non-All or nothing Give unchanged, Undo). Playwright bonusChoice.spec.ts (an All or nothing round won by giving −10, both players' scores).

### M35 · Results screen buttons and deck editor counts (2027-01-02)
- **Results** (`Results.tsx`): `ResultsActions` (Play again full width; Change setup and Done under it), on both the game and deck-game results. Edit moved to the header. Play again finalizes and creates the next match from `playAgainLineup` (seats rotated by one, colors, targets) and `playAgainSettings` (Flip 7's edition); too few players left opens Change setup. Change setup is the old Play again.
- **Table games:** `saveDeckGame` stores `settings.table` (layout, rotations by seat, first seat). `tableReplay` rebuilds the players (guests as their profiles), starter, layout and rotations. `/decks/:id/table?again=<match>` starts play at once; `&setup=1` opens `TableSetup` with `initial` players, then Seats with the layout and rotations if the seats are unchanged. `TableSession.firstStarter` records the first player.
- **Counts:** `Stepper` gains `typeable` (tap the count to type it) and `scrollSafe` (via `HoldButton`: step on lift without moving, not during or just after a finger or wheel scroll, a still hold to repeat). The deck editor uses both.
- **Tests:** playAgain.test.ts (next player first, options, deleted players, guests, table replay), deckGames.test.ts (the snapshot). Playwright: playAgain.spec.ts (Play again and Change setup for every game, Done), playAgainTable.spec.ts (layout and rotations kept, next player first, Change setup, Done), deckCounts.spec.ts (typing, move-then-lift, a touch scroll from a stepper, a tap right after a scroll, hold to repeat). Existing specs use Done in place of Finalize.
- **Screenshots:** results-2, results-8.

### M36 · Tap to take forced cards, and the regret tracker (2027-01-02)
- **Tap to take** (`engine.ts`): Draw N and Draw again draw tasks carry `tap` (the card and step). `run()` stops on one with a `pending: { kind: 'draws', by, card, who, left }` until `{ type: 'tapDraw', by: who }`, which keeps the chain's Undo (like a choice). No cards at all, a bust, the bonus or an empty deck (The deck runs out) end it without a tap. Deal to… is unchanged.
- **Table** (`RulesBoard.tsx`): the drawing player's area shows "Tap to draw · N left" (status Drawing) and a tap anywhere in it takes a card, behind the 500 ms gate; the Resolving slot shows the step.
- **Regret tracker** (`regret.ts`, `engine.ts`): `DeckRules.regret` (missing: follows the duplicate rule). Stay notes the top card in `watch`; each draw reveals verdicts with `judge()` into `verdicts` and the round's `tally`; `roundResult` saves the tally as `regret`. Next round keeps a waiting note with the hand it was made from. A post-step clears a stale note at the start of the player's turn.
- **UI:** `TableArea` `verdict` prop: `VerdictChip` under the hand, or in the info row of a short area. Rules tab: Stays › Regret tracker. Stats: `regretSection` for deck tabs.
- **Tests:** tapDraw.test.ts (N = 1–5 under both Turns rules, actions and choices mid-draw, each early stop, a Shield, combos, Undo, Deal unchanged), regret.test.ts (every verdict, the setting, an empty deck, forced draws, shared notes, Undo, last to stay across rounds, clearing, tallies). Forced-draw tests elsewhere take the taps with `takeAll`. Playwright: starter.spec.ts (Draw 3 by three taps; other areas don't respond), regret.spec.ts (Regret and Good call, a Last round verdict in round 2, the toggle, a bust partway through taps and Undo); flows with Draw N or Draw again tap to take.
- **Screenshots:** table-tap-draw-{n}-{layout} and table-verdicts-{n}-{layout}, for every layout of 2–4 players.

### M37 · The flicker hunt (2027-01-02)
- **Stress test** (`e2e/flicker.spec.ts`, `helpers/stressPlay.ts`, `fixtures/stress.ts`): seeded random rules decks with heavy action use (Draw N, Draw again, Skip, Put out, Shields, Swap, Steal, Discard, Give, Bonus points, a combo, All or nothing; modifiers that go to players; random Turns, bonus, out targets), played through the UI with long names. Projects `stress-{browser}-iphone-{375,390}`; CI plays 1 game per layout in each (24 games, one job per project); `npm run stress`, or running CI by hand with per_layout 9, plays 216.
- **Detection** (`helpers/flicker.ts`): every action is watched from just before it to 1.5 s after; it fails if an area's `data-layout-class` switches more than once, the area resizes more than once, its hand box resizes more than 4 times, or a ResizeObserver loop error appears, naming the seed and step.
- **Fix:** the Resolving slot's card was sized from the hand's scale, which depends on the hand box the slot narrows (beside) or shortens (above): a 1 px loop for as long as the slot showed. It's now sized from the hand row's whole box (`wrapScale`). Regression tests replay both seeds (`flickerFixes.spec.ts`).
- **Layout debug** (`src/debug/layoutDebug.ts`, `LayoutDebugOverlay`): Settings › Advanced toggle (localStorage); TableArea outlines itself and logs switches and resizes.
- **Screenshots:** settings-advanced, table-layout-debug (every size, light and dark).

### M38 · Delete games from History (2027-01-02)
- **Data:** `deleteMatches` and `restoreMatches` in `db/repos/matches.ts` (soft delete, and undo with a newer `updatedAt`). Stats, History, detail and the Frequent order already skip deleted matches.
- **UI:** `Button` variant `danger` and `ConfirmDialog danger`; MatchDetail's Delete game (page and iPad pane); History's Select mode (checkbox rows, Select all within the filter, Delete (N)); a global `ToastHost` with Undo (`components/Toast.tsx`, `screens/deleteGames.ts`).
- **Tests:** deleteGames.test.ts (stats, head to head, the regret tracker and the Frequent order without deleted games; undo; an older backup's merge doesn't restore; the delete travels in a backup; an undone delete wins). Playwright deleteGames.spec.ts (single delete with Keep, bulk delete with Select all under a filter, Undo, the toast's 5 s).
- **Screenshots:** history-select, history-delete-confirm, history-deleted-toast.

### M39 · Auto-resolve actions with no real choice (2027-01-02)
- **Engine:** `Resolved.auto` ('player' | 'card' | 'none' | 'fallback') with `why` and `took`. `run()` ends with `autoChoose`: a waiting choice with one valid option (`onlyChoice`) makes itself through `applyChoice` (the old choose handler's body), shown unless the card then waits on a card from that player. `keptBlocked` says why a kept card has no valid use; Use is refused then. Discard targets need a card. The bonus choice takes +X with no other seat.
- **Table:** the slot's step text for each case, `AUTO_MS` 1500 for auto items, the center no-target notes dropped, a disabled Use with its reason.
- **Tests:** autoResolve.test.ts (every case, combos, tap to take unchanged, Undo). Older tests whose setups had a single option now check the automatic pick. Playwright autoResolve.spec.ts (Discard with nothing to discard, Give to the only eligible player, Steal from a one-card hand with Undo, a disabled Use).
- **Screenshots:** `table-auto-{n}-{layout}` for every 2–4 player layout, and `table-use-blocked`.
- **Flicker fix (CI stress, seed 619617290):** the status hidden while an automatic pick shows switched a long-named area between stacked and row; TableArea's measurer now allows for the widest status. Regression test in flickerFixes.spec.ts (390×844).
