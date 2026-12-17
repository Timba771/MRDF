import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AudioLines, FlaskConical } from 'lucide-react';
import { Timeline } from '../chart';
import { Overview } from '../overview';
import { Player } from '../player';
import { labelText } from '../scenarios';
import { usePlayback } from '../use-playback';
import { DecisionForm, FeedbackForm } from './forms';
import {
  isParticipantCode, participantCode, presentSupport, progress, readSession, sameIdentity, startSession,
  storageKey, submitDecision, submitFeedback, writeSession,
} from './protocol';
import type { Answer, Feedback, Stimulus, StudySession, SupportExposure, Trial } from './protocol';
import { exposure, loadStimuli, loadSupport, stimulusUrl } from './stimuli';
import type { Support } from './stimuli';

const storageIssue = 'Die Antworten konnten nicht lokal gespeichert werden. Prüfe, ob der Browser lokalen Speicher zulässt, und versuche es erneut.';

function restore() {
  try { return { session: readSession(), failed: false }; }
  catch { return { session: null, failed: true }; }
}

type Catalog = { stimuli: Stimulus[] } | { error: true } | null;

export function StudyApp() {
  const [restored] = useState(restore);
  const [restoreFailed, setRestoreFailed] = useState(restored.failed);
  const sessionRef = useRef(restored.session);
  const [session, setSession] = useState(restored.session);
  const [catalog, setCatalog] = useState<Catalog>(null);
  const [attempt, setAttempt] = useState(0);
  const [issue, setIssue] = useState('');

  useEffect(() => {
    const request = new AbortController();
    loadStimuli(request.signal).then((stimuli) => {
      if (!request.signal.aborted) setCatalog({ stimuli });
    }).catch(() => {
      if (!request.signal.aborted) setCatalog({ error: true });
    });
    return () => request.abort();
  }, [attempt]);

  const persist = useCallback((next: StudySession) => {
    try {
      if (!writeSession(next, sessionRef.current)) {
        setIssue('Die lokale Sitzung wurde in einem anderen Tab geändert. Lade diese Seite neu, um mit dem zuletzt gespeicherten Stand fortzufahren.');
        return false;
      }
    }
    catch { setIssue(storageIssue); return false; }
    sessionRef.current = next;
    setSession(next);
    setIssue('');
    return true;
  }, []);

  const change = useCallback((transform: (current: StudySession) => StudySession) => {
    const current = sessionRef.current;
    if (!current) return false;
    try {
      const next = transform(current);
      if (next === current) { setIssue(''); return true; }
      return persist(next);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : 'Die Aktion konnte nicht abgeschlossen werden.');
      return false;
    }
  }, [persist]);

  const readySupport = useCallback((index: number, displayed: SupportExposure) =>
    change((current) => presentSupport(current, index, displayed)), [change]);

  function reset() {
    try {
      if (sessionRef.current && localStorage.getItem(storageKey) !== JSON.stringify(sessionRef.current)) {
        setIssue('Die lokale Sitzung wurde zwischenzeitlich geändert. Lade die Seite vor dem Entfernen neu.');
        return;
      }
      localStorage.removeItem(storageKey);
    }
    catch { setIssue('Die lokale Sitzung konnte nicht entfernt werden. Prüfe den Browserspeicher.'); return; }
    sessionRef.current = null;
    setSession(null);
    setRestoreFailed(false);
    setIssue('');
  }

  const current = session && progress(session);
  const stimuli = catalog && 'stimuli' in catalog ? catalog.stimuli : null;
  const trial = session && current && current.phase !== 'complete' ? session.trials[current.index] : null;
  const stimulus = trial && stimuli?.find((item) => sameIdentity(item, trial));

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <div className="brand"><span className="brand-icon"><AudioLines size={22} strokeWidth={2.2} aria-hidden="true" /></span><strong>MRDF</strong><span>Experimentalinterface</span></div>
          <span className="source-tag"><FlaskConical size={15} aria-hidden="true" />Demo · Simulierte Ausgaben</span>
        </div>
      </header>
      <main className="shell study-page">
        {issue && <div className="study-alert panel" role="alert">{issue}</div>}
        {restoreFailed ? (
          <section className="study-card study-narrow panel">
            <h1>Lokale Sitzung kann nicht geöffnet werden</h1>
            <p>Der Browserspeicher ist nicht verfügbar oder die gespeicherte Sitzung gehört zu einer anderen Version.</p>
            <Reset onReset={reset} />
          </section>
        ) : current?.phase === 'complete' && session ? (
          <Completion session={session} onReset={reset} />
        ) : !catalog ? (
          <p role="status" className="load-state panel">Der Stimulusplan wird geladen …</p>
        ) : !stimuli ? (
          <section className="study-card study-narrow panel" role="alert">
            <h1>Stimulusplan konnte nicht geladen werden</h1>
            <p>Prüfe, ob der lokale Server läuft.</p>
            <button type="button" className="study-primary" onClick={() => { setCatalog(null); setAttempt(attempt + 1); }}>Erneut versuchen</button>
          </section>
        ) : !session ? (
          <Welcome onStart={(code) => persist(startSession(code, stimuli))} />
        ) : trial && stimulus && current && current.phase !== 'complete' ? (
          <TrialScreen
            key={`${current.phase === 'first' ? 'first' : 'review'}-${trial.scenario_id}`}
            phase={current.phase} trial={trial} stimulus={stimulus} index={current.index} total={session.trials.length}
            onPresent={readySupport}
            onDecision={(phase, answer) => change((active) => submitDecision(active, phase, current.index, answer))}
            onFeedback={(feedback) => change((active) => submitFeedback(active, current.index, feedback))}
          />
        ) : (
          <section className="study-card study-narrow panel" role="alert">
            <h1>Stimulusversion stimmt nicht überein</h1>
            <p>Die gespeicherte Sitzung erwartet ein anderes Medienpaket. Starte den Server mit der ursprünglichen Version oder beginne eine neue Demo-Sitzung.</p>
            <Reset onReset={reset} />
          </section>
        )}
      </main>
    </>
  );
}

