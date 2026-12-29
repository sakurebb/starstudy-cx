#!/usr/bin/env node
/**
 * StarStudy 星课助手 · 一键准备发布（零依赖）
 *
 * 用法：
 *   npm run release -- patch          # 1.2.2 → 1.2.3（修 bug）
 *   npm run release -- minor          # 1.2.2 → 1.3.0（兼容的新功能）
 *   npm run release -- major          # 1.2.2 → 2.0.0（不兼容改动）
 *   npm run release -- 1.3.0          # 直接指定版本号
 *
 * 做四件事（不自动 commit / tag，留给你确认）：
 *   1) 升 package.json 的 version
 *   2) 同步 README 的徽章与“当前版本”
 *   3) 在 CHANGELOG.md 顶部插入新版本小节（条目由你补全）
 *   4) 重新构建 dist/ 并运行自检；任一步失败自动回滚并恢复构建产物
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkgPath = join(root, 'package.json');
const readmePath = join(root, 'README.md');
const changelogPath = join(root, 'CHANGELOG.md');

const usage = () => {
  console.error('用法: npm run release -- <patch|minor|major|x.y.z>');
  process.exit(1);
};

const cur = JSON.parse(readFileSync(pkgPath, 'utf8')).version;
const arg = (process.argv[2] || '').trim();
if (!arg) usage();

let next;
const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(cur);
if (!m) {
  console.error(`当前 package.json 的 version 不是 x.y.z 形式：${cur}`);
  process.exit(1);
}
if (['patch', 'minor', 'major'].includes(arg)) {
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])];
  next = arg === 'major' ? `${major + 1}.0.0` : arg === 'minor' ? `${major}.${minor + 1}.0` : `${major}.${minor}.${patch + 1}`;
} else if (/^\d+\.\d+\.\d+$/.test(arg)) {
  next = arg;
  if (next === cur) {
    console.error(`新版本号与当前版本相同：${cur}`);
    process.exit(1);
  }
} else {
  usage();
}

const pkgRaw = readFileSync(pkgPath, 'utf8');
const readmeRaw = readFileSync(readmePath, 'utf8');
const changelogRaw = readFileSync(changelogPath, 'utf8');

const pkg = JSON.parse(pkgRaw);
pkg.version = next;

// package-lock.json 的根版本同步更新（不存在则跳过）
const lockPath = join(root, 'package-lock.json');
const lockRaw = existsSync(lockPath) ? readFileSync(lockPath, 'utf8') : null;
let lock = null;
if (lockRaw) {
  lock = JSON.parse(lockRaw);
  lock.version = next;
  if (lock.packages && lock.packages['']) lock.packages[''].version = next;
}

// README：徽章 + 文末“当前版本”
let readme = readmeRaw
  .replace(`version-${cur}-informational.svg`, `version-${next}-informational.svg`)
  .replace(`当前版本：**v${cur}**`, `当前版本：**v${next}**`);

// CHANGELOG：在第一个版本小节前插入新版本骨架
const today = new Date().toISOString().slice(0, 10);
const section = `## [${next}] - ${today}\n\n### Added\n- \n\n### Changed\n- \n\n### Fixed\n- \n\n`;
const idx = changelogRaw.indexOf('\n## [');
if (idx === -1) {
  console.error('CHANGELOG.md 里找不到 "## [" 版本小节，无法插入新条目');
  process.exit(1);
}
const changelog = changelogRaw.slice(0, idx + 1) + section + changelogRaw.slice(idx + 1);

writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
if (lock) writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8');
writeFileSync(readmePath, readme, 'utf8');
writeFileSync(changelogPath, changelog, 'utf8');

const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, stdio: 'inherit' });
const build = run(process.execPath, ['build/build.mjs']);
const test = build.status === 0 ? run(process.execPath, ['tests/verify.mjs']) : { status: 1 };
const domTest = test.status === 0 ? run(process.execPath, ['--test', 'tests/dom.test.mjs']) : { status: 1 };

if (build.status !== 0 || test.status !== 0 || domTest.status !== 0) {
  console.error('\n[release] 构建或自检失败，回滚版本号/README/CHANGELOG，并重建旧版本产物……');
  writeFileSync(pkgPath, pkgRaw, 'utf8');
  if (lockRaw) writeFileSync(lockPath, lockRaw, 'utf8');
  writeFileSync(readmePath, readmeRaw, 'utf8');
  writeFileSync(changelogPath, changelogRaw, 'utf8');
  run(process.execPath, ['build/build.mjs']);
  process.exit(1);
}

console.log(`\n[release] 已从 v${cur} 升到 v${next}，产物已重建并自检通过。`);
console.log('接下来（由你确认后执行）：');
console.log('  1) 编辑 CHANGELOG.md，把新版本小节里的条目补完整');
console.log('  2) git add -A && git commit -m "release: v' + next + '"');
console.log(`  3) git tag -a v${next} -m "v${next}"`);
console.log(`  4) git push origin main && git push origin v${next}`);
console.log('  推送标签后，GitHub Actions 的 Release 工作流会自动创建 Release 并附带安装包。');
