import { loadScenario, resolveMedia, scenarios } from '../scenarios';
import type { Clip, Label, LoadedScenario } from '../scenarios';
import { clipDataVersion, dataRequest, generalRequest } from './explanation-contract';
import { frozenExplanation } from './explanations';
import type { Explanation, ExplanationProvider } from './explanations';
import { isDataVersion, isLabel, sameDataVersion, sameIdentity } from './protocol';
import type { Identity, Stimulus, SupportExposure, Trial } from './protocol';

type VisibleSupport =
  | { kind: 'control' }
  | { kind: 'binary'; label: Label }
  | { kind: 'general'; label: Label; explanation: Explanation }
  | { kind: 'data_based'; label: Label; explanation: Explanation; visualizations: LoadedScenario };

export type Support = VisibleSupport;

const studyFolder = new URL('./study/', document.baseURI);
const mediaPattern = /^media\/[a-z\d-]+\.mp4$/;

async function readJson(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(new URL(path, studyFolder), { signal });
  if (!response.ok) throw new Error('Daten konnten nicht geladen werden.');
  return response.json();
}

function validStimulus(stimulus: Stimulus) {
  return stimulus && typeof stimulus.video_id === 'string' && stimulus.video_id.length > 0 &&
    typeof stimulus.media === 'string' && mediaPattern.test(stimulus.media) &&
    Number.isInteger(stimulus.duration_ms) && stimulus.duration_ms > 0 && isDataVersion(stimulus.data_version);
}

export async function loadStimuli(signal: AbortSignal): Promise<Stimulus[]> {
  const catalog = await readJson('stimuli.json', signal) as { version: string; stimuli: Stimulus[] };
  if (catalog?.version !== '1.0.0' || !Array.isArray(catalog.stimuli) || catalog.stimuli.length !== scenarios.length ||
      !catalog.stimuli.every((entry, index) => validStimulus(entry) && entry.scenario_id === scenarios[index].id)) {
    throw new Error('Der Stimulusplan hat ein unerwartetes Format.');
  }
  return catalog.stimuli;
}

export function stimulusUrl(stimulus: Stimulus) { return resolveMedia(stimulus.media); }

function clipIdentity(clip: Clip): Identity {
  return { scenario_id: clip.scenario_id, video_id: clip.video.id, data_version: clipDataVersion(clip) };
}

export async function loadSupport(trial: Trial, stimulus: Stimulus, signal: AbortSignal,
                                  explain: ExplanationProvider = frozenExplanation): Promise<Support> {
  if (trial.assigned_condition === 1) return { kind: 'control' };
  const scenario = scenarios.find(({ id }) => id === trial.scenario_id);
  if (!scenario) throw new Error('Für diesen Durchgang fehlt das passende Szenario.');

  if (trial.assigned_condition === 4) {
    const data = await loadScenario(scenario, signal);
    const { clip, mediaUrl } = data;
    if (clip.provenance.kind !== 'simulated_study' || !sameIdentity(trial, clipIdentity(clip)) ||
        mediaUrl !== stimulusUrl(stimulus) || clip.video.duration_ms !== stimulus.duration_ms) {
      throw new Error('Die Visualisierungsdaten gehören nicht zum vorgesehenen Durchgang.');
    }
    const explanation = await explain(dataRequest(clip, trial.data_version), signal);
    if (explanation.receipt.kind !== 'data_based' || !sameDataVersion(explanation.receipt.data_version, trial.data_version)) {
      throw new Error('Die Daten-Erklärung gehört zu einer anderen Version des Durchgangs.');
    }
    return { kind: 'data_based', label: clip.clip_predictions.multimodal.label, explanation, visualizations: data };
  }

  const item = await readJson(`recommendations/${scenario.file}`, signal) as Identity & { source: string; label: unknown };
  if (item?.source !== 'simulated_study' || !isLabel(item.label) || !sameIdentity(trial, item)) {
    throw new Error('Die Empfehlung gehört nicht zum vorgesehenen Durchgang.');
  }
  if (trial.assigned_condition === 2) return { kind: 'binary', label: item.label };
  const explanation = await explain(generalRequest(item.label), signal);
  if (explanation.receipt.kind !== 'general' || !sameDataVersion(explanation.receipt.data_version, trial.data_version)) {
    throw new Error('Die allgemeine Erklärung gehört zu einer anderen Version des Durchgangs.');
  }
  return { kind: 'general', label: item.label, explanation };
}

export function exposure(support: Support): SupportExposure {
  return {
    displayed_recommendation: support.kind === 'control' ? null : { label: support.label, source: 'simulated_study' },
    explanation: 'explanation' in support ? support.explanation.receipt : null,
  };
}
