// 入口：按页面类型分派
if (url.endsWith('/mycourse/studentstudy')) {
    stopMouseout();
    Panel.mount();
    switchToNormal();
    _self.checkMobileBrowerLearn = $.noop;
    var classId = location.search.match(/cla[zs]{2}id=(\d+)/i)[1] || 0,
        courseId = _self.courseId || location.search.match(/courseId=(\d+)/i)[1] || 0;
    !setting.jump || setting.lock || $('#coursetree').on('click', '[onclick*=void], [href*=void]', function () {
        _self.getTeacherAjax(courseId, classId, $(this).parent().attr('id').slice(3));
    });
} else if ((url.endsWith('/ananas/modules/video/index.html')) && setting.video) {
    switchToNormal();
    if (setting.review) _self.greenligth = Ext.emptyFn;
    passVideo();
} else if ((url.endsWith('/ananas/modules/innerbook/index.html')) && setting.book) {
    // 由调度器在轮到自己时调用；沿用原先的 setting.time 延迟后再标记完成
    registerJobHook(function () {
        setTimeout(function () {
            _self.setting ? _self.top.onchangepage(_self.getFrameAttr('end')) : _self.greenligth();
        }, setting.time);
    }, setting.time + 1000);
} else if (url.match(/^\/ananas\/modules\/(ppt|pdf)\/index\.html$/) && setting.docs) {
    registerJobHook(function () {
        setTimeout(function () {
            _self.setting ? _self.finishJob() : _self.greenligth();
        }, setting.time);
    }, setting.time + 1000);
    frameElement.setAttribute('download', 1);
    if (_self.downloadNum == '') _self.downloadNum = '1';
} else if (url.endsWith('/knowledge/cards')) {
    checkToNext();
} else if (url.match(/^\/(course|zt)\/\d+\.html$/)) {
    setTimeout(function () {
        +setting.read && _self.sendLogs && $('.course_section:eq(0) .chapterText').click();
    }, setting.time);
} else if (url.endsWith('/ztnodedetailcontroller/visitnodedetail')) {
    setting.read *= 60 / $('.course_section').length;
    setting.read && _self.sendLogs && autoRead();
} else if (url.endsWith('/mycourse/studentcourse')) {
    var gv = location.search.match(/d=\d+&/g);
    setting.total && $('<a>', {
        href: '/moocAnalysis/chapterStatisticByUser?classI' + gv[1] + 'courseI' + gv[0] + 'userId=' + _self.getCookie('_uid') + '&ut=s',
        target: '_blank',
        title: '点击查看章节统计',
        style: 'margin: 0 25px;',
        html: '本课程共' + $('.icon').length + '节，剩余' + $('em:not(.openlock)').length + '节未完成'
    }).appendTo('.zt_logo').parent().width('auto');
} else if (location.hostname == 'i.mooc.chaoxing.com') { } else if (url == '/exam-ans/exam/test') { };

// 进入挂机页面时把面板切回“运行中”状态
function switchToNormal() {
    clearInterval(setting.loop);
    delete setting.loop;
    Panel.setStatus('正在自动执行相关任务，请喝杯茶耐心等待......', true);
}
