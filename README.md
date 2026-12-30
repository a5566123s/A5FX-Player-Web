# A5FX Player Web

**Web 1.0.0-alpha.2** · [在线演示](https://www.wrp.name/a5fx-player/) · [npm 包](https://www.npmjs.com/package/a5fx-player) · [Chrome 扩展 0.3.0](https://github.com/a5566123s/A5FX-Player-Web/releases/tag/chrome-v0.3.0) · [MITNC-1.0 源码可用许可](LICENSE)

将视频、ASS / SRT 字幕和字体一起拖入播放器，离线欣赏 OP、ED 和逐帧特效。也可把播放器嵌入自己的网页。每个实例只用一个 `<video>`。你可以看完整画面，也可以放大顶部、底部、左侧或右侧字幕，或同时对照上下两行、左右两列。

![A5FX Player 播放示例，暂停后可查看时间轴和逐帧控件](docs/player.png)

## 离线体验

下载[独立版 ZIP](https://github.com/a5566123s/A5FX-Player-Web/releases/download/v1.0.0-alpha.2/A5FX-Player-Web-1.0.0-alpha.2-standalone.zip)，解压并打开 `standalone/index.html`。点「打开视频」多选视频、一个 UTF-8 编码的 ASS 或 SRT 和字体文件，也可以一起拖入。播放中可单独添加或更换字幕与字体。

- 「字幕 → 外挂字幕」可以移除字幕，调节延迟和文字大小。默认延迟为零。字幕按原片分辨率渲染，最高 4K，也可限制到 1080p 或 720p，视频画质不变。
- 「字幕 → 外挂字幕 → 循环播放」可开启、关闭单片循环。WebKit 会为符合条件的本地 MP4 启用连续缓冲。Chrome 以及不满足条件的文件沿用原生循环。
- 「字幕 → 字体管理」列出实际文字所需的字体，纯绘图引用不计入缺失数。支持 ASS 内嵌字体、TTF、OTF 和字体 ZIP，可为当前字幕手动指定替代字体。不会改写字幕文件。
- 导入的字体默认临时使用。可在导入前勾选缓存，或在字体库中单独保存和删除。缓存依赖浏览器的 IndexedDB，按来源隔离，Web 和扩展不共享。内嵌字体随字幕加载。
- 普通中文 SRT 可以使用系统字体。ASS 特效请尽量提供原字体。当前没有字体子集化或从视频容器提取字幕的功能。
- 播放带外挂字幕的视频时请选择网页全屏。系统画中画和部分系统全屏只显示视频。

## Chrome 扩展

[下载 Chrome 扩展 ZIP · v0.3.0](https://github.com/a5566123s/A5FX-Player-Web/releases/download/chrome-v0.3.0/A5FX-Player-Chrome-0.3.0.zip) · [截图、使用说明与源码](extension/)

桌面 Chrome 116 及以上版本可用。解压 ZIP，在 `chrome://extensions/` 开启「开发者模式」，点击「加载已解压的扩展程序」，选择直接包含 `manifest.json` 的文件夹。

- **播放本地视频**　在新标签页点击扩展图标，选择视频或拖入文件。可以同时导入字幕和字体，视频不会上传。在任意网页按 `Alt + Shift + L`（macOS 为 `Option + Shift + L`）可直接打开播放器。
- **观看 B 站视频**　在哔哩哔哩普通视频页点击同一图标，打开字幕放大、双语对照和逐帧工具栏。再次点击即可关闭。外挂字幕和字体管理仅用于本地播放页。

## 快速接入

### CDN 引入

将以下 HTML 复制到网页中，并将 `./movie.mp4` 替换为你的视频路径，无需 npm 安装或手动下载脚本。此示例使用官网 CDN，版本固定为 `1.0.0-alpha.2`。以下单文件版内含字幕引擎。升级时请同时更新 URL 和 `integrity` 校验值。

```html
<script defer
  src="https://www.wrp.name/a5fx-player/a5fx-player-1.0.0-alpha.2.full.js"
  integrity="sha384-zkQefmFlmAfL1apNLJgBBESTzAZs6+EfxOyoWJp+7o2PxQmLhpubuLeANogCybla"
  crossorigin="anonymous"></script>
<a5fx-player src="./movie.mp4"></a5fx-player>
```

### npm 安装

当前预览版为 `1.0.0-alpha.2`。

```sh
npm install https://github.com/a5566123s/A5FX-Player-Web/releases/download/v1.0.0-alpha.2/a5fx-player-1.0.0-alpha.2.tgz
```

该命令安装 GitHub Release 中的固定版本，下载后也可使用本地 .tgz 文件安装。

在客户端 JavaScript 入口导入组件，SSR 项目仅在浏览器端执行此导入。

```js
import 'a5fx-player';
import 'a5fx-player/a5fx-subtitles.js'; // 需要外挂字幕时导入
```

在页面中添加 `<a5fx-player src="./movie.mp4"></a5fx-player>`，并替换视频路径。

### 直接引入

使用 Node.js 22.12 或更新版本，在本目录执行 `npm ci` 和 `npm run build`。运行 `python3 scripts/pack-standalone.py` 可在 `artifacts/` 中生成离线 ZIP。

把 `dist/a5fx-player.js` 和 `dist/a5fx-subtitles.js` 放在同一目录。默认按需加载字幕模块，路径可用组件属性 `subtitle-module` 指定。单文件接入只需使用 `dist/a5fx-player.full.js`。若有内容安全策略，Web 环境需允许对应脚本、Blob Worker 和 WebAssembly。

```html
<script defer src="./a5fx-player.js"></script>
<a5fx-player src="./movie.mp4"></a5fx-player>
```

### 连续循环

通过组件的 `loop` 属性或面板开关控制。对本地文件，先设置 `loop` 再调用 `loadFile(file)` 和 `play()` 可以直接打开连续流。播放中切换时会在原视频元素上重新绑定一次来源并恢复进度。正常回环不换源、不主动定位，也不额外创建音频或视频元素。

连续路径目前针对单视频、单音频、恒定帧率的 H.264 和 48 kHz AAC MP4，时长至少 5 秒且不足 30 分钟，另需满足分片大小、关键帧和时间表约束。暂不覆盖 VFR、分段 MP4、多音轨和远程 URL。WebKit 需支持 MediaSource 或 ManagedMediaSource，后者使用期间可能限制远程投播。解析或缓冲失败时回退到原生路径。AAC 按整包取舍，边缘不足半包的内容可能变化。

连续模式中 `player.video.currentTime` 与 `duration` 描述底层扩展的媒体时间轴，进度条和字幕仍按单片位置显示。原生循环时两个时间值维持浏览器语义。

## 自带示例

构建后，用桌面浏览器打开 `standalone/index.html` 即可离线试玩。示例包含一段 16 秒的无声短片。点「上下对照」从头播放，点「左右对照」跳到第 8 秒，点「完整画面」保留当前进度。

点「打开视频」或拖入本地文件。视频只在设备上读取，切换文件或移除组件时会释放临时网址。支持的封装和编码取决于浏览器与设备。七种视图同时支持画面中的硬字幕与外挂字幕。

## 嵌入配置

每个元素独立运行，快捷键只响应当前聚焦的播放器。控件使用 Shadow DOM。外部容器控制宽度，圆角可用 `a5fx-player { --a5fx-radius: 12px }` 调整。网页全屏使用固定定位，建议避免给上层容器设置 `transform` 或 `filter`。

有多个转码版本时，可同时提供 H.264 和 AV1。各版本应使用相同的时间轴。

```html
<a5fx-player
  src="./h264-2m.mp4" src-4m="./h264-4m.mp4"
  src-av1="./av1-2m.mp4" src-av1-4m="./av1-4m.mp4"
  theme="dark" loop>
</a5fx-player>
```

| 属性 | 说明 |
| --- | --- |
| `src` | 主视频地址。配置多编码时用作 H.264 备用源，单文件不限编码 |
| `src-4m` | 可选的 H.264 高码率源 |
| `src-av1`、`src-av1-4m` | 可选的 AV1 版本。浏览器声明支持时优先尝试，遇到不支持或解码错误会尝试 H.264 |
| `poster` | 播放前的封面。视频在首次播放时加载 |
| `theme` | `dark`、`light` 或 `auto`，省略时跟随系统 |
| `subtitle-module` | 外挂字幕模块地址，默认在播放器脚本同目录查找 `a5fx-subtitles.js` |
| `loop` | 存在时循环播放 |
| `crossorigin` | 可设为 `anonymous` 或 `use-credentials`，需视频服务器允许跨域访问 |

跨域文件未启用 CORS 时，动态环境光可能无法读取视频颜色，组件会保留默认背景。要支持流畅跳转，视频服务器应支持 HTTP Range。

## JavaScript 与 TypeScript

浏览器端也可加载 `dist/a5fx-player.mjs`。两种入口都会注册 `a5fx-player`，选择一种即可。ES 模块使用 HTTP 服务。SSR 项目在客户端加载组件。

```js
import './dist/a5fx-player.mjs';

const player = document.querySelector('a5fx-player');
document.querySelector('#compare').onclick = async () => {
  player.setView('sides');
  await player.play();
};
```

| 接口 | 行为 |
| --- | --- |
| `player.src = url` | 设置主视频，退出本地文件模式。多编码属性独立保留，换作品时要配套更新或移除 |
| `player.loadFile(file)` | 接收 File，暂时忽略远程源和封面。由调用方开始播放 |
| `await player.loadSubtitle(file)` | 载入一个外挂字幕文件 |
| `await player.addFonts(files, { cache: true })` | 导入字体文件列表并请求缓存，临时导入可传 `cache: false` |
| `await player.removeSubtitle()` | 移除外挂字幕并释放渲染资源 |
| `player.openSubtitleSettings("fonts")` | 打开字体管理，省略参数时打开外挂字幕设置 |
| `player.subtitleState` | 查看字幕名、画布尺寸和字体匹配状态 |
| `player.play()`、`player.pause()` | 播放返回 Promise，建议在用户操作中调用并处理失败 |
| `player.setView(mode)` | 挂载并设置来源后可调用。支持 full、top、bottom、dual、left、right、sides |
| `player.video` | 原生 HTMLVideoElement，可监听播放事件或修改 currentTime。挂载前可能为 null，更换来源属性或载入文件后需重新获取 |

上下单侧使用 CSS 裁切，上下对照和竖排视图从同一个视频帧绘制到一张 Canvas。优先使用 `requestVideoFrameCallback`，回退到 `requestAnimationFrame`。暂停、页面隐藏或画中画时停止连续绘制，持续绘制过慢时降低画布分辨率。设备不支持取色时自动停用动态环境光。

## 操作

- 点「字幕」切换横排和竖排，放大倍率为 1.0–2.5 倍，两个方向分别记忆。手机竖屏优先显示放大的竖排字幕。
- 轻点画面切换播放，左右滑动定位，上下滑动调节音量。部分手机需要使用硬件音量键。
- 暂停后可查看毫秒与估算帧号。按逗号或句号逐帧，长按逐帧按钮连续移动。可变帧率视频的帧号与定位可能有偏差。
- K 播放或暂停，M 静音，W 网页全屏，F 系统全屏，P 画中画，? 打开说明。画中画与手机原生视频全屏显示原画，保留裁切请用网页全屏。

## 开发与测试

安装依赖后，可以启动本地预览。

```sh
npm run dev
```

在浏览器打开 `http://127.0.0.1:5195/`。该命令先构建再启动本地服务，修改源码后重新执行 `npm run build` 并刷新页面。

```sh
npm run typecheck
npx playwright install chromium webkit
npm test
npm run check:package
```

- `src/` 为播放器组件，`demo/` 为本地播放器外壳，`public/` 为离线演示资源。
- [`extension/`](extension/README.md) 复用播放器源码，单独安装依赖、测试并打包。扩展本地包单独生成。
- `dist/` 包含浏览器脚本、ES 模块和类型声明。`standalone/` 可整体复制或作为静态网页部署。
- `npm test` 先构建，再用 Playwright 运行 Chromium 和 WebKit 测试，使用本地 5196 端口。如 Chromium 缺少 H.264 解码器，可使用已安装的 Chrome 运行 `CHROME_CHANNEL=chrome npm test`。
- `npm run check:package` 检查打包清单及两个脚本入口的许可声明。可用 `npm pack` 在本地生成安装包。
- 可选的 `npm run sample` 会重新生成样片和封面，需 FFmpeg、libx264 以及中日文字体。样片生成脚本优先使用 Hiragino Mincho ProN 和宋体。正常构建直接使用随附的媒体。

### 验收范围

自动化测试覆盖七种视图、横竖倍率、触屏操作、暂停逐帧、离线播放、资源释放、编码回退、码率切换、多实例与网页全屏。WebKit 设备模拟无法确认真实 iPhone 上的硬件解码、系统画中画、旋转安全区或长时间播放的功耗，上线前需在真机复测。

## 许可

Copyright (c) 2026 A5FX Player contributors

A5FX 自有代码采用 [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)，属于源码可用许可。第 2 条对 Anthropic、关联方及其他列明的主体设有限制。复制或再分发时请保留版权声明、许可声明及第 2 条，具体以 `LICENSE` 原文为准。构建生成的两种 JavaScript 入口均包含完整许可。

JASSUB、libass、FriBidi、FreeType、HarfBuzz 及内置字体等第三方组件保留各自的许可。详见构建包中的 `THIRD-PARTY.txt`、[第三方声明](THIRD-PARTY-NOTICES.txt) 和[渲染器源码及构建脚本](https://github.com/a5566123s/A5FX-Player-Web/releases/download/v1.0.0-alpha.2/A5FX-Subtitle-Sources-2.5.39.zip)。
