import type { DemoAccount } from '@/types/ecoroute';

export const DUMMY_ACCOUNTS: DemoAccount[] = [
  {
    id: 'acc-command-dlh',
    email: 'admin@ecoroute.sby.id',
    password: 'password123',
    name: 'Budi Santoso',
    role: 'command',
    roleLabel: 'Command Center',
    orgLabel: 'Operator Pusat DLH Surabaya',
    unitLabel: 'Pusat Kendali DLH Surabaya',
  },
  {
    id: 'acc-petugas-keputih',
    email: 'petugas.keputih@ecoroute.sby.id',
    password: 'petugas123',
    name: 'Andi Wijaya',
    role: 'petugas',
    roleLabel: 'Petugas Lapangan',
    orgLabel: 'Petugas Central Tong / TPS 3R / Bank Sampah',
    unitLabel: 'Koridor Keputih & Gebang',
    assignedDistricts: ['Keputih', 'Gebang'],
  },
  {
    id: 'acc-petugas-rungkut',
    email: 'petugas.rungkut@ecoroute.sby.id',
    password: 'petugas123',
    name: 'Rina Kartika',
    role: 'petugas',
    roleLabel: 'Petugas Lapangan',
    orgLabel: 'Petugas Central Tong / TPS 3R / Bank Sampah',
    unitLabel: 'Koridor Sukolilo & Rungkut SIER',
    assignedDistricts: ['Sukolilo', 'Rungkut SIER'],
  },
  {
    id: 'acc-driver-gang',
    email: 'kolektor.gang@ecoroute.sby.id',
    password: 'driver123',
    name: 'Slamet Riyadi',
    role: 'driver',
    roleLabel: 'Armada & Pengemudi',
    orgLabel: 'Kolektor Gang Sempit (Hulu RW)',
    unitLabel: 'Gerobak Motor / Pick-up Gang Sempit',
    driverProfile: 'gerobak-gang',
  },
  {
    id: 'acc-driver-timur',
    email: 'truk01.timur@ecoroute.sby.id',
    password: 'driver123',
    name: 'Hendra Kusuma',
    role: 'driver',
    roleLabel: 'Armada & Pengemudi',
    orgLabel: 'Sopir Truk Compactor DLH #01',
    unitLabel: 'Truk Compactor DLH #01 — Koridor Timur',
    driverProfile: 'truk-timur',
  },
  {
    id: 'acc-driver-selatan',
    email: 'truk02.selatan@ecoroute.sby.id',
    password: 'driver123',
    name: 'Agus Pratama',
    role: 'driver',
    roleLabel: 'Armada & Pengemudi',
    orgLabel: 'Sopir Truk Compactor DLH / Vendor #02',
    unitLabel: 'Truk Compactor #02 — Koridor Selatan & SIER',
    driverProfile: 'truk-selatan',
  },
  {
    id: 'acc-umkm-kardus',
    email: 'umkm.kardus@ecoroute.sby.id',
    password: 'umkm123',
    name: 'Siti Aminah',
    role: 'industri',
    roleLabel: 'Industri / UMKM',
    orgLabel: 'Pembeli B2B UMKM Kardus',
    unitLabel: 'UMKM Kerajinan Kardus Rungkut',
    buyerId: 'buyer-rungkut',
  },
  {
    id: 'acc-industri-sier',
    email: 'industri.sier@ecoroute.sby.id',
    password: 'industri123',
    name: 'Dimas Hartono',
    role: 'industri',
    roleLabel: 'Industri / UMKM',
    orgLabel: 'Pembeli B2B Industri Plastik SIER',
    unitLabel: 'PT Daur Ulang Plastik SIER',
    buyerId: 'buyer-sier',
  },
  {
    id: 'acc-umkm-maggot',
    email: 'maggot.wonorejo@ecoroute.sby.id',
    password: 'umkm123',
    name: 'Eko Prasetyo',
    role: 'industri',
    roleLabel: 'Industri / UMKM',
    orgLabel: 'Pembeli B2B Budidaya Maggot BSF',
    unitLabel: 'Budidaya Maggot BSF Wonorejo',
    buyerId: 'buyer-wonorejo',
  },
  {
    id: 'acc-auditor-mrv',
    email: 'auditor@ecoroute.sby.id',
    password: 'auditor123',
    name: 'Dr. Ratna Dewi',
    role: 'auditor',
    roleLabel: 'Auditor Lingkungan',
    orgLabel: 'Verifikator Emisi GRK & MRV Kota',
    unitLabel: 'Tim Audit MRV Emisi GRK Surabaya',
  },
];

export function authenticateDummyAccount(email: string, password: string): DemoAccount | null {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) return null;
  return (
    DUMMY_ACCOUNTS.find(
      (account) =>
        account.email.toLowerCase() === normalizedEmail && account.password === password
    ) ?? null
  );
}

export function findDummyAccountById(id: string): DemoAccount | null {
  return DUMMY_ACCOUNTS.find((account) => account.id === id) ?? null;
}
