// 液态玻璃面板：挂载 / 状态更新 / 折叠 / 拖拽 / 位置记忆（原生 DOM，不依赖 jQuery）
var PANEL_CSS = /*__PANEL_CSS__*/;
var PANEL_PREFS_KEY = 'st.panel.prefs.v1';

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

var Panel = {
    resizedBound: false,

    // 组装面板 HTML（胶囊内容来自运行时 setting）
    template: function () {
        var chips = [];
        function chip(text, on, accent) {
            chips.push('<span class="st-chip' + (on ? ' is-on' : ' is-off') + (accent ? ' is-accent' : '') + '">' + text + '</span>');
        }
        chip(setting.rateMax ? '倍速 · ' + (setting.rateLimit > 0 ? '≤' + setting.rateLimit + 'x' : '最大') : '倍速 · 关', !!setting.rateMax, !!setting.rateMax);
        chip('跳过 work 任务点', true);
        chip('视频', !!setting.video);
        chip('音频', !!setting.audio);
        chip('文档', !!setting.docs);
        chip('图书', !!setting.book);
        if (setting.review) chip('复习模式', true);
        if (!setting.jump) chip('不自动切章', false);

        var ver = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '';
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
                '<div class="st-chips">' + chips.join('') + '</div>' +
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
                // 折叠后宽度变化，位置重新夹回视口
                Panel.place(box, box.offsetLeft, box.offsetTop);
            });
        }
        Panel.bindDrag(box, box.querySelector('.st-head'));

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

    setStatus: function (text, spinning) {
        try {
            var el = panelEl();
            if (!el) return;
            el.setAttribute('data-spin', spinning ? '1' : '0');
            var t = el.querySelector('.st-status-text');
            if (t) t.textContent = text == null ? '' : String(text);
            var orb = el.querySelector('.st-orb');
            if (orb) orb.className = 'st-orb' + (spinning ? ' is-busy' : '');
        } catch (e) { }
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
            // 统一改成 left/top 驱动（原先是 left/top，这里再写一次以防被外部样式改动）
            box.style.left = sl + 'px';
            box.style.top = st + 'px';
            ownerDoc.addEventListener('mousemove', onMove, true);
            ownerDoc.addEventListener('mouseup', onUp, true);
            e.preventDefault();
        });
    }
};
