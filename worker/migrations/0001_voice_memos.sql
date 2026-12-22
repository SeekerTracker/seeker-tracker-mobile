CREATE TABLE IF NOT EXISTS voice_memos (
  id TEXT PRIMARY KEY,
  thread_key TEXT NOT NULL,
  sender TEXT NOT NULL,
  recipient TEXT NOT NULL,
  sender_name TEXT,
  recipient_name TEXT,
  r2_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  listened_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_voice_memos_thread_created
  ON voice_memos (thread_key, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_voice_memos_sender_expires
  ON voice_memos (sender, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_voice_memos_recipient_expires
  ON voice_memos (recipient, expires_at DESC);

CREATE INDEX IF NOT EXISTS idx_voice_memos_expires
  ON voice_memos (expires_at ASC);

CREATE TABLE IF NOT EXISTS push_tokens (
  wallet TEXT NOT NULL,
  expo_push_token TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'android',
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (wallet, expo_push_token)
);

CREATE INDEX IF NOT EXISTS idx_push_tokens_wallet
  ON push_tokens (wallet);
