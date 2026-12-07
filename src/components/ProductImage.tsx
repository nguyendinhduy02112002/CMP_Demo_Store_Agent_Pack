import { Smartphone, Laptop, Tablet, Headphones, Watch, Cable, Package, type LucideIcon } from 'lucide-react';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  phone: Smartphone, laptop: Laptop, tablet: Tablet, audio: Headphones, watch: Watch, accessory: Cable,
  smartphone: Smartphone, headphones: Headphones, cable: Cable,
};

/** Ảnh placeholder tự tạo (gradient + icon), không phụ thuộc dịch vụ ảnh bên ngoài. */
export function ProductImage({ color, category, label, size = 'md' }: { color: string; category: string; label?: string; size?: 'sm' | 'md' | 'lg' }) {
  const Icon = CATEGORY_ICONS[category] ?? Package;
  const icon = size === 'lg' ? 'h-28 w-28 sm:h-36 sm:w-36' : size === 'sm' ? 'h-8 w-8' : 'h-14 w-14 sm:h-16 sm:w-16';
  return (
    <div
      className="relative flex aspect-square w-full items-center justify-center overflow-hidden"
      style={{ background: `radial-gradient(circle at 30% 20%, ${color}33, transparent 60%), linear-gradient(135deg, ${color}1a, ${color}40)` }}
      role="img"
      aria-label={label ? `Ảnh minh họa ${label}` : 'Ảnh minh họa sản phẩm'}
    >
      <div className="absolute -right-6 -bottom-6 h-24 w-24 rounded-full opacity-20" style={{ background: color }} />
      <Icon className={icon} style={{ color }} strokeWidth={1.4} aria-hidden />
    </div>
  );
}