function Welcome({ onStart }: { onStart: (code: string) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  function start(event: FormEvent) {
    event.preventDefault();
    const value = participantCode(code);
    if (!isParticipantCode(value)) {
      setError('Verwende einen Code mit 3 bis 24 Zeichen aus Buchstaben, Ziffern oder Bindestrichen.');
      return;
    }
    setError('');
    onStart(value);
  }
  return (
    <section className="study-card study-narrow panel">
      <h1>Willkommen zur Videostudie</h1>
      <p>Du beurteilst fünf Videodurchgänge. Im ersten Durchlauf entscheidest du bei jedem Clip selbst. Im zweiten Durchlauf siehst du die Clips erneut und gibst ein zweites Urteil ab. Je nach Durchgang erhältst du Hinweise der KI.</p>
      <aside className="study-note">
        <strong>Was diese Demo zeigt</strong>
        <p>Alle Durchgänge verwenden ein synthetisches Testvideo und simulierte Empfehlungen. KI-Urteile können falsch sein. Die Erklärungen wurden vorab zu den Demo-Daten erzeugt. Ein Signal im Diagramm ist kein Beweis für eine Manipulation.</p>
      </aside>
      <form className="study-entry" onSubmit={start}>
        <label htmlFor="participant">Teilnehmercode</label>
        <input id="participant" className="study-input" type="text" maxLength={24} autoComplete="off" spellCheck={false}
          value={code} placeholder="z. B. DEMO-01" aria-describedby="study-privacy"
          onChange={(event) => setCode(event.currentTarget.value)} />
        <p id="study-privacy" className="study-muted">Verwende den zugeteilten Code oder einen Demo-Code von DEMO-01 bis DEMO-20 und lass deinen Namen weg. Deine Antworten bleiben auch nach dem Download in diesem Browser, bis du sie entfernst.</p>
        {error && <p role="alert" className="study-error">{error}</p>}
        <button type="submit" className="study-primary">Demo starten</button>
      </form>
    </section>
  );
}

interface TrialProps {
  phase: 'first' | 'second' | 'feedback';
  trial: Trial;
  stimulus: Stimulus;
  index: number;
  total: number;
  onPresent: (index: number, displayed: SupportExposure) => boolean;
  onDecision: (phase: 'first' | 'second', answer: Answer) => void;
  onFeedback: (feedback: Feedback) => void;
}

function TrialScreen({ phase, trial, stimulus, index, total, onPresent, onDecision, onFeedback }: TrialProps) {
  const playback = usePlayback(stimulus.duration_ms);
  const [trialSnapshot] = useState(trial);
  const [support, setSupport] = useState<Support | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = phase === 'first';
  const enhanced = support?.kind === 'data_based' ? support : null;

  useEffect(() => { heading.current?.focus(); }, [phase]);

  useEffect(() => {
    if (first) return;
    const request = new AbortController();
    loadSupport(trialSnapshot, stimulus, request.signal).then((data) => {
      if (!request.signal.aborted && onPresent(index, exposure(data))) setSupport(data);
      else if (!request.signal.aborted) setLoadError('Die Unterstützung konnte nicht freigegeben werden.');
    }).catch((error: unknown) => {
      if (!request.signal.aborted) setLoadError(error instanceof Error ? error.message : 'Die Unterstützung konnte nicht geladen werden.');
    });
    return () => request.abort();
  }, [attempt, first, index, onPresent, stimulus, trialSnapshot]);

  function decision(answer: Answer) {
    playback.videoRef.current?.pause();
    onDecision(first ? 'first' : 'second', answer);
  }

  const controls = phase === 'feedback' ? <FeedbackForm control={trial.assigned_condition === 1} onSubmit={onFeedback} />
    : <DecisionForm key={phase} first={first} disabled={Boolean(playback.error)} onSubmit={decision} />;

  return (
    <section className="study-trial" data-phase={phase} data-scenario={trial.scenario_id}>
      <div className="study-trial-heading">
        <p>{first ? 'Durchlauf 1 von 2' : 'Durchlauf 2 von 2'} · Video {trial.order} von {total}</p>
        <h1 ref={heading} tabIndex={-1}>{first ? 'Entscheide selbst' : phase === 'feedback' ? 'Was hat dir geholfen?' : 'Überprüfe dein Urteil'}</h1>
        {trial.first_decision && !first && (
          <p className="study-previous">Gespeichertes Ersturteil <strong>{labelText(trial.first_decision.label)}</strong> · Sicherheit {trial.first_decision.confidence} von 7</p>
        )}
      </div>
      <div className="study-trial-grid">
        <div>
          <Player url={stimulusUrl(stimulus)} duration={stimulus.duration_ms} playback={playback} />
          {playback.error && <p className="study-muted">Lade die Seite neu. Bereits gespeicherte Antworten bleiben erhalten.</p>}
        </div>
        <div className="study-task-stack">
          {first ? controls : !support ? (
            <div className="study-card panel">
              {loadError ? <><p role="alert" className="study-error">{loadError}</p>
                <button className="study-primary" type="button" onClick={() => { setLoadError(''); setAttempt(attempt + 1); }}>Erneut versuchen</button></>
                : <p role="status">Die Unterstützung für diesen Durchgang wird vorbereitet …</p>}
            </div>
          ) : support.kind === 'data_based' ? <>
            <Overview clip={support.visualizations.clip} title="KI-Empfehlung" />
            <ExplanationCard support={support} />
          </> : <>
            <SupportCard support={support} />
            {controls}
          </>}
        </div>
      </div>
      {enhanced && <>
        <Timeline clip={enhanced.visualizations.clip} time={playback.time} seek={playback.seek} />
        <div className="study-followup">{controls}</div>
      </>}
    </section>
  );
}

function ExplanationCard({ support }: { support: Extract<Support, { kind: 'general' | 'data_based' }> }) {
  return (
    <section className="study-card panel study-explanation">
      <h2>{support.kind === 'general' ? 'Allgemeine Erklärung' : 'Datenbezogene Erklärung'}</h2>
      <strong>Vorab erzeugt</strong>
      {support.explanation.paragraphs.map((text, index) => <p key={index}>{text}</p>)}
    </section>
  );
}

function SupportCard({ support }: { support: Exclude<Support, { kind: 'data_based' }> }) {
  if (support.kind === 'control') {
    return <section className="study-card panel"><h2>Durchgang ohne KI-Hinweis</h2><p>Sieh dir den Clip bei Bedarf noch einmal an und entscheide selbst.</p></section>;
  }
  return <>
    <section className="study-card panel study-binary" aria-label="KI-Empfehlung">
      <h2>KI-Empfehlung</h2><strong>{labelText(support.label)}</strong>
    </section>
    {support.kind === 'general' && <ExplanationCard support={support} />}
  </>;
}

function Completion({ session, onReset }: { session: StudySession; onReset: () => void }) {
  function download() {
    const blob = new Blob([JSON.stringify(session, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mrdf-demo-${session.participant_id}-${session.session_id}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="study-card study-narrow panel">
      <h1>Demo abgeschlossen</h1>
      <p>Beide Urteile und die Rückmeldungen zu allen {session.trials.length} Videos wurden in diesem Browser gespeichert.</p>
      <button type="button" className="study-primary" onClick={download}>Antworten als JSON herunterladen</button>
      <Reset onReset={onReset} />
    </section>
  );
}

function Reset({ onReset }: { onReset: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="study-reset">
      {confirm ? <>
        <p>Die lokal gespeicherte Demo-Sitzung wird entfernt. Heruntergeladene Dateien bleiben verfügbar.</p>
        <div className="study-reset-actions">
          <button type="button" className="study-secondary" onClick={onReset}>Entfernen und neu starten</button>
          <button type="button" className="study-secondary" onClick={() => setConfirm(false)}>Abbrechen</button>
        </div>
      </> : <button type="button" className="study-secondary" onClick={() => setConfirm(true)}>Lokale Sitzung entfernen</button>}
    </div>
  );
}
