import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatINR(paise: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(paise / 100);
}

export function formatPnl(paise: number): { text: string; isProfit: boolean } {
  const formatted = formatINR(Math.abs(paise));
  return {
    text: paise >= 0 ? `+${formatted}` : `-${formatted}`,
    isProfit: paise >= 0,
  };
}

export function rupToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRup(paise: number): number {
  return paise / 100;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatDateTime(iso: string): string {
  return `${formatDate(iso)}, ${formatTime(iso)}`;
}

export function getTokenExpiry(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload.exp * 1000;
  } catch {
    return 0;
  }
}

export function getInitials(email: string): string {
  return email.slice(0, 2).toUpperCase();
}

export function percentDisplay(value: number, decimals = 1): string {
  return `${(value * 100).toFixed(decimals)}%`;
}
