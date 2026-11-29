export type Disc = 'red' | 'yellow';
export type Cell = Disc | null;
export type GameStatus = 'waiting' | 'in_progress' | 'finished';
export type ComputerDifficulty = 'easy' | 'medium' | 'hard';

export interface GamePlayer {
  id: string;
  userId?: string;
  name: string;
  disc: Disc;
  isComputer?: boolean;
}

export interface ConnectFourGame {
  gameType: 'connect4';
  id: string;
  roundId?: string;
  reviewStartState?: Record<string, unknown>;
  reviewMoves?: import('../../game.types.js').GameReviewMove[];
  status: GameStatus;
  closedBy?: { playerId: string; playerName: string };
  difficulty?: ComputerDifficulty;
  board: Cell[];
  players: [GamePlayer, GamePlayer | null];
  currentTurn: Disc;
  winner: Disc | null;
  rematchRequests?: string[];
  rematchDeclinedBy?: { playerId: string; playerName: string };
  challengeTo?: { userId: string; username: string };
  challengeStatus?: 'pending' | 'accepted' | 'rejected';
  readyPlayerIds?: string[];
  createdAt: string;
  updatedAt: string;
}
