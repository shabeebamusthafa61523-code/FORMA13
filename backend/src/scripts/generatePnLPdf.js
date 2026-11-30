import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const logoPath = fs.existsSync(path.resolve(__dirname, '../assets/forma13_logo.png'))
  ? path.resolve(__dirname, '../assets/forma13_logo.png')
  : path.resolve('d:/Fabtec/FAB/front crm/public/sidebar_logo.png');
const publicPdfDir = path.resolve(__dirname, '../../uploads/public_pdfs');
const workspacePdfPath = path.resolve('d:/Fabtec/Monthly_Profit_and_Loss_Report_2026.pdf');
const brainPdfPath = path.resolve('C:/Users/Lenovo L460/.gemini/antigravity/brain/11978bb5-2cf2-40ff-a0bf-1b9ddfb6842e/Monthly_Profit_and_Loss_Report_2026.pdf');

if (!fs.existsSync(publicPdfDir)) {
  fs.mkdirSync(publicPdfDir, { recursive: true });
}

const token = 'monthly-pnl-report-2026';
const publicPdfPath = path.join(publicPdfDir, `${token}.pdf`);
const publicMetaPath = path.join(publicPdfDir, `${token}.json`);

const formatINR = (val) => {
  const num = Number(val) || 0;
  const isNeg = num < 0;
  const formatted = Math.abs(num).toLocaleString('en-IN');
  return isNeg ? `-Rs. ${formatted}` : `+Rs. ${formatted}`;
};

const formatPlain = (val) => {
  const num = Number(val) || 0;
  return `Rs. ${num.toLocaleString('en-IN')}`;
};

// Create PDF document in Landscape A4 for optimal financial presentation
const doc = new PDFDocument({
  margin: 36,
  size: 'A4',
  layout: 'landscape',
  autoFirstPage: true,
  bufferPages: true
});

const chunks = [];
doc.on('data', chunk => chunks.push(chunk));
doc.on('end', () => {
  const buffer = Buffer.concat(chunks);
  fs.writeFileSync(workspacePdfPath, buffer);
  fs.writeFileSync(brainPdfPath, buffer);
  fs.writeFileSync(publicPdfPath, buffer);
  fs.writeFileSync(publicMetaPath, JSON.stringify({
    token,
    docTitle: 'Monthly Profit & Loss Report (Year 2026)',
    createdAt: new Date().toISOString(),
    filename: 'Monthly_Profit_and_Loss_Report_2026.pdf'
  }, null, 2));
  console.log('PDF generated successfully at:', workspacePdfPath);
  console.log('Public URL token ready: /public/pdf/' + token);
});

// Color Palette
const navyPrimary = '#1e1b4b';   // Dark Indigo/Navy
const indigoAccent = '#4f46e5';  // Vibrant Indigo
const emeraldProfit = '#047857'; // Forest Green
const emeraldBg = '#ecfdf5';
const roseLoss = '#be123c';     // Rose Red
const roseBg = '#fff1f2';
const slateText = '#334155';
const lightBorder = '#cbd5e1';
const tableHeaderBg = '#1e293b';

// Helper for drawing header
const drawHeader = (pageNumber, totalPages) => {
  // Top Banner Bar
  doc.rect(36, 25, 770, 4).fill(indigoAccent);

  // Logo or Brand Name
  try {
    if (fs.existsSync(logoPath)) {
      doc.image(logoPath, 36, 33, { height: 35 });
    } else {
      doc.fillColor(indigoAccent).font('Helvetica-Bold').fontSize(18).text('FORMA 13', 36, 35);
    }
  } catch (e) {
    doc.fillColor(indigoAccent).font('Helvetica-Bold').fontSize(18).text('FORMA 13', 36, 35);
  }

  // Header Title
  doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(16).text('MONTHLY PROFIT & LOSS REPORT — YEAR 2026', 140, 36);
  doc.fillColor('#64748b').font('Helvetica').fontSize(9).text('Dual-Perspective Analysis: Project Site Direct Margin vs Comprehensive Net Profit', 140, 54);

  // Date and Meta on Right
  const generatedDate = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  doc.fillColor('#475569').font('Helvetica-Bold').fontSize(8.5).text(`Generated: ${generatedDate}`, 650, 36, { align: 'right', width: 156 });
  doc.fillColor('#64748b').font('Helvetica').fontSize(8).text('Source: FORMA 13 CRM Engine', 650, 48, { align: 'right', width: 156 });

  // Divider line
  doc.strokeColor('#e2e8f0').lineWidth(0.8).moveTo(36, 74).lineTo(806, 74).stroke();
};

