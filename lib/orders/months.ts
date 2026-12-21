import type { OrderDTO } from '@/types';

const monthKey = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', timeZone: 'Asia/Taipei' });
const monthLabel = new Intl.DateTimeFormat('id-ID', { year: 'numeric', month: 'long', timeZone: 'Asia/Taipei' });

export function groupOrderMonths(orders: OrderDTO[]) {
  const groups = new Map<string, { key: string; title: string; orders: OrderDTO[] }>();
  for (const order of orders) {
    const date = new Date(order.created_at);
    const valid = Number.isFinite(date.getTime());
    const key = valid ? monthKey.format(date) : 'tanpa-tanggal';
    const group = groups.get(key) ?? { key, title: valid ? monthLabel.format(date) : 'Tanpa tanggal', orders: [] as OrderDTO[] };
    group.orders.push(order);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.key.localeCompare(a.key));
}
