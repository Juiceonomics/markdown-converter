// 表格宽度 / 列宽 / 导出适配自检。
//
// 用户的核心场景：AI 产出的 Markdown 里带一张很宽的表格，导入后必须能
// ① 看得出它超出了纸面；② 一键压回纸宽；③ 手动调宽度/列宽；④ 导出 PDF 不再溢出；
// ⑤ 切到源码再回来，调好的宽度还在（Markdown 语法存不下列宽，走内联 HTML）。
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
    setTimeout(emit, 30000);
    try {
      await window.__folioReady;
      await new Promise(r => setTimeout(r, 100));

      var LONG = 'abcdefghijklmnopqrstuvwxyz0123456789'.repeat(3);
      var cols = 12;
      var head = '| ' + Array.from({ length: cols }, function (_, i) { return '列' + (i + 1); }).join(' | ') + ' |';
      var sep = '|' + Array.from({ length: cols }, function () { return '---'; }).join('|') + '|';
      var body = '| ' + Array.from({ length: cols }, function () { return LONG; }).join(' | ') + ' |';
      editor.innerHTML = mdToHtml([head, sep, body].join('\n'));
      renderAllAnnots();

      var table = editor.querySelector('table');
      t('守卫：确实渲染出了表格', !!table, true);
      var avail = editorContentWidth();
      var w0 = table.getBoundingClientRect().width;
      out.push('INFO 纸面内容宽=' + Math.round(avail) + 'px 表格宽=' + Math.round(w0) + 'px');
      t('超宽表格被标记出来', table.classList.contains('table-overflow'), true);

      // ---- 一键适应纸面 ----
      fitTableToPage(table);
      t('适应后加上 folio-table 类', table.classList.contains('folio-table'), true);
      t('适应后表格宽度为 100%', table.style.width, '100%');
      t('适应后不再标记为溢出', table.classList.contains('table-overflow'), false);
      var cells = Array.from(table.rows[0].cells);
      var sum = cells.reduce(function (a, c) { return a + (parseFloat(c.style.width) || 0); }, 0);
      t('列宽写成百分比且合计 100%', Math.abs(sum - 100) < 0.5, true);
      t('列宽是百分比而不是像素', /%$/.test(cells[0].style.width), true);

      // ---- 整表宽度 ----
      setTableWidth(table, 70);
      t('整表宽度可改成 70%', table.style.width, '70%');
      evenTableColumns(table);
      var pcts = Array.from(table.rows[0].cells).map(function (c) { return parseFloat(c.style.width) || 0; });
      t('均分后每列约 8.33%', Math.abs(pcts[0] - 100 / cols) < 0.1, true);

      // ---- 源码往返保住宽度 ----
      setTableWidth(table, 70);
      var md = turndownService.turndown(editor.innerHTML);
      t('调过宽度的表格转成 HTML（而不是丢失宽度的 Markdown 表格）', md.indexOf('<table') > -1, true);
      t('转出的 HTML 带宽度信息', /width:\s*70%/.test(md), true);
      var box = document.createElement('div');
      box.innerHTML = mdToHtml(md);
      var back = box.querySelector('table');
      t('往返后仍是表格', !!back, true);
      t('往返后表格宽度还在', back && back.style.width, '70%');
      t('往返后列宽还在', back && /%$/.test(back.rows[0].cells[0].style.width), true);

      // ---- 导出前自动适配 ----
      editor.innerHTML = mdToHtml([head, sep, body].join('\n'));
      renderAllAnnots();
      var t2 = editor.querySelector('table');
      t('守卫：自动适配前确实是溢出的', t2.classList.contains('table-overflow'), true);
      preparePrintLayout();
      t('导出准备后表格不再超出纸面',
        t2.getBoundingClientRect().width <= editorContentWidth() + 2, true);
      t('导出准备后表格已转成百分比布局', t2.classList.contains('folio-table'), true);

      // ---- 光标在表格里时工具条出现 ----
      var cellText = t2.rows[0].cells[0].firstChild;
      var range = document.createRange();
      range.selectNodeContents(cellText || t2.rows[0].cells[0]);
      range.collapse(true);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
      await new Promise(r => setTimeout(r, 160));
      t('光标在表格里时工具条出现', document.getElementById('table-bar').hidden, false);

      setMode('source');
      await new Promise(r => setTimeout(r, 120));
      t('源码模式下工具条隐藏', document.getElementById('table-bar').hidden, true);
      setMode('wysiwyg');

    } catch (e) {
      out.push('FAIL 用例抛错 | ' + (e && e.stack ? e.stack : e));
    }
    emit();
  }, 400);
});
