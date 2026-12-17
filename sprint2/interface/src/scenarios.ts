import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import files from './scenario-files.json';

export const modalities = ['audio', 'video'] as const;
export const modalityNames = { audio: 'Ton', video: 'Bild' } as const;
export type Modality = typeof modalities[number];
export type Label = 'real' | 'fake';
export type Category = 'none' | 'audio_only' | 'video_only' | 'both' | 'unobserved';
export const categoryNames: Record<Category, string> = {
  none: 'Keine Auffälligkeit', audio_only: 'Nur Ton', video_only: 'Nur Bild',
  both: 'Ton und Bild', unobserved: 'Keine Werte',
};

export interface Step {
  model_step_index: number;
  timing: { source_step_index: number; frame_index: number | null; start_ms: number; end_ms: number } | null;
  logits: [number, number];
  fake_score: number | null;
}

interface Stream { valid_mask: boolean[]; steps: Step[] }
interface Prediction { label: Label; logits: [number, number]; fake_score: number }
export interface Interval {
  start_ms: number;
  end_ms: number;
  available_modalities: Modality[];
  category: Category;
}

export interface Clip {
  schema_version: '1.0.0';
  scenario_id: string;
  video: { id: string; file_ref: string; duration_ms: number };
  provenance: {
    kind: 'simulated_study' | 'technical_test';
    logit_source: 'simulation' | 'mrdf_ce_random_weights';
    dataset: { id: string; version: string };
    generator: { name: string; version: string; seed: number };
  };
  clip_predictions: Record<Modality | 'multimodal', Prediction>;
  modalities: Record<Modality, Stream>;
  timebase: { kind: 'demo_cfr_grid_v1' | 'explicit_timestamps_v1' };
  anomaly: { threshold: number; summary: Category; has_simultaneous_anomaly: boolean; intervals: Interval[] };
}

export const scenarios = files.map((file, index) => ({
  file, id: file.replace(/\.json$/, ''), label: `Szenario ${index + 1}`,
}));

export type Scenario = typeof scenarios[number];
export interface LoadedScenario { clip: Clip; mediaUrl: string }

const dataFolder = new URL('./scenarios/', document.baseURI);
export function resolveMedia(media: string) { return new URL(media, dataFolder).href; }
let validatorPromise: Promise<ValidateFunction<Clip>> | undefined;

async function readJson(url: URL, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Datei konnte nicht geladen werden (${response.status}).`);
  return response.json();
}

function getValidator() {
  validatorPromise ??= readJson(new URL('clip.schema.json', dataFolder))
    .then((schema) => new Ajv2020({ strictTypes: false }).compile<Clip>(schema as object))
    .catch((error: unknown) => {
      validatorPromise = undefined;
      throw error;
    });
  return validatorPromise;
}

export async function loadScenario(scenario: Scenario, signal: AbortSignal): Promise<LoadedScenario> {
  const url = new URL(scenario.file, dataFolder);
  const [validate, clip] = await Promise.all([getValidator(), readJson(url, signal)]);
  if (!validate(clip) || clip.scenario_id !== scenario.id) {
    throw new Error('Das Szenario entspricht nicht dem erwarteten Datenformat.');
  }
  if (!/^media\/[a-z\d-]+\.mp4$/.test(clip.video.file_ref)) {
    throw new Error('Die Videoreferenz des Szenarios ist ungültig.');
  }
  return { clip, mediaUrl: new URL(clip.video.file_ref, url).href };
}

export function sourceLabel(kind: Clip['provenance']['kind']) {
  return kind === 'simulated_study' ? 'Simulierte Studiendaten' : 'CPU-Test · Zufallsgewichte';
}

export function labelText(label: Label) { return label === 'fake' ? 'Manipuliert' : 'Echt'; }
