# 图表必须真的进 PDF：生成一张图插进正文，打印后 PDF 里要有一张图片，
# 且图片右边界不能越过页边距（不能被裁掉）。
#
# 图表以 PNG data URL 插入，走的是和截图/Word 导出同一条 <img> 路径；
# 但「屏幕上看得见」不等于「打印出来还在」，所以单独做一次真实打印。
#
# 用法: python tools/chart_print_check.py
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harness  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BROWSER = os.environ.get("FOLIO_BROWSER") or r"C:\Program Files\Google\Chrome\Application\chrome.exe"
SRC = os.path.join(REPO, "index.html")
MARK = "ZZCHARTMARK"

SETUP = """
<script>
try { localStorage.clear(); } catch (e) {}
window.addEventListener('load', function () {
  setTimeout(function () {
    editor.innerHTML = '<h1>%s</h1><p>下面这张图应当出现在导出的 PDF 里。</p>';
    openChartModal(null);
    chartDataEl.value = '季度,销售额,成本\\nQ1,120,80\\nQ2,150,90\\nQ3,140,86\\nQ4,180,102';
    document.getElementById('chart-title-input').value = '季度趋势';
    document.getElementById('chart-xlabel').value = '季度';
    document.getElementById('chart-ylabel').value = '金额';
    updateChartPreview();
    document.getElementById('chart-insert').click();
    // 等 PNG 生成并插入后再触发打印准备
    var tries = 0;
    var iv = setInterval(function () {
      tries++;
      if (editor.querySelector('img.folio-chart') || tries > 60) {
        clearInterval(iv);
        window.dispatchEvent(new Event('beforeprint'));
      }
    }, 100);
  }, 900);
});
</script>
""" % MARK


def main():
    print("=" * 68)
    print("图表 · 真实打印检查 —", os.path.basename(BROWSER))
    print("=" * 68)
    html = open(SRC, encoding="utf-8").read()
    idx = html.rfind("</body>")
    assert idx != -1, "找不到 </body>"
    patched = html[:idx] + SETUP + "\n" + html[idx:]

    hp = os.path.join(REPO, "_t_chartprint.html")
    pp = os.path.join(REPO, "_t_chartprint.pdf")
    open(hp, "w", encoding="utf-8").write(patched)
    try:
        ok = harness.print_to_pdf("file:///" + hp.replace("\\", "/"), pp,
                                  ["--no-pdf-header-footer", "--virtual-time-budget=12000"],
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
        page = doc[0]
        page_w = page.rect.width
        content_right = page_w - 56.7 + 2.5
        imgs = page.get_images(full=True)
        img_ok = False
        img_x1 = None
        if imgs:
            try:
                bbox = page.get_image_bbox(imgs[0])
                img_x1 = bbox.x1
                img_ok = bbox.x1 <= content_right and bbox.width > 200 and bbox.height > 100
            except Exception as e:
                print("读取图片位置失败:", e)
        doc.close()
        print("正文标记打出来了 :", MARK in text, " <- False 则测试无效")
        print("PDF 里确实有图片 :", len(imgs) > 0, "(数量=%d)" % len(imgs))
        print("图片尺寸/位置合理:", img_ok, ("右边界=%.1fpt 期望<=%.1fpt" % (img_x1, content_right)) if img_x1 else "")
        print("-" * 68)
        ok = (MARK in text) and len(imgs) > 0 and img_ok
        print("结论:", "通过：图表完整进了 PDF，没有被裁切" if ok else "未通过")
        return 0 if ok else 1
    finally:
        for f in (hp, pp):
            try:
                os.remove(f)
            except OSError:
                pass


if __name__ == "__main__":
    sys.exit(main())
