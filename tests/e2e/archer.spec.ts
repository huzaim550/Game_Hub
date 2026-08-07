import { test, expect, type Page } from '@playwright/test';

interface DuelProbe {
  aim: { angle: number; power: number };
  dragging: boolean;
  inputLocked: boolean;
  flying: boolean;
  turn: number;
  active: number;
  hp: [number, number];
  lastImpactX: number;
  targetX: number;
}

async function probe(page: Page): Promise<DuelProbe | null> {
  return page.evaluate(() => {
    const w = window as unknown as { __duelProbe?: () => DuelProbe };
    return w.__duelProbe?.() ?? null;
  });
}

/**
 * Pull the bow back and down-left, the natural gesture for firing up-right.
 *
 * Offsets are in WORLD units and converted to screen, because the canvas is a
 * very different physical size on a phone than on a desktop — a fixed pixel
 * drag produced ~87% power on desktop and a pegged 100% on mobile.
 */
async function drawAndRelease(page: Page, wdx = -113, wdy = 113): Promise<void> {
  const box = (await page.locator('#stage canvas').boundingBox())!;
  const toScreen = box.width / 960;
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + wdx * toScreen, cy + wdy * toScreen, { steps: 14 });
}

test('dragging down-left aims up-range, not flat into the ground', async ({ page }) => {
  await page.goto('/games/stick-archer/?debug=1');
  await page.getByRole('button', { name: 'Normal' }).click();
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });

  await drawAndRelease(page);
  const mid = await probe(page);
  expect(mid, 'duel probe missing').not.toBeNull();

  // Angle is in tenths of a degree. A pull down and back must produce a real
  // upward launch angle — this was clamping to 0, so every shot went flat and
  // buried itself in the ground a few metres away.
  expect(mid!.aim.angle, `angle was ${mid!.aim.angle} (tenths of a degree)`).toBeGreaterThan(100);
  expect(mid!.aim.angle).toBeLessThan(900);
  expect(mid!.aim.power).toBeGreaterThan(20);

  await page.mouse.up();
});

test('a shot produces a visible arrow flight', async ({ page }) => {
  await page.goto('/games/stick-archer/?debug=1');
  await page.getByRole('button', { name: 'Normal' }).click();
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });

  await drawAndRelease(page);
  await page.mouse.up();

  // Sample INSIDE the page, once per animation frame. Round-tripping a
  // page.evaluate per sample costs tens of ms each, which is slower than the
  // whole flight and misses it entirely.
  const flyingFrames = await page.evaluate(async () => {
    const w = window as unknown as { __duelProbe?: () => { flying: boolean } };
    let count = 0;
    for (let i = 0; i < 180; i++) {
      if (w.__duelProbe?.().flying) count++;
      await new Promise((r) => requestAnimationFrame(r));
    }
    return count;
  });

  // An arrow arcing across the screen should be visible for well over a second.
  expect(flyingFrames, 'arrow was never in flight').toBeGreaterThan(20);
});

test('the turn does not flip before the arrow lands', async ({ page }) => {
  await page.goto('/games/stick-archer/?debug=1');
  await page.getByRole('button', { name: 'Normal' }).click();
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });

  const before = await probe(page);
  expect(before!.active).toBe(0);

  await drawAndRelease(page);
  await page.mouse.up();

  // While the arrow is still travelling the board must not already be showing
  // the opponent taking their shot. The transport resolves a shot instantly, so
  // without buffering, the turn flipped the moment you let go of the bow.
  const trace = await page.evaluate(async () => {
    const w = window as unknown as { __duelProbe?: () => { flying: boolean; active: number } };
    const out: { flying: boolean; active: number }[] = [];
    for (let i = 0; i < 40; i++) {
      const p = w.__duelProbe?.();
      if (p) out.push({ flying: p.flying, active: p.active });
      await new Promise((r) => requestAnimationFrame(r));
    }
    return out;
  });

  const inFlight = trace.filter((t) => t.flying);
  expect(inFlight.length, 'arrow was never in flight').toBeGreaterThan(10);
  expect(
    inFlight.every((t) => t.active === 0),
    'turn changed hands while the arrow was still in the air',
  ).toBe(true);
});

