import { jsPDF } from 'jspdf';
import type { DocumentSection } from '@/db/schema';

export interface ExportDocumentPdfInput {
  docType: 'agreement' | 'proposal' | 'scope_summary';
  title: string;
  subtitle?: string | null;
  projectTitle: string;
  clientName: string;
  sections: DocumentSection[];
  disclaimer?: string | null;
  signature?: {
    dataUrl: string;
    signedByName: string;
    signedByRole?: string | null;
    signedAtIso?: string | null;
  } | null;
}

export function downloadProjectDocumentPdf(input: ExportDocumentPdfInput) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 52;
  const maxWidth = pageWidth - margin * 2;
  const footerHeight = 46;
  let y = 58;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - footerHeight) {
      doc.addPage();
      y = 56;
    }
  };

  // Top Accent Bar
  doc.setFillColor(99, 102, 241);
  doc.rect(margin, 42, 42, 4, 'F');

  y = 66;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(99, 102, 241);
  const typeLabel =
    input.docType === 'agreement'
      ? 'PROJECT SCOPE AGREEMENT'
      : input.docType === 'proposal'
        ? 'PROJECT PROPOSAL'
        : 'PROJECT SCOPE SUMMARY';
  doc.text(typeLabel, margin, y);

  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(17, 24, 39);
  const titleLines = doc.splitTextToSize(input.title, maxWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 24;

  if (input.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(107, 114, 128);
    const subLines = doc.splitTextToSize(input.subtitle, maxWidth);
    doc.text(subLines, margin, y + 2);
    y += subLines.length * 15 + 4;
  }

  y += 10;
  // Metadata summary box
  doc.setFillColor(246, 246, 249);
  doc.setDrawColor(229, 231, 235);
  doc.roundedRect(margin, y, maxWidth, 54, 8, 8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(107, 114, 128);
  doc.text('CLIENT', margin + 16, y + 20);
  doc.text('PROJECT', margin + maxWidth * 0.42, y + 20);
  doc.text('DATE', margin + maxWidth * 0.78, y + 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text(input.clientName.slice(0, 26), margin + 16, y + 38);
  doc.text(input.projectTitle.slice(0, 26), margin + maxWidth * 0.42, y + 38);
  doc.text(
    new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    margin + maxWidth * 0.78,
    y + 38,
  );

  y += 78;

  // Sections
  input.sections.forEach((sec, index) => {
    const bodyLines = doc.splitTextToSize(sec.body, maxWidth);
    const headingHeight = 20;
    ensureSpace(headingHeight + bodyLines.length * 15 + 24);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.setTextColor(17, 24, 39);
    doc.text(`${index + 1}. ${sec.heading}`, margin, y);
    y += 18;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(55, 65, 81);
    doc.text(bodyLines, margin, y, { lineHeightFactor: 1.45 });
    y += bodyLines.length * 15 + 6;

    if (sec.bullets && sec.bullets.length > 0) {
      for (const bullet of sec.bullets) {
        const bLines = doc.splitTextToSize(bullet, maxWidth - 18);
        ensureSpace(bLines.length * 14 + 8);
        doc.setFillColor(99, 102, 241);
        doc.circle(margin + 5, y - 3.5, 2, 'F');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(55, 65, 81);
        doc.text(bLines, margin + 15, y, { lineHeightFactor: 1.4 });
        y += bLines.length * 14 + 4;
      }
    }

    y += 10;
  });

  // Acceptance / Signature Block for Agreements or signed Documents
  if (input.docType === 'agreement' || input.signature) {
    ensureSpace(124);
    y += 10;
    doc.setDrawColor(209, 213, 219);
    doc.line(margin, y, margin + maxWidth, y);
    y += 22;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(17, 24, 39);
    doc.text('Acceptance & Authorization', margin, y);
    y += 18;

    const colWidth = (maxWidth - 28) / 2;
    const rightColX = margin + colWidth + 28;
    const sigLineY = y + 36;

    if (input.signature?.dataUrl) {
      try {
        doc.addImage(input.signature.dataUrl, 'PNG', rightColX, y, 130, 32);
      } catch {
        // Fallback cleanly to printed name if image decode fails
      }
    }

    doc.setDrawColor(156, 163, 175);
    doc.line(margin, sigLineY, margin + colWidth, sigLineY);
    doc.line(rightColX, sigLineY, margin + maxWidth, sigLineY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(107, 114, 128);
    doc.text(`${input.clientName} · Signature & Date`, margin, sigLineY + 14);

    if (input.signature) {
      const signedDate = input.signature.signedAtIso
        ? new Date(input.signature.signedAtIso).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : new Date().toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          });
      const roleSuffix = input.signature.signedByRole
        ? ` (${input.signature.signedByRole})`
        : '';
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(17, 24, 39);
      doc.text(
        `${input.signature.signedByName}${roleSuffix}`,
        rightColX,
        sigLineY + 14,
      );
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(107, 114, 128);
      doc.text(`E-signed ${signedDate}`, rightColX, sigLineY + 26);
    } else {
      doc.text('Freelancer · Signature & Date', rightColX, sigLineY + 14);
    }
  }

  // Disclaimer Footer on all pages
  const totalPages = doc.getNumberOfPages();
  const disclaimerText =
    input.disclaimer ||
    'Prepared with BriefReady — please review all deliverables, timelines, and terms carefully before signing.';

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.5);
    doc.setTextColor(156, 163, 175);
    doc.text(disclaimerText, margin, pageHeight - 24, {
      maxWidth: maxWidth - 45,
    });
    doc.text(
      `Page ${p} of ${totalPages}`,
      pageWidth - margin,
      pageHeight - 24,
      { align: 'right' },
    );
  }

  const safeSlug = input.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);

  doc.save(`${safeSlug || 'briefready-document'}.pdf`);
}
