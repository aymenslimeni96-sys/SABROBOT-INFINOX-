import { sanitizeExternalHttpUrl } from '../shared/urlSafety.ts';
import {
  db,
  getGuildSettings,
  getLogConfig,
  getProtectionConfig,
  getRoleAutomation,
  getTicketConfig,
  getWelcomeConfig,
  upsertGuildSettings,
  upsertLogConfig,
  upsertProtectionConfig,
  upsertRoleAutomation,
  upsertTicketConfig,
  upsertWelcomeConfig,
} from './db.ts';

db.exec(`
  CREATE TABLE IF NOT EXISTS store_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_store_cat_guild ON store_categories(guild_id);

  CREATE TABLE IF NOT EXISTS store_products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    category_id INTEGER,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    price REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'SAR',
    stock INTEGER NOT NULL DEFAULT 0,
    role_reward_id TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    sales_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_store_prod_guild ON store_products(guild_id);

  CREATE TABLE IF NOT EXISTS store_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    product_id INTEGER NOT NULL,
    product_name TEXT NOT NULL,
    buyer_user_id TEXT NOT NULL,
    buyer_username TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    total_price REAL NOT NULL DEFAULT 0,
    currency TEXT NOT NULL DEFAULT 'SAR',
    status TEXT NOT NULL DEFAULT 'pending',
    notes TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_store_ord_guild ON store_orders(guild_id, created_at);

  CREATE TABLE IF NOT EXISTS economy_configs (
    guild_id TEXT PRIMARY KEY,
    xp_enabled INTEGER NOT NULL DEFAULT 1,
    xp_per_message INTEGER NOT NULL DEFAULT 15,
    xp_cooldown_seconds INTEGER NOT NULL DEFAULT 30,
    levelup_channel_id TEXT NOT NULL DEFAULT '',
    levelup_message TEXT NOT NULL DEFAULT 'مبروك {user}! ارتقيت إلى المستوى {level}!',
    currency_enabled INTEGER NOT NULL DEFAULT 1,
    currency_name TEXT NOT NULL DEFAULT 'ذهب',
    currency_symbol TEXT NOT NULL DEFAULT '🪙',
    daily_reward INTEGER NOT NULL DEFAULT 150,
    points_per_message INTEGER NOT NULL DEFAULT 5,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS member_wallets (
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    xp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 1,
    balance INTEGER NOT NULL DEFAULT 0,
    messages_count INTEGER NOT NULL DEFAULT 0,
    last_xp_at INTEGER NOT NULL DEFAULT 0,
    last_daily_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_wallets_guild_xp ON member_wallets(guild_id, xp DESC);

  CREATE TABLE IF NOT EXISTS level_role_rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    level INTEGER NOT NULL,
    role_id TEXT NOT NULL,
    role_name TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_level_rewards_guild ON level_role_rewards(guild_id, level);

  CREATE TABLE IF NOT EXISTS economy_shop_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL DEFAULT 100,
    role_id TEXT NOT NULL DEFAULT '',
    stock INTEGER NOT NULL DEFAULT -1,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS giveaways (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    prize TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    winners_count INTEGER NOT NULL DEFAULT 1,
    ends_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    winner_ids_json TEXT NOT NULL DEFAULT '[]',
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_giveaways_guild ON giveaways(guild_id, status);

  CREATE TABLE IF NOT EXISTS giveaway_entries (
    giveaway_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    entered_at INTEGER NOT NULL,
    PRIMARY KEY (giveaway_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS suggestion_configs (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    channel_id TEXT NOT NULL DEFAULT '',
    require_thread INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    message_id TEXT,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    content TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    admin_note TEXT NOT NULL DEFAULT '',
    upvotes INTEGER NOT NULL DEFAULT 0,
    downvotes INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_suggestions_guild ON suggestions(guild_id, created_at);

  CREATE TABLE IF NOT EXISTS suggestion_votes (
    suggestion_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    vote TEXT NOT NULL,
    PRIMARY KEY (suggestion_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS application_forms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    questions_json TEXT NOT NULL DEFAULT '[]',
    review_channel_id TEXT NOT NULL DEFAULT '',
    panel_channel_id TEXT NOT NULL DEFAULT '',
    panel_message_id TEXT,
    reward_role_id TEXT NOT NULL DEFAULT '',
    active INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS application_submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    form_id INTEGER NOT NULL,
    form_title TEXT NOT NULL,
    applicant_id TEXT NOT NULL,
    applicant_name TEXT NOT NULL,
    answers_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    reviewed_by TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_apps_sub_guild ON application_submissions(guild_id, created_at);

  CREATE TABLE IF NOT EXISTS review_configs (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    channel_id TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    rating INTEGER NOT NULL DEFAULT 5,
    comment TEXT NOT NULL,
    target_label TEXT NOT NULL DEFAULT 'السيرفر',
    discord_message_id TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_reviews_guild ON reviews(guild_id, created_at);

  CREATE TABLE IF NOT EXISTS auto_replies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    trigger_text TEXT NOT NULL,
    match_type TEXT NOT NULL DEFAULT 'contains',
    response_text TEXT NOT NULL,
    use_embed INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    uses_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_autoreply_guild ON auto_replies(guild_id);

  CREATE TABLE IF NOT EXISTS custom_commands (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    command_name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    response_text TEXT NOT NULL,
    use_embed INTEGER NOT NULL DEFAULT 1,
    required_role_id TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    uses_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_customcmd_guild ON custom_commands(guild_id);

  CREATE TABLE IF NOT EXISTS member_warnings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    username TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    moderator_name TEXT NOT NULL,
    reason TEXT NOT NULL,
    action_taken TEXT NOT NULL DEFAULT 'warn',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_warnings_guild ON member_warnings(guild_id, created_at);

  CREATE TABLE IF NOT EXISTS scheduled_announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    channel_id TEXT NOT NULL,
    channel_name TEXT NOT NULL,
    title TEXT,
    content TEXT NOT NULL,
    use_embed INTEGER NOT NULL DEFAULT 1,
    mention_type TEXT NOT NULL DEFAULT 'none',
    embed_color TEXT NOT NULL DEFAULT '#C9A227',
    scheduled_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'scheduled',
    message_id TEXT,
    error_message TEXT,
    created_by_id TEXT NOT NULL,
    created_by_name TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sched_ann ON scheduled_announcements(status, scheduled_at);

  CREATE TABLE IF NOT EXISTS server_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    channel_id TEXT NOT NULL,
    mention_role_id TEXT NOT NULL DEFAULT '',
    event_at INTEGER NOT NULL,
    remind_before_minutes INTEGER NOT NULL DEFAULT 15,
    reminder_sent INTEGER NOT NULL DEFAULT 0,
    discord_event_id TEXT,
    status TEXT NOT NULL DEFAULT 'upcoming',
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_events_guild ON server_events(guild_id, event_at);

  CREATE TABLE IF NOT EXISTS activity_daily (
    guild_id TEXT NOT NULL,
    day_key TEXT NOT NULL,
    messages_count INTEGER NOT NULL DEFAULT 0,
    joins_count INTEGER NOT NULL DEFAULT 0,
    commands_count INTEGER NOT NULL DEFAULT 0,
    xp_earned INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, day_key)
  );

  CREATE TABLE IF NOT EXISTS server_backups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_by TEXT NOT NULL,
    snapshot_json TEXT NOT NULL,
    channels_count INTEGER NOT NULL DEFAULT 0,
    roles_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_backups_guild ON server_backups(guild_id, created_at);

  CREATE TABLE IF NOT EXISTS backup_schedules (
    guild_id TEXT PRIMARY KEY,
    enabled INTEGER NOT NULL DEFAULT 0,
    interval_hours INTEGER NOT NULL DEFAULT 24,
    max_keep INTEGER NOT NULL DEFAULT 10,
    last_backup_at INTEGER NOT NULL DEFAULT 0,
    next_backup_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS backup_restore_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    backup_id INTEGER NOT NULL,
    backup_name TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    safe_mode INTEGER NOT NULL DEFAULT 1,
    summary_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'completed',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_restore_logs_guild ON backup_restore_logs(guild_id, created_at);

  CREATE TABLE IF NOT EXISTS security_incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'warning',
    event_type TEXT NOT NULL,
    actor_id TEXT,
    actor_name TEXT,
    target_id TEXT,
    target_name TEXT,
    details TEXT NOT NULL DEFAULT '',
    action_taken TEXT NOT NULL DEFAULT '',
    resolved INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_incidents_guild ON security_incidents(guild_id, created_at);
`);

