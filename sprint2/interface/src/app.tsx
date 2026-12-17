import { useEffect, useState } from 'react';
import { AudioLines, ChevronDown, FlaskConical } from 'lucide-react';
import { loadScenario, scenarios, sourceLabel } from './scenarios';
import type { LoadedScenario, Scenario } from './scenarios';
import { Overview } from './overview';
import { Player } from './player';
import { Timeline } from './chart';
import { usePlayback } from './use-playback';

type State = { id: string; data: LoadedScenario } | { id: string; error: string } | null;

export function App() {
  const [scenario, setScenario] = useState(() => scenarios.find(({ id }) => id === 'demo-04') ?? scenarios[0]);
  const [state, setState] = useState<State>(null);
  const current = state?.id === scenario.id ? state : null;
  const loaded = current && 'data' in current ? current.data : null;

  useEffect(() => {
    const request = new AbortController();
    loadScenario(scenario, request.signal).then((data) => {
      if (!request.signal.aborted) setState({ id: scenario.id, data });
    }).catch((error: unknown) => {
      if (!request.signal.aborted) {
        const message = error instanceof Error ? error.message : 'Das Szenario konnte nicht geladen werden.';
        setState({ id: scenario.id, error: message });
      }
    });
    return () => request.abort();
  }, [scenario]);

  function selectScenario(id: string) {
    const next = scenarios.find((entry) => entry.id === id);
    if (next && next.id !== scenario.id) {
      setState(null);
      setScenario(next);
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <div className="brand"><span className="brand-icon"><AudioLines size={22} strokeWidth={2.2} aria-hidden="true" /></span><strong>MRDF</strong><span>Videoprüfung</span></div>
          <div className="header-actions">
            {loaded && (
              <span className="source-tag"><FlaskConical size={15} aria-hidden="true" />{sourceLabel(loaded.clip.provenance.kind)}</span>
            )}
            <a className="study-link" href="?view=study">Studiendemo</a>
          </div>
        </div>
      </header>
      <main className="shell">
        <div className="page-heading">
          <div><h1>Videoanalyse</h1><p>Vergleiche das Urteil für den Clip mit den Signalen für Ton und Bild.</p></div>
          <div className="scenario-picker">
            <label htmlFor="scenario">Demo-Szenario</label>
            <div className="select-wrap">
              <select id="scenario" value={scenario.id} onChange={(event) => selectScenario(event.currentTarget.value)}>
                {scenarios.map((entry) => <option value={entry.id} key={entry.id}>{entry.label}</option>)}
              </select>
              <ChevronDown size={17} aria-hidden="true" />
            </div>
          </div>
        </div>
        {loaded ? <Analysis key={scenario.id} data={loaded} scenario={scenario} /> :
          <div className="load-state panel" role={current ? 'alert' : 'status'}>
            {current && 'error' in current ? current.error : `${scenario.label} wird geladen …`}
          </div>}
      </main>
    </>
  );
}

function Analysis({ data, scenario }: { data: LoadedScenario; scenario: Scenario }) {
  const { clip, mediaUrl } = data;
  const playback = usePlayback(clip.video.duration_ms);
  return (
    <div className="analysis" aria-label={`${scenario.label} – Analyse`} data-scenario={clip.scenario_id}>
      <div className="overview-layout">
        <Player url={mediaUrl} duration={clip.video.duration_ms} playback={playback} />
        <Overview clip={clip} />
      </div>
      <Timeline clip={clip} time={playback.time} seek={playback.seek} />
    </div>
  );
}
