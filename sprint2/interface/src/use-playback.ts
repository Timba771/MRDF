import { useCallback, useEffect, useRef, useState } from 'react';
import { clampTime } from './timeline';

export function usePlayback(duration: number) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const pendingSeek = useRef<number | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    const syncTime = () => setTime(clampTime(video.currentTime * 1000, duration));
    const animate = () => {
      syncTime();
      if (!video.paused && !video.ended) frame = requestAnimationFrame(animate);
    };
    const syncPlayback = () => {
      cancelAnimationFrame(frame);
      setPlaying(!video.paused && !video.ended);
      animate();
    };
    const syncMute = () => setMuted(video.muted);
    const ready = () => {
      if (pendingSeek.current !== null) {
        video.currentTime = pendingSeek.current / 1000;
        pendingSeek.current = null;
      }
      syncTime();
    };
    const onError = () => setError('Das Demo-Video konnte nicht abgespielt werden.');
    const listeners = {
      play: syncPlayback, pause: syncPlayback, ended: syncPlayback,
      timeupdate: syncTime, seeking: syncTime, seeked: syncTime, loadedmetadata: ready,
      volumechange: syncMute, error: onError,
    };
    for (const [event, listener] of Object.entries(listeners)) video.addEventListener(event, listener);
    return () => {
      cancelAnimationFrame(frame);
      for (const [event, listener] of Object.entries(listeners)) video.removeEventListener(event, listener);
    };
  }, [duration]);

  const seek = useCallback((target: number) => {
    const video = videoRef.current;
    if (!video) return;
    const next = clampTime(target, duration);
    if (video.readyState >= 1) video.currentTime = next / 1000;
    else pendingSeek.current = next;
    setTime(next);
  }, [duration]);

  async function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) { video.pause(); return; }
    try { await video.play(); }
    catch { setError('Das Video konnte nicht gestartet werden.'); }
  }

  function toggleMute() {
    const video = videoRef.current;
    if (video) video.muted = !video.muted;
  }

  return { videoRef, time, playing, muted, error, seek, togglePlayback, toggleMute };
}
