import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import type { GameReviewMove, PlatformGame } from './game.types.js';

export interface StoredGame {
  game: PlatformGame;
  revision: number;
}

export interface StoredGameHistory {
  id: string;
  gameId: string;
  roundId: string;
  gameType: PlatformGame['gameType'];
  opponent: string;
  result: 'win' | 'loss' | 'draw';
  startState: Record<string, unknown>;
  moves: GameReviewMove[];
  finalState: PlatformGame;
  finishedAt: string;
}

export class ConcurrentGameUpdateError extends Error {
  constructor() {
    super('The game changed while this move was being processed.');
    this.name = 'ConcurrentGameUpdateError';
  }
}

let pool: Pool | undefined;

function getPool(): Pool {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL must be set before using game storage.');
  pool = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 3000 });
  pool.on('error', (error) => console.error('Unexpected PostgreSQL pool error:', error));
  return pool;
}

export const gameRepository = {
  async connect(): Promise<void> {
    await getPool().query('SELECT 1');
  },

  async create(game: PlatformGame): Promise<void> {
    await getPool().query(
      `INSERT INTO games (id, game_type, status, difficulty, state)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [game.id, game.gameType, game.status, game.difficulty ?? null, JSON.stringify(game)],
    );
  },

  async get(id: string): Promise<StoredGame | null> {
    const result = await getPool().query(
      'SELECT state, game_type, revision FROM games WHERE id = $1',
      [id],
    );
    const row = result.rows[0] as { state: PlatformGame; game_type: 'connect4' | 'checkers' | 'chess' | 'ludo'; revision: number } | undefined;
    return row ? {
      game: { ...row.state, gameType: row.state.gameType ?? row.game_type } as PlatformGame,
      revision: Number(row.revision),
    } : null;
  },

  async listChallengesForUser(userId: string): Promise<PlatformGame[]> {
    const result = await getPool().query(
      `SELECT state, game_type FROM games
       WHERE status = 'waiting'
         AND state->'challengeTo'->>'userId' = $1
         AND COALESCE(state->>'challengeStatus', 'pending') = 'pending'
       ORDER BY updated_at DESC LIMIT 20`,
      [userId],
    );
    return result.rows.map((row: { state: PlatformGame; game_type: 'connect4' | 'checkers' | 'chess' | 'ludo' }) =>
      ({ ...row.state, gameType: row.state.gameType ?? row.game_type }) as PlatformGame,
    );
  },

  async listHistoryForUser(userId: string): Promise<StoredGameHistory[]> {
    const result = await getPool().query(
      `SELECT id, game_id, round_id, game_type, opponent, result, start_state, moves, final_state, finished_at
       FROM game_history
       WHERE user_id = $1
       ORDER BY finished_at DESC
       LIMIT 100`,
      [userId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      gameId: row.game_id,
      roundId: row.round_id,
      gameType: row.game_type,
      opponent: row.opponent,
      result: row.result,
      startState: row.start_state,
      moves: row.moves,
      finalState: row.final_state,
      finishedAt: new Date(row.finished_at).toISOString(),
    }));
  },

  async update(game: PlatformGame, expectedRevision: number): Promise<void> {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `UPDATE games
         SET status = $2, difficulty = $3, state = $4::jsonb,
             revision = revision + 1, updated_at = now()
         WHERE id = $1 AND revision = $5`,
        [game.id, game.status, game.difficulty ?? null, JSON.stringify(game), expectedRevision],
      );
      if (result.rowCount !== 1) throw new ConcurrentGameUpdateError();

      if (game.status === 'finished' && !game.closedBy && game.roundId && game.reviewStartState) {
        const winner = game.winner;
        const roundId = game.roundId;
        const startState = game.reviewStartState;
        const moves = game.reviewMoves ?? [];
        for (const player of game.players) {
          if (!player?.userId || player.isComputer) continue;
          const side = 'disc' in player ? player.disc : 'side' in player ? player.side : player.color;
          const result = winner === null ? 'draw' : winner === side ? 'win' : 'loss';
          const opponent = game.players.find((candidate) => candidate && candidate.id !== player.id)?.name ?? 'Unknown opponent';
          await client.query(
            `INSERT INTO game_history
               (id, game_id, round_id, user_id, game_type, opponent, result, start_state, moves, final_state, finished_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11)
             ON CONFLICT (game_id, round_id, user_id) DO NOTHING`,
            [
              randomUUID(), game.id, roundId, player.userId, game.gameType, opponent, result,
              JSON.stringify(startState), JSON.stringify(moves), JSON.stringify(game), game.updatedAt,
            ],
          );
        }
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },

  async delete(id: string, expectedRevision: number): Promise<void> {
    const result = await getPool().query(
      'DELETE FROM games WHERE id = $1 AND revision = $2',
      [id, expectedRevision],
    );
    if (result.rowCount !== 1) throw new ConcurrentGameUpdateError();
  },
};

export async function closeGameRepository(): Promise<void> {
  if (!pool) return;
  const currentPool = pool;
  pool = undefined;
  await currentPool.end();
}
