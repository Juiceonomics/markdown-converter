// 数据安全用例：这些路径一旦出错就是「用户内容静默消失」，优先级高于任何新功能。
//
// 每条断言都对应一个已经实测复现的缺陷（见提交说明）：
//   1. 代码块里的 $a$ 被 hljs 的 span 包住后，renderMath 只查直接父节点 → 误判成公式
//   2. Markdown 脚注 [^1]: 被 marked 当成链接定义 → 脚注正文变成链接 URL，页面上消失
//   3. 打开历史记录直接替换编辑器，当前文档内容在下次保存时被覆盖
//   4. 恢复版本快照同上
//   5. 关闭标签直接删，无确认、无留档
//   6. 一键美化的「撤销原始内容」只在内存里，刷新即丢
//   7. 富文本 ↔ 源码 往返后块级样式（字号/缩进）被 turndown 丢掉
//   8. 中文 .md / .txt 按 UTF-8 硬读，GBK 文件整篇乱码
// 另外守住两条容易被「修过头」的边界：脚注要能转回 Markdown 语法；
// 给块级样式加规则时不能把 <li> 抢走（否则列表结构会坏）。
try { localStorage.clear(); } catch (e) {}
window.addEventListener('load', function () {
  setTimeout(async function () {
    var out = [];
    function t(name, got, want) {
      out.push((String(got) === String(want) ? 'PASS ' : 'FAIL ') + name +
               ' | got=' + JSON.stringify(got) + ' want=' + JSON.stringify(want));
    }
    var emitted = false;
    function emit() {
      if (emitted) return;
      emitted = true;
      var pre = document.createElement('pre');
      pre.textContent = 'ZZBEGIN\n' + out.join('\n') + '\nZZEND';
      document.body.appendChild(pre);
    }
    setTimeout(emit, 25000);
    try {
      await window.__folioReady;

      // ---- 1. 代码块不是公式 ----
      var box = document.createElement('div');
      box.innerHTML = mdToHtml('```js\nconst s = "$a$";\n```');
      t('代码块里的 $a$ 不被渲染成公式', box.querySelectorAll('pre .math-inline, pre .math-block').length, 0);
      t('代码块原文完整保留', (box.querySelector('pre') || {}).textContent.indexOf('$a$') > -1, true);

      // ---- 2. 脚注导入 ----
      var fnHtml = mdToHtml('正文一句[^n1]。\n\n[^n1]: 这是脚注正文\n');
      var fnBox = document.createElement('div');
      fnBox.innerHTML = fnHtml;
      t('脚注正文仍然可见', fnHtml.indexOf('这是脚注正文') > -1, true);
      t('脚注没有被变成伪链接',
        Array.from(fnBox.querySelectorAll('a')).some(a => (a.getAttribute('href') || '').indexOf('%E8%BF%99') > -1), false);
      var fnMd = turndownService.turndown(fnHtml);
      t('脚注能转回 Markdown 语法', fnMd.indexOf('[^1]') > -1 && fnMd.indexOf('[^1]:') > -1, true);

      // 注意：openNewDoc 自带「导入即留档」，所以守卫必须是「新建后再输入的内容」——
      // 那才是用户真正可能丢的部分。否则断言会被创建时的历史记录掩盖成空转。
      function inHistory(mark) {
        return getHistory().some(h => (h.html || '').indexOf(mark) > -1);
      }

      // ---- 3. 打开历史不覆盖当前内容 ----
      openNewDoc('<h1>当前</h1>', null);
      editor.innerHTML = '<h1>当前</h1><p>keep-me-history-123</p>';
      t('守卫：新输入的内容尚未进入历史', inHistory('keep-me-history-123'), false);
      restoreHistoryEntry({ id: 'h1', title: '旧的', html: '<h1>旧</h1><p>old</p>', text: '', savedAt: Date.now() });
      t('打开历史前先留档当前内容', inHistory('keep-me-history-123'), true);

      // ---- 4. 恢复快照不覆盖当前内容 ----
      openNewDoc('<h1>当前2</h1>', null);
      editor.innerHTML = '<h1>当前2</h1><p>keep-me-snap-456</p>';
      t('守卫：新输入的内容尚未进入历史', inHistory('keep-me-snap-456'), false);
      setSnapshots([{ id: 's1', title: '旧快照', file: null, html: '<h1>旧快照</h1><p>snap</p>',
                      text: '', savedAt: Date.now() }]);
      openVersions();
      document.querySelector('#versions-list [data-res]').click();
      t('恢复快照前先留档当前内容', inHistory('keep-me-snap-456'), true);

      // ---- 5. 关闭标签留档 ----
      openNewDoc('<h1>要关</h1>', null);
      editor.innerHTML = '<h1>要关</h1><p>keep-me-close-789</p>';
      t('守卫：新输入的内容尚未进入历史', inHistory('keep-me-close-789'), false);
      closeDoc(activeDocId);
      t('关闭标签时留档内容', inHistory('keep-me-close-789'), true);

      // ---- 6. 美化前的原始内容可找回 ----
      openNewDoc('<h1>美化前标题</h1><p>keep-me-beautify-abc</p>', null);
      t('守卫：美化前还没有这份快照',
        getSnapshots().some(s => (s.html || '').indexOf('keep-me-beautify-abc') > -1), false);
      beautifyDoc('clean');
      t('套用美化前存一份快照',
        getSnapshots().some(s => (s.html || '').indexOf('keep-me-beautify-abc') > -1), true);

      // ---- 7. 源码往返保住块级样式 ----
      openNewDoc('<p style="font-size:20px;text-indent:2em">样式段落 keep-style-xyz</p>', null);
      setMode('source');
      setMode('wysiwyg');
      var p = editor.querySelector('p');
      t('源码往返后段落样式仍在',
        !!p && /font-size:\s*20px/.test(p.getAttribute('style') || ''), true);
      t('源码往返后正文仍在', (editor.innerText || '').indexOf('keep-style-xyz') > -1, true);

      // 块级样式规则不能把列表项抢走：实测抢走会输出 `<li>…</li>\n\n- …`，结构坏掉
      var listMd = turndownService.turndown('<ul><li style="font-size:12px">项目一</li><li>项目二</li></ul>');
      t('带样式的列表仍转成 Markdown 列表',
        /^-\s+项目一/m.test(listMd) && /^-\s+项目二/m.test(listMd), true);

      // ---- 8. 中文文件的编码识别 ----
      t('GBK 文本能正确解码', decodeTextBytes(new Uint8Array([0xD6, 0xD0, 0xCE, 0xC4])).text, '中文');
      t('UTF-8 文本仍按 UTF-8 解码', decodeTextBytes(new TextEncoder().encode('中文')).text, '中文');

    } catch (e) {
      out.push('FAIL 用例抛错 | ' + (e && e.stack ? e.stack : e));
    }
    emit();
  }, 400);
});
