CREATE TABLE IF NOT EXISTS game_history (
  id UUID PRIMARY KEY,
  game_id UUID NOT NULL,
  round_id UUID NOT NULL,
  user_id UUID NOT NULL REFERENCES account_users(id) ON DELETE CASCADE,
  game_type TEXT NOT NULL CHECK (game_type IN ('connect4', 'checkers', 'chess', 'ludo')),
  opponent TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('win', 'loss', 'draw')),
  start_state JSONB NOT NULL,
  moves JSONB NOT NULL,
  final_state JSONB NOT NULL,
  finished_at TIMESTAMPTZ NOT NULL,
  UNIQUE (game_id, round_id, user_id)
);

CREATE INDEX IF NOT EXISTS game_history_user_finished_idx
  ON game_history (user_id, finished_at DESC);
