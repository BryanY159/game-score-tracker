# Spec: Game Score Tracker (Phase 1)

- **Source intent:** `intent.md` (accepted 2026-11-16)
- **Date:** 2026-11-16
- **Status:** Approved by owner, 2026-11-16. Amended 2026-11-17 (decisions from `plan.md` §1)

## 1. Summary

Phase 1 is an offline Progressive Web App (PWA) for iPhone and iPad that scores five games, keeps player profiles, and builds a long-term history with stats. It's hosted free on GitHub Pages and installed with Add to Home Screen. All data is stored on the device, with no server or external database. Phase 2 (accounts and cloud sync) and Phase 3 (live multiplayer) are out of scope, but the data model is ready for them.

## 2. Tech stack

| Layer | Choice |
| --- | --- |
| UI | React + TypeScript |
| Build | Vite |
| Offline / install | vite-plugin-pwa (Workbox service worker + web manifest) |
| Local storage | Dexie.js over IndexedDB |
| Styling | Tailwind CSS, with the style guide as design tokens |
| Charts | Recharts |
| Hosting / deploy | GitHub Pages, deployed by GitHub Actions on push to `main` |

## 3. Functional requirements

### FR-1 Install and offline

The app installs from its GitHub Pages URL using Safari's Add to Home Screen, and runs full-screen.

- AC-1: After the first load, the installed app launches and works fully with the device in airplane mode.
- AC-2: When a new version is deployed, the installed app picks it up on its next launch while online.
- AC-3: On first launch, the app asks the browser to make its storage persistent.

### FR-2 Player profiles

Each profile has a name, an emoji, a color from the profile palette, and a hide-from-stats setting. Guests can play without a profile.

