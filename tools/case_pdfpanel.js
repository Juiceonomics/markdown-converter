// PDF 导出面板与打印准备的自检。
// 注意：无头环境下 window.print() 不产出任何东西，所以「打印」一律打桩，
// 并手动派发 beforeprint / afterprint（浏览器只在真实打印时才会发出它们）。
// 曾经这里只有一句「点下载」的注释、没有任何断言 —— 看似在测打印，实际什么都没测。
try { localStorage.clear(); } catch (e) {}
window.addEventListener('load', function () {
  setTimeout(function () {
    var out = [];
    function t(name, got, want) {
      out.push((String(got) === String(want) ? 'PASS ' : 'FAIL ') + name +
               ' | got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want));
    }
    var printCalls = 0;
    var realPrint = window.print;
    window.print = function () { printCalls++; };

    // ---- 面板与美化的联动 ----
    editor.innerHTML = '<h1>标题</h1><p>正文</p>';
    document.getElementById('btn-pdf').click();
    t('未美化时字号可选', document.getElementById('pdf-opt-font').disabled, false);
    document.getElementById('pdf-cancel').click();
    beautifyDoc('gov');
    document.getElementById('btn-pdf').click();
    t('美化后字号置灰', document.getElementById('pdf-opt-font').disabled, true);
    t('提示文案含方案名', document.querySelector('.pdf-opt-tip').textContent.indexOf('公文') !== -1, true);

    // ---- 下载按钮：必须真的触发打印 ----
    var sel = document.getElementById('pdf-opt-page');
    sel.value = 'A3';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    document.getElementById('pdf-download').click();
    t('点下载触发了打印', printCalls, 1);
    t('弹窗已关闭', document.getElementById('pdf-modal').hidden, true);

    // ---- beforeprint：打印前的准备必须做全 ----
    window.dispatchEvent(new Event('beforeprint'));
    var st = document.getElementById('pdf-print-style');
    t('注入了打印样式', !!st, true);
    var css = st ? st.textContent : '';
    t('样式含纸张 A3', /size:A3/.test(css), true);
    t('样式含边距', /margin:20mm/.test(css), true);
    t('样式含字号', /font-size:12pt !important/.test(css), true);
    t('样式只作用于 .workspace .editor', /\.workspace \.editor\{/.test(css), true);
    t('标题为文档名', document.title, '标题');

    // ---- afterprint：必须还原标题、清理注入的样式 ----
    window.dispatchEvent(new Event('afterprint'));
    t('标题已还原', document.title !== '标题', true);
    t('注入的样式已清理', document.getElementById('pdf-print-style'), null);

    // ---- 源码模式：Ctrl+P 前必须切回富文本，否则打印的是陈旧/空的 .editor ----
    setMode('source');
    source.value = '# 源码标题\n\n源码模式下的正文内容';
    t('已进入源码模式', mode, 'source');
    window.dispatchEvent(new Event('beforeprint'));
    t('源码模式下已切回富文本', mode, 'wysiwyg');
    t('源码内容已同步进编辑器', editor.innerHTML.indexOf('源码模式下的正文内容') !== -1, true);
    window.dispatchEvent(new Event('afterprint'));
    t('源码模式后标题也还原', document.title !== '源码标题', true);

    // ---- 背景色：可选、预览实时反映、并且能真的印出来 ----
    // 起因：用户导出的 PDF 需要白底/指定底色，而应用整体是暖色调，原先没有任何可选项。
    var bgSel = document.getElementById('pdf-opt-bg');
    t('有背景色选项', !!bgSel, true);
    t('默认背景是白色', bgSel.value, '#FFFFFF');

    editor.innerHTML = '<h1>背景测试</h1><p>正文</p>';
    document.getElementById('btn-pdf').click();
    var pv = document.getElementById('pdf-preview');
    function bgOf(el) { return getComputedStyle(el).backgroundColor; }
    t('打开面板时预览纸是白色', bgOf(pv), 'rgb(255, 255, 255)');

    bgSel.value = '#F6F3EC';
    bgSel.dispatchEvent(new Event('change', { bubbles: true }));
    t('预览实时变成暖纸色', bgOf(pv), 'rgb(246, 243, 236)');
    t('选择被持久化', JSON.parse(localStorage.getItem('folio.pdfOpts')).bg, '#F6F3EC');

    window.dispatchEvent(new Event('beforeprint'));
    var css = (document.getElementById('pdf-print-style') || {}).textContent || '';
    t('打印样式里带上了所选背景色', css.indexOf('#F6F3EC') !== -1, true);
    // 没有这条，浏览器默认会把背景色丢掉，用户选了颜色却导出白纸
    t('打印样式强制输出背景（print-color-adjust: exact）', /print-color-adjust:\s*exact/.test(css), true);
    // 页边距区域也要染色，否则纸张四周留一圈白边、看起来像没生效
    t('打印样式把 html/body 页边距一起染色', /html, body/.test(css), true);

    // 光有样式表不够：别处一条 !important 就可能把它压掉。内联 !important 优先级最高。
    t('body 上打了内联背景色', document.body.style.backgroundColor, 'rgb(246, 243, 236)');
    t('该内联声明带 !important（否则压不过打印规则）',
      document.body.style.getPropertyPriority('background-color'), 'important');
    t('正文编辑器也一起染了',
      document.querySelector('.editor').style.backgroundColor, 'rgb(246, 243, 236)');

    window.dispatchEvent(new Event('afterprint'));
    t('afterprint 后 body 的内联背景已撤掉', document.body.style.backgroundColor, '');
    t('afterprint 后编辑器的内联背景也撤掉了',
      document.querySelector('.editor').style.backgroundColor, '');

    // ---- 用户的真实路径：点「下载 PDF」→ window.print() ----
    // 浏览器会在 print() 里触发 beforeprint；这里用打桩模拟它，验证这条路径也带上颜色。
    var seenBg = null;
    var realPrint2 = window.print;
    window.print = function () {
      window.dispatchEvent(new Event('beforeprint'));
      seenBg = document.body.style.backgroundColor;
      window.dispatchEvent(new Event('afterprint'));
    };
    document.getElementById('pdf-download').click();
    window.print = realPrint2;
    t('点「下载 PDF」这条路也把背景色带进去了', seenBg, 'rgb(246, 243, 236)');
    t('真实路径结束后内联背景也撤掉了', document.body.style.backgroundColor, '');

    document.getElementById('btn-pdf').click();
    bgSel.value = '#FFFFFF';
    bgSel.dispatchEvent(new Event('change', { bubbles: true }));
    t('切回白色后预览同步', bgOf(pv), 'rgb(255, 255, 255)');
    document.getElementById('pdf-cancel').click();

    // ---- 版面检查：正常文档通过，超宽表格被报出来并自动适配 ----
    editor.innerHTML = '<h1>普通文档</h1><p>短正文，不该有任何溢出。</p>';
    renderAllAnnots();
    document.getElementById('btn-pdf').click();
    var checkEl = document.getElementById('pdf-check');
    t('面板里有版面检查行', !!checkEl, true);
    t('正常文档版面检查为通过', checkEl.className.indexOf('ok') > -1, true);
    document.getElementById('pdf-cancel').click();

    var LONG2 = 'abcdefghijklmnopqrstuvwxyz0123456789'.repeat(3);
    var cols2 = 12;
    var wideHead = '| ' + Array.from({ length: cols2 }, function (_, i) { return '列' + (i + 1); }).join(' | ') + ' |';
    var wideSep = '|' + Array.from({ length: cols2 }, function () { return '---'; }).join('|') + '|';
    var wideBody = '| ' + Array.from({ length: cols2 }, function () { return LONG2; }).join(' | ') + ' |';
    editor.innerHTML = mdToHtml([wideHead, wideSep, wideBody].join('\n'));
    renderAllAnnots();
    document.getElementById('btn-pdf').click();
    t('版面检查报出了超宽表格',
      document.getElementById('pdf-check').textContent.indexOf('表格') > -1, true);
    window.dispatchEvent(new Event('beforeprint'));
    var wideT = editor.querySelector('table');
    t('打印准备把超宽表格压回纸面',
      wideT.getBoundingClientRect().width <= editorContentWidth() + 2, true);
    window.dispatchEvent(new Event('afterprint'));
    document.getElementById('pdf-cancel').click();

    window.print = realPrint;
    var pre = document.createElement('pre');
    pre.id = 'zz-results';
    pre.textContent = 'ZZBEGIN\n' + out.join('\n') + '\nZZEND';
    document.body.appendChild(pre);
  }, 600);
});
