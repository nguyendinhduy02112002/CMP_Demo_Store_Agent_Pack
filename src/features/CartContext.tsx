import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Product } from '../lib/types';

// Giỏ hàng lưu localStorage (chỉ id + số lượng + bản sao hiển thị). Giá cuối cùng luôn do server tính khi checkout.
export interface CartLine {
  productId: number;
  quantity: number;
  name: string;
  price: number;
  color: string;
  category_id: string;
}

interface CartState {
  lines: CartLine[];
  count: number;
  subtotal: number;
  add(p: Product, qty?: number): void;
  setQty(productId: number, qty: number): void;
  remove(productId: number): void;
  clear(): void;
}

const KEY = 'abc_cart_v1';
export const MAX_QTY = 10;
const Ctx = createContext<CartState | null>(null);

function load(): CartLine[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((l) => Number.isInteger(l.productId) && Number.isInteger(l.quantity)) : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(load);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(lines));
  }, [lines]);

  const value = useMemo<CartState>(() => ({
    lines,
    count: lines.reduce((s, l) => s + l.quantity, 0),
    subtotal: lines.reduce((s, l) => s + l.price * l.quantity, 0),
    add(p, qty = 1) {
      setLines((ls) => {
        const ex = ls.find((l) => l.productId === p.id);
        if (ex) return ls.map((l) => (l.productId === p.id ? { ...l, quantity: Math.min(MAX_QTY, l.quantity + qty) } : l));
        return [...ls, { productId: p.id, quantity: Math.min(MAX_QTY, qty), name: p.name, price: p.price, color: p.color, category_id: p.category_id }];
      });
    },
    setQty(id, qty) {
      setLines((ls) => ls.map((l) => (l.productId === id ? { ...l, quantity: Math.max(1, Math.min(MAX_QTY, qty)) } : l)));
    },
    remove(id) {
      setLines((ls) => ls.filter((l) => l.productId !== id));
    },
    clear() {
      setLines([]);
    },
  }), [lines]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useCart = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCart must be used within CartProvider');
  return c;
};
