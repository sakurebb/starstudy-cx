#!/usr/bin/env node
/**
 * StarStudy 星课助手 · 零依赖构建脚本
 * 用法：node build/build.mjs
 *
 * 一次构建产出两个目标（共用同一份 src/ 源码与 package.json 版本号）：
 *  1) 油猴版   dist/starstudy-cx.user.js         —— 带 ==UserScript== 头的单文件 userscript
 *  2) 浏览器扩展 dist/extension/                  —— Manifest V3 扩展，Edge/Chrome 加载解压缩扩展即用
 *       manifest.json + content.js + icons/
 *
 * 约定：
 *  - 版本号唯一来源 package.json；元数据来自 src/meta.json
 *  - src/ui/panel.css 注入 src/ui/panel.js 的 /*__PANEL_CSS__*\/ 占位符
 *  - src/vendor/jquery-3.6.0.min.js 仅在页面未自带 jQuery 时执行（兜底）
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');

const pkg = JSON.parse(read('package.json'));
const meta = JSON.parse(read('src/meta.json'));

const jquery = read('src/vendor/jquery-3.6.0.min.js').trim();
const panelCss = read('src/ui/panel.css').trim();
const panelJs = read('src/ui/panel.js')
  .replace('/*__PANEL_CSS__*/', JSON.stringify(panelCss))
  .trimEnd();

/** 两个目标共用的主体：按依赖顺序拼装的各源码片段 */
function bodyParts() {
  return [
    '// ---------- config ----------',
    read('src/config.js').trimEnd(),
    '',
    '// ---------- core/env ----------',
    read('src/core/env.js').trimEnd(),
    '',
    '// ---------- vendor/jquery (MIT) · 仅当页面未自带 jQuery 时启用 ----------',
    'if (!(_self.jQuery || top.jQuery)) {',
    jquery,
    '}',
    '',
    '// ---------- core/runtime ----------',
    read('src/core/runtime.js').trimEnd(),
    '',
    '// ---------- core/jobs ----------',
    read('src/core/jobs.js').trimEnd(),
    '',
    '// ---------- core/video ----------',
    read('src/core/video.js').trimEnd(),
    '',
    '// ---------- core/reading ----------',
    read('src/core/reading.js').trimEnd(),
    '',
    '// ---------- ui/panel ----------',
    panelJs,
    '',
    '// ---------- main ----------',
    read('src/main.js').trimEnd(),
  ];
}

/* ---------------- 目标 1：油猴 userscript ---------------- */
const userscriptHeader = [
  '// ==UserScript==',
  `// @name         ${meta.name}`,
  `// @namespace    ${meta.namespace}`,
  `// @version      ${pkg.version}`,
  `// @description  ${meta.description}`,
  `// @author       ${meta.author}`,
  ...meta.match.map((m) => `// @match        ${m}`),
  `// @run-at       ${meta.runAt}`,
  ...meta.grants.map((g) => `// @grant        ${g}`),
  `// @license      ${meta.license}`,
  ...(meta.extra || []),
  '// ==/UserScript==',
].join('\n');

const userscript = [
  userscriptHeader,
  '',
  '// 本文件由 build/build.mjs 自动生成，请修改 src/ 下的源码后执行 `node build/build.mjs` 重新构建。',
  '(function () {',
  "'use strict';",
  '',
  ...bodyParts(),
  '',
  '})();',
  '',
].join('\n');

/* ---------------- 目标 2：Manifest V3 扩展（Edge / Chrome） ---------------- */
// 油猴 @run-at 用连字符（document-end），Chrome/Edge manifest 的 run_at 用下划线（document_end）
const CHROME_RUN_AT = { 'document-start': 'document_start', 'document-end': 'document_end', 'document-idle': 'document_idle' };
const chromeRunAt = CHROME_RUN_AT[meta.runAt] || (meta.runAt || '').replace(/-/g, '_');
if (!['document_start', 'document_end', 'document_idle'].includes(chromeRunAt)) {
  throw new Error(`meta.json 的 runAt 无法映射为扩展 run_at：${meta.runAt}`);
}

const extensionContent = [
  '// 本文件由 build/build.mjs 自动生成（Manifest V3 扩展版），请修改 src/ 下的源码后重新构建。',
  '// 扩展通过 manifest 的 content_scripts(world:"MAIN") 注入页面主世界，等价于油猴的 unsafeWindow，不再依赖任何脚本管理器。',
  '(function () {',
  "'use strict';",
  'var unsafeWindow = window,',
  `    GM_info = { script: { version: ${JSON.stringify(pkg.version)} } };`,
  '',
  ...bodyParts(),
  '',
  '})();',
  '',
].join('\n');

const extensionManifest = {
  manifest_version: 3,
  name: meta.name,
  version: pkg.version,
  description: meta.description,
  minimum_chrome_version: '111',
  icons: {
    16: 'icons/icon16.png',
    32: 'icons/icon32.png',
    48: 'icons/icon48.png',
    128: 'icons/icon128.png',
  },
  content_scripts: [
    {
      matches: meta.match,
      js: ['content.js'],
      run_at: chromeRunAt,
      all_frames: true,
      world: 'MAIN',
    },
  ],
};

/* ---------------- 写出 ---------------- */
const distDir = join(root, 'dist');
if (!existsSync(distDir)) mkdirSync(distDir, { recursive: true });

const userFile = join(distDir, 'starstudy-cx.user.js');
writeFileSync(userFile, userscript, 'utf8');

const extDir = join(distDir, 'extension');
const extIconsDir = join(extDir, 'icons');
if (!existsSync(extIconsDir)) mkdirSync(extIconsDir, { recursive: true });
writeFileSync(join(extDir, 'content.js'), extensionContent, 'utf8');
writeFileSync(join(extDir, 'manifest.json'), JSON.stringify(extensionManifest, null, 2) + '\n', 'utf8');
for (const n of [16, 32, 48, 128]) {
  copyFileSync(join(root, `src/extension/icons/icon${n}.png`), join(extIconsDir, `icon${n}.png`));
}

console.log(`[build] ${meta.name} v${pkg.version}`);
console.log(`  userscript -> dist/starstudy-cx.user.js (${Buffer.byteLength(userscript, 'utf8')} bytes)`);
console.log(`  extension  -> dist/extension/ (content.js ${Buffer.byteLength(extensionContent, 'utf8')} bytes, manifest.json, icons x4)`);
