import { expect, test } from 'bun:test';
import { createStaffDemo, filterOrders, orderTotal, staffMovements } from '../src/lib/staff-demo.ts';
import { orderTable } from '../src/lib/staff-portal.ts';
import fixture from './fixtures/staff-data.json';

const fresh = () => createStaffDemo(structuredClone(fixture));

test('orders filter by customer, order number, status and Hong Kong date, then sort without mutating the queue', () => {
  const { orders } = fresh();
  const original = orders.map(order => order.id);
  const find = query => filterOrders(orders, new URLSearchParams(query)).map(order => order.id);

  expect(find('q=adrian+wong')).toEqual(['SO-1048']);
  expect(find('q=%23so-1047&status=pending')).toEqual(['SO-1047']);
  expect(find('status=shipped&q=adrian')).toEqual([]);
  expect(find('from=2026-12-01&to=2026-12-01')).toEqual(['SO-1048', 'SO-1047']);
  expect(find('from=2026-12-01&to=2026-11-30')).toEqual([]);
  expect(find('sort=oldest')).toEqual([...original].reverse());
  const totals = find('sort=total-desc').map(id => orderTotal(orders.find(order => order.id === id)));
  expect(totals).toEqual([...totals].sort((a, b) => b - a));
  expect(orderTotal(orders[0])).toBeGreaterThan(0);
  expect(orders.map(order => order.id)).toEqual(original);
});

test('notes and history follow accepted transitions and terminal orders stay read-only', () => {
  const demo = fresh();
  const [order, cancelled] = demo.orders;
  const [ram, ssd] = order.lines;

  expect(demo.addNote(order, '  Include spare cables.  ')).toBe(true);
  expect(order.notes.at(-1).text).toBe('Include spare cables.');
  expect(demo.addNote(order, '   ')).toBe(false);
  expect(demo.addNote(order, 'a'.repeat(501))).toBe(false);
  expect(demo.reserve(order)).toBe(true);
  expect(demo.reserve(order)).toBe(false);
  expect(demo.pick(order, ram, 1)).toBe(true);
  expect(order.history.map(event => event.status)).toEqual(['pending', 'reserved']);
  expect(demo.pick(order, ram, 2)).toBe(true);
  expect(demo.pick(order, ssd, 1)).toBe(true);
  expect(demo.ship(order, 'SF Express', 'DEMO-1048')).toBe(true);
  expect(demo.ship(order, 'SF Express', 'DEMO-1048')).toBe(false);
  expect(demo.addNote(order, 'After dispatch')).toBe(false);
  expect(order.history.map(event => event.status)).toEqual(['pending', 'reserved', 'picked', 'shipped']);
  expect(demo.cancel(cancelled)).toBe(true);
  expect(demo.addNote(cancelled, 'After cancellation')).toBe(false);
  expect(cancelled.history.map(event => event.status)).toEqual(['pending', 'cancelled']);
});

test('cross-product movements show the real demo deltas and can be filtered by type and order', () => {
  const demo = fresh();
  const [order] = demo.orders;
  expect(demo.reserve(order, '2026-12-02T10:00:00+08:00')).toBe(true);
  const movements = staffMovements(demo, new URLSearchParams({ q: order.id, type: 'Reserved for order' }));
  expect(movements.map(({ movement }) => [movement.onHand, movement.reserved])).toEqual([[0, 2], [0, 1]]);
  expect(staffMovements(demo, new URLSearchParams({ q: order.id, type: 'Shipped' }))).toEqual([]);
});

test('mobile-hidden order columns match their body cells and retain row and column scopes', async () => {
  const cells = [];
  const markup = orderTable(fresh().orders.slice(0, 1));
  await new HTMLRewriter().on('thead th, tbody th, tbody td', {
    element(cell) {
      cells.push([cell.tagName, cell.getAttribute('scope'), cell.getAttribute('class') === 'staff-secondary-column']);
    }
  }).transform(new Response(markup)).text();

  const columns = cells.filter(([, scope]) => scope === 'col');
  const row = cells.slice(columns.length);
  expect(columns).toHaveLength(row.length);
  expect(row[0].slice(0, 2)).toEqual(['th', 'row']);
  expect(columns.map(([, , hidden]) => hidden)).toEqual(row.map(([, , hidden]) => hidden));
  expect(columns.filter(([, , hidden]) => hidden)).toHaveLength(2);
});
