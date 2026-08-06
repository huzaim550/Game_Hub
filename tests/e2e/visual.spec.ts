import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/**
 * Looks at the pixels.
 *
 * The smoke suite only proved pages load without console errors, which a game
 * that renders nothing at all passes happily. These tests sample the canvas and
 * assert something is actually drawn, and save screenshots for eyeballing.
 */

const OUT = 'test-results/visual';
mkdirSync(OUT, { recursive: true });

/**
 * Read the canvas back and describe it: how many distinct colours, and what
 * fraction of pixels differ from the most common one.
 */
async function canvasStats(page: Page): Promise<{ colors: number; inkRatio: number }> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas') as HTMLCanvasElement;
    // Phaser renders with WebGL, so read it back through a 2D copy.
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const ctx = copy.getContext('2d')!;
    ctx.drawImage(canvas, 0, 0);
    const { data } = ctx.getImageData(0, 0, copy.width, copy.height);

    const counts = new Map<number, number>();
    for (let i = 0; i < data.length; i += 4) {
      const key = (data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }

    let dominantCount = 0;
    for (const c of counts.values()) if (c > dominantCount) dominantCount = c;

    const total = data.length / 4;
    return { colors: counts.size, inkRatio: 1 - dominantCount / total };
  });
}

test('stack tower actually draws blocks', async ({ page }) => {
  await page.goto('/games/stack-tower/?debug=1');
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1200);

  await page.screenshot({ path: `${OUT}/stack-tower-initial.png` });
  const stats = await canvasStats(page);

  // Background + base block + sweeping block. Fewer means blocks are missing
  // or drawn on top of each other, which is exactly what used to happen.
  expect(stats.colors, 'canvas is a flat colour — nothing is drawn').toBeGreaterThanOrEqual(3);
  expect(stats.inkRatio, 'almost nothing is drawn on the canvas').toBeGreaterThan(0.01);
});

test('neon runner draws terrain and a player', async ({ page }) => {
  await page.goto('/games/neon-runner/?debug=1');
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1200);

  await page.screenshot({ path: `${OUT}/neon-runner.png` });
  const stats = await canvasStats(page);
  expect(stats.colors).toBeGreaterThan(3);
  expect(stats.inkRatio).toBeGreaterThan(0.02);
});

/**
 * A long run must not accumulate physics bodies.
 *
 * recycle() iterated the group's LIVE children array while destroying from it,
 * so each pass skipped roughly half the sprites that should have been culled.
 * They piled up and made the physics step heavier the further you got.
 */
test('neon runner does not leak physics bodies over a long run', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/games/neon-runner/?debug=1');
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(800);

  const read = async () =>
    page.evaluate(() => {
      const w = window as unknown as { __runnerProbe?: () => { bodies: number; screenX: number } };
      return w.__runnerProbe?.() ?? null;
    });

  const first = await read();
  expect(first, 'debug probe missing').not.toBeNull();

  await page.waitForTimeout(6000);
  const later = await read();

  // Some growth is fine as chunks spawn ahead; unbounded growth is the bug.
  expect(later!.bodies).toBeLessThan(first!.bodies * 2 + 120);
  // And the player must still be pinned to its screen position.
  expect(Math.abs(later!.screenX - first!.screenX)).toBeLessThan(4);
  expect(errors).toEqual([]);
});

test('arrow escape draws the maze and player', async ({ page }) => {
  await page.goto('/games/arrow-escape/?debug=1');
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Play ▶' }).click();
  await page.waitForTimeout(900);

  await page.screenshot({ path: `${OUT}/arrow-escape.png` });
  const stats = await canvasStats(page);
  expect(stats.colors).toBeGreaterThan(4);
  expect(stats.inkRatio).toBeGreaterThan(0.05);
});

test('arrow exit draws a board of arrows', async ({ page }) => {
  await page.goto('/games/arrow-exit/?debug=1');
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(900);

  await page.screenshot({ path: `${OUT}/arrow-exit.png` });
  const stats = await canvasStats(page);
  expect(stats.colors).toBeGreaterThan(4);
  expect(stats.inkRatio).toBeGreaterThan(0.03);
});

test('stick archer draws two figures', async ({ page }) => {
  await page.goto('/games/stick-archer/?debug=1');
  await page.getByRole('button', { name: 'Normal' }).click();
  await expect(page.locator('#stage canvas')).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(900);

  await page.screenshot({ path: `${OUT}/stick-archer.png` });
  const stats = await canvasStats(page);
  expect(stats.colors).toBeGreaterThan(4);
  expect(stats.inkRatio).toBeGreaterThan(0.01);
});
