import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { Clip } from '../src/scenarios';

const scenarioSource = new URL('../../visualization/examples/public/', import.meta.url);
const verdicts = ['multimodal', 'audio', 'video'] as const;
const scenarioIds = ['demo-01', 'demo-02', 'demo-03', 'demo-04', 'demo-05'];

async function fixture(id: string): Promise<Clip> {
  return JSON.parse(await readFile(new URL(`${id}.json`, scenarioSource), 'utf8'));
}

async function show(page: Page, id = 'demo-04') {
  await page.goto('/');
  if (id !== 'demo-04') await page.getByLabel('Demo-Szenario').selectOption(id);
  await expect(page.locator(`[data-scenario="${id}"]`)).toBeVisible();
}

async function videoTime(page: Page) {
  return page.locator('video').evaluate((video) => (video as HTMLVideoElement).currentTime);
}

async function assertPosition(page: Page, milliseconds: number) {
  await expect.poll(() => videoTime(page)).toBeCloseTo(milliseconds / 1000, 3);
  await expect(page.getByTestId('playhead')).toHaveAttribute('data-time-ms', String(milliseconds));
}

test('loads only the active scenario and updates all three verdicts, series, media, and intervals', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (/\/scenarios\/demo-\d\d\.json$/.test(url.pathname)) requested.push(url.pathname);
  });
  await show(page);
  await expect(page.getByText('Simulierte Studiendaten', { exact: true })).toBeVisible();
  await expect(page.getByTestId('verdict-multimodal')).toContainText('KI-Gesamturteil');
  await expect(page.getByTestId('verdict-audio')).toContainText('Tonurteil');
  await expect(page.getByTestId('verdict-video')).toContainText('Bildurteil');
  for (const id of scenarioIds) {
    await page.getByLabel('Demo-Szenario').selectOption(id);
    const clip = await fixture(id);
    await expect(page.locator(`[data-scenario="${id}"]`)).toBeVisible();
    for (const kind of verdicts) {
      await expect(page.getByTestId(`verdict-${kind}`).locator('strong')).toHaveText(clip.clip_predictions[kind].label === 'real' ? 'Echt' : 'Manipuliert');
    }
    await expect(page.locator('video')).toHaveAttribute('src', `http://127.0.0.1:4173/scenarios/${clip.video.file_ref}`);
    await expect(page.locator('[data-modality="audio"]')).toHaveCount(clip.modalities.audio.valid_mask.filter(Boolean).length);
    await expect(page.locator('[data-modality="video"]')).toHaveCount(clip.modalities.video.valid_mask.filter(Boolean).length);
    const visibleFlags = clip.anomaly.intervals.filter(({ category }) => !['none', 'unobserved'].includes(category));
    await expect(page.getByTestId('interval-button')).toHaveCount(visibleFlags.length);
    await expect(page.getByTestId('playhead')).toHaveAttribute('data-time-ms', '0');
  }
  expect(requested).toEqual(['demo-04', ...scenarioIds].map((id) => `/scenarios/${id}.json`));
});

test('a late response cannot overwrite a newer scenario', async ({ page }) => {
  await show(page);
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  let delivered!: () => void;
  const answered = new Promise<void>((resolve) => { delivered = resolve; });
  await page.route('**/scenarios/demo-02.json', async (route) => {
    const response = await route.fetch();
    await blocked;
    try { await route.fulfill({ response }); }
    finally { delivered(); }
  });
  const pending = page.waitForRequest('**/scenarios/demo-02.json');
  await page.getByLabel('Demo-Szenario').selectOption('demo-02');
  await pending;
  await expect(page.getByRole('status')).toContainText('Szenario 2 wird geladen');
  await expect(page.locator('video')).toHaveCount(0);
  await page.getByLabel('Demo-Szenario').selectOption('demo-05');
  await expect(page.locator('[data-scenario="demo-05"]')).toBeVisible();
  release();
  await answered;
  await expect(page.getByTestId('verdict-audio').locator('strong')).toHaveText('Echt');
  await expect(page.locator('[data-scenario="demo-02"]')).toHaveCount(0);
});

