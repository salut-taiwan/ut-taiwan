'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';

export function SignedIn({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user ? children : null;
}

export function OrderAction({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  if (user?.role === 'admin' || user?.is_salut_active) return children;
  return <Link href="/salut" className="block rounded-xl bg-indigo-50 px-3 py-3 text-center text-sm font-semibold text-indigo-800 hover:underline">
    Aktifkan SALUT untuk memesan
  </Link>;
}

export default function AccessGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const restricted = /^\/(modules|program|toko|panduan|chat|cart|checkout|sks-payment|packages)(\/|$)/i.test(path);
  useEffect(() => {
    if (restricted && !isLoading && !user) {
      router.replace('/login?redirect=' + encodeURIComponent(path + window.location.search));
    }
  }, [restricted, path, isLoading, user, router]);
  if (restricted && (isLoading || !user)) return <p role="status">Memeriksa akses…</p>;
  if (/^\/checkout\/?$/i.test(path)) return <OrderAction>{children}</OrderAction>;
  return children;
}
