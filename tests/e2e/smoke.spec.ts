import { test, expect, type Page, type ConsoleMessage } from '@playwright/test';

const PAGES = [
  { path: '/', title: /Arrow Arcade/i, canvas: false },
  { path: '/games/arrow-escape/', title: /Arrow Escape/i, canvas: true },
  { path: '/games/arrow-exit/', title: /Arrow Exit/i, canvas: true },
  { path: '/games/memory-match/', title: /Memory Match/i, canvas: false },
];

/** Collect console errors and uncaught exceptions for the life of the page. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  return errors;
}

for (const p of PAGES) {
  test(`${p.path} loads cleanly`, async ({ page }) => {
    const errors = watchErrors(page);

    await page.goto(p.path);
    await expect(page).toHaveTitle(p.title);

    // The shared nav is injected at build time, so its absence means the
    // partials plugin silently stopped running.
    await expect(page.locator('nav.nav')).toBeVisible();
    await expect(page.locator('nav.nav .nav-links a', { hasText: 'Home' })).toBeVisible();

    if (p.canvas) {
      const canvas = page.locator('canvas').first();
      await expect(canvas).toBeVisible();
      const box = await canvas.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThan(0);
      expect(box?.height ?? 0).toBeGreaterThan(0);
    }

    // Give the game a moment to boot and start its loop before judging it.
    await page.waitForTimeout(600);
    expect(errors, `errors on ${p.path}`).toEqual([]);
  });
}

test('hub lists every game from the catalog', async ({ page }) => {
  await page.goto('/');
  const cards = page.locator('#game-grid .card');
  await expect(cards).toHaveCount(6);
  await expect(page.locator('#game-grid .card-title').first()).toHaveText('Arrow Escape');
});

/**
 * Measures bytes, not filenames.
 *
 * An earlier version of this test only checked that no requested URL matched
 * /phaser/, and it passed happily while the hub was in fact downloading the
 * entire 358 kB engine — because a manualChunks rule had bundled it into a
 * chunk named "core". Weighing the payload is the only assertion that actually
 * holds the architecture to its promise.
 */
test('hub ships a tiny JS payload and no engine', async ({ page }) => {
  let scriptBytes = 0;
  const scripts: string[] = [];

  page.on('response', async (res) => {
    const req = res.request();
    if (req.resourceType() !== 'script') return;
    scripts.push(res.url());
    try {
      scriptBytes += (await res.body()).length;
    } catch {
      /* response body already discarded */
    }
  });

  await page.goto('/', { waitUntil: 'networkidle' });

  expect(scripts.some((s) => /phaser/i.test(s))).toBe(false);
  // Uncompressed. The engine alone is ~1.4 MB, so this cannot pass if it leaks in.
  expect(scriptBytes).toBeLessThan(60_000);
});

test('a game page defers the engine until after the shell paints', async ({ page }) => {
  const order: string[] = [];
  page.on('response', (res) => {
    if (res.request().resourceType() === 'script') order.push(res.url());
  });

  await page.goto('/games/arrow-escape/', { waitUntil: 'networkidle' });

  const phaserAt = order.findIndex((u) => /phaser/i.test(u));
  expect(phaserAt).toBeGreaterThan(0); // it loads...
  // ...but only after the shell's own chunks.
  expect(order[0]).not.toMatch(/phaser/i);
});

test('memory match deals a board and flips a card', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/games/memory-match/');

  const cards = page.locator('.mem-card');
  await expect(cards).toHaveCount(16); // level 1 is a 4x4 grid

  await cards.first().click();
  await expect(cards.first()).toHaveClass(/flipped/);

  // The shared HUD must have rendered its chips rather than staying empty.
  await expect(page.locator('#hud .chip')).toHaveCount(5);
  expect(errors).toEqual([]);
});

test('arrow escape boots into a playable canvas', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/games/arrow-escape/');

  // Phaser mounts its canvas into the stage once the engine chunk arrives.
  const canvas = page.locator('#stage canvas');
  await expect(canvas).toBeVisible({ timeout: 15_000 });

  // The title overlay is the scene's first act, so seeing it means the whole
  // boot -> bake textures -> PlayScene.create chain ran.
  await expect(page.locator('.overlay.show .overlay-title')).toHaveText('Arrow Escape');
  await expect(page.locator('#hud .chip')).toHaveCount(4);

  await page.getByRole('button', { name: 'Play ▶' }).click();
  await expect(page.locator('.overlay.show')).toHaveCount(0);

  // Drive it for a moment; a crash in the fixed-step loop surfaces as a pageerror.
  await page.waitForTimeout(1200);
  expect(errors).toEqual([]);
});

test('arrow escape level select lists every level', async ({ page }) => {
  await page.goto('/games/arrow-escape/');
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Levels' }).click();
  await expect(page.locator('.overlay.show .overlay-title')).toHaveText('Levels');
  // 10 levels + a Back button.
  await expect(page.locator('.overlay.show .overlay-actions button')).toHaveCount(11);
});

test('legacy .html URLs still resolve', async ({ page }) => {
  const res = await page.goto('/games/arrow-escape.html');
  expect(res?.status()).toBe(200);
  expect(page.url()).toContain('/games/arrow-escape/');
});

test('v1 progress survives the migration', async ({ page }) => {
  // Seed the pre-build save keys, then load the site and confirm the new store
  // picked them up. This is the field scenario the unit tests stand in for.
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem(
      'arcade.escape',
      JSON.stringify({ level: 3, totalDeaths: 21, best: 9, unlocked: 4 }),
    );
    localStorage.setItem('arcade.exit', JSON.stringify({ level: 7, hearts: 2, best: 8 }));
    localStorage.setItem(
      'arcade.memory',
      JSON.stringify({ level: 2, best: { '4x4': { moves: 11, time: 30 } } }),
    );
  });

  await page.reload();
  const v2 = await page.evaluate(() => JSON.parse(localStorage.getItem('arcade.v2') ?? 'null'));

  expect(v2).not.toBeNull();
  expect(v2.migratedFrom).toBe(1);
  expect(v2.games['arrow-escape']).toMatchObject({ level: 3, totalDeaths: 21, best: 9 });
  expect(v2.games['arrow-exit']).toMatchObject({ level: 7, hearts: 2, best: 8 });
  expect(v2.games['memory-match'].best['4x4']).toEqual({ moves: 11, time: 30 });

  // The legacy keys are the rollback path and must be left intact.
  expect(await page.evaluate(() => localStorage.getItem('arcade.escape'))).not.toBeNull();

  // And the hub should be showing that restored progress.
  await expect(page.locator('#game-grid .card-best').first()).toContainText('Level 4');
});