// ==========================================
// PAGE 1: EXECUTIVE DASHBOARD & SUMMARY TABLE
// ==========================================
drawHeader(1, 2);

// Summary KPI Cards (4 cards across width)
const cardY = 86;
const cardHeight = 54;
const cardWidth = 185;
const cardGap = 10;

// Card 1: Total Revenue
doc.roundedRect(36, cardY, cardWidth, cardHeight, 6).fillAndStroke('#f8fafc', '#e2e8f0');
doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.5).text('TOTAL REVENUE INFLOWS', 46, cardY + 8);
doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(14).text('Rs. 9,84,777', 46, cardY + 22);
doc.fillColor('#64748b').font('Helvetica').fontSize(7).text('Client Incomes + Scrap Sales', 46, cardY + 40);

// Card 2: Total Site Direct Costs
const card2X = 36 + cardWidth + cardGap;
doc.roundedRect(card2X, cardY, cardWidth, cardHeight, 6).fillAndStroke('#f8fafc', '#e2e8f0');
doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.5).text('TOTAL SITE DIRECT COSTS', card2X + 10, cardY + 8);
doc.fillColor(slateText).font('Helvetica-Bold').fontSize(14).text('Rs. 7,30,751', card2X + 10, cardY + 22);
doc.fillColor('#64748b').font('Helvetica').fontSize(7).text('Net Purchases + Wages + Site Exp', card2X + 10, cardY + 40);

// Card 3: Site Margin (Without Gen Exp)
const card3X = card2X + cardWidth + cardGap;
doc.roundedRect(card3X, cardY, cardWidth, cardHeight, 6).fillAndStroke(emeraldBg, '#a7f3d0');
doc.fillColor(emeraldProfit).font('Helvetica-Bold').fontSize(7.5).text('P&L WITHOUT GEN EXP (SITE MARGIN)', card3X + 10, cardY + 8);
doc.fillColor(emeraldProfit).font('Helvetica-Bold').fontSize(14).text('+Rs. 2,54,026', card3X + 10, cardY + 22);
doc.fillColor(emeraldProfit).font('Helvetica').fontSize(7).text('Status: SITE PROFIT (Cumulative)', card3X + 10, cardY + 40);

// Card 4: Net Profit (With Gen Exp)
const card4X = card3X + cardWidth + cardGap;
doc.roundedRect(card4X, cardY, cardWidth, cardHeight, 6).fillAndStroke('#eef2ff', '#c7d2fe');
doc.fillColor(indigoAccent).font('Helvetica-Bold').fontSize(7.5).text('P&L WITH GEN EXP (NET PROFIT)', card4X + 10, cardY + 8);
doc.fillColor(indigoAccent).font('Helvetica-Bold').fontSize(14).text('+Rs. 2,09,907', card4X + 10, cardY + 22);
doc.fillColor(indigoAccent).font('Helvetica').fontSize(7).text('Status: NET PROFIT (After Overheads)', card4X + 10, cardY + 40);

// Section Title: Monthly Table
const tableTitleY = 154;
doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(11).text('1. Historical Monthly Performance Breakdown (Year 2026)', 36, tableTitleY);

// Table Geometry
const tableY = 172;
const colWidths = [
  28,   // #
  95,   // Month
  75,   // Income Total
  75,   // Net Purchases
  58,   // Net Salaries
  58,   // Site Exp
  95,   // P&L Without Gen Exp
  65,   // Gen Exp
  95,   // P&L With Gen Exp
  76    // Status
];
const headers = [
  '#',
  'Month',
  'Total Income',
  'Net Purchases',
  'Net Salaries',
  'Site Exp',
  'P&L (Site Margin)',
  'Gen Exp',
  'P&L (Net Profit)',
  'Status'
];

