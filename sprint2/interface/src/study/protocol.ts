import packageInfo from '../../package.json' with { type: 'json' };
import type { Label } from '../scenarios';
import type { ExplanationReceipt } from './explanation-contract';

export const storageKey = 'mrdf-study-demo-v1';
const schemaVersion = '1.1.0';
const interfaceVersion = packageInfo.version;
const allocationVersion = 'phase-blocked-20-v1';
const codePattern = /^[A-Z0-9][A-Z0-9-]{2,23}$/;
export const participantCode = (value: string) => value.trim().toUpperCase();
export const isParticipantCode = (value: unknown): value is string => typeof value === 'string' && codePattern.test(value);
export const isLabel = (value: unknown): value is Label => value === 'real' || value === 'fake';
export const isRating = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 7;
const iso = () => new Date().toISOString();

export interface DataVersion {
  schema: string;
  dataset: string;
  version: string;
  generator: string;
  generator_version: string;
  seed: number;
}

export interface Identity { scenario_id: string; video_id: string; data_version: DataVersion }
const versionFields: (keyof DataVersion)[] = ['schema', 'dataset', 'version', 'generator', 'generator_version', 'seed'];

export function isDataVersion(value: DataVersion | undefined) {
  return Boolean(value && versionFields.every((name) => name === 'seed' ? Number.isInteger(value.seed) :
    typeof value[name] === 'string' && value[name].length > 0));
}

export interface Stimulus extends Identity { media: string; duration_ms: number }
export type Condition = 1 | 2 | 3 | 4;
export type ExplanationKind = 'general' | 'data_based';
export interface Answer { label: Label; confidence: number }
interface Decision extends Answer { submitted_at: string }
export interface Feedback { helpfulness: number | null; understandability: number | null; free_text: string }
interface Presentation {
  available_at: string;
  displayed_recommendation: { label: Label; source: 'simulated_study' } | null;
  explanation: ExplanationReceipt | null;
}
export type SupportExposure = Omit<Presentation, 'available_at'>;

export interface Trial extends Identity {
  order: number;
  assigned_condition: Condition;
  first_screen_at: string | null;
  first_decision: Decision | null;
  second_screen_at: string | null;
  presentation: Presentation | null;
  second_decision: Decision | null;
  feedback: (Feedback & { submitted_at: string }) | null;
}

export interface StudySession {
  schema_version: string;
  interface_version: string;
  mode: 'demo_simulated';
  session_id: string;
  participant_id: string;
  allocation: { version: string; slot: number };
  started_at: string;
  completed_at: string | null;
  trials: Trial[];
}

const conditionOrders: Condition[][] = [[1, 2, 4, 3], [2, 3, 1, 4], [3, 4, 2, 1], [4, 1, 3, 2]];

function allocationSlot(code: string) {
  const assigned = /^DEMO-(0[1-9]|1\d|20)$/.exec(code);
  if (assigned) return Number(assigned[1]) - 1;
  return Array.from(code).reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0, 0) % 20;
}

export function allocate(code: string, stimuli: Identity[]) {
  if (!isParticipantCode(code) || stimuli.length !== 5) throw new Error('Das Demo-Protokoll benötigt einen gültigen Code und fünf Szenarien.');
  const slot = allocationSlot(code);
  const conditions = conditionOrders[Math.floor(slot / 5)];
  const trials = stimuli.map((_, index) => {
    const { scenario_id, video_id, data_version } = stimuli[(slot % 5 + index) % 5];
    return { scenario_id, video_id, data_version, order: index + 1, assigned_condition: conditions[index % 4] };
  });
  return { slot, trials };
}

export function startSession(code: string, stimuli: Stimulus[]): StudySession {
  const { slot, trials } = allocate(code, stimuli);
  const now = iso();
  return {
    schema_version: schemaVersion, interface_version: interfaceVersion, mode: 'demo_simulated',
    session_id: crypto.randomUUID(), participant_id: code, allocation: { version: allocationVersion, slot },
    started_at: now, completed_at: null,
    trials: trials.map((entry, index) => ({
      ...entry, first_screen_at: index === 0 ? now : null, first_decision: null,
      second_screen_at: null, presentation: null, second_decision: null, feedback: null,
    })),
  };
}

type Progress = { phase: 'first' | 'second' | 'feedback'; index: number } | { phase: 'complete' };

export function progress(session: StudySession): Progress {
  const first = session.trials.findIndex(({ first_decision }) => first_decision === null);
  if (first !== -1) return { phase: 'first', index: first };
  const next = session.trials.findIndex(({ feedback }) => feedback === null);
  if (next === -1) return { phase: 'complete' };
  return { phase: session.trials[next].second_decision === null ? 'second' : 'feedback', index: next };
}

function currentTrial(session: StudySession, phase: 'first' | 'second' | 'feedback', index: number) {
  const current = progress(session);
  if (current.phase !== phase || current.index !== index) throw new Error('Dieser Schritt ist bereits abgeschlossen oder noch nicht verfügbar.');
  return session.trials[index];
}

