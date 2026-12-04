import { CONFIG } from './config.js';
import * as L from './logic.js';
import { createDemoStore } from './store-demo.js';

const store = CONFIG.SUPABASE_URL
  ? (await import('./store-supabase.js')).createSupabaseStore(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY)
  : createDemoStore();

const $app = document.getElementById('app');

const S = {
  user: null,
  profiles: new Map(),
  tasks: [],
  completions: [],
  today: L.todayISO(),
  date: L.todayISO(),
  tab: 'today',
  authMode: 'login',
  authError: '',
  modal: null, // { mode: 'add' | 'edit', task? }
  loaded: false,
  busy: false,
};

// ---------- Biçimlendirme ----------

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const fmt = (iso, opts) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', ...opts }).format(L.toUTC(iso));
const fmtShort = (iso) => fmt(iso, { day: 'numeric', month: 'short' });
const fmtLong = (iso) => fmt(iso, { day: 'numeric', month: 'long', year: 'numeric' });
const fmtWeekday = (iso) => fmt(iso, { weekday: 'long' });
const fmtMonth = (iso) => fmt(iso, { month: 'long', year: 'numeric' });
const fmtTime = (ts) => new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
const weekRange = (p) => `${fmtShort(p)} – ${fmtShort(L.periodEnd('week', p))}`;

function relDay(iso) {
  const d = L.daysBetween(S.today, iso);
  if (d === 0) return 'Bugün';
  if (d === -1) return 'Dün';
  if (d === 1) return 'Yarın';
  return null;
}

function periodLabel(scope, p) {
  const prev = L.shiftPeriod(scope, L.periodStart(scope, S.date), -1);
  if (scope === 'day') return p === prev ? 'Dün yapılmadı' : `${fmtShort(p)} yapılmadı`;
  if (scope === 'week') return p === prev ? 'Geçen hafta yapılmadı' : `${weekRange(p)} haftası`;
  return p === prev ? 'Geçen ay yapılmadı' : `${fmtMonth(p)} yapılmadı`;
}

function name(id) {
  return S.profiles.get(id) || 'Biri';
}

const CHECK_SVG =
  '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2.5 7.4l3 3 6-6.6" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

function errMsg(e) {
  const m = e?.message || String(e);
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Bağlantı hatası. İnternetini kontrol et.';
  return m;
}

// ---------- Veri ----------

async function loadData() {
  const cutoff = L.mondayOf(L.addMonths(L.monthStart(S.date), -1));
  const [profiles, tasks, completions] = await Promise.all([
    store.listProfiles(),
    store.listTasks(),
    store.listCompletions(cutoff),
  ]);
  S.profiles = new Map(profiles.map((p) => [p.id, p.full_name]));
  S.tasks = tasks;
  S.completions = completions;
  S.loaded = true;
  render();
}

let reloadTimer;
function scheduleReload() {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => loadData().catch((e) => toast(errMsg(e))), 250);
}

function findCompletion(taskId, period) {
  return S.completions.find((c) => c.task_id === taskId && c.period_start === period);
}

async function toggle(taskId, period) {
  const existing = findCompletion(taskId, period);
  if (existing) {
    if (existing.completed_by !== S.user.id && !confirm(`Bu maddeyi ${name(existing.completed_by)} işaretlemiş. Tik kaldırılsın mı?`)) return;
    S.completions = S.completions.filter((c) => c !== existing);
    render();
    try {
      await store.uncomplete(taskId, period);
    } catch (e) {
      S.completions.push(existing);
      render();
      toast(errMsg(e));
    }
  } else {
    const c = {
      task_id: taskId,
      period_start: period,
      completed_on: S.today,
      completed_by: S.user.id,
      completed_at: new Date().toISOString(),
    };
    S.completions.push(c);
    render();
    try {
      Object.assign(c, await store.complete(c));
      render();
    } catch (e) {
      S.completions = S.completions.filter((x) => x !== c);
      render();
      toast(errMsg(e));
    }
  }
}

