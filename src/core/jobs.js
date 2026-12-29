// ===== 任务点队列（运行在 knowledge/cards 页面）=====
// 一个学习小节里可能有多个任务点 iframe（视频 / 音频 / 文档 / 图书）。由 cards 页的调度器统一驱动：
//  - 各任务点 iframe 内的脚本注册幂等启动钩子 window.__stStartJob（见 registerJobHook）
//  - 队列模式(queue=1)：每轮只驱动“文档顺序里第一个未完成任务点”的钩子；并行模式(queue=0)：驱动全部未完成任务点
//  - 任务点完成后其容器带上 .ans-job-finished；全部完成后自动切下一小节
//  - work（章节测验/作业）不在任务点 iframe 列表里，不参与队列
//  - 调度判断全部用 cards 文档自己的原生 DOM（不再跨文档使用 jQuery 选择器，避免选不到任务点导致全部放行）

// 任务点类型标签（日志 / 调试用）
function jobLabel(ifr) {
    var src = (ifr && (ifr.getAttribute('src') || ifr.src)) || '';
    if (src.indexOf('/video/index.html') > -1) return 'video';
    if (src.indexOf('/audio/index.html') > -1) return 'audio';
    if (src.indexOf('/innerbook/index.html') > -1) return 'innerbook';
    if (src.indexOf('/ppt/index.html') > -1) return 'ppt';
    if (src.indexOf('/pdf/index.html') > -1) return 'pdf';
    return 'job';
}

// 找任务点 iframe 对应的 .ans-job-icon 标记：可能是 iframe 的前置兄弟，或在祖先元素的前置兄弟/兄弟内部
function jobIconOf(ifr) {
    var n = ifr;
    for (var depth = 0; depth < 3 && n && n.nodeType === 1; depth++) {
        var sib = n.previousElementSibling;
        while (sib) {
            if (sib.classList && sib.classList.contains('ans-job-icon')) return sib;
            if (sib.querySelector) {
                var inner = sib.querySelector('.ans-job-icon');
                if (inner) return inner;
            }
            sib = sib.previousElementSibling;
        }
        n = n.parentNode;
    }
    return null;
}

// 任务点外层容器：向上找 .ans-attach-ct / .videoContainer，找不到则退回 iframe 的直接父节点
function jobBox(ifr) {
    var n = ifr.parentNode;
    while (n && n.nodeType === 1) {
        if (n.classList && (n.classList.contains('ans-attach-ct') || n.classList.contains('videoContainer'))) return n;
        n = n.parentNode;
    }
    return ifr.parentNode;
}

// 任务点是否已完成。真实页面里 .ans-job-finished 可能落在：
//  - iframe 自身 / 任意祖先（含 .ans-attach-ct 容器）
//  - .ans-job-icon 自身 / 任意祖先（本页实测：完成标打在 div.ans-job-icon 上）
//  - 任务点容器内部任意后代
function jobIsFinished(ifr) {
    var n, icon = jobIconOf(ifr), box = jobBox(ifr);
    for (n = ifr; n && n.nodeType === 1; n = n.parentNode) {
        if (n.classList && n.classList.contains('ans-job-finished')) return true;
    }
    for (n = icon; n && n.nodeType === 1; n = n.parentNode) {
        if (n.classList && n.classList.contains('ans-job-finished')) return true;
    }
    if (box && box.querySelector && box.querySelector('.ans-job-finished')) return true;
    return false;
}

// 按配置筛出启用的任务点 iframe 类型（work 不在其中）
function jobSrcEnabled(src) {
    src = src || '';
    return !!(
        (setting.video && src.indexOf('/video/index.html') > -1) ||
        (setting.audio && src.indexOf('/audio/index.html') > -1) ||
        (setting.book && src.indexOf('/innerbook/index.html') > -1) ||
        (setting.docs && (src.indexOf('/ppt/index.html') > -1 || src.indexOf('/pdf/index.html') > -1))
    );
}

