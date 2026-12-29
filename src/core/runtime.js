// 运行时：选取 jQuery（页面自带优先，否则用内联兜底）、切回旧版界面、组装任务点选择器
var $ = _self.jQuery || top.jQuery || (typeof window !== 'undefined' && (window.jQuery || window.$)) || null,
    parent = _self == top ? self : _self.parent,
    Ext = _self.Ext || parent.Ext || {},
    UE = _self.UE,
    vjs = _self.videojs;

$('.Header').find('a:contains(回到旧版)')[0] ? $('.Header').find('a:contains(回到旧版)')[0].click() : '';
if (location.href.indexOf('mooc2=1') != -1) {
    location.href = location.href.replace('mooc2=1', 'mooc2=0');
}
_self.alert = console.log;

// 运行时设置：读取本地保存的面板覆盖值；子 frame 再从 top 窗口同步面板刚改的实时设置
loadSavedSettings();
adoptLiveSettings();
if (top === _self) {
    try { top.__stLiveSetting = pickRuntimeSettings(); } catch (e) { }
}

// 说明：任务点队列改由 knowledge/cards 页的调度器统一驱动（见 core/jobs.js），
// 任务点 iframe 只需注册启动钩子，不再在 runtime 里组装 setting.job 选择器。
