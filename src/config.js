///////////////////////////////////////////////////////////////////////////////
// StarStudy 星课助手 · 默认配置
// 0 = 关闭，1 = 开启；修改后刷新（或重新打开）网课页面才会生效。
// 面板里可实时切换的项（RUNTIME_SETTING_KEYS）改的是本地存储里的覆盖值，不改源码。
///////////////////////////////////////////////////////////////////////////////
var setting = {
    // ============ 通用 ============
    // 默认响应速度（毫秒），不建议小于 3000
    time: 8E3,
    // 自动切换标签 / 章节 / 课程（课程切换需配合 course 参数）
    jump: 1,
    // 跳过带锁（未开放）的章节，即闯关模式或定时发放的任务点
    lock: 1,
    // 当前课程完成后自动切换课程（仅按根目录课程顺序），默认关闭
    course: 0,

    // ============ 任务点开关 ============
    // 视频任务点
    video: 1,
    // 音频任务点
    audio: 1,
    // 文档任务点（PPT / PDF 自动完成阅读）
    docs: 1,
    // 图书阅读任务点（非课程阅读任务点）
    book: 1,
    // 队列模式：任务点逐一完成；关闭则同一页面内所有任务点同时进行
    queue: 1,

    // ============ 视频播放 ============
    // 视频最大倍速总开关
    rateMax: 1,
    // 倍速上限：0 表示不额外限制（直接用探测到的最大值）；想要稳一点可填 2
    rateLimit: 0,
    // 倍速档位：'menu' = 取播放器倍速菜单的最大档（当前页面实测 2x，较稳）
    //           'max'  = 直接探测 <video> 元素上限（Edge/Chromium 通常 16x，平台风控风险高）
    rateMode: 'menu',
    // 卡滞看门狗：当前任务点播放无进展超过该秒数就自动重新加载一次，最多 3 次；0 = 关闭
    stallTime: 90,
    // 复习模式：完整挂机视频(音频)时长，包括任务点已完成的视频/音频
    review: 0,

    // ============ 阅读 / 统计 ============
    // 挂机课程阅读时间（分钟）
    read: '10',
    // 在学习进度页面上方显示章节统计数据
    total: 1,
};

// 面板可实时切换的键（也会被持久化到 localStorage；rateLimit 等数值项仍改源码）
var RUNTIME_SETTING_KEYS = ['jump', 'video', 'audio', 'docs', 'book', 'queue', 'rateMax', 'rateMode'];
var SETTING_STORE_KEY = 'st.settings.v1';

function pickRuntimeSettings() {
    var out = {};
    RUNTIME_SETTING_KEYS.forEach(function (k) { out[k] = setting[k]; });
    return out;
}

// 读取本地保存的覆盖值（每个 frame 启动时执行）
function loadSavedSettings() {
    try {
        var raw = _self.localStorage && _self.localStorage.getItem(SETTING_STORE_KEY);
        if (!raw) return;
        var saved = JSON.parse(raw) || {};
        RUNTIME_SETTING_KEYS.forEach(function (k) {
            if (typeof saved[k] !== 'undefined') setting[k] = saved[k];
        });
    } catch (e) { }
}

// 子 frame 启动时，若 top 窗口已有实时设置（面板改过），以 top 为准
function adoptLiveSettings() {
    try {
        if (top && top !== _self && top.__stLiveSetting) {
            RUNTIME_SETTING_KEYS.forEach(function (k) {
                if (typeof top.__stLiveSetting[k] !== 'undefined') setting[k] = top.__stLiveSetting[k];
            });
        }
    } catch (e) { }
}

// 面板修改设置后调用：更新本地 + 广播给各 frame（top 窗口共享对象）+ 持久化
function publishSettings() {
    try { if (top) top.__stLiveSetting = pickRuntimeSettings(); } catch (e) { }
    try {
        _self.localStorage && _self.localStorage.setItem(SETTING_STORE_KEY, JSON.stringify(pickRuntimeSettings()));
    } catch (e) { }
}

// 调度器等长驻逻辑每轮调用：把面板刚改的值同步进来
function syncLiveSettings() {
    try {
        if (top && top !== _self && top.__stLiveSetting) {
            RUNTIME_SETTING_KEYS.forEach(function (k) {
                if (typeof top.__stLiveSetting[k] !== 'undefined') setting[k] = top.__stLiveSetting[k];
            });
        }
    } catch (e) { }
}

// ============ 运行时状态共享（挂在 top 窗口，面板读取显示，调度器 / 视频 frame 写入） ============
function runtimeStatus() {
    try {
        if (top) {
            if (!top.__stRuntimeStatus) top.__stRuntimeStatus = {};
            return top.__stRuntimeStatus;
        }
    } catch (e) { }
    return {};
}

function publishStatus(patch) {
    var s = runtimeStatus();
    for (var k in patch) {
        if (Object.prototype.hasOwnProperty.call(patch, k)) s[k] = patch[k];
    }
}

// 一次性告警 / 提示，面板会在 ttl 毫秒内优先显示它
function noticeStatus(text, level, ttl) {
    publishStatus({ notice: { text: text, level: level || 'info', until: Date.now() + (ttl || 8000) } });
}
