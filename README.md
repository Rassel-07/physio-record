# PhysioRecord — Offline-First Encrypted Physiotherapy PWA

**PhysioRecord** is an offline-first, client-encrypted Progressive Web App (PWA) for iPhone/iPad (**Safari -> Add to Home Screen**) and Android (**Chrome -> Install app**). All patient data stays strictly on the clinician's device inside `IndexedDB` encrypted with **AES-256-GCM**, protected by a PIN and hardware **Face ID / Touch ID / Fingerprint** unlock (WebAuthn).

---

## Folder Structure

- `physio-pwa/` — React + TypeScript + Vite PWA application
- `.github/workflows/deploy-pwa.yml` — Free GitHub Pages deployment workflow

---

## Core Features

- **100% On-Device Encrypted Vault:** Zero cloud database. Patient records and clinic details are encrypted client-side with Web Crypto API (`PBKDF2-HMAC-SHA256` 120,000 iterations + `AES-256-GCM`).
- **Biometric & PIN Unlock:** Supports **Face ID / Touch ID** (iOS Safari) and **Fingerprint / Biometrics** (Android Chrome) via WebAuthn, with PIN keypad fallback.
- **Contacts-Style Patient Directory:** A–Z grouped directory, live case-insensitive search, `Male`/`Female`/`Other` sex options, and streamlined required-fields patient entry (Full Name, Age, Sex, Condition, Treatment Plan).
- **Two Separate Printable Document Flows:**
  1. **Print Clinical Record PDF:** 2+ page A4 **Thrissur Rehabilitation Centre** assessment form with automatic line wrapping and continuation pages.
  2. **Print Billing Invoice PDF:** Clinic receipt with editable line items (`Sl. No. | Particulars | Session | Amount`), automatic Indian Rupee totals (`Rupees ... Only`), multi-page overflow support, Print, Download, and Share actions.
- **15-Day Recycle Bin & Display Scaling:** Recoverable soft-deleted records with 15-day countdown + auto-purge, Light/Dark themes, discrete font slider (`85% Small` to `200% Maximum`), and `.physio` encrypted local backup/restore.

---

## Local Development & Verification

```bash
cd physio-pwa
npm install
npm run build      # Type-check & build production bundle
npm test           # Run Vitest unit tests
npm run test:e2e   # Run Playwright E2E across Android Chrome & iOS Safari WebKit
```

---

## Free Hosting & App Updates (GitHub Pages)

1. Push this folder to a **Public** GitHub repository on the `main` branch.
2. In **Settings -> Pages**, choose **Source: GitHub Actions** ([deploy-pwa.yml](.github/workflows/deploy-pwa.yml)).
3. Open your GitHub Pages URL on iPhone (**Safari -> Share -> Add to Home Screen**) or Android (**Chrome -> Install app**).
4. To push updates from your PC, bump `"version"` in `physio-pwa/package.json` and `CACHE_VERSION` in `physio-pwa/public/sw.js`, then commit and push to `main`.
