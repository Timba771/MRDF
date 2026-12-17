import { readFile } from 'node:fs/promises';
import lock from '../src/study/explanation-lock.json' with { type: 'json' };
import {
  canonicalJson, checkRecord, clipDataVersion, dataRequest, explanationId, generalRequest, sha256,
} from '../src/study/explanation-contract';
import type { ExplanationRecord } from '../src/study/explanation-contract';
import type { Clip } from '../src/scenarios';

export async function prepareExplanations(clips: Clip[]) {
  const records = JSON.parse(await readFile(new URL('../explanation-authoring/releases/demo-v1.json', import.meta.url), 'utf8')) as ExplanationRecord[];
  const approved: Record<string, string> = lock.records;
  const byId = new Map(records.map((record) => [record.id, record]));
  const staged = new Map<string, ExplanationRecord>();
  const prompts = new Map<string, string>();

  for (const clip of clips) {
    const version = clipDataVersion(clip);
    for (const request of [generalRequest(clip.clip_predictions.multimodal.label), dataRequest(clip, version)]) {
      const id = explanationId(request);
      const record = byId.get(id);
      if (!record || canonicalJson(record.data_version) !== canonicalJson(version)) {
        throw new Error(`Keine freigegebene Erklärung für diese Stimulusversion: ${id}`);
      }
      if (staged.has(id)) continue;
      await checkRecord(request, record, lock.release);
      if (!prompts.has(record.prompt_version)) {
        const prompt = await readFile(new URL(`../explanation-authoring/prompts/${record.prompt_version}.md`, import.meta.url), 'utf8');
        prompts.set(record.prompt_version, await sha256(prompt));
      }
      if (record.prompt_sha256 !== prompts.get(record.prompt_version) ||
          approved[id] !== await sha256(canonicalJson(record))) {
        throw new Error(`Die Prüfsumme der freigegebenen Erklärung oder des Prompts stimmt nicht: ${id}`);
      }
      staged.set(id, record);
    }
  }
  if (staged.size !== records.length || staged.size !== Object.keys(approved).length) {
    throw new Error('Das Erklärungspaket enthält doppelte oder nicht verwendete Einträge.');
  }
  return staged;
}
