import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type CDPSession } from '@playwright/test';

const SCRATCH_DIR =
  '/Users/razel/.gemini/antigravity/brain/5990e466-d7ee-4528-a2e4-764c59e6fffc/scratch/pwa_previews';

function ensureScratchDir() {
  fs.mkdirSync(SCRATCH_DIR, { recursive: true });
}

test.describe('PhysioRecord PWA — Android Chrome & iOS Safari E2E', () => {
  test('full encrypted vault, biometrics, dual record/bill PDFs, font scaling & 15-day bin', async ({
    page,
    browserName
  }, testInfo) => {
    ensureScratchDir();
    const projectName = testInfo.project.name; // 'android-chrome' or 'ios-safari'
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    // On Android Chrome, enable a virtual hardware platform authenticator (Fingerprint / PRF)
    let cdpSession: CDPSession | null = null;
    let virtualAuthId = '';
    if (browserName === 'chromium') {
      cdpSession = await page.context().newCDPSession(page);
      await cdpSession.send('WebAuthn.enable');
      const authRes = await cdpSession.send('WebAuthn.addVirtualAuthenticator', {
        options: {
          protocol: 'ctap2',
          transport: 'internal',
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          hasPrf: true
        }
      });
      virtualAuthId = authRes.authenticatorId;
    }

    await page.goto('/');
    await page.waitForSelector('h1:has-text("PhysioRecord Setup")');

    // 1. Setup encrypted vault with PIN (and virtual Biometrics on Android Chrome)
    await expect(page.locator('#setup-doctor')).toHaveValue('Anwar Sadat');
    await page.fill('#setup-pin', '2580');
    await page.fill('#setup-confirm-pin', '2580');
    await page.click('button[type="submit"]');

    await expect(page.locator('text=No patients saved yet')).toBeVisible();
    await page.screenshot({ path: path.join(SCRATCH_DIR, `${projectName}_01_empty.png`) });

    // 2. Test Lock & Biometric/PIN Unlock
    await page.click('button[aria-label="Lock Vault"]');
    await expect(page.locator('text=Enter PIN to unlock')).toBeVisible();

    if (browserName === 'chromium') {
      // Real WebAuthn hardware Fingerprint unlock via CDP virtual authenticator
      const bioBtn = page.locator('button:has-text("Unlock with Fingerprint")');
      await expect(bioBtn).toBeVisible();
      await bioBtn.click();
    } else {
      // iOS Safari PIN unlock via keypad
      for (const digit of ['2', '5', '8', '0']) {
        await page.locator(`.keypad-grid button:has-text("${digit}")`).click();
      }
      await page.click('button:has-text("Unlock with PIN")');
    }
    await expect(page.locator('[data-testid="add-patient-btn"]')).toBeVisible();

    // 3. Verify only required fields exist (no suggestions or optional fields) & add long-name patient
    await page.click('[data-testid="add-patient-btn"]');
    await expect(page.locator('.suggestion-chip')).toHaveCount(0);
    await expect(page.locator('#p-no')).toHaveCount(0);
    await expect(page.locator('#p-ref')).toHaveCount(0);

    await page.fill(
      '#p-fullname',
      'Subramanian Venkataramanacharlu Thiruvananthapuram Senior Citizen Record'
    );
    await page.fill('#p-age', '68');
    await page.selectOption('#p-sex', 'Other');
    await page.fill(
      '#p-condition',
      'Bilateral adhesive capsulitis with secondary cervical myofascial pain syndrome and limited glenohumeral abduction (85 deg) for 4 months.'
    );
    await page.fill(
      '#p-treatment',
      'Phase 1: Moist heat pack 15 mins, IFT around shoulder capsule, Maitland Grade II-III inferior glenohumeral mobilization, Codman pendulum exercises.'
    );
    await page.click('button:has-text("Save Patient")');
    await expect(page.locator('[data-testid="open-record-pdf-option"]')).toBeVisible();

    // Return to directory on mobile screens before adding the second patient
    const backBtn = page.locator('button[aria-label="Back to patients"]');
    if (await backBtn.isVisible()) {
      await backBtn.click();
    }

    // Add a short/small patient as well
    await page.click('[data-testid="add-patient-btn"]');
    await page.fill('#p-fullname', 'Anu');
    await page.fill('#p-age', '5');
    await page.selectOption('#p-sex', 'Female');
    await page.fill('#p-condition', 'Sprain');
    await page.fill('#p-treatment', 'Ice');
    await page.click('button:has-text("Save Patient")');
    await expect(page.locator('[data-testid="open-record-pdf-option"]')).toBeVisible();

    if (await backBtn.isVisible()) {
      await backBtn.click();
    }

    // 4. Test live search case-insensitively
    await page.fill('input[type="search"]', 'subramanian');
    await expect(page.locator('text=1 patient')).toBeVisible();
    await page.click('button[aria-label="Clear search"]');
    await expect(page.locator('text=2 patients')).toBeVisible();

    // Select Subramanian from directory
    await page.locator('button.patient-row:has-text("Subramanian")').click();

    // 5. Verify patient name wraps at word boundaries (not letter-by-letter) & dual buttons never overlap
    const detailHeadingBox = await page.locator('[data-testid="detail-patient-name"]').boundingBox();
    expect(detailHeadingBox).not.toBeNull();
    expect(detailHeadingBox!.width).toBeGreaterThan(150);
    expect(detailHeadingBox!.height).toBeLessThan(180);

    const recordBtn = page.locator('[data-testid="open-record-pdf-option"]');
    const billBtn = page.locator('[data-testid="open-bill-pdf-option"]');
    await expect(recordBtn).toBeVisible();
    await expect(billBtn).toBeVisible();

    const rBox = await recordBtn.boundingBox();
    const bBox = await billBtn.boundingBox();
    expect(rBox).not.toBeNull();
    expect(bBox).not.toBeNull();
    const separatedHorizontally = rBox!.x + rBox!.width <= bBox!.x - 4 || bBox!.x + bBox!.width <= rBox!.x - 4;
    const separatedVertically = rBox!.y + rBox!.height <= bBox!.y - 4 || bBox!.y + bBox!.height <= rBox!.y - 4;
    expect(separatedHorizontally || separatedVertically).toBe(true);

    await page.screenshot({ path: path.join(SCRATCH_DIR, `${projectName}_02_detail_dual_options.png`) });

    // 6. Test Clinical Record PDF sheet isolation & Download (Patient No must stay blank, no random ID)
    await expect(page.locator('[data-testid="detail-patient-name"]')).toBeVisible();
    await expect(page.locator('text=/PAT-/')).toHaveCount(0);

    await recordBtn.click();
    await expect(page.locator('[data-testid="clinical-record-sheet"]')).toBeVisible();
    await expect(page.locator('[data-testid="billing-invoice-sheet"]')).toHaveCount(0);

    const recordDownloadPromise = page.waitForEvent('download');
    await page.click('[data-testid="record-download-btn"]');
    const recordDownload = await recordDownloadPromise;
    const recordPdfPath = path.join(SCRATCH_DIR, `${projectName}_clinical_record.pdf`);
    await recordDownload.saveAs(recordPdfPath);
    const recordBytes = fs.readFileSync(recordPdfPath);
    expect(recordBytes.subarray(0, 5).toString()).toBe('%PDF-');
    await page.click('button[aria-label="Close record sheet"]');

    // 7. Test Billing Invoice PDF sheet isolation, manual Patient No entry, multi-item entry & Download
    await billBtn.click();
    await expect(page.locator('[data-testid="billing-invoice-sheet"]')).toBeVisible();
    await expect(page.locator('[data-testid="clinical-record-sheet"]')).toHaveCount(0);
    await expect(page.locator('#bill-pno')).toHaveValue('');
    await page.fill('#bill-pno', 'OP-2041');

    await page.click('[data-testid="bill-add-item"]');
    await page.fill('#bill-ref-doctor', 'Dr. Parameswaran Nambiar, MS (Ortho)');
    const partInputs = page.locator('[data-testid="billing-invoice-sheet"] input[id^="part-"]');
    await partInputs.nth(1).fill('Interferential Therapy (IFT) + Moist Heat Pack 15 mins x 6 sessions');
    const sessInputs = page.locator('[data-testid="billing-invoice-sheet"] input[id^="sess-"]');
    await sessInputs.nth(1).fill('6');
    const amtInputs = page.locator('[data-testid="billing-invoice-sheet"] input[id^="amt-"]');
    await amtInputs.nth(1).fill('1800');
    await expect(page.locator('text=Rupees Two Thousand Three Hundred Only')).toBeVisible();
    await page.screenshot({ path: path.join(SCRATCH_DIR, `${projectName}_03_billing_sheet.png`) });

    const billDownloadPromise = page.waitForEvent('download');
    await page.click('[data-testid="bill-download-btn"]');
    const billDownload = await billDownloadPromise;
    const billPdfPath = path.join(SCRATCH_DIR, `${projectName}_billing_invoice.pdf`);
    await billDownload.saveAs(billPdfPath);
    const billBytes = fs.readFileSync(billPdfPath);
    expect(billBytes.subarray(0, 5).toString()).toBe('%PDF-');
    await page.click('button[aria-label="Close billing sheet"]');

    // 8. Soft-delete to 15-day Recycle Bin & Restore
    await page.click('button:has-text("Move to Bin")');
    await page.click('button:has-text("Confirm Move to Bin")');
    await page.click('nav button:has-text("Bin")');
    await expect(page.locator('text=15 days left')).toBeVisible();
    await page.screenshot({ path: path.join(SCRATCH_DIR, `${projectName}_04_bin.png`) });
    await page.click('button:has-text("Restore")');

    // 9. Test 200% Maximum Font Scale without horizontal overflow on mobile
    await page.click('nav button:has-text("Settings")');
    await page.locator('[data-testid="font-size-slider"]').fill('6'); // 200% Maximum
    await expect(page.locator('[data-testid="font-scale-badge"]')).toContainText('200% Maximum');
    await page.screenshot({ path: path.join(SCRATCH_DIR, `${projectName}_05_settings_200pct.png`) });

    const overflowCheck = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(overflowCheck.scrollWidth).toBeLessThanOrEqual(overflowCheck.clientWidth + 2);

    // 10. Reload page offline/fresh -> auto-biometric unlock on entry AND 2-failure PIN fallback
    if (browserName === 'chromium' && cdpSession) {
      // Case A: Automatic biometric unlock on app entry without tapping any button
      await page.reload();
      await expect(page.locator('text=Subramanian Venkataramanacharlu')).toBeVisible();

      // Case B: Simulate biometric verification failing -> auto-retries twice then asks for PIN
      await cdpSession.send('WebAuthn.setUserVerified', {
        authenticatorId: virtualAuthId,
        isUserVerified: false
      });
      await cdpSession.send('WebAuthn.setAutomaticPresenceSimulation', {
        authenticatorId: virtualAuthId,
        enabled: false
      });
      // Replace navigator.credentials.get briefly via initScript? Wait: simplest in CDP: keep presence enabled so
      // get() runs immediately and fails UV check cleanly (verifyAssertionSignature rejects UV=0!), twice automatically!
      await cdpSession.send('WebAuthn.setAutomaticPresenceSimulation', {
        authenticatorId: virtualAuthId,
        enabled: true
      });
      await page.reload();
      await expect(page.locator('text=failed 2 times. Please enter your PIN.')).toBeVisible();
      for (const digit of ['2', '5', '8', '0']) {
        await page.locator(`.keypad-grid button:has-text("${digit}")`).click();
      }
      await page.click('button:has-text("Unlock with PIN")');
      await expect(page.locator('text=Subramanian Venkataramanacharlu')).toBeVisible();
    } else {
      await page.reload();
      await page.waitForSelector('text=Enter PIN to unlock');
      for (const digit of ['2', '5', '8', '0']) {
        await page.locator(`.keypad-grid button:has-text("${digit}")`).click();
      }
      await page.click('button:has-text("Unlock with PIN")');
      await expect(page.locator('text=Subramanian Venkataramanacharlu')).toBeVisible();
    }

    if (cdpSession) await cdpSession.detach();
    expect(consoleErrors).toEqual([]);

    // Rasterize downloaded PDFs to PNGs during Chromium run for visual review
    if (browserName === 'chromium') {
      const pdfJsBundlePath = path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.mjs');
      const pdfJsWorkerPath = path.resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs');
      const pdfCode = fs.readFileSync(pdfJsBundlePath, 'utf8');
      const workerCode = fs.readFileSync(pdfJsWorkerPath, 'utf8');

      for (const pdfFile of ['android-chrome_clinical_record.pdf', 'android-chrome_billing_invoice.pdf']) {
        const fullPdfPath = path.join(SCRATCH_DIR, pdfFile);
        const base64Pdf = fs.readFileSync(fullPdfPath).toString('base64');
        await page.setContent('<!doctype html><html><body style="margin:0;background:#fff;"></body></html>');
        await page.addScriptTag({
          type: 'module',
          content: `
            window.__renderPdf = async (b64, workerCode, pdfCode) => {
              const pdfjsUrl = URL.createObjectURL(new Blob([pdfCode], { type: 'application/javascript' }));
              const workerUrl = URL.createObjectURL(new Blob([workerCode], { type: 'application/javascript' }));
              const pdfjsLib = await import(pdfjsUrl);
              pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
              const bin = atob(b64);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
              const out = [];
              for (let p = 1; p <= pdf.numPages; p++) {
                const pg = await pdf.getPage(p);
                const vp = pg.getViewport({ scale: 2.0 });
                const canvas = document.createElement('canvas');
                canvas.width = vp.width;
                canvas.height = vp.height;
                await pg.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
                out.push(canvas.toDataURL('image/png'));
              }
              return out;
            };
          `
        });
        const dataUrls = await page.evaluate(
          async ({ b64, pCode, wCode }) => {
            const fn = (window as unknown as { __renderPdf: (a: string, b: string, c: string) => Promise<string[]> }).__renderPdf;
            return fn(b64, wCode, pCode);
          },
          { b64: base64Pdf, pCode: pdfCode, wCode: workerCode }
        );
        dataUrls.forEach((url, idx) => {
          const pngBase64 = url.replace(/^data:image\/png;base64,/, '');
          fs.writeFileSync(
            path.join(SCRATCH_DIR, `${pdfFile.replace('.pdf', '')}_page${idx + 1}.png`),
            Buffer.from(pngBase64, 'base64')
          );
        });
      }
    }
  });
});
