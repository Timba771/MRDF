import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { allocate } from '../src/study/protocol';
import type { StudySession } from '../src/study/protocol';

const key = 'mrdf-study-demo-v1';
const ids = ['demo-01', 'demo-02', 'demo-03', 'demo-04', 'demo-05'];
const privateFields = /reference_labels|recommendation_correct|shown_ai_label|ground_truth/;

async function open(page: Page, code = 'DEMO-01') {
  await page.goto('/?view=study');
  await page.getByLabel('Teilnehmercode').fill(code);
  await page.getByRole('button', { name: 'Demo starten' }).click();
  await expect(page.getByRole('heading', { name: 'Entscheide selbst' })).toBeVisible();
}

function studyState(page: Page) {
  return page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)!), key) as Promise<StudySession>;
}

async function choose(page: Page, label: 'Echt' | 'Manipuliert', confidence: string) {
  await page.getByRole('radio', { name: label, exact: true }).check();
  await page.getByRole('group', { name: 'Wie sicher bist du dir?' }).getByRole('radio', { name: confidence, exact: true }).check();
}

async function allFirst(page: Page, from = 0) {
  for (let index = from; index < ids.length; index += 1) {
    await expect(page.locator(`[data-phase="first"][data-scenario="${ids[index]}"]`)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'KI-Empfehlung' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Auffälligkeiten im Zeitverlauf' })).toHaveCount(0);
    await choose(page, index % 2 === 0 ? 'Echt' : 'Manipuliert', String(index + 1));
    await page.getByRole('button', { name: 'Ersturteil speichern' }).click();
  }
}

async function finishTrial(page: Page, condition: number) {
  await choose(page, 'Manipuliert', '7');
  await page.getByRole('button', { name: 'Zweiturteil speichern' }).click();
  await expect(page.getByRole('heading', { name: 'Rückmeldung zum Durchgang' })).toBeVisible();
  if (condition !== 1) {
    await page.getByRole('group', { name: 'Wie hilfreich war die Unterstützung?' }).getByRole('radio', { name: '5', exact: true }).check();
    await page.getByRole('group', { name: 'Wie verständlich war die Unterstützung?' }).getByRole('radio', { name: '6', exact: true }).check();
  } else {
    await expect(page.getByRole('group', { name: 'Wie hilfreich war die Unterstützung?' })).toHaveCount(0);
  }
  await page.getByLabel('Was hat geholfen oder war unklar?').fill(`Testfeedback zu Stufe ${condition}`);
  await page.getByRole('button', { name: 'Rückmeldung speichern' }).click();
}

test('completes both blocks with four distinct levels and exports five saved responses', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', (request) => requested.push(new URL(request.url()).pathname));
  await open(page);
  await allFirst(page, 0);
  await expect(page.locator('[data-phase="second"][data-scenario="demo-01"]')).toBeVisible();
  expect(requested.filter((path) => /^\/study\/(recommendations|explanations)\//.test(path) || /\/scenarios\/.*\.json$/.test(path))).toEqual([]);
  const levels = [1, 2, 4, 3, 1];

  for (const [index, condition] of levels.entries()) {
    await expect(page.locator(`[data-phase="second"][data-scenario="${ids[index]}"]`)).toBeVisible();
    await expect(page.getByText('Gespeichertes Ersturteil')).toBeVisible();
    if (condition === 1) {
      await expect(page.getByRole('heading', { name: 'Durchgang ohne KI-Hinweis' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'KI-Empfehlung' })).toHaveCount(0);
    } else if (condition === 2) {
      await expect(page.getByRole('region', { name: 'KI-Empfehlung' })).toContainText('Manipuliert');
      await expect(page.getByText('Vorab erzeugt', { exact: true })).toHaveCount(0);
    } else if (condition === 3) {
      await expect(page.getByRole('heading', { name: 'Allgemeine Erklärung' })).toBeVisible();
      await expect(page.getByText('Vorab erzeugt', { exact: true })).toBeVisible();
      await expect(page.locator('.study-explanation')).toContainText('binäre Ausgabe');
    } else {
      await expect(page.getByRole('heading', { name: 'Datenbezogene Erklärung' })).toBeVisible();
      await expect(page.getByText('Vorab erzeugt', { exact: true })).toBeVisible();
      await expect(page.locator('.study-explanation')).toContainText('3 bis 3,8 s (nur Bild)');
      await expect(page.getByTestId('verdict-multimodal')).toContainText('Echt');
      await expect(page.getByRole('heading', { name: 'Auffälligkeiten im Zeitverlauf' })).toBeVisible();
      await page.getByTestId('interval-button').click();
      await expect(page.getByTestId('playhead')).not.toHaveAttribute('data-time-ms', '0');
    }
    if (condition !== 4) await expect(page.getByRole('heading', { name: 'Auffälligkeiten im Zeitverlauf' })).toHaveCount(0);
    await finishTrial(page, condition);
  }

  await expect(page.getByRole('heading', { name: 'Demo abgeschlossen' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Antworten als JSON herunterladen' }).click();
  const path = await (await download).path();
  const text = await readFile(path!, 'utf8');
  const exported = JSON.parse(text) as StudySession;
  expect(text).not.toMatch(privateFields);
  expect(exported).toEqual(await studyState(page));
  expect(exported.mode).toBe('demo_simulated');
  expect(exported.participant_id).toBe('DEMO-01');
  expect(exported.completed_at).toBeTruthy();
  expect(exported.trials.map(({ scenario_id }) => scenario_id)).toEqual(ids);
  expect(exported.trials.map(({ video_id }) => video_id)).toEqual(Array(5).fill('demo-timing-fixture'));
  expect(exported.trials.map(({ assigned_condition }) => assigned_condition)).toEqual(levels);
  expect(exported.trials.map(({ presentation }) => presentation?.displayed_recommendation?.label ?? null)).toEqual([null, 'fake', 'real', 'fake', null]);
  expect(exported.trials.map(({ first_decision }) => first_decision?.confidence)).toEqual([1, 2, 3, 4, 5]);
  expect(exported.trials.map(({ second_decision }) => second_decision?.confidence)).toEqual(Array(5).fill(7));
  expect(exported.trials.map(({ feedback }) => feedback?.helpfulness)).toEqual([null, 5, 5, 5, null]);
  expect(exported.trials[2].feedback?.free_text).toBe('Testfeedback zu Stufe 4');
  expect(exported.trials.map(({ presentation }) => presentation?.explanation?.id ?? null)).toEqual([
    null, null, 'data-demo-03', 'general-fake', null,
  ]);
  for (const [index, kind, prompt] of [[2, 'data_based', 'data-based.de.v1'], [3, 'general', 'general.de.v1']] as const) {
    const receipt = exported.trials[index].presentation!.explanation!;
    expect(receipt).toMatchObject({
      kind, prompt_version: prompt, model: 'qwen3.5:4b', status: 'ready',
      release: 'demo-explanations-v1', data_version: exported.trials[index].data_version,
    });
    expect(receipt.record_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(receipt).not.toHaveProperty('draft');
  }
  const lastFirst = Date.parse(exported.trials[4].first_decision!.submitted_at);
  for (const trial of exported.trials) {
    expect(Date.parse(trial.presentation!.available_at)).toBeGreaterThanOrEqual(lastFirst);
    expect(Date.parse(trial.second_decision!.submitted_at)).toBeGreaterThanOrEqual(Date.parse(trial.presentation!.available_at));
    expect(Date.parse(trial.feedback!.submitted_at)).toBeGreaterThanOrEqual(Date.parse(trial.second_decision!.submitted_at));
    expect(trial.data_version.version).toBe('1.0.0');
  }
  expect(requested.filter((path) => path.startsWith('/study/recommendations/'))).toEqual([
    '/study/recommendations/demo-02.json', '/study/recommendations/demo-04.json',
  ]);
  expect(requested.filter((path) => /\/scenarios\/demo-\d\d\.json$/.test(path))).toEqual(['/scenarios/demo-03.json']);
  expect(requested.filter((path) => path.startsWith('/study/explanations/'))).toEqual([
    '/study/explanations/data-demo-03.json', '/study/explanations/general-fake.json',
  ]);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Demo abgeschlossen' })).toBeVisible();
  const repeatedDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Antworten als JSON herunterladen' }).click();
  const repeatedPath = await (await repeatedDownload).path();
  expect(await readFile(repeatedPath!, 'utf8')).toBe(text);
});

test('withholds absent or modified explanations and restores the same text after retry and reload', async ({ page }) => {
  const path = '**/study/explanations/data-demo-01.json';
  await page.route(path, (route) => route.fulfill({ status: 404 }));
  await open(page, 'DEMO-16');
  await allFirst(page);
  const error = 'Die freigegebene Erklärung konnte nicht geladen oder verifiziert werden.';
  await expect(page.getByRole('alert')).toHaveText(error);
  await expect(page.locator('.study-explanation')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Zweiturteil' })).toHaveCount(0);
  expect((await studyState(page)).trials[0].presentation).toBeNull();

  await page.unroute(path);
  await page.route(path, async (route) => {
    const response = await route.fetch();
    const record = await response.json();
    record.draft.interpretation += ' Eine unzulässige nachträgliche Änderung.';
    await route.fulfill({ json: record });
  });
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await expect(page.getByRole('alert')).toHaveText(error);
  expect((await studyState(page)).trials[0].presentation).toBeNull();
  await page.unroute(path);
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  const explanation = page.locator('.study-explanation');
  await expect(explanation).toContainText('Vorab erzeugt');
  const text = await explanation.innerText();
  const provenance = (await studyState(page)).trials[0].presentation;
  await page.reload();
  await expect(explanation).toHaveText(text, { useInnerText: true });
  expect((await studyState(page)).trials[0].presentation).toEqual(provenance);
});

test('reload preserves the baseline and a changed recommendation cannot replace a recorded one', async ({ page }) => {
  await open(page);
  await expect.poll(() => page.locator('video').evaluate((video) => (video as HTMLVideoElement).duration)).toBe(8);
  await choose(page, 'Echt', '2');
  await page.getByRole('button', { name: 'Ersturteil speichern' }).click();
  await expect(page.locator('[data-phase="first"][data-scenario="demo-02"]')).toBeVisible();
  const saved = await studyState(page);
  await page.reload();
  await expect(page.locator('[data-phase="first"][data-scenario="demo-02"]')).toBeVisible();
  expect(await studyState(page)).toEqual(saved);
  await allFirst(page, 1);
  await expect(page.getByRole('heading', { name: 'Durchgang ohne KI-Hinweis' })).toBeVisible();
  await finishTrial(page, 1);
  await expect(page.getByRole('region', { name: 'KI-Empfehlung' })).toContainText('Manipuliert');
  const supportSaved = await studyState(page);
  await page.route('**/study/recommendations/demo-02.json', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ json: { ...await response.json(), label: 'real' } });
  });
  await page.reload();
  await expect(page.getByText('Die geladene Unterstützung hat sich seit der letzten Anzeige geändert.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'KI-Empfehlung' })).toHaveCount(0);
  expect(await studyState(page)).toEqual(supportSaved);
  await page.unroute('**/study/recommendations/demo-02.json');
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await expect(page.getByRole('region', { name: 'KI-Empfehlung' })).toContainText('Manipuliert');
  expect(await studyState(page)).toEqual(supportSaved);
});

test('validates input on mobile, supports the keyboard and handles a storage failure', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((storageKey) => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === storageKey && JSON.parse(value).trials[0].first_decision) throw new DOMException('Demo test');
      return write.call(this, name, value);
    };
  }, key);
  await open(page);
  await page.getByRole('button', { name: 'Ersturteil speichern' }).press('Enter');
  await expect(page.getByRole('alert')).toContainText('Bitte wähle ein Urteil');
  await page.getByRole('radio', { name: 'Echt' }).press('Space');
  const scale = page.getByRole('group', { name: 'Wie sicher bist du dir?' });
  await scale.getByRole('radio', { name: '1' }).press('ArrowRight');
  await expect(scale.getByRole('radio', { name: '2' })).toBeChecked();
  await page.getByRole('button', { name: 'Ersturteil speichern' }).press('Enter');
  await expect(page.getByRole('alert')).toContainText('konnten nicht lokal gespeichert werden');
  await expect(page.locator('[data-phase="first"][data-scenario="demo-01"]')).toBeVisible();
  expect((await studyState(page)).trials[0].first_decision).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('a stale tab does not overwrite the saved decision from another tab', async ({ page, context }) => {
  await open(page);
  const stale = await context.newPage();
  await stale.goto('/?view=study');
  await expect(stale.locator('[data-phase="first"][data-scenario="demo-01"]')).toBeVisible();
  await choose(page, 'Echt', '3');
  await page.getByRole('button', { name: 'Ersturteil speichern' }).click();
  await expect(page.locator('[data-scenario="demo-02"]')).toBeVisible();
  await choose(stale, 'Manipuliert', '7');
  await stale.getByRole('button', { name: 'Ersturteil speichern' }).click();
  await expect(stale.getByRole('alert')).toContainText('in einem anderen Tab geändert');
  expect((await studyState(page)).trials[0].first_decision).toMatchObject({ label: 'real', confidence: 3 });
});

test('a malformed save reports the issue and requires confirmation to remove it', async ({ page }) => {
  await open(page);
  await page.evaluate((storageKey) => {
    const stored = JSON.parse(localStorage.getItem(storageKey)!);
    delete stored.trials[0].data_version;
    localStorage.setItem(storageKey, JSON.stringify(stored));
  }, key);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Lokale Sitzung kann nicht geöffnet werden' })).toBeVisible();
  await page.getByRole('button', { name: 'Lokale Sitzung entfernen' }).click();
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).not.toBeNull();
  await page.getByRole('button', { name: 'Entfernen und neu starten' }).click();
  await expect(page.getByRole('heading', { name: 'Willkommen zur Videostudie' })).toBeVisible();
  expect(await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)).toBeNull();
});

test('the 20 assigned codes balance scenario, position and support levels', () => {
  const data_version = { schema: '1', dataset: 'test', version: '1', generator: 'test', generator_version: '1', seed: 1 };
  const stimuli = ids.map((scenario_id) => ({ scenario_id, video_id: 'test-video', data_version }));
  const cells = new Map<string, number>();
  const count = (id: string) => cells.set(id, (cells.get(id) ?? 0) + 1);
  for (let code = 1; code <= 20; code += 1) {
    const { slot, trials } = allocate(`DEMO-${String(code).padStart(2, '0')}`, stimuli);
    expect(slot).toBe(code - 1);
    expect(new Set(trials.map(({ assigned_condition }) => assigned_condition)).size).toBe(4);
    for (const trial of trials) {
      count(`${trial.scenario_id}/${trial.order}/${trial.assigned_condition}`);
    }
  }
  expect(cells.size).toBe(100);
  expect([...cells.values()]).toEqual(Array(100).fill(1));
});
