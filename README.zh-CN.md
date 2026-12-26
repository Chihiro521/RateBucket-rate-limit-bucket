# RateBucket

[English](README.md#user-content-readme-en) | [中文](README.md#user-content-readme-zh)

RateBucket 是一个本地优先的 Chrome 扩展，用来查看 Grok、Claude、ChatGPT、Gemini、Kimi、Perplexity 和 Muse 的用量与速率限制信号。它会在支持的网站中注入一个紧凑的浮动组件，让你直接看到额度窗口、重置时间、用量 meter 和平台特定的限制信息。

[官网与交互演示](https://chihiro521.github.io/RateBucket-rate-limit-bucket/) · 项目文档继续在本 README 中查看。

本项目是独立的个人工具，不隶属于 OpenAI、Anthropic、xAI、Google、Moonshot AI、Perplexity AI。

## 项目状态

RateBucket 可以从源码本地安装，也维护了 Chrome Web Store 提交/更新材料，见 `chrome-webstore-archive/`。

当前源码版本为 v0.2.0，已发布的扩展包见 [GitHub Releases](https://github.com/Chihiro521/RateBucket-rate-limit-bucket/releases)。本次变更见 [v0.2.0 更新公告](docs/releases/v0.2.0.md) 和 [CHANGELOG.md](CHANGELOG.md)。

每次公开上架或更新前，请复核商店文案、托管隐私政策、权限说明、截图和打包视觉资源，确保它们和当前扩展行为一致。

## 它能做什么

- 在支持的 AI 网页应用上显示浮动用量组件。
- 收起时看胶囊读数，悬停查看重置时间，展开后可置顶或折叠常用额度。
- 通过平台专用 normalizer 跟踪 Grok、Claude、ChatGPT、Gemini、Kimi、Perplexity 和 Muse 的用量信号。
- Grok credits 会按一个加权总用量 bucket 展示，并把 Imagine、聊天、Grok Build 和 API 作为贡献分段显示。
- 以 meter 为粒度合并兼容快照，让 ChatGPT 多个端点的数据可以一起展示，同时在功能被禁用时替换旧的正额度。
- 展示 ChatGPT 当前工作区的订阅、ChatGPT 与 Codex 的套餐额度，以及单独的文件和功能限制。
- ChatGPT 标签页可见时每 30 秒主动查询额度，数值变化后无需重载网页即可更新。
- 保存短期本地缓存和退避状态，避免频繁失败刷新。
- 其他平台保留本地估算；ChatGPT 和 Muse 使用接口返回的额度。
- 支持英文和简体中文界面，可跟随浏览器语言，也可手动选择语言。

## 使用额度面板

- **快捷查看**　鼠标在胶囊上停留片刻，或用 Tab 聚焦它，就能看到每项读数和对应的时间。移入小笺可继续查看。打开小笺不会额外查询额度。
- **打开和摆放**　单击、轻触、按 Enter 或空格打开面板。拖动胶囊可停靠在屏幕四边。收起时回到原来的位置。按 Esc 可逐层关闭设置、小笺或面板。
- **整理常用项**　点击星标，分组按点亮顺序置顶。取消后回到默认次序。点击分组标题可折叠为摘要。点击顶部的预警数可依次定位异常项，临时展开不会改写折叠偏好。
- **查看更新状态**　ChatGPT 部分查询失败时，受影响的旧读数会标为「上次读数」。倒计时结束后等待新读数确认恢复。重试可用时，点击右上角的刷新按钮。
- **设置**　齿轮菜单可切换语言、悬停详情和界面动效，也可批量折叠、全部展开或恢复默认布局。系统偏好减少动态效果时，面板直接切换。

语言设置在各站共用。星标次序、折叠项、悬停和界面动效按平台保存在浏览器本地。ChatGPT 还会区分账号与工作空间，同名空间也各自独立。身份未确认时只能临时调整。读写失败时页面保留本次选择并提供重试。

## 小千寻的陪伴手账

轻点小千寻的帽檐、脸颊、兔兔或鞋子。按住头部左右滑动可以摸摸头，短时间内再点一下帽檐，她会伸手护帽。要移动浮窗，拖动胶囊的读数区。用键盘聚焦人物后也可以按 Enter 或空格回应。

展开面板时，小千寻会扶着侧边探出脑袋，兔兔也会跟着露头。两侧空间不足时，她会先用两只小手扒住上沿，再冒出来张望。点点手指，她会笑。上方也放不下时，她会在标题头像里追着小星星眨眼。点头像能重播。收起面板后，她会回到胶囊上。

在齿轮菜单打开 **和她玩**，可以重播 31 个动作和表情。安静、日常、活泼三档决定空闲动作和主动问候的频率。人物动画和主动台词可以分别关闭。系统开启减少动态效果时，互动会以静态画面回应。关闭台词仍保留面板预警。

同一浏览器配置中的七个平台共用一份陪伴记录。按本地日期，每天第一次主动打开面板和第一次主动互动各得 1 点好感。完成其中任一项就算一个陪伴日，间隔几天也会保留进度。

| 好感 | 新互动 | 回应方式 |
| --- | --- | --- |
| 3 | 隔空击掌 | 点一下举起的掌心 |
| 8 | 兔兔捉迷藏 | 找到肩后探出的兔耳 |
| 16 | 偷偷递纸条 | 点开信笺读完，再点一次收好 |
| 30 | 主动求摸头 | 摘帽后轻点头顶或按住抚摸 |
| 50 | 主动求抱抱 | 回应她张开的双臂，和她一起抱抱兔兔 |

也可以用手账里的按钮或键盘完成互动。在项目根目录运行 `node scripts/widget-preview/build.mjs`，打开 `output/playwright/panel/preview.html` 即可离线试用。预览可以体验全部互动，也能从第一天开始，进度只在演示页面生效。开发范围和验收记录见[本地联动计划](docs/mascot-companion/plan.md)。

## 支持的平台

| 平台 | 支持的 URL | 主要数据来源 |
| --- | --- | --- |
| Grok | `https://grok.com/*` | `grok_api_v2.GrokBuildBilling/GetGrokCreditsConfig` gRPC-web credits config |
| Claude | `https://claude.ai/*` | `/api/organizations`、`/api/organizations/{orgId}/usage` |
| ChatGPT | `https://chatgpt.com/*` | `/backend-api/conversation/init`、`/backend-api/wham/usage`、`/backend-api/files/library/storage/usage`、`/backend-api/accounts/check/...`、`/backend-api/accounts/{account_id}/remaining_balance` |
| Gemini | `https://gemini.google.com/*` | `/_/BardChatUi/data/batchexecute` 中的 `jSf9Qc` RPC |
| Kimi | `https://www.kimi.com/*` | `/apiv2/kimi.gateway.membership.v2.MembershipService/GetSubscription` |
| Perplexity | `https://perplexity.ai/*`、`https://www.perplexity.ai/*` | `/rest/rate-limit/all` |
| Muse | `https://muse.ai/*` | 通过同源 `POST /` 调用 Next.js `fetchSubscriptionAction` |

扩展也会观察页面自身对允许列表内用量端点的 fetch 响应。被观察到的响应会经过和主动刷新相同的 normalizer。
主动查询在页面内存中复用当前网页会话，最长 60 秒，不持久保存令牌或 Authorization 请求头；不再通过隐藏的 Codex analytics iframe 探测用量。

## 浏览器兼容性

RateBucket 目前只在桌面版 Chrome / Chromium 系浏览器上做过测试。

已知可用目标：

- Google Chrome / Chromium 兼容桌面版本

其他 Chromium 系浏览器理论上可能可用，但尚未系统测试。Firefox、Safari 和移动端浏览器暂不提供官方支持。

## 工作方式

RateBucket 是一个 Manifest V3 扩展：

- `content.js` 在支持的网站中运行，并负责浮动 UI。
- `mainWorldBridge.js` 在页面主世界中运行，用于在必要时观察平台 fetch 行为。
- `serviceWorker.js` 处理注入支持与旧功能缓存的一次性清理。
- 平台解析器会把原始端点结构标准化为共享的 usage snapshot。
- Grok credits 会从 gRPC-web protobuf 响应中解码，并在本地标准化为加权用量 meter。
- `chrome.storage.local` 保存标准化快照、本地估算计数、重试状态、语言、面板偏好及小千寻的陪伴记录。

项目本身不使用自有外部后端。

## Muse 额度更新

Muse 展示每周套餐的已用／剩余比例、重置倒计时，以及额外使用额度的官方词元余额文字和“从不过期”。每次刷新都使用当次返回的余额、总额和官方文字，额外词元数没有固定值，也不把内部余额数值直接换算成词元数。套餐和余额文字沿用 Muse 页面语言；组件按钮随 RateBucket 的语言设置切换。

首次打开会先检查当前登录，再显示 Muse 缓存读数。页面可见时每五秒检查缓存是否过期，成功读数复用一分钟。超时或网络故障后按 5、15、60 秒间隔自动重试，无需发送聊天消息或重新加载页面。隐藏时暂停轮询，恢复可见时继续检查，也支持手动刷新。临时查询失败会保留上次读数和查询时间并显示提示；认证失败会清空 Muse 读数及缓存，并保留较长的重试等待时间。

页面桥接从 Muse 已加载的同源脚本中识别当前 `fetchSubscriptionAction` 编号，优先扫描后加载的应用脚本，使用浏览器缓存、最多四路并发。各路独立继续扫描；新脚本到达时重新安排扫描，即使四路都在等待旧脚本，也能及时识别后加载的额度代码。找到编号立即停止并取消剩余扫描。编号缓存在当前页面内存中，服务器拒绝旧编号时重新识别一次。识别及额度请求共用十秒超时，重新安排扫描也不延长该时限；错误提示会区分接口识别、请求及响应读取阶段。被动观察只匹配已识别的额度动作，直接返回 Muse 原始响应，保留其流读取行为；仅保留标准化额度字段。

## 下载 GitHub Release

当前扩展包已作为 GitHub Release 资产发布：

- [RateBucket 最新发布版本](https://github.com/Chihiro521/RateBucket-rate-limit-bucket/releases/latest)

从 Release 页面下载 zip 资产，解压后在 `chrome://extensions` 中启用“开发者模式”，再加载解压后的扩展目录。

## 视觉设计

新版保留海军蓝、奶油纸面与金色装饰，搭配会回应触摸的小千寻。[查看她在面板旁的三种出场方式](docs/mascot-companion/three-forms.png)。如果要发布到 Chrome Web Store，或单独复用这些素材，请先确认视觉资源的权属/授权，或者替换为完全自有的品牌素材。

## 第三方知识产权说明

RateBucket 是独立项目，不隶属于 miHoYo、HoYoverse、Cognosphere 或任何相关权利方，也未获得其背书、赞助或官方认可。所有商标、角色指涉、版权和视觉 IP 均归各自权利人所有。

如果你是相关权利人，并认为本仓库中的任何视觉素材、命名或展示方式侵犯了你的权利，请通过 GitHub Issue 或 `1139524867@qq.com` 联系我。我会及时审核并移除或替换有争议的内容。

## 从源码安装

安装依赖：

```bash
npm install
```

构建扩展：

```bash
npm run build
```

在 Chrome 中加载：

1. 打开 `chrome://extensions`。
2. 启用“开发者模式”。
3. 点击“加载已解压的扩展程序”。
4. 选择生成的 `dist/` 目录。

## 开发

日常开发使用 `dev` 分支，完成验证后合并到 `master`；已发布版本通过 Git 标签和 GitHub Release 保留。

Release extension 工作流会在 `master` 更新后自动测试、构建并保存 ZIP。推送对应的 `v<版本号>` 标签会自动将同一提交的已验证 ZIP 发布到 GitHub。Chrome 应用商店使用同一个 ZIP 单独送审，审核进度以商店为准。构建产物保留 90 天。

修改 `README.en.md` 或 `README.zh-CN.md` 后，运行 `npm run docs:build` 更新仓库首页的双语 README。

运行测试：

```bash
npm test
```

构建生产文件：

```bash
npm run build
```

运行 `node scripts/widget-preview/build.mjs` 后，打开 `output/playwright/panel/preview.html` 可离线试用七个平台的示例数据。预览使用扩展的实际面板和临时偏好，刷新页面后重置。

项目使用 TypeScript、Vite 和 Vitest。仓库没有单独的 formatter 或 linter 命令，修改时请保持和附近代码一致的风格。

## 仓库结构

```text
src/background/   扩展 service worker
src/content/      浮动组件、样式、bridge client、估算器和页面探测
src/injected/     主世界 bridge 代码
src/platforms/    平台检测、端点逻辑、normalizer、合并类型
src/storage/      chrome.storage.local 辅助函数
src/utils/        共享工具
tests/            Vitest 单元测试
scripts/          构建脚本
dist/             生成的扩展产物
```

`dist/` 由 `npm run build` 生成。

## 隐私与安全边界

RateBucket 尽量保持本地运行：

- 不保存 cookie。
- 不保存平台 token。
- 不读取 Authorization header。
- 图像提醒在页面内临时识别最终回复中的限流提示，仅保存提醒类型、来源与等待时间；不保存聊天内容或原始消息流。
- 不包含分析或遥测。
- 不申请 `cookies`、`webRequest`、`tabs` 或 `activeTab` 权限。
- `chrome.storage.local` 保存标准化用量数据、本地计数、重试元数据、语言和面板偏好。布局记录使用分组标识和已有的 ChatGPT 身份哈希，空间名称不写入布局。
- 小千寻在本地保存活跃程度、动画与台词偏好、好感、陪伴天数、最近计分日期和当天的两项标记、解锁记录及上次问候时间。为避免不同标签页重复提醒，另保存近期额度变化的短标识、状态和观测时间。陪伴功能不读取输入框里的文字。

同站请求可能使用浏览器中该网站已有的登录态，但 RateBucket 不读取或保存 cookie 值。

扩展只请求 Grok、Claude、ChatGPT、Gemini、Kimi、Perplexity 和 Muse 的 host access。

## ChatGPT 查询与显示

前台每 30 秒独立查询 conversation/init、wham/usage 和文件库容量，也接收页面自然返回的额度数据。进入团队工作空间后，插件还会查询当前空间的 remaining_balance。并发请求逐项更新，失败不会刷新旧读数的成功时间。

按 [OpenAI 的共享额度规则](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits)，启用共享后，高级推理、语音、生图与 Codex 共用套餐额度，Instant 文字聊天不扣减。Plus 和 Business Standard 的 5 小时和每周额度都要有剩余，两个窗口分别重置。Pro 和 Business Premium 只有每周额度。

悬浮球按接口实际返回的窗口分别显示剩余百分比，面板列出各自的重置倒计时。额外 Credits、可用重置次数、模型限额和文件库空间（GiB）单独列出。普通额度超过 2 分钟未更新时标记为旧数据，最多保留 30 分钟。

面板优先显示当前工作空间的积分，切回个人空间后显示个人积分。只能读取通用余额时，保留「余额」标签。服务端返回成员月限额时，面板会单列「我的月限额」和可用的重置时间。积分为零不会触发套餐额度告警。

扩展不再显示旧的图像剩余张数，也不把共享百分比换算成张数。只有接口明确报告生图受限或当前页面的助手最终回复报告达到每日上限时，才出现“图像生成”行。助手回复提供的等待时间标为“预计恢复”，缺失时显示“恢复时间未知”。等待时间最多保留 24 小时，未提供时间则 30 分钟后转为“待确认恢复”。再次报告上限会更新时间，实际出图成功后该行消失。扩展只观察当前页面请求及其相关响应，不主动生图、重试或查询历史聊天。

订阅栏默认显示当前空间。一个登录账号有多个空间时，在订阅分组点击「展开全部空间」可查看个人空间和各个 Business 空间，切换空间后自动收起。自动续费显示距续费时间，取消续费后显示距到期时间，免费版不显示倒计时。日期按浏览器本地时间显示，每秒更新。

扩展优先使用网页的账户检查响应。未捕获时会补查一次，手动刷新、跨过订阅时间和长时间打开页面时也会重新核对。一次响应提供全部空间的订阅信息。只缓存当前空间的标准化订阅读数，独立于普通额度的 30 分钟有效期，空间名称不写入缓存。

ChatGPT 缓存按登录身份与账号的哈希范围隔离，令牌仅留在页面内存。升级时一次性清除 IP 检测旧配置和未区分账号的旧 ChatGPT 缓存。原主题与人物挂件保留，刷新不重建整块面板，不丢滚动位置与键盘焦点。

## 调试日志

调试日志默认关闭。可以在支持的网站中执行：

```js
localStorage.setItem("aiUsageDebug", "1");
```

关闭调试日志：

```js
localStorage.removeItem("aiUsageDebug");
```

即使开启调试日志，原始端点响应也不会被持久化保存。

## Chrome Web Store 状态

RateBucket 可以从源码安装，也可以打包用于 Chrome Web Store 更新。商店侧材料位于 `chrome-webstore-archive/`。

提交或更新前请复核：

- 扩展图标，包括 128x128 PNG 图标；
- 商店截图和宣传图；
- 与扩展真实行为一致的托管隐私政策；
- 对 `storage`、`scripting` 和 host permissions 的清晰权限说明；
- 明确说明单一用途的最终商店文案；
- 权属或授权清晰的视觉资源。

在此之前，请使用上面的源码安装流程。

## 已知限制

- 支持的平台使用内部或站点自有网页 API，这些 API 可能随时变化。
- ChatGPT 的用量字段预计最不稳定。部分 ChatGPT 功能额度只能从页面自身 fetch 响应中观察到；当主动刷新端点返回 `401` 时，这些值会继续标记为捕获/缓存数据。
- ChatGPT blocked feature 响应会替换对应功能额度 meter，避免已禁用功能继续显示旧的正剩余次数。
- Grok 目前使用新的 credits config gRPC-web 端点，旧的 `/rest/rate-limits` 不再作为权威来源。
- Gemini 使用 Google Web 内部 batchexecute RPC，字段和 token 来源可能随页面实现变化。
- Perplexity 的 rate-limit 接口目前不提供权威周额度上限或重置时间。
- Claude 和 Grok 的响应结构也可能变化。
- 估算模式只统计当前浏览器里的本地行为，不是权威额度数据。
- ChatGPT 订阅支持同一登录账号下的多个空间。用量面板仅显示当前空间的数据，不汇总其他账号或成员的用量，不跨设备同步。

## 许可证

RateBucket 使用 MIT License 发布，见 [LICENSE](LICENSE)。

当前打包的视觉资源是现有项目包的一部分。如果要发布到 Chrome Web Store，或单独复用这些资源，请先确认权属/授权，或者替换为完全自有的品牌素材。

## 鸣谢

感谢我的几位非正式老师兼协作者：

- Claude，常驻哲学顾问。
- [Codex](https://github.com/codex)，参与功能实现、测试验证和发布维护的编程协作者。
- GPT，最务实的结对编程伙伴。
- Grok，小道消息来源。
- Gemini，偶尔点亮灵感，虽然经常像是在打酱油。
- Kimi，勤勤恳恳的记账员，专门盯额度。
- Perplexity，新来的研究侦察员，现在也会汇报自己的 bucket。

这个项目由人类完成，中间借了很多场对话的力。