- AC-1: Profiles can be created, edited and soft-deleted. A deleted profile's past games stay in history. Names are 1–24 characters, and a name already used by another saved profile is refused (case-insensitive). A deleted profile's name can be reused.
- AC-2: A profile set to hide from stats is left out of leaderboards and comparisons, but its games stay in history.
- AC-3: Guests can be added during game setup. They appear in that game's history and are never included in stats. Each guest is stored as a Player with `isGuest` and `hideFromStats` set, and is hidden from the Players screen and the setup list.
- AC-4: The emoji picker offers the preset emoji plus any single emoji via **Other…** (added 2026-12-19). Other… opens a sheet with one text field, a hint ("Tap 🌐 or 😀 on your keyboard to pick an emoji", since a web app can't open the emoji keyboard itself) and a preview of the profile's pill. The value is trimmed and must be exactly one emoji: one user-perceived character (`Intl.Segmenter`) that matches `/^\p{RGI_Emoji}$/v`, with a Unicode-property fallback where that isn't supported. Skin tones, flags, keycaps and joined (ZWJ) emoji count as one. Plain text, more than one emoji or nothing shows "Enter a single emoji" and keeps **Use** disabled. Use saves it like a picked emoji; Cancel changes nothing. A profile whose emoji isn't a preset shows it as the selected tile, just before Other…. On the iPad, Enter uses the emoji and Esc cancels. Nothing about the data changes: it's still one emoji string.
- AC-5: **Regular players first** (added 2026-12-19). The Players tab and the setup picker order saved players (guests and deleted players are left out, as before) by their finished games of any type, using each game's end time:
  1. Anyone who finished a game in the last `RECENT_WINDOW_HOURS` (72 hours) goes first: most total games first, then whoever played most recently.
  2. Everyone else with games, by a regular-player score: each finished game adds `0.5 ^ (days since it / HALF_LIFE_DAYS)`, with `HALF_LIFE_DAYS` = 180, so a game counts 1 when new and ½ after 180 days. Highest score first; ties go to more total games, then A–Z.
  3. Players with no finished games last, A–Z.
  The two constants live in `src/domain/playerOrder.ts`. The Players tab has a **Frequent / A–Z** switch that defaults to Frequent and remembers the last choice on that device. Nothing is stored: the order is worked out from finished games each time, in one pass.

### FR-3 Game setup

1. Pick a game.
2. Pick the players, either saved profiles or guests.
3. Set the turn order by dragging, or randomize it.
4. Pick the first player ("Goes first"; Dutch Blitz says "Deals first").
5. Adjust that game's settings.
6. Start the game.

- AC-1: Each game's player range is enforced: Parcheesi 2–4, Ticket to Ride 2–5, Monopoly 2–8, Dutch Blitz 2–8, Flip 7 2+. An explicit override allows going outside it, but never past the number of colors available: Parcheesi 4, Ticket to Ride 5, all other games 8. In practice the override ("Play anyway") only allows going below the minimum.
- AC-2: Flip 7 and Dutch Blitz targets default to 200 and 75, and can be edited per player.
- AC-3: Flip 7 has no entry-mode choice (changed 2026-11-17, mockups `Flip7Cards` and `Flip7Keypad`). Play always uses the card selector (FR-8 AC-7). The keypad for typing a score was removed on 2026-12-26.
- AC-4: Starting a game starts its timer.
- AC-5: Flip 7 setup has an **Edition** choice: **Classic** or **12 Days of Flipmas** (added 2026-12-18). It defaults to the edition of the most recently started Flip 7 game (not cancelled), and to Classic the first time. The edition is saved with the game (`Match.settings.edition`); games saved without one load and play as Classic.
- AC-5a (added 2026-12-25): the Edition choice has a third option, **With a Vengeance**. The three are a short vertical list, since they don't fit side by side at 375 px (NFR-6). Choosing Vengeance shows a **Brutal Mode** switch, off by default, remembered with the edition, and hidden for the other editions. Both are saved with the game (`Match.settings.edition: 'vengeance'`, `Match.settings.brutal`). Play shows the tag **Vengeance** or **Vengeance · Brutal** under the one-line header.
- AC-6: Setup can be pre-filled from a finished game (via **Change setup**, FR-12 AC-3; it was Play again until 2027-01-02). It uses the same players in the same turn order, with the same first player. Guests reuse their guest profiles, and players deleted since are skipped. It keeps the same player colors (or piece colors), the same per-player targets in Flip 7 and Dutch Blitz, and the same Flip 7 edition. Everything stays editable, and Start works right away. Nothing is created until Start: Back from a pre-filled setup goes Home and creates no game.
- AC-7: The list of saved players to add is in the Frequent order (FR-2 AC-5). Players already added keep their turn order.

### FR-4 Player colors

- AC-1: In Flip 7, Dutch Blitz and Monopoly, a player starts with their profile color. If another player in the game already has that color, the app assigns the next free color in the palette. The color can be changed manually, but only to an unused one.
- AC-2: Ticket to Ride players choose from the train colors (red, blue, green, yellow, black). Parcheesi players choose from the pawn colors (red, blue, green, yellow).
- AC-3: Two players in the same game can never share a color.

### FR-5 Game lifecycle

- AC-1: Pause stops the timer. Saved game length leaves out paused time.
- AC-2: Back pauses the game and returns to Home, where it stays under In Progress.
- AC-3: The game toolbar's **Cancel** button (an × icon) goes straight to the "Cancel this game?" confirmation, then discards the game. There's no More menu or Game options sheet (changed 2026-11-18).
- AC-4: Undo reverses the most recent entry. Any past round can be opened and edited.
- AC-5: The first player is set in setup, and scores are entered in seat order. Flip 7 has no dealer (removed 2026-11-18): no dealer is shown or rotated, and the dealer saved on older rounds is ignored, so old games still load.
- AC-6: Removed 2026-11-18: games have no notes. Notes saved earlier stay in the data (the `notes` field and the schema are unchanged) but are no longer shown or saved anywhere.

### FR-6 Parcheesi (Placement template)

- AC-1: Each player has a "pawns home" stepper from 0 to 4.
- AC-2: When a player's count reaches 4, the app assigns their finishing place (1st, 2nd, and so on).
- AC-3: Play continues until one player remains. That player is placed last automatically.
- AC-4: The game saves the finishing order, each player's pawns home, and the game length.
- AC-5: The main toolbar button says "See results". It's enabled once the finishing order is complete.
- AC-6: Each player also has a "Triple doublets" stepper (0 or more) next to pawns home, for the penalty for rolling doubles three times in a row. It works before and after the player is placed, Undo reverses it, and the count is saved with the game and shown in game detail and the History editor. Pawns home moves one step at a time; the triple doublets number can also be typed.

### FR-7 Ticket to Ride

- AC-1: The turn screen highlights the current player and offers route buttons for lengths 1–6 (worth 1, 2, 4, 7, 10 and 15 points), plus Draw train cards and Draw destination tickets.
- AC-2: One tap records the action and moves to the next player. A route action adds its points and subtracts its trains.
- AC-3: A scoreboard shows each player's route points and trains left, starting from 45.
- AC-4: A turn log can be viewed during the game, and any logged turn can be edited.
- AC-5: When a player ends a turn with 2 or fewer trains, a Final Round banner appears. Every player, that player included, gets exactly one more turn, then the app moves to end-of-game scoring.
- AC-6: End-of-game scoring lists each player's destination tickets. Each ticket has a value and is marked completed (+value) or failed (−value). The ticket keypad has **Completed** and **Failed** buttons that add the ticket with that status. **Add ticket** stays open for back-to-back entry: after a ticket is added, its value clears for the next one. While it's open, it lists the tickets added so far for that player (value and status) with a running total, and any of them can be removed there. The list sits above the keypad in a fixed-height box that scrolls and keeps the newest ticket in view, so the keypad doesn't move as tickets are added. Only **Done**, a tap outside, or Esc (⌘.) closes it. The completed/failed toggle on each ticket row stays, for changing it later.
- AC-7: The player with the longest continuous path is selected and gets +10. If players tie for it, each gets +10.
- AC-8: Finalizing deletes the turn log. The final score breakdown is kept: route points, tickets completed and failed, and the longest-path bonus. The deletion happens in the same save as finalizing.
- AC-9: Phase 1 supports the US map only: route lengths 1–6. Longer routes (the Europe map's 8-length, 21 points) and Stations aren't included (owner decision).
- AC-10: Turns go in seat order from the first player. A route longer than the player's trains left is disabled. Editing a logged turn keeps its player and works the totals and the final round out again; only edits that keep every player at 0 trains or more are offered. When every player has had their last turn, the app opens end-of-game scoring (**Final scoring**). There, tickets are added with the keypad and start as completed, and a "Pick all who tie" control sets the longest path.
- AC-11: Editing a finished game from History changes only the end-of-game breakdown (route points, which can be typed, tickets and the longest path), since the turn log is gone.

### FR-8 Flip 7 (Rounds template)

- AC-1: (Removed 2026-12-26: there's no keypad.) Rounds typed on the old keypad keep their typed score, +15 if marked Flip 7!, and 0 for a bust. They load and score as before and count toward score stats, but not card stats (FR-14 AC-8). No migration.
- AC-2: The card selector (mockup `Flip7Cards`), used during play, works like this:
  - Every card is a toggle: tapping a number card (0–12) or a modifier (+2, +4, +6, +8, +10, ×2) selects it, and tapping it again unselects it.
  - Selected cards, number and modifier alike, show the dark ring and the ✓ badge from the mockup (`aria-pressed` set).
  - A bust is recorded only with the **Bust** button. Tapping a selected card never asks about a bust.
  - The score is (number cards, doubled if ×2 is present) + modifiers + 15 if there are 7 unique numbers.
  - A Flip 7 is detected automatically when 7 different number cards are selected, and it goes away if one of them is unselected. Once there are 7, no more number cards can be added (a Flip 7 ends the turn).
  - **Bust** scores 0 and moves to the next player. **Clear** empties the player's cards for this round.
  - The panel shows the player's sum, e.g. "(3+5+8+12) + 4 = 32".
- AC-3: Confirm Round updates the totals and the round count. There's no dealer: the header shows only the round number.
- AC-4: The game ends after a round in which any player reaches their target.
- AC-5: The game saves scores, rounds played, and each player's Flip 7 count and busts. It also tracks the fewest rounds to reach 200 for each player count (saved per player as `roundsTo200`, only for players whose target was 200).
- AC-6: Action cards (Freeze, Flip Three, Second Chance) aren't tracked. The **Bust** button covers every bust.
- AC-7 (changed 2026-12-26): every round is entered with the **card selector**, in every edition; Flip 7 has no keypad and no iOS number pad. Each player's pill is one button: tapping it anywhere, the round chip included, selects that player and shows the card selector. The round chip only displays the round score. **Next player** moves on with the card selector. A draft typed before the change shows as "Typed 23" until a card is tapped. **Card panel header** (changed 2026-12-27): no "[Name]'s cards" title (the selected pill's ring says whose turn it is); the order pill (AC-13) sits at the left edge and the sum line, such as "(13+12+11+L13) = 49", on the right. The AC-12 strip stays under the header. Confirm Round needs an entry for every player (NFR-2: one entry per player plus a confirm).
- AC-8 (changed 2026-12-26): editing a past round (the Rounds sheet, and Edit scores in History) uses the card selector, with the round's saved cards, modifiers, Gift Card, ÷2, minus cards and Brutal Flip 7 choice pre-selected. A player whose round was typed on the old keypad shows **"Typed 31"** with **Keep** (the default: saving leaves the typed score as it is) and **Re-enter with cards** (clears it and starts the card selector empty). Saving a round you didn't change keeps it exactly as it was.
- AC-9: Games and rounds saved before this change (entered in either the old Number or Cards mode) still load, show and edit normally.
- AC-10: **12 Days of Flipmas: Gift Card +10.** In Flipmas games only, the card selector adds a **Gift Card +10** button:
  - It toggles like the other modifiers (one tap selects, a second tap unselects) and shows the same dark ring and ✓ when selected, with `aria-pressed` set.
  - Scoring: a flat +10 added after ×2, like the other modifiers. It stacks with the regular +10, so a player can have both in one round. It doesn't count toward a Flip 7.
  - It's saved as its own `giftCard` flag in the round entry, not folded into the modifiers, so it can be counted later.
  - Layout (changed 2026-12-25): the Gift Card spans the two empty spaces after the last number tile in the third row (12→0: 2, 1, 0, Gift Card; 0→12: 10, 11, 12, Gift Card). The modifiers stay one row of six (+2 to +10, ×2), as in Classic. Every button stays at least 44 pt.
  - Results and History detail show a small **Flipmas** tag on Flipmas games. Card colors are the same in both editions.
- AC-11: **Other 12 Days of Flipmas rules need no app support.** Don't build these:
  - **Gift Wrap:** the wrapped number card still counts toward points and toward a Flip 7, so it's entered as a normal number card.
  - **Gift Exchange** (the special Zero) and **Gift Three:** these only change which cards a player ends up with, which the card selector already records.
- AC-12: **Live "more to win"** (added 2026-12-24). Information only: it changes no scores and blocks nothing.
  - **When:** each player's projected total is their total before this round plus what's entered for them now (cards being toggled, modifiers, Gift Card, Flip 7 bonus, or a typed score). As soon as anyone is projected at or past their own target, it shows, and it updates on every change. It disappears when no one is projected past their target.
  - **Projected leader:** the FR-11 rule on projected totals: the largest margin past own target, then the higher total. Seat order breaks an exact tie for the display. The leader can switch mid-round.
  - **How much more:** with x more round points, a player's margin and total both rise by x. Let gap = leader's margin − player's margin. If the player's target is higher than the leader's, x = gap wins (equal margins, higher total). If it's lower, x = gap + 1. If it's equal, x = gap ties (which means "Play another round", FR-11 AC-4) and gap + 1 wins.
  - **Pill badge** (changed 2026-12-25, AC-14): while anyone is projected past their target, each pill's rank badge is replaced by the short status: "Needs 45", "12 more", "Winning" (white on a dark translucent chip) or "Leading" (dark on white, with the crown). A busted player has no badge. When no one is projected past their target, the badges go back to ranks.
  - **Panel strip** (changed 2026-12-25): a one-line strip under the card selector's header, only while someone is projected past their target, for the player being entered: "12 more to beat Kylie · 11 more ties" (no ties part when no tie is possible, "· tied now" at 0), "Leading" or "Winning". Only the leader's name may truncate.
  - **Example:** everyone to 200. Alex is at 200 and enters 12, so he's projected at 212 (+12) and leads. Jordan is at 180 with nothing entered: "Needs 33 to win" (32 ties). With 26 entered: "7 more to win" (6 ties). If Jordan's entries take him past Alex, Jordan leads and Alex shows his own number. With handicaps, Alex at 262 against 250 (+12) and Jordan at 190 against 200: Jordan needs 23, since at +12 his 212 is less than 262, so no tie is possible.
- AC-13: **Card order** (added 2026-12-24). A small button at the left edge of the card selector's header switches the number cards between 0 → 12 (the default) and 12 → 0. Its accessible name gives the current order and what tapping does. Only the number cards move: modifiers, Gift Card, Bust and Clear stay put, and selected cards stay selected. The choice is remembered on the device. Keyboard shortcuts still map to each card's value (FR-20 AC-2), whatever the order.
  - **The Zero** (added 2026-12-25): in every edition the 0 tile has the special striped style of Vengeance's Zero and Lucky 13 (§6), with no label. In Classic and Flipmas it still scores as a normal 0; its accessible name stays "Card 0" ("The Zero" in Vengeance).
- AC-14: **Layout: seat order, two columns, no scrolling** (added 2026-12-25; replaces the M12 decision to sort Flip 7 rows by standings).
  - **Seat order:** player rows always stay in seat order, the turn order from setup, and never re-sort during a game. Standings show as a **rank badge** on each pill (1st, 2nd, 3rd…, by the FR-11 order), with the crown on 1st. Ties share a rank (1st, 1st, 3rd). There are no badges before the first round is confirmed. Totals still count up, the crown still pops on a lead change and the badges update, but rows don't slide or move. Results and the Rounds sheet keep full standings.
  - **2–3 players (iPhone):** one column of full-width rows. The list doesn't scroll or bounce when everyone fits.
  - **One-column rows** (2–3 players, and the iPad; changed 2026-12-27): the two-column pill, wider, built from the same component so the two can't drift apart. **Left:** the emoji, then a stack with the name (and "Flip 7" when flipped) on top and the round chip under it, left-aligned, so the chip is in the same place on every row. **Right:** a right-aligned stack with the badge (rank with the crown, the AC-12 status or "Flip 7 · choose") on top and the total under it, the small "138 →" on the big number's baseline, 4 pt before it. Both stacks are centered in the pill, which is 60 pt tall (52 pt on screens 700 pt tall or less, so 3 players and the "more to beat" strip fit unscrolled), with at least 8 pt under the big number.
  - **4–8 players (iPhone):** a two-column grid of half-width pills, filled left to right then down, in seat order. Each pill is about 56 pt tall, in the player's color with white text: the emoji in a 32 pt circle; the name (truncated only if it doesn't fit) with the badge on the right; then the round chip ("+26", "Bust" or "–") and the total (21 pt, tabular). The player being entered gets the light ring, and their chip turns solid white. The whole pill is one button, labelled like "Bryan, total 149, 175 with this round, 12 more" (AC-17), and it selects that player for the card selector. The total is the projected total, with the "149 →" marker when it differs (AC-17).
  - **Fit:** with 8 players, the one-line header ("Flip 7 · Round 9", back and timer), the grid, the card selector (44 pt number cards in 5 columns; modifiers in one row of six in every edition, with the Flipmas Gift Card in the number grid; Bust, Clear and Next player in one row) and the toolbar fit a 390×844 screen with no scrolling. Everything stays at least 44 pt.
  - **375×667:** if the players don't all fit, only the player list scrolls; the card panel and toolbar stay fixed.
  - **Next player and tapping a pill:** move the entered player's row fully into view above the card panel wherever the list can scroll.
- AC-14a: **Selection rings** (2026-12-27): a selected pill or option's light ring (3 pt background, then 2 pt text color, outside the element) always shows in full: lists, panes, sheets and scroll areas leave room for it (padding and scroll margin), on every screen that uses it.
- AC-17: **Projected totals on the pills** (added 2026-12-27, every edition).
  - **Projected total:** each pill's big total is the player's total before this round plus what's entered for them now: number cards, modifiers, Gift Card, ÷2 and minus cards, the Flip 7 bonus, and any Brutal −15 received (the same round-level points as AC-12). It updates live as cards are toggled and becomes the real total on **Confirm round**. Nothing entered: the total as is. A bust adds 0; in Brutal Mode a busted player's minus cards still count. A Brutal Flip 7 whose choice is still pending (AC-16) adds no bonus and gives no penalty.
  - **Marker:** whenever the projected total differs from the banked total, the banked total shows small before the big number with an arrow: **"138 → 169"** (about 11 pt, semi-bold, white at 80%, tabular, real minus sign). The small part shares the big total's baseline, about 4 pt before it. It goes when the two are equal and after Confirm round. The round chip is unchanged.
  - **Fit (NFR-6):** if a pill can't hold everything, only that pill's small "138 →" is hidden; then the name truncates. On the two-column pills that's when the bottom row (chip, "138 →", total) doesn't fit on one line; on the one-column rows, when the full name (or the chip) and the badge or total line don't fit side by side. The big total never shrinks or wraps and the chip is never cut off.
  - **Standings:** rank badges, the crown and the AC-12 statuses ("Needs 45", "12 more", "Winning", "Leading") all use projected totals, so they show what would happen if everyone kept their current hand. Ranks show once anything is scored. Results, History and Stats use confirmed totals only.
  - **Accessible label:** "Bryan, total 138, 169 with this round, 4th"; with nothing entered, just the total and the rank.
  - **iPad landscape:** the two-pane layout stays, with full-width rows in seat order and the same badges.
- AC-15: **With a Vengeance** (added 2026-12-25).
  - **Number tiles:** 0–13 plus **Lucky 13**, 15 tiles in 3 rows of 5, in the cream card style. The 13's numeral is `#2F80C8`. **Lucky 13** and **the Zero** are special cards: a striped rainbow numeral (§6) with the dark outline, a gold border, no extra text, and the accessible names "Lucky 13" and "The Zero". Lucky 13 sits next to the 13: last in 0→13 order, first in 13→0. The order chip reads 0→13 / 13→0. Classic and Flipmas keep their normal 0.
  - **Modifiers:** one row of six, ÷2 and −2, −4, −6, −8, −10, coral with white outlined numerals, toggling like Classic modifiers with the ring and ✓. No positive modifiers, ×2 or Gift Card.
  - **Scoring, in order:** (1) sum the number tiles; the 13 and Lucky 13 are 13 each. (2) The Zero without a Flip 7 makes that total 0. (3) A Flip 7 is 7 different tiles: the Zero counts, and the 13 and Lucky 13 count as two. (4) ÷2 halves the total, rounding down. (5) Subtract the minus cards. (6) Standard: the round can't go below 0; Brutal Mode: no floor. (7) A Flip 7 adds +15 (Brutal: AC-16). Example: number cards 48, ÷2 → 24, −4 → 20, Flip 7 +15 → **35**.
  - **Bust** scores 0. In Brutal Mode, minus cards can still be added to a busted player, so their round can be negative. **Unlucky 7** is just a 7.
  - **Negatives** (Brutal): rounds and totals can go below 0 and show with a real minus sign (−) everywhere. A negative round comes from minus cards (Brutal Mode has no keypad − key since 2026-12-26).
  - **History:** game detail lists each round's breakdown per player: tiles, ÷2, minus cards, the Zero, and a Flip 7 given away.
  - Live "more to win" (AC-12) and the winner rules (FR-11) use these scores, negatives included.
- AC-16: **Brutal Mode: the Flip 7 choice** (changed 2026-12-27: made at Confirm round, mockup "Brutal choice · live standings").
  - **When:** selecting a Flip 7 no longer opens a sheet. The player's pill shows a **"Flip 7 · choose"** badge in place of the rank or AC-12 status, and while the choice is pending their projected total (AC-17) has no bonus and no penalty. **Confirm round** opens the choice sheet first when anyone has a pending Brutal Flip 7; confirming the choice confirms the round in the same step. Dismissing the sheet (Close, Esc or tapping outside) confirms nothing. Two Flip 7s in one round get one sheet each, in seat order, before the round is confirmed; each sheet's standings include the choices already made. In the Rounds editor (AC-8) the "Flip 7: …" chip opens the same sheet with the saved choice selected, and a Flip 7 made while editing is chosen at **Save round**. A reopened round (Undo) keeps its saved choice, and its chip can change it.
  - **Header:** "[Name] flipped 7!" with their emoji in their color; the subtitle "Pick one to see the standings after this round" on its own line.
  - **Options:** a 2-column grid of pill buttons in each player's color, with their emoji and name: first **"+15 [Name]"** for the player who flipped 7, then **"−15 [Name]"** for the three other players with the highest projected totals (highest first; seat order breaks ties), then **"More players…"** (neutral, outlined), which adds the rest in the same order. Any other player can get the −15, busted or not. The selected option gets the light ring; nothing is selected at first, and the confirm button stays disabled until one is.
  - **Status line**, worked out for the selected option with the FR-11 rules (margin past own target, then total; handicaps included): "Game ends · Paul wins" (or "· you win" for the player who flipped 7) when someone reaches their target; "Game continues · no one reaches 200" (the shared target, or "their target" when targets differ); "Tie · play another round" when FR-11 AC-4 would apply.
  - **Standings list:** every player as they'd stand after this round with the option applied, in FR-11 order: rank, a small emoji circle in their color, the name ("(you)" and a highlighted row for the player who flipped 7), the total in one right-aligned column (real minus sign), and a fixed-width marker column: **▲15** (green) for whoever gains, **▼15** (red) for whoever loses. Before anything is picked, there's no bonus or penalty.
  - **Confirm button:** names the choice: "−15 to Paul · confirm round", "+15 to Bryan · confirm round" ("· save round" or "· done" in the Rounds editor). A long name truncates there; nothing else does.
  - **Fit:** everything on one line (NFR-6), tap targets of 44 pt. With 8 players and More expanded, the sheet fits at 390×844; at 375×667 only the standings list scrolls.
  - **Data:** no schema change: the round saves `flip7Choice: { type: 'bonus' | 'penalty', targetPlayerId? }`, and a Brutal round with a Flip 7 is only confirmed with a choice. Old Brutal games with a saved choice load and display unchanged. Standard Vengeance always adds +15.
- AC-18: **Transfer a hand** (added 2026-12-27, mockup "Transfer hand"), for a hand entered on the wrong player.
  - **Button:** a ⇄ **Transfer** button next to the card-order pill in the card panel header (44 pt, one line); the formula to its right truncates with an ellipsis when space runs out.
  - **Sheet:** "Transfer [Name]'s hand", with **Close**: every other player in seat order as a full-width pill in their color (emoji, name, and this round's score on the right: "+41", "Bust" or "—"). Tapping outside or Esc closes it.
  - **Action** (A, the selected player; B, the one picked): B has no cards → A's hand moves to B and A is cleared; both have cards → the hands swap as they are; A has none and B has → B's hand moves to A; neither → B is dimmed and does nothing. The whole hand moves: number cards, modifiers, Bust, the Zero and Lucky 13, Gift Card, ÷2, minus cards and the Flip 7. In Brutal Mode the "Flip 7 · choose" badge follows the hand (AC-16); a saved +15/−15 choice on a moved Flip 7 is cleared, so it's chosen again.
  - **After:** the sheet closes and the next player in seat order after A with no cards is selected (wrapping around; it may be one of the two); if everyone has cards, A stays selected. **Undo** (and ⌘Z) reverses a transfer in one step.
  - **Rounds editor** (AC-8): Transfer works the same in the card selector; a moved Brutal Flip 7 is chosen again at **Save round**.
  - **iPad keyboard:** **T** opens Transfer; the arrow keys and Enter pick a player; Esc closes. Listed in the ? overlay.

### FR-9 Dutch Blitz (Rounds template)

- AC-1: Each round, every player has two steppers: Dutch pile cards (+1 each, 0–40) and Blitz pile cards left (−2 each, 0–10). The labels read "Dutch +1" and "Blitz −2", with the true minus sign (−), as do negative round scores. Tapping a stepper's number opens the number pad. A player with Dutch cards and an empty Blitz pile is marked "Blitz!".
- AC-2: The round score is shown before confirming. Confirm Round updates the totals.
- AC-3: The game ends after a round in which any player reaches their target. Confirming that round opens Results. If editing a past round ends the game, the screen shows a Game over banner instead of leaving.
- AC-4: Undo reopens the last confirmed round for correction. It's available while the new round is still blank.

### FR-10 Monopoly (Placement template)

- AC-1: Each player has a Bankrupt button. Tapping it records their elimination order and the time.
- AC-2: When only one player is left, that player wins and the game moves to Results.
- AC-3: End Game (ending early) asks for each remaining player's net worth, as a single number. The app ranks remaining players by net worth, above the bankrupt players, and the order can be adjusted by dragging before finalizing. Net worth is stored as a plain whole number and shown as dollars with thousands separators, for example $2,000, everywhere it appears: the entry display, the ranking screen, Results, History and the tie screen (changed 2026-11-18). If players tie for the top net worth, the tie screen opens (FR-11 AC-3). A shared win puts every tied player in 1st, and the next player takes the place after them (1st, 1st, 3rd). Ties lower down keep the order shown on the ranking screen.
- AC-4: The game saves placements, net worth (if the game ended early), start and end times, and game length without pauses.

### FR-11 Winners and tie-breakers

- AC-1: In target games (Flip 7 and Dutch Blitz), the winner is the player with the largest margin past their own target. If margins tie, the higher total wins.
- AC-1a: In Flip 7: With a Vengeance, the totals come from the Vengeance scoring (FR-8 AC-15), and in Brutal Mode they can be negative; margins past target and totals are compared the same way. The Brutal Flip 7 choice sheet (FR-8 AC-16) previews the winner, a continued game or an AC-4 tie with these same rules.
- AC-2: In Ticket to Ride, a tie on total score goes to the player with the most completed destination tickets, then to the longest-path holder.
- AC-3: If a tie remains or the game has no official tie-breaker, a tie screen offers two choices: declare a shared win, or pick the winner of an outside tie-breaker. With a shared win, Results says "Shared win" with the winners' names on the line below.
- AC-4: In Flip 7, if players are still tied on both margin and total, the tie screen's default option is "Play another round" (per the official FAQ). It continues the game with all players, not just the tied ones. The extra round adds to the running totals and targets don't change. Any player can win it, including one who wasn't tied. After that round, the winner is decided again under AC-1, and the tie screen comes back if the tie remains, as many times as needed. Shared win and the outside tie-breaker stay available each time. Example: Alex and Sam both on 212 to a 200 target (+12), Jordan on 185. In the extra round Alex scores 20, Sam busts and Jordan scores 30: Alex wins on 232 (+32), Jordan is 2nd on 215 (+15), Sam 3rd on 212.

### FR-12 Results and Finalize

- AC-1: The results screen shows an animated podium in player colors, final scores, and margins past target where they apply. Results are always in standings order, even for Flip 7, whose play screen keeps seat order (FR-8 AC-14).
- AC-2: Finalize saves the game to history and marks it finished. A finished game can still be edited from History. The edit changes it in place: changes are a draft until Save, the game stays finished, and its length doesn't change.
- AC-3 (changed 2027-01-02): Results has three buttons, for every game including table games (FR-22). Like the old Finalize, each is unavailable until any tie is settled, and each finalizes the game first (a table game is already saved).
  - **Play again:** the large button, full width. It **starts the next game at once** with the same players, seat order and options: Flip 7's edition (and Brutal Mode), each player's target and colors; for a table game, the same deck and rules, the layout and every area's rotation. **The next player in seat order goes first** (the seats rotate by one; a table game keeps its seats and starts with the player after the last game's first). Guests reuse their guest profiles, and players deleted since are skipped (a table then picks its layout again). If too few players are left, it opens Change setup instead. P on a keyboard (FR-20).
  - **Change setup:** opens the setup pre-filled, waiting for changes and Start (FR-3 AC-6). It keeps the same first player. For a table game, the table setup lists the same players in the same seats with the same first player; if the seats are unchanged, Seats opens with the same layout and rotations.
  - **Done:** goes Home.
  - **Layout:** Change setup and Done sit side by side under Play again. All three are at least 44 pt and never wrap (NFR-6). **Edit** (scores) moved to the header's top right.
  - **Fixed 2027-01-02:** replaying a table game kept no players. Both buttons keep them. A table game's snapshot (§5 `settings.table`) stores its layout, rotations by seat and first seat.

### FR-13 History

- AC-1: History lists finished games, newest first, and can be filtered by game and by player. Games are grouped as This week (the last 7 days), Earlier in <month>, then <Month Year>. The player filter lists saved players who appear in history, deleted ones included.
- AC-2: Each game's detail screen shows players, scores, the game's score breakdown, length and handicap targets.
- AC-3 Delete games (added 2027-01-02):
  - **One game:** every game's detail screen (every game, table and deck games included, and History's side pane on iPad) ends with a **Delete game** button in the danger style: outlined, with red text and border (`--color-danger`, the bust note's red in each mode), never a filled color, so it can't look like a player pill. It asks "**Delete this game?** It'll be removed from History and Stats." (**Keep** / **Delete**), then goes back to History.
  - **Several games:** History's header has **Select**. In select mode each game row is a checkbox (a tap checks it instead of opening it), and a bar under the filters has **Select all** (or **Select none** when all are checked) and **Delete (N)**; the header button reads **Cancel**. **Select all** checks only the games the current filter shows, and only shown games are deleted. One confirmation: "**Delete N games?** They'll be removed from History and Stats."
  - **Undo:** after a delete, a toast "**Deleted N games**" (or "1 game") with **Undo** shows for about 5 s, above the tab bar, and survives going back to History. Undo brings the games back everywhere.
  - **Stats** update at once without deleted games: win rates, head to head, streaks and records, the regret tracker and the Frequent player order (FR-2 AC-5).
  - **Backups and merge:** a delete is the existing soft delete (NFR-5): the game stays in the database with `deletedAt` set, so a backup carries it as deleted (never as a visible game) and a merge keeps it deleted, since the delete is newer than any copy made before it; a merge into another device deletes it there too. Undo clears `deletedAt` with a newer `updatedAt`, so it also wins over a backup that carried the delete.

### FR-14 Stats

- AC-1: Stats are shown per game, plus an overall win comparison across all games.
- AC-2: Stats are rates and averages, never raw totals: win %, avg vs target, avg winning lead, average placement. The exceptions are records and counts the owner asked for (best round, comebacks, streaks, penalties and the other Flip 7 counts in AC-8 to AC-11).
  - A shared win among k players counts as 1/k of a win for each of them.
  - The overall win comparison is the mean of a player's per-game win %, using only games where they've reached the minimum.
  - Margins: see AC-6a. Parcheesi and Monopoly use average placement only.
  - Fewest rounds to 200 (Flip 7) counts only players whose target was 200, grouped by player count.
- AC-3: A player's stats for a game appear only after they've played the minimum number of games of it (default 5, adjustable in Settings).
- AC-4: Head-to-head records only count games where both players took part. Whoever placed higher wins the matchup, and a shared placement counts as a tie.
- AC-5: Game-specific stats (Flip 7's two editions count together in every Flip 7 stat, since the scoring is otherwise the same):
  - Parcheesi: average pawns home; average triple doublets per game, and the most in one game (owner request, M10)
  - Ticket to Ride: ticket completion rate and longest-path wins
  - Flip 7: Flip 7 count, bust rate, and fewest rounds to 200. Per player, a Flip 7 rate and a bust rate, each as a % of rounds played, shown only for players who've reached the minimum number of games (AC-3)
  - Dutch Blitz: rounds to finish
  - Monopoly: average game length
- AC-6: How Stats shows them:
  - Players in stats are saved profiles that aren't deleted, guests or hidden. Their opponents' games still count.
  - Each game tab has a win-rate board (players under the minimum show "3 of 5 games played"), head to head, the game's records, and a win % over time chart (owner decision). "All games" shows the overall figure.
  - Game-specific stats are shown as rates or averages, each with the leading player (for example "Most Flip 7s per game", "Lowest bust rate", "Best ticket completion rate", "Longest path most often"). Group-level figures (Dutch Blitz rounds to finish, Monopoly game length, triple doublets per player per game) have no player.
  - Fewest rounds to 200 is listed for each player count.
  - Head to head opens on the two players with the most games together. The picker can switch either player. Under the score it shows **"When ahead: Alex by 18, Sam by 11"**: each player's average points ahead in the games they won against the other (renamed from "Avg margin when winning", same number).
  - The Players screen shows each player's overall win %, or "stats after N".
- AC-7: **Flip 7: Vengeance** is its own game in Stats (added 2026-12-25): its own tab next to Flip 7, which keeps Classic and Flipmas together. It has the same stats as Flip 7 (win %, Flip 7 rate, bust rate, fewest rounds to 200 and the rest), Brutal games included, and it counts as its own game in the "All games" overall average. Games are still saved as Flip 7 with their edition; only Stats splits them.
- AC-6a: **Clear margin labels** (added 2026-12-25; "margin" used to mean three things). Each shows its sign ("+8", "−12") and has a one-line explanation in Stats.
  - **Avg vs target** (Flip 7, Flip 7: Vengeance, Dutch Blitz): final total minus the player's own target, averaged over every game, wins and losses. The same number as the old "avg margin" for these games.
  - **Avg winning lead** (the same three, and Ticket to Ride): in games the player won alone, their lead over the runner-up. In target games it's measured past each player's own target, so handicaps are fair; in Ticket to Ride it's final score minus the runner-up's (the old Ticket to Ride "avg margin"). A shared win has no lead.
  - The win-rate board shows both on a line under each player, with an explanation of each under the board.
- AC-8: **Flip 7 stats, every edition** (on both the Flip 7 and Flip 7: Vengeance tabs). Card stats use only rounds entered with the card selector; typed rounds count toward score stats but not card stats. Every stat follows the minimum-games rule (AC-3) and leaves out guests and hidden players.
  - **Best round:** the highest single-round score (round-level, so a Brutal −15 counts), who, which round and when.
  - **Average round:** average round score per player.
  - **Cards per round:** the average number of number cards held on rounds that didn't bust (the 13 and Lucky 13 count as two), shown beside the bust rate as a risk-vs-reward pair.
  - **Bust-free streak:** the most consecutive rounds without a bust, across the tab's games in date order.
  - **Comebacks:** wins where the player was last (lowest total past their own target, not tied with everyone) at the end of round ⌈n/2⌉ of an n-round game.
  - **Closest win:** the smallest winning lead (AC-6a), who and when.
  - **Modifier luck:** average modifier points per card-entered round: + modifiers and what ×2 added in Classic and Flipmas (Gift Cards are counted separately); in Vengeance, minus what ÷2 removed and the minus cards (a bust counts 0, or its minus cards in Brutal).
  - **Lucky number:** each player's most often held number card (ties go to the higher card; Lucky 13 counts as 13).
  - Bust rate, Flip 7 rate and fewest rounds to 200 move into these sections; the Flip 7 tabs no longer have a separate records list or "Flip 7 and bust rates" list.
- AC-9: **Vengeance only:** **Zero rounds** (share of card rounds holding the Zero, and how many of those still made a Flip 7), **Lucky 13 doubles** (rounds with both the 13 and Lucky 13), **Halved** (rounds with ÷2), and **Points lost to minus cards** (the total and the average per game, including what ÷2 removed).
- AC-10: **Brutal Mode only,** shown on the Vengeance tab only when Brutal games exist: **Penalties given** (Flip 7s used to give −15, beside how many the player received), **Nemesis** (per player, who gave them −15 most often; ties go to whoever did it most recently), **Negative rounds** (per player) and the **Lowest total** ever reached, with who and when.
- AC-11: **Flipmas:** **Gift Cards** collected per player (and per game), on the Flip 7 tab, when Flipmas games exist.
- AC-12: **Layout of the Flip 7 tabs:** after the win-rate board and head to head, the stats are grouped into sections: **Winning** (win %, avg vs target, avg winning lead, comebacks, closest win), **Rounds** (average round, best round, cards per round, bust rate, bust-free streak, Flip 7 rate, fewest rounds to 200), **Cards** (modifier luck, lucky number, then the Vengeance or Flipmas stats) and **Brutal**. Each is a list of rows: the label and a one-line explanation on the left, the value and the leader (and a detail such as "Round 4 · Dec 12") on the right. A per-player row's value is a 44 pt button that expands it to show every eligible player. Each section can be collapsed. Labels never wrap at 375 px (NFR-6).

### FR-15 Export and restore

- AC-1: Export writes all data, soft-deleted records included, to one JSON file with a schema version. The file can be saved or shared through the iOS share sheet.
- AC-2: Restore replaces all local data with a chosen export file, after the owner confirms.
- AC-3 (2026-12-31): custom decks (FR-21) are included in exports and restores.

### FR-16 Merge import

- AC-1: Merge adds records that aren't on this device and skips ones already here (matched by ID). Where the same record was edited on both devices, the newer `updatedAt` wins. Deletions carry over.
- AC-2: A preview shows counts of new games, new players and conflicts before anything changes.
- AC-3: An automatic backup is saved before every merge.
- AC-4: Players with the same name on both devices are flagged with a "Merge these?" prompt. Settings also has a tool to merge players later.
- AC-5: How it works:
  - Records are matched by id across players, games, seats, rounds, turn logs and custom decks (2026-12-31; the preview counts new decks). Settings aren't merged: they're this device's preferences.
  - If both copies have exactly the same `updatedAt`, this device's copy is kept, so merging can't flip-flop. Running the same merge twice changes nothing the second time.
  - The preview lists new games, new players, other new records, edits where the other device's copy is newer (taken), edits where this device's is newer (kept), and records already the same. "Merge" is disabled when there's nothing to merge.
  - The automatic backup is stored on this device (the newest 3 are kept, and they aren't part of exports). Settings offers **Undo last merge**, which restores it after a confirm.
  - "Merge these?" keeps the profile with more games (its name, emoji and color) and moves the other's games into it. Two players who played in the same game can't be merged. A player merge also saves an automatic backup first.

### FR-17 Backup reminder

- AC-1: An optional reminder suggests a backup every N games or every month (configurable). It shows the date of the last backup.

### FR-18 Number entry

- AC-1: Small counts (pawns home, triple doublets, Dutch Blitz pile cards) use +/− steppers. A single tap changes the value by exactly 1. Pressing and holding + or − repeats, starting after about 400 ms and speeding up while held. It stops the moment the finger lifts, slides off, or the value hits its limit. Steppers turn off iOS text selection and the long-press menu.
- AC-2: Open-ended numbers use a custom keypad: Monopoly net worth and Ticket to Ride ticket values. Other steppers open the iOS number pad on tap. Flip 7 has no keypad (changed 2026-12-26): its rounds are entered with the card selector (FR-8 AC-7).
- AC-3: Tapping a number directly opens the iOS number pad instead.

### FR-19 Feedback and motion

- AC-1: Scores count up, and player pills slide when the rankings change (Dutch Blitz). Flip 7 rows stay in seat order and its rank badges update instead (FR-8 AC-14). Flip 7's pill totals are projected (FR-8 AC-17), so they count up or down as cards are toggled, not only on Confirm round; the lead-change crown celebration (AC-2) still plays on confirmed totals only.
- AC-2: Mini celebrations play for a Flip 7, a lead change (the new leader briefly gets a crown), the Ticket to Ride final round, and a Monopoly bankruptcy or all four Parcheesi pawns home.
- AC-3: All animation is turned off when iOS Reduce Motion is on: no CSS transitions or animations at all, and no JavaScript motion.
- AC-4: How it works:
  - Totals count up over about half a second in Flip 7, Dutch Blitz and Ticket to Ride. Only a displayed number that changes animates (changed 2026-12-27): at Confirm round, Undo, after a Rounds edit that changes nothing and on Play again, a Flip 7 total that already shows its value stays put (no dip and count back up); the small "38 →" just goes.
  - In Dutch Blitz, once a round is confirmed, the player rows are shown in standings order (margin past target, then total), so they slide when the ranking changes. Before the first round they're in seat order, and the order never changes while a round is being entered. Flip 7 keeps seat order throughout (FR-8 AC-14).
  - The leader has a crown, which pops in when the lead changes.
  - A celebration is a short message with a burst (about 1.6 s), with a light vibration where the device supports it (spec C-3).
  - The podium's steps rise from 3rd to 1st, then the crown pops.
  - With Reduce Motion, celebrations still show their message, without any motion.

### FR-20 Keyboard shortcuts

These only apply when a hardware keyboard is used (iPad with a keyboard case). Nothing changes on the iPhone. They're active in Flip 7, Ticket to Ride and Dutch Blitz.

- AC-1: Everywhere: ⌘Z Undo, Space pause or resume, Esc close a sheet or go back, ? show the shortcut list.
- AC-2: Flip 7:
  - 0–9 toggle that number card, and Shift+1/2/3 toggle 10/11/12.
  - + then 2/4/6/8/0 toggles a modifier (+0 means +10). X toggles ×2.
  - B is Bust and C is Clear. In 12 Days of Flipmas games, G toggles the Gift Card (listed in the ? overlay only in those games).
  - With a Vengeance: digits and ⇧1/2/3 as in Classic, ⇧4 toggles 13 and L toggles Lucky 13. / toggles ÷2, and − then 2/4/6/8/0 toggles −2 to −10. In Brutal Mode, Confirm round (Enter) opens the Flip 7 choice sheet (FR-8 AC-16): the arrow keys move between the options and Enter selects one; once one is selected, ⌘Enter (or Enter on the confirm button) confirms; Esc closes without confirming. All listed in the ? overlay.
  - Flip 7 has no keypad (2026-12-26): K, F and Delete do nothing there.
  - Flip 7 Transfer (FR-8 AC-18): T opens it; the arrows and Enter pick a player; Esc closes.
  - Enter goes to the next player, and on the last player it's Confirm round.
- AC-3: Ticket to Ride:
  - 1–6 claim a route of that length. T draws train cards, D draws tickets, L opens the turn log.
  - In end-of-game scoring: digits type a ticket value, and C or X adds it as completed or failed. Enter with a value typed adds it as completed (the default for new tickets). Each of these keeps Add ticket open for the next one. Enter with nothing typed closes it. P toggles the longest path for the current player.
- AC-4: Dutch Blitz:
  - Tab or the arrow keys move between players and between the Dutch and Blitz fields.
  - Digits type a value, and + or − change it by 1 (holding repeats).
  - Enter confirms the round.
- AC-5: Shortcuts don't fire while typing in a text field, except Enter and Esc. Keyboard focus rings must be visible.
- AC-6: The ? overlay lists the shortcuts active on the current screen.
- AC-7 (M14 decisions):
  - Safari and ⌘Z or Space: the app takes both keys (it cancels the browser's own action, such as Space scrolling the page), so they aren't lost to Safari outside a text field. In a text field, ⌘Z stays Safari's text undo. Ctrl+Z also works, as a fallback if iPadOS keeps ⌘Z on a device. This was checked in the WebKit engine; the on-device check is on the iPad checklist.
  - Esc: ⌘. also works, because the Magic Keyboard for iPad has no Esc key. Esc in a text field leaves the field first; on a game screen it goes back (and pauses, as the back arrow does); in a sheet or dialog it closes it.
  - Space and Enter press a button that has a visible keyboard focus ring, as usual, instead of running the shortcut.
  - The game-wide keys (⌘Z, Space, Esc and ?) also work in Parcheesi and Monopoly.
  - Flip 7: card keys toggle, like taps, so pressing a selected card's key again unselects it. Only B (the Bust button) records a bust. After +, any other key cancels the modifier.
  - Ticket to Ride: Enter on the turn screen opens final scoring once play is over. In end-of-game scoring, a digit opens Add ticket starting with that digit, and Enter opens it empty. Inside it, C, X and Enter add tickets as described in AC-3, and Enter with nothing typed or Esc closes it. Outside it, the left and right arrows move between players and Esc goes back to the game.
  - Dutch Blitz: Tab skips the − and + buttons, since + and − (or =) do their job. The first arrow press goes to the first field. Holding + or − repeats through the keyboard's own key repeat.
  - On the iPad, Tab may only move between text fields unless keyboard navigation is on in Settings. Nothing in FR-20 needs Tab to reach a button.
- AC-8: Results: P is Play again, once any tie is settled.

### FR-21 Custom decks (added 2026-12-31)

- **AC-1 Scope.** A generic deck tool: no game rules, scoring, busts or card effects. Players apply their own rules, and the app only shuffles, deals and tracks turns. Nothing goes to History or Stats.
- **AC-2 Entry.** A **Decks** button on Home, under New game, opens the Decks list. It's separate from the game picker.
- **AC-3 Presets.** Only **Standard 52**: A, 2–10, J, Q, K in four suits (e.g. "A♠", "10♥"), one of each. The suits use palette colors: ♠ Blue, ♥ Red, ♣ Green, ♦ Orange. Presets are defined in code, can be played and duplicated, but can't be edited or deleted. No preset is based on any commercial game's deck.
- **AC-4 Decks list.**
  - Each row shows a sample card (the first card type with a count above 0), the name and the total card count, plus a "Preset" tag on presets.
  - Each row has **Play**, **Table** and a menu with **Edit**, **Duplicate** and **Delete**. Delete asks to confirm and is a soft delete. Presets show only Play, Table and Duplicate.
  - A **New deck** button opens the editor on an empty deck named "New deck".
- **AC-5 Deck editor.**
  - **Card types:** a label (1–4 characters, e.g. 0, 13, −5, +4, ×2, ½, A, Wild), a color from the profile palette, and a count of 0–99 with − and + steppers (hold to repeat, as FR-18). A count of 0 keeps the type in the list but out of the deck.
  - **Add card:** one new type, label "?", count 1, the next palette color.
  - **Add range:**
    - From and To: any whole numbers, including 0 and negatives, in either direction.
    - Step: a whole number of 1 or more, default 1.
    - A count for each card, default 1.
    - An optional prefix and suffix (e.g. "+", "×").
    - Color: one for the whole range, or "cycle", which gives each value the next palette color in turn.
    - A preview line ("0, 1, 2 … 12 · 13 cards") shows before adding. A range whose labels would exceed 4 characters is refused with a message. Minus signs are written "−" (U+2212).
  - **Rows:** each can be edited, reordered by drag (the existing `SortableList`), duplicated or deleted. **Duplicate deck** sits in the editor's toolbar.
  - **Live total:** a running card total. The deck is capped at **500 cards**: + buttons and Add range stop at the cap, with "500 cards max".
  - **Save rules:** Save needs a name of 1–30 characters and at least one card. Leaving with unsaved changes asks to confirm.
  - **No wrapping (NFR-6):** labels never wrap. 3–4 character labels use a smaller font size so they fit the card.
- **AC-5a Editor changes (2026-12-31, FR-22 batch).** These replace the "?" default label and the profile-palette colors above:
  - **New card labels:**
    - Add card and every new row start with an **empty label**. "?" shows only as grey placeholder text.
    - The label field gets focus right away, so the iPhone keyboard opens.
    - Tapping an existing label selects all of its text, so typing replaces it.
  - **Saving:** a card type with an empty label can't be saved. Its row shows "Add a label" in red text, and Save points to the first such row.
  - **Counts (added 2027-01-02):** on the Cards tab and in the card sheet.
    - **Tap the count to type it:** a number field on the numeric keypad, with the current value selected. It saves on blur or Done, clamped to 0–99 (and to the 500-card cap). Only digits are accepted; an empty field changes nothing.
    - **Scroll-safe steppers:** + and − step only when the finger lifts without moving more than about 8 points. Taps are ignored while the list is scrolling and for about 250 ms after it stops (scrolls by a finger or wheel and their momentum; the app's own scrolling doesn't count). Nothing happens on the press itself.
    - **Hold to repeat:** as FR-18, but it starts only after a still hold of about 400 ms, with the first step at that moment. Other steppers (Settings) are unchanged.
  - **Color:** comes from the **deck card palette** (§6), shown as a 6-column grid of swatches. Each swatch is at least 44 pt, with a check on the selected one.
    - Add card uses the next palette color.
    - Add range "Cycle colors" steps through the 20 hue colors in palette order.
  - **Ranges:** Add range still makes numeric labels.
  - **Tabs:** the editor has **Cards | Rules** tabs (FR-22).
- **AC-6 Solo play.**
  - Tapping the deck flips the top card onto a face-up pile.
  - A strip shows the last 8 flips, newest first.
  - **Undo** returns the last flipped card to the top of the deck.
  - **Shuffle in** returns every flipped card to the deck and shuffles it.
  - **Reset** reshuffles the full deck (asks to confirm once anything is flipped).
  - When the deck is empty, the deck shows "Empty · Shuffle in". No card counts are shown.
- **AC-7 Table setup.**
  - Pick the deck and 2–4 players, from saved profiles or guests (the existing setup picker).
  - Pick **who goes first**.
  - Then the **Seats** step: each area shows a large rotate arrow, and tapping it turns the area 90° until it faces its player. **Start** begins play.
  - **Layout picker (added 2026-12-31):** the Seats step starts with a **Layout** picker at the top: small thumbnails with labels, showing only the layouts for the current player count (AC-8). Picking one resets each area to that layout's default rotation; the rotate arrows still fine-tune. The last layout used for each player count is remembered on the device as the next default.
  - There are no rotate controls during play.
- **AC-8 Layouts.** Areas sit along the screen's long edges.
  - **Phone portrait:**
    - 4 players: 2×2. The left areas face the left edge and the right areas face the right edge.
    - 3 players: three equal horizontal strips, facing left, right, left by default.
    - 2 players: left and right halves.
  - **iPad landscape:** the same layouts turned to the top and bottom edges.
  - The Seats step can turn any area to face any edge.
  - **More layouts (added 2026-12-31)**, picked in Seats (AC-7):
    - 2 players: **Long sides** (the halves above) or **Short ends** (top and bottom halves at full width).
    - 3 players: **Strips** (above) or **Around** (a wide band at each short end, plus one full-width middle area facing a long side).
    - 4 players: **Long sides** (the 2×2 above) or **Around** (a band at each short end, plus two taller middle areas, one facing each long side).
    - **Default rotations:** the top end faces the top edge (180°), the bottom end faces the bottom edge (0°), and side areas face their long edge. Seats still run clockwise.
    - **iPad landscape** uses the same layouts turned a quarter clockwise to fit: the short ends become the left and right edges.
    - The center notes and End round box face the two edges the layout's ends face.
    - Everything else works in every layout, and the session copy (AC-18) keeps the layout and rotations.
- **AC-9 An area shows:** the emoji circle, the name, a status tag (**Your turn / Waiting / Out / Pick a player**) and the hand in draw order. The newest card is highlighted for about 1 s.
  - **Narrow areas (added 2026-12-31):** if the area's facing width is under about 180 pt, or the name would otherwise truncate beside the status tag, the header stacks the name above the status tag instead (NFR-6).
  - **A stable header (fixed 2026-12-31):** whether to stack is decided from the unstacked row's own width, measured off-screen from its content (emoji, name, status tag and any Undo in the header), never from the current layout. So the choice can't flip back and forth (a Shield in the info line made small areas flicker). The info line under the header has a fixed height, and the hand never scrolls sideways, so a badge, an emoji or a scrollbar can't change the area's layout either.
  - No card counts appear anywhere.
  - **Out and bust tints (added 2027-01-02):** so it's obvious who's done for the round.
    - **Out** (stayed or put out): the area's background is `area-out-bg`, with a 1.5 pt inset `area-out-border`. The status tag is Out on `#3A5A8C`; the "banked →" totals (FR-22) use `area-out-note`.
    - **Bust** (FR-22): the background is `area-bust-bg`, with a 1.5 pt inset `area-bust-border`; the hand's cards drop to 55% opacity. The status tag is Bust on `#B91C1C`; the bust note ("Bust · duplicate 5") uses `area-bust-note`.
    - Secondary text in a tinted area uses its note color. Active (lighter background, white ring) and waiting (plain) areas are unchanged.
    - Rules off or on: Out tints in both; a bust only happens with rules on.
    - When an out or busted player is a valid target, the targeting ring and "Hold to …" label draw over the tint.
    - The tint fades in or out over about 150 ms (instant with Reduce Motion). It clears when a new round starts, and Undo restores the previous state. Every layout, both themes, iPad landscape.
  - Cards wrap in rows. They shrink to a minimum of 44 pt as the hand grows; past that, the hand scrolls inside the area.
- **AC-10 Turn order.**
  - Clockwise from the starting player, skipping players who are out.
  - The active area has the white ring (FR-8 AC-14a) and a slightly lighter background. Nothing is dimmed.
  - Round 1 starts with the chosen player.
  - **Next round's starter (changed 2026-12-31):** by default, the player who comes **after the last player to go out** in turn order (going out, staying, busting and being put out all count), counting everyone, since everyone is back in. If a rules round ended any other way (the unique numbers bonus, someone reaching N Number cards, or the deck running out, FR-22 AC-3), it's the player after whoever acted last. The Starts chip (AC-16) can pick someone else. This applies with and without rules. (Before, the starter just moved one seat on each round, so 2 players went back and forth.)
- **AC-11 Draw.**
  - The active player taps empty space in their area to draw the top card into their hand. **The turn then passes.**
  - Only the active area responds, and a second tap within 500 ms is ignored.
  - **Rules games with manual actions off (added 2026-12-31):** a tap **anywhere** in the active area draws, a tap on a card included. The one exception is a kept action card: tapping it still opens **Use** (FR-22 AC-8). With manual actions on, or rules off, tapping a card lifts it (AC-13). The 500 ms debounce applies.
- **AC-12 Go out.**
  - Press and hold empty space in your own area (on your turn) for 0.6 s.
  - A ring fills under your finger (it appears after 0.15 s, so a quick tap never flashes it). Letting go once the ring shows cancels: no draw and no out. Holding a card does nothing. No hint text.
  - Going out keeps your hand and passes the turn.
- **AC-13 Card actions.**
  - On your turn, tap a card in your hand to lift it, then choose **Discard**, **Give** (then hold a player who isn't out) or ✕ to cancel.
  - Neither action ends the turn.
  - **Picking a player is a hold (changed 2026-12-31):** for Give, and for Deal to… and Put out… (AC-14), press and hold the player's area for about 0.6 s, with the same ring as going out (AC-12). Letting go early cancels, and a tap does nothing. Eligible areas show **"Hold to give"**, **"Hold to deal N"** and **"Hold to put out"**. While a player is being picked, a hold on your own area picks you only where you're a valid target; it never means going out. (The keyboard still picks with Enter or Space, NFR-2.) Picking a **card** in a hand stays a tap.
- **AC-14 The center deck button** is icon-only and round, where the areas meet. Tapping it opens these in the active area, as buttons **Deal 1**, **Deal 2**, **Deal 3**, **Put out**, **Skip** and ✕. While you pick a player, the deck button becomes ✕ to cancel. Center notes and the End round box come as a pair, one copy facing each long edge:
  - **Deal to…:**
    - Choose 1, 2 or 3, then tap a player who isn't out (yourself included). Eligible areas show "Tap to deal N".
    - Cards go one at a time, about 150 ms apart (instant with Reduce Motion). The receiver's area shows "Dealt N by [Name]" for about 2 s.
    - **A deal is out of turn:** the active player keeps their turn.
  - **Put out…:** tap a player who isn't out (yourself included) to mark them out. Putting out the active player passes the turn.
  - **Skip:** end the turn without drawing.
- **AC-15 Undo.**
  - The most recent action of any kind (draw, out, discard, give, deal, put out, skip) can be undone, one step only.
  - A labeled button ("Undo draw", "Undo out", "Undo discard", "Undo give", "Undo deal", "Undo put out", "Undo skip") shows on the area of the player who acted, until the next action.
  - Where it sits: under the hand in a tall area. In a short area (4 players on a phone) it takes the status tag's place in the header, since its label already says what happened.
  - Undo restores the exact state before the action: the deck order, hands, statuses and turn. So an undone draw puts that card back on top.
- **AC-16 End of round.**
  - When everyone is out, a center box reads "Everyone's out · End round". It never ends automatically.
  - **Shown once (changed 2026-12-31):** the box (the reason, End round, the Starts chip, and later Undo end round) appears **once**, facing the next round's starter, instead of a copy facing each side. It turns to face the new starter when the Starts chip changes. Each area's own round result still faces its player.
  - **Starts chip (added 2026-12-31):** the box also shows **Starts: [Name]** with that player's emoji: the next round's starter (AC-10). Tapping it moves to the next player in turn order, so the group can choose someone else before tapping End round. The pick applies only to the next round. It's a neutral chip, not a player pill; only the emoji disc has the player's color. The session copy (AC-18) keeps the pick. With rules on, the same chip is in the rules box (FR-22 AC-8).
  - **End round** moves every hand to the discard pile, brings everyone back in, and starts the next round with the next starter (AC-10).
  - "Undo end round" shows in the center until the next round's first action. It restores the state before End round, including the Starts pick.
- **AC-17 Deck empty.**
  - A draw or deal from an empty deck first shuffles the discard pile back in, with a short "Reshuffled" note in the center.
  - If the discard pile is empty too, the deck button and draw do nothing, and the center shows "No cards left".
- **AC-18 Leaving.** The table has no header: a round Home button beside the deck button is Back. It asks to confirm ("Leave the table? Nothing is saved."). The table state is kept only for this session, in `sessionStorage`, so an iOS reload brings it back. It's cleared when you leave. It's never written to the database, backups or history.
- **AC-19 Comfort.**
  - The screen stays awake during table play (Screen Wake Lock, re-requested when the app returns to the foreground).
  - Reduce Motion turns deal and flip animations into instant changes.
  - Tap targets are at least 44 pt, cards included.
  - **Layout stability (added 2027-01-02):** after any action, an area settles at once. Its layout choices (name stacked over status, Undo in the header, the Resolving slot beside or above the hand, the regret chip's place) switch at most once, the area keeps its size, and its hand doesn't keep resizing; no ResizeObserver loop errors. Every choice is made from a measurement the choice can't change. The name-over-status choice allows for the widest status tag ("Pick a player"), so a status change alone never switches it. A seeded stress test checks this in every layout for 2–4 players, with long names, at 375×667 and 390×844 in WebKit and Chromium (NFR-7).
  - **Layout debug (added 2027-01-02):** Settings › **Advanced** › **Layout debug**, off by default and kept on this device only (not in backups). When on, every table area has a dashed outline, and a small log in the top corner lists each area's layout switches and resizes, newest last.
- **AC-20 Hand order (added 2026-12-31).**
  - **The setting:** a deck setting on the Cards tab, under the name. The options are:
    - **Draw order** (the default).
    - **High to low.**
    - **Low to high.**
  - **Grouping by kind (changed 2026-12-31):** both value orders show Number cards first, sorted by value in the chosen direction; then modifiers, sorted by value in the same direction; then action cards, in draw order. Actions that also count as numbers (FR-22 AC-2) sort with the Number cards by their Number value. So a +8 modifier never sorts among the numbers as an 8. Within each group, ties keep draw order. Decks without kinds (rules never set) are all Number cards.
  - **Value:** a Number card's points if it has them (FR-22), otherwise the number in its label ("−3" is −3, "+4" is 4, "×2" is 2). A modifier's value is its N. Labels with no number go last in their group, alphabetically.
  - **Migration:** decks set to the retired **Grouped** order switch to **Low to high**, on read and when an older backup is restored.
  - **Where it applies:**
    - **Table:** every hand.
    - **Solo play:** the recent strip. The pile's top card is always the newest flip.
  - **Highlight:** the newest card keeps its ~1 s highlight in its sorted position.
  - **Presets** use Draw order. To change it, duplicate the preset.

### FR-22 Deck rules (added 2026-12-31)

**General**
- **AC-1 Scope.** An optional, generic toolkit of mechanics, configured per deck on the editor's Rules tab.
  - Rules belong to a deck. To make another game with the same cards, duplicate the deck and change its rules.
  - There are no rule presets.
  - **Use rules off** (the default): the deck behaves exactly as FR-21 describes.
  - **Use rules on:** the table enforces the rules, keeps score, and saves games (AC-9).
  - Solo play ignores rules, except hand order.

**Card properties**
- **AC-2 Card properties sheet.** Tapping a card type opens a sheet with its label, color and count (as before), plus its **Kind**:
  - **Number** (the default): Points, a whole number from −99 to 999. It defaults to the label's number, or 0 if the label has none.
  - **Modifier:** **+N** (N from −99 to 99) or **×N**.
    - **×N range (changed 2026-12-31):** any value from **−5 to 5**, with up to 2 decimal places (×0.5, ×0, ×−1, ×1.5, ×0.25). The − and + buttons move it in 0.25 steps, and the field takes typed values. A new ×N card's label follows its value ("×0.5", "×−1") while it's still at its default; the owner can change it. The 4-character label limit still applies, so a longer value needs a shorter label, such as "½".
    - **Goes to (added 2026-12-31):** **Drawer** (the default: into the drawer's hand, as before), **Choose any player**, **Choose another player** or **Next player**. A modifier is always placed at once: there's no Keep option. See AC-7.
  - **Can target players who are out (added 2026-12-31):** a toggle, off by default, shown only when the Rules tab's Cards can target out players is **Per card** (AC-3), and only on eligible cards: Swap, Steal, Give this card, Make a player draw N, Discard a card from a player, Discard all, and modifiers whose Goes to isn't Drawer.
  - **Action:** a **Steps** list, a **When drawn** setting for the whole card, and Also counts as a number.
    - **Steps (added 2026-12-31):** every action has at least 1 step; **Add step** adds up to 3. Each step is a row ("Step 2 · Put out · Same as step 1"); tap it to open its Effect, its settings (N and so on) and its Target, with **Move up**, **Move down** and **Delete** buttons. A card with several steps opens with them all collapsed. The card's row in the editor shows "2 steps" or "3 steps".
      - Steps 2 and 3 also offer the target **Same as step 1**, and step 3 offers **Same as step 2**. A Swap step picks both its players at the table and never offers Same as step N; a later step's Same as step N that points at a Swap step means the **first** player picked in that Swap (2026-12-31). Otherwise the targets each step offers depend on its effect, as in the table below.
      - **Shield** can't be a step in a card with more than one step, and **Give this card** is allowed only as the last step.
      - **Migration:** existing action cards are 1-step cards with no change in behavior. Step 1 is stored in the card's own effect fields, and steps 2 and 3 in `then`.
    - **Effect** (for each step):
      - Give this card.
      - Skip a player's next turn.
      - Make a player draw N (1–5).
      - Put a player out.
      - Shield (cancels your next bust).
      - Draw again.
      - Swap a card with a player (changed 2026-12-31: between any two players, AC-7).
      - Discard a card from a player.
      - Steal a card from a player (added 2026-12-31).
      - All or nothing (added 2026-12-31).
      - Discard all (added 2026-12-31), with a card-level setting **Discard: Everything** (the default) or **Number cards only**.
      - **Bonus points (added 2026-12-31):** adds or subtracts N points (−99 to 99) to a player's round total, with no card left in their hand. It uses the usual targets (All four in the table below) and the out-player setting (AC-3). See AC-5 and AC-7.
    - **When drawn:**
      - **Resolve now**, or
      - **Keep:** the card goes to your hand and is used later on your turn (AC-7).
      - A Shield is always kept, and it triggers by itself.
    - **Target:** one of these, offered only where it makes sense for the effect (changed 2026-12-31):
      - Choose any player (including yourself).
      - Choose another player.
      - Yourself (forced).
      - Next player (the next player in turn order who isn't out).

      | Effect | Targets offered |
      |---|---|
      | Swap (changed 2026-12-31) | No Target choice: both players are picked at the table. The sheet shows **Pick any two players** |
      | Steal, Give this card | Choose another player, Next player |
      | Make a player draw N, Put a player out, Skip a player's next turn, Discard a card from a player, Discard all, Bonus points | All four |
      | Shield, Draw again, All or nothing | Always the drawer: no Target choice is shown |

      **Migration:** an existing card whose target its effect no longer allows switches to "Choose another player" (the fixed effects switch to the drawer), on read and when an older backup is restored. **Swap (2026-12-31):** existing Swap cards drop their saved Target, with no other change, on read and on restore.
    - **Also counts as a number (added 2026-12-31):** a toggle with a **Number value** (−99 to 999). The card shows the value as a small corner badge, in the editor and at the table. See AC-7.
    - **Warning (added 2026-12-31):** an All or nothing card on a deck whose unique numbers bonus is off shows "All or nothing needs the unique numbers bonus" on the card sheet. Saving is still allowed.

  Kind and its fields are saved even while rules are off, and the value hand orders group by Kind (FR-21 AC-20).

**Rules tab**
- **AC-3 Rules tab.** It starts with a **Use rules** toggle. Every option below is optional, and the defaults are marked.
  - **Turns:**
    - **One draw per turn** (the default), or
    - **Draw until you stay:** your turn continues until you stay (hold, as FR-21 AC-12) or bust.
  - **Bust:** any of these, each turned on separately.
    - **A duplicate Number**, compared by points or by label (a setting).
    - **Round total over N.** The total is the projected round score (AC-5).
    - **Drawing a chosen card type** (pick one from the deck's types).
    - **Bust score:** 0 (the default), or keep P% of the round score, rounded down.
    - **Negative modifiers count on a bust (added 2026-12-31),** labeled **Negatives count on a bust** (the full name doesn't fit at 375 pt, NFR-6): off by default. When on, a bust's round score is its bust score plus every negative +N modifier in the hand, plus any negative Bonus points received (AC-5). With it on, negative cards can also target busted players (AC-6 rule 15).
  - **Round ends** when any one of these happens:
    - **Everyone is out** (always on). Out means stayed, busted or put out.
    - **Someone has N Number cards** (optional).
    - **The deck runs out** (optional). With it on, an empty deck ends the round instead of reshuffling.
  - **Unique numbers bonus** (optional): holding N Number cards with different values gives +X and ends the round at once.
    - **Bonus goes to (added 2026-12-31):** **Yourself** (the default: +X to the player who reaches it) or **Your choice**: that player picks **Take +X**, or **Give −X** to any other player, whether in, stayed, put out or bust (AC-7). The choice is always offered when the table has at least one other player; +X is taken automatically only when there is no other player at all (AC-11).
  - **Stays: Regret tracker (added 2027-01-02):** a toggle, **on by default when the deck busts on a duplicate Number**, otherwise off (a deck that never set it follows its duplicate rule). See AC-10.
  - **Action cards (added 2026-12-31):** **Shields can be stolen**, on by default, applies to Steal and Swap. When off, Shields can't be tapped as the card to take, and a hand of only Shields counts as no cards.
  - **Cards can target out players (added 2026-12-31):** **Off** (the default), **All cards** (every eligible card; shortened from "All eligible cards" so it fits, NFR-6) or **Per card** (each eligible card's own toggle, AC-2).
    - **Eligible cards:** Swap, Steal, Give this card, Make a player draw N, Discard a card from a player, Discard all, and modifiers whose Goes to isn't Drawer. It never applies to Put out, Skip, or effects with no target choice.
    - **Who can be targeted:** where it applies, players who **stayed or were put out** can be picked, and show "Tap to [effect]" like everyone else. **Busted players can never be targeted**, nor receive a modifier.
    - What happens to an out player is in AC-6 rule 14.
  - **Warning (added 2026-12-31):** with rules on, a deck with an All or nothing card and the unique numbers bonus off shows "All or nothing needs the unique numbers bonus" at the top of the tab. Saving is still allowed.
  - **Scoring:**
    - **×N scope:** Number cards only (the default), or the whole round total.
  - **Game end:**
    - **Target score N** (the default is 200; checked at each round's end), or **a fixed number of rounds R**.
    - **Winner:** the highest score (the default) or the lowest.
    - **Ties for the win:** the tied players' scores stay as they are, and everyone plays one more round. This repeats until there's no tie.
  - **Manual actions (added 2026-12-31):**
    - **Allow manual actions**, off by default. It's disabled, like every option here, until Use rules is on.
    - **Off:** only rules and action cards move cards or change turns. The FR-21 manual tools (Discard, Give, Deal to…, Put out… and Skip) are hidden at the table (AC-8). Undo and hold to stay always work.
    - **On:** the manual tools stay available as in FR-21, with rules still applied to their results:
      - **Discard** (from your own hand): the card goes to the discard pile, and your projected score drops with it.
      - **Give:** the card counts toward the receiver's bust at once (rule 6), and a Shield they hold applies.
      - **Deal to…:** the target draws the dealt cards one at a time, as a forced draw (AC-6 rule 1). Each card is resolved as if drawn: action cards resolve, with the chain cap of 10; a bust stops the rest of the deal (rule 2) unless a Shield cancels it (rule 3); Keep cards and Shields go to the target's hand; and Number cards count toward bust. Undo reverses the whole deal, with its chain, as one step (rule 12).
      - **Put out…:** the target is out and keeps their round score (rule 10).
      - **Skip:** the turn passes to the next player who isn't out.
      - Each manual action is marked `manual` in that round's stored details (AC-9), and its Undo works as in FR-21.
- **AC-4 Validation.** Saving is blocked, with an inline message, when:
  - Rules are on and no round end beyond "everyone is out" can be reached, with no deck-runs-out and no bust: "Add a way to bust or end the round".
  - N is missing on a turned-on option.
  - The chosen bust card type was deleted.

**Scoring and interactions**
- **AC-5 Round scoring.**
  - **Numbers** = the sum of Number points, plus the Number values of action cards that count as numbers (AC-7).
  - **Plus** = the sum of +N modifiers. **Times** = the product of ×N modifiers (1 if none). Several × cards multiply together (×0.5 and ×0.5 make ×0.25).
  - **Scope "Number cards only":** round = Numbers × Times + Plus.
  - **Scope "whole total":** round = (Numbers + Plus) × Times. That is, add the +N first, then apply ×N.
  - **Bonus:** the unique numbers bonus is added after both.
  - **Bonus points (added 2026-12-31)** are added after multipliers too, alongside the unique numbers bonus, so they're never multiplied. They don't count toward "Round total over N", since no card arrives. They're **lost on a bust**: the bust rule scores the rest of the hand.
  - **Rounding (added 2026-12-31):** with decimal ×N values, the round total, and the projected total on the table, is rounded **once, at the end**, to the nearest whole number, with halves rounded away from zero (3.5 → 4, −3.5 → −4). So 9 × 0.5 × 0.5 = 2.25 scores 2.
  - **Bust** scores by the bust rule. **Put out** and **stay** keep the round score.
  - **Negative modifiers count on a bust (added 2026-12-31),** when the deck turns it on (AC-3): a bust's round = its bust score + every negative +N modifier in the hand + the negative Bonus points received. The kept percentage applies to the hand without those negatives, so they count once, in full. Positive modifiers, positive Bonus points and ×N still don't count. A Shield that saves a bust changes nothing (there's no bust). All or nothing losses still score 0; the setting doesn't apply to them. With a 0 bust score and a −5 card, the round is −5.
  - **Give −X (added 2026-12-31):** the unique numbers bonus given as −X comes off the receiver's round after it's scored by these rules, including a bust's score (and after negatives on a bust). The giver's round has no bonus, but it still counts as reaching the bonus (an All or nothing win, above).
  - **Below 0 (added 2026-12-31):** round scores and game totals can go below 0.
  - **Modifiers placed on another player (added 2026-12-31)** count in the **recipient's** round, by these same rules and the deck's ×N scope.
  - **Out players (added 2026-12-31):** a stayed or put-out player's round score follows their hand to the round's end, so a card that reaches them (AC-6 rule 14) changes the total they bank.
  - **All or nothing (added 2026-12-31):** a player it resolved on scores only if they reach the unique numbers bonus themselves. That is the All or nothing win, whichever bonus option is chosen (made explicit 2027-01-02, after Give −X wrongly scored 0):
    - **Yourself, or Take +X:** their normal round total + X.
    - **Give −X:** their normal round total; the chosen player gets −X (as below).
    - Every other ending scores 0, whatever the bust score: a bust, being put out (by an action or by hand), another player's bonus, or the deck running out.
- **AC-6 Interaction rules.**
  1. **Actions resolve when drawn,** even during a forced "draw N", unless they're Keep cards. The remaining forced draws continue afterwards (2026-12-31: including after an action that waits on a choice, once it's made).
     - A chain is capped at 10 actions. Any more are discarded with a "Chain limit: card discarded" note. A combo card counts as **one action**, whatever its number of steps.
  2. **A bust during forced draws** stops the rest of those draws.
  3. **Shields:**
     - A player can hold several. Each one cancels one bust.
     - The card that caused the bust and the Shield both go to the discard pile.
     - The player stays in, and a forced draw continues.
  4. **No valid target:**
     - "Choose another player" falls back to the drawer.
     - **Steal** (added 2026-12-31) only targets another player who is in and has a card to take. With none, or a "Next player" with no cards, the Steal card is discarded with a "No one to target" note.
     - If the drawer isn't eligible either (they're out), the card is discarded with a "No one to target" note.
     - "Next player" with no one else in also falls back to the drawer.
     - **Out players (added 2026-12-31):** these rules are unchanged, but count stayed and put-out players as valid targets when Cards can target out players applies to the card (AC-3). "Next player" still means the next player in turn order who isn't out.
     - **Modifiers** (added 2026-12-31) with no valid recipient go to the drawer.
     - **Discard** (added 2027-01-02) only offers players who have a card to discard; with none, the usual fallback to the drawer (if they have a card), else no one.
  5. **Skip next turn** is used up when that player's turn would start. If it isn't used, it expires at the end of the round.
  6. **Given, swapped or stolen cards** count toward a bust immediately, for the player who receives them; for a swap, once both cards have changed hands (AC-7), so either player can bust from a duplicate. A Shield they hold applies.
     - **Moving action cards (added 2026-12-31):** an action card that counts as a number moves **as a number**: it counts for its new owner at once, and can bust them; its action doesn't trigger again. An **unused kept action** moves with its action unused, so its new owner can Use it on their turn; if it also counts as a number, it counts as one for them both before and after it's used. A **Shield** keeps working for its new owner. Every move of a Shield (Steal, Swap and a manual Give) follows "Shields can be stolen".
  15. **Negative cards on busted players (added 2026-12-31),** only with Negative modifiers count on a bust on (AC-3):
     - A negative +N modifier with any Goes to other than Drawer, and a negative **Bonus points** step, can also target **busted** players (counted with the other valid targets in rules 4 and 14). "Next player" still means the next player who's in.
     - Nothing else can target a busted player: positive modifiers, positive Bonus points, ×N and every other action. The one exception is Give −X from the unique numbers bonus (AC-7).
     - The card lowers their round score at once (AC-5), and the player stays bust: it doesn't count toward a bust or the bonus.
     - In a combo, a negative Bonus points step on **Same as step N** still reaches a player that earlier step busted (it isn't skipped, unlike other steps).
     - With the setting off, busted players can't be targeted.
  7. **The ×N scope** is the deck setting (AC-3).
  8. **Reaching the unique numbers bonus mid-chain** ends the round at once, and the rest of the chain is dropped. With **Your choice** (AC-3), the round ends once the choice is made; the player who reached it chooses, even in a forced draw another player caused.
  9. **Only Number cards count** toward duplicates, unique numbers and "N Number cards", plus action cards that also count as numbers (AC-7). Those always compare by their Number value, in either duplicate mode: a 5 badge busts a player holding a 5.
  10. **Put out** keeps the round score. **Bust** scores by the bust rule.
  11. **Kept actions** can be used only on the holder's turn. Shields trigger by themselves.
  12. **Undo** reverses a whole chain as one step (a combo card included, every step of it), including any targets picked during it. It's still one step deep, as in FR-21 AC-15.
  13. **Empty deck mid-chain** (with deck-runs-out off): the discard pile is reshuffled. If it's empty too, the chain stops.
  14. **Cards reaching out players (added 2026-12-31),** where AC-3 allows it:
     - They change that player's hand as normal, and their round score follows it (AC-5).
     - A resulting duplicate (or other bust) **busts** them, and they score by the bust rule instead. Shields protect them as usual.
     - **Make a player draw N** deals them the cards, but they stay out and get no turns back. A bust during these draws stops them (rule 2).
     - If a forced draw or a received card gives them the **unique numbers bonus**, they get it, and the round ends as usual (rule 8).
     - Undo reverses the whole action, including any bust it caused (rule 12).
- **AC-7 Effects in detail.**
  - **Give this card:** the card goes into the target's hand.
  - **Skip:** marks the target's next turn to be skipped.
  - **Draw N (clarified 2026-12-31):** the target draws **all N cards**, one at a time (shown about 150 ms apart; at once with Reduce Motion), following rules 1 and 2. A target who's out (AC-3) draws them but stays out (rule 14).
    - It stops early only on a bust, the unique numbers bonus, or when the deck **and** the discard pile are both empty. When only the deck is empty, the discard pile is reshuffled in (rule 13) and the draws continue.
    - The Draw N card itself goes to the discard pile once its draws are done, so a reshuffle during them can't bring it back as one of the target's cards. (This was the 2026-12-31 bug: the card was discarded first, reshuffled in, drawn back and resolved again, which stopped the deal.)
    - The forced draws are out of turn: they don't count as the target's turn draw and don't pass the turn. The drawer's own turn ends afterwards by the Turns rule (AC-3).
    - **Tap to take (added 2027-01-02):** the cards are no longer dealt by themselves. The drawing player taps their own area for each card, one card per tap; the area shows **Tap to draw · N left** and its status reads **Drawing**, and the Resolving slot (AC-8) shows the action with the same step. Taps elsewhere do nothing, and the 500 ms gate between draws applies. An action drawn along the way resolves at once (and any choice it needs comes first), then the taps continue. A bust, the unique numbers bonus, or no cards in the deck and the discard pile still stop the draws early, with no tap needed; with **The deck runs out** on, an empty deck ends the round. It works the same inside combos and under both Turns rules. There's no setting. Undo reverses the whole action, every card taken included. **Deal to…** (a manual action) still deals at once.
  - **Put out:** the target is out and keeps their round score.
  - **Shield:** kept (rule 3).
  - **Draw again:** the drawer draws one more card now, by tapping their area (tap to take, above; changed 2027-01-02). With one draw per turn, the turn passes only after that draw.
  - **Swap (changed 2026-12-31, again: between any two players):** Swap always picks **two different players**; the drawer may be one of them, but doesn't have to be. Four steps: hold a player, tap one of their cards, hold a second, different player, tap one of their cards; the two cards then trade places.
    - **No swapping within one hand:** after the first pick, that player isn't eligible for the second pick.
    - **Who can be picked:** players who are in; out players only where Cards can target out players allows it for this card (AC-3); busted players never (the negative-cards rule, AC-6 rule 15, doesn't apply to Swap). Shields count as cards to swap unless Shields can be stolen is off.
    - **Empty hands:** a player with no swappable cards can't be picked, **unless no two-card swap is possible** at all (fewer than two eligible players with swappable cards). Then Swap is a **one-way move**: hold the player with cards, tap the card, then hold any other eligible player (an empty hand included) to receive it.
    - **No possible move** (no one with swappable cards, or no one to receive): the usual no-target handling (rule 4).
    - Both players' busts (rule 6) are checked once both cards have moved, and only then does the turn move on. Number-valued and kept action cards follow rule 6's moving rules. Undo reverses the whole swap as one step.
  - **Discard:** pick the player, then tap one of their cards.
  - **Steal (added 2026-12-31):** pick the player ("Tap to steal"), then tap one of their cards to take it into your hand. It counts toward your bust at once (rule 6). Shields follow the Shields can be stolen setting (AC-3).
  - **All or nothing (added 2026-12-31):** it always resolves on the drawer (AC-2). Once it resolves on a player, they can't stay for the rest of the round: a hold does nothing, and their area shows an "All or nothing" badge. They take turns as normal. Scoring follows AC-5. Shields work normally; more than one All or nothing card has no extra effect.
  - **Discard all (added 2026-12-31):** the target's matching cards (everything, or Number cards only) go to the discard pile, and the player stays in. Shields don't block it; with Everything, Shields are discarded too.
  - **Also counts as a number (added 2026-12-31):** after its action resolves, the card stays in the hand as a number instead of going to the discard pile. It counts toward the total, duplicates, unique numbers and "N cards" (rule 9). A kept card counts as a number from when it lands, until it's used and after. Used, it can't be used again. A Discard all that counts as a number is never discarded by its own effect, so it can be the only card left.
  - **Modifiers with Goes to (added 2026-12-31):** a choice ("Choose any player", "Choose another player") waits for a pick; the card goes into the chosen player's hand. "Next player" places it at once. Bust players are never recipients; with no valid recipient it goes to the drawer. Undo reverses the placement.
  - **Bonus points (added 2026-12-31):** adds N to the target's round, shown as a note in their area ("+10 bonus"). Busted players can't receive it, except negative Bonus points when Negative modifiers count on a bust is on (AC-6 rule 15); out players only where AC-3 allows it. On a busted player only the negative part counts (AC-5).
  - **Combo cards (added 2026-12-31):**
    - **When drawn** applies to the whole card. **Resolve now** runs every step in order when it's drawn; **Keep** holds the card, and **Use** runs every step in order.
    - Each step waits for its own target pick or card pick, if it needs one. Actions drawn during a step (in a Draw N, say) resolve at once, then the remaining steps continue.
    - If a step busts its target, the remaining steps that target **that same player** are skipped. Steps on other players still run.
    - A step with no valid target uses the usual no-target handling (rule 4) for that step only, then the next step runs. A "Same as step N" step whose player can't be targeted any more has no target.
    - Undo reverses the whole card, every step, as one step (rule 12).
  - **Where the action card goes:** after resolving (every step of a combo), it goes to the discard pile, except Give this card as the last step (it goes to the target), Shield (kept), and cards that also count as numbers (they stay in the hand).
  - **The unique numbers bonus as Your choice (added 2026-12-31):** the round stops there (nothing else can happen) and the player's area shows **Bonus** with **Take +X** and **Give −X**. Give −X then reads "Pick a player", with **Hold to give −X** on every other player: in, stayed, put out or bust. Take +X adds the bonus as usual (AC-5); Give −X takes X off the chosen player's round after scoring (AC-5). The round ends once the choice is made; the receiver's round result says "−10 from [Name]" and the giver's says "Gave −10 to [Name]". Either choice is an All or nothing win for the player who reached it (AC-5). Undo reverses the choice and the round ending, back to the choice.

**At the table**
- **AC-8 Table with rules on.** Everything from FR-21 applies, with these additions.
  - **Area header:**
    - "banked → projected" totals, e.g. "64 → 82", in tabular numerals.
    - The status tag: **Your turn / Waiting / Out / Bust**, plus "Pick a player" while targeting.
    - **Tints (added 2027-01-02):** an Out area is tinted blue and a Bust area red, with its cards faded, as in FR-21 AC-9.
    - The bust reason: "Bust · duplicate 5", "Bust · over 30" or "Bust · [label]".
      - With Negative modifiers count on a bust (AC-3), and a negative in the hand, it ends with the round's score: "Bust · duplicate 5 · −5", on its own line under the totals. It updates when a negative card reaches them (AC-6 rule 15): "Bust · duplicate 5 · −8".
    - **Busted targets (added 2026-12-31):** with that setting on, a busted area eligible for a negative card shows "Hold to give −5" like any other target.
    - A shield icon, with a count when there's more than one.
    - A modifier note when one applies: "7 ×2 = 14" (the Number cards, the modifiers, then the round score; shortened from "Round 7 ×2 = 14" so it fits 3-player strips at 375 pt, NFR-6). Decimal values show as "7 ×0.5 = 4", already rounded (AC-5).
    - Bonus points (added 2026-12-31): "+10 bonus", until a bust takes it away.
  - **Targeting** reuses the pick-a-player flow, which is a **hold since 2026-12-31** (FR-21 AC-13: about 0.6 s, with the ring; letting go early cancels; a tap does nothing). Labels read "Hold to [effect]": give, skip, make draw N, put out, swap, discard, steal, "Hold to discard all" and, for Bonus points, "Hold to give +10". All or nothing has no target to pick (AC-2). What's needed reads "Hold a player".
    - For swap, discard and steal, the target's cards become tappable next, in order. Swap (2026-12-31): the Resolving slot reads **Swap** with "Hold a player", "Tap their card", "Hold another player", "Tap their card" in turn, or **Swap · one-way** for the one-way move. A target's "Hold to …" label in the drawer's own area sits over the hand, so the slot stays readable. Cards that can't be taken (Shields, when they can't be stolen) are dimmed.
    - **Out players (added 2026-12-31):** where AC-3 allows it, an Out area is a target like any other, with the same "Hold to [effect]" label. Bust areas never are.
    - **Modifiers (added 2026-12-31):** with a choice, the modifier shows in the Resolving slot ("+8 · Hold a player"), and eligible areas show "Hold to give +8". Next player places it after about 1 s in the slot ("+8 · On Bo").
  - **Resolving slot (added 2026-12-31):** an action card that's drawn, or arrives in a chain, shows in a **Resolving** slot in the drawer's area, beside the hand (above it in a narrow area), a little larger than the hand's cards. Under it are the effect and what's needed: "Swap · Tap a player", "Swap · Tap their card", "Swap · Tap one of yours".
    - **Choice actions** (any target choice, and picking cards for Steal, Swap or Discard) stay in the slot until every step is done. Then the card slides to the discard pile, or into a hand for Keep, Give this card and number-valued actions.
    - **No-choice actions** (Draw again, forced Yourself or Next player targets, a Shield triggering) show for about 1 s ("Draw again · On you", "Skip · On Bo", "Shield · Bust cancelled"), then slide away.
    - **Chains:** each action shows in the slot in order, one at a time; an action waiting on a choice shows after the ones before it.
    - **Combo cards (added 2026-12-31):** the card stays in the slot until every step is done, with "Step 2 of 3" above the step's effect and what's needed ("Step 2 of 3 · Put out · Hold a player").
    - **Reduce Motion:** no slide; the card just appears and disappears.
    - The slot follows the area's rotation and is sized to the room it has, so the hand always keeps its space (NFR-6), in every layout.
  - **All or nothing badge (added 2026-12-31):** in the info line under the header. The round result card says "All or nothing" instead of the round number, or **"All or nothing · won"** when they reached the unique numbers bonus (2027-01-02), with "Gave −10 to Kylie" on the next line if they gave it away.
  - **Kept actions:** tap the card in your hand. **Use** appears, alongside Discard and Give only when manual actions are allowed.
  - **Tap anywhere to draw (added 2026-12-31):** with manual actions off, a tap on any card in the active hand draws, like a tap on empty space (FR-21 AC-11); only a kept action opens Use.
  - **Manual tools (AC-3):**
    - **Allowed:** as in FR-21: the lift panel's Discard and Give, and the deck menu's Deal to…, Put out… and Skip.
    - **Not allowed:** the lift panel shows only Use (on a kept action); tapping any other card draws (changed 2026-12-31). The deck button shows no menu. Undo, hold to stay and drawing work as usual.
  - **Stay:** a hold (0.6 s) means you **stay**. In rules mode, the area then shows Out with its banked score.
  - **Draw button:** while a chain is waiting on a target, Draw and the deck button do nothing.
  - **End of round:**
    - It ends when a round-end condition is met, with the existing "End round" box.
    - With rules on, the box first names why: "Everyone's out", "Unique numbers bonus" or "Deck ran out". Under it is the **Starts: [Name]** chip (FR-21 AC-16, added 2026-12-31).
    - **Shown once (changed 2026-12-31):** the box appears once, facing the next round's starter, and turns when the Starts chip changes (FR-21 AC-16).
    - End round then shows each area's round result, new total and rank, facing its player. Tap **Next round** to continue.
  - **Game end:** at the target score or after the last round, the existing results screen shows.
- **AC-9 Saving.** Rules games save to History and Stats under the deck's name, with profiles, guests and ties handled as for other games.
  - **When the game is saved:** at its end.
  - **Leaving mid-game:** the Home confirm offers **Save as ended early**, **Discard** or **Keep playing**. Ended-early games show in History, as for other games.
  - **Rules off:** table play still saves nothing.
  - **Editing:** finished rules games can't be edited (their rounds come from play). History allows notes and Delete only.
  - **Snapshot:** each match stores a copy of the deck's name and rules, so later edits to the deck don't change past games.
  - **Stats:** one entry per deck with finished games.
  - **Manual actions:** when allowed, each use is stored with the round, in the acting player's entry: `raw.manual: { kind: 'discard' | 'give' | 'deal' | 'putOut' | 'skip', to?, label? }[]`. MatchDetail lists them under the round as "Manual: Gave 7 to Bo".
  - **Regret tracker (2027-01-02):** each round saves its verdicts per player as `raw.regret: { good, regret, missed, bonuses }`, and the game's total in the player's `details.regret`.
  - **Data model:** see §5 below.
- **AC-10 Regret tracker (added 2027-01-02).** With the Rules tab's toggle on (AC-3):
  - **Noting:** when a player stays, the deck's top card is noted for them, without showing it. An empty deck notes nothing (no verdict, even if a reshuffle follows).
  - **Revealing:** when that exact card is drawn, by anyone and in any way (a turn draw, a forced draw, a deal), the stayed player gets a verdict, judged against the hand they stayed with. Several players who stayed before the same card each get their own. If they were the last to stay and the round ended, the card is revealed by the first draw of the next round, and the verdict is marked **Last round**.
  - **Verdicts:**
    - **Regret 😩:** a Number that wouldn't bust them (a 0 that adds a new unique number included), a positive modifier (+N above 0, ×N above 1), any Shield, or a negative modifier that can go to another player (its Goes to isn't Drawer).
    - **Good call 😌:** the card would bust them (a duplicate with no Shield, over the bust total, or the bust card type), or a negative modifier (+N below 0, ×N below 1) that would stay with them.
    - **No verdict:** any other action card, and a +0 or ×1. The note is used up.
    - A Shield in their hand that would cancel the bust makes it a Regret, with no points missed.
  - **Points missed** (Regrets only): what the card would have added to their round, plus the bonus's X if it would have reached the unique numbers bonus (a **bonus missed**). A modifier that must go to another player misses no points.
  - **Showing:** a small chip under the hand (in a short area, where Undo moves into the header, at the end of the info row instead): a small copy of the card and the emoji, **amber** (gold) for Regret, **green** for Good call, with no text except **Last round**. It turns with the area. Its accessible name is "Regret: 5" or "Good call: 3" (", last round").
  - **Clearing:** a verdict stays until that player's first draw of the next round; a Last round verdict until their next draw after it shows. A note still waiting from an earlier round clears at the start of that player's first turn, unless it's still the deck's top card (the next draw reveals it). A note still waiting when the game ends gives no verdict.
  - **Undo** of the draw that revealed a verdict removes it, and the card is noted again.
  - **Stats:** the deck's Stats tab adds a **Regret tracker** section, per player: **Good calls**, **Regrets**, **Regret rate** (regrets as a share of verdicts), **Points missed** and **Bonuses missed**. Only players with a verdict show. A Last round verdict counts in the round it shows in.

## 4. Non-functional requirements

- **NFR-1 Offline-first:** no feature needs a network connection after install.
- **NFR-2 Speed:** entering a round for 8 players takes no more than one entry per player plus a confirm, and the screen responds instantly. An entry is a single value. Tapping a stepper's value opens the number pad, so a large count doesn't need repeated taps.
- **NFR-3 Layout:** iPhone is the primary target. iPad uses wider multi-column layouts. Tap targets are at least 44 pt. The iPad is used in landscape with a keyboard case: at 1180×820, scoring screens use two panes (players and scoreboard on the left, the entry panel on the right), and History and Stats show the list and the detail side by side. Portrait and iPhone layouts don't change.
- **NFR-4 Theme:** supports light and dark modes and follows the device setting.
- **NFR-5 Sync-ready data:** every record has a UUID `id`, `createdAt`, `updatedAt` and `deletedAt` (for soft deletes).
- **NFR-6 No wrapped labels:** short UI text never wraps onto a second line at 375 px and 390 px widths. This covers buttons, tile and stat labels, chips, pill names and toolbar labels. If a label doesn't fit, fix it in this order: shorten the wording, change the layout (for example, list rows instead of tiles), or as a last resort truncate it to one line with an ellipsis. Flip 7's pill badges and the panel strip count as short labels too, and must fit on one line at 375 px and 390 px. In the half-width pills only the name may truncate, and in the strip only the leader's name.
- **NFR-7 Visual checks:** Playwright screenshot tests render every screen at iPhone (375×667, 390×844) and iPad (820×1180 portrait, 1180×820 landscape) sizes, in light and dark mode. They're reviewed for wrapping, overflow and clipping before each milestone is merged.

## 5. Data model

| Entity | Key fields | Relationships |
| --- | --- | --- |
| Player | name, emoji, color, hideFromStats, isGuest | has many MatchPlayers |
| GameDefinition | key, name, template, minPlayers, maxPlayers, defaultTarget, pieceColors, tieBreakers | defined in code |
| Match | gameKey, status (inProgress / finished / cancelled), startedAt, endedAt, pausedDurationMs, pausedAt, settings (Flip 7: `edition`, classic, flipmas or vengeance, missing means classic; `brutal` for Vengeance), notes (kept but unused since 2026-11-18), endedEarly, log | has many MatchPlayers and Rounds |
| MatchPlayer | matchId, playerId, seatOrder, color, target, finalScore, placement, marginPastTarget, isWinner, details (JSON) | belongs to Match and Player |
| Round | matchId, number, dealerPlayerId (kept but unused since 2026-11-18), entries (per player: score, raw inputs (Flip 7 card entries may carry `giftCard`; Vengeance entries `lucky13`, `divideBy2`, `minus` and `flip7Choice`), flags), confirmed | belongs to Match |
| TurnLog | matchId, entries (player, action, routeLength, at) | Ticket to Ride only, deleted when the game is finalized |
| Settings | statsMinGames, backupReminder, lastBackupAt | single record |
| Deck (FR-21) | name, cards (`{ id, label, color, count }[]`, in display order) | none; presets (Standard 52) are defined in code, not stored |
| Backup (device only) | createdAt, reason, file (a full export) | automatic backups before a merge; not exported (schema v2) |

Export and merge include `decks` (schema v2 adds the table; a v1 file restores with no decks). Table play (FR-21) is never stored, except a `sessionStorage` copy for the current session.

**Deck rules (FR-22, 2026-12-31):**

- **CardType** gains:
  - `kind: 'number' | 'modifier' | 'action'` (default `'number'`).
  - `points?: number`.
  - `mod?: { op: 'plus' | 'times'; n: number }` (×N may have 2 decimals, 2026-12-31).
  - `action?: { effect, n?, when: 'now' | 'keep', target, then? }`, where `then` holds combo steps 2 and 3 as `{ effect, n?, target, discardWhat?, targetOut? }`, and a step's `target` may also be `'same1'` or `'same2'` (2026-12-31). Missing `then` means a 1-step card.
- **CardType `color`** becomes `DeckColor` (§6). The 8 existing keys keep their meaning.
- **Deck** gains `handOrder` and `rules: DeckRules | null`. `useRules` and `allowManual` (default `false`) live inside `rules`, with `bonusTo: 'self' | 'choice'` (default `'self'`) and `negOnBust` (default `false`), added 2026-12-31. `regret?: boolean` (2027-01-02; missing means on when `bustDuplicate` is set) turns on the regret tracker (FR-22 AC-10).
- **Match:**
  - `gameKey` gains `'deck'`.
  - `settings` holds `{ deckId, deckName, rules, table? }`. `table` (added 2027-01-02, for Play again): `{ layout, rotations (by seat), firstSeat }`.
  - Rounds are stored as Round entries, with per-player round scores and `raw` details (bust reason, numbers, modifiers).
- **Backups:** SCHEMA_VERSION 3. An older file restores with the defaults (no rules, draw order, kind number).

`Match.log` is the per-game entry log for placement games (Parcheesi pawn steps and triple doublets; Monopoly bankruptcies and the end-early entry, which holds each remaining player's net worth, the final order and how a tie for first was settled), oldest first. The current state is replayed from it, so Undo (FR-5 AC-4) drops the last entry. Rounds games use the Round table instead: the round being entered is saved as an unconfirmed Round on every change, and Confirm Round marks it confirmed. Their `Match.log` holds only a tie decision (FR-11 AC-3) or, in Flip 7, an "extra round" entry (FR-11 AC-4), which applies while the number of confirmed rounds is unchanged, so editing the rounds asks again if a tie remains. Ticket to Ride uses TurnLog.

What goes in `details` depends on the game:

- Parcheesi: `pawnsHome`, `tripleDoublets`
- Ticket to Ride: `routePoints`, `tickets[]` (value, completed), `longestPath`
- Flip 7: `flip7Count`, `busts`, `roundsTo200`
- Monopoly: `netWorth`, `bankruptAt`

## 6. Style guide

| Element | Decision |
| --- | --- |
| Theme | White background in light mode, near-black in dark mode |
| Font | SF Pro Rounded (`ui-rounded`) with tabular numbers |
| Player rows | Rounded pills in the player's color, at Comfortable density (8 players fit on an iPhone screen) |
| Pill text | White on every color |
| Buttons | Neutral charcoal, with main actions in a fixed bottom toolbar |
| Winner | Animated podium |
| Emoji | Shown with the player everywhere |

**Profile palette:**

| Color | Hex |
| --- | --- |
| Red | `#C0392B` |
| Blue | `#1D4ED8` |
| Green | `#15803D` |
| Gold | `#EAB308` |
| Purple | `#6D28D9` |
| Pink | `#BE185D` |
| Teal | `#0F766E` |
| Orange | `#C2410C` |

**Neutral tokens:**

| Token | Light | Dark |
| --- | --- | --- |
| Background | `#FFFFFF` | `#0B0B0D` |
| Surface | `#F2F3F5` | `#1C1C1E` |
| Border | `#E4E6EA` | `#2C2C2E` |
| Text | `#1F2430` | `#F2F3F5` |
| Secondary text | `#5F6470` | `#A1A1AA` |
| Charcoal button | `#1F2430` | `#3A3A3C` |
| Link | Text color, underlined | Text color, underlined |

**Deck cards (FR-21):** a rounded tile in a profile palette color, a white bold label and a 1.5 pt white inner border. Labels are 22 pt for 1–2 characters and 16 pt for 3–4, and never wrap. The Flip 7 tokens aren't used.

**Piece colors:** game pieces use the palette's red, blue, green and gold (gold stands in for yellow). Ticket to Ride also uses Black `#1C1C1E`, which gets a light outline in dark mode.

**Flip 7 tokens** (copied from the mockup). These are an exception to the "tokens only" rule, allowed **only on Flip 7's entry screens** (the card selector):

| Element | Value |
| --- | --- |
| Number card | cream `#F6EEDC`, border `#D9C9A3` |
| Number card numerals, with a dark `#1F2430` outline, 0 to 12 | `#E8197D`, `#A39384`, `#C5D928`, `#EE4560`, `#2BB5C9`, `#1FA34A`, `#8E44C2`, `#D27F72`, `#8CD15A`, `#F08A1C`, `#E3262B`, `#6A9BE0`, `#8C7E78` |
| Modifier card | orange `#F5A623`, border `#D98A12`, coral `#E8524A` numerals with the same dark outline |
| Bust button | `#B91C1C` with white text |
| Gift Card button (12 Days of Flipmas only) | festive green `#166534`, border `#0F4A25`, white text |
| 13's numeral (With a Vengeance only) | `#2F80C8`, with the dark outline |
| The Zero (every edition) and Lucky 13 (With a Vengeance only) | striped rainbow numeral: diagonal bands of `#2F80C8`, `#E3262B`, `#EAB308`, a thin `#F6EEDC` gap and `#1FA34A`, with the dark outline; gold border `#CA8A04` |
| ÷2 and minus cards (With a Vengeance only) | coral `#E0674E`, border `#B84A33`, white numerals with the dark outline |

The cards keep these colors in dark mode, like real cards. The selected ring and ✓ badge use the Text color: `#1F2430` in light mode, as in the mockup, and light in dark mode so they stay visible on the dark panel.

**Table area tints (FR-21 AC-9, FR-22 AC-8; added 2027-01-02):**

| Token | Light | Dark |
| --- | --- | --- |
| `area-out-bg` | `#D5E3F7` | `#1B3354` |
| `area-out-border` | `#8DAEE0` | `#34578C` |
| `area-out-note` | `#2B4470` | `#B9CAE6` |
| `area-bust-bg` | `#F8D8DB` | `#4A1C21` |
| `area-bust-border` | `#E0949B` | `#7A2D34` |
| `area-bust-note` | `#9B1C1C` | `#FCA5A5` |

- **Status tags** (both modes): Out `#3A5A8C` and Bust `#B91C1C`, with white text (6.9:1 and 6.5:1).
- **Contrast** (WCAG AA): the note colors on their tints are 7.5 (out, light), 7.7 (out, dark), 6.2 (bust, light) and 7.5:1 (bust, dark); the Text color is 11.5:1 or more on every tint. No note color needed adjusting. Secondary text in a tinted area takes the note color, since `#5F6470` on `area-bust-bg` is only 4.47:1.
- **Danger** (added 2027-01-02, Delete game): `danger` is `area-bust-note` reused, not a new color: `#9B1C1C` on the light background (8.2:1) and `#FCA5A5` on the dark one (10.4:1). It's used for outlined text and borders only, never as a fill.

- **AC-11 Auto-resolve (added 2027-01-02).** An action with no real choice goes on by itself. Whatever it did shows in the Resolving slot (AC-8) under the card's title for about **1.5 s** (the other no-choice actions keep their 1 s), then the card goes where it goes, and the chain continues.
  - **No valid option:** the card shows with why, then goes to the discard pile: "Discard · No cards to discard", "Steal · No one to steal from", "Swap · No swap possible", or "No one to target" for other effects. The center "No one to target" note isn't shown as well.
  - **Exactly one valid player:** picked automatically: "Give · To Kylie". This applies to every player choice: action targets, a modifier's Goes to, and each Swap player.
  - **Exactly one valid card** (Steal, Swap, Discard a card): picked automatically: "Steal · Kylie's 7" (or "Your 7").
  - **Partly automatic:** when the only valid player has several cards, it goes straight to "Tap their card", with nothing shown first. Swap makes each of its steps that has a single option.
  - **Fallback to the drawer** (rule 4) applies automatically, shown as "Skip · No one else · you".
  - **Unique numbers bonus, Your choice (confirmed 2027-01-02):** Give −X can go to any other player, whether in, stayed, put out or bust, so the choice is always offered when there is at least one other player, even if every other player is out. +X is taken automatically, with the note "Bonus taken · no one to give to", only when there is no other player at all (the table needs 2 players, so this never arises in normal play).
  - **Kept cards:** when no step of a kept action has a valid option right now, its **Use** shows disabled, with why underneath ("No one to steal from", "No cards to discard", "No swap possible", "No one to target"). Use is refused in the engine too.
  - **Unchanged:** tap to take (Draw N, Draw again) stays manual, one tap per card, even when its player was picked automatically. Combos apply these rules step by step. Reduce Motion: no slide, same timing. Undo reverses it with the action that started it (rule 12). The slot keeps its size, so areas don't change layout (FR-21 AC-19).

### Deck card palette (FR-21, FR-22; added 2026-12-31)

Separate from the player palette.

- **Colors:** 24 = 10 hues × 2 shades + 4 neutrals.
- **Label color:** white when its contrast with the card is at least 3:1 (the label is large and bold); otherwise dark #1F2430.
- **Light cards** (white and cream) get a 1.5 pt `--border` outline, so they show against a light background.

| Hue | Lighter | Label | Darker | Label |
|---|---|---|---|---|
| Red | redLight #EF4444 | white 3.8 | red #C0392B | white 5.4 |
| Orange | orangeLight #F97316 | dark 5.5 | orange #C2410C | white 5.2 |
| Yellow | gold #EAB308 | dark 8.1 | goldDark #A16207 | white 4.9 |
| Lime | limeLight #84CC16 | dark 7.9 | lime #4D7C0F | white 5.0 |
| Green | greenLight #22C55E | dark 6.8 | green #15803D | white 5.0 |
| Teal | tealLight #14B8A6 | dark 6.2 | teal #0F766E | white 5.5 |
| Sky | skyLight #0EA5E9 | dark 5.6 | sky #0369A1 | white 5.9 |
| Blue | blueLight #3B82F6 | white 3.7 | blue #1D4ED8 | white 6.7 |
| Purple | purpleLight #8B5CF6 | white 4.2 | purple #6D28D9 | white 7.1 |
| Pink | pinkLight #EC4899 | white 3.5 | pink #BE185D | white 6.0 |
| Neutrals | white #FFFFFF (dark 15.5), cream #F5ECD7 (dark 13.2) | | gray #6B7280 (white 4.8), charcoal #1F2430 (white 15.5) | |

The 8 existing keys (red, orange, gold, green, teal, blue, purple, pink) keep their exact hex values. So existing decks look the same, except that gold now gets a dark label (it was 1.9:1 with white).

## 7. Screens

1. Home
2. Game picker
3. Game setup
4. Placement scoring (Parcheesi and Monopoly)
5. Rounds scoring (Flip 7 and Dutch Blitz)
6. Ticket to Ride scoring
7. End-of-game entry
8. Results
9. History, with a game detail view
10. Stats
11. Players
12. Settings and backup
13. Decks list, deck editor, solo play, table setup, Seats and table (FR-21)
14. Deck editor Cards and Rules tabs, the card properties sheet, the table with rules on, the round result overlay, and deck games in History and Stats (FR-22)

## 8. Flagged concerns

| ID | Concern | Resolution |
| --- | --- | --- |
| C-1 | White text on gold has a contrast of about 1.9:1, below accessibility guidelines | Owner accepted it for consistency. Large score numbers partly offset it. |
| C-2 | iOS can clear website data | Mitigated by installing to the Home Screen, requesting persistent storage, and backups (FR-15 to FR-17) |
| C-3 | Haptics are very limited in iOS web apps | Use light tap feedback where supported. Don't rely on haptics. |
| C-4 | The official Flip 7 and Dutch Blitz tie rules haven't been confirmed | Resolved 2026-11-17: Dutch Blitz's official rule (highest score wins when several reach 75 in the same hand) matches FR-11 AC-1, Flip 7 uses FR-11 AC-1, and per its official FAQ a remaining tie defaults to everyone playing another round (FR-11 AC-4). Any other exact tie goes to the tie screen. |
| C-5 | Flip 7 is officially for 3 or more players | Owner allows 2 players under the standard rules |
| C-6 | Free GitHub Pages hosting needs a public repository on a free GitHub plan | Owner accepted a public repo. User data is never stored in it. |
| C-7 | The Flip 7 ×2 rule is assumed to double number cards only, not modifiers | Resolved 2026-11-17: the publisher's FAQ confirms ×2 doubles number cards only |

## 9. Resolved questions

1. Stats appear after 5 games of a given game (FR-14 AC-3 default), and the number can be changed in Settings.
2. A public GitHub repo is acceptable (C-6).
3. The ×2 card in Flip 7 doubles number cards only, not modifiers (C-7, publisher's FAQ, 2026-11-17).
4. A shared win among k players counts as 1/k of a win for each of them in win % (2026-11-17).
5. "Fewest rounds to 200" (FR-8 AC-5, FR-14 AC-5) counts only players whose target was 200, grouped by player count (2026-11-17).
6. The overall win comparison (FR-14 AC-1) is the average of a player's per-game win %, over games where they've reached the minimum (2026-11-17).
7. NFR-2 means one entry per player plus a confirm. Tapping a stepper's value opens the number pad (2026-11-17).
8. The player-range override (FR-3 AC-1) can't exceed the colors available: Parcheesi 4, Ticket to Ride 5, all others 8 (2026-11-17).
