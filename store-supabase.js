import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const PAGE = 1000;

export function createSupabaseStore(url, key) {
  const sb = createClient(url, key);

  // Supabase tek seferde en fazla 1000 satır döner; hepsini sayfa sayfa çek.
  async function all(build) {
    let rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await build().range(from, from + PAGE - 1);
      if (error) throw error;
      rows = rows.concat(data);
      if (data.length < PAGE) return rows;
    }
  }

  const check = ({ data, error }) => {
    if (error) throw error;
    return data;
  };

  return {
    demo: false,

    async getUser() {
      const { data } = await sb.auth.getSession();
      return data.session?.user ?? null;
    },
    onAuth(cb) {
      sb.auth.onAuthStateChange((_event, session) => cb(session?.user ?? null));
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'E-posta veya şifre hatalı.' : error.message);
    },
    async signUp(name, email, password) {
      const { data, error } = await sb.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { full_name: name.trim() } },
      });
      if (error) throw error;
      if (!data.session) {
        throw new Error('Hesap oluşturuldu ama e-posta onayı bekleniyor. E-postanı onayla, sonra giriş yap.');
      }
    },
    async signOut() {
      await sb.auth.signOut();
    },

    listProfiles: () => all(() => sb.from('profiles').select('id, full_name').order('id')),
    listTasks: () => all(() => sb.from('tasks').select('*').order('created_at').order('id')),
    async listCompletions(cutoff) {
      const [recent, oneOffs] = await Promise.all([
        all(() => sb.from('completions').select('*').gte('period_start', cutoff).order('id')),
        // Tek seferlik görevlerin eski tamamlamaları da lazım (uyarılar yapılana kadar kalıyor)
        all(() =>
          sb.from('completions')
            .select('*, tasks!inner(recurring)')
            .eq('tasks.recurring', false)
            .lt('period_start', cutoff)
            .order('id')
        ),
      ]);
      return recent.concat(oneOffs.map(({ tasks, ...c }) => c));
    },

    async addTask(t) {
      return check(await sb.from('tasks').insert(t).select().single());
    },
    async updateTask(id, patch) {
      check(await sb.from('tasks').update(patch).eq('id', id));
    },
    async deleteTask(id, userId) {
      check(await sb.from('tasks').update({ deleted_at: new Date().toISOString(), deleted_by: userId }).eq('id', id));
    },

    async complete({ task_id, period_start, completed_on, completed_by }) {
      const { data, error } = await sb
        .from('completions')
        .insert({ task_id, period_start, completed_on, completed_by })
        .select()
        .single();
      if (error?.code === '23505') {
        // Başka biri aynı anda tik atmış: onunkini kullan
        return check(
          await sb.from('completions').select('*').eq('task_id', task_id).eq('period_start', period_start).single()
        );
      }
      if (error) throw error;
      return data;
    },
    async uncomplete(task_id, period_start) {
      check(await sb.from('completions').delete().eq('task_id', task_id).eq('period_start', period_start));
    },

    subscribe(cb) {
      sb.channel('checklist-changes')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, cb)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'completions' }, cb)
        .subscribe();
    },
  };
}