try {
  db.exec(`ALTER TABLE server_backups ADD COLUMN backup_type TEXT NOT NULL DEFAULT 'manual'`);
} catch {
  // column exists
}
try {
  db.exec(`ALTER TABLE server_backups ADD COLUMN categories_count INTEGER NOT NULL DEFAULT 0`);
} catch {
  // column exists
}

// ==========================================
// Store CRUD
// ==========================================

export interface StoreCategory {
  id: number;
  guild_id: string;
  name: string;
  description: string;
  sort_order: number;
  created_at: number;
}

export interface StoreProduct {
  id: number;
  guild_id: string;
  category_id: number | null;
  name: string;
  description: string;
  image_url: string;
  price: number;
  currency: string;
  stock: number;
  role_reward_id: string;
  active: number;
  sales_count: number;
  created_at: number;
}

export interface StoreOrder {
  id: number;
  guild_id: string;
  product_id: number;
  product_name: string;
  buyer_user_id: string;
  buyer_username: string;
  quantity: number;
  total_price: number;
  currency: string;
  status: string;
  notes: string;
  created_at: number;
  updated_at: number;
}

export function listStoreCategories(guildId: string): StoreCategory[] {
  return db
    .prepare('SELECT * FROM store_categories WHERE guild_id = ? ORDER BY sort_order ASC, id DESC')
    .all(guildId) as StoreCategory[];
}

export function createStoreCategory(guildId: string, name: string, description = ''): StoreCategory {
  const info = db
    .prepare('INSERT INTO store_categories (guild_id, name, description, sort_order, created_at) VALUES (?, ?, ?, 0, ?)')
    .run(guildId, name.trim().slice(0, 80), description.trim().slice(0, 300), Date.now());
  return db.prepare('SELECT * FROM store_categories WHERE id = ?').get(info.lastInsertRowid) as StoreCategory;
}

export function deleteStoreCategory(guildId: string, id: number): void {
  db.prepare('UPDATE store_products SET category_id = NULL WHERE guild_id = ? AND category_id = ?').run(guildId, id);
  db.prepare('DELETE FROM store_categories WHERE guild_id = ? AND id = ?').run(guildId, id);
}

export function listStoreProducts(guildId: string): StoreProduct[] {
  return db
    .prepare('SELECT * FROM store_products WHERE guild_id = ? ORDER BY id DESC')
    .all(guildId) as StoreProduct[];
}

export function getStoreProduct(guildId: string, id: number): StoreProduct | null {
  return (db.prepare('SELECT * FROM store_products WHERE guild_id = ? AND id = ?').get(guildId, id) as StoreProduct | undefined) || null;
}

export function createStoreProduct(
  guildId: string,
  data: Partial<StoreProduct>,
): StoreProduct {
  const info = db
    .prepare(`
      INSERT INTO store_products (
        guild_id, category_id, name, description, image_url, price, currency,
        stock, role_reward_id, active, sales_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `)
    .run(
      guildId,
      data.category_id ?? null,
      String(data.name || 'منتج').trim().slice(0, 120),
      String(data.description || '').slice(0, 1000),
      sanitizeExternalHttpUrl(data.image_url, 500),
      Math.max(0, Number(data.price || 0)),
      String(data.currency || 'SAR').slice(0, 10),
      Math.max(0, Math.round(Number(data.stock ?? 10))),
      String(data.role_reward_id || ''),
      data.active === 0 ? 0 : 1,
      Date.now(),
    );
  return db.prepare('SELECT * FROM store_products WHERE id = ?').get(info.lastInsertRowid) as StoreProduct;
}

export function updateStoreProduct(
  guildId: string,
  id: number,
  data: Partial<StoreProduct>,
): StoreProduct | null {
  const existing = getStoreProduct(guildId, id);
  if (!existing) return null;
  db.prepare(`
    UPDATE store_products SET
      category_id = ?, name = ?, description = ?, image_url = ?,
      price = ?, currency = ?, stock = ?, role_reward_id = ?, active = ?
    WHERE guild_id = ? AND id = ?
  `).run(
    data.category_id !== undefined ? data.category_id : existing.category_id,
    data.name !== undefined ? String(data.name).trim().slice(0, 120) : existing.name,
    data.description !== undefined ? String(data.description).slice(0, 1000) : existing.description,
    data.image_url !== undefined ? sanitizeExternalHttpUrl(data.image_url, 500) : existing.image_url,
    data.price !== undefined ? Math.max(0, Number(data.price)) : existing.price,
    data.currency !== undefined ? String(data.currency).slice(0, 10) : existing.currency,
    data.stock !== undefined ? Math.max(0, Math.round(Number(data.stock))) : existing.stock,
    data.role_reward_id !== undefined ? String(data.role_reward_id) : existing.role_reward_id,
    data.active !== undefined ? (data.active ? 1 : 0) : existing.active,
    guildId,
    id,
  );
  return getStoreProduct(guildId, id);
}

export function deleteStoreProduct(guildId: string, id: number): void {
  db.prepare('DELETE FROM store_products WHERE guild_id = ? AND id = ?').run(guildId, id);
}

export function listStoreOrders(guildId: string): StoreOrder[] {
  return db
    .prepare('SELECT * FROM store_orders WHERE guild_id = ? ORDER BY created_at DESC LIMIT 150')
    .all(guildId) as StoreOrder[];
}

export function createStoreOrder(
  guildId: string,
  product: StoreProduct,
  buyerUserId: string,
  buyerUsername: string,
  quantity = 1,
  notes = '',
): StoreOrder {
  const now = Date.now();
  const qty = Math.max(1, Math.round(quantity));
  const total = Number((product.price * qty).toFixed(2));
  const info = db
    .prepare(`
      INSERT INTO store_orders (
        guild_id, product_id, product_name, buyer_user_id, buyer_username,
        quantity, total_price, currency, status, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
    `)
    .run(
      guildId,
      product.id,
      product.name,
      buyerUserId,
      buyerUsername,
      qty,
      total,
      product.currency,
      notes.slice(0, 500),
      now,
      now,
    );
  return db.prepare('SELECT * FROM store_orders WHERE id = ?').get(info.lastInsertRowid) as StoreOrder;
}

