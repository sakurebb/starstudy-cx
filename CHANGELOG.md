# Changelog

本项目采用 [SemVer](https://semver.org/)；格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/)。

## [1.3.1] - 2026-12-30

### Fixed
- **小节里的视频不是任务点（没有 `.ans-job-icon` 标记）时页面卡住、无法切到下一节**：
  - 根因一：`sectionAllDone()` 的“防误跳保护”在“有视频 iframe 但一个 `.ans-job-icon` 都没有”时永远返回 `false`，`toNext()` 永不触发；
  - 根因二：`jobIconOf()` 的兜底查找会顺着祖先（`p.editor-iframe`）的前置兄弟跨进上一个任务点，把上一个任务点的 icon 误认成自己的，使非任务点视频被当作待完成任务点驱动（而它永远不会被标记完成）；
  - 修复：`sectionAllDone()` 只统计带 `.ans-job-icon` 的任务点，没有任务点即视为完成、可切章；`jobIconOf()` 只在 iframe 自身前置兄弟与其所属任务点容器（`.ans-attach-ct` / `.videoContainer`）内部查找 icon；非任务点视频/文档不参与调度、不驱动播放、不阻塞切章；
  - 面板：本节没有任务点时进度胶囊显示 `任务点 · 无`。
- 新增回归测试：`tests/dom.test.mjs` 第 7 组「非任务点视频（无 .ans-job-icon）不参与调度也不阻塞切章」（仅非任务点视频 / 2 任务点 + 1 非任务点视频混合 两种场景），7 组全部通过。

## [1.3.0] - 2026-12-30

### Added
- **可交互面板（P0-3 / P1-2）**：面板从只读状态升级为可交互控制台——
  - 设置区开关：`自动切章 / 视频 / 音频 / 文档 / 图书 / 队列模式 / 倍速档位`，点击即生效，写入 `localStorage`（`st.settings.v1`）并广播给各 frame（`top.__stLiveSetting` + 每轮 `syncLiveSettings()`），对后续任务点生效，重启浏览器后保持；
  - 操作按钮：`暂停 / 继续`（`top.__stPaused`，暂停期间不驱动新任务点、不自动切章）、`跳过本节`（`top.__stSkipRequest`，调度器约 1 秒内 `toNext()`）、`复制诊断`（汇总版本、运行时设置、队列状态、告警、cards 调度器快照含任务点结构，写入剪贴板）；
  - 实时状态：状态文字区分 运行中 / 已暂停 / 告警（`data-warn` 红色高亮），另有实时倍速胶囊与任务点进度（完成 x/y）。
- **倍速档位 `rateMode`**：`'menu'`（默认，播放器倍速菜单最大档，当前页面实测 2x）与 `'max'`（忽略菜单直接探测 `<video>` 上限，Edge 16x，平台风控风险高）；面板一键切换并显示实际生效倍速。
- **卡滞看门狗 `stallTime`（默认 90 秒）**：视频 `currentTime` 长时间无进展 → 自动重载该 iframe（最多 3 次，之后停止并面板告警）；视频 `ended` 但任务点 15s 未标完成 → 面板提示等待平台；任务点脚本 30s 未就绪 → 面板告警；重载次数记入 `iframe.__stReloads` 与诊断信息。
- **自动化测试（P1-1）**：新增 devDependency `jsdom@^31`；`tests/dom.test.mjs` 6 组场景——队列顺序推进（完成标记在 `.ans-job-icon` 自身 / 容器两种位置）、并行模式、暂停/恢复、看门狗重载告警、独立 iframe 兜底自启、整包面板交互（开关持久化、倍速档位、暂停/跳过/复制诊断、实时状态渲染、折叠、拖拽）；`npm test` = verify + DOM 测试；CI 与 Release 工作流增加 `npm ci` 并使用 Node 22；`scripts/release.mjs` 同步 `package-lock.json` 根版本并在发布校验中运行 DOM 测试；`engines.node` 提到 `>=22.22.2`。

### Changed
- `stopMouseout` 由“遍历页面每个元素逐个绑 mouseout”改为 `document` 单点捕获监听（带 `__stMouseoutStopped` 去重），降低大页面启动开销并覆盖动态新增节点。
- `switchToNormal()` 不再直接写状态文字；面板状态由每秒轮询 `runtimeStatus()` 统一渲染。
- 新增运行时设置 / 状态共享 API（`src/config.js`）：`loadSavedSettings / adoptLiveSettings / publishSettings / syncLiveSettings / runtimeStatus / publishStatus / noticeStatus`。
- 文档：README 功能表、配置表（`rateMode`、`stallTime`）、测试与目录说明更新；`docs/preview.html` 由构建产物实际渲染重新导出（运行中 / 告警 / 已暂停 / 折叠四态）。

### Fixed
- 告警不再只进 console：看门狗、任务点脚本未就绪、已播完未标完成等都会在面板状态栏提示。

## [1.2.2] - 2026-12-29

### Fixed
- **第一个视频播完后队列不再推进**。1.2.1 的诊断输出确认：任务点容器为 `div.ans-attach-ct.videoContainer`，内含 `div.ans-job-icon` 与 `<iframe>`；视频 `ended:true` 后文档内已出现 `.ans-job-finished 元素数=1`，但 `jobIsFinished()` 仍为 `false` —— 完成标记 `.ans-job-finished` 打在 `.ans-job-icon` 元素**自身**上，旧实现只检查了 iframe 祖先链与 icon 的父节点。
  - `jobIsFinished()` 现检查：iframe 自身及祖先链；`.ans-job-icon` 自身及祖先链；任务点容器内任意后代。
  - 新增 `jobBox()`：向上找 `.ans-attach-ct` / `.videoContainer` 作为任务点容器。
  - 诊断行新增完成标记节点位置：`.ans-job-finished 元素数=1[div.ans-job-icon…，在首个任务点容器内]`。
  - 验证（jsdom）：完成标打在 icon 自身 / 打在容器上两种情形都能让 pending 3→2→1 并驱动下一个视频；`sectionAllDone()` 随之从 false 变 true。

## [1.2.1] - 2026-12-29

### Added
- 队列诊断日志：首次轮到某任务点时打印一次 `任务点结构：容器链 … ← … ｜ 前置兄弟 [...]`；每 6 秒打印 `诊断：待完成 N 个，首个=video，hook=yes video{ended:…,paused:…,t:…,dur:…}；.ans-job-finished 元素数=…`；视频 `ended` 事件打印 `视频已播放到结尾`。

## [1.2.0] - 2026-12-29

### Changed
- **任务点队列重做为「cards 页统一调度 + iframe 启动钩子」**，修复多视频小节全部同时起播、只有第一个能完成的问题（1.1.2 的 iframe 侧 `whenTurn` 轮询在真实页面里用跨文档 jQuery 选择器判断“是否轮到自己”，选不到任务点时会放行所有 iframe，日志表现为一节里连打 5 次“播放倍速已设为 2x”）。
  - `checkToNext()`（运行在 `knowledge/cards`）成为唯一调度者：每 1.2s 用原生 DOM 统计未完成任务点 iframe（`jobLabel` / `jobIconOf` / `jobIsFinished` / `jobSrcEnabled` / `jobIframes` / `markedJobs` / `pendingJobs`），队列模式只驱动文档顺序第一个，并行模式驱动全部；每 `setting.time` 检查 `sectionAllDone()` 再 `toNext()`。
  - 任务点 iframe 改为注册幂等启动钩子 `window.__stStartJob`（`registerJobHook`），调度器经 `iframe.contentWindow.__stStartJob()` 跨帧触发；无调度器（模块页被单独打开）时经 `queueControlled()` 判断后兜底自启。
  - `sectionAllDone()` 在“有任务点 iframe 却找不到 `.ans-job-icon` 标记”时只警告一次并暂停自动切章，避免误跳。
  - 新增队列日志：`[StarStudy] 任务点队列：共 N 个，待完成 M 个（video,video,…）`、`调度启动：video（待完成 M 个）`、`开始播放视频任务点`、`任务点脚本尚未就绪，稍后自动重试`。
  - `src/core/runtime.js` 不再组装 `setting.job` / `setting.normal`；删除 `whenTurn` / `jobSort` / `getTip` / `selfJobFinished` / `jobOwnerDoc`。
- 调试发现：`重置后日志中“播放倍速已设为 2x”出现 5 次 = 5 个 iframe 同时起播`，已由上述改造根治。

## [1.1.2] - 2026-12-29

### Fixed
- **一个小节含多个视频（或多个任务点）时无法依次观看完成任务点**。重写任务点排队逻辑：
  - 旧实现让“等待中”的任务点 iframe 每 `time` 秒 `location.reload()` 直到轮到自己，多视频时等待中的视频被反复刷新、切换时机极易错过；且 `jobSort` / `checkToNext` 各用一套 `.prevAll('.ans-job-icon')` 推导剩余任务点，口径不一致。
  - 新增 `pendingJobs($, doc)`（按文档顺序返回未完成任务点 iframe）、`jobIsFinished`、`jobOwnerDoc`、`selfJobFinished`、`whenTurn(fn, delay)`。
  - `jobSort` 只做两件事：自己的任务点是否已完成；自己是否 `pendingJobs` 里的第一个。取消 reload 等待。
  - `checkToNext` 改用 `pendingJobs` 判断本节全部任务点完成。
  - `passVideo` 与 innerbook / ppt / pdf 分支改为 `whenTurn` 轮询：轮到后执行（保留原来的 2s / `time` 延迟语义），视频元素未就绪时每秒重试、最多 10 次；`startVideo` 在没有播放按钮时用 `video.play()` 兜底。
  - 删除不再使用的 `getIframe`。
- jsdom 模拟验证（3 个视频任务点）：初始仅 f1 轮到 → 标完成 f1 后轮到 f2（f2 的 `whenTurn` 只触发一次、f3 不触发）→ 标完成 f2 后 f3 自动接手；`pendingJobs` 计数 3→2→1 正确。

## [1.1.1] - 2026-12-29

### Fixed
- 扩展 `manifest.json` 的 `content_scripts[0].run_at` 误用了油猴的 `document-end` 写法，导致 Edge/Chrome 加载时报
  `'RunAt': expected "document_start" or "document_end" or "document_idle"`。构建脚本新增 `meta.runAt → run_at` 映射（`document-end → document_end`，非法值直接报错中止），重新构建即可加载。

## [1.1.0] - 2026-12-29

### Added
- **Manifest V3 浏览器扩展目标**：`node build/build.mjs` 在同一次构建里额外产出 `dist/extension/`（`manifest.json` + `content.js` + `icons/icon{16,32,48,128}.png`），Edge / Chrome（Chromium ≥ 111）通过“加载解压缩的扩展”直接使用，**不再依赖油猴**。
  - `content_scripts` 声明 `all_frames: true`、`run_at: document-end`、`world: "MAIN"`，内容脚本注入主世界，等价于油猴 `unsafeWindow`；无需额外权限，不联网。
  - 扩展版 `content.js` 由同一份 `src/` 拼装，仅比油猴版多包裹 `var unsafeWindow = window, GM_info = { script: { version } }`。
  - 新增扩展图标（脚本生成的紫蓝渐变球，透明底 PNG 四尺寸）。
- README 增补“方案 B：浏览器扩展版”安装步骤与目录说明。

### Changed
- 构建脚本重构：抽出 `bodyParts()` 共用源码拼装，两个产物共享 `package.json` 版本号与 `src/meta.json` 元数据。
- `npm run check` 同时校验两个产物的语法。

## [1.0.0] - 2026-12-29

新项目起点：由本地修改版 2.3.3.3 重构为独立工程 **StarStudy 星课助手**，版本号重新起算。

### Added
- 模块化源码结构：`src/config.js` 配置、`src/core/*` 运行环境 / 调度 / 视频 / 阅读、`src/ui/*` 面板、`src/main.js` 入口。
- 零依赖 Node 构建：`node build/build.mjs` 按序拼装并内联 CSS 与 jQuery，输出单文件 `dist/starstudy-cx.user.js`；版本号唯一来源为 `package.json`。
- **液态玻璃面板**：毛玻璃模糊 + 渐变高光；圆形状态指示（运行旋转圈 / 空闲光点）、配置胶囊（倍速模式、跳过 work、视频/音频/文档/图书开关、复习模式等）、底部说明；标题栏专门作为拖拽区（不再整卡触发拖拽）；可折叠为窄条；位置与折叠状态写入 `localStorage`（`st.panel.prefs.v1`）并夹在视口内；支持系统深色模式与 `prefers-reduced-motion`。
- 项目文档：`README.md`（功能、安装、配置项表、目录结构、构建说明）、`CHANGELOG.md`、`LICENSE`。
- `legacy/` 归档：原始 Muketool 2.3.3、本地修改版 2.3.3.2 备份、2.3.3.3 单文件版。

### Changed
- 元数据更换为 `StarStudy 星课助手` / `@namespace starstudy.cx` / `@version 1.0.0`；去掉 Muketool 品牌与引流描述；`@grant` 仅保留 `unsafeWindow`。
- 面板实现由 jQuery + CSS 类拼接改为原生 DOM 组件 `Panel`（`mount` / `setStatus`），不依赖页面 jQuery。
- 配置项按“通用 / 任务点 / 视频 / 阅读统计”重新分组；删除从未被读取的遗留项 `line`、`http`、`vol`、`rate`。
- 控制台日志前缀统一为 `[StarStudy]`。

### Removed
- 全部答题相关能力（自 2.3.3 本地修改版起即已删除，本版确认不再引入）：自动搜题、自动勾选与填空、自动保存、自动提交、题库联网、字体解密等。

### Inherited
- 视频按支持的最大倍速播放（`rateMax` / `rateLimit`，`applyMaxRate` + 倍速回补）。
- `work` 测验 / 作业任务点跳过不做，视频照播；任务点队列自动切换下一小节。
- 单文件自包含：删除原版 5 条已失效 CDN 依赖（bytecdntp 的 jQuery 与 Layui），内联 jQuery 3.6.0 兜底 + 纯 CSS 面板，不再请求任何外部资源。
