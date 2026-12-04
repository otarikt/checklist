// Demo modu: Supabase ayarlanmadığında veriler sadece bu tarayıcıda (localStorage) saklanır.
// Gerçek kullanım için değildir; denemek içindir.
import * as L from './logic.js';

const KEY = 'checklist-demo-v1';
const uuid = () => crypto.randomUUID();
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
};

export function createDemoStore() {
  let db = read() || { users: [], tasks: [], completions: [], session: null };
  const listeners = new Set();
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  const me = () => db.users.find((u) => u.id === db.session) || null;

  // Aynı tarayıcıdaki diğer sekmelerle senkron
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    db = read() || db;
    listeners.forEach((f) => f());
  });

  return {
    demo: true,

    async getUser() {
      return me();
    },
    onAuth() {},
    async signIn(email) {
      const u = db.users.find((x) => x.email === email.trim().toLowerCase());
      if (!u) throw new Error('Bu e-postayla kayıtlı kullanıcı yok. Önce kayıt ol.');
      db.session = u.id;
      save();
    },
    async signUp(name, email) {
      email = email.trim().toLowerCase();
      if (db.users.some((u) => u.email === email)) throw new Error('Bu e-posta zaten kayıtlı.');
      const u = { id: uuid(), email, full_name: name.trim() };
      db.users.push(u);
      db.session = u.id;
      save();
    },
    async signOut() {
      db.session = null;
      save();
    },

    async listProfiles() {
      return db.users.map(({ id, full_name }) => ({ id, full_name }));
    },
    async listTasks() {
      return db.tasks.map((t) => ({ ...t }));
    },
    async listCompletions() {
      return db.completions.map((c) => ({ ...c }));
    },

    async addTask(t) {
      const row = {
        id: uuid(), description: '', created_by: db.session, created_at: new Date().toISOString(),
        deleted_at: null, deleted_by: null, ...t,
      };
      db.tasks.push(row);
      save();
      return { ...row };
    },
    async updateTask(id, patch) {
      Object.assign(db.tasks.find((t) => t.id === id), patch);
      save();
    },
    async deleteTask(id, userId) {
      Object.assign(db.tasks.find((t) => t.id === id), { deleted_at: new Date().toISOString(), deleted_by: userId });
      save();
    },

    async complete(c) {
      const existing = db.completions.find((x) => x.task_id === c.task_id && x.period_start === c.period_start);
      if (existing) return { ...existing };
      const row = { ...c, id: uuid(), completed_at: new Date().toISOString() };
      db.completions.push(row);
      save();
      return { ...row };
    },
    async uncomplete(task_id, period_start) {
      db.completions = db.completions.filter((x) => !(x.task_id === task_id && x.period_start === period_start));
      save();
    },

    subscribe(cb) {
      listeners.add(cb);
    },

    // Demo için örnek görevler (geçen haftadan ve geçen aydan kalanlar dahil)
    async seed() {
      const today = L.todayISO();
      const back = (days) => new Date(Date.now() - days * 86400000).toISOString();
      const add = (title, scope, recurring, period_start, description = '', created_at = back(40)) =>
        this.addTask({ title, scope, recurring, period_start, description, created_at });
      await add('Kasayı say ve kapanışı yap', 'day', true, L.addDays(today, -40));
      await add('Mesajlara ve e-postalara dön', 'day', true, L.addDays(today, -40));
      await add('Vitrini düzenle', 'day', true, L.addDays(today, -40), 'Sabah açılışta');
      await add('Tedarikçiyi ara', 'day', false, today, 'Yeni fiyat listesini iste');
      await add('Stok sayımı', 'week', true, L.addDays(today, -40));
      await add('Sosyal medya için 3 paylaşım hazırla', 'week', false, L.mondayOf(today));
      await add('Depoyu temizle', 'week', false, L.mondayOf(today));
      await add('Eski faturaları arşivle', 'week', false, L.addDays(L.mondayOf(today), -7));
      await add('Kira ve faturaları öde', 'month', true, L.addDays(today, -40));
      await add('Aylık satış raporunu çıkar', 'month', false, L.monthStart(today));
      await add('Muhasebeciye evrak gönder', 'month', false, L.addMonths(today, -1));
      const t = db.tasks;
      const yesterday = L.addDays(today, -1);
      const tick = (task, period, on) =>
        this.complete({ task_id: task.id, period_start: period, completed_on: on, completed_by: db.session });
      await tick(t[0], yesterday, yesterday);
      await tick(t[2], yesterday, yesterday);
      if (yesterday >= L.mondayOf(today)) await tick(t[6], L.mondayOf(today), yesterday);
      await tick(t[4], L.addDays(L.mondayOf(today), -7), L.addDays(L.mondayOf(today), -3));
    },
  };
}
