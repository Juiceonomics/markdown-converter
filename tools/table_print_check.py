# 超宽表格必须真的「打进纸里」：12 列长内容，按 A4 + 20mm 边距打印后，
# 每一列的表头都必须出现在 PDF 文本里，且所有文字的右边界不能越过页边距。
#
# 为什么值得单独做一项真实打印检查：
#   表格溢出在屏幕上只是「不好看」，导出 PDF 时却会直接把右边几列裁掉 —— 这是用户
#   最初反馈的问题。DOM 断言只能证明表格被标记/适配，只有真打一份才能证明没被裁。
#
# 用法: python tools/table_print_check.py
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harness  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BROWSER = os.environ.get("FOLIO_BROWSER") or r"C:\Program Files\Google\Chrome\Application\chrome.exe"
SRC = os.path.join(REPO, "index.html")
COLS = 12
MARK = "ZZTABLEMARK"

SETUP = """
<script>
try { localStorage.clear(); } catch (e) {}
window.addEventListener('load', function () {
  setTimeout(function () {
    var token = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    var head = '| ' + Array.from({ length: %d }, function (_, i) {
      return 'C' + (i < 9 ? '0' : '') + (i + 1);
    }).join(' | ') + ' |';
    var sep = '|' + Array.from({ length: %d }, function () { return '---'; }).join('|') + '|';
    var body = '| ' + Array.from({ length: %d }, function () { return token; }).join(' | ') + ' |';
    editor.innerHTML = mdToHtml('<h1>%s</h1>' + [head, sep, body].join('\\n'));
    renderAllAnnots();
    // 模拟用户把表格调到 70%%：导出时必须按 70%% 排、且不越界
    var t = editor.querySelector('table');
    if (t) applyTablePercentLayout(t, 70);
    window.dispatchEvent(new Event('beforeprint'));
  }, 900);
});
</script>
""" % (COLS, COLS, COLS, MARK)


def main():
    print("=" * 68)
    print("超宽表格 · 真实打印检查 —", os.path.basename(BROWSER))
    print("=" * 68)
    html = open(SRC, encoding="utf-8").read()
    idx = html.rfind("</body>")
    assert idx != -1, "找不到 </body>"
    patched = html[:idx] + SETUP + "\n" + html[idx:]

    hp = os.path.join(REPO, "_t_tableprint.html")
    pp = os.path.join(REPO, "_t_tableprint.pdf")
    open(hp, "w", encoding="utf-8").write(patched)
    try:
        ok = harness.print_to_pdf("file:///" + hp.replace("\\", "/"), pp,
                                  ["--no-pdf-header-footer", "--virtual-time-budget=9000"],
                                  attempts=2, timeout=90)
        if not ok or not os.path.exists(pp):
            print("PDF 未生成，无法判定")
            hint = harness.missing_output_hint()
            if hint:
                print(hint)
            return 1
        import pymupdf
        doc = pymupdf.open(pp)
        text = "\n".join(p.get_text() for p in doc)
        pages = doc.page_count
        # 页宽 / 页边距：A4=595pt，20mm≈56.7pt
        page_w = doc[0].rect.width
        content_right = page_w - 56.7 + 2.5
        max_x1 = 0
        overflow_spans = 0
        for p in doc:
            for b in p.get_text("dict")["blocks"]:
                for ln in b.get("lines", []):
                    for sp in ln.get("spans", []):
                        x1 = sp.get("bbox", [0, 0, 0, 0])[2]
                        if x1 > max_x1:
                            max_x1 = x1
                        if x1 > content_right:
                            overflow_spans += 1
        doc.close()
        missing = [("C%02d" % (i + 1)) for i in range(COLS) if ("C%02d" % (i + 1)) not in text]
        body_ok = MARK in text
        print("页数=%d 页宽=%.0fpt 内容右界≈%.0fpt 最右文字=%.1fpt" %
              (pages, page_w, content_right, max_x1))
        print("正文标记打出来了       :", body_ok, " <- False 则测试无效")
        print("12 列表头全部在 PDF 里 :", not missing, ("缺失=" + ",".join(missing)) if missing else "")
        print("没有文字越过页边距     :", overflow_spans == 0, "(越界 span=%d)" % overflow_spans)
        print("-" * 68)
        ok = body_ok and not missing and overflow_spans == 0
        print("结论:", "通过：超宽表格被完整压进纸面，没有被裁列" if ok else "未通过")
        return 0 if ok else 1
    finally:
        for f in (hp, pp):
            try:
                os.remove(f)
            except OSError:
                pass


if __name__ == "__main__":
    sys.exit(main())
