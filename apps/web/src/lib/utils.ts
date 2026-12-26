import { format, parseISO, isValid } from 'date-fns';

export function formatCurrency(value: number | string | undefined | null): string {
  const n = Number(value);
  if (isNaN(n)) return 'R 0.00';
  return `R ${n.toLocaleString('en-ZA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDate(value: string | Date | undefined | null, fmt = 'dd MMM yyyy'): string {
  if (!value) return '–';
  try {
    const d = typeof value === 'string' ? parseISO(value) : value;
    return isValid(d) ? format(d, fmt) : '–';
  } catch {
    return '–';
  }
}

export function formatDateTime(value: string | Date | undefined | null): string {
  return formatDate(value, 'dd MMM yyyy HH:mm');
}

export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function extractIdDob(idNumber: string): string {
  if (!idNumber || idNumber.length < 6) return '–';
  const yy = idNumber.substring(0, 2);
  const mm = idNumber.substring(2, 4);
  const dd = idNumber.substring(4, 6);
  const year = parseInt(yy) > 30 ? `19${yy}` : `20${yy}`;
  return `${dd}/${mm}/${year}`;
}

export function extractIdGender(idNumber: string): 'Male' | 'Female' | 'Unknown' {
  if (!idNumber || idNumber.length < 10) return 'Unknown';
  return parseInt(idNumber.charAt(6)) >= 5 ? 'Male' : 'Female';
}
