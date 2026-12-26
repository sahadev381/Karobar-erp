// Accurate pure-TypeScript AD <-> BS (Bikram Sambat) converter for BS 2070..2090 (AD ~2013..2033)
// Days in each Nepali month (index 0 = Baisakh .. 11 = Chaitra)
const BS_MONTH_DAYS: Record<number, number[]> = {
  2070: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2071: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2072: [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2073: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2074: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2075: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2076: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2077: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2078: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2079: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2081: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2082: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2083: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2084: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2085: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2086: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2087: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2088: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2089: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2090: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
};

export const BS_MONTHS = [
  'Baisakh',
  'Jestha',
  'Ashadh',
  'Shrawan',
  'Bhadra',
  'Ashwin',
  'Kartik',
  'Mangsir',
  'Poush',
  'Magh',
  'Falgun',
  'Chaitra',
] as const;

export const BS_MONTHS_NE = [
  'वैशाख',
  'जेठ',
  'असार',
  'साउन',
  'भदौ',
  'असोज',
  'कार्तिक',
  'मंसिर',
  'पुस',
  'माघ',
  'फागुन',
  'चैत',
] as const;

export const BS_WEEKDAYS_SHORT_NE = ['आइत', 'सोम', 'मंगल', 'बुध', 'बिहि', 'शुक्र', 'शनि'] as const;
export const AD_WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const AD_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

// Anchor: 2070-01-01 BS == 2013-04-14 AD
const ANCHOR_AD_UTC = Date.UTC(2013, 3, 14);
const MIN_BS_YEAR = 2070;
const MAX_BS_YEAR = 2090;
export const BS_YEAR_MIN = MIN_BS_YEAR;
export const BS_YEAR_MAX = MAX_BS_YEAR;

export function getBsMonthDays(by: number, bm: number): number {
  const row = BS_MONTH_DAYS[by];
  if (!row || bm < 1 || bm > 12) return 30;
  return row[bm - 1];
}

export function getAdMonthDays(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function addDaysIso(adIso: string, days: number): string {
  const m = adIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return adIso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

export function getDayOfWeekFromIso(adIso: string): number {
  const m = adIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return 0;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
}

export function formatBsCompactNe(adIso: string): string {
  const bs = adToBs(adIso);
  if (!bs) return adIso;
  return `${BS_MONTHS_NE[bs.month - 1]} ${String(bs.day).padStart(2, '0')}, ${bs.year} BS`;
}

export interface BsDate {
  year: number;
  month: number; // 1..12
  day: number; // 1..32
  monthName: string;
}

export function adToBs(adIso: string): BsDate | null {
  const m = adIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const targetUtc = Date.UTC(y, mo - 1, d);
  let diffDays = Math.round((targetUtc - ANCHOR_AD_UTC) / 86400000);
  if (diffDays < 0) return null;

  for (let by = MIN_BS_YEAR; by <= MAX_BS_YEAR; by++) {
    const months = BS_MONTH_DAYS[by];
    for (let bm = 0; bm < 12; bm++) {
      const dim = months[bm];
      if (diffDays < dim) {
        return {
          year: by,
          month: bm + 1,
          day: diffDays + 1,
          monthName: BS_MONTHS[bm],
        };
      }
      diffDays -= dim;
    }
  }
  return null;
}

export function formatBsShort(adIso: string): string {
  const bs = adToBs(adIso);
  if (!bs) return adIso;
  return `${bs.year}-${String(bs.month).padStart(2, '0')}-${String(bs.day).padStart(2, '0')} BS`;
}

export function formatBsLong(adIso: string): string {
  const bs = adToBs(adIso);
  if (!bs) return adIso;
  return `${bs.monthName} ${String(bs.day).padStart(2, '0')}, ${bs.year} BS`;
}

export function formatDisplayDate(
  adIso: string,
  mode: 'ad_bs' | 'bs' | 'ad' = 'ad_bs'
): string {
  if (!adIso) return '';
  if (mode === 'ad') return adIso;
  const bs = formatBsShort(adIso);
  if (mode === 'bs') return bs;
  return `${adIso} (${bs.replace(' BS', '')} BS)`;
}

export function getNepaliFiscalYear(adIso: string): string {
  const bs = adToBs(adIso);
  if (!bs) return '';
  // Nepali fiscal year starts Shrawan (month 4)
  if (bs.month >= 4) {
    return `${bs.year}/${String((bs.year + 1) % 100).padStart(2, '0')}`;
  }
  return `${bs.year - 1}/${String(bs.year % 100).padStart(2, '0')}`;
}

export function getFiscalYearAdRange(fyLabel: string): { start: string; end: string } | null {
  const m = fyLabel.match(/^(\d{4})\/(\d{2})$/);
  if (!m) return null;
  const startBsYear = Number(m[1]);
  const endBsYear = startBsYear + 1;
  const start = bsToAd(startBsYear, 4, 1); // Shrawan 1
  const endMonths = BS_MONTH_DAYS[endBsYear];
  if (!start || !endMonths) return null;
  const end = bsToAd(endBsYear, 3, endMonths[2]); // Ashadh last day
  if (!end) return null;
  return { start, end };
}

export function bsToAd(by: number, bm: number, bd: number): string | null {
  if (by < MIN_BS_YEAR || by > MAX_BS_YEAR || bm < 1 || bm > 12) return null;
  let totalDays = 0;
  for (let y = MIN_BS_YEAR; y < by; y++) {
    totalDays += BS_MONTH_DAYS[y].reduce((a, b) => a + b, 0);
  }
  for (let m = 0; m < bm - 1; m++) {
    totalDays += BS_MONTH_DAYS[by][m];
  }
  totalDays += bd - 1;
  const ad = new Date(ANCHOR_AD_UTC + totalDays * 86400000);
  return `${ad.getUTCFullYear()}-${String(ad.getUTCMonth() + 1).padStart(2, '0')}-${String(
    ad.getUTCDate()
  ).padStart(2, '0')}`;
}

export function amountInWordsNrs(amount: number): string {
  const safe = Math.max(0, Math.round(amount * 100) / 100);
  const rupees = Math.floor(safe);
  const paisa = Math.round((safe - rupees) * 100);

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    const t = Math.floor(n / 10);
    const o = n % 10;
    return `${tens[t]}${o ? ` ${ones[o]}` : ''}`;
  };

  const toWords = (n: number): string => {
    if (n === 0) return 'Zero';
    let out = '';
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const hundred = Math.floor((n % 1000) / 100);
    const rest = n % 100;
    if (crore) out += `${toWords(crore)} Crore `;
    if (lakh) out += `${twoDigits(lakh)} Lakh `;
    if (thousand) out += `${twoDigits(thousand)} Thousand `;
    if (hundred) out += `${ones[hundred]} Hundred `;
    if (rest) out += `${twoDigits(rest)}`;
    return out.trim();
  };

  const base = `Rupees ${toWords(rupees)}`;
  return paisa > 0 ? `${base} and ${twoDigits(paisa)} Paisa Only` : `${base} Only`;
}