// Table Header Row
const totalTableWidth = colWidths.reduce((a, b) => a + b, 0);
doc.rect(36, tableY, totalTableWidth, 22).fill(tableHeaderBg);

let hX = 36;
headers.forEach((h, i) => {
  const w = colWidths[i];
  const align = i === 0 || i === 9 ? 'center' : (i === 1 ? 'left' : 'right');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(7.5);
  doc.text(h, hX + 4, tableY + 6, { width: w - 8, align });
  hX += w;
});

// Table Rows Data
const rowsData = [
  {
    idx: '1',
    month: 'November 2026',
    income: 'Rs. 1,90,677',
    purchases: 'Rs. 80,384',
    salaries: 'Rs. 12,000',
    siteExp: 'Rs. 6,260',
    pnlWithout: '+Rs. 92,033',
    isWithoutProfit: true,
    genExp: 'Rs. 12,979',
    pnlWith: '+Rs. 79,054',
    isWithProfit: true,
    status: 'PROFIT'
  },
  {
    idx: '2',
    month: 'October 2026',
    income: 'Rs. 3,14,400',
    purchases: 'Rs. 1,08,788',
    salaries: 'Rs. 8,000',
    siteExp: 'Rs. 4,070',
    pnlWithout: '+Rs. 1,93,542',
    isWithoutProfit: true,
    genExp: 'Rs. 28,780',
    pnlWith: '+Rs. 1,64,762',
    isWithProfit: true,
    status: 'PROFIT'
  },
  {
    idx: '3',
    month: 'September 2026',
    income: 'Rs. 4,24,700',
    purchases: 'Rs. 4,19,823',
    salaries: 'Rs. 36,400',
    siteExp: 'Rs. 20,595',
    pnlWithout: '-Rs. 52,118',
    isWithoutProfit: false,
    genExp: 'Rs. 2,360',
    pnlWith: '-Rs. 54,478',
    isWithProfit: false,
    status: 'LOSS'
  },
  {
    idx: '4',
    month: 'August 2026',
    income: 'Rs. 55,000',
    purchases: 'Rs. 29,281',
    salaries: 'Rs. 4,000',
    siteExp: 'Rs. 1,150',
    pnlWithout: '+Rs. 20,569',
    isWithoutProfit: true,
    genExp: 'Rs. 0',
    pnlWith: '+Rs. 20,569',
    isWithProfit: true,
    status: 'PROFIT'
  }
];

let curY = tableY + 22;
const rowHeight = 22;

