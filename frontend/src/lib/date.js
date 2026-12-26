export const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Formats year, 0-indexed month, and day as YYYY-MM-DD.
 */
export const toISO = (y, m, d) => `${y}-${pad2(m + 1)}-${pad2(d)}`;

/**
 * Parses a YYYY-MM-DD string into { y, m (0-indexed), d }, or null if invalid.
 */
export const parseISO = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
  const [y, m, d] = s.split('-').map(Number);
  return { y, m: m - 1, d };
};

/**
 * Returns today's local date in YYYY-MM-DD format.
 */
export const todayISO = () => {
  const n = new Date();
  return toISO(n.getFullYear(), n.getMonth(), n.getDate());
};