export function updateStoreOrderStatus(
  guildId: string,
  orderId: number,
  status: 'pending' | 'completed' | 'cancelled',
): StoreOrder | null {
  const order = db
    .prepare('SELECT * FROM store_orders WHERE guild_id = ? AND id = ?')
    .get(guildId, orderId) as StoreOrder | undefined;
  if (!order) return null;

  if (status === 'completed' && order.status !== 'completed') {
    db.prepare(
      'UPDATE store_products SET stock = MAX(0, stock - ?), sales_count = sales_count + ? WHERE guild_id = ? AND id = ?',
    ).run(order.quantity, order.quantity, guildId, order.product_id);
  } else if (status !== 'completed' && order.status === 'completed') {
    // Undo the sale so completing the same order again does not count it twice
    db.prepare(
      'UPDATE store_products SET stock = stock + ?, sales_count = MAX(0, sales_count - ?) WHERE guild_id = ? AND id = ?',
    ).run(order.quantity, order.quantity, guildId, order.product_id);
  }

  db.prepare('UPDATE store_orders SET status = ?, updated_at = ? WHERE guild_id = ? AND id = ?').run(
    status,
    Date.now(),
    guildId,
    orderId,
  );
  return db.prepare('SELECT * FROM store_orders WHERE id = ?').get(orderId) as StoreOrder;
}

export function getStoreAnalytics(guildId: string) {
  const products = listStoreProducts(guildId);
  const orders = listStoreOrders(guildId);
  const completedOrders = orders.filter((o) => o.status === 'completed');
  const totalRevenue = completedOrders.reduce((acc, o) => acc + o.total_price, 0);
  const pendingOrders = orders.filter((o) => o.status === 'pending').length;
  const lowStockCount = products.filter((p) => p.active === 1 && p.stock <= 3).length;
  return {
    totalProducts: products.length,
    activeProducts: products.filter((p) => p.active === 1).length,
    totalOrders: orders.length,
    completedOrders: completedOrders.length,
    pendingOrders,
    totalRevenue: Number(totalRevenue.toFixed(2)),
    lowStockCount,
  };
}

// ==========================================
// Economy, XP & Levels CRUD
// ==========================================

export interface EconomyConfig {
  guild_id: string;
  xp_enabled: number;
  xp_per_message: number;
  xp_cooldown_seconds: number;
  levelup_channel_id: string;
  levelup_message: string;
  currency_enabled: number;
  currency_name: string;
  currency_symbol: string;
  daily_reward: number;
  points_per_message: number;
  updated_at: number;
}

export interface MemberWallet {
  guild_id: string;
  user_id: string;
  username: string;
  xp: number;
  level: number;
  balance: number;
  messages_count: number;
  last_xp_at: number;
  last_daily_at: number;
}

export interface LevelRoleReward {
  id: number;
  guild_id: string;
  level: number;
  role_id: string;
  role_name: string;
}

export interface EconomyShopItem {
  id: number;
  guild_id: string;
  name: string;
  description: string;
  price: number;
  role_id: string;
  stock: number;
  created_at: number;
}

export function getEconomyConfig(guildId: string): EconomyConfig {
  const existing = db
    .prepare('SELECT * FROM economy_configs WHERE guild_id = ?')
    .get(guildId) as EconomyConfig | undefined;
  if (existing) return existing;
  const defaults: EconomyConfig = {
    guild_id: guildId,
    xp_enabled: 1,
    xp_per_message: 15,
    xp_cooldown_seconds: 30,
    levelup_channel_id: '',
    levelup_message: 'مبروك {user}! ارتقيت إلى المستوى {level}!',
    currency_enabled: 1,
    currency_name: 'ذهب',
    currency_symbol: '🪙',
    daily_reward: 150,
    points_per_message: 5,
    updated_at: Date.now(),
  };
  db.prepare(`
    INSERT INTO economy_configs (
      guild_id, xp_enabled, xp_per_message, xp_cooldown_seconds, levelup_channel_id,
      levelup_message, currency_enabled, currency_name, currency_symbol, daily_reward,
      points_per_message, updated_at
    ) VALUES (
      @guild_id, @xp_enabled, @xp_per_message, @xp_cooldown_seconds, @levelup_channel_id,
      @levelup_message, @currency_enabled, @currency_name, @currency_symbol, @daily_reward,
      @points_per_message, @updated_at
    )
  `).run(defaults);
  return defaults;
}

export function upsertEconomyConfig(guildId: string, data: Partial<EconomyConfig>): EconomyConfig {
  const cur = getEconomyConfig(guildId);
  const next: EconomyConfig = {
    ...cur,
    xp_enabled: data.xp_enabled !== undefined ? (data.xp_enabled ? 1 : 0) : cur.xp_enabled,
    xp_per_message:
      typeof data.xp_per_message === 'number'
        ? Math.max(1, Math.min(500, Math.round(data.xp_per_message)))
        : cur.xp_per_message,
    xp_cooldown_seconds:
      typeof data.xp_cooldown_seconds === 'number'
        ? Math.max(5, Math.min(600, Math.round(data.xp_cooldown_seconds)))
        : cur.xp_cooldown_seconds,
    levelup_channel_id:
      typeof data.levelup_channel_id === 'string' ? data.levelup_channel_id : cur.levelup_channel_id,
    levelup_message:
      typeof data.levelup_message === 'string' ? data.levelup_message.slice(0, 500) : cur.levelup_message,
    currency_enabled:
      data.currency_enabled !== undefined ? (data.currency_enabled ? 1 : 0) : cur.currency_enabled,
    currency_name:
      typeof data.currency_name === 'string' && data.currency_name.trim()
        ? data.currency_name.trim().slice(0, 30)
        : cur.currency_name,
    currency_symbol:
      typeof data.currency_symbol === 'string' && data.currency_symbol.trim()
        ? data.currency_symbol.trim().slice(0, 10)
        : cur.currency_symbol,
    daily_reward:
      typeof data.daily_reward === 'number'
        ? Math.max(1, Math.min(100000, Math.round(data.daily_reward)))
        : cur.daily_reward,
    points_per_message:
      typeof data.points_per_message === 'number'
        ? Math.max(0, Math.min(500, Math.round(data.points_per_message)))
        : cur.points_per_message,
    updated_at: Date.now(),
  };
  db.prepare(`
    UPDATE economy_configs SET
      xp_enabled = @xp_enabled, xp_per_message = @xp_per_message,
      xp_cooldown_seconds = @xp_cooldown_seconds, levelup_channel_id = @levelup_channel_id,
      levelup_message = @levelup_message, currency_enabled = @currency_enabled,
      currency_name = @currency_name, currency_symbol = @currency_symbol,
      daily_reward = @daily_reward, points_per_message = @points_per_message,
      updated_at = @updated_at
    WHERE guild_id = @guild_id
  `).run(next);
  return next;
}

export function getOrCreateWallet(guildId: string, userId: string, username: string): MemberWallet {
  const existing = db
    .prepare('SELECT * FROM member_wallets WHERE guild_id = ? AND user_id = ?')
    .get(guildId, userId) as MemberWallet | undefined;
  if (existing) {
    if (username && existing.username !== username) {
      db.prepare('UPDATE member_wallets SET username = ? WHERE guild_id = ? AND user_id = ?').run(
        username,
        guildId,
        userId,
      );
      existing.username = username;
    }
    return existing;
  }
  const created: MemberWallet = {
    guild_id: guildId,
    user_id: userId,
    username: username || userId,
    xp: 0,
    level: 1,
    balance: 0,
    messages_count: 0,
    last_xp_at: 0,
    last_daily_at: 0,
  };
  db.prepare(`
    INSERT INTO member_wallets (
      guild_id, user_id, username, xp, level, balance, messages_count, last_xp_at, last_daily_at
    ) VALUES (
      @guild_id, @user_id, @username, @xp, @level, @balance, @messages_count, @last_xp_at, @last_daily_at
    )
  `).run(created);
  return created;
}

