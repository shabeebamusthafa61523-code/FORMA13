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
 * Prints a clean standalone A4 report (without navigation/sidebars) via hidden iframe.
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
  @page { size: A4 ${columns.length >= 7 ? 'landscape' : 'portrait'}; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 11px; }
  .header { background: ${escHtml(accentHex)}; color: #fff; padding: 14px 18px; border-radius: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; }
  .header h1 { margin: 0; font-size: 16px; }
  .header p { margin: 3px 0 0; font-size: 10px; opacity: 0.85; }
  .meta { font-size: 10px; text-align: right; opacity: 0.9; }
  .kpi-row { display: grid; grid-template-columns: repeat(${Math.min(4, Math.max(1, summaryItems.length))}, 1fr); gap: 8px; margin-bottom: 12px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
  .kpi-lbl { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
  .kpi-val { font-size: 13px; font-weight: 800; margin-top: 2px; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; font-size: 10px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #e2e8f0; color: #1e293b; font-weight: 700; text-transform: uppercase; font-size: 9px; }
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

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      win.focus();
      win.onafterprint = cleanup;
      win.print();
    } catch {
      cleanup();
    }
  };

  const doc = iframe.contentDocument || iframe.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
};