// ---------- Görünümler ----------

// rebuildModal=false iken açık form korunur (canlı yenileme yazılanı silmesin)
function render(rebuildModal = false) {
  const oldModal = $app.querySelector('.backdrop');
  if (!S.user) $app.innerHTML = demoBanner() + renderAuth();
  else $app.innerHTML = demoBanner() + renderShell();
  if (S.modal) {
    if (oldModal && !rebuildModal) $app.appendChild(oldModal);
    else {
      $app.insertAdjacentHTML('beforeend', renderModal());
      $app.querySelector('.modal input[name="title"]')?.focus();
    }
  }
}

function demoBanner() {
  if (!store.demo) return '';
  return `<div class="demo-banner">Demo modu: veriler sadece bu tarayıcıda saklanır.${
    S.user && S.tasks.length === 0 ? '<button data-action="seed">Örnek görevler ekle</button>' : ''
  }</div>`;
}

function renderAuth() {
  const reg = S.authMode === 'register';
  return `
  <div class="auth">
    <div class="brand"><span class="logo">${CHECK_SVG}</span> Yapılacaklar</div>
    <p>${reg ? 'Ekibe katılmak için hesap oluştur.' : 'Devam etmek için giriş yap.'}</p>
    ${S.authError ? `<div class="error">${esc(S.authError)}</div>` : ''}
    <form data-form="auth">
      ${reg ? `<label class="field"><span>Adın</span><input name="name" required autocomplete="name" placeholder="Örn. Ahmet"></label>` : ''}
      <label class="field"><span>E-posta</span><input name="email" type="email" required autocomplete="email"></label>
      ${store.demo ? '' : `<label class="field"><span>Şifre</span><input name="password" type="password" required minlength="6" autocomplete="${reg ? 'new-password' : 'current-password'}">${reg ? '<small>En az 6 karakter</small>' : ''}</label>`}
      <button class="btn primary" ${S.busy ? 'disabled' : ''}>${reg ? 'Hesap oluştur' : 'Giriş yap'}</button>
    </form>
    <div class="switch">${reg ? 'Hesabın var mı?' : 'Hesabın yok mu?'} <button data-action="auth-mode">${reg ? 'Giriş yap' : 'Kayıt ol'}</button></div>
  </div>`;
}

function renderShell() {
  return `
  <header class="top">
    <div class="wrap">
      <div class="brand"><span class="logo">${CHECK_SVG}</span> Yapılacaklar</div>
      <div class="user"><span class="name">${esc(name(S.user.id))}</span><button class="btn small ghost" data-action="logout">Çıkış</button></div>
      <nav class="tabs" role="tablist">
        <button class="tab" role="tab" aria-selected="${S.tab === 'today'}" data-action="tab" data-tab="today">Liste</button>
        <button class="tab" role="tab" aria-selected="${S.tab === 'tasks'}" data-action="tab" data-tab="tasks">Görevleri yönet</button>
      </nav>
    </div>
  </header>
  <main class="wrap">${!S.loaded ? '<div class="empty" style="padding:40px 0">Yükleniyor…</div>' : S.tab === 'today' ? renderDay() : renderTasks()}</main>`;
}

