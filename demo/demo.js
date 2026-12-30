const get = selector => document.querySelector(selector);
const player = get('a5fx-player');
const input = get('#file');
const dialog = get('dialog');
const sample = player.src;
function notify(text) { get('#importStatus').textContent=text; }
get('#theme').onclick = () => {
  const light = document.documentElement.dataset.theme === 'dark';
  const theme = light ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  get('#theme').setAttribute('aria-label', light ? '切换深色主题' : '切换浅色主题');
  get('#logo').src = './logo-' + theme + '.png';
  player.setAttribute('theme', theme);
};

function showFile(file) {
  if (!file) return;
  // Drop only the sample's automatic loop, keep an explicit local selection.
  if (player.src === sample) player.removeAttribute('loop');
  player.loadFile(file);
  get('#title').textContent = file.name;
  get('#details').textContent = '本地视频　·　' + (file.size / 1048576).toFixed(1) + ' MB';
  get('#chapters').hidden = get('#badge').hidden = true;
  get('#restore').hidden = false;
  // The component displays playback errors and retry controls.
  player.play().catch(() => {});
}

get('#open').onclick = () => input.click();
input.onchange = () => { handleFiles([...input.files]); input.value = ''; };
get('#restore').onclick = () => {
  player.src = sample;
  player.setAttribute('loop', '');
  get('#title').textContent = '花渡り';
  get('#details').textContent = '720p　·　24 fps　·　00:16　·　无声';
  get('#chapters').hidden = get('#badge').hidden = false;
  get('#restore').hidden = true;
};
window.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  get('#drop').hidden = false;
});
window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) get('#drop').hidden = true;
});
window.addEventListener('drop', event => {
  event.preventDefault();
  get('#drop').hidden = true;
  handleFiles([...event.dataTransfer.files]);
});
for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = async () => {
    const video = player.video;
    const mode = button.dataset.mode;
    player.setView(mode);
    try { await player.play(); } catch { return; }
    if (video === player.video && mode !== 'full' && player.src===sample && !player.subtitleState?.name) video.currentTime = mode === 'dual' ? 0 : 8;
  };
}
get('#embed').onclick = () => {
  get('#copy').textContent = '复制代码';
  dialog.showModal();
};
get('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(get('code').textContent);
    get('#copy').textContent = '已复制';
  } catch {
    window.getSelection().selectAllChildren(get('code'));
    get('#copy').textContent = '已选中，请手动复制';
  }
};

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
