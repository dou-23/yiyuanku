/* 衣元库云端账号与数据同步层（Supabase）。
 * 仅在 cloud-config.js 配置完整时启用；未配置时应用保持原有本地账号模式。
 * 数据表：wardrobe_items(id, user_id, data)、looks(id, user_id, data)、profiles(user_id, data)。
 */
(function () {
  const config = window.YIYUANKU_CLOUD || {};
  const enabled = Boolean(config.url && config.anonKey && window.supabase);
  const client = enabled
    ? window.supabase.createClient(config.url, config.anonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      })
    : null;
  const TABLES = { wardrobe: 'wardrobe_items', looks: 'looks', profiles: 'profiles' };

  function timeout(promise, ms, message) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); })
    ]).finally(() => clearTimeout(timer));
  }

  function fail(error) {
    const text = String(error?.message || error || '');
    if (/Invalid login credentials/i.test(text)) return new Error('账号或密码不正确；如果还没有账号，请先切换到“创建账号”。');
    if (/User already registered/i.test(text)) return new Error('这个账号已经存在，请切换到“登录”直接使用。');
    if (/Email not confirmed/i.test(text)) return new Error('该项目开启了邮箱验证，请在 Supabase 后台关闭 Confirm email 后重试。');
    if (/Failed to fetch|NetworkError|network/i.test(text)) return new Error('无法连接云端服务，请检查网络后重试。');
    if (/row-level security|permission|JWT|apikey/i.test(text)) return new Error('云端权限校验失败，请确认已执行建表与行级安全 SQL，并检查 anon key 是否填写正确。');
    return error instanceof Error ? error : new Error(text || '云端操作失败，请稍后重试。');
  }

  // 账号名不直接暴露给认证服务：用其散列构造仅用于登录的内部邮箱。
  async function emailFor(username) {
    const data = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('yiyuanku-account:' + username));
    const hex = [...new Uint8Array(data)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    return `u${hex}@yiyuanku.app`;
  }

  function toAccount(user) {
    if (!user) return null;
    return { id: user.id, username: user.user_metadata?.username || '衣元库用户', cloud: true };
  }

  async function userId() {
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) throw fail(error || new Error('云端登录状态已失效，请重新登录。'));
    return data.user.id;
  }

  window.Cloud = {
    enabled: () => enabled,

    async restore() {
      if (!enabled) return null;
      const { data, error } = await timeout(client.auth.getSession(), 20000, '云端会话恢复超时，请检查网络后刷新。');
      if (error) throw fail(error);
      return toAccount(data.session?.user);
    },

    async signUp(username, password) {
      const email = await emailFor(username);
      const { data, error } = await timeout(
        client.auth.signUp({ email, password, options: { data: { username } } }),
        25000, '云端注册响应超时，请检查网络后重试。'
      );
      if (error) throw fail(error);
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error('这个账号已经存在，请切换到“登录”直接使用。');
      }
      if (!data.session) {
        throw new Error('注册未直接生效：请在 Supabase 后台 Auth → Sign In / Up 中关闭 Confirm email（邮箱验证）后重新创建。');
      }
      return toAccount(data.user);
    },

    async signIn(username, password) {
      const email = await emailFor(username);
      const { data, error } = await timeout(
        client.auth.signInWithPassword({ email, password }),
        25000, '云端登录响应超时，请检查网络后重试。'
      );
      if (error) throw fail(error);
      return toAccount(data.user);
    },

    async signOut() {
      if (!enabled) return;
      const { error } = await client.auth.signOut();
      if (error) throw fail(error);
    },

    // 拉取当前账号全部云端数据；返回 { wardrobe, looks, profile }。
    async pullAll() {
      const uid = await userId();
      const [wardrobe, looks, profile] = await timeout(Promise.all([
        client.from(TABLES.wardrobe).select('id,data').eq('user_id', uid),
        client.from(TABLES.looks).select('id,data').eq('user_id', uid),
        client.from(TABLES.profiles).select('data').eq('user_id', uid).maybeSingle()
      ]), 30000, '云端数据读取超时，请检查网络后重试。');
      for (const result of [wardrobe, looks, profile]) if (result.error) throw fail(result.error);
      return {
        wardrobe: (wardrobe.data || []).map(row => ({ ...row.data, id: row.id })),
        looks: (looks.data || []).map(row => ({ ...row.data, id: row.id })),
        profile: profile.data?.data || null
      };
    },

    async push(store, record) {
      if (!enabled) return;
      const uid = await userId();
      const table = TABLES[store];
      const row = store === 'profiles'
        ? { user_id: uid, data: record, updated_at: new Date().toISOString() }
        : { id: record.id, user_id: uid, data: record, updated_at: new Date().toISOString() };
      const { error } = await timeout(client.from(table).upsert(row), 30000, '云端同步超时，数据已保存在本机，稍后会随下次登录恢复。');
      if (error) throw fail(error);
    },

    async remove(store, id) {
      if (!enabled || store === 'profiles') return;
      const uid = await userId();
      const { error } = await timeout(
        client.from(TABLES[store]).delete().eq('id', id).eq('user_id', uid),
        30000, '云端删除超时，请稍后重试。'
      );
      if (error) throw fail(error);
    }
  };
})();
