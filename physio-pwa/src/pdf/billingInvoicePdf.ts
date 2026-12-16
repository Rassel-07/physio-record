import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type { BillingDraft, BillingLineItem, ClinicProfile, PatientRecord } from '../types';
import { amountToIndianWords, formatDateDDMMYYYY, formatRupeesNumber } from '../utils/numberToWords';
import {
  A4_HEIGHT,
  A4_WIDTH,
  PDF_BANNER_DARK,
  PDF_BRAND_MAGENTA,
  PDF_BRAND_ORANGE,
  PDF_INK_BLACK,
  PDF_INK_VALUE,
  PDF_WHITE,
  drawBalancingPersonMark,
  drawWrappedLines,
  pdfY,
  wrapTextLines
} from './pdfHelpers';

const MARGIN_L = 42;
const MARGIN_R = 553;
const TABLE_WIDTH = MARGIN_R - MARGIN_L; // 511pt

// Exact Billing Table column boundaries
const COL_SL_W = 36; // 42..78
const COL_PARTICULARS_W = 307; // 78..385
const COL_SESSION_W = 66; // 385..451
const COL_AMOUNT_W = TABLE_WIDTH - COL_SL_W - COL_PARTICULARS_W - COL_SESSION_W; // 102pt (451..553)

const COL_X_SL = MARGIN_L;
const COL_X_PART = COL_X_SL + COL_SL_W;
const COL_X_SESS = COL_X_PART + COL_PARTICULARS_W;
const COL_X_AMT = COL_X_SESS + COL_SESSION_W;

const HEADER_ROW_H = 30;
const TOTAL_ROW_H = 26;
const FOOTER_RUPEES_RESERVE_TOP_Y = 744;

interface PreparedInvoiceRow {
  slNo: string;
  particularsLines: string[];
  sessionsText: string;
  amountText: string;
  rowHeight: number;
}

function drawInvoiceHeader(
  page: PDFPage,
  profile: ClinicProfile,
  sansBold: PDFFont,
  sansRegular: PDFFont
): number {
  // Circular balancing-person emblem at top-left matching official Thrissur Rehabilitation Centre bill
  const badgeCx = MARGIN_L + 34;
  const badgeCyTop = 70;
  const badgeRadius = 31;

  page.drawCircle({
    x: badgeCx,
    y: pdfY(badgeCyTop),
    size: badgeRadius,
    borderColor: PDF_INK_BLACK,
    borderWidth: 1.5
  });
  drawBalancingPersonMark(page, badgeCx, badgeCyTop + 2, 0.86, {
    headColor: PDF_BRAND_ORANGE,
    torsoColor: PDF_BRAND_MAGENTA,
    legColor: PDF_BRAND_ORANGE,
    opacity: 1
  });

  // Top-right Clinic Letterhead Block (fixes missing glyphs cleanly!)
  const rightX = MARGIN_L + 84;
  const rightWidth = MARGIN_R - rightX;

  const clinicTitle = (profile.clinicName.trim() || 'THRISSUR REHABILITATION CENTRE').toUpperCase();
  let titleSize = 20;
  while (titleSize > 13 && sansBold.widthOfTextAtSize(clinicTitle, titleSize) > rightWidth) {
    titleSize -= 0.5;
  }
  const titleW = sansBold.widthOfTextAtSize(clinicTitle, titleSize);
  page.drawText(clinicTitle, {
    x: rightX + Math.max(0, (rightWidth - titleW) / 2),
    y: pdfY(54),
    size: titleSize,
    font: sansBold,
    color: PDF_INK_BLACK
  });

  // Solid dark banner strip: CLINIC FOR ADVANCED PHYSIOTHERAPY & OCCUPATIONAL THERAPY
  const bannerTop = 62;
  const bannerH = 16;
  page.drawRectangle({
    x: rightX,
    y: pdfY(bannerTop + bannerH),
    width: rightWidth,
    height: bannerH,
    color: PDF_BANNER_DARK
  });
  const subTitle = (
    profile.clinicSubtitle.trim() || 'CLINIC FOR ADVANCED PHYSIOTHERAPY & OCCUPATIONAL THERAPY'
  ).toUpperCase();
  let subSize = 9.4;
  while (subSize > 7 && sansBold.widthOfTextAtSize(subTitle, subSize) > rightWidth - 10) {
    subSize -= 0.25;
  }
  const subW = sansBold.widthOfTextAtSize(subTitle, subSize);
  page.drawText(subTitle, {
    x: rightX + Math.max(4, (rightWidth - subW) / 2),
    y: pdfY(bannerTop + 11.4),
    size: subSize,
    font: sansBold,
    color: PDF_WHITE
  });

  // Clinic Address Lines
  const addr1 = profile.clinicAddress1.trim() || '12/344-5A, PAYYAPPILLY BUILDING, MUSEUM ROAD';
  const addr2 = profile.clinicAddress2.trim() || 'CHEMBUKKAVU, THRISSUR-680 020';
  const phone = profile.clinicPhone.trim() || 'Phone No: 9447301189, 9446055044';

  page.drawText(addr1, { x: rightX + 4, y: pdfY(91), size: 9.2, font: sansRegular, color: PDF_INK_BLACK });
  page.drawText(addr2, { x: rightX + 4, y: pdfY(103), size: 9.2, font: sansRegular, color: PDF_INK_BLACK });
  page.drawText(phone, { x: rightX + 4, y: pdfY(115), size: 9.2, font: sansRegular, color: PDF_INK_BLACK });

  const dividerY = 126;
  page.drawLine({
    start: { x: MARGIN_L, y: pdfY(dividerY) },
    end: { x: MARGIN_R, y: pdfY(dividerY) },
    thickness: 1.25,
    color: PDF_INK_BLACK
  });

  return dividerY;
}

