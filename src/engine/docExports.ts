/**
 * Local Word (.docx) & PDF (.pdf) Document Exporters
 * Pure client-side generators requiring no server round-trip or browser print dialog.
 */

import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { jsPDF } from 'jspdf';
import type { NoteAnalysis } from './notesTypes';

export interface DocumentExportPayload {
  title: string;
  subtitle?: string;
  filenameBase: string;
  plainText?: string;
  analysis?: NoteAnalysis;
}

function slugifyFilename(input: string, fallback = 'lyravibe-export'): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Generates and downloads a genuine Microsoft Word (.docx) file.
 */
export async function exportAsWordDocx(payload: DocumentExportPayload): Promise<string> {
  const children: Paragraph[] = [];

  children.push(
    new Paragraph({
      text: payload.title || 'Lyravibe Export',
      heading: HeadingLevel.TITLE,
      spacing: { after: 140 },
    })
  );

  if (payload.subtitle) {
    children.push(
      new Paragraph({
        children: [
          new TextRun({
            text: payload.subtitle,
            color: '5B6472',
            size: 20,
          }),
        ],
        spacing: { after: 280 },
      })
    );
  }

  if (payload.analysis) {
    const a = payload.analysis;
    children.push(
      new Paragraph({
        text: 'Overview',
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 160, after: 100 },
      }),
      new Paragraph({
        text: a.overview,
        spacing: { after: 200 },
      })
    );

    if (a.highlights.length > 0) {
      children.push(
        new Paragraph({
          text: 'Key Takeaways',
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 160, after: 100 },
        })
      );
      for (const h of a.highlights) {
        children.push(
          new Paragraph({
            text: h,
            bullet: { level: 0 },
            spacing: { after: 70 },
          })
        );
      }
    }

    for (const section of a.sections) {
      children.push(
        new Paragraph({
          text: section.heading,
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 200, after: 100 },
        })
      );
      for (const b of section.bullets) {
        children.push(
          new Paragraph({
            text: b,
            bullet: { level: 0 },
            spacing: { after: 70 },
          })
        );
      }
    }

    if (a.actionItems.length > 0) {
      children.push(
        new Paragraph({
          text: 'Action Items',
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 200, after: 100 },
        })
      );
      for (const item of a.actionItems) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 80 },
            children: [
              new TextRun({ text: item.task, bold: true }),
              new TextRun({
                text: `  (${item.owner} · Due: ${item.due})`,
                color: '5B6472',
              }),
            ],
          })
        );
      }
    }

    if (a.questions.length > 0) {
      children.push(
        new Paragraph({
          text: 'Open / Review Questions',
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 200, after: 100 },
        })
      );
      for (const q of a.questions) {
        children.push(
          new Paragraph({
            text: q,
            bullet: { level: 0 },
            spacing: { after: 70 },
          })
        );
      }
    }

    if (payload.plainText?.trim()) {
      children.push(
        new Paragraph({
          text: 'Raw Transcript',
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 260, after: 120 },
        })
      );
      for (const line of payload.plainText.split(/\r?\n/)) {
        children.push(
          new Paragraph({
            text: line,
            spacing: { after: line.trim() ? 90 : 120 },
          })
        );
      }
    }
  } else if (payload.plainText) {
    for (const line of payload.plainText.split(/\r?\n/)) {
      children.push(
        new Paragraph({
          text: line,
          spacing: { after: line.trim() ? 90 : 120 },
        })
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const filename = `${slugifyFilename(payload.filenameBase)}.docx`;
  downloadBlob(blob, filename);
  return filename;
}

/**
 * Generates and downloads a formatted multi-page PDF (.pdf) file.
 */
export function exportAsPdf(payload: DocumentExportPayload): string {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 52;
  const maxWidth = pageWidth - margin * 2;
  let y = margin + 8;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
  };

  const writeWrapped = (
    text: string,
    opts: {
      size?: number;
      bold?: boolean;
      color?: [number, number, number];
      lineHeight?: number;
      after?: number;
      indent?: number;
    } = {}
  ) => {
    const size = opts.size ?? 10.5;
    const lineHeight = opts.lineHeight ?? size * 1.45;
    const indent = opts.indent ?? 0;
    const [r, g, b] = opts.color ?? [28, 34, 44];

    doc.setFont('helvetica', opts.bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    doc.setTextColor(r, g, b);

    const wrapped = doc.splitTextToSize(text, maxWidth - indent) as string[];
    for (const line of wrapped) {
      ensureSpace(lineHeight);
      doc.text(line, margin + indent, y);
      y += lineHeight;
    }
    if (opts.after) y += opts.after;
  };

  const writeHeading = (heading: string) => {
    ensureSpace(34);
    y += 8;
    writeWrapped(heading, { size: 12.5, bold: true, color: [18, 28, 46], after: 6 });
    doc.setDrawColor(218, 224, 232);
    doc.setLineWidth(0.7);
    doc.line(margin, y - 4, pageWidth - margin, y - 4);
    y += 6;
  };

  // Document title
  writeWrapped(payload.title || 'Lyravibe Export', {
    size: 20,
    bold: true,
    color: [14, 20, 32],
    lineHeight: 25,
    after: payload.subtitle ? 4 : 14,
  });

  if (payload.subtitle) {
    writeWrapped(payload.subtitle, {
      size: 10,
      color: [98, 108, 122],
      after: 16,
    });
  }

  if (payload.analysis) {
    const a = payload.analysis;
    writeHeading('Overview');
    writeWrapped(a.overview, { size: 10.5, after: 10 });

    if (a.highlights.length > 0) {
      writeHeading('Key Takeaways');
      for (const h of a.highlights) {
        writeWrapped(`•  ${h}`, { size: 10.5, indent: 8, after: 4 });
      }
      y += 6;
    }

    for (const section of a.sections) {
      writeHeading(section.heading);
      for (const b of section.bullets) {
        writeWrapped(`•  ${b}`, { size: 10.5, indent: 8, after: 4 });
      }
      y += 6;
    }

    if (a.actionItems.length > 0) {
      writeHeading('Action Items');
      for (const item of a.actionItems) {
        writeWrapped(`•  ${item.task}`, { size: 10.5, bold: true, indent: 8, after: 1 });
        writeWrapped(`Owner: ${item.owner}  ·  Due: ${item.due}`, {
          size: 9.2,
          color: [98, 108, 122],
          indent: 18,
          after: 6,
        });
      }
      y += 4;
    }

    if (a.questions.length > 0) {
      writeHeading('Open / Review Questions');
      for (const q of a.questions) {
        writeWrapped(`•  ${q}`, { size: 10.5, indent: 8, after: 4 });
      }
      y += 6;
    }

    if (payload.plainText?.trim()) {
      writeHeading('Raw Transcript');
      for (const line of payload.plainText.split(/\r?\n/)) {
        if (!line.trim()) {
          y += 6;
        } else {
          writeWrapped(line, { size: 9.6, color: [52, 60, 72], after: 4 });
        }
      }
    }
  } else if (payload.plainText) {
    for (const line of payload.plainText.split(/\r?\n/)) {
      if (!line.trim()) {
        y += 8;
      } else {
        writeWrapped(line, { size: 10.5, after: 4 });
      }
    }
  }

  const filename = `${slugifyFilename(payload.filenameBase)}.pdf`;
  doc.save(filename);
  return filename;
}