rowsData.forEach((r, rIdx) => {
  const bg = rIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
  doc.rect(36, curY, totalTableWidth, rowHeight).fillAndStroke(bg, '#e2e8f0');

  let rX = 36;
  const cells = [
    r.idx,
    r.month,
    r.income,
    r.purchases,
    r.salaries,
    r.siteExp,
    r.pnlWithout,
    r.genExp,
    r.pnlWith,
    r.status
  ];

  cells.forEach((c, i) => {
    const w = colWidths[i];
    const align = i === 0 || i === 9 ? 'center' : (i === 1 ? 'left' : 'right');

    if (i === 6) {
      doc.fillColor(r.isWithoutProfit ? emeraldProfit : roseLoss).font('Helvetica-Bold').fontSize(8);
    } else if (i === 8) {
      doc.fillColor(r.isWithProfit ? indigoAccent : roseLoss).font('Helvetica-Bold').fontSize(8);
    } else if (i === 9) {
      // Status Badge
      const isProfit = r.status === 'PROFIT';
      doc.roundedRect(rX + (w - 52) / 2, curY + 4, 52, 14, 3)
         .fillAndStroke(isProfit ? emeraldBg : roseBg, isProfit ? '#a7f3d0' : '#fecdd3');
      doc.fillColor(isProfit ? emeraldProfit : roseLoss).font('Helvetica-Bold').fontSize(7);
      doc.text(r.status, rX, curY + 7, { width: w, align: 'center' });
      rX += w;
      return;
    } else {
      doc.fillColor(slateText).font(i === 1 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
    }

    doc.text(c, rX + 4, curY + 6, { width: w - 8, align });
    rX += w;
  });

  curY += rowHeight;
});

// TOTAL / SUMMARY ROW
doc.rect(36, curY, totalTableWidth, 24).fillAndStroke('#f1f5f9', '#94a3b8');
let totX = 36;
const totalCells = [
  '',
  '2026 TOTALS',
  'Rs. 9,84,777',
  'Rs. 6,38,276',
  'Rs. 60,400',
  'Rs. 32,075',
  '+Rs. 2,54,026',
  'Rs. 44,119',
  '+Rs. 2,09,907',
  'PROFIT'
];

totalCells.forEach((c, i) => {
  const w = colWidths[i];
  const align = i === 0 || i === 9 ? 'center' : (i === 1 ? 'left' : 'right');
  if (i === 6) {
    doc.fillColor(emeraldProfit).font('Helvetica-Bold').fontSize(8.5);
  } else if (i === 8) {
    doc.fillColor(indigoAccent).font('Helvetica-Bold').fontSize(8.5);
  } else if (i === 9) {
    doc.roundedRect(totX + (w - 52) / 2, curY + 5, 52, 14, 3).fillAndStroke(emeraldBg, '#a7f3d0');
    doc.fillColor(emeraldProfit).font('Helvetica-Bold').fontSize(7.5);
    doc.text('PROFIT', totX, curY + 8, { width: w, align: 'center' });
    totX += w;
    return;
  } else {
    doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(8);
  }
  doc.text(c, totX + 4, curY + 7, { width: w - 8, align });
  totX += w;
});

curY += 34;

// Key Observations Box
doc.roundedRect(36, curY, totalTableWidth, 120, 6).fillAndStroke('#f8fafc', '#cbd5e1');
doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(9.5).text('Key Financial Observations for Year 2026:', 46, curY + 8);

const notes = [
  '• Cumulative Operational Site Margin: Across all four recorded months, direct job operations generated +Rs. 2,54,026 in gross margins, proving that project quoting and direct labor rates are profitable overall.',
  '• Full Net Profit Retention: After deducting all workshop rents, electricity, office utilities, and consumables (Rs. 44,119), the company retained +Rs. 2,09,907 in net bottom-line profit (21.3% net profit margin on total revenue).',
  '• Material Stocking Impact (September 2026): September recorded a temporary deficit of -Rs. 54,478 because Rs. 4,19,823 of bulk raw materials was purchased in advance before downstream milestone billings were collected.',
  '• Supplier Credit Offset: In November 2026, Rs. 28,720 in unpaid supplier credit was offset against gross purchases, accurately reflecting true cleared cash liabilities.'
];

let noteY = curY + 24;
notes.forEach(nt => {
  doc.fillColor(slateText).font('Helvetica').fontSize(8).text(nt, 46, noteY, { width: totalTableWidth - 20 });
  noteY += 22;
});

// Footer Page 1
doc.fillColor('#94a3b8').font('Helvetica').fontSize(8)
   .text('Page 1 of 2  •  Generated by FORMA 13 CRM System  •  Confidential Financial Record', 36, 560, { align: 'center', width: totalTableWidth });

// ==========================================
// PAGE 2: IN-DEPTH MONTHLY CALCULATIONS
// ==========================================
doc.addPage();
drawHeader(2, 2);

doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(11).text('2. In-Depth Monthly Calculations & Formula Audit', 36, 86);

// 4 Box Grid for the 4 Months
const boxW = 378;
const boxH = 195;
const gridX1 = 36;
const gridX2 = 428;
const gridY1 = 106;
const gridY2 = 314;

// BOX 1: November 2026
doc.roundedRect(gridX1, gridY1, boxW, boxH, 6).fillAndStroke('#ffffff', '#e2e8f0');
doc.rect(gridX1, gridY1, boxW, 20).fill('#f1f5f9');
doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(9).text('NOVEMBER 2026  •  Net Profit: +Rs. 79,054', gridX1 + 10, gridY1 + 5);

let b1Y = gridY1 + 28;
const b1Lines = [
  ['Total Revenue Inflow', 'Rs. 1,90,677', 'Client payments & receipts'],
  ['Gross Purchases', 'Rs. 1,09,104', 'Raw materials, pipes & consumables'],
  ['Less: Supplier Credit', '-Rs. 28,720', 'Unpaid vendor credit (payable later)'],
  ['Net Material Purchases', 'Rs. 80,384', 'Actual cleared material cost'],
  ['Net Salaries Paid', 'Rs. 12,000', 'Gross salaries less wage advances'],
  ['Direct Site Expenses', 'Rs. 6,260', 'Transport, scaffolding & crane hire'],
  ['Total Direct Site Costs', 'Rs. 98,644', 'Rs. 80,384 + Rs. 12,000 + Rs. 6,260'],
  ['P&L (Site Margin)', '+Rs. 92,033', 'Rs. 1,90,677 - Rs. 98,644 (Site Profit)'],
  ['General Overheads', 'Rs. 12,979', 'Workshop rent, tea, electricity'],
  ['P&L With Gen Exp', '+Rs. 79,054', 'Rs. 1,90,677 - Rs. 1,11,623 (Net Profit)']
];

b1Lines.forEach(([label, val, note]) => {
  doc.fillColor(slateText).font('Helvetica').fontSize(7.5).text(label, gridX1 + 10, b1Y, { width: 140 });
  doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(7.5).text(val, gridX1 + 155, b1Y, { width: 75, align: 'right' });
  doc.fillColor('#64748b').font('Helvetica-Oblique').fontSize(7).text(note, gridX1 + 238, b1Y, { width: 130 });
  b1Y += 16;
});

// BOX 2: October 2026
doc.roundedRect(gridX2, gridY1, boxW, boxH, 6).fillAndStroke('#ffffff', '#e2e8f0');
doc.rect(gridX2, gridY1, boxW, 20).fill('#f1f5f9');
doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(9).text('OCTOBER 2026  •  Net Profit: +Rs. 1,64,762 (Peak Month)', gridX2 + 10, gridY1 + 5);

let b2Y = gridY1 + 28;
const b2Lines = [
  ['Total Revenue Inflow', 'Rs. 3,14,400', 'High billing collection volume'],
  ['Gross Purchases', 'Rs. 1,08,788', 'Material purchases for multiple jobs'],
  ['Less: Supplier Credit', 'Rs. 0', 'Fully settled vendor invoices'],
  ['Net Material Purchases', 'Rs. 1,08,788', 'Cleared material outlays'],
  ['Net Salaries Paid', 'Rs. 8,000', 'Workshop fabrication labor'],
  ['Direct Site Expenses', 'Rs. 4,070', 'Job transport & hardware fixtures'],
  ['Total Direct Site Costs', 'Rs. 1,20,858', 'Rs. 1,08,788 + Rs. 8,000 + Rs. 4,070'],
  ['P&L (Site Margin)', '+Rs. 1,93,542', 'Rs. 3,14,400 - Rs. 1,20,858 (Site Profit)'],
  ['General Overheads', 'Rs. 28,780', 'Workshop quarterly rent & utilities'],
  ['P&L With Gen Exp', '+Rs. 1,64,762', 'Rs. 3,14,400 - Rs. 1,49,638 (Net Profit)']
];

b2Lines.forEach(([label, val, note]) => {
  doc.fillColor(slateText).font('Helvetica').fontSize(7.5).text(label, gridX2 + 10, b2Y, { width: 140 });
  doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(7.5).text(val, gridX2 + 155, b2Y, { width: 75, align: 'right' });
  doc.fillColor('#64748b').font('Helvetica-Oblique').fontSize(7).text(note, gridX2 + 238, b2Y, { width: 130 });
  b2Y += 16;
});

// BOX 3: September 2026
doc.roundedRect(gridX1, gridY2, boxW, boxH, 6).fillAndStroke('#ffffff', '#fecdd3');
doc.rect(gridX1, gridY2, boxW, 20).fill('#fff1f2');
doc.fillColor(roseLoss).font('Helvetica-Bold').fontSize(9).text('SEPTEMBER 2026  •  Net Loss: -Rs. 54,478 (Material Stocking)', gridX1 + 10, gridY2 + 5);

let b3Y = gridY2 + 28;
const b3Lines = [
  ['Total Revenue Inflow', 'Rs. 4,24,700', 'Substantial billing receipts'],
  ['Gross Purchases', 'Rs. 4,19,823', 'Large steel & raw material stocking'],
  ['Less: Supplier Credit', 'Rs. 0', 'Direct cleared purchases'],
  ['Net Material Purchases', 'Rs. 4,19,823', 'Material cost for Q4 project starts'],
  ['Net Salaries Paid', 'Rs. 36,400', 'Peak fabrication team payroll'],
  ['Direct Site Expenses', 'Rs. 20,595', 'Heavy site transport, crane & installation'],
  ['Total Direct Site Costs', 'Rs. 4,76,818', 'Rs. 4,19,823 + Rs. 36,400 + Rs. 20,595'],
  ['P&L (Site Margin)', '-Rs. 52,118', 'Direct site costs exceeded income'],
  ['General Overheads', 'Rs. 2,360', 'Minor administrative expenses'],
  ['P&L With Gen Exp', '-Rs. 54,478', 'Temporary deficit from inventory purchase']
];

b3Lines.forEach(([label, val, note]) => {
  doc.fillColor(slateText).font('Helvetica').fontSize(7.5).text(label, gridX1 + 10, b3Y, { width: 140 });
  doc.fillColor(roseLoss).font('Helvetica-Bold').fontSize(7.5).text(val, gridX1 + 155, b3Y, { width: 75, align: 'right' });
  doc.fillColor('#64748b').font('Helvetica-Oblique').fontSize(7).text(note, gridX1 + 238, b3Y, { width: 130 });
  b3Y += 16;
});

// BOX 4: August 2026
doc.roundedRect(gridX2, gridY2, boxW, boxH, 6).fillAndStroke('#ffffff', '#e2e8f0');
doc.rect(gridX2, gridY2, boxW, 20).fill('#f1f5f9');
doc.fillColor(navyPrimary).font('Helvetica-Bold').fontSize(9).text('AUGUST 2026  •  Net Profit: +Rs. 20,569', gridX2 + 10, gridY2 + 5);

let b4Y = gridY2 + 28;
const b4Lines = [
  ['Total Revenue Inflow', 'Rs. 55,000', 'Initial milestone customer receipts'],
  ['Gross Purchases', 'Rs. 29,281', 'Project startup raw materials'],
  ['Less: Supplier Credit', 'Rs. 0', 'Cleared vendor purchases'],
  ['Net Material Purchases', 'Rs. 29,281', 'Direct raw material purchases'],
  ['Net Salaries Paid', 'Rs. 4,000', 'Fabrication welder labor'],
  ['Direct Site Expenses', 'Rs. 1,150', 'Site delivery & consumables'],
  ['Total Direct Site Costs', 'Rs. 34,431', 'Rs. 29,281 + Rs. 4,000 + Rs. 1,150'],
  ['P&L (Site Margin)', '+Rs. 20,569', 'Rs. 55,000 - Rs. 34,431 (Site Profit)'],
  ['General Overheads', 'Rs. 0', 'No workshop overhead recorded'],
  ['P&L With Gen Exp', '+Rs. 20,569', 'Full margin retained as Net Profit']
];

b4Lines.forEach(([label, val, note]) => {
  doc.fillColor(slateText).font('Helvetica').fontSize(7.5).text(label, gridX2 + 10, b4Y, { width: 140 });
  doc.fillColor(emeraldProfit).font('Helvetica-Bold').fontSize(7.5).text(val, gridX2 + 155, b4Y, { width: 75, align: 'right' });
  doc.fillColor('#64748b').font('Helvetica-Oblique').fontSize(7).text(note, gridX2 + 238, b4Y, { width: 130 });
  b4Y += 16;
});

// Footer Page 2
doc.fillColor('#94a3b8').font('Helvetica').fontSize(8)
   .text('Page 2 of 2  •  Generated by FORMA 13 CRM System  •  Confidential Financial Record', 36, 560, { align: 'center', width: totalTableWidth });

doc.end();