function drawPatientBillMetadata(
  page: PDFPage,
  patient: PatientRecord,
  draft: BillingDraft,
  startAfterHeaderY: number,
  sansRegular: PDFFont,
  sansBold: PDFFont,
  isContinuationPage: boolean
): number {
  const leftLabelX = MARGIN_L;
  const leftColonX = MARGIN_L + 92;
  const leftValX = MARGIN_L + 102;
  const leftMaxWidth = 248; // 144..392, cleanly clears Right Column at x=404

  const rightLabelX = 406;
  const rightColonX = 446;
  const rightValX = 456;
  const rightMaxWidth = MARGIN_R - rightValX; // 97pt

  const lineH = 13.5;
  let y = startAfterHeaderY + 19;

  // Row 1: Patient's Name | Age
  page.drawText("Patient's Name", { x: leftLabelX, y: pdfY(y), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  page.drawText(':', { x: leftColonX, y: pdfY(y), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  const nameLines = wrapTextLines(patient.fullName, sansBold, 10, leftMaxWidth);
  const nameBottomY = drawWrappedLines(page, nameLines, leftValX, y, lineH, sansBold, 10);

  page.drawText('Age', { x: rightLabelX, y: pdfY(y), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  page.drawText(':', { x: rightColonX, y: pdfY(y), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  page.drawText(`${patient.age} yrs`, { x: rightValX, y: pdfY(y), size: 10, font: sansBold, color: PDF_INK_VALUE });

  y = Math.max(y, nameBottomY) + 19;

  // Row 2: Patient's Number | Date
  page.drawText("Patient's Number", { x: leftLabelX, y: pdfY(y), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  page.drawText(':', { x: leftColonX, y: pdfY(y), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  const pNoText = draft.patientNo.trim();
  let pNoBottomY = y;
  if (pNoText.length > 0) {
    const pNoLines = wrapTextLines(pNoText, sansBold, 10, leftMaxWidth);
    pNoBottomY = drawWrappedLines(page, pNoLines, leftValX, y, lineH, sansBold, 10);
  }

  page.drawText('Date', { x: rightLabelX, y: pdfY(y), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  page.drawText(':', { x: rightColonX, y: pdfY(y), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  const dateLines = wrapTextLines(draft.billDate || formatDateDDMMYYYY(), sansBold, 10, rightMaxWidth);
  const dateBottomY = drawWrappedLines(page, dateLines, rightValX, y, lineH, sansBold, 10);

  y = Math.max(pNoBottomY, dateBottomY) + 19;

  // Row 3: Ref. Doctor
  page.drawText('Ref. Doctor', { x: leftLabelX, y: pdfY(y), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  page.drawText(':', { x: leftColonX, y: pdfY(y), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  const refDoc = draft.refDoctor.trim();
  let refBottomY = y;
  const contTag = '(Invoice Continuation)';
  const contTagW = sansBold.widthOfTextAtSize(contTag, 9);
  const maxRefW = isContinuationPage ? MARGIN_R - leftValX - contTagW - 14 : MARGIN_R - leftValX;
  if (refDoc.length > 0) {
    const refLines = wrapTextLines(refDoc, sansBold, 10, maxRefW);
    refBottomY = drawWrappedLines(page, refLines, leftValX, y, lineH, sansBold, 10);
  }

  if (isContinuationPage) {
    page.drawText(contTag, {
      x: MARGIN_R - contTagW,
      y: pdfY(y),
      size: 9,
      font: sansBold,
      color: PDF_INK_VALUE
    });
  }

  return Math.max(y, refBottomY) + 14;
}

function drawTableFrameHeader(
  page: PDFPage,
  tableTopY: number,
  tableBottomY: number,
  sansRegular: PDFFont
): void {
  const height = tableBottomY - tableTopY;

  // Outer frame
  page.drawRectangle({
    x: MARGIN_L,
    y: pdfY(tableBottomY),
    width: TABLE_WIDTH,
    height,
    borderColor: PDF_INK_BLACK,
    borderWidth: 0.9
  });

  // Header bottom border
  page.drawLine({
    start: { x: MARGIN_L, y: pdfY(tableTopY + HEADER_ROW_H) },
    end: { x: MARGIN_R, y: pdfY(tableTopY + HEADER_ROW_H) },
    thickness: 0.9,
    color: PDF_INK_BLACK
  });

  // Vertical column dividers across full table height
  for (const colX of [COL_X_PART, COL_X_SESS, COL_X_AMT]) {
    page.drawLine({
      start: { x: colX, y: pdfY(tableTopY) },
      end: { x: colX, y: pdfY(tableBottomY) },
      thickness: 0.85,
      color: PDF_INK_BLACK
    });
  }

  // Column headings cleanly centered
  const slW = sansRegular.widthOfTextAtSize('Sl.', 9.5);
  const noW = sansRegular.widthOfTextAtSize('No.', 9.5);
  page.drawText('Sl.', {
    x: COL_X_SL + (COL_SL_W - slW) / 2,
    y: pdfY(tableTopY + 12.5),
    size: 9.5,
    font: sansRegular,
    color: PDF_INK_BLACK
  });
  page.drawText('No.', {
    x: COL_X_SL + (COL_SL_W - noW) / 2,
    y: pdfY(tableTopY + 23.5),
    size: 9.5,
    font: sansRegular,
    color: PDF_INK_BLACK
  });

  const centerColHeading = (label: string, xStart: number, width: number) => {
    const w = sansRegular.widthOfTextAtSize(label, 10);
    page.drawText(label, {
      x: xStart + (width - w) / 2,
      y: pdfY(tableTopY + 18.5),
      size: 10,
      font: sansRegular,
      color: PDF_INK_BLACK
    });
  };
  centerColHeading('Particulars', COL_X_PART, COL_PARTICULARS_W);
  centerColHeading('Session', COL_X_SESS, COL_SESSION_W);
  centerColHeading('Amount', COL_X_AMT, COL_AMOUNT_W);
}

function drawTotalRowAndFooter(
  page: PDFPage,
  tableBottomY: number,
  totalSessions: number | null,
  totalAmount: number,
  profile: ClinicProfile,
  sansRegular: PDFFont,
  sansBold: PDFFont
): void {
  const totalTopY = tableBottomY - TOTAL_ROW_H;
  // Horizontal rule above Total row across Session & Amount (matching sample bill)
  page.drawLine({
    start: { x: COL_X_SESS, y: pdfY(totalTopY) },
    end: { x: MARGIN_R, y: pdfY(totalTopY) },
    thickness: 0.85,
    color: PDF_INK_BLACK
  });

  const totalLabel = 'Total';
  const totalLabelW = sansRegular.widthOfTextAtSize(totalLabel, 10);
  page.drawText(totalLabel, {
    x: COL_X_SESS - totalLabelW - 10,
    y: pdfY(totalTopY + 17),
    size: 10,
    font: sansRegular,
    color: PDF_INK_BLACK
  });

  if (totalSessions !== null && totalSessions > 0) {
    const sessStr = String(totalSessions);
    const sessW = sansBold.widthOfTextAtSize(sessStr, 10);
    page.drawText(sessStr, {
      x: COL_X_SESS + (COL_SESSION_W - sessW) / 2,
      y: pdfY(totalTopY + 17),
      size: 10,
      font: sansBold,
      color: PDF_INK_VALUE
    });
  }

  const totalAmtStr = formatRupeesNumber(totalAmount);
  const totalAmtW = sansBold.widthOfTextAtSize(totalAmtStr, 10);
  page.drawText(totalAmtStr, {
    x: MARGIN_R - totalAmtW - 8,
    y: pdfY(totalTopY + 17),
    size: 10,
    font: sansBold,
    color: PDF_INK_VALUE
  });

  // Rupees in words + signature line cleanly below table
  const rupeesY = Math.max(tableBottomY + 26, FOOTER_RUPEES_RESERVE_TOP_Y);
  page.drawText('Rupees', {
    x: MARGIN_L,
    y: pdfY(rupeesY),
    size: 10,
    font: sansRegular,
    color: PDF_INK_BLACK
  });

  const wordsX = MARGIN_L + 42;
  const wordsMaxW = MARGIN_R - wordsX;
  const words = amountToIndianWords(totalAmount);
  const wordLines = wrapTextLines(words, sansBold, 9.8, wordsMaxW);

  // Draw neat underline rule matching sample
  page.drawLine({
    start: { x: wordsX - 2, y: pdfY(rupeesY + 2.5) },
    end: { x: MARGIN_R, y: pdfY(rupeesY + 2.5) },
    thickness: 0.65,
    color: PDF_INK_BLACK
  });
  drawWrappedLines(page, wordLines, wordsX, rupeesY, 13.5, sansBold, 9.8);
  if (wordLines.length > 1) {
    page.drawLine({
      start: { x: wordsX - 2, y: pdfY(rupeesY + 13.5 + 2.5) },
      end: { x: MARGIN_R, y: pdfY(rupeesY + 13.5 + 2.5) },
      thickness: 0.65,
      color: PDF_INK_BLACK
    });
  }

  // Bottom-right "For Thrissur Rehabilitation Centre"
  const forPrefix = 'For ';
  const clinicSignName = profile.clinicName.trim() || 'Thrissur Rehabilitation Centre';
  const totalSignW =
    sansRegular.widthOfTextAtSize(forPrefix, 10) + sansBold.widthOfTextAtSize(clinicSignName, 10);
  const signX = MARGIN_R - totalSignW;
  const signY = rupeesY + (wordLines.length > 1 ? 42 : 34);

  page.drawText(forPrefix, { x: signX, y: pdfY(signY), size: 10, font: sansRegular, color: PDF_INK_BLACK });
  page.drawText(clinicSignName, {
    x: signX + sansRegular.widthOfTextAtSize(forPrefix, 10),
    y: pdfY(signY),
    size: 10,
    font: sansBold,
    color: PDF_INK_BLACK
  });
}

/**
 * Generates the exact Thrissur Rehabilitation Centre Billing Invoice PDF with dynamic wrapping
 * for long patient names, referring doctor names, and multi-line Particulars rows, keeping
 * every cell strictly aligned inside the table columns without overlapping neighbors.
 */
export async function generateBillingInvoicePdf(
  patient: PatientRecord,
  profile: ClinicProfile,
  draft: BillingDraft
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const sansRegular = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const items: BillingLineItem[] =
    draft.items.length > 0
      ? draft.items
      : [
          {
            id: 'default-1',
            particulars: patient.treatment || patient.condition || 'Physiotherapy Session',
            sessions: '1',
            amount: 0
          }
        ];

  const rowLineH = 13.2;
  const preparedRows: PreparedInvoiceRow[] = items.map((item, idx) => {
    const particulars = item.particulars.trim() || 'Physiotherapy Session';
    const partLines = wrapTextLines(particulars, sansRegular, 9.6, COL_PARTICULARS_W - 16);
    const height = Math.max(24, partLines.length * rowLineH + 10);
    const amt = Number.isFinite(item.amount) ? Math.max(0, item.amount) : 0;
    return {
      slNo: String(idx + 1),
      particularsLines: partLines,
      sessionsText: item.sessions.trim(),
      amountText: formatRupeesNumber(amt),
      rowHeight: height
    };
  });

  const totalAmount = items.reduce(
    (sum, item) => sum + (Number.isFinite(item.amount) ? Math.max(0, item.amount) : 0),
    0
  );
  let parsedSessionCount = 0;
  let allNumericSessions = true;
  for (const item of items) {
    const trimmed = item.sessions.trim();
    if (!trimmed) continue;
    const n = Number(trimmed);
    if (Number.isFinite(n) && n >= 0) {
      parsedSessionCount += n;
    } else {
      allNumericSessions = false;
    }
  }
  const totalSessionsValue = allNumericSessions && parsedSessionCount > 0 ? parsedSessionCount : null;

  // Paginate rows cleanly while reserving space on final page for Total + Rupees + Signature
  let rowIndex = 0;
  let pageCount = 0;

  while (rowIndex < preparedRows.length || pageCount === 0) {
    const page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
    const headerBottomY = drawInvoiceHeader(page, profile, sansBold, sansRegular);
    const tableTopY = drawPatientBillMetadata(
      page,
      patient,
      draft,
      headerBottomY,
      sansRegular,
      sansBold,
      pageCount > 0
    );

    const maxTableBottomY = FOOTER_RUPEES_RESERVE_TOP_Y - 24; // 720pt
    const rowsStartY = tableTopY + HEADER_ROW_H + 8;

    // Fit as many rows as leave room for the Total row inside maxTableBottomY
    const pageRows: PreparedInvoiceRow[] = [];
    let cursorY = rowsStartY;
    while (rowIndex < preparedRows.length) {
      const candidate = preparedRows[rowIndex];
      const neededWithTotal = cursorY + candidate.rowHeight + TOTAL_ROW_H;
      if (pageRows.length > 0 && neededWithTotal > maxTableBottomY) {
        break;
      }
      pageRows.push(candidate);
      cursorY += candidate.rowHeight;
      rowIndex++;
      if (neededWithTotal > maxTableBottomY) {
        break;
      }
    }

    const isLastPage = rowIndex >= preparedRows.length;
    const tableBottomY = isLastPage
      ? Math.max(maxTableBottomY, cursorY + TOTAL_ROW_H)
      : Math.max(maxTableBottomY, cursorY + 8);

    drawTableFrameHeader(page, tableTopY, tableBottomY, sansRegular);

    let drawY = rowsStartY;
    for (const r of pageRows) {
      const baselineY = drawY + 12;
      const slW = sansRegular.widthOfTextAtSize(r.slNo, 9.6);
      page.drawText(r.slNo, {
        x: COL_X_SL + (COL_SL_W - slW) / 2,
        y: pdfY(baselineY),
        size: 9.6,
        font: sansRegular,
        color: PDF_INK_BLACK
      });

      drawWrappedLines(
        page,
        r.particularsLines,
        COL_X_PART + 8,
        baselineY,
        rowLineH,
        sansRegular,
        9.6,
        PDF_INK_VALUE
      );

      if (r.sessionsText) {
        const sessW = sansRegular.widthOfTextAtSize(r.sessionsText, 9.6);
        page.drawText(r.sessionsText, {
          x: COL_X_SESS + (COL_SESSION_W - sessW) / 2,
          y: pdfY(baselineY),
          size: 9.6,
          font: sansRegular,
          color: PDF_INK_VALUE
        });
      }

      const amtW = sansBold.widthOfTextAtSize(r.amountText, 9.6);
      page.drawText(r.amountText, {
        x: MARGIN_R - amtW - 8,
        y: pdfY(baselineY),
        size: 9.6,
        font: sansBold,
        color: PDF_INK_VALUE
      });

      drawY += r.rowHeight;
    }

    if (isLastPage) {
      drawTotalRowAndFooter(
        page,
        tableBottomY,
        totalSessionsValue,
        totalAmount,
        profile,
        sansRegular,
        sansBold
      );
    }

    pageCount++;
  }

  return doc.save();
}
