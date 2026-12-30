import '../../src/index.ts';

const get = selector => document.querySelector(selector);
const welcome = get('#welcome');
const input = get('#file');
const stage = get('#stage');
const message = get('#message');
const guide = get('dialog');
const pageTitle = document.title;
const modeButtons = document.querySelectorAll('[data-mode]');
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
let player;
let noticeTimer;

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  get('#logo').src = 'logo-' + theme + '.png';
  const label = theme === 'light' ? '切换深色主题' : '切换浅色主题';
  get('#theme').setAttribute('aria-label', label);
  get('#theme').title = label;
  player?.setAttribute('theme', theme);
}
function followSystem() {
  const saved = localStorage.getItem('theme');
  setTheme(saved === 'dark' || saved === 'light' ? saved : systemTheme.matches ? 'dark' : 'light');
}
followSystem();
systemTheme.addEventListener('change', followSystem);
get('#theme').onclick = () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  localStorage.setItem('theme', theme);
  setTheme(theme);
};
get('#version').textContent = 'Chrome  ·  ' + chrome.runtime.getManifest().version;
get('#keys').onclick = async () => {
  const shortcut = (await chrome.commands.getAll()).find(command => command.name === 'open-local')?.shortcut;
  get('#shortcut').textContent = shortcut || '未设置';
  guide.showModal();
};

function notify(text) {
  clearTimeout(noticeTimer);
  message.textContent = text;
  message.hidden = !text;
  if (text) noticeTimer = setTimeout(() => { message.hidden = true; }, 5500);
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '';
  const parts = [Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60];
  if (seconds >= 3600) parts.unshift(Math.floor(seconds / 3600));
  return parts.map(n => String(n).padStart(2, '0')).join(':');
}

function formatSize(bytes) {
  const gb = bytes >= 1024 ** 3;
  return (bytes / 1024 ** (gb ? 3 : 2)).toFixed(gb ? 2 : 1) + (gb ? ' GB' : ' MB');
}

// The component owns the sole blob URL, including revocation on detach or replacement.
const viewObserver = new MutationObserver(syncViews);
function syncViews() {
  const selected = player?.shadowRoot.querySelector('[data-view][aria-pressed=true]')?.dataset.view;
  for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === selected));
}
for (const button of modeButtons) {
  button.onclick = () => {
    player.setView(button.dataset.mode);
    player.video.focus({ preventScroll: true });
  };
}

function closeVideo() {
  viewObserver.disconnect();
  player?.remove();
  player = undefined;
  get('#info').hidden = get('#open').hidden = true;
  get('#name').textContent = get('#name').title = get('#details').textContent = '';
  document.title = pageTitle;
  welcome.hidden = false;
  welcome.focus({preventScroll: true});
}

function showFile(file) {
  if (!file) return;
  if (!file.size) return notify('文件为空，请重新选择视频。');
  if (!file.type.startsWith('video/') && !/\.(mp4|mov|webm|m4v|mkv|ogv|avi)$/i.test(file.name)) {
    return notify('请选择视频文件，或将视频拖到页面中。');
  }
  notify('');
  if (guide.open) guide.close();
  viewObserver.disconnect();
  const current = player ?? document.createElement('a5fx-player');
  player = current;
  current.setAttribute('theme', document.documentElement.dataset.theme);
  current.loadFile(file);
  if (!current.isConnected) stage.append(current);
  const video = current.video;
  const size = formatSize(file.size);
  welcome.hidden = true;
  get('#info').hidden = get('#open').hidden = false;
  get('#name').textContent = get('#name').title = file.name;
  get('#details').textContent = size;
  document.title = file.name + ' · A5FX Player';

  function unsupported() {
    if (player?.video !== video) return;
    closeVideo();
    notify('Chrome 无法解码这个视频，请检查文件或尝试其他编码。');
  }
  video.addEventListener('error', unsupported, {once:true});
  video.addEventListener('loadedmetadata', () => {
    if (player?.video !== video) return;
    if (!video.videoWidth) return unsupported();
    get('#details').textContent = [video.videoWidth + ' × ' + video.videoHeight,
      formatDuration(video.duration), size].filter(Boolean).join('　·　');
  }, {once:true});
  // The player can also change modes via its own subtitle panel.
  viewObserver.observe(current.shadowRoot.querySelector('[data-subtitle-panel]'), {
    subtree: true, attributes: true, attributeFilter: ['aria-pressed','data-view']
  });
  syncViews();
  // The player displays its own retry button if the browser blocks autoplay.
  current.play().catch(() => {});
  video.focus({preventScroll: true});
}

welcome.onclick = get('#open').onclick = () => input.click();
get('#close').onclick = closeVideo;
input.onchange = () => {
  const files = [...input.files];
  input.value = '';
  handleFiles(files);
};
window.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey || event.ctrlKey || event.metaKey ||
      event.repeat || guide.open || player?.shadowRoot.querySelector('dialog[open]')) return;
  if (event.key.toLowerCase() === 'o') {
    event.preventDefault();
    input.click();
  }
});

const drop = get('#drop');
window.addEventListener('dragover', event => {
  event.preventDefault();
  const hasFile = event.dataTransfer.types.includes('Files');
  drop.hidden = !hasFile;
  event.dataTransfer.dropEffect = hasFile ? 'copy' : 'none';
});
window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) drop.hidden = true;
});
window.addEventListener('drop', event => {
  event.preventDefault();
  drop.hidden = true;
  handleFiles([...event.dataTransfer.files]);
});

async function handleFiles(files) {
  const videos = files.filter(f=>f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv|ogv|avi)$/i.test(f.name));
  const tracks = files.filter(f=>/\.(ass|ssa|srt)$/i.test(f.name));
  const fonts = files.filter(f=>/\.(ttf|otf|zip)$/i.test(f.name));
  if (videos.length>1) return notify('请一次拖入一个视频。');
  if (tracks.length>1) return notify('请一次选择一个字幕文件。');
  if (files.length!==videos.length+tracks.length+fonts.length) return notify('请选择视频文件、ASS / SRT 或字体。');
  if (videos.length && !videos[0].size) return notify('文件为空，请重新选择视频。');
  notify('');
  if (videos.length) showFile(videos[0]);
  if (!player) return notify('请先选择视频文件，或将视频和字幕一起拖入。');
  const target=player, media=player.video;
  try {
    if(fonts.length) await target.addFonts(fonts);
    if(media!==target.video || player!==target) return;
    if(tracks.length) await target.loadSubtitle(tracks[0]);
  } catch(e) {
    if(player===target && target.video===media && e.name!=='AbortError') notify(e.message);
  }
}