test('toggles both lines independently and shows the threshold and all interval categories', async ({ page }) => {
  await show(page);
  const audio = page.getByRole('button', { name: 'Ton', exact: true });
  const video = page.getByRole('button', { name: 'Bild', exact: true });
  await audio.click();
  await expect(audio).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('series-audio')).toHaveCount(0);
  await expect(page.getByTestId('series-video')).toBeAttached();
  await video.click();
  await expect(page.getByTestId('series-video')).toHaveCount(0);
  await audio.click();
  await expect(page.getByTestId('series-audio')).toBeAttached();
  await expect(page.getByTestId('series-video')).toHaveCount(0);
  await expect(page.getByTestId('threshold')).toBeAttached();
  await expect(page.getByText(/Die Markierungen sind kein Beleg für eine Manipulation/)).toBeVisible();
  await page.getByText('Schwelle 0,70', { exact: true }).click();
  await expect(page.getByText(/Ab 0,70 gilt ein gültiger Schritt/)).toBeVisible();
  await expect(page.locator('.plot-band')).toHaveCount(3);
  await expect(page.getByTestId('interval-button')).toHaveText([/Nur Ton/, /Ton und Bild/, /Nur Bild/]);
  await expect(page.getByTestId('timeline-explanation')).toContainText('gleichzeitig auffällig');
  await page.getByLabel('Demo-Szenario').selectOption('demo-05');
  await expect(page.getByTestId('interval-button')).toHaveText([/Nur Ton/, /Nur Bild/]);
  await expect(page.getByTestId('timeline-explanation')).toContainText('unterschiedlichen Zeiten');
  await page.getByLabel('Demo-Szenario').selectOption('demo-01');
  await expect(page.getByText('Kein gültiger Abschnitt erreicht die Schwelle.')).toBeVisible();
});

test('uses the real video clock during playback and pause, on scrubbing and at the edges', async ({ page }) => {
  await show(page);
  await expect.poll(() => page.locator('video').evaluate((video) => (video as HTMLVideoElement).duration)).toBe(8);
  await assertPosition(page, 0);
  await expect(page.getByTestId('position-readout')).toContainText('Abspielposition 0 s · Keine Werte');
  await expect(page.locator('[data-point-key][data-time-ms="0"]')).toHaveCount(0);
  const marker = page.getByTestId('playhead');
  await expect(marker.locator('circle')).toHaveCount(0);
  const baseline = await marker.locator('line').getAttribute('y2');
  await expect(marker.locator('path')).toBeVisible();
  expect(await marker.locator('path').evaluate((path: SVGGraphicsElement) => path.transform.baseVal.getItem(0).matrix.f))
    .toBeGreaterThan(Number(baseline));
  await page.getByRole('button', { name: 'Ton ausschalten' }).click();
  await page.getByRole('button', { name: 'Demo-Video starten', exact: true }).press('Enter');
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeFocused();
  await expect.poll(() => videoTime(page)).toBeGreaterThan(0.3);
  await expect.poll(async () => {
    const marker = Number(await page.getByTestId('playhead').getAttribute('data-time-ms'));
    return Math.abs(marker - (await videoTime(page)) * 1000);
  }).toBeLessThan(80);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const paused = await videoTime(page);
  await expect(page.getByTestId('playhead')).toHaveAttribute('data-time-ms', String(Math.round(paused * 1000)));
  await page.waitForTimeout(140);
  expect(await videoTime(page)).toBe(paused);
  await expect(page.getByTestId('playhead')).toHaveAttribute('data-time-ms', String(Math.round(paused * 1000)));
  const scrubber = page.getByRole('slider', { name: 'Wiedergabeposition' });
  await scrubber.press('End');
  await assertPosition(page, 8000);
  await expect(page.getByTestId('position-readout')).toContainText('Keine Werte');
  await scrubber.press('Home');
  await assertPosition(page, 0);
});

