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
    expect(rows).not.toMatch(/Botol|SKIP|<f>/);
    expect(rows.match(/<row /g)).toHaveLength(3);
    expect(strFromU8(files['xl/worksheets/sheet2.xml'])).toContain('<v>5</v>');
    expect(moduleWorkbook([{ ...pending, status: 'paid' }])).toBeNull();
  });
});