function itemRow(it, { editable, warning }) {
  const t = it.task;
  const c = it.completion;
  const late = L.isLate(t.scope, it.period, c);
  const when = c ? (c.completed_on === S.date ? fmtTime(c.completed_at) : `${fmtShort(c.completed_on)} ${fmtTime(c.completed_at)}`) : '';
  return `
  <li class="item ${c ? 'done' : ''}">
    <button class="check" data-action="toggle" data-task="${t.id}" data-period="${it.period}" ${editable ? '' : 'disabled'}
      aria-pressed="${!!c}" aria-label="${esc(t.title)}${c ? ' (yapıldı)' : ''}">${CHECK_SVG}</button>
    <div class="body">
      <div class="title">${esc(t.title)}</div>
      ${t.description ? `<div class="desc">${esc(t.description)}</div>` : ''}
      <div class="meta">${warning ? `<span class="tag warn">${esc(periodLabel(t.scope, it.period))}</span>` : ''}${
        !warning && !t.recurring && t.scope === 'day' ? '<span class="tag">Sadece bugün</span>' : ''
      }${c ? `<span class="who">✓ ${esc(name(c.completed_by))} · ${when}</span>` : ''}${late ? '<span class="tag late">Geç yapıldı</span>' : ''}</div>
    </div>
  </li>`;
}

function section(title, range, items, opts, emptyText) {
  const done = items.filter((i) => i.completion).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  return `
  <section class="card ${opts.warning ? 'warn' : ''}">
    <div class="card-head"><h2>${title}</h2>${range ? `<span class="range">${range}</span>` : ''}${
      items.length && !opts.warning ? `<span class="count">${done}/${items.length}</span>` : ''
    }</div>
    ${items.length && !opts.warning ? `<div class="progress"><i style="width:${pct}%"></i></div>` : ''}
    ${items.length ? `<ul class="list">${items.map((i) => itemRow(i, opts)).join('')}</ul>` : `<div class="empty">${emptyText}</div>`}
  </section>`;
}

function renderDay() {
  const d = L.buildDay(S.tasks, S.completions, S.date);
  const editable = S.date === S.today;
  const rel = relDay(S.date);
  const week = L.mondayOf(S.date);
  const weekEnd = L.periodEnd('week', week);
  const monthEnd = L.periodEnd('month', L.monthStart(S.date));
  const left = (end) => {
    const n = L.daysBetween(S.date, end);
    return n === 0 ? 'son gün' : `${n} gün kaldı`;
  };

  return `
  <div class="datebar">
    <button class="icon-btn" data-action="date" data-delta="-1" aria-label="Önceki gün">‹</button>
    <div class="grow">
      <h1>${rel ? `${rel}, ` : ''}${esc(fmtLong(S.date))}</h1>
      <div class="sub">${esc(fmtWeekday(S.date))}${!editable ? ` · <button class="btn small" data-action="date-today">Bugüne dön</button>` : ''}</div>
    </div>
    <button class="icon-btn" data-action="date" data-delta="1" aria-label="Sonraki gün">›</button>
  </div>
  ${!editable ? `<div class="readonly-note">${S.date < S.today ? 'Geçmiş bir güne bakıyorsun. Tik sadece bugünün listesinde atılabilir; kaçan maddeler bugünün listesinde uyarı olarak görünür.' : 'İleri bir güne bakıyorsun. Bu görünüm sadece önizleme.'}</div>` : ''}
  ${d.warnings.length ? section('⚠ Önceki dönemden kalanlar', 'Yapınca tik at', d.warnings, { editable, warning: true }, '') : ''}
  ${section('Günlük', '', d.day, { editable }, 'Bugün için günlük görev yok.')}
  ${section('Bu hafta', `${weekRange(week)} · ${left(weekEnd)}`, d.week, { editable }, 'Bu hafta için bekleyen görev yok.')}
  ${section('Bu ay', `${esc(fmtMonth(S.date))} · ${left(monthEnd)}`, d.month, { editable }, 'Bu ay için bekleyen görev yok.')}`;
}

const GROUPS = [
  { key: 'day-r', title: 'Her gün (sabit)', match: (t) => t.scope === 'day' && t.recurring },
  { key: 'week-r', title: 'Her hafta', match: (t) => t.scope === 'week' && t.recurring },
  { key: 'month-r', title: 'Her ay', match: (t) => t.scope === 'month' && t.recurring },
  { key: 'day', title: 'Belirli bir güne ait', match: (t) => t.scope === 'day' && !t.recurring },
  { key: 'week', title: 'Belirli bir haftaya ait', match: (t) => t.scope === 'week' && !t.recurring },
  { key: 'month', title: 'Belirli bir aya ait', match: (t) => t.scope === 'month' && !t.recurring },
];

