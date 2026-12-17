import type { Clip, Label, Modality } from '../scenarios';
import { flaggedIntervals, formatScore, formatSeconds, splitPoints } from '../timeline';
import type { DataVersion, ExplanationKind } from './protocol';

export const promptVersions = { general: 'general.de.v1', data_based: 'data-based.de.v1' } as const;
export const labelOrigin = 'Simulierte binäre Clip-Empfehlung in der Form des separaten multimodalen MRDF-CE-Ausgangs m_logits.';

export interface GeneralRequest {
  kind: 'general';
  recommendation: Label;
  source: 'simulated_study';
  origin: typeof labelOrigin;
}

type SignalEvidence = Record<Modality, {
  origin: 'audio_classifier' | 'video_classifier';
  valid_mask: boolean[];
  points: { id: string; start_ms: number; end_ms: number; fake_score: number }[];
}>;

type ClipResults = Record<'audio' | 'video' | 'multimodal', Label>;

export interface DataRequest extends Omit<GeneralRequest, 'kind'> {
  kind: 'data_based';
  scenario_id: string;
  data_version: DataVersion;
  timebase: Clip['timebase']['kind'];
  threshold: number;
  clip_results: ClipResults;
  signals: SignalEvidence;
  intervals: Array<ReturnType<typeof flaggedIntervals>[number] & { id: string }>;
  comparison: { clip_relation: 'all_agree' | 'aux_agree_against_total' | 'one_aux_agrees'; timeline_pattern: 'none' | 'audio_only' | 'video_only' | 'overlap' | 'disjoint' };
  limits: readonly string[];
}

export type ExplanationRequest = GeneralRequest | DataRequest;
export type ExplanationDraft =
  | { kind: 'general'; reported_label: Label; interpretation: string }
  | { kind: 'data_based'; reported_labels: ClipResults; intervals: string[]; interpretation: string };

export interface ExplanationRecord {
  id: string;
  release: string;
  data_version: DataVersion;
  request_sha256: string;
  prompt_version: typeof promptVersions[ExplanationKind];
  prompt_sha256: string;
  model: string;
  model_digest: string;
  runtime_version: string;
  generation_seed: number;
  generated_at: string;
  draft: ExplanationDraft;
}

export type ExplanationReceipt = Omit<ExplanationRecord, 'draft'> & {
  kind: ExplanationKind;
  status: 'ready';
  record_sha256: string;
};

export function generalRequest(recommendation: Label): GeneralRequest {
  return { kind: 'general', recommendation, source: 'simulated_study', origin: labelOrigin };
}

export function clipDataVersion(clip: Clip): DataVersion {
  const { dataset, generator } = clip.provenance;
  return { schema: clip.schema_version, dataset: dataset.id, version: dataset.version,
    generator: generator.name, generator_version: generator.version, seed: generator.seed };
}

