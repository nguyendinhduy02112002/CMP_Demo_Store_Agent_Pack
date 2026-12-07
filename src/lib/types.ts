export interface Product {
  id: number;
  sku: string;
  name: string;
  category_id: string;
  category_name: string;
  brand: string;
  price: number;
  original_price: number | null;
  description: string;
  specs: string[];
  rating: number;
  stock: number;
  featured: boolean;
  color: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  product_count: number;
}

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string;
  role: 'customer' | 'admin';
  created_at: string;
}

export interface OrderItem {
  product_id: number;
  product_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface Order {
  id: number;
  code: string;
  recipient_name?: string;
  address?: string;
  subtotal: number;
  shipping_fee: number;
  total: number;
  status: string;
  created_at?: string;
  items: OrderItem[];
}
