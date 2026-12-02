'use client';

import { useState } from 'react';
import {
  Leaf,
  Mail,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  Building2,
  HardHat,
  Truck,
  ShoppingBag,
  Shield,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { DUMMY_ACCOUNTS, authenticateDummyAccount } from '@/data/dummyAccounts';
import type { DemoAccount, UserRoleId } from '@/types/ecoroute';

interface LoginPageProps {
  onLogin: (account: DemoAccount) => void;
}

const ROLE_STYLES: Record<
  UserRoleId,
  {
    badge: string;
    iconBg: string;
    icon: typeof Building2;
    shortLabel: string;
  }
> = {
  command: {
    badge: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    iconBg: 'bg-[#065f46] text-white',
    icon: Building2,
    shortLabel: 'Command Center',
  },
  petugas: {
    badge: 'bg-teal-100 text-teal-900 border-teal-200',
    iconBg: 'bg-[#0f766e] text-white',
    icon: HardHat,
    shortLabel: 'Petugas Lapangan',
  },
  driver: {
    badge: 'bg-blue-100 text-blue-900 border-blue-200',
    iconBg: 'bg-[#1e3a8a] text-white',
    icon: Truck,
    shortLabel: 'Armada & Pengemudi',
  },
  industri: {
    badge: 'bg-amber-100 text-amber-900 border-amber-200',
    iconBg: 'bg-[#92400e] text-white',
    icon: ShoppingBag,
    shortLabel: 'Industri / UMKM',
  },
  auditor: {
    badge: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    iconBg: 'bg-[#3730a3] text-white',
    icon: Shield,
    shortLabel: 'Auditor Lingkungan',
  },
};

const ROLE_FILTERS: { id: 'all' | UserRoleId; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: 'command', label: 'Command' },
  { id: 'petugas', label: 'Petugas' },
  { id: 'driver', label: 'Armada' },
  { id: 'industri', label: 'UMKM / Industri' },
  { id: 'auditor', label: 'Auditor' },
];

export default function LoginPage({ onLogin }: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRoleId>('all');
  const [filledAccountId, setFilledAccountId] = useState<string | null>(null);

  const filteredAccounts =
    roleFilter === 'all'
      ? DUMMY_ACCOUNTS
      : DUMMY_ACCOUNTS.filter((acc) => acc.role === roleFilter);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const matched = authenticateDummyAccount(email, password);
    if (!matched) {
      setError(
        'Email atau kata sandi tidak cocok. Periksa kembali atau pilih salah satu akun demo di sebelah kanan.'
      );
      return;
    }

    onLogin(matched);
  };

  const handleFillAccount = (account: DemoAccount) => {
    setEmail(account.email);
    setPassword(account.password);
    setFilledAccountId(account.id);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#f6f7f5] flex flex-col">
      {/* Top Civic Header */}
      <header className="bg-[#065f46] text-white shadow-sm">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/15">
              <Leaf className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight leading-tight">
                EcoRoute SBY
              </h1>
              <p className="text-[11px] sm:text-xs text-emerald-100">
                Sistem Pengelolaan Sampah Sirkular &amp; Eco-Routing Surabaya
              </p>
            </div>
          </div>
          <span className="hidden sm:inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold text-emerald-50">
            Portal Login Berbasis Peran
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* Left 5 cols: Login Form */}
          <section
            aria-labelledby="login-heading"
            className="lg:col-span-5 rounded-2xl border border-[#d6ddd8] bg-white p-6 sm:p-7 shadow-sm"
          >
            <div className="mb-5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-[#065f46] ring-1 ring-emerald-200">
                <Lock className="h-3 w-3" />
                Akses Terautentikasi
              </span>
              <h2
                id="login-heading"
                className="mt-3 text-xl font-bold text-slate-900 tracking-tight"
              >
                Masuk ke Akun Anda
              </h2>
              <p className="mt-1 text-xs sm:text-sm text-slate-600 leading-relaxed">
                Setiap pengguna dan peran (Command Center, Petugas Lapangan, Armada, UMKM/Industri, Auditor) memiliki tampilan kerja yang berbeda sesuai akun login.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Email Pengguna
                </label>
                <div className="relative">
                  <Mail
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="login-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setFilledAccountId(null);
                    }}
                    placeholder="mis. petugas.keputih@ecoroute.sby.id"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0f766e] focus:outline-none focus:ring-2 focus:ring-[#0f766e]/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <Lock
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setFilledAccountId(null);
                    }}
                    placeholder="Masukkan kata sandi"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0f766e] focus:outline-none focus:ring-2 focus:ring-[#0f766e]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#065f46] px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#047857] focus:outline-none"
              >
                <LogIn className="h-4 w-4" />
                <span>Masuk ke Sistem</span>
              </button>
            </form>

            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-[11px] text-slate-600 leading-relaxed">
              <p className="font-bold text-slate-800">Mode Pengujian Akun Dummy</p>
              <p className="mt-0.5">
                Klik <strong>Pakai Akun</strong> pada salah satu kartu di samping untuk mengisi email &amp; password secara otomatis, atau klik <strong>Masuk</strong> untuk langsung melihat tampilan sesuai peran akun tersebut.
              </p>
            </div>
          </section>

          {/* Right 7 cols: Dummy Account Directory */}
          <section
            aria-labelledby="dummy-accounts-heading"
            className="lg:col-span-7 rounded-2xl border border-[#d6ddd8] bg-white p-5 sm:p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2
                  id="dummy-accounts-heading"
                  className="text-base font-bold text-slate-900"
                >
                  Daftar Akun Dummy (Email &amp; Password)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pilih akun berbeda untuk melihat perbedaan tampilan antar peran dan pengguna
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                {DUMMY_ACCOUNTS.length} akun tersedia
              </span>
            </div>

            {/* Role Filter Tabs */}
            <div
              role="tablist"
              aria-label="Filter akun berdasarkan peran"
              className="mt-3.5 flex flex-wrap gap-1.5"
            >
              {ROLE_FILTERS.map((filter) => {
                const isSelected = roleFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setRoleFilter(filter.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'bg-[#065f46] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                    }`}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>

            {/* Accounts Grid */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {filteredAccounts.map((account) => {
                const style = ROLE_STYLES[account.role];
                const Icon = style.icon;
                const isFilled = filledAccountId === account.id;

                return (
                  <article
                    key={account.id}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 transition-all ${
                      isFilled
                        ? 'border-[#0f766e] bg-emerald-50/50 ring-1 ring-[#0f766e]/30'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={`rounded-lg p-1.5 shrink-0 ${style.iconBg}`}>
                            <Icon className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {account.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {account.unitLabel}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${style.badge}`}
                        >
                          {style.shortLabel}
                        </span>
                      </div>

                      <div className="mt-2.5 space-y-1 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] border border-slate-100">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 shrink-0">Email:</span>
                          <code className="font-mono font-semibold text-slate-800 truncate">
                            {account.email}
                          </code>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 shrink-0">Password:</span>
                          <code className="font-mono font-semibold text-slate-800">
                            {account.password}
                          </code>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleFillAccount(account)}
                        className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                          isFilled
                            ? 'border-emerald-300 bg-emerald-100 text-emerald-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {isFilled && <CheckCircle2 className="h-3 w-3" />}
                        <span>{isFilled ? 'Terisi di Form' : 'Pakai Akun'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onLogin(account)}
                        className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0f766e] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#115e59]"
                      >
                        <span>Masuk</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
