'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/lib/auth';
import { api } from '@/lib/api';
import type { PackageDTO } from '@/types';

export default function AdminPackagesPage() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const [packages, setPackages] = useState<PackageDTO[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<{ linked: number; packages: number } | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'admin')) router.push('/');
  }, [user, isLoading, router]);

  useEffect(() => {
    if (user?.role !== 'admin') return;
    api.packages.list({ limit: '200' })
      .then(data => { setPackages(data.rows); setTotal(data.total); })
      .finally(() => setLoading(false));
  }, [user]);

  async function handleSync() {
    setSyncing(true);
    setSyncResult(null);
    setSyncError(null);
    try {
      const result = await api.packages.sync();
      setSyncResult(result);
      // Reload package list
      const data = await api.packages.list({ limit: '200' });
      setPackages(data.rows);
      setTotal(data.total);
    } catch (e: unknown) {
      setSyncError(e instanceof Error ? e.message : 'Gagal sinkronisasi');
    } finally {
      setSyncing(false);
    }
  }

  if (isLoading) return <div className="text-center py-16 text-[var(--text-muted)]">Memuat...</div>;
  if (!user || user.role !== 'admin') return null;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <Link href="/admin" className="text-sm text-indigo-600 hover:underline">&larr; Admin</Link>
          <h1 className="text-2xl font-bold text-[var(--foreground)] mt-1">Manajemen Paket</h1>
        </div>
        <button
          onClick={handleSync}
          disabled={syncing}
          className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {syncing ? 'Menyinkronkan...' : 'Sinkronisasi Paket'}
        </button>
      </div>

      {syncResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 mb-4 text-sm text-emerald-700">
          Sinkronisasi selesai: {syncResult.linked} modul ditautkan ke {syncResult.packages} paket.
        </div>
      )}
      {syncError && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-4 text-sm text-red-700">
          {syncError}
        </div>
      )}

      <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 mb-6 text-sm text-indigo-700">
        Paket dibuat manual oleh admin. Gunakan tombol &ldquo;Sinkronisasi Paket&rdquo; untuk menautkan modul ke paket
        berdasarkan data mata kuliah dan modul terkini di database.
      </div>

      {!loading && total > packages.length && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-sm text-amber-800">
          Menampilkan {packages.length} dari {total} paket. Daftar melebihi batas tampilan - tambahkan pagination jika perlu melihat sisanya.
        </div>
      )}

      {loading ? (
        <div className="text-center py-12 text-[var(--text-muted)]">Memuat...</div>
      ) : packages.length === 0 ? (
        <div className="text-center py-12 text-[var(--text-muted)]">Belum ada paket. Buat paket pertama via SQL atau Supabase dashboard.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {packages.map(pkg => (
            <div key={pkg.id} className="bg-[var(--surface)] rounded-xl border border-[var(--border)] shadow-sm p-5 hover:shadow-md transition-shadow">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-[var(--text-body)] font-medium">Semester {pkg.semester}</span>
                <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                  pkg.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-[var(--surface-sunken)] text-[var(--text-muted)]'
                }`}>
                  {pkg.is_active ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              <h3 className="font-semibold text-[var(--foreground)] mb-1">{pkg.name}</h3>
              {pkg.programs && <p className="text-xs text-[var(--text-body)] mb-3">{pkg.programs.name}</p>}
              <p className="text-sm font-bold text-indigo-700">Billing sesuai konfirmasi pusat</p>
              <p className="text-xs text-[var(--text-muted)]">{(pkg.package_modules || []).length} modul</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
