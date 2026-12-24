import { describe, expect, test, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { order, orderItem, payment } from '@/test/fixtures';
import { groupOrderMonths, orderRange } from './months';
import { downloadModuleWorkbook, moduleWorkbook } from './moduleExport';

describe('monthly requests', () => {
  test('midnight in Taipei starts a new month', () => {
    const months = groupOrderMonths([
      order({ created_at: '2026-11-30T15:59:59Z' }),
      order({ created_at: '2026-11-30T16:00:00Z' }),
    ]);
    expect(months.map(group => group.key)).toEqual(['2026-12', '2026-11']);
  });

  test('download uses the month and refuses an empty list or missing student data', () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('Permintaan-Modul-2026-12.xlsx');
    });
    const pending = order({ status: 'pending', users: { name: 'Student' } });
    expect(downloadModuleWorkbook([], '2026-12')).toBe(false);
    expect(downloadModuleWorkbook([pending], '2026-12')).toBe(true);
    expect(click).toHaveBeenCalledOnce();
    expect(() => moduleWorkbook([{ ...pending, users: null }])).toThrow(/Nama mahasiswa/);
    expect(() => moduleWorkbook([{ ...pending, order_items: [orderItem({ module_code: '' })] }])).toThrow(/kode modul/);
  });

  test('only active module lines awaiting billing contribute to the workbook', () => {
    const pending = order({
      status: 'pending', users: { name: '=Nama & Tes' },
      order_items: [
        orderItem({ quantity: 2 }),
        orderItem({ item_type: 'merch', module_name: 'Botol' }),
        orderItem({ request_status: 'rejected', module_code: 'SKIP' }),
      ],
    });
    const workbook = moduleWorkbook([
      pending,
      { ...pending, order_items: [orderItem({ quantity: 3 })] },
      { ...pending, status: 'cancelled' },
      { ...pending, status: 'awaiting_payment' },
    ]);
    const files = unzipSync(workbook!);
    const rows = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(rows).toContain('=Nama &amp; Tes');
    expect(rows).toContain('Belum diisi');
    expect(rows).not.toContain(pending.shipping_phone);
    expect(rows).not.toContain('<mergeCells');
    expect(rows).not.toMatch(/Botol|SKIP|<f>/);
    expect(rows.match(/<row /g)).toHaveLength(3);
    expect(strFromU8(files['xl/worksheets/sheet2.xml'])).toContain('<v>5</v>');
    expect(strFromU8(files['xl/worksheets/sheet3.xml'])).toContain('Ditolak');
    expect(moduleWorkbook([{ ...pending, order_items: [orderItem({ item_type: 'merch' })] }])).toBeNull();
  });
});

test('one order with three catalogued books and one typed book includes all four in both worksheets', () => {
  const codes = ['A1001', 'B1002', 'C1003', 'D1004'];
  const workbook = moduleWorkbook([order({
    order_number: 'UT-ABCD', status: 'pending', users: { name: 'Mahasiswa Uji', nim: '001234567', phone: ' +886900000000 ' },
    order_items: codes.map((code, i) => orderItem({
      id: code, module_code: code, module_name: 'Buku ' + 'ABCD'[i], quantity: 1, item_type: 'module',
    })),
  })]);
  const files = unzipSync(workbook!);
  for (const sheet of [1, 2]) {
    const xml = strFromU8(files['xl/worksheets/sheet' + sheet + '.xml']);
    expect(xml.match(/<row /g)).toHaveLength(5);
    for (const code of codes) expect(xml).toContain(code);
    expect(xml).toContain('Buku D');
    if (sheet === 1) {
      expect(xml).toContain('>Nomor WA<');
      expect(xml.match(/>\+886900000000</g)).toHaveLength(1);
      expect(xml.match(/>Mahasiswa Uji</g)).toHaveLength(1);
      for (const col of ['A', 'B', 'C', 'D', 'E']) expect(xml).toContain(`<mergeCell ref="${col}2:${col}5"/>`);
      expect(xml).toContain('>Menunggu billing<');
      expect(xml.match(/>UT-ABCD</g)).toHaveLength(1);
      expect(xml).toContain('>Alamat penerima<');
      expect(xml).toContain('>Kode pesanan<');
      expect(xml).toContain('>NIM<');
      expect(xml.match(/>001234567</g)).toHaveLength(1);
      expect(xml).toContain('r="C2" t="inlineStr"');
    } else {
      expect(xml).not.toMatch(/001234567|NIM|886900000000|Nomor WA/);
    }
  }
});