export function xpRequiredForLevel(level: number): number {
  return level * level * 100;
}

export function adjustMemberWallet(
  guildId: string,
  userId: string,
  username: string,
  deltaBalance: number,
  deltaXp: number,
): MemberWallet {
  const w = getOrCreateWallet(guildId, userId, username);
  const nextBalance = Math.max(0, w.balance + Math.round(deltaBalance));
  const nextXp = Math.max(0, w.xp + Math.round(deltaXp));
  let nextLevel = 1;
  while (nextXp >= xpRequiredForLevel(nextLevel + 1)) {
    nextLevel++;
  }
  db.prepare(
    'UPDATE member_wallets SET balance = ?, xp = ?, level = ? WHERE guild_id = ? AND user_id = ?',
  ).run(nextBalance, nextXp, nextLevel, guildId, userId);
  return getOrCreateWallet(guildId, userId, username);
}

export function listLeaderboard(guildId: string, sortBy: 'xp' | 'balance' = 'xp'): MemberWallet[] {
  const col = sortBy === 'balance' ? 'balance' : 'xp';
  return db
    .prepare(`SELECT * FROM member_wallets WHERE guild_id = ? ORDER BY ${col} DESC LIMIT 50`)
    .all(guildId) as MemberWallet[];
}

export function listLevelRewards(guildId: string): LevelRoleReward[] {
  return db
    .prepare('SELECT * FROM level_role_rewards WHERE guild_id = ? ORDER BY level ASC')
    .all(guildId) as LevelRoleReward[];
}

export function addLevelReward(guildId: string, level: number, roleId: string, roleName: string): LevelRoleReward {
  const info = db
    .prepare('INSERT INTO level_role_rewards (guild_id, level, role_id, role_name) VALUES (?, ?, ?, ?)')
    .run(guildId, Math.max(1, Math.round(level)), roleId, roleName);
  return db.prepare('SELECT * FROM level_role_rewards WHERE id = ?').get(info.lastInsertRowid) as LevelRoleReward;
}

export function deleteLevelReward(guildId: string, id: number): void {
  db.prepare('DELETE FROM level_role_rewards WHERE guild_id = ? AND id = ?').run(guildId, id);
}

export function listEconomyShopItems(guildId: string): EconomyShopItem[] {
  return db
    .prepare('SELECT * FROM economy_shop_items WHERE guild_id = ? ORDER BY price ASC')
    .all(guildId) as EconomyShopItem[];
}

