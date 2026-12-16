import { PDFDocument, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type { ClinicProfile, PatientRecord } from '../types';
import { formatDateDDMMYYYY } from '../utils/numberToWords';
import {
  A4_HEIGHT,
  A4_WIDTH,
  PDF_INK_BLACK,
  PDF_INK_VALUE,
  PDF_RULE_GRAY,
  PDF_WATERMARK_GRAY,
  drawBalancingPersonMark,
  drawWrappedLines,
  pdfY,
  splitLinesToFitHeight,
  wrapTextLines
} from './pdfHelpers';

const MARGIN_L = 36;
const MARGIN_R = 559;
const COLON_X = 174;
const VAL_X = 186;
const LINE_H = 14.2;

function drawWatermark(page: PDFPage): void {
  drawBalancingPersonMark(page, A4_WIDTH / 2, 430, 5.2, {
    headColor: PDF_WATERMARK_GRAY,
    torsoColor: PDF_WATERMARK_GRAY,
    legColor: PDF_WATERMARK_GRAY,
    opacity: 0.72
  });
}

function drawCheckbox(page: PDFPage, x: number, baselineTopY: number, checked: boolean): void {
  const size = 9;
  const top = baselineTopY - 7.8;
  page.drawRectangle({
    x,
    y: pdfY(top + size),
    width: size,
    height: size,
    borderColor: PDF_INK_BLACK,
    borderWidth: 0.85
  });
  if (checked) {
    page.drawLine({
      start: { x: x + 1.8, y: pdfY(top + 4.8) },
      end: { x: x + 3.8, y: pdfY(top + 7.2) },
      thickness: 1.4,
      color: PDF_INK_VALUE
    });
    page.drawLine({
      start: { x: x + 3.8, y: pdfY(top + 7.2) },
      end: { x: x + 7.4, y: pdfY(top + 2.0) },
      thickness: 1.4,
      color: PDF_INK_VALUE
    });
  }
}

function drawLabelColon(
  page: PDFPage,
  label: string,
  baselineTopY: number,
  labelFont: PDFFont
): void {
  if (label.length > 0) {
    page.drawText(label, {
      x: MARGIN_L,
      y: pdfY(baselineTopY),
      size: 10,
      font: labelFont,
      color: PDF_INK_BLACK
    });
  }
  page.drawText(':-', {
    x: COLON_X,
    y: pdfY(baselineTopY),
    size: 10,
    font: labelFont,
    color: PDF_INK_BLACK
  });
}

function drawSignatureFooter(page: PDFPage, smallFont: PDFFont): void {
  const boxTop = 768;
  const boxH = 34;
  page.drawRectangle({
    x: MARGIN_L,
    y: pdfY(boxTop + boxH),
    width: 170,
    height: boxH,
    borderColor: PDF_INK_BLACK,
    borderWidth: 0.85
  });
  page.drawText('Signature:', {
    x: MARGIN_L + 8,
    y: pdfY(boxTop + 15),
    size: 9.2,
    font: smallFont,
    color: PDF_INK_BLACK
  });

  page.drawRectangle({
    x: 440,
    y: pdfY(boxTop + boxH),
    width: MARGIN_R - 440,
    height: boxH,
    borderColor: PDF_INK_BLACK,
    borderWidth: 0.85
  });
  page.drawText('Date:', {
    x: 448,
    y: pdfY(boxTop + 15),
    size: 9.2,
    font: smallFont,
    color: PDF_INK_BLACK
  });
}

function drawRomTable(
  page: PDFPage,
  startX: number,
  topY: number,
  width: number,
  height: number,
  headerFont: PDFFont
): void {
  const headerH = 22;
  const col1W = width * 0.45;
  const col2W = width * 0.275;

  page.drawRectangle({
    x: startX,
    y: pdfY(topY + height),
    width,
    height,
    borderColor: PDF_INK_BLACK,
    borderWidth: 0.9
  });
  page.drawLine({
    start: { x: startX, y: pdfY(topY + headerH) },
    end: { x: startX + width, y: pdfY(topY + headerH) },
    thickness: 0.9,
    color: PDF_INK_BLACK
  });
  page.drawLine({
    start: { x: startX + col1W, y: pdfY(topY) },
    end: { x: startX + col1W, y: pdfY(topY + height) },
    thickness: 0.85,
    color: PDF_INK_BLACK
  });
  page.drawLine({
    start: { x: startX + col1W + col2W, y: pdfY(topY) },
    end: { x: startX + col1W + col2W, y: pdfY(topY + height) },
    thickness: 0.85,
    color: PDF_INK_BLACK
  });

  const centerText = (txt: string, cx: number) => {
    const w = headerFont.widthOfTextAtSize(txt, 9.5);
    page.drawText(txt, {
      x: cx - w / 2,
      y: pdfY(topY + 14.5),
      size: 9.5,
      font: headerFont,
      color: PDF_INK_BLACK
    });
  };
  centerText('Body Part', startX + col1W / 2);
  centerText('Left', startX + col1W + col2W / 2);
  centerText('Right', startX + col1W + col2W + (width - col1W - col2W) / 2);
}

/**
 * Generates the exact 2-page (+ dynamic continuation pages when clinical text is ultra-long)
 * A4 Clinical Assessment Record PDF for Thrissur Rehabilitation Centre.
 */
export async function generateClinicalRecordPdf(
  patient: PatientRecord,
  profile: ClinicProfile,
  dateEpochMs: number = Date.now()
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const serifRegular = await doc.embedFont(StandardFonts.TimesRoman);
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);

  const todayStr = formatDateDDMMYYYY(dateEpochMs);
  const patientNo = patient.patientNo || patient.id.slice(0, 6).toUpperCase();

  // ==================== PAGE 1 ====================
  const p1 = doc.addPage([A4_WIDTH, A4_HEIGHT]);
  drawWatermark(p1);

  const heading = (profile.clinicName.trim() || 'THRISSUR REHABILITATION CENTRE').toUpperCase();
  const headingSize = 15.5;
  const headingW = serifBold.widthOfTextAtSize(heading, headingSize);
  p1.drawText(heading, {
    x: (A4_WIDTH - headingW) / 2,
    y: pdfY(36),
    size: headingSize,
    font: serifBold,
    color: PDF_INK_BLACK
  });

  p1.drawLine({
    start: { x: MARGIN_L, y: pdfY(45) },
    end: { x: MARGIN_R, y: pdfY(45) },
    thickness: 0.75,
    color: PDF_RULE_GRAY
  });

  // Top-right Patient No / Date box
  p1.drawRectangle({
    x: 422,
    y: pdfY(92),
    width: MARGIN_R - 422,
    height: 40,
    borderColor: PDF_INK_BLACK,
    borderWidth: 0.85
  });
  p1.drawText('Patient No :-', {
    x: 430,
    y: pdfY(68),
    size: 9.2,
    font: serifRegular,
    color: PDF_INK_BLACK
  });
  p1.drawText(patientNo, {
    x: 486,
    y: pdfY(68),
    size: 9.5,
    font: serifBold,
    color: PDF_INK_VALUE
  });
  p1.drawText('Date :-', {
    x: 430,
    y: pdfY(84),
    size: 9.2,
    font: serifRegular,
    color: PDF_INK_BLACK
  });
  p1.drawText(todayStr, {
    x: 472,
    y: pdfY(84),
    size: 9.5,
    font: serifBold,
    color: PDF_INK_VALUE
  });

  let y = 78;

  // Name row wrapped strictly to avoid top-right Patient No box (maxWidth = 412 - VAL_X = 226)
  drawLabelColon(p1, 'Name', y, serifRegular);
  const nameLines = wrapTextLines(patient.fullName, serifBold, 10, 412 - VAL_X);
  const lastNameBaseline = drawWrappedLines(p1, nameLines, VAL_X, y, LINE_H, serifBold, 10);
  y = Math.max(y, lastNameBaseline) + 18;

  // Age
  drawLabelColon(p1, 'Age', y, serifRegular);
  p1.drawText(`${patient.age} yrs`, {
    x: VAL_X,
    y: pdfY(y),
    size: 10,
    font: serifBold,
    color: PDF_INK_VALUE
  });
  y += 18;

  // Gender
  drawLabelColon(p1, 'Gender', y, serifRegular);
  drawCheckbox(p1, VAL_X, y, patient.sex === 'Male');
  p1.drawText('Male', { x: VAL_X + 13, y: pdfY(y), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  drawCheckbox(p1, VAL_X + 64, y, patient.sex === 'Female');
  p1.drawText('Female', { x: VAL_X + 77, y: pdfY(y), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  drawCheckbox(p1, VAL_X + 134, y, patient.sex === 'Other');
  p1.drawText('Other', { x: VAL_X + 147, y: pdfY(y), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  y += 18;

  // Address / Phone / Occupation
  drawLabelColon(p1, 'Address', y, serifRegular);
  y += 24;
  drawLabelColon(p1, 'Phone No.', y, serifRegular);
  y += 17;
  drawLabelColon(p1, 'Occupation', y, serifRegular);
  y += 17;

  // Marital status
  drawLabelColon(p1, 'Marital status', y, serifRegular);
  drawCheckbox(p1, VAL_X, y, false);
  p1.drawText('Single', { x: VAL_X + 13, y: pdfY(y), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  drawCheckbox(p1, VAL_X + 64, y, false);
  p1.drawText('Married', { x: VAL_X + 77, y: pdfY(y), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  y += 17;

  const blankLabels = [
    'Height / Weight',
    'Referred By',
    'Referral Diagnosis',
    'Prescribed Medications'
  ];
  for (const lbl of blankLabels) {
    drawLabelColon(p1, lbl, y, serifRegular);
    if (lbl === 'Referred By' && patient.refDoctor.trim()) {
      p1.drawText(patient.refDoctor.trim(), {
        x: VAL_X,
        y: pdfY(y),
        size: 10,
        font: serifBold,
        color: PDF_INK_VALUE
      });
    }
    y += 17;
  }

  // Chief complaint (dynamic vertical budget so lower Page 1 sections + ROM tables never overlap)
  const lowerSectionsHeight = 148;
  const minRomHeight = 165;
  const maxPage1ConditionBottomY = A4_HEIGHT - 36 - minRomHeight - lowerSectionsHeight;
  const availableConditionHeight = Math.max(LINE_H, maxPage1ConditionBottomY - (y - 10));

  drawLabelColon(p1, 'Chief complaint', y, serifRegular);
  const fullConditionLines = wrapTextLines(patient.condition, serifBold, 10, MARGIN_R - VAL_X);
  const { fitLines: page1CondLines, remainingLines: overflowCondLines } = splitLinesToFitHeight(
    fullConditionLines,
    LINE_H,
    availableConditionHeight
  );
  const lastCondBaseline = drawWrappedLines(p1, page1CondLines, VAL_X, y, LINE_H, serifBold, 10);
  y = lastCondBaseline + 20;

  drawLabelColon(p1, 'On set', y, serifRegular);
  y += 17;
  drawLabelColon(p1, 'Clinical Test', y, serifRegular);
  y += 18;

  // Previous medical treatment question (3-line label matching clinic template)
  p1.drawText('Does the patient received', { x: MARGIN_L, y: pdfY(y), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  p1.drawText('any medical treatment /', { x: MARGIN_L, y: pdfY(y + 12.5), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  p1.drawText('therapy or surgery for this', { x: MARGIN_L, y: pdfY(y + 25), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  p1.drawText(':-', { x: COLON_X, y: pdfY(y + 25), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  drawCheckbox(p1, VAL_X, y + 25, false);
  p1.drawText('Yes', { x: VAL_X + 13, y: pdfY(y + 25), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  drawCheckbox(p1, VAL_X + 54, y + 25, false);
  p1.drawText('No', { x: VAL_X + 67, y: pdfY(y + 25), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  y += 46;

  // Pain Scale 1..10
  drawLabelColon(p1, 'Rate the pain', y, serifRegular);
  p1.drawText('[0 - No pain , 10 - Extremely painful]', {
    x: VAL_X,
    y: pdfY(y),
    size: 10,
    font: serifRegular,
    color: PDF_INK_BLACK
  });
  y += 12;

  const boxW = 26;
  const boxH = 26;
  const gap = (MARGIN_R - MARGIN_L - 10 * boxW) / 9;
  for (let i = 1; i <= 10; i++) {
    const bx = MARGIN_L + (i - 1) * (boxW + gap);
    p1.drawRectangle({
      x: bx,
      y: pdfY(y + boxH),
      width: boxW,
      height: boxH,
      borderColor: PDF_INK_BLACK,
      borderWidth: 0.85
    });
    const label = String(i);
    const tw = serifRegular.widthOfTextAtSize(label, 10);
    p1.drawText(label, {
      x: bx + (boxW - tw) / 2,
      y: pdfY(y + 16.5),
      size: 10,
      font: serifRegular,
      color: PDF_INK_BLACK
    });
  }
  y += boxH + 22;

  // Aggravating Factors
  drawLabelColon(p1, 'Aggravating Factors', y, serifRegular);
  y += 14;
  const aggColWidth = (MARGIN_R - VAL_X) / 5;
  const aggRow1 = ['Resting', 'Sitting', 'Standing', 'Walking', 'Bending'];
  const aggRow2 = ['Running', 'Sneeze', 'Cough', 'Medication', 'Others'];
  aggRow1.forEach((item, idx) => {
    const cx = VAL_X + idx * aggColWidth;
    drawCheckbox(p1, cx, y, false);
    p1.drawText(item, { x: cx + 13, y: pdfY(y), size: 9.2, font: serifRegular, color: PDF_INK_BLACK });
  });
  y += 16;
  aggRow2.forEach((item, idx) => {
    const cx = VAL_X + idx * aggColWidth;
    drawCheckbox(p1, cx, y, false);
    p1.drawText(item, { x: cx + 13, y: pdfY(y), size: 9.2, font: serifRegular, color: PDF_INK_BLACK });
  });
  y += 22;

  // ROM Tables
  p1.drawText('ROM Upper Extremities', { x: MARGIN_L, y: pdfY(y), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  p1.drawText(':-', { x: COLON_X, y: pdfY(y), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  p1.drawText('ROM Lower Extremities', { x: 306, y: pdfY(y), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  p1.drawText(':-', { x: 443, y: pdfY(y), size: 10, font: serifRegular, color: PDF_INK_BLACK });
  y += 9;

  const tableWidth = (MARGIN_R - MARGIN_L - 16) / 2;
  const tableHeight = Math.max(118, A4_HEIGHT - 36 - y);
  drawRomTable(p1, MARGIN_L, y, tableWidth, tableHeight, serifRegular);
  drawRomTable(p1, MARGIN_L + tableWidth + 16, y, tableWidth, tableHeight, serifRegular);

  // ==================== PAGE 2 ====================
  const p2 = doc.addPage([A4_WIDTH, A4_HEIGHT]);
  drawWatermark(p2);

  let y2 = 48;
  drawLabelColon(p2, 'Medical Conditions', y2, serifRegular);
  y2 += 24;

  const leftConds = [
    'Stroke',
    'Arthritis',
    'Swallowing Difficulties',
    'Osteoporosis',
    'SMA',
    'Fibromyalgia',
    'Fracture',
    'Dislocation',
    'Diabetes'
  ];
  const rightConds = [
    "Parkinson's Disease",
    'GBS',
    'Epilepsy',
    'Thyroid Dysfunction',
    'Anaemia',
    'Muscular Dystrophy',
    'Myofascial pain',
    'Pregnancy',
    'Others'
  ];
  for (let i = 0; i < leftConds.length; i++) {
    drawCheckbox(p2, VAL_X, y2, false);
    p2.drawText(leftConds[i], { x: VAL_X + 13, y: pdfY(y2), size: 10, font: serifRegular, color: PDF_INK_BLACK });
    drawCheckbox(p2, 338, y2, false);
    p2.drawText(rightConds[i], { x: 351, y: pdfY(y2), size: 10, font: serifRegular, color: PDF_INK_BLACK });
    y2 += 19.5;
  }

  y2 += 18;
  drawLabelColon(p2, 'Functional Status', y2, serifRegular);
  y2 += 24;

  const funcItems = [
    'Responsiveness',
    'Orientation',
    'Communication',
    'Bed Mobility',
    'Transfer',
    'Gait (Walking)',
    'Balance',
    'Self-Care',
    'Home Management',
    'Community / Work Activity'
  ];
  for (const item of funcItems) {
    p2.drawText(item, { x: VAL_X, y: pdfY(y2), size: 10, font: serifRegular, color: PDF_INK_BLACK });
    drawCheckbox(p2, 332, y2, false);
    p2.drawText('Impaired', { x: 345, y: pdfY(y2), size: 10, font: serifRegular, color: PDF_INK_BLACK });
    drawCheckbox(p2, 412, y2, false);
    p2.drawText('Unimpaired', { x: 425, y: pdfY(y2), size: 10, font: serifRegular, color: PDF_INK_BLACK });
    y2 += 19.5;
  }

  const page2FooterTopY = 768;
  let remainingCondLines = overflowCondLines;

  if (remainingCondLines.length > 0) {
    y2 += 18;
    drawLabelColon(p2, 'Chief complaint (cont.)', y2, serifRegular);
    const maxCondContHeight = Math.max(LINE_H * 2, page2FooterTopY - 110 - y2);
    const splitCond = splitLinesToFitHeight(remainingCondLines, LINE_H, maxCondContHeight);
    const condContBottom = drawWrappedLines(p2, splitCond.fitLines, VAL_X, y2, LINE_H, serifBold, 10);
    remainingCondLines = splitCond.remainingLines;
    y2 = condContBottom + 22;
  } else {
    y2 += 24;
  }

  // Treatment Plan on Page 2 (and continuation pages for any remaining Condition / Treatment)
  const fullTreatmentLines = wrapTextLines(patient.treatment, serifBold, 10, MARGIN_R - VAL_X);
  const availTreatmentP2 = Math.max(0, page2FooterTopY - 22 - (y2 - 10));
  let overflowTreatmentLines = fullTreatmentLines;

  if (remainingCondLines.length === 0 && availTreatmentP2 >= LINE_H * 2) {
    const splitTreat = splitLinesToFitHeight(fullTreatmentLines, LINE_H, availTreatmentP2);
    drawLabelColon(p2, 'Treatment Plan', y2, serifRegular);
    drawWrappedLines(p2, splitTreat.fitLines, VAL_X, y2, LINE_H, serifBold, 10);
    overflowTreatmentLines = splitTreat.remainingLines;
  }
  drawSignatureFooter(p2, serifRegular);

  // Render any extra Condition continuation pages cleanly before Treatment Plan continuation
  while (remainingCondLines.length > 0) {
    const pCondCont = doc.addPage([A4_WIDTH, A4_HEIGHT]);
    drawWatermark(pCondCont);
    const contTopY = 54;
    drawLabelColon(pCondCont, 'Chief complaint (cont.)', contTopY, serifRegular);
    const contMaxH = Math.max(LINE_H * 4, page2FooterTopY - 24 - (contTopY - 10));
    const nextCond = splitLinesToFitHeight(remainingCondLines, LINE_H, contMaxH);
    const bottomY = drawWrappedLines(pCondCont, nextCond.fitLines, VAL_X, contTopY, LINE_H, serifBold, 10);
    remainingCondLines = nextCond.remainingLines;

    if (remainingCondLines.length === 0 && overflowTreatmentLines.length > 0) {
      const nextY = bottomY + 24;
      const remH = page2FooterTopY - 22 - (nextY - 10);
      if (remH >= LINE_H * 3) {
        drawLabelColon(pCondCont, 'Treatment Plan', nextY, serifRegular);
        const splitTreat = splitLinesToFitHeight(overflowTreatmentLines, LINE_H, remH);
        drawWrappedLines(pCondCont, splitTreat.fitLines, VAL_X, nextY, LINE_H, serifBold, 10);
        overflowTreatmentLines = splitTreat.remainingLines;
      }
    }
    drawSignatureFooter(pCondCont, serifRegular);
  }

  let startedTreatment = overflowTreatmentLines.length < fullTreatmentLines.length;
  while (overflowTreatmentLines.length > 0) {
    const pCont = doc.addPage([A4_WIDTH, A4_HEIGHT]);
    drawWatermark(pCont);
    const contTopY = 54;
    drawLabelColon(pCont, startedTreatment ? 'Treatment Plan (cont.)' : 'Treatment Plan', contTopY, serifRegular);
    startedTreatment = true;
    const contMaxH = Math.max(LINE_H * 4, page2FooterTopY - 24 - (contTopY - 10));
    const nextSplit = splitLinesToFitHeight(overflowTreatmentLines, LINE_H, contMaxH);
    drawWrappedLines(pCont, nextSplit.fitLines, VAL_X, contTopY, LINE_H, serifBold, 10);
    drawSignatureFooter(pCont, serifRegular);
    overflowTreatmentLines = nextSplit.remainingLines;
  }

  return doc.save();
}
