import { describe, expect, test, vi } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { order, orderItem } from '@/test/fixtures';
import { groupOrderMonths } from './months';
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
    expect(rows).not.toMatch(/Botol|SKIP|<f>/);
    expect(rows.match(/<row /g)).toHaveLength(3);
    expect(strFromU8(files['xl/worksheets/sheet2.xml'])).toContain('<v>5</v>');
    expect(moduleWorkbook([{ ...pending, status: 'paid' }])).toBeNull();
  });
});

test('one order with three catalogued books and one typed book includes all four in both worksheets', () => {
  const codes = ['A1001', 'B1002', 'C1003', 'D1004'];
  const workbook = moduleWorkbook([order({
    order_number: 'UT-ABCD', status: 'pending', users: { name: 'Mahasiswa Uji', nim: '001234567' },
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
      expect(xml.match(/UT-ABCD/g)).toHaveLength(4);
      expect(xml).toContain('>NIM<');
      expect(xml.match(/>001234567</g)).toHaveLength(4);
      expect(xml).toContain('r="C2" t="inlineStr"');
    } else {
      expect(xml).not.toMatch(/001234567|NIM/);
    }
  }
});
