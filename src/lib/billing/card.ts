export type CardBrand = 'Visa' | 'Mastercard' | 'Amex' | 'Discover' | 'Card';

export interface CardNumberValidationResult {
  valid: boolean;
  brand: CardBrand | null;
  last4: string | null;
  error?: string;
}

export interface CardExpiryValidationResult {
  valid: boolean;
  month: number | null;
  year: number | null;
  error?: string;
}

export interface CardCvcValidationResult {
  valid: boolean;
  error?: string;
}

export function normalizeCardDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function detectCardBrand(digits: string): CardBrand {
  if (digits.startsWith('4')) return 'Visa';
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) {
    return 'Mastercard';
  }
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^(6011|65|64[4-9])/.test(digits)) return 'Discover';
  return 'Card';
}

export function passesLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let doubleDigit = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (doubleDigit) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
}

export function validateTestCardNumber(raw: string): CardNumberValidationResult {
  const digits = normalizeCardDigits(raw);
  if (digits.length < 13 || digits.length > 19) {
    return {
      valid: false,
      brand: null,
      last4: null,
      error: 'Enter a valid 13 to 19 digit card number.',
    };
  }
  if (!passesLuhn(digits)) {
    return {
      valid: false,
      brand: null,
      last4: null,
      error: 'Card number failed validation. Try the 4242 test Visa card.',
    };
  }
  return {
    valid: true,
    brand: detectCardBrand(digits),
    last4: digits.slice(-4),
  };
}

export function parseCardExpiry(
  raw: string,
  referenceDate = new Date(),
): CardExpiryValidationResult {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{2})\s*\/\s*(\d{2}|\d{4})$/);
  if (!match) {
    return {
      valid: false,
      month: null,
      year: null,
      error: 'Enter expiry as MM/YY.',
    };
  }
  const month = Number(match[1]);
  const rawYear = Number(match[2]);
  const year = match[2].length === 2 ? 2000 + rawYear : rawYear;

  if (month < 1 || month > 12) {
    return {
      valid: false,
      month: null,
      year: null,
      error: 'Expiry month must be between 01 and 12.',
    };
  }

  const currentYear = referenceDate.getUTCFullYear();
  const currentMonth = referenceDate.getUTCMonth() + 1;
  if (year < currentYear || (year === currentYear && month < currentMonth)) {
    return {
      valid: false,
      month: null,
      year: null,
      error: 'Card expiry is in the past.',
    };
  }

  return { valid: true, month, year };
}

export function validateCvc(
  raw: string,
  brand: CardBrand | null,
): CardCvcValidationResult {
  const digits = normalizeCardDigits(raw);
  if (!/^\d{3,4}$/.test(digits)) {
    return {
      valid: false,
      error: brand === 'Amex' ? 'Enter a 4-digit security code.' : 'Enter a 3 or 4 digit CVC.',
    };
  }
  return { valid: true };
}

export function formatCardNumberInput(raw: string): string {
  const digits = normalizeCardDigits(raw).slice(0, 19);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

export function formatExpiryInput(raw: string): string {
  const digits = normalizeCardDigits(raw).slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}
