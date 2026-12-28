import type { Currency, Language } from './types';

/** Fixed reference conversion rate: 1 EUR = 4.00 ILS */
export const EUR_TO_ILS = 4.0;

export function eurToDisplay(amountEur: number, currency: Currency): number {
  return currency === 'ILS' ? amountEur * EUR_TO_ILS : amountEur;
}

export function displayToEur(amountDisplay: number, currency: Currency): number {
  return currency === 'ILS' ? amountDisplay / EUR_TO_ILS : amountDisplay;
}

export function currencySymbol(currency: Currency): string {
  return currency === 'ILS' ? '₪' : '€';
}

export function formatMoney(
  amountEur: number,
  currency: Currency,
  compact = false,
  lang: Language = 'he'
): string {
  const value = eurToDisplay(amountEur, currency);
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const sym = currencySymbol(currency);

  if (compact) {
    if (abs >= 1_000_000_000) {
      return `${sign}${sym}${(abs / 1_000_000_000).toFixed(2)}B`;
    }
    if (abs >= 1_000_000) {
      return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 1_000) {
      return `${sign}${sym}${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
    }
  }

  const locale = lang === 'he' ? 'he-IL' : 'en-US';
  return `${sign}${sym}${Math.round(abs).toLocaleString(locale)}`;
}

export function convertSummary(amountEur: number, currency: Currency): string {
  const other: Currency = currency === 'EUR' ? 'ILS' : 'EUR';
  return `${formatMoney(amountEur, currency, true)} (≈ ${formatMoney(amountEur, other, true)})`;
}