/**
 * The real question is not "does one magic gesture hit" but "can a player who
 * watches where the arrow lands and adjusts actually connect?" That is the loop
 * the game is built on, and it only works because the aim readout shows the
 * numbers you are adjusting.
 */
test('a player who adjusts after a miss can land a hit', async ({ page }) => {
  // Eight shots, each with a flight plus the bot's reply, comfortably exceeds
  // the 30s default.
  test.setTimeout(150_000);

  await page.goto('/games/stick-archer/?debug=1');
  await page.getByRole('button', { name: 'Easy' }).click();
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });

  const box = (await page.locator('#stage canvas').boundingBox())!;
  const cx = box.x + box.width * 0.45;
  const cy = box.y + box.height * 0.5;
  // Screen px -> world units, so the pull maps to a predictable power.
  const toScreen = box.width / 960;

  /** Fire at 45 degrees with a given power by pulling the right distance. */
  async function fireAt(power: number): Promise<void> {
    const pullWorld = (power / 100) * 240;
    const leg = (pullWorld / Math.SQRT2) * toScreen;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - leg, cy + leg, { steps: 12 });
    await page.mouse.up();
  }

  async function waitForTurn(): Promise<DuelProbe | null> {
    for (let i = 0; i < 50; i++) {
      const p = await probe(page);
      if (p && !p.inputLocked) return p;
      if (p && p.hp[1] <= 0) return p;
      await page.waitForTimeout(250);
    }
    return probe(page);
  }

  let power = 64;
  let landed = false;

  for (let shot = 0; shot < 8 && !landed; shot++) {
    const ready = await waitForTurn();
    if (!ready) break;
    if (ready.hp[1] < 100) {
      landed = true;
      break;
    }
    if (ready.inputLocked) continue;

    await fireAt(power);
    await page.waitForTimeout(3200);

    const after = await probe(page);
    if (!after) break;
    if (after.hp[1] < 100) {
      landed = true;
      break;
    }

    // Adjust the way a person would: short means pull harder, long means ease off.
    if (after.lastImpactX >= 0 && after.targetX > 0) {
      const overshoot = after.lastImpactX - after.targetX;
      power += overshoot > 0 ? -2 : 2;
      power = Math.min(90, Math.max(50, power));
    }
  }

  expect(landed, 'adjusting after each miss never produced a hit in 8 shots').toBe(true);
});

test('online: host and guest both reach a running duel', async ({ browser }) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  await host.goto('/games/stick-archer/?debug=1');
  await host.getByRole('button', { name: 'Create a room' }).click();

  const codeEl = host.locator('#room-code');
  await expect(codeEl).not.toHaveText('----', { timeout: 10_000 });
  const code = (await codeEl.innerText()).trim();

  await guest.goto('/games/stick-archer/?debug=1');
  await guest.locator('#join-code').fill(code);
  await guest.getByRole('button', { name: 'Join' }).click();

  await expect(host.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await expect(guest.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });

  // The canvas existing is not enough — the scene must actually have the match
  // state. It previously subscribed AFTER match/start had already been
  // delivered to the menu, so the board stayed empty forever.
  await host.waitForTimeout(1200);
  const hostProbe = await probe(host);
  const guestProbe = await probe(guest);

  expect(hostProbe, 'host duel probe missing').not.toBeNull();
  expect(guestProbe, 'guest duel probe missing').not.toBeNull();
  expect(hostProbe!.turn, 'host never received match state').toBeGreaterThanOrEqual(0);
  expect(guestProbe!.turn, 'guest never received match state').toBeGreaterThanOrEqual(0);
  expect(hostProbe!.hp).toEqual([100, 100]);
  expect(guestProbe!.hp).toEqual([100, 100]);

  // Host moves first; the guest must be locked out.
  expect(hostProbe!.inputLocked).toBe(false);
  expect(guestProbe!.inputLocked).toBe(true);

  await hostCtx.close();
  await guestCtx.close();
});
