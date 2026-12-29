#!/usr/bin/env node
/**
 * StarStudy 星课助手 · 发布前自检（零依赖，可直接 `npm test` 或 CI 运行）
 * 先执行 `node build/build.mjs` 生成 dist/，本脚本只做校验。
 */
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const errors = [];
const ok = (cond, msg) => { if (!cond) errors.push(msg); };

const pkg = JSON.parse(read('package.json'));
const meta = JSON.parse(read('src/meta.json'));

/* ---------- 油猴版 ---------- */
const userFile = 'dist/starstudy-cx.user.js';
ok(existsSync(join(root, userFile)), `${userFile} 不存在，请先运行 node build/build.mjs`);
if (existsSync(join(root, userFile))) {
  const us = read(userFile);
  ok(us.includes(`// @name         ${meta.name}`), 'userscript: @name 与 meta.json 不一致');
  ok(us.includes(`// @version      ${pkg.version}`), 'userscript: @version 与 package.json 不一致');
  ok(us.includes('// ==/UserScript=='), 'userscript: 缺少 ==/UserScript== 头尾');
  ok(!/@require\b|@resource\b/.test(us), 'userscript: 不应再含 @require/@resource 外链');
  ok(!/@connect\b/.test(us), 'userscript: 不应再声明 @connect');
  ok(!/https?:\/\//.test(us.replace(/^.*@original-(script|author|license).*$/gm, '')), 'userscript: 除 @original-* 注释外不应含 URL');
  ok(!/GM_(addStyle|getResourceURL|getResourceText|xmlhttpRequest|setValue|getValue|setClipboard)\b/.test(us), 'userscript: 出现本不该使用的 GM_* API');
  ok(us.includes('#st-panel{'), 'userscript: 面板 CSS 未注入');
  ok(!us.includes('__PANEL_CSS__'), 'userscript: 存在未替换的 __PANEL_CSS__ 占位符');
  ok(us.includes('jQuery v3.6.0'), 'userscript: 内联 jQuery 缺失');
}
ok(meta.match.every((m) => !/@require|@resource|@connect/.test(read('src/meta.json'))), 'meta.json: 不应含外链声明');

/* ---------- 扩展版 ---------- */
const extDir = 'dist/extension';
const manifestFile = join(extDir, 'manifest.json');
ok(existsSync(join(root, manifestFile)), `${manifestFile} 不存在`);
ok(existsSync(join(root, extDir, 'content.js')), `${extDir}/content.js 不存在`);
if (existsSync(join(root, manifestFile))) {
  const m = JSON.parse(read(manifestFile));
  const cs = (m.content_scripts || [])[0] || {};
  ok(m.manifest_version === 3, 'manifest: manifest_version 应为 3');
  ok(m.version === pkg.version, 'manifest: version 与 package.json 不一致');
  ok(m.name === meta.name, 'manifest: name 与 meta.json 不一致');
  ok(['document_start', 'document_end', 'document_idle'].includes(cs.run_at), `manifest: run_at 非法（${cs.run_at}）`);
  ok(cs.run_at === meta.runAt.replace(/-/g, '_'), 'manifest: run_at 与 meta.runAt 不对应');
  ok(cs.world === 'MAIN', 'manifest: content_scripts.world 应为 "MAIN"');
  ok(cs.all_frames === true, 'manifest: 需要 all_frames: true');
  ok(JSON.stringify(cs.matches) === JSON.stringify(meta.match), 'manifest: matches 与 meta.json 不一致');
  ok(JSON.stringify(cs.js) === JSON.stringify(['content.js']), 'manifest: js 应只包含 content.js');
  ok(!m.permissions && !m.host_permissions, 'manifest: 不应申请 permissions/host_permissions');
  for (const [k, p] of Object.entries(m.icons || {})) {
    ok(existsSync(join(root, extDir, p)), `manifest: 图标 ${k} 缺失 (${p})`);
  }
}
if (existsSync(join(root, extDir, 'content.js'))) {
  const ct = read(join(extDir, 'content.js'));
  ok(ct.includes(`GM_info = { script: { version: ${JSON.stringify(pkg.version)} } }`), 'extension: 内嵌版本号与 package.json 不一致');
  ok(!/GM_(addStyle|getResourceURL|getResourceText|xmlhttpRequest|setValue|getValue|setClipboard)\b/.test(ct), 'extension: 出现本不该使用的 GM_* API');
  ok(!ct.includes('__PANEL_CSS__'), 'extension: 存在未替换的 __PANEL_CSS__ 占位符');
  ok(ct.includes('jQuery v3.6.0'), 'extension: 内联 jQuery 缺失');
}

/* ---------- 语法检查 ---------- */
for (const f of [userFile, join(extDir, 'content.js')]) {
  if (!existsSync(join(root, f))) continue;
  const r = spawnSync(process.execPath, ['--check', join(root, f)], { encoding: 'utf8' });
  ok(r.status === 0, `语法检查失败：${f}\n${r.stderr}`);
}

/* ---------- 版本一致性 ---------- */
ok(new RegExp(`^## \\[${pkg.version.replace(/\./g, '\\.')}\\]`, 'm').test(read('CHANGELOG.md')), 'CHANGELOG.md 缺少当前版本条目');
ok(read('CHANGELOG.md').includes(`## [${pkg.version}]`), 'CHANGELOG.md 缺少当前版本条目');

if (errors.length) {
  console.error('[verify] 失败 ' + errors.length + ' 项：');
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}
console.log(`[verify] OK  v${pkg.version} · userscript + MV3 extension 均通过（${userFile}, ${extDir}/content.js）`);
