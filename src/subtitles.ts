export interface SubtitleState {
  name: string;
  size: string;
  fonts: { persistent: boolean; cached: number; embedded: number;
    required: { name: string; usage: string; source: string; family?: string }[] };
}
interface Engine {
  step(direction: number): boolean;
  readonly stepPending?: boolean;
  remove(): void;
  fonts(files: File[], remember: boolean): Promise<void>;
  subtitle(file: File): Promise<void>;
  state(): SubtitleState;
}
export type SubtitleFactory = (context: {
  root: ShadowRoot; video: HTMLVideoElement; file?: File; signal: AbortSignal;
  notify(message: string, error?: boolean): void;
}) => Promise<Engine>;
type Host = HTMLElement & {constructor: Function & {subtitleFactory?: SubtitleFactory}};

const base = (document.currentScript as HTMLScriptElement | null)?.src || import.meta.url;
let loading: Promise<void> | undefined;
async function factory(host: Host) {
  if (!host.constructor.subtitleFactory) {
    const path = host.getAttribute('subtitle-module') || new URL('./a5fx-subtitles.js', base).href;
    loading ??= new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = path;
      script.onload = () => {script.remove();resolve()};
      script.onerror = () => {script.remove();reject(Error('无法载入字幕模块，请检查本地文件或脚本路径。'))};
      document.head.append(script);
    }).finally(() => {loading = undefined});
    await loading;
  }
  if (!host.constructor.subtitleFactory) throw Error('找不到 A5FX 字幕引擎。');
  return host.constructor.subtitleFactory;
}

export function subtitleSession(root: ShadowRoot, video: HTMLVideoElement, file?: File) {
  const host = root.host as Host;
  const lifetime = new AbortController();
  const {signal} = lifetime;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.getElementById(id) as T;
  const dialog = $<HTMLDialogElement>('subtitleSettings');
  const remember = $<HTMLInputElement>('remember');
  let engine: Engine | undefined;
  let creating: Promise<Engine> | undefined;
  let queue = Promise.resolve();
  const notify = (message: string, error = false) => {
    if (signal.aborted) return;
    $('engineStatus').textContent = message;
    $('engineStatus').classList.toggle('bad', error);
    $('trackSummary').textContent = error ? message : engine?.state().name || 'ASS · SRT';
    if (error) host.dispatchEvent(new CustomEvent('subtitleerror',{detail:message}));
  };
  function start() {
    creating ??= factory(host).then(make => {
      signal.throwIfAborted();
      return make({root, video, file, signal, notify});
    }).then(value => {
      signal.throwIfAborted();
      return engine = value;
    }).catch(error => {creating=undefined;throw error});
    return creating;
  }
  function schedule(work: (api: Engine) => Promise<void> | void) {
    const job = queue.then(async () => {
      signal.throwIfAborted();
      notify('正在载入…');
      const api = await start();
      await work(api);
      signal.throwIfAborted();
      notify('');
      host.dispatchEvent(new CustomEvent('subtitlechange',{detail:api.state()}));
    });
    queue = job.catch(error => {notify(error.message, true)});
    return job;
  }
  function loadSubtitle(f: File) {
    return schedule(api => api.subtitle(f));
  }
  function addFonts(files: File[], cache = remember.checked) {
    return schedule(api => api.fonts(files, cache));
  }
  function clear() {return schedule(api => api.remove())}
  for (const id of ['ass','fontFiles']) {
    const input = $<HTMLInputElement>(id);
    input.onchange = () => {
      const files = Array.from(input.files || []);
      input.value = '';
      if (files.length) void (id==='ass'?loadSubtitle(files[0]):addFonts(files)).catch(()=>{});
    };
  }
  $('removeTrack').onclick = () => {void clear().catch(()=>{})};
  const open = (fonts: boolean) => {
    $('trackTab').setAttribute('aria-pressed',String(!fonts));
    $('fontTab').setAttribute('aria-pressed',String(fonts));
    $('trackPanel').hidden = fonts;
    $('fontPanel').hidden = !fonts;
    if (!dialog.open) dialog.showModal();
    if (fonts && !creating) void schedule(()=>{}).catch(()=>{});
  };
  $('manageTrack').onclick = $('trackTab').onclick = () => open(false);
  $('manageFonts').onclick = $('fontTab').onclick = () => open(true);
  $('done').onclick = () => dialog.close();
  dialog.onkeydown = event => event.stopPropagation();
  for (const [id,unit] of [['delay',' ms'],['textScale','%']]) {
    const field = $<HTMLInputElement>(id);
    field.oninput = () => {$(id+'Value').textContent = field.value+unit};
  }
  return {
    loadSubtitle, addFonts, clear, open, state:()=>engine?.state() ?? null,
    step:(d:number)=>engine?.step(d) ?? false,
    stepPending:()=>engine?.stepPending ?? false,
    destroy(){ if(dialog.open)dialog.close(); lifetime.abort(); }
  };
}
