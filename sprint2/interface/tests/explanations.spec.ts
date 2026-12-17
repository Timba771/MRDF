import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { prepareExplanations } from '../scripts/prepare-explanations';
import {
  checkRecord, clipDataVersion, dataRequest, generalRequest, modelInput, renderExplanation, validateDraft,
} from '../src/study/explanation-contract';
import type { ExplanationDraft } from '../src/study/explanation-contract';
import type { Clip } from '../src/scenarios';

const source = new URL('../../visualization/examples/public/', import.meta.url);
const examples = ['demo-01', 'demo-02', 'demo-03', 'demo-04', 'demo-05'];

async function fixtures() {
  return Promise.all(examples.map(async (id) => JSON.parse(await readFile(new URL(`${id}.json`, source), 'utf8')) as Clip));
}

test('the frozen release renders all five cases, including no flag, one modality, overlap and disjoint intervals', async () => {
  const clips = await fixtures();
  const release = await prepareExplanations(clips);
  expect(release.size).toBe(7);
  const expected = [
    ['kein Abschnitt'], ['2 bis 4,6 s (nur Ton)'], ['3 bis 3,8 s (nur Bild)'],
    ['3 bis 4,6 s (Ton und Bild gleichzeitig)'], ['1,4 bis 2,8 s (nur Ton)', '3,6 bis 5 s (nur Bild)'],
  ];
  for (const [index, clip] of clips.entries()) {
    const input = dataRequest(clip, clipDataVersion(clip));
    const draft = release.get(`data-${clip.scenario_id}`)!.draft;
    const text = renderExplanation(input, draft);
    expect(renderExplanation(input, draft)).toEqual(text);
    for (const detail of expected[index]) expect(text.join(' ')).toContain(detail);
    expect(text.at(-1)).toContain('kalibrierte Wahrscheinlichkeiten');
  }
});

test('generation inputs isolate the general explanation and the technical payload preserves only valid public evidence', async () => {
  const [, , clip] = await fixtures();
  const common = modelInput(generalRequest(clip.clip_predictions.multimodal.label));
  expect(Object.keys(common).sort()).toEqual(['kind', 'origin', 'recommendation', 'source']);
  const specific = dataRequest(clip, clipDataVersion(clip));
  expect(specific.clip_results).toEqual({ audio: 'real', video: 'real', multimodal: 'real' });
  expect(specific.threshold).toBe(0.7);
  expect(specific.intervals).toMatchObject([{ id: 'i1', start_ms: 3000, end_ms: 3800, category: 'video_only' }]);
  for (const signal of Object.values(specific.signals)) {
    expect(signal.valid_mask).toHaveLength(28);
    expect(signal.points).toHaveLength(signal.valid_mask.filter(Boolean).length);
    for (const point of signal.points) {
      expect(signal.valid_mask[Number(point.id.split('-').at(-1))]).toBe(true);
      expect(point.fake_score).toBeGreaterThanOrEqual(0);
      expect(point.fake_score).toBeLessThanOrEqual(1);
    }
  }
  expect(JSON.stringify({ common, technical: modelInput(specific) })).not.toMatch(/reference_labels|ground_truth|shown_ai_label|recommendation_correct|participant_id|first_decision|second_decision/);
});

test('claim validation rejects wrong labels, unsupported or omitted intervals, free evidence, and data revision drift', async () => {
  const clips = await fixtures();
  const disjoint = clips[4];
  const input = dataRequest(disjoint, clipDataVersion(disjoint));
  const release = await prepareExplanations(clips);
  const record = release.get('data-demo-05')!;
  expect(record.draft.kind).toBe('data_based');
  if (record.draft.kind !== 'data_based') throw new Error('Datenbasierte Test-Erklärung fehlt.');
  const draft = record.draft;
  expect(() => validateDraft(input, { ...draft, reported_labels: { ...draft.reported_labels, audio: 'fake' } })).toThrow(/Clipklassifikationen/);
  expect(() => validateDraft(input, { ...draft, intervals: ['i99'] })).toThrow(/Intervall/);
  expect(() => validateDraft(input, { ...draft, intervals: ['i1'] })).toThrow(/Auffälligkeitsart/);
  expect(() => validateDraft(input, { ...draft, interpretation: 'Die Manipulation ist zu 99 Prozent sicher und an Artefakten zu erkennen.' })).toThrow(/freie Faktenangaben/);
  expect(() => validateDraft(input, { ...draft, interpretation: 'Die kürzere Dauer erklärt das Gesamturteil. Die Hinweise gelten als Nachweis.' })).toThrow(/geprüfte Einordnung/);
  expect(() => validateDraft(input, { ...draft, new_category: 'hybrid' } as ExplanationDraft)).toThrow();
  const changed = { ...input, threshold: 0.8 };
  await expect(checkRecord(changed, record, record.release)).rejects.toThrow(/Daten- oder Promptversion/);

  const general = generalRequest('real');
  const generic = release.get('general-real')!.draft;
  expect(generic.kind).toBe('general');
  expect(() => validateDraft(general, { ...generic, interpretation: 'Das Tonsignal überschreitet die Schwelle und erklärt deshalb das Gesamturteil.' })).toThrow(/clipspezifische/);
});
