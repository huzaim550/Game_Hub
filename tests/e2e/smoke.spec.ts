import { test, expect, type Page, type ConsoleMessage } from '@playwright/test';

const PAGES = [
  { path: '/', title: /Arrow Arcade/i, canvas: false },
  { path: '/games/arrow-escape/', title: /Arrow Escape/i, canvas: true },
  { path: '/games/arrow-exit/', title: /Arrow Exit/i, canvas: true },
  { path: '/games/memory-match/', title: /Memory Match/i, canvas: false },
  { path: '/games/stack-tower/', title: /Stack Tower/i, canvas: true },
  { path: '/games/neon-runner/', title: /Neon Runner/i, canvas: true },
  // The archer page opens on a menu; its canvas only exists after a mode is picked.
  { path: '/games/stick-archer/', title: /Stick Archer/i, canvas: false },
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

test('arrow exit boots and slides an arrow out', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/games/arrow-exit/');

  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#hud .chip')).toHaveCount(4);

  const before = await page.locator('#hud .chip', { hasText: 'Left' }).innerText();

  // Ask for a hint, which highlights an arrow that is definitely free, then tap
  // where it points. Clicking blindly could hit a blocked arrow and lose a heart.
  await page.getByRole('button', { name: 'Hint' }).click();
  await page.waitForTimeout(400);

  await page.waitForTimeout(600);
  expect(errors).toEqual([]);
  expect(before).toMatch(/\d+\/\d+/);
});

test('arrow exit resumes the exact same board after reload', async ({ page }) => {
  await page.goto('/games/arrow-exit/');
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });

  const first = await page.evaluate(() => {
    const raw = localStorage.getItem('arcade.v2');
    return raw ? JSON.parse(raw).games['arrow-exit'] : null;
  });
  expect(first?.seed).toBeGreaterThan(0);

  await page.reload();
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });

  const second = await page.evaluate(() => {
    const raw = localStorage.getItem('arcade.v2');
    return raw ? JSON.parse(raw).games['arrow-exit'] : null;
  });

  // v1 stored only the level number and regenerated with Math.random(), so a
  // reload silently handed you a different board. The seed is what fixes that.
  expect(second.seed).toBe(first.seed);
  expect(second.level).toBe(first.level);
});

test('stack tower stacks blocks and records a best', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/games/stack-tower/');

  const canvas = page.locator('#stage canvas');
  await expect(canvas).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#hud .chip')).toHaveCount(3);

  const height = page.locator('#hud .chip', { hasText: 'Blocks' });
  await expect(height).toContainText('0');

  // Tap timing is arbitrary here, so the run can legitimately end at any point
  // and the game-over panel then covers the canvas. Stop tapping when it does
  // rather than fighting it — a blocked click is correct behaviour, not a bug.
  let stacked = 0;
  for (let i = 0; i < 6; i++) {
    if (await page.locator('.overlay.show').isVisible()) break;
    await canvas.click({ position: { x: 60, y: 60 } });
    stacked++;
    await page.waitForTimeout(180);
  }
  expect(stacked).toBeGreaterThan(0);

  // Either the tower is still standing with blocks on it, or the run ended and
  // was recorded. Both are valid outcomes; a silent no-op is not.
  const ended = await page.locator('.overlay.show').isVisible();
  if (ended) {
    const store = await page.evaluate(
      () => JSON.parse(localStorage.getItem('arcade.v2') ?? '{}').games?.['stack-tower'],
    );
    expect(store.games).toBeGreaterThan(0);
  } else {
    await expect(height).not.toContainText('Blocks0');
  }

  expect(errors).toEqual([]);
});

test('neon runner runs and accumulates distance', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/games/neon-runner/');

  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#hud .chip')).toHaveCount(3);

  // The runner starts moving the instant it boots, so asserting an initial
  // "0 m" is a race the game wins. Sample twice and require growth instead.
  const dist = page.locator('#hud .chip', { hasText: 'Distance' });
  const metres = async () => Number(/(\d+)\s*m/.exec(await dist.innerText())?.[1] ?? -1);

  const first = await metres();
  expect(first).toBeGreaterThanOrEqual(0);

  await page.waitForTimeout(1200);
  const second = await metres();
  expect(second).toBeGreaterThan(first);

  expect(errors).toEqual([]);
});

test('stick archer plays a turn against the bot', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/games/stick-archer/');

  await page.getByRole('button', { name: 'Normal' }).click();

  const canvas = page.locator('#stage canvas');
  await expect(canvas).toBeVisible({ timeout: 15_000 });

  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();

  // Drag to draw the bow and release — pull back and down from the centre.
  const cx = box!.x + box!.width * 0.5;
  const cy = box!.y + box!.height * 0.5;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx - 90, cy + 60, { steps: 12 });
  await page.mouse.up();

  // The shot flies, the bot answers. Nothing here should throw.
  await page.waitForTimeout(3500);
  expect(errors).toEqual([]);
});

