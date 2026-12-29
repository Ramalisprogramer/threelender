export type VideoResolutionPreset = '720p' | '1080p' | 'square' | 'vertical';
export type VideoCameraMode = 'scene' | 'turntable';
export type VideoQualityPreset = 'standard' | 'high' | 'ultra';

export interface VideoFormatOption {
  mimeType: string;
  extension: 'mp4' | 'webm';
  label: string;
}

export interface VideoRenderProgress {
  frame: number;
  rendered: number;
  total: number;
  pct: number;
}

export interface VideoRenderResult {
  blob: Blob;
  url: string;
  extension: 'mp4' | 'webm';
  mimeType: string;
  durationSec: number;
  frameCount: number;
  sizeBytes: number;
  width: number;
  height: number;
}

export interface VideoRenderOptions {
  width: number;
  height: number;
  fps: number;
  startFrame: number;
  endFrame: number;
  cameraMode: VideoCameraMode;
  quality: VideoQualityPreset;
  includeGrid: boolean;
  mimeType?: string;
}

export const VIDEO_RESOLUTION_DIMENSIONS: Record<
  VideoResolutionPreset,
  { width: number; height: number }
> = {
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  square: { width: 1080, height: 1080 },
  vertical: { width: 720, height: 1280 },
};

export const VIDEO_QUALITY_BPS: Record<VideoQualityPreset, number> = {
  standard: 4_000_000,
  high: 8_000_000,
  ultra: 14_000_000,
};

const CANDIDATE_FORMATS: VideoFormatOption[] = [
  { mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4', label: 'MP4 (H.264)' },
  { mimeType: 'video/mp4', extension: 'mp4', label: 'MP4' },
  { mimeType: 'video/webm;codecs=vp9', extension: 'webm', label: 'WebM (VP9)' },
  { mimeType: 'video/webm;codecs=vp8', extension: 'webm', label: 'WebM (VP8)' },
  { mimeType: 'video/webm', extension: 'webm', label: 'WebM' },
];

export function getSupportedVideoFormats(): VideoFormatOption[] {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return [];
  }
  const seenExt = new Set<string>();
  const out: VideoFormatOption[] = [];
  for (const fmt of CANDIDATE_FORMATS) {
    try {
      if (MediaRecorder.isTypeSupported(fmt.mimeType)) {
        // Keep one best codec option per extension + explicit VP9/VP8 distinction
        const key = fmt.mimeType.includes('vp8') ? 'webm-vp8' : fmt.extension;
        if (!seenExt.has(key)) {
          seenExt.add(key);
          out.push(fmt);
        }
      }
    } catch {
      // Ignore probe errors
    }
  }
  return out;
}

export function isVideoRenderSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const hasRecorder = typeof MediaRecorder !== 'undefined';
  const testCanvas = document.createElement('canvas');
  const hasStream = typeof testCanvas.captureStream === 'function';
  return hasRecorder && hasStream && getSupportedVideoFormats().length > 0;
}

export function formatVideoSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function renderSequenceToVideo(
  options: VideoRenderOptions,
  drawFrame: (
    frame: number,
    canvas: HTMLCanvasElement,
    frameIndex: number,
    totalFrames: number
  ) => void,
  onProgress?: (p: VideoRenderProgress) => void,
  signal?: AbortSignal,
  onFinishSession?: () => void
): Promise<VideoRenderResult> {
  return new Promise((resolve, reject) => {
    const formats = getSupportedVideoFormats();
    if (formats.length === 0) {
      reject(new Error('UNSUPPORTED_VIDEO_FORMAT'));
      return;
    }

    const chosen =
      (options.mimeType ? formats.find((f) => f.mimeType === options.mimeType) : undefined) ??
      formats[0];

    const start = Math.round(options.startFrame);
    const end = Math.max(start, Math.round(options.endFrame));
    const fps = Math.max(1, Math.min(60, Math.round(options.fps)));
    const totalFrames = Math.max(1, end - start + 1);
    const bitrate = VIDEO_QUALITY_BPS[options.quality] ?? VIDEO_QUALITY_BPS.high;

    const canvas = document.createElement('canvas');
    canvas.width = options.width;
    canvas.height = options.height;

    const canManualFrame = (() => {
      try {
        const s = canvas.captureStream(0);
        const vt = s.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
        const supported = typeof vt?.requestFrame === 'function';
        s.getTracks().forEach((t) => t.stop());
        return supported;
      } catch {
        return false;
      }
    })();

    const stream = canManualFrame ? canvas.captureStream(0) : canvas.captureStream(fps);
    const videoTrack = stream.getVideoTracks()[0] as
      | (MediaStreamTrack & { requestFrame?: () => void })
      | undefined;

    const chunks: BlobPart[] = [];
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, {
        mimeType: chosen.mimeType,
        videoBitsPerSecond: bitrate,
      });
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch (err) {
        stream.getTracks().forEach((t) => t.stop());
        onFinishSession?.();
        reject(err);
        return;
      }
    }

    let settled = false;
    let cleanedUp = false;
    const cleanupStream = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      stream.getTracks().forEach((t) => t.stop());
      onFinishSession?.();
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      cleanupStream();
      reject(err);
    };

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    recorder.onerror = () => {
      fail(new Error('RECORDER_ERROR'));
    };

    recorder.onstop = () => {
      cleanupStream();
      if (settled) return;
      if (signal?.aborted) {
        settled = true;
        reject(new DOMException('Cancelled', 'AbortError'));
        return;
      }
      settled = true;
      const mimeType = recorder.mimeType || chosen.mimeType;
      const extension: 'mp4' | 'webm' = mimeType.includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      resolve({
        blob,
        url,
        extension,
        mimeType,
        durationSec: totalFrames / fps,
        frameCount: totalFrames,
        sizeBytes: blob.size,
        width: options.width,
        height: options.height,
      });
    };

    // Draw first frame before starting recorder so container headers have valid dimensions
    try {
      drawFrame(start, canvas, 0, totalFrames);
    } catch (err) {
      fail(err);
      return;
    }

    try {
      recorder.start();
    } catch (err) {
      fail(err);
      return;
    }

    const exactFrameMs = 1000 / fps;
    const renderStartClock = performance.now();
    let idx = 0;

    const tick = () => {
      if (settled) return;
      if (signal?.aborted) {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          fail(new DOMException('Cancelled', 'AbortError'));
        }
        return;
      }

      if (idx >= totalFrames) {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch (err) {
          fail(err);
        }
        return;
      }

      const frameNum = start + idx;
      try {
        drawFrame(frameNum, canvas, idx, totalFrames);
        videoTrack?.requestFrame?.();
      } catch (err) {
        fail(err);
        return;
      }

      idx += 1;
      onProgress?.({
        frame: frameNum,
        rendered: idx,
        total: totalFrames,
        pct: Math.round((idx / totalFrames) * 100),
      });

      const targetMs = renderStartClock + idx * exactFrameMs;
      const delay = Math.max(0, targetMs - performance.now());

      if (idx >= totalFrames) {
        // Hold final frame until exact target duration so total length matches totalFrames / fps
        window.setTimeout(() => {
          if (settled) return;
          try {
            if (recorder.state !== 'inactive') recorder.stop();
          } catch (err) {
            fail(err);
          }
        }, delay);
      } else {
        window.setTimeout(tick, delay);
      }
    };

    // Start frame 0 right away on the exact clock
    window.setTimeout(tick, 0);
  });
}
