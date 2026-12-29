// 运行环境：拿到真实的页面 window，并定位到顶部学习页窗口（top）
var _self = unsafeWindow,
    url = location.pathname,
    top = _self;

// 非学习页的 iframe 中把 document.domain 降到主域，便于跨子域访问父页面
if (url != '/studyApp/studying' && top != _self.top) document.domain = location.host.replace(/.+?\./, '');
try {
    while (top != _self.top) {
        top = top.parent.document ? top.parent : _self.top;
        if (top.location.pathname.endsWith('/mycourse/studentstudy')) break;
    }
} catch (err) {
    top = _self;
}
