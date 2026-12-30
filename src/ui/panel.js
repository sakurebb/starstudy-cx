// 液态玻璃面板（原生 DOM）：状态 / 实时进度 / 可交互控制台 / 折叠 / 拖拽 / 位置记忆
// 面板挂在学习页（top 窗口）；调度器与视频 frame 通过 runtimeStatus（config.js）把状态写到这里展示
var PANEL_CSS = /*__PANEL_CSS__*/;
var PANEL_PREFS_KEY = 'st.panel.prefs.v1';

// 面板可切换的布尔设置（点击即改，立即广播给各 frame 并持久化）
var PANEL_TOGGLES = [
    { key: 'jump', label: '自动切章' },
    { key: 'video', label: '视频' },
    { key: 'audio', label: '音频' },
    { key: 'docs', label: '文档' },
    { key: 'book', label: '图书' },
    { key: 'queue', label: '队列模式' }
];

function panelDoc() {
    try { if (top && top.document) return top.document; } catch (e) { }
    return (_self && _self.document) || document;
}

function panelEl() {
    var doc = panelDoc();
    return doc && doc.getElementById('st-panel');
}

function loadPanelPrefs() {
    try {
        var raw = _self.localStorage && _self.localStorage.getItem(PANEL_PREFS_KEY);
        return raw ? JSON.parse(raw) || {} : {};
    } catch (e) { return {}; }
}

function savePanelPrefs(p) {
    try { _self.localStorage && _self.localStorage.setItem(PANEL_PREFS_KEY, JSON.stringify(p)); } catch (e) { }
}

