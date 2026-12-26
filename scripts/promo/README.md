# RateBucket 宣传片制作记录

[成片时间表与原策划](../../docs/mascot-companion/promo-plan.md) · [逐帧时间表](timing.json)

两支 50 秒影片已经合成在 `output/RateBucket-PV`。浏览器直接打开目录里的 `index.html` 即可使用章节和语言切换。单独复制 MP4 也可以播放。成片不需要连接网络、登录或加载扩展。

## 换账号后继续剪辑

同一台机器可直接在项目根目录工作。本地修订版留档 `output/playwright/RateBucket-PV-20261226-four-voices.zip` 保存了文件库置顶版的两套界面图层、角色与动作代码、作者选定的四段人声、操作音、配乐、时间表和制作脚本。归档只用于本地续做。它和工作目录 `output/playwright/pv` 均由 Git 忽略。如果要清理工作目录，先单独备份归档。

想复现成片时，在项目内另建一个空文件夹并把归档解压进去。进入解压根目录，直接从下方“重渲染”开始。归档里的界面取样已经固定。需要改用更新后的扩展界面时，再回完整仓库重新采集。

## 环境与内容

- 本次使用 Node.js、项目已有的 esbuild 0.21.5、Playwright 和 Chromium。驱动优先取自 Node 依赖，也可以从本机 Python 的 Playwright 中读取。播放检查使用支持 H.264 和 AAC 的 Google Chrome。
- 混音使用 Python 3、NumPy，编码与检查使用 FFmpeg 和 ffprobe。原始画面固定为 1920 × 1080。标题字体使用 Noto Serif SC 和 Georgia，界面按扩展样式显示。换机器时需核对替代字体的字宽。
- `capture.mjs` 在离线页面中实例化当前的 `UsageWidget`，用固定额度和手账进度演示操作。开场的旧界面从 Git 对象 `c05b17f` 读取。采集无需切换分支，也不会改写 `dist` 或读取个人使用记录。
- 镜头只取套餐的两个用量窗口和文件库空间，按固定的卡片标识查找星标。采集时会检查置顶前后顺序。中英文字幕均注明示例数据。更换演示账号时，保留真实单位，避免把共享额度折算成任务次数。
- `film.js` 负责开头和结尾。`panel.js`、`plates.js` 负责展开、置顶和折叠。`moments.js` 负责表情、手账与击掌。`performance.js` 使用项目的 `MascotRenderer` 和动作逻辑在每帧重新绘制人物。`sky.js`、`paint.js`、`effects.js` 负责风景、排字、光标和星光。
- `timing.json` 用从 0 开始的帧号记录声画落点。掌心接触在帧号 2500，对应 41.6667 秒。音乐、操作音和掌心轻碰声沿用 Sound 素材，小千寻的四段反应音采用作者提供的录音。

## 更新界面与声音

只调整字幕或镜头时可跳过这两步。下面的命令均为 PowerShell，从工作根目录执行。

```powershell
# 仅在完整仓库中更新中英文界面，设备像素比为 4
node scripts/promo/capture.mjs 4
# 改动配乐、音量或声音落点时重做混音
python scripts/promo/soundtrack.py
```

界面保存在 `output/playwright/pv/zh-CN` 与 `output/playwright/pv/en`。`output/playwright/pv/audio` 保存 48 kHz 的声音素材和立体声混音 `mix.wav`。

| 素材 | 用途 |
| --- | --- |
| `score.wav` 和 `fx.wav` | 八音盒与电子配乐、界面操作音和星光声 |
| `reactions/05-wake-up-en.wav` | 2.32 秒，眨眼苏醒 |
| `reactions/06-shy-laugh-en.wav` | 27.93 秒，触碰后 26 帧轻笑 |
| `reactions/07-expecting-highfive-en.wav` | 40.07 秒，抬手等击掌 |
| `reactions/08-highfive-success-en.wav` | 41.92 秒，击掌后 15 帧回应 |
| `palm.wav` | 帧号 2500 的掌心轻碰，指尖声稍后几毫秒落下 |

两版共用这四段录音。输入 WAV 是从同名 MP3 完整解码的 48 kHz 单声道素材，原件保留在作者手中。脚本按实际出声相对文件起点的偏移对齐，四段分别为 55、55、195、50 毫秒。更换素材时应重新确认偏移。本地短片 `output/playwright/pv/review/RateBucket-four-voices.mp4` 可连看四处动作和配音。

本机还保留两种语言各三段已编码的画面时，改完混音后直接运行以下命令即可复用原画面。仅从归档恢复时，先按下节重渲染。

```powershell
node scripts/promo/deliver.mjs
node scripts/promo/check.mjs
```

## 重渲染

先抽看想修改的帧，PNG 会写入 `output/playwright/pv/review`。

```powershell
node scripts/promo/render.mjs zh-CN 140,540,1050,1375,1650,1905,2500,2511,2880 1920
node scripts/promo/render.mjs en 140,540,1050,1375,1650,1905,2500,2511,2880 1920
```

正式输出按帧号分为三段，起点包含在内，终点留给下一段。各段可单独重跑。合成时复用已经编码好的视频，只编码一次音频。

```powershell
foreach ($language in @("zh-CN", "en")) {
  foreach ($cut in @(@(0, 900), @(900, 1790), @(1790, 3000))) {
    node scripts/promo/render.mjs $language movie 1920 $cut[0] $cut[1]
    if ($LASTEXITCODE -ne 0) { throw "片段导出中断 $language $cut" }
  }
  node scripts/promo/deliver.mjs $language
  if ($LASTEXITCODE -ne 0) { throw "成片检查未通过 $language" }
}
node scripts/promo/check.mjs
```

## 复核

`deliver.mjs` 会检查各段帧数、画面尺寸、编码、色彩、成片音画时长和全部 3,000 个视频时间戳，再完整解码并生成同名封面。`check.mjs` 会离线打开双语页，检查暂停时保留击掌位置、播放中续播、章节跳转、英语入口、手机和桌面宽度以及播放到片尾。检查报告留在 `output/playwright/pv`。

人工审片先静音看一遍手势和读数，再打开声音检查首次眨眼、扶框轻笑、掌心轻碰与回应。中英文面板的行高有差异，光标落点应跟随各自的图层坐标。输出与扩展安装包分开保存。