test('historical orders keep current profile NIM and unsuccessful payments never increase totals', () => {
  const old = order({
    status: 'pending', created_at: '2024-03-10T12:00:00Z',
    users: { name: 'Ana', nim: ' 001234567 ' },
    order_items: [orderItem({ module_code: 'ABC1', quantity: 2 })],
  });
  const files = unzipSync(moduleWorkbook([
    old,
    { ...old, order_number: 'BATAL', status: 'cancelled', payments: [payment({ status: 'failed' })] },
    { ...old, order_number: 'GAGAL', payments: [payment({ status: 'failed' })] },
    { ...old, order_number: 'EXPIRED', payments: [payment({ status: 'expired' })] },
    { ...old, order_number: 'REFUND', payments: [payment({ status: 'refunded' })] },
  ])!);
  const active = strFromU8(files['xl/worksheets/sheet1.xml']);
  expect(active).toContain('>001234567<');
  expect(active).toContain('Menunggu konfirmasi');
  expect(active).not.toMatch(/BATAL|GAGAL|EXPIRED|REFUND/);
  const central = strFromU8(files['xl/worksheets/sheet2.xml']);
  expect(central).toContain('<v>2</v>');
  expect(central).not.toMatch(/001234567|Ana/);
  const excluded = strFromU8(files['xl/worksheets/sheet3.xml']);
  expect(excluded.match(/>001234567</g)).toHaveLength(4);
  for (const label of ['Dibatalkan', 'Gagal', 'Kedaluwarsa', 'Dana dikembalikan']) expect(excluded).toContain(label);
});

test('a cancelled-only month has history and no central quantities', () => {
  const files = unzipSync(moduleWorkbook([order({ status: 'cancelled', users: null })])!);
  expect(strFromU8(files['xl/worksheets/sheet2.xml'])).not.toContain('<v>');
  expect(strFromU8(files['xl/worksheets/sheet3.xml'])).toContain('Dibatalkan');
});

test('contact groups skip rejected lines and keep adjacent orders separate', () => {
  const rows = [2, 1, 3].map((count, i) => order({
    order_number: 'UT-' + i, status: 'pending', users: { name: 'Ana', phone: '08123456789' },
    order_items: [orderItem({ request_status: 'rejected' }), ...Array.from({ length: count }, () => orderItem())],
  }));
  const files = unzipSync(moduleWorkbook(rows)!);
  const xml = strFromU8(files['xl/worksheets/sheet1.xml']);
  expect(xml.match(/>08123456789</g)).toHaveLength(3);
  expect(xml).toContain('ref="A2:A3"');
  expect(xml).toContain('ref="A5:A7"');
  expect(xml).toContain('count="10"');
  expect(strFromU8(files['xl/_rels/workbook.xml.rels'])).toContain('Target="styles.xml"');
  expect(strFromU8(files['xl/styles.xml'])).toContain('bottom style="medium"');
});

test('the selected months alone feed all three sheets, even with reversed endpoints', () => {
  const orders = ['2026-10','2026-11','2026-12','2027-01'].map((month, i) => order({
    id: month, created_at: month + '-15T00:00:00Z', users: { name: month },
    status: 'pending', order_items: [orderItem({ quantity: i + 1 })],
  }));
  const cancelled = orders.map(o => ({ ...o, status: 'cancelled' as const }));
  const { rows, period } = orderRange([...orders, ...cancelled], '2026-12', '2026-11');
  expect(period).toBe('2026-11_sd_2026-12');
  const files = unzipSync(moduleWorkbook(rows)!);
  for (const n of [1, 3]) {
    const xml = strFromU8(files['xl/worksheets/sheet' + n + '.xml']);
    expect(xml).toContain('2026-11');
    expect(xml).toContain('2026-12');
    expect(xml).not.toMatch(/2026-10|2027-01/);
  }
  expect(strFromU8(files['xl/worksheets/sheet2.xml'])).toContain('<v>5</v>');
  expect(orderRange(orders, '', '').rows).toEqual(orders);
  expect(orderRange(orders, '', '2026-12').rows).toEqual([orders[2]]);
  expect(orderRange(orders, '2026-12', '2027-01').rows).toEqual(orders.slice(2));
  expect(orderRange([order({ created_at: '2026-11-30T16:00:00Z' })], '2026-12', '').rows).toHaveLength(1);
});

test('each recipient and order code stay together even for the same student', () => {
  const common = { status: 'pending' as const, users: { name: 'Ana' }, shipping_city: '中正區台北市',
    shipping_province: '台北市', shipping_country: 'Taiwan', shipping_postal: '100' };
  const files = unzipSync(moduleWorkbook([
    order({ ...common, shipping_name: 'Sari', shipping_address: '羅斯福路 1號 5樓', order_number: 'UT-A',
      order_items: [orderItem(), orderItem()] }),
    order({ ...common, shipping_name: 'Ana', shipping_address: 'Test & Road', order_number: 'UT-B' }),
    order({ ...common, shipping_address: '', order_number: 'UT-C' }),
  ])!);
  const xml = strFromU8(files['xl/worksheets/sheet1.xml']);
  expect(xml).toContain('Sari\n100 台北市中正區 羅斯福路 1號 5樓 Taiwan');
  expect(xml).toContain('ref="D2:D3"');
  expect(xml).toContain('ref="E2:E3"');
  expect(xml).toMatch(/r="E2"[^>]*>.*?>UT-A</);
  expect(xml).toMatch(/r="D4"[^>]*>.*?Test &amp; Road.*?r="E4".*?>UT-B</);
  expect(xml).toContain('Alamat belum tersedia');
  expect(strFromU8(files['xl/worksheets/sheet2.xml'])).not.toMatch(/台北市|Sari|UT-A|UT-B|Alamat penerima/);
});
