# StarStudy 星课助手

![license](https://img.shields.io/badge/license-MIT-blue.svg)
![version](https://img.shields.io/badge/version-1.3.1-informational.svg)
![chromium](https://img.shields.io/badge/Chromium-%E2%89%A5111-4285F4.svg)

面向 **超星学习通（chaoxing.com）** 的本地挂机工具，同时提供 **油猴脚本** 与 **Manifest V3 浏览器扩展** 两种形态（同一份源码构建）：自动完成视频 / 音频 / 文档 / 图书任务点，视频按支持的最大倍速播放，遇到章节测验 / 作业（work）任务点只跳过不做。**不含自动答题、自动勾选、自动提交**，不向任何第三方服务器发请求，无外部依赖。

> 本项目的答题相关代码（自动搜题、自动勾选、自动提交、字体解密等）已在本地修改版阶段全部移除，本仓库只保留挂机与导航部分。

面板静态预览：[docs/preview.html](./docs/preview.html)（下载后浏览器打开）。

## 功能

| 模块 | 说明 |
|---|---|
| 视频挂机 | 自动静音开播；倍速档位可选：`菜单档`（默认，取播放器倍速菜单最大档，当前页面实测 2x）或 `极限档`（探测 `<video>` 上限，Edge/Chromium 通常 16×，平台风控风险高）；倍速被播放器重置时自动补回，实际倍速实时显示在面板 |
| 音频 / 文档 / 图书 | 按原有任务点逻辑自动完成 |
| 任务点队列 | 由 `knowledge/cards` 页的调度器统一驱动：每 1.2s 用原生 DOM 统计未完成任务点 iframe，队列模式下只启动文档顺序第一个（经 `iframe.contentWindow.__stStartJob()` 钩子），完成后自动启动下一个；并行模式启动全部；全部完成后自动切下一小节。只有带 `.ans-job-icon` 标记的 iframe 才算任务点，非任务点视频/文档不参与调度、不阻塞切章 |
| 跳过 work 任务点 | 章节测验 / 作业（`iframe[src*="/work/index.html"]`）不在任务点队列中，脚本不进入答题页、不填写、不提交；视频照常播放 |
| 防暂停 | 拦截 `mouseout` 阻止切屏暂停；屏蔽视频内弹题（`richvideo/initdatawithviewerV2` 响应置空） |
| 面板（可交互控制台） | 液态玻璃风格悬浮面板：运行状态（运行中 / 已暂停 / 告警）、实时倍速与任务点进度、`暂停 / 继续`、`跳过本节`、`复制诊断`；设置区可点选切换 `自动切章 / 视频 / 音频 / 文档 / 图书 / 队列模式 / 倍速档位`（立即生效并持久化到 localStorage，对后续任务点生效）；可拖拽、可折叠，位置与折叠状态本地记忆，跟随系统深色模式 |
| 卡滞看门狗 | `stallTime`（默认 90 秒）：视频 `currentTime` 长时间无进展自动重新加载该 iframe（最多 3 次）；视频已播完但任务点未标完成、任务点脚本长时间未就绪时在面板告警；面板可一键复制诊断信息（含队列状态、任务点结构、运行时设置） |

## 安装

本仓库一次构建产出两个形态，**任选其一**（不要同时启用，否则两套逻辑重复注入）：

### 方案 A：油猴版（需要 Tampermonkey / Violentmonkey）

1. 浏览器安装用户脚本管理器（Tampermonkey / Violentmonkey）。
2. 新建脚本，把 `dist/starstudy-cx.user.js` 全文粘贴进去保存；或把该文件拖入浏览器按提示安装。
3. ⚠️ **如果之前装过旧版 Muketool / 本地修改版（`muketool-cx-skipquiz.user.js`），请先删除或禁用**，否则两份脚本会同时注入学习通页面。
4. 打开学习通课程学习页（`/mycourse/studentstudy`），左上角出现面板即生效。

### 方案 B：浏览器扩展版（不依赖油猴）

产物在 `dist/extension/`（Manifest V3，需要 Chromium 内核 **111+** 的 Edge / Chrome）：

1. 打开扩展管理页：Edge 地址栏输入 `edge://extensions`（Chrome 为 `chrome://extensions`）。
2. 打开 **开发人员模式**。
3. 点 **加载解压缩的扩展**，选择 `dist\extension` 文件夹（该目录含 `manifest.json`、`content.js`、`icons/`）。
4. 打开学习通课程学习页，左上角出现面板即生效。
5. 重新构建后，在扩展管理页点该扩展的 **重新加载**（刷新按钮），再刷新学习页生效。

说明：
- 扩展以 `content_scripts` + `world: "MAIN"` 直接注入页面主世界，等价于油猴的 `unsafeWindow`，无需任何额外权限声明，也不联网。
- 未做上架/打包：以“解压缩扩展”方式常驻，开发者模式关闭后会被浏览器停用；扩展管理页可能出现“请关闭开发人员模式扩展”的提示，选择保留即可。
- 无法像书签脚本那样做“零安装”版本：脚本必须同时运行在视频、文档、`knowledge/cards` 等多个嵌套 iframe 中，书签/控制台脚本无法覆盖 iframe，因此扩展是免油猴的可行形态。

## 配置

修改 `src/config.js`（或安装后直接改 `dist/starstudy-cx.user.js` 顶部的 `setting`）后重新构建 / 刷新学习页生效。

其中 `jump / video / audio / docs / book / queue / rateMax / rateMode` 这几项**可在面板里直接点选切换**（立即生效、写入 `localStorage` 的 `st.settings.v1`，重启浏览器后保持；想恢复默认删掉该键或点回原值）；其余项仍改源码后重建。

| 键 | 默认 | 说明 |
|---|---|---|
| `time` | `8000` | 默认轮询间隔（毫秒），不建议小于 3000 |
| `jump` | `1` | 自动切换章节 / 标签 |
| `lock` | `1` | 跳过带锁（未开放）的章节 |
| `course` | `0` | 本课程完成后按根目录顺序切下一门课 |
| `video` / `audio` / `docs` / `book` | `1` | 各类任务点开关 |
| `queue` | `1` | 队列模式：任务点逐一完成；0 = 同页并行 |
| `rateMax` | `1` | 视频最大倍速总开关 |
| `rateLimit` | `0` | 倍速上限；0 = 不限制，建议稳妥时填 `2` |
| `rateMode` | `'menu'` | 倍速档位：`menu` = 播放器菜单最大档（2x，稳）；`max` = 探测 `<video>` 上限（16x，风险高） |
| `stallTime` | `90` | 卡滞看门狗阈值（秒）：播放无进展超过该值自动重载该任务点 iframe，最多 3 次；0 = 关闭 |
| `review` | `0` | 复习模式：已完成的视频也完整挂时长 |
| `read` | `'10'` | 课程阅读挂机时长（分钟） |
| `total` | `1` | 在学习进度页顶部显示章节统计链接 |

## 目录结构

```
├─ package.json            # 项目元信息（version 唯一来源）、npm scripts（build / check / test）
├─ README.md               # 本文件
├─ CHANGELOG.md            # 版本迭代记录（Keep a Changelog 风格）
├─ LICENSE                 # MIT（含 jQuery 声明）
├─ .gitignore              # 忽略 .workbuddy/、legacy/ 等本地目录
├─ .github/workflows/ci.yml    # CI：构建 → 自检 → 检查 dist 与源码同步
├─ .github/workflows/release.yml  # 推送 vX.Y.Z 标签：重新校验 → 打 zip → 创建 GitHub Release
├─ src/
│  ├─ meta.json            # UserScript 元数据（name / namespace / match / grant…，版本号取自 package.json）
│  ├─ config.js            # setting 默认配置
│  ├─ core/env.js          # 运行环境：unsafeWindow、document.domain、定位顶层学习页
│  ├─ core/runtime.js      # jQuery 获取（页面优先 + 内联兜底）、切回旧版界面
│  ├─ core/jobs.js         # 任务点队列：cards 页调度器 / 完成判定 / 启动钩子 / toNext
│  ├─ core/video.js        # 视频：passVideo / startVideo / applyMaxRate / skipQuestion / stopMouseout
│  ├─ core/reading.js      # 阅读挂机：autoRead
│  ├─ ui/panel.css         # 液态玻璃面板样式
│  ├─ ui/panel.js          # 面板组件：mount / setStatus / 拖拽 / 折叠 / 位置记忆
│  ├─ vendor/jquery-3.6.0.min.js  # 仅页面无 jQuery 时启用的内联兜底（MIT）
│  ├─ extension/icons/     # 扩展图标（16/32/48/128 PNG）
│  └─ main.js              # 入口分派（按页面类型）+ switchToNormal
├─ build/build.mjs         # 零依赖构建脚本（仅用 node 内置模块）：同时产出油猴版与扩展版
├─ scripts/release.mjs     # 一键升版本 + 改 README/CHANGELOG + 构建 + 自检（npm run release）
├─ tests/
│  ├─ verify.mjs           # 发布前自检：产物存在、元数据/版本一致、无外链、语法检查（零依赖）
│  └─ dom.test.mjs         # jsdom 行为测试：队列顺序/并行/暂停/看门狗/兜底自启/面板交互（devDependency: jsdom）
├─ package-lock.json       # lockfile（仅测试依赖 jsdom；构建与运行时零依赖）
├─ dist/                   # 构建产物（已提交，可直接下载使用）
│  ├─ starstudy-cx.user.js # ① 油猴版单文件 userscript
│  └─ extension/           # ② MV3 扩展（manifest.json + content.js + icons/）
├─ docs/preview.html       # 面板三态静态预览
└─ legacy/                 # 本地历史归档（原始 Muketool 2.3.3、早期本地版），已 .gitignore，不发布
```

## 开发与构建

```bash
npm ci                 # 仅首次 / CI：安装 devDependencies（jsdom，用于 DOM 行为测试）
node build/build.mjs   # 或 npm run build → 同时产出 dist/starstudy-cx.user.js 与 dist/extension/
npm run check          # 两个产物的语法自检（node --check）
npm test               # verify（产物/元数据/版本/无外链/语法）+ jsdom DOM 行为测试（6 组场景）
```

- 运行时与构建仍然零依赖：`build/build.mjs` 只用 Node 内置模块；`jsdom` 只是 devDependency，仅测试需要。需要 Node ≥ 22.22（jsdom 31 的要求）。
- 两个产物共用同一份 `src/` 与版本号：油猴版带 `==UserScript==` 头；扩展版为同构的单个 `content.js`（IIFE 内自建 `unsafeWindow = window` 与 `GM_info`），由 `manifest.json` 以 `world: "MAIN"` 注入。
- 源码按固定顺序拼进同一个 IIFE（`'use strict'` 下）：`config → env → vendor/jquery → runtime → jobs → video → reading → panel → main`。
- 函数声明在 IIFE 内提升，跨模块可直接调用；新增源码文件时记得在 `build/build.mjs` 的 `bodyParts()` 里按依赖顺序加入。
- 版本号只改 `package.json` 的 `version`，重新构建即写入 `@version` / 扩展 `manifest.json` / 面板显示；同时更新 `CHANGELOG.md` 与 README 顶部徽章。
- CI（`.github/workflows/ci.yml`）会在推送 / PR 时重新构建并运行 `npm test`，同时检查 `dist/` 是否已随源码更新。

## 版本发布

版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)：修 bug → `patch`，兼容的新功能 → `minor`，不兼容改动 → `major`。每次发布一个 `vX.Y.Z` 标签，GitHub Release 会自动生成两个安装包。

```bash
# 1) 改完 src/ 后，一条命令升版本并重新构建 + 自检
npm run release -- patch        # 1.2.2 → 1.2.3；也可以用 minor / major 或直接写 1.3.0

# 2) 编辑 CHANGELOG.md：把脚本插入的新版本小节（Added / Changed / Fixed）补完整
#    （顺手检查 README 顶部的 version 徽章与文末“当前版本”，脚本会自动改）

# 3) 提交、打标签、推送
git add -A
git commit -m "release: v1.2.3"
git tag -a v1.2.3 -m "v1.2.3"
git push origin main
git push origin v1.2.3
```

`npm run release` 做了什么：升 `package.json` 的 `version` → 同步 README 徽章与“当前版本” → 在 `CHANGELOG.md` 顶部插入新版本小节骨架 → 重新构建 `dist/` → 运行 `npm test`；任何一步失败都会自动回滚非产物文件的改动并恢复旧产物。

推送标签后 `.github/workflows/release.yml` 自动执行：重新构建 + 自检 → 把 `dist/extension/` 打成 `starstudy-cx-extension.zip` → 创建 GitHub Release（自动生成 Release Notes），并上传两个安装包：

| Release 附件 | 用途 |
|---|---|
| `starstudy-cx.user.js` | 油猴版：拖进浏览器（Tampermonkey / Violentmonkey）即可安装 / 覆盖升级 |
| `starstudy-cx-extension.zip` | 扩展版：解压后得到 `manifest.json + content.js + icons/`，在 `edge://extensions` 用“加载解压缩的扩展”选择该文件夹 |

补充：

- 只改文档/脚本（不改功能）时不需要升版本号，直接提交推送即可，`CI` 会照常校验。
- 想让已装的油猴用户自动收到更新：在 `src/meta.json` 的 `extra` 里加 `// @updateURL` 与 `// @downloadURL` 指向 `https://raw.githubusercontent.com/<用户名>/starstudy-cx/main/dist/starstudy-cx.user.js`，并放宽 `tests/verify.mjs` 里的 URL 检查（默认把任何 URL 视为违规）。
- 扩展版没有上架商店，用户更新靠重新下载 Release 里的 zip 并替换文件夹后在扩展页点“重新加载”。

## 注意事项

- 平台对倍速播放、挂机行为有服务端风控（心跳时长与观看时长校验等），高倍速可能被判定异常导致该段不计进度，建议先用 `rateLimit: 2` 试跑；账号风险由使用者自行承担。
- 若小节只有 work 测验而没有其它任务点，脚本会在一个 `time` 周期后切走，`work` 任务点保持未完成，需自行手动完成。
- 仅匹配 `*://*.chaoxing.com/*`；角色、班级等接口全部走页面自身的登录态，脚本不读取也不上传任何 Cookie。
- 调试：控制台过滤 `[StarStudy]` 可看到队列调度日志（`任务点队列 / 任务点结构 / 调度启动 / 诊断`）。

## 免责声明

本项目仅用于学习浏览器扩展 / 用户脚本开发技术（内容脚本注入、跨帧调度、DOM 自动化、Manifest V3 等），**不得用于代替本人完成课程学习或任何违反学校规定、平台服务条款的用途**。使用者应自行确认其行为符合所在学校与平台的规定，并自行承担使用产生的一切后果；作者不对使用者的行为及其后果负责。

## 版本记录

见 [CHANGELOG.md](./CHANGELOG.md)。当前版本：**v1.3.1**。

## 致谢与许可

- MIT License（见 [LICENSE](./LICENSE)）。
- 逻辑源自 [Muketool 超星学习通网课助手 2.3.3](https://greasyfork.org/scripts/369625)（原作者 wyn665817，后续维护 Muketool，MIT）。本项目在其基础上移除了全部答题相关功能并重构为模块化工程与全新界面。
- `src/vendor/jquery-3.6.0.min.js`：jQuery v3.6.0，MIT License。
