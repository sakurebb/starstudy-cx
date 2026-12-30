// StarStudy 星课助手 · DOM 行为测试（jsdom，devDependency）
// 覆盖：任务点队列调度（顺序 / 并行 / 完成标记两种位置 / 暂停 / 看门狗）、独立 iframe 兜底、面板交互
// 运行：npm test（先跑 tests/verify.mjs，再跑本文件）；或 node --test tests/dom.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole } from 'jsdom';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const configSrc = read('src/config.js');
const jobsSrc = read('src/core/jobs.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function quietConsole() {
  const vc = new VirtualConsole();
  for (const ev of ['jsdomError', 'error', 'warn', 'log']) vc.on(ev, () => { });
  return vc;
}

// 构造 knowledge/cards 模拟页：n 个视频任务点（结构照真实页面：div.ans-attach-ct.videoContainer 内
// 放 div.ans-job-icon + iframe），每个 iframe 里塞入 config + jobs 并注册计数钩子
function makeCards({ n = 3, queue = 1, stallTime = 0, noIcon = [] } = {}) {
  let html = '<!doctype html><html><head></head><body><div class="ans-cc"><div class="wrap">';
  for (let i = 1; i <= n; i++) {
    const icon = noIcon.includes(i) ? '' : '<div class="ans-job-icon ans-job-icon-clear"></div>';
    html += '<p class="editor-iframe"><div id="job' + i + '" class="ans-attach-ct videoContainer">' +
      icon +
      '<iframe id="f' + i + '" src="/ananas/modules/video/index.html?workId=' + i + '"></iframe></div></p>';
  }
  html += '</div></div></body></html>';
  const dom = new JSDOM(html, {
    url: 'https://mooc1.chaoxing.com/knowledge/cards?x=1',
    runScripts: 'dangerously', pretendToBeVisual: true, virtualConsole: quietConsole()
  });
  const w = dom.window, doc = w.document;
  const frames = [];
  for (let i = 1; i <= n; i++) {
    const fw = doc.getElementById('f' + i).contentWindow;
    const sc = fw.document.createElement('script');
    sc.textContent = 'var _self=window; var top=window.parent;\n' + configSrc +
      '\nsetting.queue=' + queue + '; setting.stallTime=' + stallTime + ';\n' + jobsSrc +
      '\nwindow.__hits=0; registerJobHook(function(){ window.__hits++; });';
    (fw.document.head || fw.document.documentElement || fw.document).appendChild(sc);
    frames.push(fw);
  }
  const s = doc.createElement('script');
  s.textContent = 'var _self=window; var top=window;\n' + configSrc +
    '\nsetting.queue=' + queue + '; setting.stallTime=' + stallTime + ';\n' + jobsSrc;
  (doc.head || doc.documentElement).appendChild(s);
  const hits = () => frames.map((f) => f.__hits).join(',');
  return { dom, w, doc, frames, hits };
}

test('队列模式：只驱动文档顺序第一个，任务点依次推进（完成标记在 icon 或容器上都能识别）', async (t) => {
  const { dom, w, doc, hits } = makeCards({ n: 3, queue: 1 });
  t.after(() => dom.window.close());
  w.checkToNext();
  await sleep(300);
  assert.equal(hits(), '1,0,0', '初始只应启动第一个任务点');
  assert.equal(w.pendingJobs(doc).length, 3);

  doc.getElementById('job1').querySelector('.ans-job-icon').classList.add('ans-job-finished');
  await sleep(1400);
  assert.equal(hits(), '1,1,0', '完成标记打在 .ans-job-icon 自身后应轮到第二个');
  assert.equal(w.pendingJobs(doc).length, 2);

  doc.getElementById('job2').classList.add('ans-job-finished');
  await sleep(1400);
  assert.equal(hits(), '1,1,1', '完成标记打在容器上后应轮到第三个');
  assert.equal(w.pendingJobs(doc).length, 1);
  assert.equal(w.sectionAllDone(), false);

  doc.getElementById('job3').querySelector('.ans-job-icon').classList.add('ans-job-finished');
  assert.equal(w.sectionAllDone(), true, '全部完成后 sectionAllDone 应为 true');
  dom.window.close();
});

