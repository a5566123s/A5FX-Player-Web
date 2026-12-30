# A5FX Player · Chrome 扩展

0.3.0 · 桌面 Chrome 116 及以上 · Manifest V3

[直接下载 A5FX-Player-Chrome-0.3.0.zip](https://github.com/a5566123s/A5FX-Player-Web/releases/download/chrome-v0.3.0/A5FX-Player-Chrome-0.3.0.zip) · [查看 chrome-v0.3.0 发布页](https://github.com/a5566123s/A5FX-Player-Web/releases/tag/chrome-v0.3.0)

请下载发布页「Assets」中的扩展 ZIP 附件。GitHub 自动生成的「Source code」压缩包仅包含源码，需要构建后才能加载。

你可以离线播放自己的视频，也可以在哔哩哔哩普通视频页按需开启字幕工具栏。两种入口均支持放大画面里的硬字幕、双语对照和暂停逐帧。0.3.0 新增的 ASS、SRT 外挂字幕和字体管理仅用于扩展的本地播放页。B 站页面继续使用原有工具栏。

![在 Chrome 扩展中播放《花渡り》，同时查看完整画面和左右两列放大的字幕](../docs/chrome-player.jpg)

## 安装扩展

1. 将扩展 ZIP 解压到准备长期保留的目录，找到直接包含 `manifest.json` 的文件夹。
2. 在 Chrome 地址栏输入 `chrome://extensions/`，开启「开发者模式」。
3. 点击「加载已解压的扩展程序」，在目录选择窗口中选中刚才找到的文件夹。从源码构建时，选择 `extension/dist/`。

如果 Chrome 已加载同一个目录，可以点击扩展卡片的「重新加载」，然后刷新已打开的 B 站页面或重新打开本地播放页。

## 打开播放器与快捷键

在新标签页或普通网页点击扩展图标，可打开本地播放页。在 `https://www.bilibili.com/video/` 下，点击图标可开关 B 站工具栏。

| 操作 | Windows / Linux | macOS |
| --- | --- | --- |
| 在任意页面打开本地播放器 | Alt + Shift + L | Option + Shift + L |
| 执行扩展图标的操作 | Alt + Shift + V | Option + Shift + V |
| 在本地播放页选片或换片 | O | O |

快捷键冲突时，可在 `chrome://extensions/shortcuts` 重新设置。同一窗口再次打开本地播放器时会回到已有标签页，保留正在播放的文件和进度。

## 播放自己的视频

点击「打开本地视频」或拖入视频，可同时选一个 UTF-8 编码的 ASS 或 SRT 字幕文件，以及多个 TTF、OTF 或字体 ZIP 文件。点「字幕 → 外挂字幕」调节时间和画布大小，点「字幕 → 字体管理」补充字体或选择替代字体。播放时可以拖入另一个文件换片，或点击文件名旁的 × 关闭视频。点击右上角的键盘按钮可查看播放快捷键。主题默认跟随系统，手动切换后会记住选择。

- 播放器下方可快速切换完整画面、上下对照、左右对照。播放器工具栏的字幕面板还可以单独放大顶部、底部、左侧、右侧并调节倍率。
- 暂停后显示精细时间轴。点按前后帧按钮单步查看，长按连续逐帧。支持画中画、网页全屏和系统全屏，具体能力取决于浏览器。
- 视频由本机 Chrome 解码。文件扩展名不能保证画面和声音都能播放，尤其是 MKV、HEVC 等组合。此版未内置转码器。建议用网页全屏观看外挂字幕。
- 本地页使用浏览器文件选择器或拖放读取用户选定的文件，无需开启「允许访问文件网址」。文件不会上传。页面在本地保存主题和用户选择缓存的字体，换片或关闭时释放旧文件的 Blob URL。

在本地播放器的「字幕 → 外挂字幕」面板勾选「循环播放」即可重复当前视频。Chrome 使用原生循环。

## B 站工具栏

在普通投稿的画面出现后点击扩展图标。点击品牌可收起字幕设置。网页全屏或浏览器全屏时，移动鼠标显示悬浮工具栏。点击 × 或再次点击图标退出。跨视频导航或网站重建视频元素时，工具栏会退出。

扩展仅申请 `activeTab` 和 `scripting`，不申请常驻网站权限。B 站继续处理视频来源、清晰度、进度、弹幕和独立 CC 字幕。工具栏使用 Shadow DOM 隔离，复用原视频，单独放大顶部或底部使用 CSS，双排和竖排共用一个画布。本地播放页的播放器代码不会注入 B 站。

## 从源码构建

使用 Node.js 22.12 或更高版本，先在仓库根目录安装共享引擎依赖，再进入 `extension/` 安装扩展依赖并打包。

```sh
npm ci
cd extension
npm ci
npm run package
```

只需生成可加载目录时，在 `extension/` 运行 `npm run build`，产物位于 `dist/`。`npm run package` 还会按文件清单生成 `artifacts/A5FX-Player-Chrome-<版本>.zip`，并检查版本、权限、许可和压缩内容。ZIP 仅包含运行所需文件和许可。

构建使用仓库根目录的播放器源码和品牌图标。封面 `src/lake.webp` 来自项目样片《花渡り》的无字幕湖景。构建产物可独立运行，无需 CDN。

## 运行测试

完成上面的两次 `npm ci` 后，在 `extension/` 执行以下命令。安装 Chromium 时需要联网。

```sh
npx playwright install chromium
npm test
```

`npm test` 在隔离的 Chromium 中验证断网选片、拖放、换片、异常恢复、标签页复用、七种视图、逐帧、主题、网页全屏、布局和资源释放，并用本地模拟页面验证 B 站工具栏的开关与清理。

在 `extension/` 运行 `npm run test:bili` 可执行 B 站实站测试。该命令会联网，以访客身份打开[中日双语片段](https://www.bilibili.com/video/BV1yGHFenEVc/)和[中英科普视频](https://www.bilibili.com/video/BV1Ns411G7gJ/)。页面改版或登录提示可能影响用例。

## 验证范围

0.3.0 的 B 站工具栏回归验证使用本地模拟页面，未运行实站测试。

## 许可

参见 [LICENSE](../LICENSE) 和构建包内的第三方声明。
