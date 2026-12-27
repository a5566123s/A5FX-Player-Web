const get = selector => document.querySelector(selector);
const player = get('a5fx-player');
const input = get('#file');
const dialog = get('dialog');
const sample = player.src;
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
  player.removeAttribute('loop');
  player.loadFile(file);
  get('#title').textContent = file.name;
  get('#details').textContent = '本地视频　·　' + (file.size / 1048576).toFixed(1) + ' MB';
  get('#chapters').hidden = get('#badge').hidden = true;
  get('#restore').hidden = false;
  // The component displays playback errors and retry controls.
  player.play().catch(() => {});
}

get('#open').onclick = () => input.click();
input.onchange = () => { showFile(input.files[0]); input.value = ''; };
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
  showFile(event.dataTransfer.files[0]);
});
for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = async () => {
    const video = player.video;
    const mode = button.dataset.mode;
    player.setView(mode);
    try { await player.play(); } catch { return; }
    if (video === player.video && mode !== 'full') video.currentTime = mode === 'dual' ? 0 : 8;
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
