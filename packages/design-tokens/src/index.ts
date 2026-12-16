/** Typed access to FixiT design tokens for JS consumers (charts, maps, Flutter parity docs). */
export const brand = {
  deepBlue: '#0A2A6B',
  brightBlue: '#2563EB',
  accent: '#F59E0B',
  navy: '#0F172A',
  white: '#FFFFFF',
  lightGrey: '#F9FAFB',
} as const;

export const statusColors = {
  success: '#16A34A',
  warning: '#F59E0B',
  danger: '#DC2626',
  info: '#2563EB',
  neutral: '#6B7280',
} as const;

/** Categorical palette for charts: ordered for max separation, all >= 3:1 on white. */
export const chartPalette = ['#0A2A6B', '#2563EB', '#F59E0B', '#0E7490', '#6D28D9', '#16A34A', '#C2410C'] as const;

export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 } as const;

export const motion = { fast: 120, base: 180, slow: 280 } as const;

export const fonts = {
  display: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
  body: '"Inter", system-ui, sans-serif',
  googleFontsHref:
    'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap',
} as const;
