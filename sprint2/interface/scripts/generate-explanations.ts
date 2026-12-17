import { readFile, writeFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020.js';
import files from '../src/scenario-files.json' with { type: 'json' };
import {
  canonicalJson, checkRecord, clipDataVersion, dataRequest, draftSchema, explanationId, generalRequest, modelInput, promptVersions, sha256,
} from '../src/study/explanation-contract';
import type { ExplanationDraft, ExplanationRecord, ExplanationRequest } from '../src/study/explanation-contract';
import type { Clip } from '../src/scenarios';
import type { DataVersion } from '../src/study/protocol';

const endpoint = 'http://127.0.0.1:11434';
const model = 'qwen3.5:4b';
const expectedDigest = '7f3251fa6878a78a606bcb3c074283306e5ad2ea411a7774a9dd98a4bc7f2d13';
const release = 'demo-explanations-v1';
const output = process.argv[2];
if (!output || process.argv.length !== 3) throw new Error('Aufruf: npm run explanations:generate -- /Pfad/zum/Entwurf.json');

const read = (url: URL) => readFile(url, 'utf8');
const source = new URL('../../visualization/', import.meta.url);
const ajv = new Ajv2020({ strictTypes: false });
const validateClip = ajv.compile<Clip>(JSON.parse(await read(new URL('clip.schema.json', source))));

async function local(path: string, body?: object): Promise<unknown> {
  const response = await fetch(endpoint + path, {
    redirect: 'error', signal: AbortSignal.timeout(180_000),
    ...(body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    } : {}),
  });
  if (!response.ok) throw new Error(`Ollama-Anfrage an ${path} fehlgeschlagen (HTTP ${response.status}).`);
  return response.json();
}

const cases = new Map<string, { request: ExplanationRequest; version: DataVersion }>();
for (const filename of files) {
  if (!/^demo-\d\d\.json$/.test(filename)) throw new Error('Unerwarteter Stimulusname.');
  const clip: unknown = JSON.parse(await read(new URL(`examples/public/${filename}`, source)));
  if (!validateClip(clip) || clip.provenance.kind !== 'simulated_study' || filename !== `${clip.scenario_id}.json`) {
    throw new Error(`Ungültiger öffentlicher Stimulus: ${filename}`);
  }
  const version = clipDataVersion(clip);
  for (const request of [generalRequest(clip.clip_predictions.multimodal.label), dataRequest(clip, version)]) {
    const id = explanationId(request);
    const existing = cases.get(id);
    if (existing && canonicalJson(existing.version) !== canonicalJson(version)) throw new Error(`Uneinheitliche Datenversion für ${id}.`);
    cases.set(id, { request, version });
  }
}

const tags = await local('/api/tags') as { models: Array<{ name: string; digest: string }> };
const download = tags.models.find(({ name }) => name === model);
if (download?.digest !== expectedDigest) throw new Error(`Das erwartete lokale Modell ${model} mit dem gepinnten Digest fehlt.`);
const runtime = await local('/api/version') as { version: string };
if (typeof runtime.version !== 'string' || !runtime.version) throw new Error('Ollama-Version fehlt.');

const records = [];
for (const [id, { request, version }] of cases) {
  const prompt = await read(new URL(`../explanation-authoring/prompts/${promptVersions[request.kind]}.md`, import.meta.url));
  const schema = draftSchema(request);
  const validate = ajv.compile<ExplanationDraft>(schema);
  const input = modelInput(request);
  const partial = {
    id, release, data_version: version, request_sha256: await sha256(canonicalJson(input)),
    prompt_version: promptVersions[request.kind], prompt_sha256: await sha256(prompt),
    model, model_digest: expectedDigest, runtime_version: runtime.version,
  };
  let record: ExplanationRecord | undefined;
  let failure: unknown;
  for (const seed of [2602, 2603, 2604]) {
    try {
      const answer = await local('/api/chat', {
        model, stream: false, think: false, format: schema,
        messages: [{ role: 'system', content: prompt }, { role: 'user', content: JSON.stringify(input) }],
        options: { seed, temperature: 0.2, repeat_penalty: 1.12, num_ctx: 8192, num_predict: 360 },
      }) as { model: string; created_at: string; done_reason?: string; done: boolean; message?: { content?: string } };
      if (answer.model !== model || !answer.done || answer.done_reason === 'length' || !answer.message?.content) {
        throw new Error('Ollama hat keine vollständige Antwort des erwarteten Modells geliefert.');
      }
      const draft: unknown = JSON.parse(answer.message.content);
      if (!validate(draft)) throw new Error(ajv.errorsText(validate.errors));
      record = { ...partial, generation_seed: seed, generated_at: answer.created_at, draft };
      await checkRecord(request, record, release);
      console.log(`${id} mit Seed ${seed} validiert.`);
      break;
    } catch (error) {
      record = undefined;
      failure = error;
      console.warn(`${id}, Seed ${seed}: ${error instanceof Error ? error.message : 'unbekannter Fehler'}`);
    }
  }
  if (!record) throw new Error(`Kein geprüfter Entwurf für ${id}.`, { cause: failure });
  records.push(record);
}

await writeFile(output, JSON.stringify(records, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
console.log(`Erstellt: ${output}. Die Entwürfe müssen vor der Freigabe inhaltlich geprüft werden.`);
