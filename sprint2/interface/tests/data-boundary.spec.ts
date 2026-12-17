import { expect, test } from '@playwright/test';
import { readFile, readdir } from 'node:fs/promises';
import { basename, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const privateFile = fileURLToPath(new URL('../../visualization/examples/private/reliance.json', import.meta.url)).split(sep).join('/');
const publicSource = new URL('../../visualization/examples/public/', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
const privateFields = /reference_labels|recommendation_correct|shown_ai_label/;

test('dev and preview serve the approved public JSON and withhold the private reference file', async ({ request }) => {
  for (const port of [4173, 4174]) {
    const base = `http://127.0.0.1:${port}`;
    const example = await request.get(`${base}/scenarios/demo-04.json`);
    expect(example.ok()).toBe(true);
    expect(await example.text()).toBe(await readFile(new URL('demo-04.json', publicSource), 'utf8'));
    const media = await request.get(`${base}/scenarios/media/demo-timing.mp4`, { headers: { Range: 'bytes=0-63' } });
    expect(media.status()).toBe(206);
    expect((await media.body()).length).toBe(64);

    for (const path of [
      '/scenarios/private/reliance.json', '/private/reliance.json', '/reliance.json',
      '/visualization/examples/private/reliance.json', `/@fs${privateFile}`, `/@fs/${privateFile}`,
    ]) {
      const response = await request.get(`${base}${path}`, { headers: { Accept: 'application/json' } });
      expect([403, 404], `${base}${path}`).toContain(response.status());
      expect(await response.text()).not.toMatch(privateFields);
    }
  }
});

test('the production output copies only the allowlisted public files', async ({ page }) => {
  const files = (await readdir(dist, { recursive: true })).map((path) => path.split(sep).join('/'));
  const scenarioFiles = files.filter((file) => file.startsWith('scenarios/') && /\.(json|mp4)$/.test(file)).sort();
  expect(scenarioFiles).toEqual([
    'scenarios/clip.schema.json', 'scenarios/demo-01.json', 'scenarios/demo-02.json',
    'scenarios/demo-03.json', 'scenarios/demo-04.json', 'scenarios/demo-05.json', 'scenarios/media/demo-timing.mp4',
  ]);
  expect(files.some((file) => /(^|\/)private(\/|$)|reliance/.test(file))).toBe(false);
  for (const file of files.filter((path) => /\.(js|css|html|json|map)$/.test(path))) {
    expect(await readFile(new URL(file, dist), 'utf8'), basename(file)).not.toMatch(privateFields);
  }

  const requests: string[] = [];
  page.on('request', (request) => requests.push(new URL(request.url()).pathname));
  await page.goto('http://127.0.0.1:4174/');
  await expect(page.getByTestId('verdict-multimodal').locator('strong')).toHaveText('Manipuliert');
  await expect(page.getByTestId('interval-button')).toHaveCount(3);
  expect(requests.filter((path) => /\.json$/.test(path)).sort()).toEqual([
    '/scenarios/clip.schema.json', '/scenarios/demo-04.json',
  ]);
});

test('study projections exclude reference labels and keep the first block blind', async ({ request }) => {
  for (const port of [4173, 4174]) {
    const root = `http://127.0.0.1:${port}/study/`;
    const catalog = await request.get(`${root}stimuli.json`);
    expect(catalog.ok()).toBe(true);
    const plain = await catalog.text();
    expect(plain).not.toMatch(privateFields);
    expect(plain).not.toMatch(/clip_predictions|fake_score|anomaly|recommendation/);
    const { stimuli } = JSON.parse(plain);
    expect(stimuli).toHaveLength(5);
    for (const item of stimuli) {
      expect(Object.keys(item).sort()).toEqual(['data_version', 'duration_ms', 'media', 'scenario_id', 'video_id']);
      const response = await request.get(`${root}recommendations/${item.scenario_id}.json`);
      expect(response.ok()).toBe(true);
      const binary = await response.text();
      expect(binary).not.toMatch(privateFields);
      expect(Object.keys(JSON.parse(binary)).sort()).toEqual(['data_version', 'label', 'scenario_id', 'source', 'video_id']);
    }
    const privateAttempt = await request.get(`${root}reliance.json`, { headers: { Accept: 'application/json' } });
    expect([403, 404]).toContain(privateAttempt.status());
    const authoring = await request.get(`http://127.0.0.1:${port}/explanation-authoring/releases/demo-v1.json`, {
      headers: { Accept: 'application/json' },
    });
    expect([403, 404]).toContain(authoring.status());
    const general = await request.get(`${root}explanations/general-real.json`);
    expect(general.ok()).toBe(true);
    const explanation = await general.text();
    expect(explanation).not.toMatch(privateFields);
    expect(explanation).not.toMatch(/clip_results|valid_mask|intervals|fake_score|scenario_id/);
    expect(JSON.parse(explanation).draft.kind).toBe('general');
  }
});
