'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, ApiResponseError, type BankOption, type RegistrationConfig } from '@/lib/api';
import type { ProgramDTO } from '@/types';
import Input from '@/components/ui/Input';
import { normalizeTaiwanPhone, normalizeAlmamaterSize } from '@/lib/registration';
import { SALUT_ADMIN_WHATSAPP_URL } from '@/lib/salutContacts';

const selectClass = "w-full border border-[var(--border-default)] rounded-[10px] px-3.5 py-2.5 text-sm text-[var(--foreground)] bg-[var(--surface)] placeholder:text-[var(--text-muted)] transition-[border-color,box-shadow] duration-150 focus:outline-none focus:border-indigo-400 focus:ring-[3px] focus:ring-[var(--ring-focus)]";

function SectionBox({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-[var(--surface-sunken)] border border-[var(--border-subtle)] p-5">
      <p className="text-sm font-semibold text-[var(--foreground)] mb-4">{title}</p>
      {children}
    </div>
  );
}

export default function RegisterPage() {
  const [form, setForm] = useState({
    email: '', password: '', confirmPassword: '', name: '', nim: '', phone: '', phone_taiwan: '', almamater_size: '',
    birth_place: '', birth_date: '',
    program_id: '', current_semester: '',
    address_zh_city: '', address_zh_district: '', address_zh_road: '',
    address_zh_number: '', address_zh_floor: '', postal_code: '',
    bank_ntd_code: '', bank_ntd_account: '',
    bank_idr_name: '', bank_idr_account: '',
  });
  const [programs, setPrograms] = useState<ProgramDTO[] | null>(null);
  const [ntdBanks, setNtdBanks] = useState<BankOption[] | null>(null);
  const [idrBanks, setIdrBanks] = useState<BankOption[] | null>(null);
  const [error, setError] = useState('');
  const [accountExists, setAccountExists] = useState(false);
  const [postalCodeError, setPostalCodeError] = useState('');
  const postalCodeInput = useRef<HTMLInputElement>(null);
  const [success, setSuccess] = useState<'registered' | 'recovered' | null>(null);
  const [loading, setLoading] = useState(false);
  const [registrationConfig, setRegistrationConfig] = useState<RegistrationConfig | null>(null);
  const [formLoading, setFormLoading] = useState(true);
  const [registrationReference, setRegistrationReference] = useState('');

  const formReady = Boolean(registrationConfig && programs?.length && (ntdBanks?.length || idrBanks?.length));

  async function loadRegistrationForm() {
    setFormLoading(true);
    const [config, programs, ntd, idr] = await Promise.allSettled([
      api.config.getRegistration(),
      api.catalog.getPrograms(),
      api.config.getBanks('NTD'),
      api.config.getBanks('IDR'),
    ]);
    const fields = config.status === 'fulfilled' ? config.value : null;
    setRegistrationReference(config.status === 'rejected' && config.reason instanceof ApiResponseError ? config.reason.reference ?? '' : '');
    setRegistrationConfig(fields?.profile_fields_version === 1 && fields.required_fields?.includes('phone_taiwan')
      && fields.required_fields?.includes('almamater_size') ? fields : null);
    setPrograms(programs.status === 'fulfilled' ? programs.value : null);
    setNtdBanks(ntd.status === 'fulfilled' ? ntd.value?.banks : null);
    setIdrBanks(idr.status === 'fulfilled' ? idr.value?.banks : null);
    setFormLoading(false);
  }

  useEffect(() => {
    void loadRegistrationForm();
  }, []);

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    if (e.target.name === 'postal_code') setPostalCodeError('');
    setForm(f => ({ ...f, [e.target.name]: e.target.value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading || formLoading || !formReady) return;
    setError('');
    setAccountExists(false);
    setPostalCodeError('');
    if (form.password !== form.confirmPassword) {
      setError('Konfirmasi password belum sesuai. Silakan periksa kembali.');
      return;
    }
    const phoneTaiwan = normalizeTaiwanPhone(form.phone_taiwan);
    if (!phoneTaiwan) {
      setError('Masukkan nomor seluler Taiwan dengan format 09xxxxxxxx atau +8869xxxxxxxx.');
      return;
    }
    const almamaterSize = normalizeAlmamaterSize(form.almamater_size);
    if (!almamaterSize) {
      setError('Ukuran almamater wajib diisi, maksimal 30 karakter.');
      return;
    }
    const postalCode = form.postal_code.trim();
    if (!postalCode || postalCode.length > 10) {
      setPostalCodeError('Isi kode pos saja, tanpa alamat, maksimal 10 karakter.');
      postalCodeInput.current?.focus();
      return;
    }
    const bankNtdAccount = ntdBanks?.length ? form.bank_ntd_account.trim() : '';
    const bankIdrAccount = idrBanks?.length ? form.bank_idr_account.trim() : '';
    const bankNtdCode = ntdBanks?.find(bank => bank.code === form.bank_ntd_code)?.code;
    const bankIdrName = idrBanks?.find(bank => bank.code === form.bank_idr_name)?.code;
    if ((!bankNtdCode || !bankNtdAccount) && (!bankIdrName || !bankIdrAccount)) {
      setError('Pilih bank dan isi nomor rekening untuk minimal satu rekening, NTD atau IDR.');
      return;
    }
    if (Boolean(bankNtdCode) !== Boolean(bankNtdAccount) || Boolean(bankIdrName) !== Boolean(bankIdrAccount)) {
      setError('Lengkapi bank dan nomor rekening yang sudah Anda isi, atau kosongkan keduanya.');
      return;
    }
    setLoading(true);
    try {
      const result = await api.auth.register({
        email: form.email,
        password: form.password,
        name: form.name,
        nim: form.nim,
        phone: form.phone,
        phone_taiwan: phoneTaiwan,
        almamater_size: almamaterSize,
        profile_fields_version: 1,
        birth_place: form.birth_place,
        birth_date: form.birth_date,
        program_id: form.program_id,
        current_semester: Number(form.current_semester),
        address_zh_city: form.address_zh_city,
        address_zh_district: form.address_zh_district,
        address_zh_road: form.address_zh_road,
        address_zh_number: form.address_zh_number,
        address_zh_floor: form.address_zh_floor || undefined,
        postal_code: postalCode,
        bank_ntd_code: bankNtdCode,
        bank_ntd_account: bankNtdAccount || undefined,
        bank_idr_name: bankIdrName,
        bank_idr_account: bankIdrAccount || undefined,
      });
      setSuccess(result?.recovered ? 'recovered' : 'registered');
    } catch (err: unknown) {
      setAccountExists(err instanceof ApiResponseError && err.code === 'ACCOUNT_ALREADY_REGISTERED');
      setError(err instanceof Error && !(err instanceof TypeError)
        ? err.message
        : 'Status pendaftaran belum dapat dipastikan. Periksa koneksi dan email verifikasi sebelum mencoba lagi.');
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-[var(--background)]">
        <div className="max-w-md text-center p-8">
          <div className="w-24 h-24 bg-gradient-to-br from-indigo-100 to-indigo-50 rounded-full flex items-center justify-center mx-auto mb-6 shadow-[var(--shadow-sm)]">
            <svg className="w-12 h-12 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-[var(--foreground)] mb-2">
            {success === 'recovered' ? 'Akun berhasil dipulihkan' : 'Cek Email Anda'}
          </h2>
          <p className="text-[var(--text-body)] mb-6">
            {success === 'recovered'
              ? 'Silakan masuk menggunakan email atau NIM dan kata sandi Anda.'
              : <>Link verifikasi telah dikirim ke <strong>{form.email}</strong>. Silakan klik link tersebut untuk mengaktifkan akun Anda.</>}
          </p>
          <Link href="/login" className="text-indigo-600 hover:text-indigo-700 text-sm font-medium transition-colors">Kembali ke Halaman Masuk</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] flex">
      {/* Left decorative panel */}
      <div className="hidden lg:flex lg:w-2/5 relative overflow-hidden bg-[var(--primary)] flex-col items-center justify-center p-12 text-white">
        <div className="absolute -top-20 -right-20 w-80 h-80 bg-white/[0.03] rounded-full pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-indigo-800/30 rounded-full pointer-events-none" />
        <div className="relative max-w-sm text-center">
          <span className="text-4xl font-bold block mb-2 tracking-tight">Bersama SALUT Taiwan</span>
          <span className="text-indigo-200/80 text-sm block mb-8">Sentra Layanan UT Taiwan</span>
          <p className="text-indigo-100/90 text-lg leading-relaxed">
            Setiap perjalanan studi dimulai dari satu langkah. Buat akun untuk terhubung dengan informasi akademik, pendampingan perkuliahan, dan layanan mahasiswa Universitas Terbuka di Taiwan.
          </p>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex-1 flex items-start justify-center p-6 lg:p-12 overflow-y-auto bg-[var(--background)]">
        <div className="w-full max-w-md py-8">
          <div className="bg-[var(--surface)] rounded-3xl border border-[var(--border-subtle)] shadow-[var(--shadow-xl)] p-8">
            <h1 className="text-2xl font-bold text-[var(--foreground)] mb-2">Daftar Akun</h1>
            <p className="text-sm text-[var(--text-body)] mb-4">Mulai perjalanan studi yang lebih terarah bersama SALUT Taiwan. Lengkapi data Anda agar tim kami dapat membantu kebutuhan layanan dan pengiriman almamater.</p>
            <p className="text-sm text-[var(--text-body)] mb-6">
              Sudah punya akun? <Link href="/login" className="text-indigo-600 hover:text-indigo-700 font-medium transition-colors">Masuk</Link>
            </p>

            {!formLoading && (!formReady || !ntdBanks?.length || !idrBanks?.length) && (
              <div role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                {!registrationConfig && <p>Pendaftaran sedang diperbarui. Silakan coba lagi atau hubungi admin SALUT Taiwan.</p>}
                {registrationReference && <p>Kode laporan untuk admin: <strong>{registrationReference}</strong></p>}
                {!programs?.length && <p>Daftar program studi belum dapat dimuat.</p>}
                {!ntdBanks?.length && <p>Daftar bank Taiwan belum dapat dimuat.</p>}
                {!idrBanks?.length && <p>Daftar bank Indonesia belum dapat dimuat.</p>}
                <button type="button" onClick={() => void loadRegistrationForm()} className="mt-2 block font-semibold underline">Coba lagi</button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <Input label="Nama Lengkap *" name="name" value={form.name} onChange={handleChange} required placeholder="Nama lengkap sesuai KTP" />
              <Input label="Email *" name="email" type="email" value={form.email} onChange={handleChange} required placeholder="email@example.com" />
              <Input label="NIM *" name="nim" maxLength={20} value={form.nim} onChange={handleChange} required placeholder="Nomor Induk Mahasiswa UT" />
              <Input
                label="Nomor WhatsApp Aktif *"
                name="phone"
                type="tel"
                value={form.phone}
                onChange={handleChange}
                required
                placeholder="+886 xxx xxx xxx"
                hint="Gunakan nomor yang aktif di WhatsApp, misalnya dengan kode +62 atau +886."
              />
              <Input
                label="Nomor Taiwan Aktif *"
                name="phone_taiwan"
                type="tel"
                autoComplete="tel-national"
                maxLength={32}
                value={form.phone_taiwan}
                onChange={handleChange}
                required
                placeholder="Contoh: 0912 345 678"
                hint="Gunakan nomor seluler Taiwan yang dapat dihubungi. Boleh sama dengan nomor WhatsApp."
              />
              <Input
                label="Ukuran Almamater *"
                name="almamater_size"
                value={form.almamater_size}
                onChange={handleChange}
                required
                maxLength={30}
                placeholder="Contoh: M, L, XL, atau 2XL"
                hint="Tulis ukuran yang Anda gunakan. Tim SALUT dapat mengonfirmasinya saat pengadaan almamater."
              />
              <Input label="Password *" name="password" type="password" minLength={6} value={form.password} onChange={handleChange} required placeholder="Minimal 6 karakter" />
              <Input label="Konfirmasi Password *" name="confirmPassword" type="password" value={form.confirmPassword} onChange={handleChange} required placeholder="Ulangi password" />

              {/* Data Kelahiran */}
              <SectionBox title="Data Kelahiran *">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input label="Tempat Lahir *" name="birth_place" value={form.birth_place} onChange={handleChange} required placeholder="Kota/kabupaten tempat lahir" />
                  <Input label="Tanggal Lahir *" name="birth_date" type="date" value={form.birth_date} onChange={handleChange} required />
                </div>
              </SectionBox>

              {/* Program Studi */}
              <SectionBox title="Program Studi *">
                <div className="space-y-3">
                  <div>
                    <label htmlFor="register-program" className="block text-sm font-medium text-[var(--foreground)] mb-1.5">Jurusan *</label>
                    <select id="register-program" name="program_id" disabled={formLoading || !programs?.length} value={form.program_id} onChange={handleChange} required className={selectClass}>
                      <option value="">Pilih Program Studi</option>
                      {programs?.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="register-semester" className="block text-sm font-medium text-[var(--foreground)] mb-1.5">Semester Saat Ini *</label>
                    <select id="register-semester" name="current_semester" value={form.current_semester} onChange={handleChange} required className={selectClass}>
                      <option value="">Pilih semester</option>
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => (
                        <option key={n} value={n}>Semester {n}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </SectionBox>

              {/* Alamat Mandarin */}
              <SectionBox title="Alamat Rumah (中文地址) *">
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <Input label="縣市 *" name="address_zh_city" value={form.address_zh_city} onChange={handleChange} required placeholder="台北市" />
                    <Input label="區 *" name="address_zh_district" value={form.address_zh_district} onChange={handleChange} required placeholder="信義區" />
                  </div>
                  <Input label="路/街 *" name="address_zh_road" value={form.address_zh_road} onChange={handleChange} required placeholder="信義路五段" />
                  <div className="grid grid-cols-2 gap-3">
                    <Input label="號 *" name="address_zh_number" value={form.address_zh_number} onChange={handleChange} required placeholder="7號" />
                    <Input label="樓/室 (選填)" name="address_zh_floor" value={form.address_zh_floor} onChange={handleChange} placeholder="3樓" />
                  </div>
                  <Input
                    ref={postalCodeInput}
                    label="Kode pos (郵遞區號) *"
                    name="postal_code"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    value={form.postal_code}
                    onChange={handleChange}
                    error={postalCodeError}
                    hint="Isi kode pos saja. Contoh: 106 atau 106017."
                    required
                    placeholder="106"
                  />
                </div>
              </SectionBox>

              {/* Bank section */}
              <div className="pt-2">
                <div className="mb-3">
                  <span className="text-sm font-semibold text-[var(--foreground)]">Rekening Bank *</span>
                  <p className="text-xs text-[var(--text-body)] mt-0.5">Wajib isi minimal satu rekening (NTD atau IDR)</p>
                </div>
                <div className="space-y-3">
                  <SectionBox title="Rekening NTD (Taiwan)">
                    <div className="space-y-3">
                      <div>
                        <label htmlFor="register-bank-ntd" className="block text-sm font-medium text-[var(--foreground)] mb-1.5">Bank</label>
                        <select id="register-bank-ntd" name="bank_ntd_code" disabled={formLoading || !ntdBanks?.length} value={form.bank_ntd_code} onChange={handleChange} className={selectClass}>
                          <option value="">Pilih Bank NTD</option>
                          {ntdBanks?.map(b => (
                            <option key={b.code} value={b.code}>{b.display_label}</option>
                          ))}
                        </select>
                      </div>
                      <Input id="register-account-ntd" label="Nomor Rekening" name="bank_ntd_account" disabled={formLoading || !ntdBanks?.length} value={form.bank_ntd_account} onChange={handleChange} placeholder="Nomor rekening NTD" />
                    </div>
                  </SectionBox>

                  <SectionBox title="Rekening IDR (Indonesia)">
                    <div className="space-y-3">
                      <div>
                        <label htmlFor="register-bank-idr" className="block text-sm font-medium text-[var(--foreground)] mb-1.5">Bank</label>
                        <select id="register-bank-idr" name="bank_idr_name" disabled={formLoading || !idrBanks?.length} value={form.bank_idr_name} onChange={handleChange} className={selectClass}>
                          <option value="">Pilih Bank IDR</option>
                          {idrBanks?.map(b => (
                            <option key={b.code} value={b.code}>{b.display_label}</option>
                          ))}
                        </select>
                      </div>
                      <Input id="register-account-idr" label="Nomor Rekening" name="bank_idr_account" disabled={formLoading || !idrBanks?.length} value={form.bank_idr_account} onChange={handleChange} placeholder="Nomor rekening IDR" />
                    </div>
                  </SectionBox>
                </div>
              </div>

              {error && (
                <div role="alert" className="bg-red-50 border border-red-200 text-red-600 text-sm rounded-xl px-4 py-3">
                  {error}
                  {accountExists && (
                    <Link href="/login" className="mt-2 block font-semibold underline">Buka halaman masuk</Link>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || formLoading || !formReady}
                className="w-full inline-flex items-center justify-center gap-2 bg-indigo-600 text-white py-3 rounded-xl font-semibold hover:bg-indigo-700 hover:-translate-y-px disabled:opacity-50 transition-[background-color,transform,box-shadow] duration-150 shadow-[var(--shadow-btn-primary)] hover:shadow-[var(--shadow-md)]"
              >
                {formLoading ? 'Memeriksa formulir...' : loading ? <><span className="border-2 border-white border-t-transparent rounded-full animate-spin w-4 h-4" /> Mendaftar...</> : 'Daftar Sekarang'}
              </button>
              <p className="text-sm text-[var(--text-body)]">
                Ada kendala pendaftaran?{" "}
                <a href={SALUT_ADMIN_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-indigo-600 hover:underline">
                  Hubungi Kak Okta via WhatsApp
                </a>
              </p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
