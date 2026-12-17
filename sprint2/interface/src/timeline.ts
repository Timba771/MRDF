import type { Category, Clip, Modality, Step } from './scenarios';

export interface Point { index: number; start: number; end: number; score: number }

export function validPoint(step: Step, isValid: boolean, duration: number): Point | null {
  const timing = step.timing;
  const score = step.fake_score;
  if (!isValid || !timing || score === null || !Number.isFinite(score) || score < 0 || score > 1 ||
      timing.start_ms < 0 || timing.end_ms <= timing.start_ms || timing.end_ms > duration) return null;
  return { index: step.model_step_index, start: timing.start_ms, end: timing.end_ms, score };
}

export function splitPoints(clip: Clip, modality: Modality): Point[][] {
  const { steps, valid_mask: mask } = clip.modalities[modality];
  const groups: Point[][] = [];
  let latest: Point[] | undefined;
  steps.forEach((step, index) => {
    const point = validPoint(step, mask[index] === true, clip.video.duration_ms);
    if (!point) { latest = undefined; return; }
    const previous = latest?.at(-1);
    if (!latest || !previous || previous.end !== point.start || previous.index + 1 !== point.index) {
      latest = [];
      groups.push(latest);
    }
    latest.push(point);
  });
  return groups;
}

export function pointAt(points: Point[], time: number) {
  return points.find(({ start, end }) => start <= time && time < end);
}

const flaggedCategories = ['audio_only', 'video_only', 'both'] as const;
export type FlaggedCategory = typeof flaggedCategories[number];

function isFlagged(category: Category): category is FlaggedCategory {
  return flaggedCategories.some((flagged) => flagged === category);
}

export function flaggedIntervals(clip: Clip) {
  const points = { audio: splitPoints(clip, 'audio').flat(), video: splitPoints(clip, 'video').flat() };
  return clip.anomaly.intervals.flatMap((interval) => {
    if (!isFlagged(interval.category) || interval.start_ms < 0 || interval.end_ms <= interval.start_ms ||
        interval.end_ms > clip.video.duration_ms) return [];
    const category = interval.category;
    const needs: Modality[] = category === 'both' ? ['audio', 'video'] : [category === 'audio_only' ? 'audio' : 'video'];
    if (needs.some((modality) => !interval.available_modalities.includes(modality) ||
        !coversInterval(points[modality], interval.start_ms, interval.end_ms, clip.anomaly.threshold))) return [];
    return [{ ...interval, category }];
  });
}

export function describeIntervals(intervals: ReturnType<typeof flaggedIntervals>) {
  if (intervals.some(({ category }) => category === 'both')) {
    return 'Ton- und Bildsignal sind zeitweise gleichzeitig auffällig.';
  }
  const audio = intervals.some(({ category }) => category === 'audio_only');
  const video = intervals.some(({ category }) => category === 'video_only');
  if (audio && video) return 'Ton- und Bildsignal sind zu unterschiedlichen Zeiten auffällig.';
  if (audio) return 'Nur das Tonsignal erreicht die Schwelle.';
  if (video) return 'Nur das Bildsignal erreicht die Schwelle.';
  return 'Ton und Bild auf einer gemeinsamen Skala von 0 bis 1.';
}

function coversInterval(points: Point[], start: number, end: number, threshold: number) {
  let cursor = start;
  for (const point of points) {
    if (point.end <= cursor) continue;
    if (point.start > cursor || point.score < threshold) return false;
    cursor = point.end;
    if (cursor >= end) return true;
  }
  return false;
}

export function clampTime(ms: number, duration: number) { return Math.min(Math.max(ms, 0), duration); }

const scoreNumber = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const secondNumber = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 3 });
export function formatScore(score: number) { return scoreNumber.format(score); }
export function formatSeconds(ms: number) { return secondNumber.format(ms / 1000); }

export function formatPlayerTime(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
