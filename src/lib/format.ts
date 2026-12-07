const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
export const formatVND = (n: number) => vnd.format(n);

export const formatDateTime = (s: string | null | undefined) => {
  if (!s) return '—';
  // SQLite datetime('now') là UTC không kèm 'Z'
  const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(s) ? s : s.replace(' ', 'T') + 'Z');
  return isNaN(d.getTime()) ? s : d.toLocaleString('vi-VN');
};

export const discountPercent = (price: number, original: number | null) =>
  original && original > price ? Math.round(((original - price) / original) * 100) : 0;