function oneOffWhen(t) {
  if (t.scope === 'day') return fmtLong(t.period_start);
  if (t.scope === 'week') return `${weekRange(t.period_start)} haftası`;
  return fmtMonth(t.period_start);
}

function oneOffStatus(t) {
  const c = findCompletion(t.id, t.period_start);
  if (c) return `<span class="tag ok">✓ ${esc(name(c.completed_by))} yaptı</span>`;
  const cur = L.periodStart(t.scope, S.today);
  if (t.period_start < cur) return '<span class="tag late">Yapılmadı</span>';
  if (t.period_start > cur) return '<span class="tag">Sırada</span>';
  return '<span class="tag warn">Bekliyor</span>';
}

function renderTasks() {
  const tasks = S.tasks.filter((t) => !t.deleted_at);
  const cur = (t) => L.periodStart(t.scope, S.today);
  const groups = GROUPS.map((g) => {
    let list = tasks.filter(g.match);
    if (!g.key.endsWith('-r')) {
      // Tek seferlik: tamamlanmış eski görevleri gizle, tarihe göre sırala
      list = list
        .filter((t) => t.period_start >= cur(t) || !findCompletion(t.id, t.period_start))
        .sort((a, b) => a.period_start.localeCompare(b.period_start));
    }
    return { ...g, list };
  }).filter((g) => g.list.length);

  return `
  <div class="toolbar">
    <h1>Görevler</h1>
    <button class="btn primary" data-action="add">+ Görev ekle</button>
  </div>
  <p class="hint">Eklenen görevler herkesin listesinde görünür. Tamamlanmış eski tek seferlik görevler burada gizlenir.</p>
  ${groups.length ? '' : '<section class="card"><div class="empty" style="padding:16px">Henüz görev yok. “Görev ekle” ile başla.</div></section>'}
  ${groups
    .map(
      (g) => `
    <section class="card">
      <div class="card-head"><h2>${g.title}</h2><span class="count">${g.list.length}</span></div>
      <ul class="list">${g.list
        .map(
          (t) => `
        <li class="item">
          <div class="body">
            <div class="title">${esc(t.title)}</div>
            ${t.description ? `<div class="desc">${esc(t.description)}</div>` : ''}
            <div class="meta">${!t.recurring ? `<span class="tag">${esc(oneOffWhen(t))}</span>${oneOffStatus(t)}` : ''}<span>Ekleyen: ${esc(name(t.created_by))}</span></div>
          </div>
          <div class="actions">
            <button class="btn small" data-action="edit" data-task="${t.id}">Düzenle</button>
            <button class="btn small danger" data-action="delete" data-task="${t.id}">Sil</button>
          </div>
        </li>`
        )
        .join('')}</ul>
    </section>`
    )
    .join('')}`;
}

const FREQS = [
  { v: 'day-r', label: 'Her gün', grp: 'Tekrarlayan' },
  { v: 'week-r', label: 'Her hafta' },
  { v: 'month-r', label: 'Her ay' },
  { v: 'day', label: 'Belirli bir gün', grp: 'Tek seferlik' },
  { v: 'week', label: 'Belirli bir hafta' },
  { v: 'month', label: 'Belirli bir ay' },
];

