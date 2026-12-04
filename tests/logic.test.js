import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../logic.js';

const task = (id, scope, recurring, period_start, extra = {}) => ({
  id, title: id, scope, recurring, period_start, created_at: '2026-11-01T08:00:00', deleted_at: null, ...extra,
});
const done = (task_id, period_start, completed_on) => ({ task_id, period_start, completed_on, completed_by: 'u1' });
const ids = (list) => list.map((i) => i.task.id);

test('tarih yardımcıları', () => {
  assert.equal(L.mondayOf('2026-12-04'), '2026-11-30'); // Cuma → Pazartesi
  assert.equal(L.mondayOf('2026-12-06'), '2026-11-30'); // Pazar aynı haftada
  assert.equal(L.mondayOf('2026-12-07'), '2026-12-07');
  assert.equal(L.periodEnd('week', '2026-11-30'), '2026-12-06');
  assert.equal(L.periodEnd('month', '2026-02-01'), '2026-02-28');
  assert.equal(L.addMonths('2026-01-31', 1), '2026-02-01');
  assert.equal(L.shiftPeriod('month', '2026-01-01', -1), '2025-12-01');
});

test('haftalık görev haftanın her günü görünür, tik atılınca ertesi gün kaybolur', () => {
  const t = task('w', 'week', false, '2026-11-30');
  const c = [done('w', '2026-11-30', '2026-12-02')]; // Çarşamba yapıldı
  assert.deepEqual(ids(L.buildDay([t], [], '2026-11-30').week), ['w']); // Pazartesi
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-06').week), ['w']); // Pazar
  assert.deepEqual(ids(L.buildDay([t], c, '2026-12-01').week), ['w']); // Salı: henüz yapılmadı
  const wed = L.buildDay([t], c, '2026-12-02').week;
  assert.equal(wed.length, 1); // Çarşamba: işaretli görünür
  assert.ok(wed[0].completion);
  assert.deepEqual(ids(L.buildDay([t], c, '2026-12-03').week), []); // Perşembe: yok
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-07').week), []); // sonraki hafta listede değil
});

test('yapılmayan haftalık görev sonraki haftada uyarı olur ve yapılana kadar kalır', () => {
  const t = task('w', 'week', false, '2026-11-30');
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-07').warnings), ['w']);
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-20').warnings), ['w']);
  const late = [done('w', '2026-11-30', '2026-12-08')];
  const day = L.buildDay([t], late, '2026-12-08').warnings;
  assert.equal(day.length, 1); // geç yapıldığı gün işaretli kalır
  assert.ok(L.isLate('week', day[0].period, day[0].completion));
  assert.deepEqual(ids(L.buildDay([t], late, '2026-12-09').warnings), []);
  // Haftası içinde yapıldıysa uyarı yok
  assert.deepEqual(ids(L.buildDay([t], [done('w', '2026-11-30', '2026-12-01')], '2026-12-07').warnings), []);
});

test('günlük sabit görev her gün görünür, yapılmazsa ertesi gün uyarı çıkar', () => {
  const t = task('d', 'day', true, '2026-12-01');
  assert.deepEqual(ids(L.buildDay([t], [], '2026-11-30').day), []); // başlamadan önce yok
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-01').warnings), []); // ilk gün uyarı yok
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-02').day), ['d']);
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-02').warnings), ['d']);
  // dün yapıldıysa uyarı yok, bugün yine listede (tik'siz)
  const c = [done('d', '2026-12-01', '2026-12-01')];
  const r = L.buildDay([t], c, '2026-12-02');
  assert.deepEqual(ids(r.warnings), []);
  assert.equal(r.day[0].completion, null);
  // tekrarlayan görevde sadece bir önceki gün uyarı verir
  assert.equal(L.buildDay([t], [], '2026-12-10').warnings.length, 1);
});

test('aylık görev ay boyunca görünür, yapılmazsa sonraki ay uyarı olur', () => {
  const t = task('m', 'month', false, '2026-11-01');
  assert.deepEqual(ids(L.buildDay([t], [], '2026-11-30').month), ['m']);
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-01').month), []);
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-01').warnings), ['m']);
  const c = [done('m', '2026-11-01', '2026-11-10')];
  assert.deepEqual(ids(L.buildDay([t], c, '2026-11-11').month), []);
  assert.deepEqual(ids(L.buildDay([t], c, '2026-12-01').warnings), []);
});

test('her hafta tekrarlayan görev her hafta yeniden gelir, sadece geçen hafta uyarı verir', () => {
  const t = task('rw', 'week', true, '2026-11-26'); // Perşembe eklendi
  assert.deepEqual(ids(L.buildDay([t], [], '2026-11-24').week), ['rw']); // eklendiği hafta
  assert.deepEqual(ids(L.buildDay([t], [], '2026-11-17').week), []);
  const c = [done('rw', '2026-11-23', '2026-11-27')];
  assert.deepEqual(ids(L.buildDay([t], c, '2026-11-30').week), ['rw']); // yeni hafta
  assert.deepEqual(ids(L.buildDay([t], c, '2026-11-30').warnings), []);
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-14').warnings), ['rw']);
});

test('belirli bir güne ait görev sadece o gün görünür', () => {
  const t = task('o', 'day', false, '2026-12-04');
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-03').day), []);
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-04').day), ['o']);
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-05').day), []);
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-05').warnings), ['o']);
});

test('silinen görev silindiği günden itibaren görünmez, geçmişte görünür', () => {
  const t = task('d', 'day', true, '2026-11-01', { deleted_at: '2026-12-03T10:00:00' });
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-02').day), ['d']);
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-03').day), []);
  assert.deepEqual(ids(L.buildDay([t], [], '2026-12-03').warnings), []);
});

test('geçmiş bir güne bakarken sonradan atılan tik görünmez', () => {
  const t = task('w', 'week', false, '2026-11-30');
  const c = [done('w', '2026-11-30', '2026-12-03')];
  assert.equal(L.buildDay([t], c, '2026-12-01').week[0].completion, null);
});