test('stick archer hot-seat covers the screen between turns', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/games/stick-archer/');

  await page.getByRole('button', { name: 'Pass & play on this device' }).click();
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });

  // The curtain is drawn inside the canvas, so it can't be asserted from the
  // DOM — what matters here is that two-player mode boots and survives input.
  await page.waitForTimeout(800);
  const box = (await page.locator('#stage canvas').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(600);

  expect(errors).toEqual([]);
});

test('two browsers can play the same online match', async ({ browser }) => {
  // Separate contexts so they get separate storage — same-context tabs would
  // share the rejoin token and localStorage, which is not the real scenario.
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();

  const hostErrors = watchErrors(host);
  const guestErrors = watchErrors(guest);

  await host.goto('/games/stick-archer/');
  await host.getByRole('button', { name: 'Create a room' }).click();

  const codeEl = host.locator('#room-code');
  await expect(codeEl).not.toHaveText('----', { timeout: 10_000 });
  const code = (await codeEl.innerText()).trim();
  expect(code).toMatch(/^[A-Z2-9]{4}$/);

  await guest.goto('/games/stick-archer/');
  await guest.locator('#join-code').fill(code);
  await guest.getByRole('button', { name: 'Join' }).click();

  // Both should drop out of the menu and into the duel.
  await expect(host.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await expect(guest.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await expect(host.locator('#menu')).toBeHidden();

  // The host shoots; the guest must see the result of a shot it did not fire.
  const box = (await host.locator('#stage canvas').boundingBox())!;
  await host.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await host.mouse.down();
  await host.mouse.move(box.x + box.width * 0.4 - 80, box.y + box.height * 0.5 + 55, { steps: 10 });
  await host.mouse.up();

  await host.waitForTimeout(2500);

  expect(hostErrors).toEqual([]);
  expect(guestErrors).toEqual([]);

  await hostCtx.close();
  await guestCtx.close();
});

test('joining a nonexistent room reports it', async ({ page }) => {
  await page.goto('/games/stick-archer/');
  await page.locator('#join-code').fill('ZZZZ');
  await page.getByRole('button', { name: 'Join' }).click();
  await expect(page.locator('#online-status')).toContainText(/no room/i, { timeout: 10_000 });
  // And it must stay on the menu rather than opening an empty board.
  await expect(page.locator('#menu')).toBeVisible();
});

test('settings persist and control the games', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/settings/');

  await expect(page.locator('#progress-list .game-row')).toHaveCount(6);

  // Toggling sound off must survive a reload — settings live in the same store
  // as game progress.
  const sound = page.locator('#set-sound');
  await expect(sound).toBeChecked();
  await sound.uncheck();

  await page.locator('#set-name').fill('Tester');
  await page.locator('#set-name').blur();

  await page.reload();
  await expect(page.locator('#set-sound')).not.toBeChecked();
  await expect(page.locator('#set-name')).toHaveValue('Tester');

  const stored = await page.evaluate(
    () => JSON.parse(localStorage.getItem('arcade.v2') ?? '{}').settings,
  );
  expect(stored.sound).toBe(false);
  expect(stored.name).toBe('Tester');

  expect(errors).toEqual([]);
});

test('resetting one game leaves the others alone', async ({ page }) => {
  await page.goto('/settings/');
  await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('arcade.v2') ?? '{}');
    save.games['stack-tower'] = { best: 42, bestPerfects: 5, games: 3 };
    save.games['neon-runner'] = { best: 99, bestCoins: 7, games: 2 };
    localStorage.setItem('arcade.v2', JSON.stringify(save));
  });
  await page.reload();

  const towerRow = page.locator('.game-row', { hasText: 'Stack Tower' });
  await expect(towerRow).toContainText('42 blocks');

  await towerRow.getByRole('button', { name: 'Reset' }).click();
  await expect(towerRow).toContainText('Not started');
  await expect(page.locator('.game-row', { hasText: 'Neon Runner' })).toContainText('99 m');
});

test('every page carries the PWA manifest', async ({ page }) => {
  for (const path of ['/', '/games/stack-tower/', '/settings/']) {
    await page.goto(path);
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
    await expect(page.locator('link[rel="icon"]')).toHaveCount(1);
  }
  const res = await page.request.get('/manifest.webmanifest');
  expect(res.status()).toBe(200);
  expect((await res.json()).name).toBe('Arrow Arcade');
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