export function createEconomyShopItem(
  guildId: string,
  name: string,
  description: string,
  price: number,
  roleId: string,
  stock: number,
): EconomyShopItem {
  const info = db
    .prepare(
      'INSERT INTO economy_shop_items (guild_id, name, description, price, role_id, stock, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .run(guildId, name.trim().slice(0, 100), description.slice(0, 400), Math.max(1, Math.round(price)), roleId, stock, Date.now());
  return db.prepare('SELECT * FROM economy_shop_items WHERE id = ?').get(info.lastInsertRowid) as EconomyShopItem;
}

export function deleteEconomyShopItem(guildId: string, id: number): void {
  db.prepare('DELETE FROM economy_shop_items WHERE guild_id = ? AND id = ?').run(guildId, id);
}

// ==========================================
// Giveaways CRUD
// ==========================================

export interface GiveawayRecord {
  id: number;
  guild_id: string;
  channel_id: string;
  message_id: string | null;
  prize: string;
  description: string;
  winners_count: number;
  ends_at: number;
  status: string;
  winner_ids_json: string;
  created_by: string;
  created_at: number;
  entries_count?: number;
}

export function listGiveaways(guildId: string): GiveawayRecord[] {
  const rows = db
    .prepare('SELECT * FROM giveaways WHERE guild_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(guildId) as GiveawayRecord[];
  return rows.map((g) => {
    const cnt = (
      db.prepare('SELECT COUNT(*) as cnt FROM giveaway_entries WHERE giveaway_id = ?').get(g.id) as { cnt: number }
    ).cnt;
    return { ...g, entries_count: cnt };
  });
}

export function createGiveawayRecord(data: Omit<GiveawayRecord, 'id' | 'entries_count'>): GiveawayRecord {
  const info = db
    .prepare(`
      INSERT INTO giveaways (
        guild_id, channel_id, message_id, prize, description, winners_count,
        ends_at, status, winner_ids_json, created_by, created_at
      ) VALUES (
        @guild_id, @channel_id, @message_id, @prize, @description, @winners_count,
        @ends_at, @status, @winner_ids_json, @created_by, @created_at
      )
    `)
    .run(data);
  return {
    ...(db.prepare('SELECT * FROM giveaways WHERE id = ?').get(info.lastInsertRowid) as GiveawayRecord),
    entries_count: 0,
  };
}

export function setGiveawayMessageId(giveawayId: number, messageId: string): void {
  db.prepare('UPDATE giveaways SET message_id = ? WHERE id = ?').run(messageId, giveawayId);
}

export function deleteGiveawayRecord(guildId: string, giveawayId: number): void {
  db.prepare('DELETE FROM giveaways WHERE guild_id = ? AND id = ?').run(guildId, giveawayId);
}

export function addGiveawayEntry(giveawayId: number, userId: string, username: string): boolean {
  const res = db
    .prepare('INSERT OR IGNORE INTO giveaway_entries (giveaway_id, user_id, username, entered_at) VALUES (?, ?, ?, ?)')
    .run(giveawayId, userId, username, Date.now());
  return res.changes > 0;
}

export function listGiveawayEntries(giveawayId: number): Array<{ user_id: string; username: string }> {
  return db
    .prepare('SELECT user_id, username FROM giveaway_entries WHERE giveaway_id = ?')
    .all(giveawayId) as Array<{ user_id: string; username: string }>;
}

export function completeGiveaway(giveawayId: number, winnerIds: string[]): GiveawayRecord | null {
  db.prepare("UPDATE giveaways SET status = 'ended', winner_ids_json = ? WHERE id = ?").run(
    JSON.stringify(winnerIds),
    giveawayId,
  );
  return (db.prepare('SELECT * FROM giveaways WHERE id = ?').get(giveawayId) as GiveawayRecord | undefined) || null;
}

export function listDueGiveaways(now: number): GiveawayRecord[] {
  return db
    .prepare("SELECT * FROM giveaways WHERE status = 'active' AND ends_at <= ?")
    .all(now) as GiveawayRecord[];
}

// ==========================================
// Suggestions, Applications, Reviews
// ==========================================

export function getSuggestionConfig(guildId: string) {
  const existing = db.prepare('SELECT * FROM suggestion_configs WHERE guild_id = ?').get(guildId) as
    | { guild_id: string; enabled: number; channel_id: string; require_thread: number; updated_at: number }
    | undefined;
  if (existing) return existing;
  const def = { guild_id: guildId, enabled: 0, channel_id: '', require_thread: 1, updated_at: Date.now() };
  db.prepare(
    'INSERT INTO suggestion_configs (guild_id, enabled, channel_id, require_thread, updated_at) VALUES (@guild_id, @enabled, @channel_id, @require_thread, @updated_at)',
  ).run(def);
  return def;
}

export function upsertSuggestionConfig(guildId: string, data: { enabled?: number; channel_id?: string; require_thread?: number }) {
  const cur = getSuggestionConfig(guildId);
  const next = {
    guild_id: guildId,
    enabled: data.enabled !== undefined ? (data.enabled ? 1 : 0) : cur.enabled,
    channel_id: typeof data.channel_id === 'string' ? data.channel_id : cur.channel_id,
    require_thread: data.require_thread !== undefined ? (data.require_thread ? 1 : 0) : cur.require_thread,
    updated_at: Date.now(),
  };
  db.prepare(
    'UPDATE suggestion_configs SET enabled = @enabled, channel_id = @channel_id, require_thread = @require_thread, updated_at = @updated_at WHERE guild_id = @guild_id',
  ).run(next);
  return next;
}

export interface SuggestionRecord {
  id: number;
  guild_id: string;
  channel_id: string;
  message_id: string | null;
  author_id: string;
  author_name: string;
  content: string;
  status: string;
  admin_note: string;
  upvotes: number;
  downvotes: number;
  created_at: number;
}

export function listSuggestions(guildId: string): SuggestionRecord[] {
  return db
    .prepare('SELECT * FROM suggestions WHERE guild_id = ? ORDER BY created_at DESC LIMIT 80')
    .all(guildId) as SuggestionRecord[];
}

export function createSuggestionRecord(data: Omit<SuggestionRecord, 'id'>): SuggestionRecord {
  const info = db
    .prepare(`
      INSERT INTO suggestions (
        guild_id, channel_id, message_id, author_id, author_name,
        content, status, admin_note, upvotes, downvotes, created_at
      ) VALUES (
        @guild_id, @channel_id, @message_id, @author_id, @author_name,
        @content, @status, @admin_note, @upvotes, @downvotes, @created_at
      )
    `)
    .run(data);
  return db.prepare('SELECT * FROM suggestions WHERE id = ?').get(info.lastInsertRowid) as SuggestionRecord;
}

export function voteSuggestion(suggestionId: number, userId: string, vote: 'up' | 'down'): SuggestionRecord | null {
  db.prepare(
    'INSERT INTO suggestion_votes (suggestion_id, user_id, vote) VALUES (?, ?, ?) ON CONFLICT(suggestion_id, user_id) DO UPDATE SET vote = excluded.vote',
  ).run(suggestionId, userId, vote);
  const up = (
    db.prepare("SELECT COUNT(*) as cnt FROM suggestion_votes WHERE suggestion_id = ? AND vote = 'up'").get(suggestionId) as { cnt: number }
  ).cnt;
  const down = (
    db.prepare("SELECT COUNT(*) as cnt FROM suggestion_votes WHERE suggestion_id = ? AND vote = 'down'").get(suggestionId) as { cnt: number }
  ).cnt;
  db.prepare('UPDATE suggestions SET upvotes = ?, downvotes = ? WHERE id = ?').run(up, down, suggestionId);
  return (db.prepare('SELECT * FROM suggestions WHERE id = ?').get(suggestionId) as SuggestionRecord | undefined) || null;
}

export function updateSuggestionStatus(
  guildId: string,
  id: number,
  status: 'pending' | 'approved' | 'rejected',
  adminNote = '',
): SuggestionRecord | null {
  db.prepare('UPDATE suggestions SET status = ?, admin_note = ? WHERE guild_id = ? AND id = ?').run(
    status,
    adminNote.slice(0, 400),
    guildId,
    id,
  );
  return (db.prepare('SELECT * FROM suggestions WHERE id = ?').get(id) as SuggestionRecord | undefined) || null;
}

export interface ApplicationFormRecord {
  id: number;
  guild_id: string;
  title: string;
  description: string;
  questions_json: string;
  review_channel_id: string;
  panel_channel_id: string;
  panel_message_id: string | null;
  reward_role_id: string;
  active: number;
  created_at: number;
}

export interface ApplicationSubmissionRecord {
  id: number;
  guild_id: string;
  form_id: number;
  form_title: string;
  applicant_id: string;
  applicant_name: string;
  answers_json: string;
  status: string;
  reviewed_by: string | null;
  created_at: number;
}

export function listApplicationForms(guildId: string): ApplicationFormRecord[] {
  return db
    .prepare('SELECT * FROM application_forms WHERE guild_id = ? ORDER BY created_at DESC')
    .all(guildId) as ApplicationFormRecord[];
}

export function createApplicationForm(
  guildId: string,
  data: {
    title: string;
    description: string;
    questions: string[];
    review_channel_id: string;
    panel_channel_id: string;
    reward_role_id: string;
  },
): ApplicationFormRecord {
  const info = db
    .prepare(`
      INSERT INTO application_forms (
        guild_id, title, description, questions_json, review_channel_id,
        panel_channel_id, panel_message_id, reward_role_id, active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 1, ?)
    `)
    .run(
      guildId,
      data.title.trim().slice(0, 120),
      data.description.slice(0, 500),
      JSON.stringify(data.questions.slice(0, 5)),
      data.review_channel_id,
      data.panel_channel_id,
      data.reward_role_id,
      Date.now(),
    );
  return db.prepare('SELECT * FROM application_forms WHERE id = ?').get(info.lastInsertRowid) as ApplicationFormRecord;
}

export function deleteApplicationForm(guildId: string, id: number): void {
  db.prepare('DELETE FROM application_forms WHERE guild_id = ? AND id = ?').run(guildId, id);
}

export function listApplicationSubmissions(guildId: string): ApplicationSubmissionRecord[] {
  return db
    .prepare('SELECT * FROM application_submissions WHERE guild_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(guildId) as ApplicationSubmissionRecord[];
}

export function createApplicationSubmission(
  guildId: string,
  form: ApplicationFormRecord,
  applicantId: string,
  applicantName: string,
  answers: Array<{ question: string; answer: string }>,
): ApplicationSubmissionRecord {
  const info = db
    .prepare(`
      INSERT INTO application_submissions (
        guild_id, form_id, form_title, applicant_id, applicant_name,
        answers_json, status, reviewed_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'pending', NULL, ?)
    `)
    .run(guildId, form.id, form.title, applicantId, applicantName, JSON.stringify(answers), Date.now());
  return db
    .prepare('SELECT * FROM application_submissions WHERE id = ?')
    .get(info.lastInsertRowid) as ApplicationSubmissionRecord;
}

export function updateApplicationSubmissionStatus(
  guildId: string,
  id: number,
  status: 'accepted' | 'rejected',
  reviewedBy: string,
): ApplicationSubmissionRecord | null {
  db.prepare(
    'UPDATE application_submissions SET status = ?, reviewed_by = ? WHERE guild_id = ? AND id = ?',
  ).run(status, reviewedBy, guildId, id);
  return (
    (db.prepare('SELECT * FROM application_submissions WHERE id = ?').get(id) as ApplicationSubmissionRecord | undefined) ||
    null
  );
}

export function getReviewConfig(guildId: string) {
  const existing = db.prepare('SELECT * FROM review_configs WHERE guild_id = ?').get(guildId) as
    | { guild_id: string; enabled: number; channel_id: string; updated_at: number }
    | undefined;
  if (existing) return existing;
  const def = { guild_id: guildId, enabled: 0, channel_id: '', updated_at: Date.now() };
  db.prepare(
    'INSERT INTO review_configs (guild_id, enabled, channel_id, updated_at) VALUES (@guild_id, @enabled, @channel_id, @updated_at)',
  ).run(def);
  return def;
}

export function upsertReviewConfig(guildId: string, data: { enabled?: number; channel_id?: string }) {
  const cur = getReviewConfig(guildId);
  const next = {
    guild_id: guildId,
    enabled: data.enabled !== undefined ? (data.enabled ? 1 : 0) : cur.enabled,
    channel_id: typeof data.channel_id === 'string' ? data.channel_id : cur.channel_id,
    updated_at: Date.now(),
  };
  db.prepare(
    'UPDATE review_configs SET enabled = @enabled, channel_id = @channel_id, updated_at = @updated_at WHERE guild_id = @guild_id',
  ).run(next);
  return next;
}

export interface ReviewRecord {
  id: number;
  guild_id: string;
  author_id: string;
  author_name: string;
  rating: number;
  comment: string;
  target_label: string;
  discord_message_id: string | null;
  created_at: number;
}

export function listReviews(guildId: string): ReviewRecord[] {
  return db
    .prepare('SELECT * FROM reviews WHERE guild_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(guildId) as ReviewRecord[];
}

export function createReviewRecord(data: Omit<ReviewRecord, 'id'>): ReviewRecord {
  const info = db
    .prepare(`
      INSERT INTO reviews (
        guild_id, author_id, author_name, rating, comment, target_label, discord_message_id, created_at
      ) VALUES (
        @guild_id, @author_id, @author_name, @rating, @comment, @target_label, @discord_message_id, @created_at
      )
    `)
    .run(data);
  return db.prepare('SELECT * FROM reviews WHERE id = ?').get(info.lastInsertRowid) as ReviewRecord;
}

// ==========================================
// Auto-Replies, Custom Commands, Warnings
// ==========================================

export interface AutoReplyRecord {
  id: number;
  guild_id: string;
  trigger_text: string;
  match_type: string;
  response_text: string;
  use_embed: number;
  enabled: number;
  uses_count: number;
  created_at: number;
}

export function listAutoReplies(guildId: string): AutoReplyRecord[] {
  return db
    .prepare('SELECT * FROM auto_replies WHERE guild_id = ? ORDER BY id DESC')
    .all(guildId) as AutoReplyRecord[];
}

export function createAutoReply(
  guildId: string,
  triggerText: string,
  matchType: string,
  responseText: string,
  useEmbed: boolean,
): AutoReplyRecord {
  const info = db
    .prepare(
      'INSERT INTO auto_replies (guild_id, trigger_text, match_type, response_text, use_embed, enabled, uses_count, created_at) VALUES (?, ?, ?, ?, ?, 1, 0, ?)',
    )
    .run(
      guildId,
      triggerText.trim().slice(0, 200),
      matchType === 'exact' ? 'exact' : 'contains',
      responseText.trim().slice(0, 1500),
      useEmbed ? 1 : 0,
      Date.now(),
    );
  return db.prepare('SELECT * FROM auto_replies WHERE id = ?').get(info.lastInsertRowid) as AutoReplyRecord;
}

export function toggleAutoReply(guildId: string, id: number, enabled: boolean): void {
  db.prepare('UPDATE auto_replies SET enabled = ? WHERE guild_id = ? AND id = ?').run(enabled ? 1 : 0, guildId, id);
}

export function deleteAutoReply(guildId: string, id: number): void {
  db.prepare('DELETE FROM auto_replies WHERE guild_id = ? AND id = ?').run(guildId, id);
}

export interface CustomCommandRecord {
  id: number;
  guild_id: string;
  command_name: string;
  description: string;
  response_text: string;
  use_embed: number;
  required_role_id: string;
  enabled: number;
  uses_count: number;
  created_at: number;
}

export function listCustomCommands(guildId: string): CustomCommandRecord[] {
  return db
    .prepare('SELECT * FROM custom_commands WHERE guild_id = ? ORDER BY id DESC')
    .all(guildId) as CustomCommandRecord[];
}

export function createCustomCommand(
  guildId: string,
  commandName: string,
  description: string,
  responseText: string,
  useEmbed: boolean,
  requiredRoleId: string,
): CustomCommandRecord {
  const cleanCmd = commandName.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 40);
  const info = db
    .prepare(
      'INSERT INTO custom_commands (guild_id, command_name, description, response_text, use_embed, required_role_id, enabled, uses_count, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?)',
    )
    .run(guildId, cleanCmd, description.slice(0, 200), responseText.trim().slice(0, 1500), useEmbed ? 1 : 0, requiredRoleId, Date.now());
  return db.prepare('SELECT * FROM custom_commands WHERE id = ?').get(info.lastInsertRowid) as CustomCommandRecord;
}

export function toggleCustomCommand(guildId: string, id: number, enabled: boolean): void {
  db.prepare('UPDATE custom_commands SET enabled = ? WHERE guild_id = ? AND id = ?').run(enabled ? 1 : 0, guildId, id);
}

export function deleteCustomCommand(guildId: string, id: number): void {
  db.prepare('DELETE FROM custom_commands WHERE guild_id = ? AND id = ?').run(guildId, id);
}

export interface WarningRecord {
  id: number;
  guild_id: string;
  user_id: string;
  username: string;
  moderator_id: string;
  moderator_name: string;
  reason: string;
  action_taken: string;
  created_at: number;
}

export function listWarnings(guildId: string): WarningRecord[] {
  return db
    .prepare('SELECT * FROM member_warnings WHERE guild_id = ? ORDER BY created_at DESC LIMIT 120')
    .all(guildId) as WarningRecord[];
}

export function createWarning(data: Omit<WarningRecord, 'id' | 'created_at'>): WarningRecord {
  const info = db
    .prepare(`
      INSERT INTO member_warnings (
        guild_id, user_id, username, moderator_id, moderator_name, reason, action_taken, created_at
      ) VALUES (
        @guild_id, @user_id, @username, @moderator_id, @moderator_name, @reason, @action_taken, @created_at
      )
    `)
    .run({ ...data, created_at: Date.now() });
  return db.prepare('SELECT * FROM member_warnings WHERE id = ?').get(info.lastInsertRowid) as WarningRecord;
}

export function deleteWarning(guildId: string, id: number): void {
  db.prepare('DELETE FROM member_warnings WHERE guild_id = ? AND id = ?').run(guildId, id);
}

// ==========================================
// Scheduled Announcements, Events, Activity, Backups
// ==========================================

export interface ScheduledAnnouncementRecord {
  id: number;
  guild_id: string;
  channel_id: string;
  channel_name: string;
  title: string | null;
  content: string;
  use_embed: number;
  mention_type: string;
  embed_color: string;
  scheduled_at: number;
  status: string;
  message_id: string | null;
  error_message: string | null;
  created_by_id: string;
  created_by_name: string;
  created_at: number;
}

export function listScheduledAnnouncements(guildId: string): ScheduledAnnouncementRecord[] {
  return db
    .prepare('SELECT * FROM scheduled_announcements WHERE guild_id = ? ORDER BY scheduled_at DESC LIMIT 50')
    .all(guildId) as ScheduledAnnouncementRecord[];
}

export function createScheduledAnnouncement(
  data: Omit<ScheduledAnnouncementRecord, 'id' | 'status' | 'message_id' | 'error_message' | 'created_at'>,
): ScheduledAnnouncementRecord {
  const info = db
    .prepare(`
      INSERT INTO scheduled_announcements (
        guild_id, channel_id, channel_name, title, content, use_embed,
        mention_type, embed_color, scheduled_at, status, message_id, error_message,
        created_by_id, created_by_name, created_at
      ) VALUES (
        @guild_id, @channel_id, @channel_name, @title, @content, @use_embed,
        @mention_type, @embed_color, @scheduled_at, 'scheduled', NULL, NULL,
        @created_by_id, @created_by_name, @created_at
      )
    `)
    .run({ ...data, created_at: Date.now() });
  return db
    .prepare('SELECT * FROM scheduled_announcements WHERE id = ?')
    .get(info.lastInsertRowid) as ScheduledAnnouncementRecord;
}

export function deleteScheduledAnnouncement(guildId: string, id: number): void {
  db.prepare('DELETE FROM scheduled_announcements WHERE guild_id = ? AND id = ?').run(guildId, id);
}

export function listDueScheduledAnnouncements(now: number): ScheduledAnnouncementRecord[] {
  return db
    .prepare("SELECT * FROM scheduled_announcements WHERE status = 'scheduled' AND scheduled_at <= ?")
    .all(now) as ScheduledAnnouncementRecord[];
}

export function markScheduledAnnouncement(
  id: number,
  status: 'sent' | 'failed',
  messageId: string | null,
  errorMessage: string | null,
): void {
  db.prepare(
    'UPDATE scheduled_announcements SET status = ?, message_id = ?, error_message = ? WHERE id = ?',
  ).run(status, messageId, errorMessage, id);
}

export interface ServerEventRecord {
  id: number;
  guild_id: string;
  title: string;
  description: string;
  channel_id: string;
  mention_role_id: string;
  event_at: number;
  remind_before_minutes: number;
  reminder_sent: number;
  discord_event_id: string | null;
  status: string;
  created_by: string;
  created_at: number;
}

export function listServerEvents(guildId: string): ServerEventRecord[] {
  return db
    .prepare('SELECT * FROM server_events WHERE guild_id = ? ORDER BY event_at ASC LIMIT 50')
    .all(guildId) as ServerEventRecord[];
}

export function createServerEvent(
  data: Omit<ServerEventRecord, 'id' | 'reminder_sent' | 'status' | 'created_at'>,
): ServerEventRecord {
  const info = db
    .prepare(`
      INSERT INTO server_events (
        guild_id, title, description, channel_id, mention_role_id,
        event_at, remind_before_minutes, reminder_sent, discord_event_id, status, created_by, created_at
      ) VALUES (
        @guild_id, @title, @description, @channel_id, @mention_role_id,
        @event_at, @remind_before_minutes, 0, @discord_event_id, 'upcoming', @created_by, @created_at
      )
    `)
    .run({ ...data, created_at: Date.now() });
  return db.prepare('SELECT * FROM server_events WHERE id = ?').get(info.lastInsertRowid) as ServerEventRecord;
}

export function deleteServerEvent(guildId: string, id: number): void {
  db.prepare('DELETE FROM server_events WHERE guild_id = ? AND id = ?').run(guildId, id);
}

export function listDueEventReminders(now: number): ServerEventRecord[] {
  return db
    .prepare(
      "SELECT * FROM server_events WHERE status = 'upcoming' AND reminder_sent = 0 AND (event_at - remind_before_minutes * 60000) <= ?",
    )
    .all(now) as ServerEventRecord[];
}

export function markEventReminderSent(id: number, completed = false): void {
  db.prepare('UPDATE server_events SET reminder_sent = 1, status = ? WHERE id = ?').run(
    completed ? 'completed' : 'reminded',
    id,
  );
}

export function recordDailyActivity(
  guildId: string,
  field: 'messages_count' | 'joins_count' | 'commands_count' | 'xp_earned',
  amount = 1,
): void {
  const dayKey = new Date().toISOString().slice(0, 10);
  db.prepare(
    `INSERT INTO activity_daily (guild_id, day_key, ${field}) VALUES (?, ?, ?) ON CONFLICT(guild_id, day_key) DO UPDATE SET ${field} = ${field} + excluded.${field}`,
  ).run(guildId, dayKey, amount);
}

export function getActivitySeries(guildId: string, days = 14) {
  return db
    .prepare('SELECT * FROM activity_daily WHERE guild_id = ? ORDER BY day_key DESC LIMIT ?')
    .all(guildId, days) as Array<{
      guild_id: string;
      day_key: string;
      messages_count: number;
      joins_count: number;
      commands_count: number;
      xp_earned: number;
    }>;
}

export interface ServerBackupRecord {
  id: number;
  guild_id: string;
  name: string;
  created_by: string;
  backup_type: string;
  snapshot_json: string;
  channels_count: number;
  categories_count: number;
  roles_count: number;
  created_at: number;
}

export interface BackupScheduleRecord {
  guild_id: string;
  enabled: number;
  interval_hours: number;
  max_keep: number;
  last_backup_at: number;
  next_backup_at: number;
  updated_at: number;
}

export interface BackupRestoreLogRecord {
  id: number;
  guild_id: string;
  backup_id: number;
  backup_name: string;
  actor_id: string;
  actor_name: string;
  safe_mode: number;
  summary_json: string;
  status: string;
  created_at: number;
}

export interface SecurityIncidentRecord {
  id: number;
  guild_id: string;
  severity: 'info' | 'warning' | 'critical';
  event_type: string;
  actor_id: string | null;
  actor_name: string | null;
  target_id: string | null;
  target_name: string | null;
  details: string;
  action_taken: string;
  resolved: number;
  created_at: number;
}

export function listServerBackups(guildId: string): ServerBackupRecord[] {
  const rows = db
    .prepare('SELECT * FROM server_backups WHERE guild_id = ? ORDER BY created_at DESC LIMIT 40')
    .all(guildId) as ServerBackupRecord[];
  return rows.map((r) => ({
    ...r,
    backup_type: r.backup_type || 'manual',
    categories_count: r.categories_count || 0,
  }));
}

export function getServerBackupById(guildId: string, id: number): ServerBackupRecord | null {
  const row = db
    .prepare('SELECT * FROM server_backups WHERE guild_id = ? AND id = ?')
    .get(guildId, id) as ServerBackupRecord | undefined;
  if (!row) return null;
  return {
    ...row,
    backup_type: row.backup_type || 'manual',
    categories_count: row.categories_count || 0,
  };
}

export function getLatestHealthyBackup(guildId: string): ServerBackupRecord | null {
  const row = db
    .prepare('SELECT * FROM server_backups WHERE guild_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(guildId) as ServerBackupRecord | undefined;
  if (!row) return null;
  return {
    ...row,
    backup_type: row.backup_type || 'manual',
    categories_count: row.categories_count || 0,
  };
}

export function createServerBackupSnapshot(
  guildId: string,
  name: string,
  createdBy: string,
  discordChannels: Array<{ type?: number }>,
  discordRoles: unknown[],
  discordGuildMeta: Record<string, unknown> | null = null,
  backupType: 'manual' | 'auto' = 'manual',
): ServerBackupRecord {
  const categoriesCount = discordChannels.filter((c) => c.type === 4).length;
  const snapshot = {
    version: 2,
    exportedAt: Date.now(),
    guildId,
    discordGuildMeta,
    settings: getGuildSettings(guildId),
    welcome: getWelcomeConfig(guildId),
    tickets: getTicketConfig(guildId),
    protection: getProtectionConfig(guildId),
    logs: getLogConfig(guildId),
    rolesAutomation: getRoleAutomation(guildId),
    economy: getEconomyConfig(guildId),
    autoReplies: listAutoReplies(guildId),
    customCommands: listCustomCommands(guildId),
    discordChannels,
    discordRoles,
  };
  const info = db
    .prepare(
      'INSERT INTO server_backups (guild_id, name, created_by, backup_type, snapshot_json, channels_count, categories_count, roles_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      guildId,
      name.trim().slice(0, 120),
      createdBy,
      backupType,
      JSON.stringify(snapshot),
      discordChannels.length,
      categoriesCount,
      discordRoles.length,
      Date.now(),
    );
  return getServerBackupById(guildId, Number(info.lastInsertRowid))!;
}

export function pruneAutoBackups(guildId: string, maxKeep: number): void {
  const keep = Math.max(1, Math.min(30, maxKeep));
  const autos = db
    .prepare("SELECT id FROM server_backups WHERE guild_id = ? AND backup_type = 'auto' ORDER BY created_at DESC")
    .all(guildId) as Array<{ id: number }>;
  if (autos.length > keep) {
    const toDelete = autos.slice(keep).map((a) => a.id);
    const delStmt = db.prepare('DELETE FROM server_backups WHERE guild_id = ? AND id = ?');
    for (const id of toDelete) {
      delStmt.run(guildId, id);
    }
  }
}

export function restoreServerBackupConfig(guildId: string, backupId: number): boolean {
  const row = getServerBackupById(guildId, backupId);
  if (!row) return false;
  const parsed = JSON.parse(row.snapshot_json) as {
    settings?: Record<string, unknown>;
    welcome?: Record<string, unknown>;
    tickets?: Record<string, unknown>;
    protection?: Record<string, unknown>;
    logs?: Record<string, unknown>;
    rolesAutomation?: Record<string, unknown>;
    economy?: Record<string, unknown>;
  };
  if (parsed.settings) upsertGuildSettings(guildId, parsed.settings);
  if (parsed.welcome) upsertWelcomeConfig(guildId, parsed.welcome);
  if (parsed.tickets) upsertTicketConfig(guildId, parsed.tickets);
  if (parsed.protection) upsertProtectionConfig(guildId, parsed.protection);
  if (parsed.logs) upsertLogConfig(guildId, parsed.logs);
  if (parsed.rolesAutomation) upsertRoleAutomation(guildId, parsed.rolesAutomation);
  if (parsed.economy) upsertEconomyConfig(guildId, parsed.economy);
  return true;
}

export function deleteServerBackup(guildId: string, id: number): void {
  db.prepare('DELETE FROM server_backups WHERE guild_id = ? AND id = ?').run(guildId, id);
}

export function getBackupSchedule(guildId: string): BackupScheduleRecord {
  const existing = db
    .prepare('SELECT * FROM backup_schedules WHERE guild_id = ?')
    .get(guildId) as BackupScheduleRecord | undefined;
  if (existing) return existing;
  const now = Date.now();
  const def: BackupScheduleRecord = {
    guild_id: guildId,
    enabled: 0,
    interval_hours: 24,
    max_keep: 10,
    last_backup_at: 0,
    next_backup_at: 0,
    updated_at: now,
  };
  db.prepare(`
    INSERT INTO backup_schedules (
      guild_id, enabled, interval_hours, max_keep, last_backup_at, next_backup_at, updated_at
    ) VALUES (
      @guild_id, @enabled, @interval_hours, @max_keep, @last_backup_at, @next_backup_at, @updated_at
    )
  `).run(def);
  return def;
}

export function upsertBackupSchedule(
  guildId: string,
  data: Partial<BackupScheduleRecord>,
): BackupScheduleRecord {
  const cur = getBackupSchedule(guildId);
  const enabled = data.enabled !== undefined ? (data.enabled ? 1 : 0) : cur.enabled;
  const intervalHours =
    typeof data.interval_hours === 'number' && Number.isFinite(data.interval_hours)
      ? Math.max(1, Math.min(168, Math.round(data.interval_hours)))
      : cur.interval_hours;
  const maxKeep =
    typeof data.max_keep === 'number' && Number.isFinite(data.max_keep)
      ? Math.max(1, Math.min(30, Math.round(data.max_keep)))
      : cur.max_keep;
  const now = Date.now();
  const nextBackupAt =
    data.next_backup_at !== undefined
      ? data.next_backup_at
      : enabled
        ? (cur.last_backup_at ? cur.last_backup_at + intervalHours * 3_600_000 : now + intervalHours * 3_600_000)
        : 0;
  const next: BackupScheduleRecord = {
    guild_id: guildId,
    enabled,
    interval_hours: intervalHours,
    max_keep: maxKeep,
    last_backup_at: data.last_backup_at ?? cur.last_backup_at,
    next_backup_at: nextBackupAt,
    updated_at: now,
  };
  db.prepare(`
    UPDATE backup_schedules SET
      enabled = @enabled,
      interval_hours = @interval_hours,
      max_keep = @max_keep,
      last_backup_at = @last_backup_at,
      next_backup_at = @next_backup_at,
      updated_at = @updated_at
    WHERE guild_id = @guild_id
  `).run(next);
  return next;
}

export function listDueBackupSchedules(now: number): BackupScheduleRecord[] {
  return db
    .prepare('SELECT * FROM backup_schedules WHERE enabled = 1 AND next_backup_at > 0 AND next_backup_at <= ?')
    .all(now) as BackupScheduleRecord[];
}

export function addBackupRestoreLog(
  entry: Omit<BackupRestoreLogRecord, 'id' | 'created_at'>,
): BackupRestoreLogRecord {
  const info = db
    .prepare(`
      INSERT INTO backup_restore_logs (
        guild_id, backup_id, backup_name, actor_id, actor_name, safe_mode, summary_json, status, created_at
      ) VALUES (
        @guild_id, @backup_id, @backup_name, @actor_id, @actor_name, @safe_mode, @summary_json, @status, @created_at
      )
    `)
    .run({ ...entry, created_at: Date.now() });
  return db
    .prepare('SELECT * FROM backup_restore_logs WHERE id = ?')
    .get(info.lastInsertRowid) as BackupRestoreLogRecord;
}

export function listBackupRestoreLogs(guildId: string): BackupRestoreLogRecord[] {
  return db
    .prepare('SELECT * FROM backup_restore_logs WHERE guild_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(guildId) as BackupRestoreLogRecord[];
}

export function addSecurityIncident(
  entry: Omit<SecurityIncidentRecord, 'id' | 'resolved' | 'created_at'>,
): SecurityIncidentRecord {
  const info = db
    .prepare(`
      INSERT INTO security_incidents (
        guild_id, severity, event_type, actor_id, actor_name, target_id, target_name, details, action_taken, resolved, created_at
      ) VALUES (
        @guild_id, @severity, @event_type, @actor_id, @actor_name, @target_id, @target_name, @details, @action_taken, 0, @created_at
      )
    `)
    .run({ ...entry, created_at: Date.now() });
  return db
    .prepare('SELECT * FROM security_incidents WHERE id = ?')
    .get(info.lastInsertRowid) as SecurityIncidentRecord;
}

export function listSecurityIncidents(guildId: string): SecurityIncidentRecord[] {
  return db
    .prepare('SELECT * FROM security_incidents WHERE guild_id = ? ORDER BY created_at DESC LIMIT 60')
    .all(guildId) as SecurityIncidentRecord[];
}

export function resolveSecurityIncident(
  guildId: string,
  id: number,
  actionTaken?: string,
): SecurityIncidentRecord | null {
  if (actionTaken) {
    db.prepare('UPDATE security_incidents SET resolved = 1, action_taken = ? WHERE guild_id = ? AND id = ?').run(
      actionTaken,
      guildId,
      id,
    );
  } else {
    db.prepare('UPDATE security_incidents SET resolved = 1 WHERE guild_id = ? AND id = ?').run(guildId, id);
  }
  return (
    (db.prepare('SELECT * FROM security_incidents WHERE guild_id = ? AND id = ?').get(guildId, id) as
      | SecurityIncidentRecord
      | undefined) || null
  );
}