test('并行模式（queue=0）：所有未完成任务点同时启动', async (t) => {
  const { dom, w, hits } = makeCards({ n: 3, queue: 0 });
  t.after(() => dom.window.close());
  w.checkToNext();
  await sleep(300);
  assert.equal(hits(), '1,1,1');
  dom.window.close();
});

test('暂停：暂停期间不启动新任务点，恢复后继续', async (t) => {
  const { dom, w, hits } = makeCards({ n: 2, queue: 1 });
  t.after(() => dom.window.close());
  w.__stPaused = true;
  w.checkToNext();
  await sleep(300);
  assert.equal(hits(), '0,0', '暂停时不应驱动任何任务点');
  w.__stPaused = false;
  await sleep(1400);
  assert.equal(hits(), '1,0', '恢复后应启动第一个');
  dom.window.close();
});

test('看门狗：视频长时间无进展时自动重载并发布告警', async (t) => {
  const { dom, w, doc, frames } = makeCards({ n: 1, queue: 1, stallTime: 0.15 });
  t.after(() => dom.window.close());
  // 放一个假的 video：currentTime 恒为 0，模拟卡住
  const v = frames[0].document.createElement('video');
  (frames[0].document.body || frames[0].document.documentElement || frames[0].document).appendChild(v);
  w.checkToNext();
  await sleep(1600);
  const ifr = doc.getElementById('f1');
  assert.equal(ifr.__stReloads, 1, '超过 stallTime 无进展应重载一次（尚未到第 2 次）');
  const notice = w.__stRuntimeStatus && w.__stRuntimeStatus.notice;
  assert.ok(notice && /无播放进展/.test(notice.text) && notice.level === 'warn', '应发布 warn 级别的告警');
  assert.ok(notice.text.includes('第 1/3 次'));
  dom.window.close();
});

test('独立 iframe（无调度器）到兜底延迟后自启一次', async (t) => {
  const { dom, w, hits } = makeCards({ n: 1, queue: 1 });
  t.after(() => dom.window.close());
  // 不调用 checkToNext()，也没有 __stQueueActive → registerJobHook 的 2.5s 兜底应触发
  await sleep(2800);
  assert.equal(hits(), '1');
  dom.window.close();
});

test('非任务点视频（无 .ans-job-icon）不参与调度也不阻塞切章', async (t) => {
  // 场景 A：本节只有一个非任务点视频 → 无待完成任务点，sectionAllDone 为 true，且不会被驱动播放
  const a = makeCards({ n: 1, queue: 1, noIcon: [1] });
  t.after(() => a.dom.window.close());
  a.w.checkToNext();
  await sleep(300);
  assert.equal(a.hits(), '0', '非任务点视频不应被调度启动');
  assert.equal(a.w.pendingJobs(a.doc).length, 0);
  assert.equal(a.w.sectionAllDone(), true, '没有任务点时 sectionAllDone 应为 true（可正常切下一节）');

  // 场景 B：两个任务点视频 + 一个非任务点视频 → 只调度前两个；两个任务点完成后即可切章
  const b = makeCards({ n: 3, queue: 1, noIcon: [3] });
  t.after(() => b.dom.window.close());
  b.w.checkToNext();
  await sleep(300);
  assert.equal(b.hits(), '1,0,0');
  assert.equal(b.w.pendingJobs(b.doc).length, 2);
  b.doc.getElementById('job1').querySelector('.ans-job-icon').classList.add('ans-job-finished');
  await sleep(1400);
  assert.equal(b.hits(), '1,1,0');
  b.doc.getElementById('job2').classList.add('ans-job-finished');
  assert.equal(b.w.sectionAllDone(), true, '任务点全部完成后，未完成标记的非任务点视频不应阻塞切章');
  await sleep(1400);
  assert.equal(b.hits(), '1,1,0', '非任务点视频（第 3 个）始终不应被驱动');
});

