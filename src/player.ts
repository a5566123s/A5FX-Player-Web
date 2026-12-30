import { continuous } from './subtitle/edge-stream.mjs';
import { movieTime } from './movie-time';
import { setupFrameHold } from './frame-hold';
import { setupPlayerTouch } from './player-touch';
import { setupSurface } from './player-surface';
import { setupSubtitleView } from './subtitle-view';
import { timecode, type VideoCodec, type VideoQuality } from './model';

type Quality = `${VideoQuality}`;
type Video = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitPresentationMode?: string;
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
};
interface Playback { time: number; volume: number; muted: boolean; rate: number; paused: boolean }

export function initPlayer(root: HTMLElement, exactStep?: (direction: number) => boolean, file?: File, stepPending?: () => boolean) {
  const scope = root.getRootNode() as ShadowRoot;
  const low = root.dataset.low;
  const video = root.querySelector<Video>('[data-video]');
  const start = root.querySelector<HTMLButtonElement>('[data-start]');
  const poster = root.querySelector<HTMLElement>('[data-poster]');
  const select = root.querySelector<HTMLSelectElement>('[data-quality]');
  const status = root.querySelector<HTMLElement>('[data-player-status]');
  const retry = root.querySelector<HTMLButtonElement>('[data-retry]');
  const lower = root.querySelector<HTMLButtonElement>('[data-low-again]');
  if (!low || !video || !start || !poster || !status || !retry || !lower) return;
  const controls = root.querySelector<HTMLElement>('[data-controls]')!;
  const screen = root.querySelector<HTMLElement>('[data-screen]')!;
  const codecSelect = root.querySelector<HTMLSelectElement>('[data-codec]')!;
  const seek = root.querySelector<HTMLInputElement>('[data-seek]')!;
  const renderSurface = setupSurface(video, controls);
  const help = root.querySelector<HTMLButtonElement>('[data-help]')!;
  const guide = root.querySelector<HTMLDialogElement>('.screen-guide')!;
  let measured = false;
  const toggle = root.querySelector<HTMLButtonElement>('[data-toggle-play]')!;
  const frames = root.querySelectorAll<HTMLButtonElement>('[data-frame]');
  let frameDuration = 1 / 24;
  let lastVolume = 1;
  const mute = root.querySelector<HTMLButtonElement>('[data-mute]')!;
  const volume = root.querySelector<HTMLInputElement>('[data-volume]')!;
  const rate = root.querySelector<HTMLSelectElement>('[data-rate]')!;
  const fullscreen = root.querySelector<HTMLButtonElement>('[data-fullscreen]')!;
  const h264 = root.querySelector<HTMLButtonElement>('[data-h264-again]')!;
  const sources = {
    h264: { '2': low, '4': root.dataset.high },
    av1: { '2': root.dataset.av1Low, '4': root.dataset.av1High },
  };
  codecSelect.hidden = !sources.av1['2'] && !sources.av1['4'];
  fullscreen.hidden = !document.fullscreenEnabled && !video.webkitEnterFullscreen;

  const preferAv1 = !codecSelect.hidden && video.canPlayType('video/mp4; codecs="av01.0.08M.08"');
  let codec: VideoCodec = preferAv1 ? 'av1' : 'h264';
  let quality: Quality = '2';
  let sequence = 0;
  let cancel: AbortController | undefined;
  let intent = false;
  let lastProgress = 0;
  let buffering: ReturnType<typeof setInterval> | undefined;
  let saved: Playback = { time: 0, volume: 1, muted: false, rate: 1, paused: false };
  let metadata = false;
  const timeline = movieTime(video);
  const loop = root.querySelector<HTMLInputElement>('[data-loop]')!;
  const loopInfo = root.querySelector<HTMLElement>('[data-loop-info]')!;
  const webkit = /Apple Computer/.test(navigator.vendor) || /iP(hone|ad|od)/.test(navigator.userAgent);
  const eligible = webkit && !!file && (/\.mp4$/i.test(file.name) || file.type === 'video/mp4');
  let useNative = false;
  let streaming = false;
  const updateLoop = () => {
    loop.checked = video.loop;
    loopInfo.textContent = !video.loop ? '' : streaming ? '连续缓冲' : '原生循环';
  };

  const announce = (message = '', recovery = false) => {
    if (status.textContent !== message) status.textContent = message;
    retry.hidden = !recovery;
    lower.hidden = !recovery || quality !== '4' || !sources[codec]['2'];
    h264.hidden = !recovery || codec === 'h264';
  };
  let previewTime: number | undefined;
  const syncControls = () => {
    const duration = metadata && Number.isFinite(timeline.duration) ? timeline.duration : 0;
    const elapsed = previewTime ?? (duration ? timeline.now : saved.time);
    seek.disabled = !duration;
    seek.max = String(duration);
    seek.value = String(elapsed);
    seek.style.setProperty('--fill', (duration ? elapsed / duration * 100 : 0) + '%');
    seek.setAttribute('aria-valuetext', timecode(elapsed * 1000));
    const paused = video.paused || Boolean(video.error);
    renderSurface(elapsed, duration, paused, measured ? frameDuration : undefined);
    toggle.title = (paused ? '播放' : '暂停') + ' · 空格 / K';
    toggle.setAttribute('aria-label', paused ? '播放' : '暂停');
    toggle.toggleAttribute('data-paused', paused);
    frames.forEach(button => { button.disabled = !duration || Boolean(video.error); });
    if (video.volume > 0) lastVolume = video.volume;
    const sound = video.muted ? 0 : Math.ceil(video.volume * 3);
    mute.setAttribute('aria-label', sound ? '静音' : '取消静音');
    mute.title = (sound ? '静音' : '取消静音') + ' · M';
    mute.dataset.sound = String(sound);
    volume.value = String(video.muted ? 0 : video.volume);
    volume.style.setProperty('--fill', Number(volume.value) * 100 + '%');
  };
  const markProgress = () => { lastProgress = Date.now(); };
  const stopTimer = () => {
    clearInterval(buffering);
    buffering = undefined;
  };
  const snapshot = (): Playback => ({
    time: metadata ? timeline.now : saved.time, volume: video.volume, muted: video.muted,
    rate: video.playbackRate, paused: metadata && !video.error ? video.paused : !intent,
  });
  const unload = () => {
    subtitle.clear();
    cancelHold();
    cancelTouch();
    sequence++;
    cancel?.abort();
    cancel = undefined;
    stopTimer();
    video.pause();
    video.removeAttribute('src');
    video.load();
    metadata = false;
  };
  const stalled = () => {
    if (!intent || document.visibilityState !== 'visible') return;
    const elapsed = Date.now() - lastProgress;
    if (elapsed >= 12000) announce('播放中断，请重试或更换视频。', true);
    else if (elapsed >= 3000) announce('正在缓冲…');
  };
  const open = (requestedCodec: VideoCodec, requestedQuality: Quality, from: Playback): Promise<void> => {
    const tracks = sources[requestedCodec];
    const next = tracks[requestedQuality] ? requestedQuality : tracks['2'] ? '2' : '4';
    const url = tracks[next];
    if (!url) return Promise.resolve();
    unload();
    const current = sequence;
    cancel = new AbortController();
    const { signal } = cancel;
    const active = () => current === sequence;
    // Sample consecutive presentation timestamps, independent of playback speed.
    // A paused source switch may deliver only one frame. Keep the estimate
    // for this work until the new rendition supplies consecutive timestamps.
    if (!from.paused) {
      frameDuration = 1 / 24;
      measured = false;
    }
    if (typeof video.requestVideoFrameCallback === 'function') {
      let previous: number | undefined;
      const samples: number[] = [];
      const measure: VideoFrameRequestCallback = (_, frame) => {
        if (!active()) return;
        const delta = frame.mediaTime - (previous ?? frame.mediaTime);
        previous = frame.mediaTime;
        if (delta >= 1 / 120 && delta <= 1 / 12) {
          samples.push(delta);
          measured = true;
          samples.sort((a, b) => a - b);
          frameDuration = samples[Math.floor((samples.length - 1) / 2)];
        }
        if (samples.length < 15) callback = video.requestVideoFrameCallback(measure);
      };
      let callback = video.requestVideoFrameCallback(measure);
      video.addEventListener('seeking', () => { previous = undefined; }, { signal });
      signal.addEventListener('abort', () => video.cancelVideoFrameCallback(callback), { once: true });
    }
    codec = requestedCodec;
    quality = next;
    saved = from;
    intent = !from.paused;
    codecSelect.value = codec;
    if (select) {
      for (const option of select.options) {
        option.disabled = !tracks[option.value as Quality];
        option.hidden = option.disabled;
      }
      select.value = next;
      select.hidden = !tracks['2'] || !tracks['4'];
    }
    poster.hidden = true;
    video.hidden = false;
    controls.hidden = false;
    announce();
    markProgress();
    buffering = setInterval(stalled, 500);
    video.muted = from.muted;
    video.volume = from.volume;
    video.addEventListener('loadedmetadata', () => {
      if (!active()) return;
      metadata = true;
      if (from.time > 0 && Number.isFinite(timeline.duration)) timeline.seek(Math.min(from.time, Math.max(0, timeline.duration - 0.05)));
      markProgress();
      syncControls();
    }, { signal, once: true });
    video.addEventListener('play', () => { intent = true; markProgress(); syncControls(); }, { signal });
    video.addEventListener('pause', () => {
      if (!video.error && !video.ended) { intent = false; announce(); }
      syncControls();
    }, { signal });
    video.addEventListener('ended', () => { intent = false; announce(); syncControls(); }, { signal });
    video.addEventListener('timeupdate', () => {
      syncControls();
      if (!video.seeking && !video.paused && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
        markProgress();
        announce();
      }
    }, { signal });
    video.addEventListener('seeking', markProgress, { signal });
    video.addEventListener('volumechange', syncControls, { signal });
    video.addEventListener('seeked', syncControls, { signal });
    video.addEventListener('playing', () => {
      markProgress();
      announce();
    }, { signal });
    let recovery: Promise<void> | undefined;
    const fallback = () => {
      if (!active() || requestedCodec !== 'av1') return false;
      recovery = open('h264', next, snapshot());
      return true;
    };
    video.addEventListener('error', () => {
      if (!active()) return;
      const code = video.error?.code;
      if ((code === MediaError.MEDIA_ERR_DECODE || code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED) && fallback()) return;
      announce('无法播放该视频，请检查文件格式或更换播放源。', true);
      syncControls();
    }, { signal });
    video.preload = from.paused ? 'metadata' : 'none';
    // Bind only one source to the existing element. Unsupported MP4 layouts
    // and unavailable MediaSource implementations fall back once per file.
    const onStreamError = (reason: string) => {
      if (!active() || useNative) return;
      useNative = true;
      const position = metadata ? snapshot() : from;
      recovery = open(codec, quality, position);
      loopInfo.title = reason;
    };
    const stream = eligible && file && video.loop && !useNative
      ? continuous(file, signal, onStreamError) : null;
    streaming = !!stream;
    if (stream) {
      video.preload = 'auto';
      stream.bind(video);
    } else video.src = url;
    updateLoop();
    video.playbackRate = from.rate;
    rate.value = String(from.rate);
    syncControls();
    if (intent) {
      // The media error event and play() rejection can arrive in either order.
      // A caller awaiting play() should follow the replacement source as well.
      const playback = video.play().catch((error) => {
        if (error?.name === 'NotSupportedError') fallback();
        if (recovery) return recovery;
        if (active() && !video.error) announce('播放暂未开始，请点击重试或使用播放器的播放键。', true);
        throw error;
      });
      // UI handlers rely on the visible error and do not await the public promise.
      void playback.catch(() => {});
      return playback;
    }
    return Promise.resolve();
  };
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const play = () => {
    if ((!video.hasAttribute('src') && !video.srcObject) || video.error) {
      const playback = open(codec, quality, { ...saved, paused: false });
      toggle.focus({ preventScroll: true });
      return playback;
    }
    return video.play();
  };
  const setLoop = () => {
    updateLoop();
    if (!eligible || useNative || !cancel || video.loop === streaming) return;
    const position = snapshot();
    void open(codec, quality, position);
  };
  loop.addEventListener('change', () => scope.host.toggleAttribute('loop', loop.checked), options);
  updateLoop();
  start.addEventListener('click', play, options);
  select?.addEventListener('change', () => {
    open(codec, select.value === '4' ? '4' : '2', snapshot());
  }, options);
  codecSelect.addEventListener('change', () => {
    open(codecSelect.value === 'av1' ? 'av1' : 'h264', quality, snapshot());
  }, options);
  retry.addEventListener('click', () => open(codec, quality, { ...snapshot(), paused: false }), options);
  h264.addEventListener('click', () => open('h264', quality, snapshot()), options);
  lower.addEventListener('click', () => open(codec, '2', snapshot()), options);
  const togglePlayback = () => {
    if (!video.paused) video.pause();
    else if (video.error) open(codec, quality, { ...snapshot(), paused: false });
    else void video.play().catch(() => announce('播放暂未开始，请重试。', true));
  };
  toggle.addEventListener('click', togglePlayback, options);
  const viewport = root.querySelector<HTMLElement>('[data-viewport]')!;
  viewport.addEventListener('pointerdown', () => video.focus({ preventScroll: true }), options);
  const subtitle = setupSubtitleView(viewport, video, controls, listeners.signal, () => {
    if (codec !== 'av1' || !metadata || !video.hasAttribute('src')) return false;
    open('h264', quality, snapshot());
    return true;
  });
  const cancelTouch = setupPlayerTouch(video, viewport, root.querySelector<HTMLElement>('[data-swipe-hint]')!,
    listeners.signal, time => {
      previewTime = time;
      syncControls();
    }, togglePlayback);
  seek.addEventListener('input', () => {
    if (metadata) timeline.seek(Number(seek.value));
  }, options);
  function stepFrame(direction: number) {
    if (!video || !metadata || video.error || !Number.isFinite(timeline.duration)) return;
    intent = false;
    video.pause();
    if (exactStep?.(direction)) {syncControls();return;}
    // Aim inside each frame to avoid rounding back across a timestamp boundary.
    const index = Math.floor(timeline.now / frameDuration + 0.0001);
    const target = index + direction;
    timeline.seek(Math.min(Math.max(0, timeline.duration - 0.001), Math.max(0, (target + 0.5) * frameDuration)));
    syncControls();
  }
  const cancelHold = setupFrameHold(frames, video, stepFrame, listeners.signal, stepPending);
  help.addEventListener('click', () => guide.showModal(), options);
  root.addEventListener('keydown', event => {
    if (controls.hidden || guide.open || event.defaultPrevented || event.isComposing || event.ctrlKey ||
      event.altKey || event.metaKey || (event.target instanceof HTMLElement &&
      event.target.closest('input,select,textarea,[contenteditable],a'))) return;
    const key = event.key.toLowerCase();
    if (event.shiftKey && key !== '?') return;
    if (key === ',' || key === '.' || key === '，' || key === '。') {
      stepFrame(key === ',' || key === '，' ? -1 : 1);
    } else if (key === 'arrowleft' || key === 'arrowright') {
      if (metadata) timeline.seek(Math.max(0, Math.min(timeline.duration, timeline.now + (key === 'arrowleft' ? -5 : 5))));
    } else {
      if (event.repeat) {
        if (key === ' ') event.preventDefault();
        return;
      }
      if (key === ' ' && event.target instanceof HTMLButtonElement) return;
      const actions: Record<string, HTMLButtonElement> = {
        k: toggle, ' ': toggle, m: mute, p: pip, w: web, f: fullscreen, '?': help,
      };
      const action = actions[key];
      if (!action || action.hidden || action.disabled) return;
      action.click();
    }
    event.preventDefault();
  }, options);
  mute.addEventListener('click', () => {
    const silent = video.muted || video.volume === 0;
    if (silent && !video.volume) video.volume = lastVolume;
    video.muted = !silent;
  }, options);
  volume.addEventListener('input', () => {
    video.volume = Number(volume.value);
    video.muted = video.volume === 0;
  }, options);
  rate.addEventListener('change', () => {
    video.playbackRate = Number(rate.value);
    saved.rate = video.playbackRate;
  }, options);
  const web = root.querySelector<HTMLButtonElement>('[data-web-fullscreen]')!;
  const pip = root.querySelector<HTMLButtonElement>('[data-pip]')!;
  const nativePip = document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function';
  const inPip = () => scope.pictureInPictureElement === video || video.webkitPresentationMode === 'picture-in-picture';
  const label = (button: HTMLButtonElement, name: string, active: boolean) => {
    const action = (active ? '退出' : '') + name;
    button.title = action + ' · ' + button.getAttribute('aria-keyshortcuts');
    button.setAttribute('aria-label', action);
    button.setAttribute('aria-pressed', String(active));
  };
  let scrollBeforeWeb = 0;
  let oldOverflow = '';
  const setWeb = (active: boolean) => {
    if (active === screen.classList.contains('web-fullscreen')) return;
    if (active) {
      scrollBeforeWeb = window.scrollY;
      oldOverflow = document.documentElement.style.overflow;
      document.documentElement.style.overflow = 'hidden';
    } else {
      document.documentElement.style.overflow = oldOverflow;
    }
    screen.classList.toggle('web-fullscreen', active);
    label(web, '网页全屏', active);
    if (!active) window.scrollTo({ top: scrollBeforeWeb, behavior: 'instant' });
  };
  const syncPip = () => {
    const active = inPip();
    // WebKit can enable the document API but reject this specific video.
    const supported = video.webkitSupportsPresentationMode?.('picture-in-picture');
    pip.hidden = !active && (supported === false || (!nativePip && !(supported && video.webkitSetPresentationMode)));
    pip.disabled = !active && video.readyState < 1;
    if (active) setWeb(false);
    label(pip, '画中画', active);
  };
  const leavePip = async () => {
    if (scope.pictureInPictureElement === video) await document.exitPictureInPicture();
    else if (inPip()) video.webkitSetPresentationMode?.('inline');
  };
  for (const event of ['loadedmetadata', 'loadeddata', 'playing', 'emptied', 'enterpictureinpicture', 'leavepictureinpicture', 'webkitpresentationmodechanged']) {
    video.addEventListener(event, syncPip, options);
  }
  syncPip();
  pip.addEventListener('click', async () => {
    try {
      if (inPip()) await leavePip();
      else if (nativePip) await video.requestPictureInPicture();
      else video.webkitSetPresentationMode?.('picture-in-picture');
      syncPip();
    } catch { announce('暂时无法切换画中画，请检查浏览器权限。'); }
  }, options);
  web.addEventListener('click', async () => {
    try {
      if (scope.fullscreenElement === screen) await document.exitFullscreen();
      if (inPip()) await leavePip();
      setWeb(!screen.classList.contains('web-fullscreen'));
      web.focus({ preventScroll: true });
    } catch { announce('暂时无法切换网页全屏。'); }
  }, options);
  root.addEventListener('keydown', event => {
    if (guide.open || !screen.classList.contains('web-fullscreen')) return;
    if (event.key === 'Escape') {
      setWeb(false);
      web.focus({ preventScroll: true });
    } else if (event.key === 'Tab') {
      const last = Array.from(controls.querySelectorAll<HTMLElement>('button:enabled,input:enabled,select:enabled'))
        .filter(item => item.getClientRects().length).at(-1);
      if (!last) return;
      if (event.shiftKey && scope.activeElement === seek) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && scope.activeElement === last) {
        event.preventDefault();
        seek.focus();
      }
    }
  }, options);
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else {
        if (inPip()) await leavePip();
        if (document.fullscreenEnabled) await screen.requestFullscreen();
        else video.webkitEnterFullscreen?.();
        setWeb(false);
      }
    } catch { announce('视频就绪后可以进入全屏。'); }
  }, options);
  document.addEventListener('fullscreenchange', () => {
    label(fullscreen, '全屏', scope.fullscreenElement === screen);
  }, options);
  document.addEventListener('visibilitychange', markProgress, options);
  const destroy = () => {
    setWeb(false);
    if (guide.open) guide.close();
    listeners.abort();
    unload();
  };
  return { play, destroy, setLoop, setView: subtitle.setView };
}
