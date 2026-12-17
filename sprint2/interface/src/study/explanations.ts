import lock from './explanation-lock.json';
import { canonicalJson, checkRecord, explanationId, renderExplanation, sha256 } from './explanation-contract';
import type { ExplanationReceipt, ExplanationRecord, ExplanationRequest } from './explanation-contract';

export type Explanation = { receipt: ExplanationReceipt; paragraphs: string[] };
export type ExplanationProvider = (request: ExplanationRequest, signal: AbortSignal) => Promise<Explanation>;

export const frozenExplanation: ExplanationProvider = async (request, signal) => {
  const id = explanationId(request);
  const hashes: Record<string, string> = lock.records;
  const expected = Object.hasOwn(hashes, id) ? hashes[id] : undefined;
  if (!expected) throw new Error('Für diesen Durchgang liegt keine freigegebene Erklärung vor.');

  try {
    const url = new URL(`./study/explanations/${id}.json`, document.baseURI);
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('Datei fehlt.');
    const record = await response.json() as ExplanationRecord;
    const digest = await sha256(canonicalJson(record));
    if (digest !== expected) throw new Error('Prüfsumme weicht von freigegebener Fassung ab.');
    await checkRecord(request, record, lock.release);
    signal.throwIfAborted();
    const { draft, ...metadata } = record;
    return {
      receipt: { ...metadata, kind: request.kind, status: 'ready', record_sha256: digest },
      paragraphs: renderExplanation(request, draft),
    };
  } catch {
    signal.throwIfAborted();
    throw new Error('Die freigegebene Erklärung konnte nicht geladen oder verifiziert werden.');
  }
};
