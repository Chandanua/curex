// One-page PDF of a medicine report, so a patient can carry it to the doctor or pharmacy. English only.
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export function downloadReportPdf(report) {
  const doc = new jsPDF();
  const m = report.medicine;
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(124, 58, 237); doc.rect(0, 0, W, 22, 'F');
  doc.setTextColor(255); doc.setFontSize(16); doc.setFont(undefined, 'bold'); doc.text('TRUSTMED medicine report', 14, 14);
  doc.setFontSize(9); doc.setFont(undefined, 'normal'); doc.text(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }), W - 14, 14, { align: 'right' });
  doc.setTextColor(30, 27, 58);
  doc.setFontSize(15); doc.setFont(undefined, 'bold');
  doc.text(m ? m.brand_name : (report.molecule?.name || report.scan.title || 'Medicine'), 14, 34);
  doc.setFontSize(10); doc.setFont(undefined, 'normal');
  doc.text(report.scan.subtitle || '', 14, 40);

  autoTable(doc, {
    startY: 46, head: [['Pack check', 'Result', 'Detail']], theme: 'striped', headStyles: { fillColor: [124, 58, 237] },
    body: report.checks.map((c) => [c.label, c.status.toUpperCase(), c.detail]), styles: { fontSize: 9 }, columnStyles: { 2: { cellWidth: 100 } },
  });
  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 6, head: [['Evidence', 'Status', 'Source']], headStyles: { fillColor: [5, 150, 105] },
    body: report.evidence.items.map((e) => [e.label, e.status, `${e.source}${e.reference ? ' · ' + e.reference : ''}`]), styles: { fontSize: 9 },
  });
  const c = report.comparison;
  if (c) {
    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 6, head: [['', c.a.brand_name, c.b.brand_name]], headStyles: { fillColor: [13, 148, 136] },
      body: [
        ['Ingredient', ...[c.a, c.b].map((x) => x.ingredients.map((i) => `${i.name} ${i.strength}`).join(' + '))],
        ['Price per strip', c.price.a ? `Rs ${c.price.a.packPrice}` : '-', c.price.b ? `Rs ${c.price.b.packPrice}` : '-'],
        [`Cost ${c.price.period.label}`, c.price.a ? `Rs ${c.price.a.cost}` : '-', c.price.b ? `Rs ${c.price.b.cost}` : '-'],
        ['Estimated saving', '', c.price.saving > 0 ? `Rs ${c.price.saving} (${c.price.savingPct}%)` : '-'],
      ], styles: { fontSize: 9 },
    });
  }
  const y = doc.lastAutoTable.finalY + 10;
  doc.setFillColor(225, 29, 72); doc.rect(14, y, W - 28, 10, 'F');
  doc.setTextColor(255); doc.setFont(undefined, 'bold'); doc.setFontSize(10);
  doc.text('Clinician review required before any substitution', 18, y + 6.5);
  doc.setTextColor(100); doc.setFont(undefined, 'normal'); doc.setFontSize(8);
  doc.text(doc.splitTextToSize(report.disclaimer || '', W - 28), 14, y + 18);
  doc.save(`trustmed-${(m?.brand_name || 'report').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.pdf`);
}
