import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { CircleHelp } from 'lucide-react';
import { categoryNames, modalities, modalityNames } from './scenarios';
import type { Clip, Modality } from './scenarios';
import { describeIntervals, flaggedIntervals, formatScore, formatSeconds, pointAt, splitPoints } from './timeline';
import type { Point } from './timeline';

interface Props { clip: Clip; time: number; seek: (time: number) => void }
interface ChartPoint { point: Point; modality: Modality; key: string }
const HEIGHT = 222;
const TOP = 12;
const LEFT = 44;
const RIGHT = 20;
const BOTTOM = 34;
const GRID_BOTTOM = HEIGHT - BOTTOM;

function segmentPath(points: Point[], x: (ms: number) => number, y: (score: number) => number) {
  const [first, ...rest] = points;
  return `M${x(first.start)},${y(first.score)} H${x(first.end)}` +
    rest.map(({ score, end }) => ` V${y(score)} H${x(end)}`).join('');
}

export function Timeline({ clip, time, seek }: Props) {
  const [visible, setVisible] = useState({ audio: true, video: true });
  const [width, setWidth] = useState(860);
  const [tooltip, setTooltip] = useState<ChartPoint | null>(null);
  const [focusKey, setFocusKey] = useState('');
  const plot = useRef<HTMLDivElement>(null);
  const patternId = useId();
  const duration = clip.video.duration_ms;
  const threshold = clip.anomaly.threshold;
  const simulated = clip.provenance.kind === 'simulated_study';
  const groups = useMemo(() => ({ audio: splitPoints(clip, 'audio'), video: splitPoints(clip, 'video') }), [clip]);
  const flags = useMemo(() => flaggedIntervals(clip), [clip]);
  const pointsByModality = useMemo(() => ({ audio: groups.audio.flat(), video: groups.video.flat() }), [groups]);
  const points = useMemo(() => modalities.flatMap((modality) => visible[modality]
    ? pointsByModality[modality].map((point) => ({ point, modality, key: `${modality}-${point.index}` })) : []),
  [pointsByModality, visible]);
  const audioAtTime = pointAt(pointsByModality.audio, time);
  const videoAtTime = pointAt(pointsByModality.video, time);
  const hasData = Boolean(audioAtTime || videoAtTime);
  const focusable = points.find(({ key }) => key === focusKey) ?? points[0];

  useLayoutEffect(() => {
    const node = plot.current;
    if (!node) return;
    const resize = () => setWidth(Math.max(Math.round(node.clientWidth), 240));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const x = (ms: number) => LEFT + (ms / duration) * (width - LEFT - RIGHT);
  const y = (score: number) => TOP + (1 - score) * (GRID_BOTTOM - TOP);
  const playheadX = x(time);
  const tickCount = width < 550 ? 4 : 8;
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) => index * duration / tickCount);
  const verticalTicks = [1, 0.75, 0.5, 0.25, 0];
  const activeTip = tooltip && visible[tooltip.modality] ? tooltip : null;

  function navigatePoint(event: KeyboardEvent<SVGGElement>, entry: ChartPoint) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      seek(entry.point.start);
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const onLine = points.filter(({ modality }) => modality === entry.modality);
    const index = onLine.findIndex(({ key }) => key === entry.key);
    let next = entry;
    if (event.key === 'ArrowLeft') next = onLine[Math.max(0, index - 1)];
    if (event.key === 'ArrowRight') next = onLine[Math.min(onLine.length - 1, index + 1)];
    if (event.key === 'Home') next = onLine[0];
    if (event.key === 'End') next = onLine[onLine.length - 1];
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const other = points.filter(({ modality }) => modality !== entry.modality);
      next = other.reduce((closest, candidate) =>
        Math.abs(candidate.point.start - entry.point.start) < Math.abs(closest.point.start - entry.point.start)
          ? candidate : closest, other[0]) ?? entry;
    }
    plot.current?.querySelector<SVGGElement>(`[data-point-key="${next.key}"]`)?.focus();
  }

  return (
    <section className="timeline panel" aria-labelledby="timeline-heading">
      <header className="timeline-header">
        <div><h2 id="timeline-heading">Auffälligkeiten im Zeitverlauf</h2><p data-testid="timeline-explanation">{describeIntervals(flags)}</p></div>
        <div className="line-controls" role="group" aria-label="Sichtbare Signale">
          {modalities.map((modality) => (
            <button type="button" className={`line-toggle ${modality}`} aria-pressed={visible[modality]} key={modality}
              onClick={() => setVisible((previous) => ({ ...previous, [modality]: !previous[modality] }))}>
              <span className="line-swatch" aria-hidden="true" />{modalityNames[modality]}
            </button>
          ))}
        </div>
      </header>

      <div className="chart-meta">
        <span>{simulated ? 'Simulierte Signale' : 'CPU-Testsignale'} · 0 bis 1</span>
        <details className="threshold-info">
          <summary><span className="threshold-swatch" aria-hidden="true" />Schwelle {formatScore(threshold)}<CircleHelp size={15} aria-hidden="true" /></summary>
          <p>Ab {formatScore(threshold)} gilt ein gültiger Schritt als auffällig. Lücken bedeuten, dass dort Werte fehlen. Aus der Höhe eines Signals lässt sich keine Wahrscheinlichkeit für eine Manipulation ablesen.</p>
        </details>
      </div>
      <p className="chart-guide">Ab der Schwelle werden gültige Schritte markiert. Die Markierungen sind kein Beleg für eine Manipulation.</p>

      <div className="plot" ref={plot}>
        <svg viewBox={`0 0 ${width} ${HEIGHT}`} height={HEIGHT} width="100%" role="group" aria-label="Gemeinsames Liniendiagramm für Ton und Bild">
          <defs>
            <pattern id={`${patternId}-audio_only`} width="8" height="8" patternUnits="userSpaceOnUse">
              <rect width="8" height="8" fill="#f2ecff" />
              <path d="M-2 2L2 -2M0 8L8 0M6 10L10 6" stroke="#cabbeb" strokeWidth="1" />
            </pattern>
            <pattern id={`${patternId}-video_only`} width="7" height="7" patternUnits="userSpaceOnUse">
              <rect width="7" height="7" fill="#e6f4f3" />
              <circle cx="3.5" cy="3.5" r="1" fill="#8fc3be" />
            </pattern>
            <pattern id={`${patternId}-both`} width="8" height="8" patternUnits="userSpaceOnUse">
              <rect width="8" height="8" fill="#eae9fa" />
              <path d="M-2 2L2 -2M0 8L8 0M6 10L10 6M-2 6L2 10M0 0L8 8M6 -2L10 2" stroke="#b8b2da" strokeWidth="0.8" />
            </pattern>
          </defs>
          <rect x={LEFT} y={TOP} width={x(duration) - LEFT} height={GRID_BOTTOM - TOP} className="plot-backdrop" />
          {flags.map((flag) => (
            <rect key={flag.start_ms} x={x(flag.start_ms)} y={TOP} width={x(flag.end_ms) - x(flag.start_ms)}
              height={GRID_BOTTOM - TOP} fill={`url(#${patternId}-${flag.category})`} className="plot-band"
              data-category={flag.category} data-start-ms={flag.start_ms} data-end-ms={flag.end_ms}
              aria-hidden="true" onClick={() => seek(flag.start_ms)}>
              <title>{categoryNames[flag.category]} · {formatSeconds(flag.start_ms)}–{formatSeconds(flag.end_ms)} s</title>
            </rect>
          ))}
          <g className="chart-grid" aria-hidden="true">
            {verticalTicks.map((tick) => (
              <g key={tick}>
                <line x1={LEFT} y1={y(tick)} x2={x(duration)} y2={y(tick)} />
                <text x={LEFT - 9} y={y(tick) + 4} textAnchor="end">{tick.toLocaleString('de-DE')}</text>
              </g>
            ))}
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={x(tick)} y1={TOP} x2={x(tick)} y2={GRID_BOTTOM} />
                <text x={x(tick)} y={GRID_BOTTOM + 21} textAnchor="middle">{formatSeconds(tick)} s</text>
              </g>
            ))}
          </g>
          <line className="threshold-line" data-testid="threshold" x1={LEFT} y1={y(threshold)} x2={x(duration)} y2={y(threshold)} />
          {modalities.map((modality) => visible[modality] && (
            <g key={modality} className={`chart-series ${modality}`} data-testid={`series-${modality}`} aria-hidden="true">
              {groups[modality].map((segment) => (
                <path key={segment[0].index} d={segmentPath(segment, x, y)} />
              ))}
            </g>
          ))}
          {points.map((entry) => {
            const { point, modality, key } = entry;
            return (
              <g key={key} className={`chart-point ${modality}`} role="button" tabIndex={focusable?.key === key ? 0 : -1}
                data-point-key={key} data-time-ms={point.start} data-modality={modality}
                transform={`translate(${x(point.start)},${y(point.score)})`}
                aria-label={`${modalityNames[modality]} bei ${formatSeconds(point.start)} Sekunden, Signal ${formatScore(point.score)}`}
                onClick={() => seek(point.start)} onKeyDown={(event) => navigatePoint(event, entry)}
                onMouseEnter={() => setTooltip(entry)} onMouseLeave={(event) => {
                  if (document.activeElement !== event.currentTarget) setTooltip(null);
                }} onFocus={() => { setFocusKey(key); setTooltip(entry); }} onBlur={() => setTooltip(null)}>
                <circle r={Math.min(8, Math.max(3, (x(point.end) - x(point.start)) / 2))} className="point-target" />
                {modality === 'audio' ? <circle r="2.9" className="point-dot" /> : <rect x="-2.7" y="-2.7" width="5.4" height="5.4" rx="0.8" className="point-dot" />}
              </g>
            );
          })}
          <g className="playhead" data-testid="playhead" data-time-ms={Math.round(time)} aria-hidden="true">
            <line x1={playheadX} y1={TOP} x2={playheadX} y2={GRID_BOTTOM} />
            <path transform={`translate(${playheadX},${GRID_BOTTOM + 2})`} d="M0 0 L-4 7 H4 Z" />
          </g>
        </svg>
        {activeTip && (
          <div className="point-tooltip" role="tooltip" style={{
            left: Math.min(Math.max(x(activeTip.point.start), 72), width - 72),
            top: Math.max(y(activeTip.point.score) - 13, 26),
          }}>
            <strong>{modalityNames[activeTip.modality]} · {formatSeconds(activeTip.point.start)} s</strong>
            <span>Signal {formatScore(activeTip.point.score)}</span>
          </div>
        )}
      </div>
      <div className="chart-caption">
        <span data-testid="position-readout">
          <strong>Abspielposition {formatSeconds(time)} s</strong>
          {!hasData ? ' · Keine Werte an dieser Position' : ''}
          {hasData && visible.audio && audioAtTime ? ` · Ton ${formatScore(audioAtTime.score)}` : ''}
          {hasData && visible.video && videoAtTime ? ` · Bild ${formatScore(videoAtTime.score)}` : ''}
          {hasData && !visible.audio && !visible.video ? ' · Beide Linien ausgeblendet' : ''}
        </span>
        <span>Videozeit</span>
      </div>
      <p className="chart-guide jump-guide">Wähle einen Punkt oder Abschnitt, um im Video dorthin zu springen.</p>

      <div className="intervals">
        <h3>Auffällige Abschnitte</h3>
        {flags.length ? (
          <div className="interval-list">
            {flags.map((flag) => (
              <button type="button" key={flag.start_ms} className={`interval-button ${flag.category}`} data-testid="interval-button"
                onClick={() => seek(flag.start_ms)} title="Zum Beginn des Abschnitts springen">
                <span className="band-swatch" aria-hidden="true" />
                <strong>{categoryNames[flag.category]}</strong>
                <span>{formatSeconds(flag.start_ms)}–{formatSeconds(flag.end_ms)} s</span>
              </button>
            ))}
          </div>
        ) : <p className="no-intervals">Kein gültiger Abschnitt erreicht die Schwelle.</p>}
      </div>
    </section>
  );
}