// 文档中所有启用的任务点 iframe（文档顺序，不要求 icon 标记）
function jobIframes(doc) {
    var all = doc.querySelectorAll('iframe'), out = [];
    for (var i = 0; i < all.length; i++) {
        var src = all[i].getAttribute('src') || all[i].src || '';
        if (jobSrcEnabled(src)) out.push(all[i]);
    }
    return out;
}

// 文档中带 .ans-job-icon 标记的任务点 iframe（文档顺序）
function markedJobs(doc) {
    return jobIframes(doc).filter(function (ifr) { return !!jobIconOf(ifr); });
}

// 文档中所有“未完成”的任务点 iframe（文档顺序）
function pendingJobs(doc) {
    return markedJobs(doc).filter(function (ifr) { return !jobIsFinished(ifr); });
}

// 本节任务点是否全部完成；有任务点 iframe 却完全找不到 .ans-job-icon 标记时返回 false 并警告一次，避免误跳章节
function sectionAllDone() {
    var all = jobIframes(document);
    if (!all.length) return true;
    var marked = all.filter(function (ifr) { return !!jobIconOf(ifr); });
    if (!marked.length) {
        if (!sectionAllDone.warned) {
            sectionAllDone.warned = true;
            console.warn('[StarStudy] 未找到 .ans-job-icon 任务点标记，已暂停本节自动切章，请反馈页面结构');
        }
        return false;
    }
    return marked.every(function (ifr) { return jobIsFinished(ifr); });
}

// 本节调度器：每 1.2 秒按队列规则驱动任务点；每 setting.time 检查一次是否全部完成、是否切下一小节
function checkToNext() {
    _self.__stQueueActive = true;   // 告知各任务点 iframe：有调度器在，别自行开播
    var lastSig = '', ticks = 0;
    var started = typeof WeakSet === 'function' ? new WeakSet() : null;
    var warned = typeof WeakSet === 'function' ? new WeakSet() : null;
    var described = typeof WeakSet === 'function' ? new WeakSet() : null;

    function nodeBrief(n) {
        if (!n || n.nodeType !== 1) return '';
        return n.tagName.toLowerCase() + '.' + String(n.className || '').trim().replace(/\s+/g, '.');
    }

    // 首次轮到某任务点时，打印一次它的容器结构与前置兄弟，便于核对真实 DOM
    function describeJob(ifr) {
        if (!described || described.has(ifr)) return;
        described.add(ifr);
        var chain = [], n = ifr.parentNode, i = 0;
        while (n && n.nodeType === 1 && i++ < 6) { chain.push(nodeBrief(n)); n = n.parentNode; }
        var prev = [], s = ifr.previousElementSibling;
        while (s && prev.length < 5) { prev.unshift(nodeBrief(s)); s = s.previousElementSibling; }
        console.log('[StarStudy] 任务点结构：容器链 ' + chain.join(' ← ') + ' ｜ 前置兄弟 [' + prev.join(', ') + ']');
    }

    // 等待中的任务点状态快照（每 5 个 tick 打一次）：看它是不是已经播完、有没有被标记完成
    function diagnose(ifr, pendLen) {
        var info = '';
        try {
            var fw = ifr.contentWindow;
            info += 'hook=' + (fw && typeof fw.__stStartJob === 'function' ? 'yes' : 'no');
            var v = null, canRead = false;
            try { v = fw.document.querySelector('video'); canRead = true; } catch (e) { }
            if (!canRead) info += ' 读不到iframe文档(跨域?)';
            else if (v) info += ' video{ended:' + v.ended + ',paused:' + v.paused + ',t:' + (Number(v.currentTime) || 0).toFixed(1) + ',dur:' + (isFinite(v.duration) ? Number(v.duration).toFixed(1) : '?') + '}';
            else info += ' video=null';
        } catch (e) { info += ' 诊断异常:' + e.message; }
        var finList = document.querySelectorAll('.ans-job-finished');
        var box = jobBox(ifr);
        var finInfo = '';
        if (finList.length) {
            var el = finList[0];
            finInfo = '[' + el.tagName.toLowerCase() + '.' + String(el.className || '').trim().replace(/\s+/g, '.') +
                (box && box.contains && box.contains(el) ? '，在首个任务点容器内' : '，不在首个任务点容器内') + ']';
        }
        info += ' ；.ans-job-finished 元素数=' + finList.length + finInfo;
        console.log('[StarStudy] 诊断：待完成 ' + pendLen + ' 个，首个=' + jobLabel(ifr) + '，' + info);
    }

    function tick() {
        try {
            ticks++;
            var all = markedJobs(document);
            var pend = all.filter(function (ifr) { return !jobIsFinished(ifr); });
            var sig = pend.map(jobLabel).join(',');
            if (sig !== lastSig) {
                lastSig = sig;
                console.log('[StarStudy] 任务点队列：共 ' + all.length + ' 个，待完成 ' + pend.length + ' 个' + (sig ? '（' + sig + '）' : ''));
            }
            var targets = setting.queue ? pend.slice(0, 1) : pend;
            targets.forEach(function (ifr) {
                describeJob(ifr);
                var ok = false;
                try {
                    var fw = ifr.contentWindow;
                    if (fw && typeof fw.__stStartJob === 'function') { fw.__stStartJob(); ok = true; }
                } catch (e) { }
                if (ok) {
                    if (started && !started.has(ifr)) {
                        started.add(ifr);
                        console.log('[StarStudy] 调度启动：' + jobLabel(ifr) + '（待完成 ' + pend.length + ' 个）');
                    }
                } else if (!warned || !warned.has(ifr)) {
                    if (warned) warned.add(ifr);
                    console.warn('[StarStudy] ' + jobLabel(ifr) + ' 任务点脚本尚未就绪，稍后自动重试');
                }
            });
            // 每 6 秒给“仍排在第一的未完成任务点”打一次状态快照，用于排查“已启动但未完成/未切换”
            if (pend.length && ticks % 5 === 0) diagnose(pend[0], pend.length);
        } catch (e) { console.error('[StarStudy]', e); }
    }

    tick();
    setInterval(tick, 1200);
    setInterval(function () {
        if (setting.jump && sectionAllDone()) toNext();
    }, setting.time);
}