export function dataRequest(clip: Clip, version: DataVersion): DataRequest {
  function signal(modality: Modality, origin: SignalEvidence[Modality]['origin']) {
    return {
      origin,
      valid_mask: clip.modalities[modality].valid_mask.slice(),
      points: splitPoints(clip, modality).flat().map(({ index, start, end, score }) => ({
        id: `${modality}-${index}`, start_ms: start, end_ms: end, fake_score: score,
      })),
    };
  }
  const intervals = flaggedIntervals(clip).map(({ start_ms, end_ms, available_modalities, category }, index) => ({
    id: `i${index + 1}`, start_ms, end_ms, available_modalities, category,
  }));
  const hasAudio = intervals.some(({ category }) => category === 'audio_only');
  const hasVideo = intervals.some(({ category }) => category === 'video_only');
  const { audio, video, multimodal } = clip.clip_predictions;
  return {
    ...generalRequest(clip.clip_predictions.multimodal.label), kind: 'data_based',
    scenario_id: clip.scenario_id, data_version: version,
    timebase: clip.timebase.kind, threshold: clip.anomaly.threshold,
    clip_results: { audio: audio.label, video: video.label, multimodal: multimodal.label },
    signals: { audio: signal('audio', 'audio_classifier'), video: signal('video', 'video_classifier') },
    intervals,
    comparison: {
      clip_relation: audio.label !== video.label ? 'one_aux_agrees' : audio.label === multimodal.label ? 'all_agree' : 'aux_agree_against_total',
      timeline_pattern: intervals.some(({ category }) => category === 'both') ? 'overlap' :
        hasAudio && hasVideo ? 'disjoint' : hasAudio ? 'audio_only' : hasVideo ? 'video_only' : 'none',
    },
    limits: [
      'Die Daten sind simuliert. Die Signale belegen keine Manipulation und keine Ursache des Gesamturteils.',
      'Das Gesamturteil stammt aus einem separaten Fusionspfad. Die Audio- und Video-Hilfsurteile gelten jeweils für den gesamten Clip.',
      'Die Zeitverläufe setzen dieselben Hilfsklassifikatoren pro gültigem Schritt ein. Die normierten Scores sind keine kalibrierten Wahrscheinlichkeiten.',
      'Die Zeiteinheit ist Millisekunden. Zeitangaben beziehen sich auf die dokumentierte Demo-Zeitbasis. Lücken sind fehlende Werte.',
      'Ein lokaler Ausschlag und ein Clip-Urteil beantworten Fragen auf unterschiedlichen Zeitebenen.',
    ],
  };
}