test('完整脚本：面板挂载、开关切换持久化、暂停/跳过/诊断、折叠与拖拽记忆', async (t) => {
  const code = read('dist/starstudy-cx.user.js');
  const dom = new JSDOM('<!doctype html><html><head></head><body><div class="Header"></div></body></html>', {
    url: 'https://mooc1.chaoxing.com/mycourse/studentstudy?chapterId=1&courseId=2&clazzid=3',
    runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: quietConsole()
  });
  t.after(() => dom.window.close());
  const w = dom.window, doc = w.document;
  w.unsafeWindow = w;
  w.GM_info = { script: { version: 'test' } };
  w.eval(code);

  const p = doc.getElementById('st-panel');
  assert.ok(p, '面板应挂载');
  assert.equal(p.querySelectorAll('[data-toggle]').length, 6, '应有 6 个设置开关');
  assert.ok(p.querySelector('[data-ratemode]'), '应有倍速档位切换');
  assert.ok(p.querySelector('#st-btn-pause') && p.querySelector('#st-btn-skip') && p.querySelector('#st-btn-diag'));

  // 设置开关：关闭视频 → localStorage 与 top 实时设置同步
  p.querySelector('[data-toggle="video"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await sleep(50);
  assert.equal(JSON.parse(w.localStorage.getItem('st.settings.v1')).video, false);
  assert.equal(w.__stLiveSetting.video, false);
  assert.ok(p.querySelector('[data-toggle="video"]').className.includes('is-off'));

  // 倍速档位切换
  p.querySelector('[data-ratemode]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await sleep(50);
  assert.equal(JSON.parse(w.localStorage.getItem('st.settings.v1')).rateMode, 'max');
  assert.ok(p.querySelector('[data-ratemode]').textContent.includes('max'));

  // 暂停 / 继续
  p.querySelector('#st-btn-pause').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await sleep(50);
  assert.equal(w.__stPaused, true);
  assert.equal(p.querySelector('#st-btn-pause').textContent, '继续');
  p.querySelector('#st-btn-pause').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await sleep(50);
  assert.equal(w.__stPaused, false);
  assert.equal(p.querySelector('#st-btn-pause').textContent, '暂停');

  // 跳过本节：写入请求标记
  p.querySelector('#st-btn-skip').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await sleep(50);
  assert.ok(typeof w.__stSkipRequest === 'number' && w.__stSkipRequest > 0);
  assert.ok(/跳过本节/.test(p.querySelector('.st-status-text').textContent));

  // 复制诊断（jsdom 无剪贴板 API，走降级分支，不抛错且按钮反馈）
  p.querySelector('#st-btn-diag').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await sleep(50);
  assert.equal(p.querySelector('#st-btn-diag').textContent, '已复制');

  // 实时状态渲染：写入 runtimeStatus 后面板应显示倍速与进度
  w.__stRuntimeStatus = { rate: 2, queue: { total: 3, pending: 2, labels: ['video', 'video'] } };
  await sleep(1150);
  assert.ok(p.querySelector('[data-live="rate"]').textContent.includes('2x'));
  assert.ok(p.querySelector('[data-live="queue"]').textContent.includes('完成 1/3'));

  // 折叠
  p.querySelector('.st-fold').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await sleep(30);
  assert.ok(p.className.includes('is-collapsed'));
  assert.equal(JSON.parse(w.localStorage.getItem('st.panel.prefs.v1')).collapsed, true);

  // 拖拽（标题栏）
  const head = p.querySelector('.st-head');
  head.dispatchEvent(new w.MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 50, clientY: 40 }));
  doc.dispatchEvent(new w.MouseEvent('mousemove', { bubbles: true, clientX: 250, clientY: 240 }));
  doc.dispatchEvent(new w.MouseEvent('mouseup', { bubbles: true, clientX: 250, clientY: 240 }));
  assert.equal(p.style.left, '200px');
  assert.equal(p.style.top, '200px');
  assert.deepEqual(JSON.parse(w.localStorage.getItem('st.panel.prefs.v1')).x, 200);

  dom.window.close();
});
