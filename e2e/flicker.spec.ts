import { test } from '@playwright/test';
import { play } from './helpers/stressPlay';
import { seedOf } from './fixtures/stress';
import { layoutsFor } from '../src/domain/decks/seating';

/**
 * The flicker hunt (2027-01-02): seeded random rules games with heavy action use, in every layout
 * for 2–4 players, with long names, at 375×667 and 390×844 in WebKit and Chromium. Every action is
 * watched for about 1.5 s (helpers/flicker.ts); a failure names the seed and step. CI plays
 * STRESS_PER_LAYOUT games per layout in each browser and size (default 1); `npm run stress` plays
 * the full run (9 each: 216 games).
 */
const PER_LAYOUT = Number(process.env.STRESS_PER_LAYOUT ?? 1);

for (const n of [2, 3, 4])
  for (const layout of layoutsFor(n))
    for (let k = 0; k < PER_LAYOUT; k++)
      test(`${n} players, ${layout}, game ${k + 1}`, async ({ page }, info) => {
        test.setTimeout(8 * 60_000);
        await play(page, seedOf(`${info.project.name}/${n}/${layout}/${k}`), n, layout);
      });
