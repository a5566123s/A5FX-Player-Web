import { subtitleSession, type SubtitleFactory, type SubtitleState } from './subtitles.js';
export type { SubtitleState } from './subtitles.js';
import template from './player.html?raw';
import css from './player.css?inline';
import { initPlayer } from './player';
import type { SubtitleView } from './subtitle-view.js';
export type { SubtitleView } from './subtitle-view.js';

const sources = ['src', 'src-4m', 'src-av1', 'src-av1-4m', 'crossorigin'];

/** A5FX Player Web. One media element and isolated controls per instance. */
export class A5FXPlayer extends HTMLElement {
  static readonly observedAttributes = [...sources, 'poster', 'theme', 'loop'];
  readonly #scope = this.attachShadow({ mode: 'open' });
  readonly #system = matchMedia('(prefers-color-scheme: dark)');
  static subtitleFactory?: SubtitleFactory;
  #subtitles?: ReturnType<typeof subtitleSession>;
  #controller?: ReturnType<typeof initPlayer>;
  #file?: File;
  #objectURL?: string;

  connectedCallback() {
    this.#system.addEventListener('change', this.#applyTheme);
    this.#mount();
  }

  disconnectedCallback() {
    this.#system.removeEventListener('change', this.#applyTheme);
    this.#release();
  }

  attributeChangedCallback(name: string, before: string | null, after: string | null) {
    if (before === after && !(name === 'src' && this.#file)) return;
    if (sources.includes(name) && name !== 'crossorigin') this.#file = undefined;
    if (!this.isConnected || !this.#scope.firstChild) return;
    if (name === 'theme') this.#applyTheme();
    else if (name === 'poster') this.#applyPoster();
    else if (name === 'loop') {
      this.video!.loop = this.hasAttribute('loop');
      this.#controller?.setLoop();
    }
    else this.#mount();
  }

  get src() { return this.#objectURL ?? this.getAttribute('src') ?? ''; }
  set src(value: string) { this.setAttribute('src', value); }

  /** Reacquire after changing the source. Null before the element is mounted. */
  get video(): HTMLVideoElement | null { return this.#scope.querySelector('video'); }

  /** Prepare a local file without uploading it or starting playback. */
  loadFile(file: File) {
    this.#file = file;
    if (this.isConnected) this.#mount();
  }

  play(): Promise<void> {
    if (!this.#controller) return Promise.reject(new Error('请先挂载播放器并指定视频。'));
    return this.#controller.play();
  }

  pause() { this.video?.pause(); }

  setView(view: SubtitleView) {
    if (!this.#controller) throw new Error('请先挂载播放器并指定视频。');
    this.#controller.setView(view);
  }

  /** Attach a local ASS, SSA or SRT file to the current media. */
  async loadSubtitle(file: File): Promise<void> {
    if (!this.#subtitles) throw Error('请先选择视频。');
    await this.#subtitles.loadSubtitle(file);
  }

  async addFonts(files: Iterable<File>, options: { cache?: boolean } = {}): Promise<void> {
    if (!this.#subtitles) throw Error('请先选择视频。');
    await this.#subtitles.addFonts([...files], options.cache);
  }

  async removeSubtitle(): Promise<void> { await this.#subtitles?.clear(); }
  get subtitleState(): SubtitleState | null { return this.#subtitles?.state() ?? null; }
  openSubtitleSettings(tab: 'track'|'fonts' = 'track') {this.#subtitles?.open(tab==='fonts')}

  #applyTheme = () => {
    const theme = this.getAttribute('theme');
    this.#scope.querySelector<HTMLElement>('.player')!.dataset.theme =
      theme === 'dark' || theme === 'light' ? theme : this.#system.matches ? 'dark' : 'light';
  };

  #applyPoster() {
    const cover = this.#scope.querySelector('img')!;
    const poster = !this.#file && this.getAttribute('poster');
    cover.hidden = !poster;
    if (poster) cover.src = poster;
    else cover.removeAttribute('src');
  }

  #release() {
    this.#subtitles?.destroy();
    this.#subtitles = undefined;
    this.#controller?.destroy();
    this.#controller = undefined;
    if (this.#objectURL) URL.revokeObjectURL(this.#objectURL);
    this.#objectURL = undefined;
  }

  #mount() {
    this.#release();
    // Only bundled constants enter the HTML parser. User URLs are set as DOM properties.
    this.#scope.innerHTML = '<style>' + css + '</style>' + template;
    const root = this.#scope.querySelector<HTMLElement>('.player')!;
    const video = this.video!;
    video.loop = this.hasAttribute('loop');
    if (this.#file) {
      this.#objectURL = URL.createObjectURL(this.#file);
    } else {
      const cors = this.getAttribute('crossorigin');
      if (cors !== null) video.crossOrigin = cors === 'use-credentials' ? cors : 'anonymous';
      root.dataset.high = this.getAttribute('src-4m') || '';
      root.dataset.av1Low = this.getAttribute('src-av1') || '';
      root.dataset.av1High = this.getAttribute('src-av1-4m') || '';
    }
    root.dataset.low = this.src;
    const cover = root.querySelector('img')!;
    cover.onerror = () => { cover.hidden = true; };
    this.#applyTheme();
    this.#applyPoster();
    if (!this.src) {
      root.querySelector<HTMLButtonElement>('[data-start]')!.hidden = true;
      root.querySelector('[data-player-status]')!.textContent = '请先选择视频';
      return;
    }
    this.#subtitles = subtitleSession(this.#scope, video, this.#file);
    this.#controller = initPlayer(root, this.#subtitles.step, this.#file, this.#subtitles.stepPending);
  }
}

if (!customElements.get('a5fx-player')) customElements.define('a5fx-player', A5FXPlayer);

declare global {
  interface HTMLElementTagNameMap { 'a5fx-player': A5FXPlayer }
}
