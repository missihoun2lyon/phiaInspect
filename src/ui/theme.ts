/** Palette tirée du logo PHIATEC (bleu #1C1894, orange #F4601C), reprise du prototype. */
import type { SeverityId, SlotState } from '../domain/types';

export const colors = {
  navy900: '#17147A',
  navy800: '#1C1894',
  navy700: '#2A27A8',
  blue600: '#3836C2',
  sky300: '#B4B3EE',
  sky100: '#EAEAFB',
  sky50: '#F5F5FD',
  brand: '#F4601C',
  paper: '#F5F5FA',
  white: '#FFFFFF',
  ink: '#15143A',
  muted: '#5A5B79',
  line: '#DADBEA',
  lineSoft: '#EAEBF4',
  green: '#1B8A57',
  greenBg: '#E3F4EB',
  orange: '#D98A06',
  orangeBg: '#FDF3DC',
  red: '#C62828',
  redBg: '#FBE6E6',
  aq: '#5E6E86',
  aqBg: '#E9EDF3',
  inc: '#7A5AA8',
  incBg: '#EFE9F8',
} as const;

export const severityColors: Record<SeverityId, { fg: string; bg: string; solid: string }> = {
  vert: { fg: colors.green, bg: colors.greenBg, solid: colors.green },
  orange: { fg: '#A85B00', bg: colors.orangeBg, solid: colors.orange },
  rouge: { fg: colors.red, bg: colors.redBg, solid: colors.red },
  aq: { fg: colors.aq, bg: colors.aqBg, solid: '#9AA8BC' },
};

export const slotColors: Record<SlotState, { bg: string; fg: string }> = {
  none: { bg: '#F3F6FA', fg: '#A6B3C5' },
  ok: { bg: colors.greenBg, fg: colors.green },
  ano: { bg: colors.white, fg: colors.ink },
  inc: { bg: colors.incBg, fg: colors.inc },
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { card: 14, control: 10, chip: 999 } as const;
/** Cible tactile minimale : l'application s'utilise avec des gants, debout dans une allée */
export const TAP = 48;

export const font = {
  title: { fontSize: 22, fontWeight: '700' as const, color: colors.ink },
  h2: { fontSize: 17, fontWeight: '700' as const, color: colors.ink },
  h3: { fontSize: 14, fontWeight: '700' as const, color: colors.navy800 },
  body: { fontSize: 15, color: colors.ink },
  small: { fontSize: 13, color: colors.muted },
};