export function explanationId(request: ExplanationRequest) {
  return request.kind === 'general' ? `general-${request.recommendation}` : `data-${request.scenario_id}`;
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export async function sha256(value: string) {
  const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const labelSchema = { type: 'string', enum: ['real', 'fake'] } as const;
const interpretationSchema = {
  type: 'string', minLength: 45, maxLength: 300, pattern: '^[A-Za-zÄÖÜäöüß .,!?„“’\'()-]+[.!?]$',
} as const;

const interpretations: Record<DataRequest['comparison']['timeline_pattern'], readonly string[]> = {
  none: [
    'Ohne markierten Abschnitt gibt es keinen bevorzugten Zeitpunkt zum Nachsehen. Ein eigenes Urteil über den ganzen Clip bleibt sinnvoll.',
    'Du kannst den Clip insgesamt noch einmal ansehen. Fehlende Markierungen reichen allein für eine Entscheidung über den ganzen Clip nicht aus.',
  ],
  audio_only: [
    'Beim erneuten Ansehen kannst du dich zunächst auf den Ton konzentrieren. Das Signal in einem Abschnitt erklärt das Gesamturteil nicht.',
    'Der lokale Hinweis im Ton betrifft nur einen Teil des Clips. Behalte das getrennte Urteil über den ganzen Clip im Blick, wenn du die Stelle überprüfst.',
  ],
  video_only: [
    'Das Signal im markierten Abschnitt und das Urteil über den ganzen Clip betreffen unterschiedliche Zeitebenen. Nutze die Stelle zum Nachsehen und beurteile den Clip als Ganzes.',
    'Ein lokaler Hinweis im Bild und ein Urteil über den ganzen Clip können nebeneinanderstehen. Sieh dir die markierte Stelle an und prüfe anschließend deine eigene Einschätzung.',
  ],
  overlap: [
    'Durch die gemeinsame Markierung kannst du Ton und Bild an derselben Stelle vergleichen. Das zeitliche Zusammenfallen zeigt keine Ursache des Gesamturteils.',
    'Sieh dir den gemeinsam markierten Abschnitt mit Ton und Bild an. Die Überlappung hilft dir, den Zeitpunkt zu finden, an dem sich beide Signale prüfen lassen.',
  ],
  disjoint: [
    'Überprüfe die markierten Ton- und Bildstellen einzeln. Halte die zeitlichen Hinweise vom eigenständigen Gesamturteil getrennt.',
    'Vergleiche Ton und Bild jeweils an den markierten Stellen. Die getrennten Auffälligkeiten können das Gesamturteil allein weder bestätigen noch widerlegen.',
  ],
};

function interpretationOptions(request: DataRequest) {
  const options = interpretations[request.comparison.timeline_pattern];
  return request.comparison.timeline_pattern === 'disjoint' && request.comparison.clip_relation === 'aux_agree_against_total' ? [...options,
    'Die markierten Stellen lassen sich getrennt prüfen. Die Übereinstimmung der Einzelurteile gibt ihnen keinen Vorrang vor dem Ergebnis des gemeinsamen Pfads.'] : options;
}

export function modelInput(request: ExplanationRequest) {
  return request.kind === 'general' ? request : { ...request, allowed_interpretations: interpretationOptions(request) };
}

export function draftSchema(request: ExplanationRequest) {
  if (request.kind === 'general') return {
    type: 'object', additionalProperties: false, required: ['kind', 'reported_label', 'interpretation'],
    properties: { kind: { const: 'general' }, reported_label: labelSchema, interpretation: interpretationSchema },
  };
  return {
    type: 'object', additionalProperties: false, required: ['kind', 'reported_labels', 'intervals', 'interpretation'],
    properties: {
      kind: { const: 'data_based' }, interpretation: { ...interpretationSchema, enum: interpretationOptions(request) },
      reported_labels: {
        type: 'object', additionalProperties: false, required: ['audio', 'video', 'multimodal'],
        properties: { audio: labelSchema, video: labelSchema, multimodal: labelSchema },
      },
      intervals: {
        type: 'array', uniqueItems: true, minItems: request.intervals.length ? 1 : 0,
        maxItems: Math.min(request.intervals.length, 3),
        items: { type: 'string', ...(request.intervals.length ? { enum: request.intervals.map(({ id }) => id) } : {}) },
      },
    },
  };
}

function exactKeys(value: unknown, keys: string[]) {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

export function validateDraft(request: ExplanationRequest, draft: ExplanationDraft) {
  if (!draft || draft.kind !== request.kind) throw new Error('Erklärungstyp passt nicht zu den Daten.');
  const text = draft.interpretation;
  if (typeof text !== 'string' || text.trim() !== text || text.length < 45 || text.length > 300 ||
      !new RegExp(interpretationSchema.pattern, 'u').test(text) || /\b(echt|fake|real|manipuliert|gefälscht|fälschung|original)\b/iu.test(text) ||
      /\b(lippen\w*|artefakt\w*|pixel\w*|blink\w*|asynchron\w*)\b/iu.test(text)) {
    throw new Error('Der Interpretationstext enthält freie Faktenangaben oder hat ein ungültiges Format.');
  }

  if (request.kind === 'general') {
    if (draft.kind !== 'general' || !exactKeys(draft, ['kind', 'reported_label', 'interpretation']) ||
        draft.reported_label !== request.recommendation ||
        /\b(ton|bild|audio\w*|signal\w*|kurve\w*|diagramm\w*|schwelle\w*|intervall\w*|zeitfenster\w*|abschnitt\w*|score\w*)\b/iu.test(text)) {
      throw new Error('Allgemeine Erklärung enthält falsche oder clipspezifische Angaben.');
    }
    return;
  }

  if (draft.kind !== 'data_based' || !exactKeys(draft, ['kind', 'reported_labels', 'intervals', 'interpretation']) ||
      canonicalJson(draft.reported_labels) !== canonicalJson(request.clip_results)) {
    throw new Error('Clipklassifikationen der Erklärung stimmen nicht mit dem Szenario überein.');
  }
  if (!interpretationOptions(request).includes(text)) throw new Error('Für diese Signalbeziehung fehlt eine geprüfte Einordnung.');
  const selected = Array.isArray(draft.intervals) ? draft.intervals.map((id) => request.intervals.find((range) => range.id === id)) : [];
  if (!Array.isArray(draft.intervals) || selected.some((item) => !item) || new Set(draft.intervals).size !== selected.length ||
      selected.length > 3 || (!selected.length && request.intervals.length) ||
      request.intervals.some((interval) => !selected.some((item) => item?.category === interval.category))) {
    throw new Error('Die Erklärung enthält ein ungültiges Intervall oder lässt eine Auffälligkeitsart aus.');
  }
}

const label = (value: Label) => value === 'fake' ? 'Manipuliert' : 'Echt';
const categoryText = { audio_only: 'nur Ton', video_only: 'nur Bild', both: 'Ton und Bild gleichzeitig' } as const;

export function renderExplanation(request: ExplanationRequest, draft: ExplanationDraft): string[] {
  validateDraft(request, draft);
  const start = `Die simulierte KI-Empfehlung für den ganzen Clip lautet „${label(request.recommendation)}“.`;
  if (request.kind === 'general' || draft.kind === 'general') return [
    start, draft.interpretation, 'Die Empfehlung kann falsch sein. Die binäre Ausgabe allein sagt nichts darüber aus, wie verlässlich sie ist.',
  ];

  const { audio, video, multimodal } = request.clip_results;
  const agreement = audio === multimodal && video === multimodal ? 'Alle drei Clipurteile stimmen überein.' :
    audio === video ? 'Beide Einzelurteile weichen vom Gesamturteil ab.' :
      audio === multimodal ? 'Das Tonurteil stimmt mit dem Gesamturteil überein, das Bildurteil weicht ab.' :
        'Das Bildurteil stimmt mit dem Gesamturteil überein, das Tonurteil weicht ab.';
  const ranges = request.intervals.filter(({ id }) => draft.intervals.includes(id)).map(({ start_ms, end_ms, category }) =>
    `${formatSeconds(start_ms)} bis ${formatSeconds(end_ms)} s (${categoryText[category]})`);
  const listed = ranges.length > 1 ? `${ranges.slice(0, -1).join(', ')} und ${ranges.at(-1)}` : ranges[0];
  const threshold = formatScore(request.threshold);
  const temporal = ranges.length
    ? `Ab der Demo-Schwelle ${threshold} sind ${listed} markiert. Du kannst diese Stellen gezielt erneut ansehen.`
    : `Für gültige Schritte ist kein Abschnitt an der Schwelle ${threshold} als auffällig markiert.`;
  return [
    `${start} Für Ton lautet das Clipurteil „${label(audio)}“, für Bild „${label(video)}“. ${agreement}`,
    temporal,
    draft.interpretation,
    'Die Signale liegen auf der Demo-Zeitbasis. Sie geben weder kalibrierte Wahrscheinlichkeiten noch einen Manipulationsnachweis oder die Ursache des Gesamturteils an.',
  ];
}

export async function checkRecord(request: ExplanationRequest, record: ExplanationRecord, release: string) {
  const digest = /^[a-f0-9]{64}$/;
  const fields = ['id', 'release', 'data_version', 'request_sha256', 'prompt_version', 'prompt_sha256',
    'model', 'model_digest', 'runtime_version', 'generation_seed', 'generated_at', 'draft'];
  if (!exactKeys(record, fields) || record.id !== explanationId(request) || record.release !== release ||
      record.prompt_version !== promptVersions[request.kind] || !digest.test(record.prompt_sha256) ||
      !digest.test(record.model_digest) || typeof record.model !== 'string' || !record.model ||
      typeof record.runtime_version !== 'string' || !record.runtime_version || !Number.isInteger(record.generation_seed) ||
      !Number.isFinite(Date.parse(record.generated_at)) ||
      record.request_sha256 !== await sha256(canonicalJson(modelInput(request)))) {
    throw new Error('Die freigegebene Erklärung passt nicht zur Daten- oder Promptversion.');
  }
  validateDraft(request, record.draft);
}
