import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const sanitizePdfText = (val) => String(val ?? '').replace(/₹/g, 'Rs. ');

const escHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Generates and downloads a formatted A4 PDF table report using jsPDF + autoTable.
 */
export const exportTablePdf = ({
  title,
  subtitle = '',
  summaryItems = [],
  columns = [],
  rows = [],
  totalRow = null,
  filename = 'Report.pdf',
  accentColor = [15, 23, 42],
  rightAlignCols = []
}) => {
  const orientation = columns.length >= 7 ? 'l' : 'p';
  const doc = new jsPDF(orientation, 'pt', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(...accentColor);
  doc.rect(0, 0, pageWidth, 64, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text(sanitizePdfText(title), 32, 28);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  const generatedStr = `Generated: ${new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`;
  doc.text(sanitizePdfText(subtitle ? `${subtitle}  |  ${generatedStr}` : generatedStr), 32, 46);

  let startY = 82;

  if (summaryItems.length > 0) {
    const summaryText = summaryItems
      .map(s => `${s.label}: ${sanitizePdfText(s.value)}`)
      .join('    •    ');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(summaryText, 32, startY);
    startY += 16;
  }

  const columnStyles = {};
  rightAlignCols.forEach(idx => {
    columnStyles[idx] = { halign: 'right' };
  });

  const body = rows.map(row => row.map(cell => sanitizePdfText(cell)));
  const foot = totalRow ? [totalRow.map(cell => sanitizePdfText(cell))] : undefined;

  autoTable(doc, {
    startY,
    head: [columns.map(c => sanitizePdfText(c))],
    body,
    foot,
    showFoot: foot ? 'lastPage' : 'never',
    theme: 'grid',
    margin: { left: 32, right: 32, bottom: 28 },
    styles: {
      fontSize: 8,
      cellPadding: 5,
      textColor: [30, 41, 59],
      overflow: 'linebreak'
    },
    headStyles: {
      fillColor: accentColor,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8.5
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    columnStyles
  });

  const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  doc.save(safeName);
};

/**
 * Opens an offscreen full-width iframe to print standalone HTML cleanly (never width:0,
 * which causes Chromium to wrap text vertically into many narrow pages).
 */
export const printHtmlDocument = (html, { width = 1120, height = 800, onBeforePrint = null } = {}) => {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = `${width}px`;
  iframe.style.height = `${height}px`;
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  let printed = false;
  let fallbackTimer = null;

  const waitForAssetsAndPrint = async () => {
    if (printed) return;
    printed = true;
    if (fallbackTimer) clearTimeout(fallbackTimer);
    try {
      const win = iframe.contentWindow;
      const doc = iframe.contentDocument || win.document;

      const imgs = Array.from(doc.images || []).filter((img) => !img.complete);
      const imgPromises = imgs.map(
        (img) =>
          new Promise((resolve) => {
            const done = () => resolve();
            img.addEventListener('load', done, { once: true });
            img.addEventListener('error', done, { once: true });
            setTimeout(done, 1200);
          })
      );
      const fontPromise = doc.fonts?.ready ? doc.fonts.ready.catch(() => {}) : Promise.resolve();
      await Promise.allSettled([fontPromise, ...imgPromises]);

      // Allow two animation frames so newly loaded stylesheets & images settle before measuring height
      await new Promise((resolve) =>
        (win.requestAnimationFrame || requestAnimationFrame)(() =>
          (win.requestAnimationFrame || requestAnimationFrame)(resolve)
        )
      );

      if (typeof onBeforePrint === 'function') {
        onBeforePrint(doc, win);
      }
      win.focus();
      win.onafterprint = cleanup;
      win.print();
    } catch {
      cleanup();
    }
  };

  iframe.onload = () => setTimeout(waitForAssetsAndPrint, 60);

  const doc = iframe.contentDocument || iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  // Safety fallback only if onload fails to fire within 1800ms
  fallbackTimer = setTimeout(waitForAssetsAndPrint, 1800);
};

/**
 * Prints a single React DOM element (e.g., Quotation / Receipt / Invoice modal) inside a clean
 * isolated iframe without background page elements or visibility:hidden blank sheets.
 */
export const printElementInIframe = (
  element,
  { title = 'Document', margin = '6mm', fitOnePage = true, minFitZoom = 0.45 } = {}
) => {
  if (!element) {
    window.print();
    return;
  }

  const headStyles = Array.from(document.head.querySelectorAll('style, link[rel="stylesheet"]'))
    .map((node) => node.outerHTML)
    .join('\n');

  const clone = element.cloneNode(true);
  clone.querySelectorAll('style, .print\\:hidden, .no-print').forEach((el) => el.remove());
  clone.style.boxShadow = 'none';
  clone.style.border = 'none';
  clone.style.borderRadius = '0';
  clone.style.margin = '0 auto';
  clone.style.width = '100%';
  clone.style.maxWidth = '748px';
  clone.style.height = 'auto';
  clone.style.maxHeight = 'none';
  clone.style.overflow = 'visible';

  // Match measurement target height to A4 portrait printable area (297mm minus top/bottom margin)
  const marginMm = parseFloat(String(margin).replace(/[^\d.]/g, '')) || 6;
  const printableHeightPx = ((297 - marginMm * 2) * 96) / 25.4;
  const triggerThresholdPx = Math.round(printableHeightPx - 45);
  const targetFitPx = Math.round(printableHeightPx - 60);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<base href="${escHtml(window.location.origin)}/" />
<title>${escHtml(title)}</title>
${headStyles}
<style>
  @page { size: A4 portrait; margin: ${escHtml(margin)}; }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    height: auto !important;
    min-height: 0 !important;
    width: 100% !important;
    overflow: visible !important;
    background: #ffffff !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .overflow-hidden, .overflow-y-auto, .overflow-x-auto {
    overflow: visible !important;
    max-height: none !important;
  }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
</style>
</head>
<body>${clone.outerHTML}</body>
</html>`;

  printHtmlDocument(html, {
    width: 748,
    height: 1120,
    onBeforePrint: (doc) => {
      if (!fitOnePage) return;
      const target = doc.body.firstElementChild;
      if (!target) return;
      const measuredHeight = Math.max(target.scrollHeight || 0, doc.body.scrollHeight || 0);
      if (measuredHeight > triggerThresholdPx) {
        const rawZoom = targetFitPx / measuredHeight;
        if (rawZoom >= minFitZoom) {
          target.style.zoom = String(Number(Math.min(1, rawZoom).toFixed(3)));
        }
      }
    }
  });
};

/**
 * Prints a clean standalone A4 report (without navigation/sidebars) via full-width offscreen iframe.
 */
export const printTableReport = ({
  title,
  subtitle = '',
  summaryItems = [],
  columns = [],
  rows = [],
  totalRow = null,
  accentHex = '#0f172a',
  rightAlignCols = []
}) => {
  const rightSet = new Set(rightAlignCols);
  const generatedStr = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

  const summaryHtml = summaryItems.length > 0
    ? `<div class="kpi-row">${summaryItems.map(s => `
        <div class="kpi">
          <div class="kpi-lbl">${escHtml(s.label)}</div>
          <div class="kpi-val">${escHtml(s.value)}</div>
        </div>
      `).join('')}</div>`
    : '';

  const headHtml = `<tr>${columns.map((c, idx) => `<th class="${rightSet.has(idx) ? 'num' : ''}">${escHtml(c)}</th>`).join('')}</tr>`;
  const bodyHtml = rows.map(row => `<tr>${row.map((cell, idx) => `<td class="${rightSet.has(idx) ? 'num' : ''}">${escHtml(cell)}</td>`).join('')}</tr>`).join('');
  const footHtml = totalRow
    ? `<tfoot><tr>${totalRow.map((cell, idx) => `<td class="${rightSet.has(idx) ? 'num' : ''}">${escHtml(cell)}</td>`).join('')}</tr></tfoot>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>${escHtml(title)}</title>
<style>
  @page { size: A4 ${columns.length >= 7 ? 'landscape' : 'portrait'}; margin: 8mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 9.5px; line-height: 1.25; }
  .header { background: ${escHtml(accentHex)}; color: #fff; padding: 10px 14px; border-radius: 7px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; }
  .header h1 { margin: 0; font-size: 14px; }
  .header p { margin: 2px 0 0; font-size: 9px; opacity: 0.85; }
  .meta { font-size: 9px; text-align: right; opacity: 0.9; white-space: nowrap; }
  .kpi-row { display: grid; grid-template-columns: repeat(${Math.min(4, Math.max(1, summaryItems.length))}, 1fr); gap: 6px; margin-bottom: 8px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 5px 8px; background: #f8fafc; }
  .kpi-lbl { font-size: 8px; text-transform: uppercase; color: #64748b; font-weight: 700; }
  .kpi-val { font-size: 11px; font-weight: 800; margin-top: 1px; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; font-size: 9px; table-layout: auto; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #e2e8f0; color: #1e293b; font-weight: 700; text-transform: uppercase; font-size: 8px; white-space: nowrap; }
  tbody tr:nth-child(even) { background: #f8fafc; }
  tfoot td { background: #f1f5f9; font-weight: 800; border-top: 2px solid #94a3b8; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escHtml(title)}</h1>
      ${subtitle ? `<p>${escHtml(subtitle)}</p>` : ''}
    </div>
    <div class="meta">Generated: ${escHtml(generatedStr)}</div>
  </div>
  ${summaryHtml}
  <table>
    <thead>${headHtml}</thead>
    <tbody>${bodyHtml}</tbody>
    ${footHtml}
  </table>
</body>
</html>`;

  printHtmlDocument(html);
};
