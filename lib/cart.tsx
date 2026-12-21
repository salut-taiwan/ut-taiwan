'use client';
import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';

type ManualBook = { code: string; name: string };

interface CartContextValue {
  manualBooks: ManualBook[];
  saveBooks: (books: ManualBook[]) => void;
  cartCount: number;
  incrementCart: (by?: number) => void;
  syncCartCount: (count: number) => void;
  refreshCart: () => Promise<void>;
}

const CartContext = createContext<CartContextValue>({
  manualBooks: [],
  saveBooks: () => {},
  cartCount: 0,
  incrementCart: () => {},
  syncCartCount: () => {},
  refreshCart: async () => {},
});

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [cartCount, setCartCount] = useState(0);

  const key = user?.id ? 'salut:manual-books:' + user.id : '';
  const [draft, setDraft] = useState<{ key: string; books: ManualBook[] }>({ key: '', books: [] });
  const manualBooks = key && draft.key === key ? draft.books : [];

  useEffect(() => {
    if (!key) return;
    let books: ManualBook[] = [];
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || '[]');
      if (Array.isArray(saved)) books = saved.filter(b =>
        typeof b?.code === 'string' && b.code.trim() && typeof b.name === 'string' && b.name.trim());
    } catch { /* Storage may be unavailable in private browsing. */ }
    setDraft({ key, books });
  }, [key]);

  const saveBooks = useCallback((books: ManualBook[]) => {
    if (!key) return;
    setDraft({ key, books });
    try {
      if (books.length) sessionStorage.setItem(key, JSON.stringify(books));
      else sessionStorage.removeItem(key);
    } catch { /* Keep the in-memory cart usable. */ }
  }, [key]);

  const refreshCart = useCallback(async () => {
    if (!user) { setCartCount(0); return; }
    const cart = await api.cart.get().catch(() => null);
    setCartCount(cart?.itemCount || 0);
  }, [user]);

  const incrementCart = useCallback((by = 1) => {
    setCartCount(prev => prev + by);
  }, []);

  const syncCartCount = useCallback((count: number) => {
    setCartCount(count);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (user ? api.cart.get().catch(() => null) : Promise.resolve(null)).then((cart) => {
      if (!cancelled) setCartCount(cart?.itemCount || 0);
    });
    return () => { cancelled = true; };
  }, [user]);

  return (
    <CartContext.Provider value={{ manualBooks, saveBooks, cartCount: cartCount + manualBooks.length, incrementCart, syncCartCount, refreshCart }}>
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
