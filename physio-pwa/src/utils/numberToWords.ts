const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen'
];

const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety'
];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one > 0 ? `${TENS[ten]} ${ONES[one]}` : TENS[ten];
}

function threeDigits(n: number): string {
  const hundred = Math.floor(n / 100);
  const rem = n % 100;
  if (hundred > 0 && rem > 0) return `${ONES[hundred]} Hundred and ${twoDigits(rem)}`;
  if (hundred > 0) return `${ONES[hundred]} Hundred`;
  return twoDigits(rem);
}

/**
 * Formats an integer or decimal rupee amount using Indian numbering (Lakh / Crore)
 * for the "Rupees .............." line on the Thrissur Rehabilitation Centre billing invoice.
 */
export function amountToIndianWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return 'Zero Only';
  const whole = Math.floor(amount);
  const paise = Math.round((amount - whole) * 100);

  const parts: string[] = [];
  let rem = whole;

  const crore = Math.floor(rem / 10_000_000);
  if (crore > 0) {
    parts.push(`${threeDigits(crore)} Crore`);
    rem %= 10_000_000;
  }

  const lakh = Math.floor(rem / 100_000);
  if (lakh > 0) {
    parts.push(`${twoDigits(lakh)} Lakh`);
    rem %= 100_000;
  }

  const thousand = Math.floor(rem / 1_000);
  if (thousand > 0) {
    parts.push(`${twoDigits(thousand)} Thousand`);
    rem %= 1_000;
  }

  if (rem > 0) {
    parts.push(threeDigits(rem));
  }

  let words = parts.length > 0 ? parts.join(' ') : 'Zero';
  if (paise > 0) {
    words += ` and ${twoDigits(paise)} Paise`;
  }
  return `${words} Only`;
}

export function formatRupeesNumber(amount: number): string {
  if (!Number.isFinite(amount)) return '0.00';
  return amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function formatDateDDMMYYYY(epochMs: number = Date.now()): string {
  const d = new Date(epochMs);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}
