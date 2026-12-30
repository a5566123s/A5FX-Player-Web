import { withinMovie } from './subtitle/edge-stream.mjs';

// The media clock never jumps at an MSE boundary. All user controls refer to
// a single pass, including when the previous pass has been evicted.
export function movieTime(video: HTMLVideoElement) {
  return {
    get duration() { return Number(video.dataset.loopDuration) || video.duration; },
    get now() { return withinMovie(video.currentTime, Number(video.dataset.loopDuration)); },
    seek(seconds: number) {
      const d = Number(video.dataset.loopDuration);
      if (!d) { video.currentTime = seconds; return; }
      const base = Math.floor((video.currentTime + 1e-6) / d) * d;
      video.currentTime = base + Math.min(Math.max(seconds, 0), d - .0001);
    }
  };
}
