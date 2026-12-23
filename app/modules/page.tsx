'use client';

import { OrderAction } from '@/components/layout/AccessGate';
import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { useCart } from '@/lib/cart';
import { api } from '@/lib/api';
import { ModuleSummaryDTO } from '@/types';
import ModuleCard, { ModuleCardSkeleton } from '@/components/catalog/ModuleCard';

export default function ModulesPage() {
  const [modules, setModules] = useState<ModuleSummaryDTO[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ModuleSummaryDTO[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const requestId = useRef(0);
  const searchTimeout = useRef<NodeJS.Timeout | null>(null);
  const LIMIT = 24;

  useEffect(() => {
    setLoading(true);
    setError(false);
    api.modules.list(page, LIMIT).then(data => {
      setModules(data.data || []);
      setTotal(data.total || 0);
    }).catch(() => setError(true)).finally(() => setLoading(false));
  }, [page]);

  function handleSearch(q: string) {
    const id = ++requestId.current;
    setFailed(false);
    setSearchQuery(q);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    if (!q.trim() || q.trim().length < 2) {
      setSearching(false);
      setSearchResults(null);
      return;
    }
    setSearching(true);
    searchTimeout.current = setTimeout(() => {
      api.modules.search(q.trim()).then(data => {
        if (requestId.current === id) setSearchResults(data);
      }).catch(() => {
        if (requestId.current === id) { setFailed(true); setSearchResults([]); }
      }).finally(() => { if (requestId.current === id) setSearching(false); });
    }, 400);
  }

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('cari');
    if (q) handleSearch(q);
    return () => {
      requestId.current++;
      if (searchTimeout.current) clearTimeout(searchTimeout.current);
    };
  }, []);

  const displayModules = searchResults !== null ? searchResults : modules;
  const totalPages = Math.ceil(total / LIMIT);

  return (
    <div>
      <h1 className="text-3xl font-bold text-[var(--foreground)] mb-2">Semua Modul</h1>
      <p className="text-[var(--text-body)] mb-6">Cari modul dengan kode bahan ajar atau judul buku. Cocokkan edisinya sebelum memesan.</p>
      <p className="mb-5 text-sm text-[var(--text-body)]">
        Belum tahu kode buku? Buka <a className="font-semibold underline underline-offset-2" href="https://www.ut.ac.id/katalog/" target="_blank" rel="noopener noreferrer">Katalog Kurikulum UT</a> dan cari program studi Anda. Lihat kolom <strong>Kode Bahan Ajar</strong>. Kodenya bisa berbeda dari kode mata kuliah.</p>

      {/* Search */}
      <div className="relative mb-8">
        <label htmlFor="module-search" className="sr-only">Cari modul</label>
        <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--text-muted)] pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <input
          id="module-search"
          type="text"
          value={searchQuery}
          onChange={e => handleSearch(e.target.value)}
          placeholder="Cari kode atau nama modul (contoh: ESPA4122 atau Matematika)"
          className="w-full pl-12 pr-4 py-3.5 border border-[var(--border-default)] rounded-[12px] focus:outline-none focus:border-indigo-400 focus:ring-[3px] focus:ring-[var(--ring-focus)] bg-[var(--surface)] shadow-[var(--shadow-xs)] text-[var(--foreground)] placeholder:text-[var(--text-muted)] transition-[border-color,box-shadow] duration-150"
        />
        {searching && (
          <div className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] text-sm">Mencari...</div>
        )}
      </div>

      {failed ? (
        <div className="text-center py-8"><h2>Pencarian gagal</h2><button type="button" className="mt-3 underline" onClick={() => handleSearch(searchQuery)}>Coba lagi</button></div>
      ) : error ? (
        <div className="flex flex-col items-center gap-4 py-20 text-center">
          <p className="text-[var(--text-muted)]">Gagal memuat modul.</p>
          <button
            onClick={() => { setPage(1); setError(false); setLoading(true); api.modules.list(1, LIMIT).then(data => { setModules(data.data || []); setTotal(data.total || 0); }).catch(() => setError(true)).finally(() => setLoading(false)); }}
            className="px-4 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors"
          >
            Coba lagi
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
          {Array.from({ length: 12 }).map((_, i) => <ModuleCardSkeleton key={i} />)}
        </div>
      ) : (
        <>
          {searchResults !== null && (
            <p className="text-sm text-[var(--text-body)] mb-4">
              {searchResults.length} hasil untuk &ldquo;{searchQuery}&rdquo;
            </p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
            {displayModules.map(mod => (
              <ModuleCard key={mod.id} module={mod} />
            ))}
          </div>

          {!searching && displayModules.length === 0 && (
            <div className="flex flex-col items-center gap-3 text-center py-6 max-w-md mx-auto">
              <svg className="w-16 h-16 text-[var(--border)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.25}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <h2 className="text-lg font-semibold text-[var(--foreground)]">
                {searchQuery ? 'Modul tidak ditemukan' : 'Belum ada modul tersedia'}
              </h2>
              <p className="text-sm text-[var(--text-muted)]">
                {searchQuery ? 'Coba kata kunci lain atau cari berdasarkan kode modul' : 'Coba lagi nanti'}
              </p>
              {searchResults !== null && <OrderAction><ManualRequest key={searchQuery} query={searchQuery.trim()} /></OrderAction>}
            </div>
          )}

          {!searching && searchResults !== null && searchResults.length > 0 && (
            <div className="mx-auto my-8 max-w-md text-center">
              <p className="mb-3 text-sm text-[var(--text-body)]">Kode atau edisinya berbeda? Masukkan data buku yang kamu butuhkan.</p>
              <OrderAction><ManualRequest key={searchQuery} query={searchQuery.trim()} /></OrderAction>
            </div>
          )}

          {/* Pagination - only show when not searching */}
          {searchResults === null && totalPages > 1 && (
            <div className="flex justify-center items-center gap-2 mt-8">
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-4 py-2 border border-[var(--border-default)] rounded-lg text-sm font-medium text-[var(--text-body)] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition-[background-color,border-color,color] duration-150"
              >
                Sebelumnya
              </button>
              <span className="px-4 py-2 text-sm text-[var(--text-body)]">
                Halaman {page} dari {totalPages}
              </span>
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-4 py-2 border border-[var(--border-default)] rounded-lg text-sm font-medium text-[var(--text-body)] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200 transition-[background-color,border-color,color] duration-150"
              >
                Selanjutnya
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function ManualRequest({ query }: { query: string }) {
  const { user, isLoading } = useAuth();
  const { manualBooks, saveBooks } = useCart();
  const [open, setOpen] = useState(false);
  const looksLikeCode = /^[A-Za-z]+[0-9]+(?:-[0-9]+)?$/.test(query);
  const [code, setCode] = useState(looksLikeCode && query.length <= 30 ? query.toUpperCase() : '');
  const [name, setName] = useState(!looksLikeCode && query.length <= 255 ? query : '');
  const [added, setAdded] = useState(false);
  const normalized = code.trim().toUpperCase();
  const duplicate = manualBooks.some(book => book.code === normalized);
  const valid = normalized.length > 0 && normalized.length <= 30 && !!name.trim() && !duplicate;
  const field = 'mt-1 w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface)] px-3 py-2.5 text-[var(--foreground)]';
  if (isLoading) return null;
  if (!open) return (
    <button type="button" aria-expanded={false} className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white"
      onClick={() => setOpen(true)}>Modulnya nggak ketemu? Isi data modul di sini</button>
  );
  if (!user) return (
    <Link className="underline" href={'/login?redirect=' + encodeURIComponent('/modules?cari=' + encodeURIComponent(query))}>
      Masuk untuk mengisi data modul
    </Link>
  );
  if (added && duplicate) return (
    <div role="status" className="rounded-xl bg-[var(--surface-sunken)] p-4">
      <p className="font-medium">{normalized} sudah masuk keranjang.</p>
      <Link className="mt-2 inline-block font-semibold underline" href="/cart">Lihat Keranjang</Link>
    </div>
  );
  return (
    <form className="w-full space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface)] p-5 text-left shadow-sm"
      onSubmit={event => {
        event.preventDefault();
        if (!valid) return;
        saveBooks([...manualBooks, { code: normalized, name: name.trim() }]);
        setAdded(true);
      }}>
      <h3 className="font-semibold">Isi data modul</h3>
      <p className="text-sm">Buku ini akan digabung dengan buku lain di keranjang.</p>
      <label className="block text-sm font-medium">Kode modul
        <input required maxLength={30} className={field} placeholder="Contoh EKMA4111" value={code} onChange={e => setCode(e.target.value)} />
      </label>
      <label className="block text-sm font-medium">Nama modul
        <input required maxLength={255} className={field} placeholder="Contoh Pengantar Bisnis" value={name} onChange={e => setName(e.target.value)} />
      </label>
      {duplicate && <p role="alert" className="text-sm">Kode ini sudah ada di <Link className="underline" href="/cart">keranjang</Link>.</p>}
      <p className="text-sm text-[var(--text-body)]">Gunakan kode bahan ajar dari katalog UT. Permintaan masuk ke rekap SALUT setelah kamu klik Pesan Sekarang saat checkout.</p>
      <div className="flex items-center gap-4">
        <button type="submit" disabled={!valid} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">Tambah ke Keranjang</button>
        <button type="button" className="text-sm" onClick={() => setOpen(false)}>Batal</button>
      </div>
    </form>
  );
}
