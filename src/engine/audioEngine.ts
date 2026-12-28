/**
 * Timeline Audio Playback Engine for Threelender
 *
 * Manages HTML5 Audio elements synchronized to the 3D scene timeline (frame, fps, play/pause,
 * scrubbing, volume, mute, and loop). Works 100% offline in both browser and Tauri v2 desktop.
 */

import type { SceneAudioTrack } from '../types/studio';

export const SUPPORTED_AUDIO_ACCEPT =
  '.mp3,.wav,.ogg,.m4a,.webm,audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/webm';

export const MAX_AUDIO_FILE_BYTES = 32 * 1024 * 1024; // 32 MB safety limit

export function isSupportedAudioFile(name: string): boolean {
  return /\.(mp3|wav|ogg|m4a|webm)$/i.test(name.trim());
}

export function formatAudioDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function readAudioDuration(dataUrl: string): Promise<number> {
  if (typeof Audio === 'undefined') return Promise.resolve(0);
  return new Promise((resolve) => {
    const audio = new Audio();
    const done = (dur: number) => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.src = '';
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };
    const timer = window.setTimeout(() => done(0), 3000);
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(audio.duration);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      done(0);
    };
    audio.preload = 'metadata';
    audio.src = dataUrl;
  });
}

export class SceneAudioEngine {
  private elements = new Map<string, { el: HTMLAudioElement; dataUrl: string }>();

  sync(
    tracks: SceneAudioTrack[],
    frame: number,
    fps: number,
    isPlaying: boolean,
    scrubbing = false
  ): void {
    if (typeof Audio === 'undefined') return;
    const safeFps = Math.max(1, fps || 24);
    const activeIds = new Set<string>();

    for (const track of tracks) {
      activeIds.add(track.id);
      let entry = this.elements.get(track.id);
      if (!entry || entry.dataUrl !== track.dataUrl) {
        if (entry) {
          entry.el.pause();
          entry.el.src = '';
        }
        const el = new Audio();
        el.preload = 'auto';
        el.src = track.dataUrl;
        entry = { el, dataUrl: track.dataUrl };
        this.elements.set(track.id, entry);
      }

      const { el } = entry;
      el.volume = Math.max(0, Math.min(1, track.volume));
      el.muted = track.muted;
      el.loop = track.loop;

      const offsetSec = (frame - track.startFrame) / safeFps;
      const inRange =
        offsetSec >= 0 &&
        (track.loop || track.durationSec <= 0 || offsetSec <= track.durationSec + 0.05);

      if (!isPlaying || !inRange || track.muted) {
        if (!el.paused) el.pause();
        if (inRange && Number.isFinite(el.duration) && el.duration > 0) {
          const target = track.loop ? offsetSec % el.duration : Math.min(offsetSec, el.duration);
          if (scrubbing || Math.abs(el.currentTime - target) > 0.2) {
            try {
              el.currentTime = target;
            } catch {
              // Ignore seek errors before metadata is ready
            }
          }
        }
        continue;
      }

      const targetTime =
        track.loop && Number.isFinite(el.duration) && el.duration > 0
          ? offsetSec % el.duration
          : Math.max(0, offsetSec);

      if (scrubbing || Math.abs(el.currentTime - targetTime) > 0.35) {
        try {
          el.currentTime = targetTime;
        } catch {
          // Ignore seek errors before metadata is ready
        }
      }
      if (el.paused) {
        void el.play().catch(() => {
          // Autoplay may require user interaction
        });
      }
    }

    // Cleanup removed tracks
    for (const [id, entry] of this.elements.entries()) {
      if (!activeIds.has(id)) {
        entry.el.pause();
        entry.el.src = '';
        this.elements.delete(id);
      }
    }
  }

  pauseAll(): void {
    for (const entry of this.elements.values()) {
      if (!entry.el.paused) entry.el.pause();
    }
  }

  dispose(): void {
    for (const entry of this.elements.values()) {
      entry.el.pause();
      entry.el.src = '';
    }
    this.elements.clear();
  }
}