// 汇总诊断文本（“复制诊断”按钮 / 兜底日志用）
function buildDiagText() {
    var lines = ['[StarStudy] 诊断快照 ' + new Date().toISOString()];
    try { lines.push('version: ' + ((typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '')); } catch (e) { }
    try { lines.push('setting: ' + JSON.stringify(pickRuntimeSettings())); } catch (e) { }
    try {
        var st = runtimeStatus() || {};
        var paused = false;
        try { paused = !!(top && top.__stPaused); } catch (e2) { }
        lines.push('status: ' + JSON.stringify({
            paused: paused, rate: st.rate || null, queue: st.queue || null,
            notice: st.notice && st.notice.until > Date.now() ? st.notice.text : null
        }));
    } catch (e) { }
    try {
        var doc = panelDoc();
        var f = doc && doc.querySelector('iframe[src*="/knowledge/cards"]');
        var info = f && f.contentWindow && f.contentWindow.__stDiagInfo;
        lines.push('cards: ' + (info ? JSON.stringify(info) : '(未找到 cards 调度器信息)'));
    } catch (e) { lines.push('cards: 读取失败 ' + (e && e.message)); }
    return lines.join('\n');
}

function fallbackCopyText(text) {
    try {
        var doc = panelDoc();
        var ta = doc.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        doc.body.appendChild(ta);
        ta.select();
        doc.execCommand('copy');
        doc.body.removeChild(ta);
    } catch (e) { console.warn('[StarStudy] 复制失败，请手动复制：' + text); }
}

function copyDiagnostics(btn) {
    var text = buildDiagText();
    var old = btn.textContent;
    function done() {
        btn.textContent = '已复制';
        setTimeout(function () { btn.textContent = old; }, 1500);
    }
    try {
        if (_self.navigator && _self.navigator.clipboard && _self.navigator.clipboard.writeText) {
            _self.navigator.clipboard.writeText(text).then(done, function () { fallbackCopyText(text); done(); });
            return;
        }
    } catch (e) { }
    fallbackCopyText(text);
    done();
}

var Panel = {
    timer: null,
    resizedBound: false,

    // 组装面板 HTML
    template: function () {
        var ver = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '';
        var togs = PANEL_TOGGLES.map(function (t) {
            var on = !!setting[t.key];
            return '<button type="button" class="st-chip st-toggle' + (on ? ' is-on' : ' is-off') + '" data-toggle="' + t.key + '" title="点击切换（对后续任务点生效）">' + t.label + '</button>';
        }).join('');
        var rm = setting.rateMode === 'max' ? '极限 max' : '菜单档 menu';
        return '' +
            '<div class="st-head">' +
                '<span class="st-orb" aria-hidden="true"></span>' +
                '<span class="st-name">StarStudy 星课助手</span>' +
                '<span class="st-ver">v' + ver + '</span>' +
                '<button type="button" class="st-fold" aria-label="折叠或展开面板" title="折叠 / 展开">' +
                    '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>' +
                '</button>' +
            '</div>' +
            '<div class="st-body">' +
                '<div class="st-status">' +
                    '<span class="st-spin" aria-hidden="true"></span>' +
                    '<span class="st-dot" aria-hidden="true"></span>' +
                    '<span class="st-status-text">正在自动执行相关任务，请喝杯茶耐心等待......</span>' +
                '</div>' +
                '<div class="st-chips st-live">' +
                    '<span class="st-chip is-accent" data-live="rate">倍速 · 待播放</span>' +
                    '<span class="st-chip" data-live="queue">任务点 · -/-</span>' +
                    '<span class="st-chip is-on">work 仅跳过</span>' +
                '</div>' +
                '<div class="st-actions">' +
                    '<button type="button" class="st-btn" id="st-btn-pause" title="暂停/恢复调度（已开始的视频会继续播完）">暂停</button>' +
                    '<button type="button" class="st-btn" id="st-btn-skip" title="立即切到下一小节">跳过本节</button>' +
                    '<button type="button" class="st-btn" id="st-btn-diag" title="复制诊断信息到剪贴板">复制诊断</button>' +
                '</div>' +
                '<div class="st-sec">设置（点击切换，对后续任务点生效）</div>' +
                '<div class="st-chips st-toggles">' + togs +
                    '<button type="button" class="st-chip st-toggle is-on" data-ratemode="1" title="点击切换倍速档位：菜单档=播放器菜单最大档(2x)，极限档=探测 video 上限(16x，风险高)">倍速档位：' + rm + '</button>' +
                '</div>' +
                '<div class="st-foot">已停用自动答题与自动提交 · 章节测验/作业仅跳过不做</div>' +
            '</div>';
    },

    mount: function () {
        var doc = panelDoc();
        if (!doc || !doc.body) return;
        var oldStyle = doc.getElementById('st-panel-style');
        if (oldStyle && oldStyle.parentNode) oldStyle.parentNode.removeChild(oldStyle);
        var oldPanel = doc.getElementById('st-panel');
        if (oldPanel && oldPanel.parentNode) oldPanel.parentNode.removeChild(oldPanel);

        var style = doc.createElement('style');
        style.id = 'st-panel-style';
        style.appendChild(doc.createTextNode(PANEL_CSS));
        (doc.head || doc.documentElement).appendChild(style);

        var box = doc.createElement('div');
        box.id = 'st-panel';
        box.setAttribute('data-spin', '1');
        box.setAttribute('data-warn', '0');
        box.innerHTML = Panel.template();
        doc.body.appendChild(box);

        var prefs = loadPanelPrefs();
        if (prefs.collapsed) box.className = 'is-collapsed';
        if (typeof prefs.x === 'number' && typeof prefs.y === 'number') Panel.place(box, prefs.x, prefs.y);

        var fold = box.querySelector('.st-fold');
        if (fold) {
            fold.addEventListener('click', function (e) {
                e.stopPropagation();
                var collapsed = box.className.indexOf('is-collapsed') === -1;
                box.className = collapsed ? 'is-collapsed' : '';
                var p = loadPanelPrefs();
                p.collapsed = collapsed;
                savePanelPrefs(p);
                Panel.place(box, box.offsetLeft, box.offsetTop);
            });
        }
        Panel.bindDrag(box, box.querySelector('.st-head'));

        // 按钮统一走事件委托（排除 .st-head 拖拽区与折叠按钮）
        box.addEventListener('click', function (e) {
            var btn = e.target && e.target.closest ? e.target.closest('button') : null;
            if (!btn || !box.contains(btn)) return;
            e.stopPropagation();

            if (btn.id === 'st-btn-pause') {
                try { top.__stPaused = !top.__stPaused; } catch (err) { }
                noticeStatus(top.__stPaused ? '已暂停调度：新任务点不会再启动，已开始的视频会继续播完' : '已恢复调度', 'info', 6000);
                Panel.liveTick();
                return;
            }
            if (btn.id === 'st-btn-skip') {
                try { top.__stSkipRequest = Date.now(); } catch (err) { }
                noticeStatus('已请求跳过本节，调度器会在约 1 秒内切到下一小节', 'info', 6000);
                Panel.liveTick();
                return;
            }
            if (btn.id === 'st-btn-diag') {
                copyDiagnostics(btn);
                return;
            }
            var key = btn.getAttribute('data-toggle');
            if (key) {
                setting[key] = !setting[key];
                publishSettings();
                Panel.refreshStatic();
                Panel.liveTick();
                return;
            }
            if (btn.getAttribute('data-ratemode')) {
                setting.rateMode = setting.rateMode === 'max' ? 'menu' : 'max';
                publishSettings();
                Panel.refreshStatic();
                Panel.liveTick();
                return;
            }
        });

        Panel.liveTick();
        if (Panel.timer) clearInterval(Panel.timer);
        Panel.timer = setInterval(function () {
            try { Panel.liveTick(); } catch (e) { }
        }, 1000);

        if (!Panel.resizedBound) {
            Panel.resizedBound = true;
            try {
                (doc.defaultView || window).addEventListener('resize', function () {
                    var el = panelEl();
                    if (el) Panel.place(el, el.offsetLeft, el.offsetTop);
                });
            } catch (e) { }
        }
    },

    // 刷新配置开关按钮的选中态
    refreshStatic: function () {
        var el = panelEl();
        if (!el) return;
        [].forEach.call(el.querySelectorAll('[data-toggle]'), function (btn) {
            var k = btn.getAttribute('data-toggle');
            btn.className = 'st-chip st-toggle ' + (setting[k] ? 'is-on' : 'is-off');
        });
        var rb = el.querySelector('[data-ratemode]');
        if (rb) rb.textContent = '倍速档位：' + (setting.rateMode === 'max' ? '极限 max' : '菜单档 menu');
    },

    // 每秒轮询渲染：状态文字（运行中 / 暂停 / 告警）、实时倍速、任务点进度、暂停按钮
    liveTick: function () {
        var el = panelEl();
        if (!el) return;
        var st = runtimeStatus() || {};
        var paused = false;
        try { paused = !!(top && top.__stPaused); } catch (e) { }

        var notice = st.notice;
        var text, warn = false, spin = false;
        if (notice && notice.until > Date.now()) {
            text = notice.text;
            warn = notice.level === 'warn';
        } else if (paused) {
            text = '已暂停调度（点击“继续”恢复；已开始的视频会继续播完）';
        } else {
            text = '正在自动执行相关任务，请喝杯茶耐心等待......';
            spin = true;
        }
        el.setAttribute('data-spin', spin ? '1' : '0');
        el.setAttribute('data-warn', warn ? '1' : '0');
        var t = el.querySelector('.st-status-text');
        if (t && t.textContent !== text) t.textContent = text;
        var orb = el.querySelector('.st-orb');
        if (orb) orb.className = 'st-orb' + (spin ? ' is-busy' : '');

        var rateEl = el.querySelector('[data-live="rate"]');
        if (rateEl) {
            var rateTxt;
            if (!setting.rateMax) rateTxt = '倍速 · 关';
            else if (st.rate) rateTxt = '倍速 · ' + st.rate + 'x' + (setting.rateMode === 'max' ? '（max）' : '');
            else rateTxt = '倍速 · ' + (setting.rateMode === 'max' ? 'max 待播放' : '菜单档待播放');
            if (rateEl.textContent !== rateTxt) rateEl.textContent = rateTxt;
            rateEl.className = 'st-chip ' + (setting.rateMax ? 'is-accent' : 'is-off');
        }
        var qEl = el.querySelector('[data-live="queue"]');
        if (qEl) {
            var q = st.queue;
            var qTxt = (q && q.total > 0) ? ('任务点 · 完成 ' + Math.max(0, q.total - q.pending) + '/' + q.total) : '任务点 · 无';
            if (qEl.textContent !== qTxt) qEl.textContent = qTxt;
            qEl.className = 'st-chip ' + (q && q.total > 0 ? 'is-on' : 'is-off');
        }
        var pb = el.querySelector('#st-btn-pause');
        if (pb) {
            var pTxt = paused ? '继续' : '暂停';
            if (pb.textContent !== pTxt) pb.textContent = pTxt;
            pb.className = 'st-btn' + (paused ? ' is-on' : '');
        }
    },

    place: function (box, x, y) {
        var doc = box.ownerDocument || document;
        var vw = doc.documentElement.clientWidth || window.innerWidth || 1280;
        var vh = doc.documentElement.clientHeight || window.innerHeight || 800;
        var w = box.offsetWidth || 340, h = box.offsetHeight || 110;
        x = Math.max(8, Math.min(x, Math.max(8, vw - w - 8)));
        y = Math.max(8, Math.min(y, Math.max(8, vh - h - 8)));
        box.style.left = x + 'px';
        box.style.top = y + 'px';
    },

    bindDrag: function (box, handle) {
        if (!handle) return;
        var ownerDoc = box.ownerDocument || document;
        var dragging = false, moved = false, sx = 0, sy = 0, sl = 0, st = 0;

        function onMove(e) {
            if (!dragging) return;
            moved = true;
            Panel.place(box, sl + (e.clientX - sx), st + (e.clientY - sy));
        }
        function onUp() {
            if (!dragging) return;
            dragging = false;
            ownerDoc.removeEventListener('mousemove', onMove, true);
            ownerDoc.removeEventListener('mouseup', onUp, true);
            if (moved) {
                var p = loadPanelPrefs();
                var left = parseFloat(box.style.left), topY = parseFloat(box.style.top);
                p.x = Math.round(isNaN(left) ? box.offsetLeft : left);
                p.y = Math.round(isNaN(topY) ? box.offsetTop : topY);
                savePanelPrefs(p);
            }
        }
        handle.addEventListener('mousedown', function (e) {
            if (e.button !== 0) return;
            if (e.target && e.target.closest && e.target.closest('.st-fold')) return;
            var r = box.getBoundingClientRect();
            dragging = true;
            moved = false;
            sx = e.clientX; sy = e.clientY;
            sl = r.left; st = r.top;
            box.style.left = sl + 'px';
            box.style.top = st + 'px';
            ownerDoc.addEventListener('mousemove', onMove, true);
            ownerDoc.addEventListener('mouseup', onUp, true);
            e.preventDefault();
        });
    }
};
