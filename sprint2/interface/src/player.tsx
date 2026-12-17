import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useRef } from 'react';
import { formatPlayerTime, formatSeconds } from './timeline';
import type { usePlayback } from './use-playback';

interface Props {
  url: string;
  duration: number;
  playback: ReturnType<typeof usePlayback>;
}

export function Player({ url, duration, playback }: Props) {
  const { videoRef, time, playing, muted, error, seek, togglePlayback, toggleMute } = playback;
  const playbackButton = useRef<HTMLButtonElement>(null);
  return (
    <figure className="video-panel" aria-labelledby="video-heading">
      <div className="video-stage">
        <video ref={videoRef} src={url} preload="auto" playsInline aria-label="Synthetisches Demo-Video" />
        {time === 0 && !playing && !error && (
          <button type="button" className="stage-play" aria-label="Demo-Video starten" onClick={() => {
            playbackButton.current?.focus();
            void togglePlayback();
          }}>
            <Play size={29} fill="currentColor" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="video-controls">
        <button ref={playbackButton} type="button" className="player-button" aria-label={playing ? 'Pause' : 'Abspielen'} onClick={togglePlayback}>
          {playing ? <Pause size={18} fill="currentColor" aria-hidden="true" /> : <Play size={18} fill="currentColor" aria-hidden="true" />}
        </button>
        <span className="player-time" data-testid="player-time">{formatPlayerTime(time)} <span>/</span> {formatPlayerTime(duration)}</span>
        <input
          className="video-progress" type="range" min={0} max={duration} step={1} value={Math.round(time)}
          aria-label="Wiedergabeposition" aria-valuetext={`${formatSeconds(time)} Sekunden`}
          onChange={(event) => seek(Number(event.currentTarget.value))}
        />
        <button type="button" className="player-button" aria-label={muted ? 'Ton einschalten' : 'Ton ausschalten'} onClick={toggleMute}>
          {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
        </button>
      </div>
      <figcaption className="video-caption" id="video-heading">Demo-Video <span>Testbild mit Sinuston</span></figcaption>
      {error && <p className="video-error" role="alert">{error}</p>}
    </figure>
  );
}
