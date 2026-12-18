// Approved Atlas DZ blue design (2026-11-15), shared with the websites.
// Older names (cream, olive, coral, soft) stay as aliases used across the screens.
export const colors = {
  surface: '#f5f7fa',
  cream: '#f5f7fa',
  card: '#ffffff',
  ink: '#171c24',
  muted: '#5b6779',
  primary: '#2957f5',
  olive: '#2957f5',
  primaryDark: '#1e40c8',
  coral: '#2957f5',
  line: '#e3e7ef',
  /** Field outlines: 3:1 against white, as on the websites. */
  border: '#8792a6',
  soft: '#eef2ff',
  danger: '#b42318',
  dangerSoft: '#fdecec',
  success: '#146c2e',
  successSoft: '#e6f4ea',
  warning: '#8a4b00',
  warningSoft: '#fff4e5',
  // Shop redesign (canvas approved 2026-12-12), as on the website: navy header, amber search.
  navy: '#0e1730',
  navySub: '#1b2a52',
  amber: '#ffb020',
  amberInk: '#101522',
  page: '#eef1f6',
} as const;

export const radius = 10;
export const gap = 16;

/** Bottom tab bar tall enough for icon + label, above the phone's gesture/home area. */
export const tabBarStyle = (bottomInset: number) => ({
  backgroundColor: colors.card,
  borderTopColor: colors.line,
  height: 66 + bottomInset,
  paddingTop: 6,
  paddingBottom: 8 + bottomInset,
});
