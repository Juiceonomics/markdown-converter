// 图表制作自检：CSV 解析 → SVG 绘制 → PNG 插入 → 双击回填 → 从表格读取。
//
// 用户的真实场景：AI 在 Markdown 里把图表写成一段文字。他需要选中那段文字，
// 贴一份数据（或直接从 AI 给的表格读），生成基础二维图，并且图能进 PDF / Word。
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
    setTimeout(emit, 40000);
    async function waitFor(fn, ms) {
      const t0 = Date.now();
      while (Date.now() - t0 < (ms || 8000)) {
        const v = fn();
        if (v) return v;
        await new Promise(r => setTimeout(r, 100));
      }
      return null;
    }
    try {
      await window.__folioReady;
      await new Promise(r => setTimeout(r, 100));

      // ---- 1. CSV 解析 ----
      var d = parseChartData('月份,销售额,成本\n1月,120,80\n2月,150,90\n3月,140,86');
      t('解析出 3 个 X 标签', d.labels.length, 3);
      t('解析出 2 个系列', d.series.length, 2);
      t('数值解析正确', d.series[0].values[1], 150);
      var q = parseChartData('名称,值\n"甲,组",10\n"乙",20');
      t('带逗号的单元格按 CSV 引号解析', q.labels[0], '甲,组');
      t('百分比 / 千分位也能读', parseChartNumber('1,234.5%'), 1234.5);

      // ---- 2. SVG ----
      var spec = { type: 'line', title: '测试图', xlabel: '月份', ylabel: '销售额',
                   width: 100, grid: true, points: true, values: false,
                   labels: d.labels, series: d.series };
      var svg = chartSVG(spec);
      t('生成了 SVG', svg.indexOf('<svg') === 0, true);
      t('折线图有折线', svg.indexOf('<polyline') > -1, true);
      t('X / Y 轴标题都在', svg.indexOf('月份') > -1 && svg.indexOf('销售额') > -1, true);
      t('图例包含两个系列名', svg.indexOf('销售额') > -1 && svg.indexOf('成本') > -1, true);
      var barSvg = chartSVG(Object.assign({}, spec, { type: 'bar' }));
      t('柱状图有矩形', barSvg.indexOf('<rect') > -1, true);

      // ---- 3. PNG ----
      var png = await svgToPng(svg, 720, 400, 2);
      t('SVG 能转成 PNG', /^data:image\/png;base64,/.test(png), true);

      // ---- 4. 选中文字 → 插入图表（替换）----
      editor.innerHTML = '<p>这段文字要被图表替换</p>';
      var r = document.createRange();
      r.selectNodeContents(editor.querySelector('p'));
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      openChartModal(null);
      chartDataEl.value = 'x,y\n1,2\n2,4\n3,9';
      document.getElementById('chart-width').value = '75';
      updateChartPreview();
      document.getElementById('chart-insert').click();
      var img = await waitFor(function () { return editor.querySelector('img.folio-chart'); }, 10000);
      t('图表已插入', !!img, true);
      t('图片是 PNG', !!(img && /^data:image\/png/.test(img.getAttribute('src') || '')), true);
      t('按选择的宽度插入', img && img.style.width, '75%');
      var saved = null;
      try { saved = JSON.parse(img.getAttribute('data-chart')); } catch (e) {}
      t('图片上保存了可编辑的数据', !!(saved && saved.labels && saved.labels.length === 3), true);
      t('插入时替换了选中的文字',
        (editor.innerText || '').indexOf('这段文字要被图表替换') === -1, true);

      // ---- 5. 双击重新编辑 ----
      openChartForEdit(img);
      var editCsv = document.getElementById('chart-data').value;
      t('编辑时回填 CSV', /^X,/m.test(editCsv) && editCsv.indexOf('2,4') > -1, true);
      t('编辑时按钮变成「更新图表」', document.getElementById('chart-insert').textContent, '更新图表');
      closeChartModal();

      // ---- 6. 从表格读取，并插在表格后面 ----
      editor.innerHTML = mdToHtml('| 月份 | 销售额 |\n|---|---|\n| 1月 | 120 |\n| 2月 | 150 |');
      renderAllAnnots();
      var table = editor.querySelector('table');
      var cell = editor.querySelector('td');
      var r2 = document.createRange();
      r2.selectNodeContents(cell);
      sel.removeAllRanges();
      sel.addRange(r2);
      refreshTableBar();
      openChartModal(table);
      t('从表格读取时自动填入数值', chartDataEl.value.indexOf('120') > -1, true);
      document.getElementById('chart-insert').click();
      var img2 = await waitFor(function () {
        return editor.querySelector('img.folio-chart');
      }, 10000);
      t('从表格生成的图插入成功', !!img2, true);
      t('图插在表格之后，没有塞进单元格',
        !!(img2 && img2.previousElementSibling === table), true);

      // ---- 7. 没有选区时追加到末尾，而不是插到文章开头 ----
      editor.innerHTML = '<h1>保留的标题</h1><p>正文</p>';
      window.getSelection().removeAllRanges();
      openChartModal(null);
      chartDataEl.value = 'x,y\n1,1\n2,2';
      document.getElementById('chart-insert').click();
      var img3 = await waitFor(function () {
        return editor.querySelector('img.folio-chart');
      }, 10000);
      t('无选区时图追加在末尾', !!(img3 && img3 === editor.lastElementChild), true);
      t('原有正文仍在最前面', (editor.firstElementChild || {}).tagName, 'H1');

      // ---- 8. 图表转源码再回来，仍可双击编辑 ----
      var chartMd = turndownService.turndown(img3.outerHTML);
      t('图表转源码时保留 data-chart', chartMd.indexOf('data-chart') > -1, true);
      var backBox = document.createElement('div');
      backBox.innerHTML = mdToHtml(chartMd);
      var backImg = backBox.querySelector('img.folio-chart');
      t('源码往返后图表还在', !!backImg, true);
      t('源码往返后仍可编辑', !!(backImg && backImg.getAttribute('data-chart')), true);

    } catch (e) {
      out.push('FAIL 用例抛错 | ' + (e && e.stack ? e.stack : e));
    }
    emit();
  }, 400);
});