function renderModal() {
  const m = S.modal;
  const t = m.task;
  const edit = m.mode === 'edit';
  const freq = m.freq || 'day-r';
  const weeks = [];
  for (let i = -2; i <= 10; i++) weeks.push(L.addDays(L.mondayOf(S.today), 7 * i));
  const months = [];
  for (let i = -2; i <= 11; i++) months.push(L.addMonths(S.today, i));
  const thisWeek = L.mondayOf(S.today);
  const thisMonth = L.monthStart(S.today);

  return `
  <div class="backdrop" data-action="close-modal">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mtitle">
      <h2 id="mtitle">${edit ? 'Görevi düzenle' : 'Yeni görev'}</h2>
      <form data-form="task">
        <label class="field"><span>Görev</span><input name="title" required maxlength="200" value="${esc(t?.title)}" placeholder="Örn. Kasayı say" autofocus></label>
        <label class="field"><span>Açıklama (isteğe bağlı)</span><textarea name="description" maxlength="1000">${esc(t?.description)}</textarea></label>
        ${
          edit
            ? `<p class="hint" style="margin:0 0 12px">Sıklık: <b>${esc(describeTask(t))}</b>. Sıklığı değiştirmek için görevi silip yeniden ekle.</p>`
            : `
        <div class="field"><span>Ne zaman?</span>
          <div class="freq">${FREQS.map(
            (f) => `${f.grp ? `<div class="grp">${f.grp}</div>` : ''}<label><input type="radio" name="freq" value="${f.v}" ${f.v === freq ? 'checked' : ''} data-action="freq">${f.label}</label>`
          ).join('')}</div>
        </div>
        ${freq === 'day' ? `<label class="field"><span>Gün</span><input type="date" name="day" required min="${S.today}" value="${S.today}"></label>` : ''}
        ${
          freq === 'week'
            ? `<label class="field"><span>Hafta (Pazartesi – Pazar)</span><select name="week">${weeks
                .map((w) => `<option value="${w}" ${w === thisWeek ? 'selected' : ''}>${weekRange(w)}${w === thisWeek ? ' (bu hafta)' : ''}</option>`)
                .join('')}</select><small>Haftanın her günü listede görünür. Biri tik atınca ertesi gün kalkar; hafta biterse uyarıya düşer.</small></label>`
            : ''
        }
        ${
          freq === 'month'
            ? `<label class="field"><span>Ay</span><select name="month">${months
                .map((mo) => `<option value="${mo}" ${mo === thisMonth ? 'selected' : ''}>${fmtMonth(mo)}${mo === thisMonth ? ' (bu ay)' : ''}</option>`)
                .join('')}</select><small>Ayın her günü listede görünür. Biri tik atınca ertesi gün kalkar; ay biterse uyarıya düşer.</small></label>`
            : ''
        }
        ${freq.endsWith('-r') ? `<p class="hint" style="margin:-4px 0 12px">Bugünden itibaren ${freq === 'day-r' ? 'her gün' : freq === 'week-r' ? 'her hafta' : 'her ay'} listede görünür. Yapılmazsa bir sonraki ${freq === 'day-r' ? 'gün' : freq === 'week-r' ? 'hafta' : 'ay'} uyarı çıkar.</p>` : ''}`
        }
        <div class="row">
          <button type="button" class="btn ghost" data-action="close-modal">Vazgeç</button>
          <button class="btn primary" ${S.busy ? 'disabled' : ''}>${edit ? 'Kaydet' : 'Ekle'}</button>
        </div>
      </form>
    </div>
  </div>`;
}

function describeTask(t) {
  if (t.recurring) return { day: 'Her gün', week: 'Her hafta', month: 'Her ay' }[t.scope];
  return oneOffWhen(t);
}

// ---------- Olaylar ----------

