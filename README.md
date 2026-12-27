# A5FX Player Web

**Web 1.0.0-alpha.1** · [在线演示](https://www.wrp.name/a5fx-player/) · [npm 包](https://www.npmjs.com/package/a5fx-player) · [Chrome 扩展 0.2.0](https://github.com/a5566123s/A5FX-Player-Web/releases/tag/chrome-v0.2.0) · [MITNC-1.0 源码可用许可](LICENSE)

一个可直接嵌入网页的视频播放器，适合逐帧欣赏 OP / ED 里的特效字幕。每个实例只用一个 `<video>`。你可以看完整画面，也可以放大顶部、底部、左侧或右侧字幕，或同时对照上下两行、左右两列。

![A5FX Player 播放示例，暂停后可查看时间轴和逐帧控件](docs/player.png)

## Chrome 扩展

[下载 Chrome 扩展 ZIP · v0.2.0](https://github.com/a5566123s/A5FX-Player-Web/releases/download/chrome-v0.2.0/A5FX-Player-Chrome-0.2.0.zip) · [截图、使用说明与源码](extension/)

桌面 Chrome 116 及以上版本可用。解压 ZIP，在 `chrome://extensions/` 开启「开发者模式」，点击「加载已解压的扩展程序」，选择直接包含 `manifest.json` 的文件夹。

- **播放本地视频**　在新标签页点击扩展图标，选择视频或拖入文件。可离线使用，视频不会上传。在任意网页按 `Alt + Shift + L`（macOS 为 `Option + Shift + L`）可直接打开播放器。
- **观看 B 站视频**　在哔哩哔哩普通视频页点击同一图标，打开字幕放大、双语对照和逐帧工具栏。再次点击即可关闭。

## 快速接入

下载[独立版 ZIP](https://github.com/a5566123s/A5FX-Player-Web/releases/download/v1.0.0-alpha.1/A5FX-Player-Web-1.0.0-alpha.1-standalone.zip)，解压后打开 `standalone/index.html` 即可离线使用。

### CDN 引入

将以下 HTML 复制到网页中，并将 `./movie.mp4` 替换为你的视频路径，无需 npm 安装或手动下载脚本。此示例使用 jsDelivr，版本固定为 `1.0.0-alpha.1`。升级时请同时更新 URL 和 `integrity` 校验值。

```html
<script defer
  src="https://cdn.jsdelivr.net/npm/a5fx-player@1.0.0-alpha.1/dist/a5fx-player.js"
  integrity="sha384-QHZ2h0K78BgA/vC9VQ2am5irshj7LMl7i3ONgJcfclpkQP3JpYA6mBD7XmqzR6vJ"
  crossorigin="anonymous"></script>
<a5fx-player src="./movie.mp4"></a5fx-player>
```

### npm 安装

当前预览版为 `1.0.0-alpha.1`。

```sh
npm install a5fx-player
```

如需在 `package.json` 中锁定此版本，运行 `npm install --save-exact a5fx-player@1.0.0-alpha.1`。也可从 [GitHub Release 下载安装包](https://github.com/a5566123s/A5FX-Player-Web/releases/download/v1.0.0-alpha.1/a5fx-player-1.0.0-alpha.1.tgz)。

在客户端 JavaScript 入口导入组件，SSR 项目仅在浏览器端执行此导入。

```js
import 'a5fx-player';
```

在页面中添加 `<a5fx-player src="./movie.mp4"></a5fx-player>`，并替换视频路径。

### 直接引入

如果已有单文件脚本，可以直接使用下面的 HTML。从源码构建需要 Node.js 22.12 或更高版本，在仓库根目录运行以下命令。

```sh
npm ci
npm run build
```

将 `dist/a5fx-player.js` 复制到网页目录，粘贴下面两行并替换视频路径。组件自带样式，无需框架、额外 CSS、示例素材或后端。

```html
<script defer src="./a5fx-player.js"></script>
<a5fx-player src="./movie.mp4"></a5fx-player>
```

官网的页面装饰独立于播放器。组件和自带示例均可离线运行。

## 自带示例

构建后，用桌面浏览器打开 `standalone/index.html` 即可离线试玩。示例包含一段 16 秒的无声短片。点「上下对照」从头播放，点「左右对照」跳到第 8 秒，点「完整画面」保留当前进度。

点「打开视频」或拖入本地文件。视频只在设备上读取，切换文件或移除组件时会释放临时网址。支持的封装和编码取决于浏览器与设备。字幕视图裁切已压入视频画面的硬字幕，当前不解析外挂 ASS、SRT 或内封软字幕。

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
- [`extension/`](extension/README.md) 复用播放器源码，单独安装依赖、测试并打包。Chrome 扩展通过 GitHub Releases 发布，不包含在 npm 包中。
- `dist/` 包含浏览器脚本、ES 模块和类型声明。`standalone/` 可整体复制或作为静态网页部署。
- `npm test` 先构建，再用 Playwright 运行 Chromium 和 WebKit 测试，使用本地 5196 端口。如 Chromium 缺少 H.264 解码器，可使用已安装的 Chrome 运行 `CHROME_CHANNEL=chrome npm test`。
- `npm run check:package` 检查打包清单及两个脚本入口的许可声明。可用 `npm pack` 在本地生成安装包。
- 可选的 `npm run sample` 会重新生成样片和封面，需 FFmpeg、libx264 以及中日文字体。样片生成脚本优先使用 Hiragino Mincho ProN 和宋体。正常构建直接使用随附的媒体。

### 验收范围

自动化测试覆盖七种视图、横竖倍率、触屏操作、暂停逐帧、离线播放、资源释放、编码回退、码率切换、多实例与网页全屏。WebKit 设备模拟无法确认真实 iPhone 上的硬件解码、系统画中画、旋转安全区或长时间播放的功耗，上线前需在真机复测。

提交问题或改动前，可参阅[贡献指南](CONTRIBUTING.md)。

## 许可

Copyright (c) 2026 A5FX Player contributors

本项目采用 [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)，属于源码可用许可。第 2 条对 Anthropic、关联方及其他列明的主体设有限制。复制或再分发时请保留版权声明、许可声明及第 2 条，具体以 `LICENSE` 原文为准。构建生成的两种 JavaScript 入口均包含完整许可。
