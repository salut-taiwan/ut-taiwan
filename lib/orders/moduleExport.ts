import type { OrderDTO } from '@/types';
import { strToU8, zipSync } from 'fflate';

type Cell = string | number;
const sheetNamespace = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relNamespace = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageNamespace = 'http://schemas.openxmlformats.org/package/2006';

function xmlBytes(xml: string) {
  // Normalize TextEncoder output from embedded browsers to the current realm.
  return Uint8Array.from(strToU8(xml));
}

function escapeXml(text: string) {
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function worksheet(rows: Cell[][], widths: number[]) {
  const cols = widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('');
  const data = rows.map((row, i) => {
    const cells = row.map((value, col) => {
      const ref = String.fromCharCode(65 + col) + (i + 1);
      return typeof value === 'number'
        ? `<c r="${ref}"><v>${value}</v></c>`
        : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
    }).join('');
    return `<row r="${i + 1}">${cells}</row>`;
  }).join('');
  return `<worksheet xmlns="${sheetNamespace}"><cols>${cols}</cols><sheetData>${data}</sheetData></worksheet>`;
}

const orderLabels = {
  pending: 'Menunggu konfirmasi', awaiting_payment: 'Menunggu pembayaran',
  paid: 'Dibayar', processing: 'Diproses', shipped: 'Dikirim',
  delivered: 'Diterima', cancelled: 'Dibatalkan',
};

const paymentLabels = {
  pending: 'Menunggu pembayaran', paid: 'Dibayar', failed: 'Gagal',
  expired: 'Kedaluwarsa', refunded: 'Dana dikembalikan',
};

export function moduleWorkbook(orders: OrderDTO[]) {
  const header = ['Nomor pesanan', 'Nama mahasiswa', 'NIM', 'Kode buku', 'Judul buku', 'Jumlah',
    'Status pesanan', 'Status pembayaran', 'Status modul'];
  const widths = [22, 32, 22, 18, 55, 12, 28, 32, 23];
  const details: Cell[][] = [header];
  const excluded: Cell[][] = [header];
  const totals = new Map<string, { code: string; title: string; quantity: number }>();
  for (const order of orders) {
    const payments = order.payments ?? [];
    const awaitingBilling = order.status === 'pending' && payments.every(p => p.status === 'pending');
    const paymentStatus = payments.map(p => paymentLabels[p.status] ?? p.status).join(', ') || 'Belum ada';
    for (const item of order.order_items ?? []) {
      if (item.item_type === 'merch' || item.sku_id) continue;
      const rejected = item.request_status === 'rejected' || item.display_status === 'rejected';
      const include = awaitingBilling && !rejected;
      const code = item.module_code?.trim() || '';
      const name = order.users?.name?.trim();
      if (include && !code) throw new Error(`Periksa kode modul pada pesanan ${order.order_number}.`);
      if (include && !name) throw new Error(`Nama mahasiswa untuk ${order.order_number} belum tersedia. Muat ulang halaman.`);
      const line = [order.order_number, name || 'Belum diisi', order.users?.nim?.trim() || 'Belum diisi',
        code, item.module_name, item.quantity, orderLabels[order.status] ?? order.status, paymentStatus,
        rejected ? 'Ditolak' : include ? 'Masuk rekap' : 'Tidak dihitung'];
      if (!include) {
        excluded.push(line);
        continue;
      }
      details.push(line);
      const key = code.toUpperCase();
      const row = totals.get(key) ?? { code, title: item.module_name, quantity: 0 };
      row.quantity += item.quantity;
      totals.set(key, row);
    }
  }
  if (!totals.size && excluded.length === 1) return null;
  const summary: Cell[][] = [['Kode buku', 'Judul buku', 'Jumlah eksemplar']];
  for (const row of [...totals.values()].sort((a, b) => a.code.localeCompare(b.code))) {
    summary.push([row.code, row.title, row.quantity]);
  }
  const sheets = [
    { name: 'Rincian mahasiswa', xml: worksheet(details, widths) },
    { name: 'Rekap pusat', xml: worksheet(summary, [18, 55, 20]) },
    { name: 'Tidak dihitung', xml: worksheet(excluded, widths) },
  ];
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': xmlBytes(`<Types xmlns="${packageNamespace}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    '_rels/.rels': xmlBytes(`<Relationships xmlns="${packageNamespace}/relationships"><Relationship Id="rId1" Type="${relNamespace}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': xmlBytes(`<workbook xmlns="${sheetNamespace}" xmlns:r="${relNamespace}"><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': xmlBytes(`<Relationships xmlns="${packageNamespace}/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${relNamespace}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}</Relationships>`),
  };
  sheets.forEach((sheet, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = xmlBytes(sheet.xml); });
  return zipSync(files);
}

export function downloadModuleWorkbook(orders: OrderDTO[], month: string) {
  const bytes = moduleWorkbook(orders);
  if (!bytes) return false;
  const blob = new Blob([new Uint8Array(bytes).buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `Permintaan-Modul-${month}.xlsx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  return true;
}