export function submitDecision(session: StudySession, phase: 'first' | 'second', index: number, answer: Answer): StudySession {
  const trial = currentTrial(session, phase, index);
  if (!isLabel(answer.label) || !isRating(answer.confidence)) throw new Error('Bitte wähle ein Urteil und eine Sicherheit von 1 bis 7.');
  if (phase === 'second' && !trial.presentation) throw new Error('Die zweite Phase ist noch nicht bereit.');
  const now = iso();
  const decision = { ...answer, submitted_at: now };
  const trials = session.trials.slice();
  if (phase === 'first') {
    trials[index] = { ...trial, first_decision: decision };
    if (trials[index + 1]) trials[index + 1] = { ...trials[index + 1], first_screen_at: now };
    else trials[0] = { ...trials[0], second_screen_at: now };
  } else {
    trials[index] = { ...trial, second_decision: decision };
  }
  return { ...session, trials };
}

function exposureFits(condition: Condition, exposure: SupportExposure) {
  if (condition === 1) return exposure.displayed_recommendation === null && exposure.explanation === null;
  if (exposure.displayed_recommendation?.source !== 'simulated_study' || !isLabel(exposure.displayed_recommendation.label)) return false;
  if (condition === 2) return exposure.explanation === null;
  return exposure.explanation?.status === 'ready' && exposure.explanation.kind === (condition === 3 ? 'general' : 'data_based') &&
    typeof exposure.explanation.record_sha256 === 'string';
}

export function presentSupport(session: StudySession, index: number, exposure: SupportExposure): StudySession {
  const phase = progress(session).phase;
  if (phase !== 'second' && phase !== 'feedback') throw new Error('Alle Ersturteile müssen gespeichert sein.');
  const trial = currentTrial(session, phase, index);
  if (!exposureFits(trial.assigned_condition, exposure)) throw new Error('Die geladene Unterstützung passt nicht zur zugewiesenen Stufe.');
  if (trial.presentation) {
    if (trial.presentation.displayed_recommendation?.label !== exposure.displayed_recommendation?.label ||
        trial.presentation.explanation?.record_sha256 !== exposure.explanation?.record_sha256) {
      throw new Error('Die geladene Unterstützung hat sich seit der letzten Anzeige geändert.');
    }
    return session;
  }
  const trials = session.trials.slice();
  trials[index] = { ...trial, presentation: { ...exposure, available_at: iso() } };
  return { ...session, trials };
}

export function submitFeedback(session: StudySession, index: number, feedback: Feedback): StudySession {
  const trial = currentTrial(session, 'feedback', index);
  if (trial.assigned_condition !== 1 && (!isRating(feedback.helpfulness) || !isRating(feedback.understandability))) {
    throw new Error('Bitte beantworte beide Fragen auf der Skala von 1 bis 7.');
  }
  if (feedback.free_text.length > 500) throw new Error('Bitte kürze deine Rückmeldung auf höchstens 500 Zeichen.');
  const now = iso();
  const ratings = trial.assigned_condition === 1 ? { helpfulness: null, understandability: null } : {};
  const trials = session.trials.slice();
  trials[index] = { ...trial, feedback: { ...feedback, ...ratings, free_text: feedback.free_text.trim(), submitted_at: now } };
  const next = trials[index + 1];
  if (next) trials[index + 1] = { ...next, second_screen_at: now };
  return { ...session, trials, completed_at: next ? null : now };
}

export function sameIdentity(first: Identity, second: Identity) {
  return first.scenario_id === second.scenario_id && first.video_id === second.video_id &&
    sameDataVersion(first.data_version, second.data_version);
}

export function sameDataVersion(first: DataVersion, second: DataVersion) {
  return Boolean(first && second) && versionFields.every((field) => first[field] === second[field]);
}

function validDecision(value: Decision | null) {
  return value === null || (isLabel(value.label) && isRating(value.confidence) && typeof value.submitted_at === 'string');
}

export function readSession(): StudySession | null {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return null;
  const stored = JSON.parse(raw) as StudySession;
  if (stored?.schema_version !== schemaVersion || stored.interface_version !== interfaceVersion ||
      stored.mode !== 'demo_simulated' || !isParticipantCode(stored.participant_id) ||
      typeof stored.session_id !== 'string' || typeof stored.started_at !== 'string' ||
      stored.allocation?.version !== allocationVersion || !Array.isArray(stored.trials) || stored.trials.length !== 5 ||
      new Set(stored.trials.map((trial) => trial.scenario_id)).size !== stored.trials.length) throw new Error('Ungültige Sitzung.');
  for (const [index, trial] of stored.trials.entries()) {
    if (trial.order !== index + 1 || typeof trial.scenario_id !== 'string' || typeof trial.video_id !== 'string' ||
        !isDataVersion(trial.data_version) || ![1, 2, 3, 4].includes(trial.assigned_condition) ||
        !validDecision(trial.first_decision) || !validDecision(trial.second_decision) ||
        (trial.presentation && !exposureFits(trial.assigned_condition, trial.presentation)) ||
        (trial.second_decision && !trial.presentation) || (trial.feedback && !trial.second_decision) ||
        (trial.presentation && stored.trials.some((entry) => entry.first_decision === null))) throw new Error('Ungültiger Durchgang.');
  }
  if (Boolean(stored.completed_at) !== (progress(stored).phase === 'complete')) throw new Error('Ungültiger Sitzungsabschluss.');
  return stored;
}

export function writeSession(session: StudySession, previous: StudySession | null) {
  const expected = previous === null ? null : JSON.stringify(previous);
  if (localStorage.getItem(storageKey) !== expected) return false;
  localStorage.setItem(storageKey, JSON.stringify(session));
  return true;
}
