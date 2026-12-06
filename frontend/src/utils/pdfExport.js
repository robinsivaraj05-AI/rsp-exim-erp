import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

const BRAND = { r: 21, g: 128, b: 61 };   // RSP green #15803d
const DARK  = { r: 30,  g: 41,  b: 59 };  // slate-800
const GREY  = { r: 100, g: 116, b: 139 }; // slate-500
const LIGHT = { r: 241, g: 245, b: 249 }; // slate-100

function hex(r, g, b) { return [r, g, b]; }

function header(doc, title, docNo, date, companyName = 'RSP EXIM Trading LLC') {
  const W = doc.internal.pageSize.getWidth();

  // Green banner
  doc.setFillColor(...hex(BRAND.r, BRAND.g, BRAND.b));
  doc.rect(0, 0, W, 28, 'F');

  // Company name
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(companyName, 14, 11);

  // Tagline
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(180, 230, 180);
  doc.text('Export · Import · Trading', 14, 17);

  // Document type (right)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(title, W - 14, 12, { align: 'right' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(200, 240, 200);
  doc.text(`${docNo}  ·  ${date}`, W - 14, 20, { align: 'right' });

  // Reset colour
  doc.setTextColor(...hex(DARK.r, DARK.g, DARK.b));
}

function footer(doc) {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...hex(LIGHT.r, LIGHT.g, LIGHT.b));
    doc.line(14, H - 14, W - 14, H - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...hex(GREY.r, GREY.g, GREY.b));
    doc.text('RSP EXIM ERP  —  Confidential', 14, H - 7);
    doc.text(`Page ${i} of ${pages}`, W - 14, H - 7, { align: 'right' });
  }
}

function twoColInfo(doc, left, right, startY) {
  const W = doc.internal.pageSize.getWidth();
  let y = startY;
  const maxRows = Math.max(left.length, right.length);
  for (let i = 0; i < maxRows; i++) {
    if (left[i]) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...hex(GREY.r, GREY.g, GREY.b));
      doc.text(left[i][0], 14, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...hex(DARK.r, DARK.g, DARK.b));
      doc.text(String(left[i][1] ?? '—'), 55, y);
    }
    if (right[i]) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...hex(GREY.r, GREY.g, GREY.b));
      doc.text(right[i][0], W / 2 + 5, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...hex(DARK.r, DARK.g, DARK.b));
      doc.text(String(right[i][1] ?? '—'), W / 2 + 46, y);
    }
    y += 7;
  }
  return y;
}

// ── SALES INVOICE ────────────────────────────────────────────────────────────
export function exportSalesInvoicePDF(invoice) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W   = doc.internal.pageSize.getWidth();

  const invoiceNo = invoice.invoice_no || invoice.id || '—';
  const dateStr   = invoice.invoice_date ? new Date(invoice.invoice_date).toLocaleDateString('en-AE') : '—';
  const dueStr    = invoice.due_date     ? new Date(invoice.due_date).toLocaleDateString('en-AE')     : '—';
  const currency  = invoice.currency_code || 'AED';
  const fmt       = (n) => `${currency} ${parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })}`;

  header(doc, 'SALES INVOICE', invoiceNo, dateStr);

  // Info block
  const leftInfo  = [
    ['BILL TO',       invoice.customer_name || '—'],
    ['Customer ID',   invoice.customer_id   || '—'],
    ['Order Ref',     invoice.order_no      || '—'],
  ];
  const rightInfo = [
    ['Invoice No',    invoiceNo],
    ['Invoice Date',  dateStr],
    ['Due Date',      dueStr],
    ['Status',        (invoice.status || '').replace(/_/g, ' ').toUpperCase()],
    ['Currency',      currency],
  ];

  let y = twoColInfo(doc, leftInfo, rightInfo, 36);
  y += 4;

  // Divider
  doc.setDrawColor(...hex(LIGHT.r, LIGHT.g, LIGHT.b));
  doc.setLineWidth(0.4);
  doc.line(14, y, W - 14, y);
  y += 6;

  // Items table
  const lines = invoice.lines || invoice.items || [];
  autoTable(doc, {
    startY: y,
    head: [['#', 'Description', 'Item Code', 'Qty', 'Unit Price', 'Disc %', 'Amount']],
    body: lines.length > 0 ? lines.map((l, i) => [
      i + 1,
      l.item_description || l.description || '—',
      l.item_code || '—',
      l.quantity  || 0,
      fmt(l.unit_price),
      `${l.discount_pct || 0}%`,
      fmt(l.line_total || (l.quantity * l.unit_price)),
    ]) : [['—', 'No line items', '', '', '', '', '']],
    headStyles: { fillColor: [BRAND.r, BRAND.g, BRAND.b], textColor: 255, fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [DARK.r, DARK.g, DARK.b] },
    alternateRowStyles: { fillColor: [LIGHT.r, LIGHT.g, LIGHT.b] },
    columnStyles: { 0: { cellWidth: 8 }, 3: { halign: 'center' }, 4: { halign: 'right' }, 5: { halign: 'center' }, 6: { halign: 'right' } },
    margin: { left: 14, right: 14 },
  });

  y = doc.lastAutoTable.finalY + 6;

  // Totals block (right-aligned)
  const totals = [
    ['Sub Total',     fmt(invoice.sub_total || invoice.total_amount)],
    ['Discount',      fmt(invoice.discount_amount || 0)],
    ['Tax',           fmt(invoice.tax_amount || 0)],
    ['Shipping',      fmt(invoice.shipping_cost || 0)],
  ];
  const grandTotal = invoice.grand_total || invoice.total_amount || 0;

  totals.forEach(([label, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...hex(GREY.r, GREY.g, GREY.b));
    doc.text(label, W - 60, y);
    doc.setTextColor(...hex(DARK.r, DARK.g, DARK.b));
    doc.text(val, W - 14, y, { align: 'right' });
    y += 6;
  });

  // Grand total box
  doc.setFillColor(BRAND.r, BRAND.g, BRAND.b);
  doc.roundedRect(W - 70, y - 2, 56, 10, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('TOTAL DUE', W - 65, y + 5);
  doc.text(fmt(grandTotal), W - 14, y + 5, { align: 'right' });
  y += 18;

  // Notes
  if (invoice.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...hex(GREY.r, GREY.g, GREY.b));
    doc.text('Notes', 14, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...hex(DARK.r, DARK.g, DARK.b));
    doc.setFontSize(8);
    const lines2 = doc.splitTextToSize(invoice.notes, W - 28);
    doc.text(lines2, 14, y);
  }

  footer(doc);
  doc.save(`Invoice-${invoiceNo}.pdf`);
}

