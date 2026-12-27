import { timecode } from './model';

interface Swipe {
  id: number; x: number; y: number; width: number; height: number;
  start: number; volume: number; muted: boolean;
  axis?: 'seek' | 'volume'; target?: number;
}

export function setupPlayerTouch(video: HTMLVideoElement, viewport: HTMLElement, hint: HTMLElement, signal: AbortSignal,
  preview: (time?: number) => void, tap: () => void) {
  const options = { signal };
  let swipe: Swipe | undefined;
  let suppressClick = false;
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  const hide = () => {
    clearTimeout(hideTimer);
    hint.hidden = true;
  };
  const cancel = () => {
    if (swipe?.axis === 'volume') {
      if (video.volume !== swipe.volume) video.volume = swipe.volume;
      video.muted = swipe.muted;
    }
    if (swipe?.axis === 'seek') preview();
    swipe = undefined;
    hide();
  };
  viewport.addEventListener('pointerdown', event => {
    suppressClick = false;
    hide();
    if (!event.isPrimary) {
      suppressClick = true;
      cancel();
      return;
    }
    if (event.pointerType !== 'touch' || !video.readyState || video.error || !Number.isFinite(video.duration)) return;
    const { width, height } = viewport.getBoundingClientRect();
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, width, height,
      start: video.currentTime, volume: video.volume, muted: video.muted };
  }, options);

  viewport.addEventListener('pointermove', event => {
    if (!swipe || swipe.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x;
    const dy = swipe.y - event.clientY;
    if (!swipe.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      swipe.axis = Math.abs(dx) >= Math.abs(dy) ? 'seek' : 'volume';
      suppressClick = true;
    }
    hint.hidden = false;
    if (swipe.axis === 'seek') {
      const t = Math.max(0, Math.min(video.duration, swipe.start + dx / swipe.width * video.duration));
      swipe.target = t;
      preview(t);
      hint.textContent = timecode(t * 1000) + ' / ' + timecode(video.duration * 1000);
    } else {
      const base = swipe.muted ? 0 : swipe.volume;
      const value = Math.round(Math.min(1, Math.max(0, base + dy / swipe.height)) * 100) / 100;
      try {
        video.volume = value;
        if (Math.abs(video.volume - value) > 0.005) {
          hint.textContent = '请用设备音量键调节';
          return;
        }
        video.muted = value === 0;
        hint.textContent = '音量  ' + Math.round(video.volume * 100) + '%';
      } catch { hint.textContent = '请用设备音量键调节'; }
    }
  }, options);
  viewport.addEventListener('pointerup', event => {
    if (!swipe || swipe.id !== event.pointerId) return;
    const { target, axis } = swipe;
    swipe = undefined;
    if (target !== undefined) {
      video.currentTime = target;
      preview();
    }
    if (axis) hideTimer = setTimeout(hide, axis === 'seek' ? 350 : 850);
  }, options);
  for (const name of ['pointercancel', 'lostpointercapture'] as const) {
    viewport.addEventListener(name, event => {
      if (swipe?.id === event.pointerId) cancel();
    }, options);
  }
  viewport.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) tap();
    suppressClick = false;
  }, options);
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); }, options);
  signal.addEventListener('abort', cancel, { once: true });
  return cancel;
}