$app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;

  if (a === 'close-modal') {
    if (el.classList.contains('backdrop') && e.target !== el) return;
    S.modal = null;
    return render();
  }
  if (a === 'freq') {
    const form = el.closest('form');
    S.modal.task = { title: form.elements.title.value, description: form.elements.description.value };
    S.modal.freq = el.value;
    return render(true);
  }
  if (a === 'toggle') return toggle(el.dataset.task, el.dataset.period);
  if (a === 'tab') {
    S.tab = el.dataset.tab;
    return render();
  }
  if (a === 'date') {
    S.date = L.addDays(S.date, Number(el.dataset.delta));
    render();
    return loadData().catch((err) => toast(errMsg(err)));
  }
  if (a === 'date-today') {
    S.date = S.today;
    render();
    return loadData().catch((err) => toast(errMsg(err)));
  }
  if (a === 'add') {
    S.modal = { mode: 'add', freq: 'day-r' };
    return render(true);
  }
  if (a === 'edit') {
    S.modal = { mode: 'edit', task: S.tasks.find((t) => t.id === el.dataset.task) };
    return render(true);
  }
  if (a === 'delete') {
    const t = S.tasks.find((x) => x.id === el.dataset.task);
    if (!confirm(`“${t.title}” silinsin mi?\nGeçmiş kayıtlar korunur; görev bugünden itibaren listelerde görünmez.`)) return;
    try {
      await store.deleteTask(t.id, S.user.id);
      await loadData();
      toast('Görev silindi.');
    } catch (err) {
      toast(errMsg(err));
    }
    return;
  }
  if (a === 'auth-mode') {
    S.authMode = S.authMode === 'login' ? 'register' : 'login';
    S.authError = '';
    return render();
  }
  if (a === 'logout') {
    await store.signOut();
    S.user = null;
    S.loaded = false;
    return render();
  }
  if (a === 'seed') {
    await store.seed();
    return loadData();
  }
});

$app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  if (S.busy) return;

  if (f.dataset.form === 'auth') {
    S.busy = true;
    S.authError = '';
    try {
      if (S.authMode === 'register') await store.signUp(f.elements.name.value, f.elements.email.value, f.elements.password?.value);
      else await store.signIn(f.elements.email.value, f.elements.password?.value);
      S.busy = false;
      await afterLogin();
    } catch (err) {
      S.busy = false;
      S.authError = errMsg(err);
      render();
    }
    return;
  }

  if (f.dataset.form === 'task') {
    const fe = f.elements;
    const title = fe.title.value.trim();
    const description = fe.description.value.trim();
    if (!title) return;
    S.busy = true;
    try {
      if (S.modal.mode === 'edit') {
        await store.updateTask(S.modal.task.id, { title, description });
        toast('Görev güncellendi.');
      } else {
        const freq = fe.freq.value;
        const scope = freq.split('-')[0];
        const recurring = freq.endsWith('-r');
        const period_start = recurring
          ? S.today
          : scope === 'day'
            ? fe.day.value
            : scope === 'week'
              ? fe.week.value
              : fe.month.value;
        if (!period_start) throw new Error('Tarih seç.');
        await store.addTask({ title, description, scope, recurring, period_start, created_by: S.user.id });
        toast('Görev eklendi.');
      }
      S.modal = null;
      S.busy = false;
      await loadData();
    } catch (err) {
      S.busy = false;
      render();
      toast(errMsg(err));
    }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.modal) {
    S.modal = null;
    render();
  }
});

// Gün değişince (gece yarısı) ya da sekmeye geri dönülünce listeyi tazele
function refreshDay() {
  const now = L.todayISO();
  if (now !== S.today) {
    if (S.date === S.today) S.date = now;
    S.today = now;
  }
  if (S.user) scheduleReload();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshDay();
});
setInterval(() => {
  if (L.todayISO() !== S.today) refreshDay();
}, 60000);

// ---------- Başlangıç ----------

let subscribed = false;
async function afterLogin() {
  S.user = await store.getUser();
  if (!S.user) return render();
  S.loaded = false;
  render();
  if (!subscribed) {
    store.subscribe(scheduleReload);
    subscribed = true;
  }
  try {
    await loadData();
  } catch (err) {
    toast(errMsg(err));
  }
}

store.onAuth((user) => {
  if (!user && S.user) {
    S.user = null;
    render();
  }
});

await afterLogin();