function toNext() {
    let $ = _self.parent.$;
    var $cur = $('#cur' + $('#chapterIdid').val()),
        $tip = $('span.currents ~ span'),
        sel = setting.review ? 'html' : '.blue';
    if (!$cur.has(sel).length && $tip.length) return $tip.eq(0).click();
    $tip = $('.roundpointStudent, .roundpoint').parent();
    $tip = $tip.slice($tip.index($cur) + 1).not(':has(' + sel + ')');
    $tip.not(setting.lock ? ':has(.lock)' : 'html').find('span').eq(0).click();
    $tip.length || setting.course && switchCourse();
}

function switchCourse() {
    console.log('[StarStudy] 所有章节均完成！');
}

// 沿父窗口链查看是否处于 cards 页调度器管辖（调度器启动时会在 cards 窗口上打 __stQueueActive 标记）
function queueControlled() {
    try {
        var w = _self;
        for (var i = 0; i < 5 && w.parent && w.parent !== w; i++) {
            w = w.parent;
            if (w.__stQueueActive) return true;
        }
    } catch (e) { }
    return false;
}

// 在任务点 iframe 内注册幂等启动钩子 window.__stStartJob，供 cards 页调度器跨帧调用；
// 若没有调度器（例如直接打开模块页），则 fallbackDelay 后自行启动一次
function registerJobHook(fn, fallbackDelay) {
    var fired = false;
    _self.__stStartJob = function () {
        if (fired) return;
        fired = true;
        try { fn(); } catch (e) { console.error('[StarStudy]', e); }
    };
    setTimeout(function () {
        if (!fired && !queueControlled()) _self.__stStartJob();
    }, typeof fallbackDelay === 'number' ? fallbackDelay : 2500);
}
