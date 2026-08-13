import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const dataDir = process.env.DATA_DIR || "data";
fs.mkdirSync(dataDir, { recursive: true });
const dbPath = path.join(dataDir, "novacore.db");
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  balance INTEGER NOT NULL DEFAULT 0,
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 0,
  birthday TEXT,
  afk_reason TEXT,
  afk_since INTEGER,
  last_daily INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS warnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  moderator_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  text TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL
);


CREATE TABLE IF NOT EXISTS playlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  UNIQUE(guild_id,user_id,name)
);

CREATE TABLE IF NOT EXISTS playlist_tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  playlist_id INTEGER NOT NULL,
  url TEXT NOT NULL,
  title TEXT,
  FOREIGN KEY(playlist_id) REFERENCES playlists(id) ON DELETE CASCADE
);





CREATE TABLE IF NOT EXISTS lfg_parties (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  game TEXT NOT NULL,
  details TEXT,
  slots INTEGER NOT NULL DEFAULT 5,
  voice_channel_id TEXT,
  message_channel_id TEXT,
  message_id TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS lfg_party_members (
  party_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY(party_id,user_id)
);

CREATE TABLE IF NOT EXISTS autoroles (
  guild_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  PRIMARY KEY(guild_id, role_id)
);

CREATE TABLE IF NOT EXISTS temp_voice (
  guild_id TEXT PRIMARY KEY,
  lobby_channel_id TEXT NOT NULL,
  category_id TEXT
);

CREATE TABLE IF NOT EXISTS temp_voice_channels (
  guild_id TEXT NOT NULL,
  channel_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS starboard_posts (
  guild_id TEXT NOT NULL,
  source_message_id TEXT NOT NULL,
  starboard_message_id TEXT NOT NULL,
  PRIMARY KEY(guild_id, source_message_id)
);

CREATE TABLE IF NOT EXISTS giveaways (
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT PRIMARY KEY,
  prize TEXT NOT NULL,
  ends_at INTEGER NOT NULL,
  ended INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS server_counters (
  guild_id TEXT PRIMARY KEY,
  members_channel_id TEXT,
  online_channel_id TEXT,
  voice_channel_id TEXT
);

CREATE TABLE IF NOT EXISTS level_roles (
  guild_id TEXT NOT NULL,
  level INTEGER NOT NULL,
  role_id TEXT NOT NULL,
  PRIMARY KEY(guild_id, level)
);

CREATE TABLE IF NOT EXISTS shop_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  price INTEGER NOT NULL,
  emoji TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  UNIQUE(guild_id,type,item_id)
);

CREATE TABLE IF NOT EXISTS counting (
  guild_id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  current_number INTEGER NOT NULL DEFAULT 0,
  last_user_id TEXT
);

CREATE TABLE IF NOT EXISTS shop_roles (
  guild_id TEXT NOT NULL,
  role_id TEXT NOT NULL,
  price INTEGER NOT NULL,
  PRIMARY KEY(guild_id, role_id)
);

CREATE TABLE IF NOT EXISTS persistent_messages (
  guild_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  PRIMARY KEY(guild_id, kind)
);


CREATE TABLE IF NOT EXISTS blacklist (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reason TEXT,
  added_by TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(guild_id,user_id)
);

CREATE TABLE IF NOT EXISTS media_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  target_channel_id TEXT NOT NULL,
  review_channel_id TEXT,
  review_message_id TEXT,
  text TEXT,
  attachment_url TEXT,
  attachment_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS team_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  title TEXT NOT NULL,
  details TEXT,
  assigned_user_id TEXT,
  created_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL,
  completed_at INTEGER
);

CREATE TABLE IF NOT EXISTS temp_bans (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  reason TEXT,
  moderator_id TEXT,
  unban_at INTEGER NOT NULL,
  PRIMARY KEY(guild_id,user_id)
);

CREATE TABLE IF NOT EXISTS guild_autopilot (
  guild_id TEXT PRIMARY KEY,
  mode TEXT NOT NULL DEFAULT 'automatic',
  initialized INTEGER NOT NULL DEFAULT 0,
  last_health_check INTEGER,
  last_panel_refresh INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS panel_registry (
  guild_id TEXT NOT NULL,
  system TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(guild_id,system)
);

CREATE TABLE IF NOT EXISTS config (
  guild_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY(guild_id,key)
);
`);

export function ensureUser(guildId,userId){
  db.prepare(`INSERT OR IGNORE INTO users(guild_id,user_id) VALUES (?,?)`).run(guildId,userId);
  return db.prepare(`SELECT * FROM users WHERE guild_id=? AND user_id=?`).get(guildId,userId);
}
export function addXp(guildId,userId,amount){
  const u=ensureUser(guildId,userId);
  const xp=u.xp+amount;
  const level=Math.floor(Math.sqrt(xp/100));
  db.prepare(`UPDATE users SET xp=?, level=? WHERE guild_id=? AND user_id=?`).run(xp,level,guildId,userId);
  return {xp,level,levelUp:level>u.level};
}
export function addBalance(guildId,userId,amount){
  ensureUser(guildId,userId);
  db.prepare(`UPDATE users SET balance=balance+? WHERE guild_id=? AND user_id=?`).run(amount,guildId,userId);
  return ensureUser(guildId,userId);
}
export function topUsers(guildId,field="xp",limit=10){
  if(!["xp","balance","level"].includes(field)) field="xp";
  return db.prepare(`SELECT * FROM users WHERE guild_id=? ORDER BY ${field} DESC LIMIT ?`).all(guildId,limit);
}
export function setConfig(guildId,key,value){
  db.prepare(`
    INSERT INTO config(guild_id,key,value)
    VALUES (?,?,?)
    ON CONFLICT(guild_id,key)
    DO UPDATE SET value=excluded.value
  `).run(guildId,key,String(value));
  return String(value);
}

export function getConfig(guildId,key){
  const row=db.prepare(`SELECT value FROM config WHERE guild_id=? AND key=?`).get(guildId,key);
  return row?.value ?? null;
}

export default db;
