// Görünürlük ve dönem mantığı. Tarayıcıdan bağımsız, saf fonksiyonlar.
// Tarihler 'YYYY-MM-DD' metni olarak tutulur (yerel gün).
//
// Görev: { id, title, description, scope: 'day'|'week'|'month', recurring: bool,
//          period_start: 'YYYY-MM-DD', created_at, deleted_at }
//   - recurring = true  → period_start, görevin başladığı gündür (her gün / her hafta / her ay tekrarlar)
//   - recurring = false → period_start, görevin ait olduğu gün / haftanın Pazartesi'si / ayın 1'idir
// Tamamlama: { task_id, period_start, completed_on, completed_by, completed_at }
//   - period_start: tamamlamanın ait olduğu dönem (gün, hafta Pazartesi'si veya ayın 1'i)
//   - completed_on: tik'in atıldığı gün

const pad = (n) => String(n).padStart(2, '0');

export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function toUTC(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUTC(dt) {
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function addDays(iso, n) {
  const d = toUTC(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUTC(d);
}

/** Verilen tarihin ayından n ay ötedeki ayın 1'i. */
export function addMonths(iso, n) {
  const d = toUTC(iso);
  return fromUTC(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
}

export function daysBetween(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}

export function mondayOf(iso) {
  const dow = (toUTC(iso).getUTCDay() + 6) % 7; // Pzt=0 … Paz=6
  return addDays(iso, -dow);
}

export function monthStart(iso) {
  return iso.slice(0, 8) + '01';
}

export function periodStart(scope, iso) {
  if (scope === 'day') return iso;
  if (scope === 'week') return mondayOf(iso);
  return monthStart(iso);
}

export function shiftPeriod(scope, p, n) {
  if (scope === 'day') return addDays(p, n);
  if (scope === 'week') return addDays(p, 7 * n);
  return addMonths(p, n);
}

export function periodEnd(scope, p) {
  return scope === 'day' ? p : addDays(shiftPeriod(scope, p, 1), -1);
}

/** Zaman damgasının (ISO) yerel günü. */
export function dateOf(ts) {
  return todayISO(new Date(ts));
}

function appliesTo(task, p) {
  return task.recurring
    ? p >= periodStart(task.scope, task.period_start)
    : task.period_start === p;
}

function aliveOn(task, date) {
  return !task.deleted_at || date < dateOf(task.deleted_at);
}

/**
 * Bir günün listesini çıkarır.
 *  - day/week/month: o gün görünecek maddeler
 *  - warnings: önceki dönemden kalan, yapılmamış maddeler
 * Haftalık/aylık bir madde dönem içinde tik'lendiyse, tik'lendiği gün işaretli görünür,
 * ertesi günden itibaren listeden kalkar.
 */
export function buildDay(tasks, completions, date) {
  const comp = new Map();
  for (const c of completions) {
    if (c.completed_on <= date) comp.set(c.task_id + '|' + c.period_start, c);
  }

  const out = { day: [], week: [], month: [], warnings: [] };

  for (const t of tasks) {
    if (!aliveOn(t, date)) continue;
    const P = periodStart(t.scope, date);

    if (appliesTo(t, P)) {
      const c = comp.get(t.id + '|' + P) || null;
      const doneEarlier = c && t.scope !== 'day' && c.completed_on < date;
      if (!doneEarlier) out[t.scope].push({ task: t, period: P, completion: c });
    }

    // Uyarılar:
    //  - tekrarlayan görevler: sadece bir önceki dönem (dün / geçen hafta / geçen ay)
    //  - tek seferlik görevler: yapılana ya da silinene kadar uyarıda kalır
    let wp = null;
    if (t.recurring) {
      const Q = shiftPeriod(t.scope, P, -1);
      if (appliesTo(t, Q)) wp = Q;
    } else if (t.period_start < P) {
      wp = t.period_start;
    }
    if (wp) {
      const c = comp.get(t.id + '|' + wp) || null;
      // Geç yapıldıysa o gün işaretli olarak kalır (geri alınabilsin diye), sonra kaybolur.
      if (!c || c.completed_on === date) out.warnings.push({ task: t, period: wp, completion: c });
    }
  }

  const byCreated = (a, b) =>
    String(a.task.created_at).localeCompare(String(b.task.created_at));
  const scopeOrder = { day: 0, week: 1, month: 2 };
  out.day.sort(byCreated);
  out.week.sort(byCreated);
  out.month.sort(byCreated);
  out.warnings.sort(
    (a, b) =>
      scopeOrder[a.task.scope] - scopeOrder[b.task.scope] ||
      a.period.localeCompare(b.period) ||
      byCreated(a, b)
  );
  return out;
}

/** Tamamlama kaydı, dönemi bittikten sonra mı atılmış? */
export function isLate(scope, period, completion) {
  return !!completion && completion.completed_on > periodEnd(scope, period);
}
