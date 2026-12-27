import { timecode } from './model';

// Keep the same pixel geometry while the fine scale and timecode fade in.
export function setupSurface(video: HTMLVideoElement, controls: HTMLElement) {
  const track = controls.querySelector<HTMLElement>('.screen-track')!;
  const ruler = controls.querySelector<HTMLElement>('[data-ruler]')!;
  const elapsed = controls.querySelector<HTMLElement>('[data-elapsed]')!;
  const length = controls.querySelector<HTMLElement>('[data-length]')!;
  const fraction = controls.querySelector<HTMLElement>('[data-ms]')!;
  const info = controls.querySelector<HTMLElement>('[data-frame-info]')!;
  let lastDuration = 0;

  function scale(seconds: number) {
    lastDuration = seconds;
    ruler.replaceChildren();
    if (!seconds) return;
    const step = [1, 2, 5, 10, 15, 20, 30, 60, 120, 300, 600, 900, 1800]
      .find(value => seconds / value <= 7) ?? Math.ceil(seconds / 6);
    ruler.style.setProperty('--division', step / seconds * 100 + '%');
    for (let i = 0; i * step < seconds + 0.25; i++) {
      const tick = document.createElement('span');
      tick.style.left = Math.min(100, i * step / seconds * 100) + '%';
      tick.textContent = timecode(i * step * 1000);
      if (i * step > seconds * 0.94) tick.className = 'end-tick';
      ruler.append(tick);
    }
  }

  const ambient = setupAmbient(video, controls);

  return (now: number, duration: number, paused: boolean, interval: number | undefined) => {
    if (lastDuration !== duration) scale(duration);
    const ms = Math.floor(now * 1000);
    const value = timecode(ms);
    if (elapsed.textContent !== value) elapsed.textContent = value;
    const total = timecode(duration * 1000);
    if (length.textContent !== total) length.textContent = total;
    track.style.setProperty('--progress', (duration ? now / duration * 100 : 0) + '%');
    controls.toggleAttribute('data-precision', paused && duration > 0);
    if (paused) {
      fraction.textContent = '.' + String(ms % 1000).padStart(3, '0');
      const index = interval ? Math.floor(Math.min(now, duration - 0.001) / interval + 0.0001) : 0;
      info.textContent = interval && duration ? 'F ' + Math.max(0, index) + '  ' + (1 / interval).toFixed(3) + ' FPS' : '';
    }
    ambient();
  };
}

// Keep interpolated colors off the controls' inherited styles. Change only the
// hidden layer's gradient, then fade a single compositor-friendly opacity.
function setupAmbient(video: HTMLVideoElement, controls: HTMLElement) {
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (device.hardwareConcurrency <= 4 || (device.deviceMemory ?? 8) <= 4 || device.connection?.saveData) {
    return () => {};
  }
  const backdrop = controls.querySelector<HTMLElement>('.screen-ambient')!;
  const layers = backdrop.querySelectorAll('i');
  const canvas = document.createElement('canvas');
  canvas.width = 5;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let disabled = false;
  let lastTime = -1;
  let nextUpdate = 0;
  let previous: Uint8ClampedArray | undefined;
  return () => {
    if (!ctx || disabled || document.hidden || reduced.matches || video.seeking || video.readyState < 2 ||
      video.currentTime === lastTime || (video.getRootNode() as ShadowRoot).pictureInPictureElement === video) return;
    const now = performance.now();
    // Refresh a still frame once after pausing or seeking, even at slow playback speeds.
    if (!video.paused && now < nextUpdate) return;
    nextUpdate = now + 900;
    lastTime = video.currentTime;
    try {
      const { videoWidth: w, videoHeight: h } = video;
      ctx.drawImage(video, 0, h * 0.69, w, h * 0.25, 0, 0, 5, 1);
      const pixels = ctx.getImageData(0, 0, 5, 1).data;
      const last = previous;
      if (last && pixels.every((value, i) => Math.abs(value - last[i]) < 8)) return;
      previous = pixels;
      const colors = [];
      for (let i = 0; i < pixels.length; i += 4) {
        colors.push('rgb(' + pixels[i] + ' ' + pixels[i+1] + ' ' + pixels[i+2] + ')');
      }
      const top = !backdrop.classList.contains('show-top');
      layers[top ? 1 : 0].style.setProperty('--scene', 'linear-gradient(100deg,' + colors.join(',') + ')');
      backdrop.classList.toggle('show-top', top);
    } catch { disabled = true; }
  };
}