test('seeks to points by pointer and keyboard and to flagged intervals by both targets', async ({ page }) => {
  await show(page);
  await expect(page.getByText('Wähle einen Punkt oder Abschnitt, um im Video dorthin zu springen.')).toBeVisible();
  const point = page.locator('[data-modality="audio"][data-time-ms="2000"]');
  await point.click();
  await assertPosition(page, 2000);
  await expect(page.getByTestId('position-readout')).toContainText('Ton');
  await point.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-modality="audio"][data-time-ms="2200"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await assertPosition(page, 2200);
  await page.getByRole('button', { name: /Ton und Bild.*3–4,6 s/ }).click();
  await assertPosition(page, 3000);
  await page.locator('.plot-band[data-category="video_only"]').click({ position: { x: 12, y: 7 } });
  await assertPosition(page, 4600);
});

test('padding and a missing step create no point and no line across the gap', async ({ page }) => {
  await page.route('**/scenarios/demo-01.json', async (route) => {
    const clip = await fixture('demo-01');
    const stream = clip.modalities.video;
    stream.valid_mask[5] = false;
    stream.steps[5].timing = null;
    stream.steps[5].fake_score = null;
    await route.fulfill({ json: clip });
  });
  await show(page, 'demo-01');
  await expect(page.getByTestId('series-video').locator('path')).toHaveCount(2);
  await expect(page.locator('[data-modality="video"][data-time-ms="2000"]')).toHaveCount(0);
  await page.locator('[data-modality="audio"][data-time-ms="2000"]').click();
  await assertPosition(page, 2000);
  await expect(page.getByTestId('position-readout')).toContainText('Ton');
  await expect(page.getByTestId('position-readout')).not.toContainText('Bild');
  await page.locator('[data-modality="video"][data-time-ms="6000"]').click();
  await assertPosition(page, 6000);
  await expect(page.getByTestId('position-readout')).toContainText('Bild');
  await expect(page.getByTestId('position-readout')).not.toContainText('Ton');
  await expect(page.locator('.plot-band')).toHaveCount(0);
});

test('a flagged interval with missing supporting steps is withheld', async ({ page }) => {
  await page.route('**/scenarios/demo-04.json', async (route) => {
    const clip = await fixture('demo-04');
    clip.modalities.audio.valid_mask[4] = false;
    clip.modalities.audio.steps[4].timing = null;
    clip.modalities.audio.steps[4].fake_score = null;
    await route.fulfill({ json: clip });
  });
  await show(page);
  await expect(page.locator('.plot-band[data-category="audio_only"]')).toHaveCount(0);
  await expect(page.getByTestId('interval-button')).toHaveText([/Ton und Bild/, /Nur Bild/]);
});

test('identifies technical CPU test data and rejects schema-invalid data', async ({ page }) => {
  await page.route('**/scenarios/demo-01.json', async (route) => {
    const clip = await fixture('demo-01');
    await route.fulfill({ json: { ...clip, provenance: {
      ...clip.provenance, kind: 'technical_test', logit_source: 'mrdf_ce_random_weights', fusion_transformer_layers: 0,
    } } });
  });
  await show(page, 'demo-01');
  await expect(page.getByText('CPU-Test · Zufallsgewichte', { exact: true })).toBeVisible();
  await expect(page.getByText('CPU-Testsignale · 0 bis 1', { exact: true })).toBeVisible();
  await page.route('**/scenarios/demo-02.json', async (route) => {
    const clip = await fixture('demo-02');
    await route.fulfill({ json: { ...clip, unexpected: true } });
  });
  await page.getByLabel('Demo-Szenario').selectOption('demo-02');
  await expect(page.getByRole('alert')).toContainText('erwarteten Datenformat');
  await expect(page.locator('video')).toHaveCount(0);
});

test('the mobile layout keeps the selector, player controls and timeline inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await show(page, 'demo-02');
  await expect(page.getByTestId('verdict-audio').locator('strong')).toHaveText('Manipuliert');
  await expect(page.getByTestId('interval-button').first()).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const panel = await page.locator('.video-panel').boundingBox();
    const mute = await page.getByRole('button', { name: 'Ton ausschalten' }).boundingBox();
    expect(mute!.x + mute!.width).toBeLessThanOrEqual(panel!.x + panel!.width);
  }
  await page.getByRole('button', { name: 'Ton ausschalten' }).click();
  await expect(page.getByRole('button', { name: 'Ton einschalten' })).toBeVisible();
});
