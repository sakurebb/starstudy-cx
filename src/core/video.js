// 视频：静音自动开播、最大倍速、屏蔽视频内弹题、阻止切屏暂停
function passVideo() {
    skipQuestion();
    // 队列调度器轮到自己时通过 window.__stStartJob 调用；给播放器 2 秒初始化，
    // 视频元素未就绪时每秒重试一次（最多 10 次）
    registerJobHook(function () {
        console.log('[StarStudy] 开始播放视频任务点');
        setTimeout(function () {
            var tries = 0;
            (function attempt() {
                var vd = $('video')[0];
                if (!vd) {
                    if (++tries <= 10) setTimeout(attempt, 1000);
                    return;
                }
                startVideo(vd);
            })();
        }, 2000);
    });
}

// 点击播放按钮（按钮不存在时用 video.play 兜底）并开启最大倍速
function startVideo(vd) {
    try { vd.volume = vd.volume === 0 ? 1 : 0; } catch (e) { }
    var btn = $('.vjs-big-play-button')[0];
    try { btn ? btn.click() : vd.play(); } catch (e) { }
    if (!vd.__stEndHooked) {
        vd.__stEndHooked = true;
        vd.addEventListener('ended', function () { console.log('[StarStudy] 视频已播放到结尾'); });
    }
    if (setting.rateMax) applyMaxRate(vd);
}

// 以该视频支持的最大倍速播放
function applyMaxRate(vd) {
    var target = getMaxPlaybackRate(vd);
    if (setting.rateLimit > 0 && target > setting.rateLimit) target = setting.rateLimit;
    if (!(target > 1)) return;
    var applying = false;
    function apply() {
        if (applying || Math.abs(vd.playbackRate - target) < 0.01) return;
        applying = true;
        try { vd.playbackRate = target; } catch (e) { }
        applying = false;
    }
    apply();
    // 播放器内部可能在 loadstart / play / seek 等时机把倍速重置回 1，这里持续兜底
    vd.addEventListener('ratechange', function () { setTimeout(apply, 0); });
    vd.addEventListener('loadedmetadata', apply);
    vd.addEventListener('play', apply);
    setInterval(apply, 3000);
    publishStatus({ rate: target, rateLimit: setting.rateLimit, rateMode: setting.rateMode });
    console.log('[StarStudy] 播放倍速已设为 ' + target + 'x');
}

// 取目标倍速：
//  - rateMode 'menu'（默认）：先看播放器倍速菜单最大档（当前页面实测 2x），菜单没有档位时退回探测元素上限
//  - rateMode 'max'：忽略菜单，直接探测 <video> 元素本身的上限（Edge/Chromium 通常 16x，平台风控风险高）
function getMaxPlaybackRate(vd) {
    if (setting.rateMode !== 'max') {
        var menuMax = 0;
        $('.vjs-playback-rate .vjs-menu-item, .vjs-playback-rate li').each(function () {
            var m = $(this).text().match(/(\d+(?:\.\d+)?)\s*[xX×倍]/);
            if (m) menuMax = Math.max(menuMax, parseFloat(m[1]));
        });
        if (menuMax > 1) return menuMax;
    }
    // Chromium/Edge 会把 playbackRate 钳制在 [0.0625, 16]，按从高到低试，读回值一致即认为支持
    var probe = [16, 8, 4, 3, 2.5, 2, 1.5, 1.25], prev = vd.playbackRate;
    for (var i = 0; i < probe.length; i++) {
        try { vd.playbackRate = probe[i]; } catch (e) { continue; }
        if (Math.abs(vd.playbackRate - probe[i]) < 0.01) { vd.playbackRate = prev; return probe[i]; }
    }
    vd.playbackRate = prev;
    return 1;
}

// 屏蔽视频内弹题：把 richvideo/initdatawithviewerV2 的响应替换为空数组
function skipQuestion() {
    const originOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (_, url) {
        if (url.indexOf('richvideo/initdatawithviewerV2') > -1) {
            this.addEventListener("readystatechange", function () {
                if (this.readyState === 4) {
                    Object.defineProperty(this, "responseText", {
                        writable: true,
                    });
                    this.responseText = JSON.stringify([]);
                }
            });
        }
        originOpen.apply(this, arguments);
    };
}

// 阻止 mouseout 冒泡，避免页面因鼠标移出/切屏而暂停播放
// 用 document 级单一捕获监听（原实现给页面每个元素逐个挂钩，既慢又覆盖不到动态新增节点）
function stopMouseout() {
    console.log('[StarStudy] 拦截 mouseout（防止切屏暂停）');
    if (document.__stMouseoutStopped) return;
    document.__stMouseoutStopped = true;
    document.addEventListener('mouseout', function (event) {
        event.stopPropagation();
    }, true);
}