// ── PURCHASE ORDER ───────────────────────────────────────────────────────────
export function exportPurchaseOrderPDF(po) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const W   = doc.internal.pageSize.getWidth();

  const poNo     = po.po_no || po.id || '—';
  const dateStr  = po.po_date       ? new Date(po.po_date).toLocaleDateString('en-AE')       : '—';
  const delivStr = po.delivery_date ? new Date(po.delivery_date).toLocaleDateString('en-AE') : '—';
  const currency = po.currency_code || 'AED';
  const fmt      = (n) => `${currency} ${parseFloat(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 })}`;

  header(doc, 'PURCHASE ORDER', poNo, dateStr);

  const leftInfo = [
    ['SUPPLIER',       po.supplier_name || '—'],
    ['Supplier ID',    po.supplier_id   || '—'],
    ['Payment Terms',  po.payment_terms ? `${po.payment_terms} days` : '—'],
  ];
  const rightInfo = [
    ['PO Number',      poNo],
    ['Order Date',     dateStr],
    ['Delivery Date',  delivStr],
    ['Status',        (po.status || '').replace(/_/g, ' ').toUpperCase()],
    ['Currency',       currency],
  ];

  let y = twoColInfo(doc, leftInfo, rightInfo, 36);
  y += 4;

  doc.setDrawColor(...hex(LIGHT.r, LIGHT.g, LIGHT.b));
  doc.setLineWidth(0.4);
  doc.line(14, y, W - 14, y);
  y += 6;

  const lines = po.lines || po.items || [];
  autoTable(doc, {
    startY: y,
    head: [['#', 'Description', 'Item Code', 'Qty', 'Unit Price', 'Disc %', 'Amount']],
    body: lines.length > 0 ? lines.map((l, i) => [
      i + 1,
      l.item_description || l.description || '—',
      l.item_code || '—',
      l.quantity  || 0,
      fmt(l.unit_price),
      `${l.discount_pct || 0}%`,
      fmt(l.line_total || (l.quantity * l.unit_price)),
    ]) : [['—', 'No line items', '', '', '', '', '']],
    headStyles: { fillColor: [BRAND.r, BRAND.g, BRAND.b], textColor: 255, fontStyle: 'bold', fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [DARK.r, DARK.g, DARK.b] },
    alternateRowStyles: { fillColor: [LIGHT.r, LIGHT.g, LIGHT.b] },
    columnStyles: { 0: { cellWidth: 8 }, 3: { halign: 'center' }, 4: { halign: 'right' }, 5: { halign: 'center' }, 6: { halign: 'right' } },
    margin: { left: 14, right: 14 },
  });

  y = doc.lastAutoTable.finalY + 6;

  const totals = [
    ['Sub Total',   fmt(po.sub_total || po.total_amount)],
    ['Discount',    fmt(po.discount_amount || 0)],
    ['Shipping',    fmt(po.shipping_cost   || 0)],
    ['Other',       fmt(po.other_charges   || 0)],
  ];
  const grandTotal = po.grand_total || po.total_amount || 0;

  totals.forEach(([label, val]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...hex(GREY.r, GREY.g, GREY.b));
    doc.text(label, W - 60, y);
    doc.setTextColor(...hex(DARK.r, DARK.g, DARK.b));
    doc.text(val, W - 14, y, { align: 'right' });
    y += 6;
  });

  doc.setFillColor(BRAND.r, BRAND.g, BRAND.b);
  doc.roundedRect(W - 70, y - 2, 56, 10, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('ORDER TOTAL', W - 65, y + 5);
  doc.text(fmt(grandTotal), W - 14, y + 5, { align: 'right' });
  y += 18;

  if (po.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...hex(GREY.r, GREY.g, GREY.b));
    doc.text('Notes', 14, y); y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...hex(DARK.r, DARK.g, DARK.b));
    doc.setFontSize(8);
    const noteLines = doc.splitTextToSize(po.notes, W - 28);
    doc.text(noteLines, 14, y);
    y += noteLines.length * 5 + 4;
  }

  if (po.terms_conditions) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...hex(GREY.r, GREY.g, GREY.b));
    doc.text('Terms & Conditions', 14, y); y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...hex(DARK.r, DARK.g, DARK.b));
    doc.setFontSize(7.5);
    const tcLines = doc.splitTextToSize(po.terms_conditions, W - 28);
    doc.text(tcLines, 14, y);
  }

  footer(doc);
  doc.save(`PO-${poNo}.pdf`);
}
