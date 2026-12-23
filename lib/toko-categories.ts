export interface TokoCategory {
  key: string;
  label: string;
}

export const TOKO_CATEGORIES: TokoCategory[] = [
  { key: '', label: 'Semua' },
  { key: 'jaket', label: 'Jaket' },
  { key: 'jersey', label: 'Jersey' },
  { key: 'training-set', label: 'Training Set' },
  { key: 'kaos', label: 'Kaos' },
  { key: 'tas', label: 'Tas & Clutch' },
  { key: 'aksesoris', label: 'Aksesoris' },
];
