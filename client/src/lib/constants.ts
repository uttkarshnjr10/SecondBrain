import type { EssLabel, GuardianVerdict, CheckSeverity } from '@/types';

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001/api/v1';
export const WS_URL = import.meta.env.VITE_WS_URL ?? 'http://localhost:3001';

export const ESS_COLORS: Record<EssLabel, string> = {
  PEAK:    '#22c55e',
  GOOD:    '#84cc16',
  CAUTION: '#f59e0b',
  DANGER:  '#ef4444',
  CRISIS:  '#991b1b',
};

export const ESS_LABELS: Record<EssLabel, string> = {
  PEAK:    'Peak Performance',
  GOOD:    'Good',
  CAUTION: 'Caution',
  DANGER:  'Danger',
  CRISIS:  'Crisis',
};

export const ESS_RANGES: Array<{ label: EssLabel; min: number; max: number }> = [
  { label: 'CRISIS',  min: 0,  max: 34 },
  { label: 'DANGER',  min: 35, max: 49 },
  { label: 'CAUTION', min: 50, max: 64 },
  { label: 'GOOD',    min: 65, max: 79 },
  { label: 'PEAK',    min: 80, max: 100 },
];

export const VERDICT_CONFIG: Record<GuardianVerdict, { color: string; bg: string; icon: string; label: string }> = {
  GO:    { color: '#22c55e', bg: 'rgba(34,197,94,0.1)',  icon: '✅', label: 'Safe to trade' },
  WARN:  { color: '#f59e0b', bg: 'rgba(245,158,11,0.1)', icon: '⚠️', label: 'Proceed with caution' },
  BLOCK: { color: '#ef4444', bg: 'rgba(239,68,68,0.1)',  icon: '🛑', label: 'Do NOT place this trade' },
};

export const SEVERITY_COLORS: Record<CheckSeverity, string> = {
  info:    '#3b82f6',
  warning: '#f59e0b',
  block:   '#ef4444',
};

export const SETUP_TYPES = ['breakout', 'breakdown', 'reversal', 'continuation', 'range'] as const;

export const DIRECTION_OPTIONS = ['long', 'short'] as const;

export const NAV_ITEMS = [
  { label: 'Dashboard',  path: '/',           icon: 'LayoutDashboard' },
  { label: 'Guardian',   path: '/guardian',    icon: 'Shield' },
  { label: 'Trades',     path: '/trades',      icon: 'ArrowLeftRight' },
  { label: 'Strategies', path: '/strategies',  icon: 'Brain' },
  { label: 'ESS',        path: '/ess',         icon: 'Activity' },
  { label: 'Patterns',   path: '/patterns',    icon: 'TrendingDown' },
  { label: 'Backtester', path: '/backtester',  icon: 'FlaskConical' },
  { label: 'Coaching',   path: '/coaching',    icon: 'MessageCircle' },
  { label: 'Teams',      path: '/teams',       icon: 'Users' },
  { label: 'Settings',   path: '/settings',    icon: 'Settings' },
] as const;
