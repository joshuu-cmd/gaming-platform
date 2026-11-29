import { randomUUID } from 'node:crypto';
import { applyMove, chooseComputerMove, connectFourEngine, createEmptyBoard } from './engines/connect4/connect4.engine.js';
import { applyCheckersMove, checkersEngine, chooseCheckersMove, createCheckersBoard, legalMoves } from './engines/checkers/checkers.engine.js';
import { analyzeChessMove, applyChessMove, chessEngine, chooseChessMove, claimableDrawReason, legalChessMoves, newChessGameState } from './engines/chess/chess.engine.js';
import { applyLudoAction, chooseLudoToken, ludoEngine, moveLudoToken, newLudoGameState, rollLudoDice } from './engines/ludo/ludo.engine.js';
import { isLudoAction } from './engines/ludo/ludo.validator.js';
import { ConcurrentGameUpdateError, gameRepository } from './game.repository.js';
import { authRepository } from '../auth/auth.repository.js';
import type { CheckersDifficulty, CheckersGame, CheckersMove, ChessDifficulty, ChessGame, ChessMove, ChessPlayer, ComputerDifficulty, ConnectFourGame, Disc, GamePlayer, GameReviewMove, LudoAction, LudoDifficulty, LudoGame, LudoPlayer, PlatformGame } from './game.types.js';

export class GameError extends Error {
  constructor(message: string, public readonly statusCode = 400) {
    super(message);
    this.name = 'GameError';
  }
}

function cleanName(value: unknown): string {
  if (typeof value !== 'string') throw new GameError('Enter a player name.');
  const name = value.trim();
  if (name.length < 1 || name.length > 24) throw new GameError('Player names must be between 1 and 24 characters.');
  return name;
}

function cleanDifficulty(value: unknown): ComputerDifficulty | CheckersDifficulty | ChessDifficulty | LudoDifficulty {
  if (value === 'easy' || value === 'medium' || value === 'hard') return value;
  throw new GameError('Choose Easy, Medium, or Hard.');
}

function cleanGameType(value: unknown): 'connect4' | 'checkers' | 'chess' | 'ludo' {
  if (value === undefined || value === 'connect4') return 'connect4';
  if (value === 'checkers') return value;
  if (value === 'chess') return value;
  if (value === 'ludo') return value;
  throw new GameError('Choose Connect Four, Checkers, or Chess.');
}

function validId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

async function requireGame(id: string) {
  if (!validId(id)) throw new GameError('Game not found.', 404);
  const stored = await gameRepository.get(id);
  if (!stored) throw new GameError('Game not found.', 404);
  return stored;
}

function resolvePlayerId(game: PlatformGame, accountId?: string, suppliedId?: unknown): string | null {
  if (accountId) {
    const accountPlayer = game.players.find((player) => player?.userId === accountId);
    if (accountPlayer) return accountPlayer.id;
    if (game.players.some((player) => Boolean(player?.userId))) return null;
  }
  if (typeof suppliedId !== 'string') return null;
  const legacyPlayer = game.players.find((player) => player?.id === suppliedId && !player.userId && !player.isComputer);
  return legacyPlayer?.id ?? null;
}

function requirePlayerId(game: PlatformGame, accountId?: string, suppliedId?: unknown): string {
  const playerId = resolvePlayerId(game, accountId, suppliedId);
  if (!playerId) throw new GameError(accountId ? 'You are not a player in this game.' : 'Sign in to continue.', accountId ? 403 : 401);
  return playerId;
}

async function persist(game: PlatformGame, expectedRevision: number): Promise<void> {
  try {
    await gameRepository.update(game, expectedRevision);
  } catch (error) {
    if (error instanceof ConcurrentGameUpdateError) throw new GameError('The game changed. Refresh and try again.', 409);
    throw error;
  }
}

function player(name: string, disc: Disc): GamePlayer {
  return { id: randomUUID(), name, disc };
}

function reviewSnapshot(game: PlatformGame): Record<string, unknown> {
  const { reviewMoves: _moves, reviewStartState: _start, ...snapshot } = game;
  return snapshot;
}

function startReviewRound<T extends PlatformGame>(game: T): T {
  return {
    ...game,
    roundId: randomUUID(),
    reviewStartState: reviewSnapshot(game),
    reviewMoves: [],
  };
}

function appendReviewMove<T extends PlatformGame>(
  game: T,
  playerId: string,
  action: Record<string, string | number>,
  quality?: GameReviewMove['quality'],
  chessAnalysis?: GameReviewMove['chessAnalysis'],
): T {
  const participant = game.players.find((candidate) => candidate?.id === playerId);
  if (!participant) throw new Error('Review move actor is not in the game.');
  const move: GameReviewMove = {
    playerId,
    playerName: participant.name,
    action,
    snapshot: reviewSnapshot(game),
    ...(quality ? { quality } : {}),
    ...(chessAnalysis ? { chessAnalysis } : {}),
  };
  return { ...game, reviewMoves: [...(game.reviewMoves ?? []), move] } as T;
}

function appendChessReviewMove(game: ChessGame, playerId: string, move: ChessMove, after: ChessGame): ChessGame {
  const analysis = analyzeChessMove(game, move, after, game.currentTurn);
  return appendReviewMove(after, playerId, {
    type: 'move',
    from: move.from,
    to: move.to,
    promotion: move.promotion ?? 'queen',
  }, analysis.quality, {
    ...(analysis.bestAlternative ? { bestAlternative: analysis.bestAlternative } : {}),
    forkedTargets: analysis.forkedTargets,
    evaluation: analysis.evaluation,
  });
}

export async function createGame(
  playerName: unknown,
  opponent: unknown = 'player',
  requestedDifficulty: unknown = 'medium',
  requestedGameType: unknown = 'connect4',
  account?: { id: string; username: string },
): Promise<{ game: PlatformGame; playerId: string }> {
  if (!account) throw new GameError('Sign in to start a new game.', 401);
  if (opponent !== 'player' && opponent !== 'computer') throw new GameError('Choose a player or computer opponent.');
  const gameType = cleanGameType(requestedGameType);
  const versusComputer = opponent === 'computer';
  const difficulty = versusComputer ? cleanDifficulty(requestedDifficulty) : undefined;
  const firstName = cleanName(account.username || playerName);
  const now = new Date().toISOString();
  const id = randomUUID();

  if (gameType === 'chess') return createChessGame(firstName, opponent, requestedDifficulty, account.id);

  if (gameType === 'ludo') {
    const first: LudoPlayer = { id: randomUUID(), userId: account.id, name: firstName, side: 'red' };
    const second: LudoPlayer | null = versusComputer ? { id: randomUUID(), name: 'Computer', side: 'blue', isComputer: true } : null;
    const game: LudoGame = startReviewRound({
      ...newLudoGameState(),
      gameType,
      id,
      status: versusComputer ? 'in_progress' : 'waiting',
      ...(difficulty ? { difficulty: difficulty as LudoDifficulty } : {}),
      players: [first, second],
      createdAt: now,
      updatedAt: now,
    });
    await gameRepository.create(game);
    return { game, playerId: first.id };
  }

  if (gameType === 'connect4') {
    const first = { ...player(firstName, 'red'), userId: account.id, disc: 'red' as const };
    const second = versusComputer ? { ...player('Computer', 'yellow'), disc: 'yellow' as const, isComputer: true } : null;
    const game: ConnectFourGame = startReviewRound({
      gameType, id, status: versusComputer ? 'in_progress' : 'waiting',
      ...(difficulty ? { difficulty: difficulty as ComputerDifficulty } : {}),
      board: createEmptyBoard(), players: [first, second], currentTurn: 'red', winner: null,
      createdAt: now, updatedAt: now,
    });
    await gameRepository.create(game);
    return { game, playerId: first.id };
  }

  const first = { id: randomUUID(), userId: account.id, name: firstName, side: 'red' as const };
  const second = versusComputer ? { id: randomUUID(), name: 'Computer', side: 'black' as const, isComputer: true } : null;
  const game: CheckersGame = startReviewRound({
    gameType, id, status: versusComputer ? 'in_progress' : 'waiting',
    ...(difficulty ? { difficulty: difficulty as CheckersDifficulty } : {}),
    board: createCheckersBoard(), players: [first, second], currentTurn: 'red', winner: null,
    createdAt: now, updatedAt: now,
  });
  await gameRepository.create(game);
  return { game, playerId: first.id };
}

function chessPlayer(name: string, color: 'white' | 'black', isComputer = false, userId?: string): ChessPlayer {
  return { id: randomUUID(), ...(userId ? { userId } : {}), name, color, ...(isComputer ? { isComputer: true } : {}) };
}

export async function createChessGame(playerName: unknown, opponent: 'player' | 'computer', difficulty: unknown, userId: string): Promise<{ game: ChessGame; playerId: string }> {
  const state = newChessGameState();
  const first = chessPlayer(cleanName(playerName), 'white', false, userId);
  const versusComputer = opponent === 'computer';
  const second = versusComputer ? chessPlayer('Computer', 'black', true) : null;
  const game: ChessGame = startReviewRound({
    ...state,
    gameType: 'chess',
    id: randomUUID(),
    status: versusComputer ? 'in_progress' : 'waiting',
    ...(versusComputer ? { difficulty: cleanDifficulty(difficulty) as ChessDifficulty } : {}),
    players: [first, second],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  await gameRepository.create(game);
  return { game, playerId: first.id };
}

export async function getGame(id: string): Promise<PlatformGame> {
  return (await requireGame(id)).game;
}

export async function listChallenges(accountId: string): Promise<PlatformGame[]> {
  return gameRepository.listChallengesForUser(accountId);
}

export async function listGameHistory(accountId: string) {
  return gameRepository.listHistoryForUser(accountId);
}

export async function sendChallenge(id: string, targetUsername: unknown, accountId?: string): Promise<PlatformGame> {
  if (!accountId) throw new GameError('Sign in to send a match request.', 401);
  const stored = await requireGame(id);
  const game = stored.game;
  const sender = game.players.find((player) => player?.userId === accountId);
  if (!sender) throw new GameError('You are not a player in this room.', 403);
  if (game.status !== 'waiting' || game.players[1]) throw new GameError('This room is not available for a match request.', 409);
  const username = typeof targetUsername === 'string' ? targetUsername.trim().toLowerCase() : '';
  const target = await authRepository.getUserByUsername(username);
  if (!target) throw new GameError(`No player found with username "${username}".`, 404);
  if (target.id === accountId) throw new GameError('You cannot challenge yourself.', 400);
  const updated = { ...game, challengeTo: { userId: target.id, username: target.username }, challengeStatus: 'pending', readyPlayerIds: [], updatedAt: new Date().toISOString() } as PlatformGame;
  await persist(updated, stored.revision);
  return updated;
}

export async function rejectChallenge(id: string, accountId?: string): Promise<PlatformGame> {
  if (!accountId) throw new GameError('Sign in to respond to a match request.', 401);
  const stored = await requireGame(id);
  const game = stored.game;
  if (game.challengeTo?.userId !== accountId) throw new GameError('This match request belongs to another player.', 403);
  const updated = { ...game, challengeStatus: 'rejected', readyPlayerIds: [], updatedAt: new Date().toISOString() } as PlatformGame;
  await persist(updated, stored.revision);
  return updated;
}

export async function setReady(id: string, suppliedPlayerId: unknown, accountId?: string): Promise<PlatformGame> {
  const stored = await requireGame(id);
  const game = stored.game;
  if (game.status !== 'waiting' || !game.players[1]) throw new GameError('Both players must be in the matchroom before readying up.', 409);
  if (game.challengeStatus !== 'accepted') throw new GameError('Accept the match request before readying up.', 409);
  const playerId = requirePlayerId(game, accountId, suppliedPlayerId);
  const readyPlayerIds = [...new Set([...(game.readyPlayerIds ?? []), playerId])];
  const humanPlayers = game.players.filter((player): player is NonNullable<typeof player> => Boolean(player && !player.isComputer));
  const allReady = humanPlayers.length === 2 && humanPlayers.every((player) => readyPlayerIds.includes(player.id));
  const updated = {
    ...game,
    readyPlayerIds,
    status: allReady ? 'in_progress' : 'waiting',
    updatedAt: new Date().toISOString(),
  } as PlatformGame;
  await persist(updated, stored.revision);
  return updated;
}

export async function getBoardLegalMoves(id: string, suppliedPlayerId: unknown, accountId?: string): Promise<(CheckersMove | ChessMove)[]> {
  const { game } = await requireGame(id);
  if (game.gameType === 'connect4' || game.gameType === 'ludo') throw new GameError('Move hints are only available for Checkers and Chess.', 400);
  const playerId = requirePlayerId(game, accountId, suppliedPlayerId);
  if (game.gameType === 'checkers') {
    if (checkersEngine.getCurrentPlayerId(game) !== playerId) throw new GameError('Wait for your turn.', 409);
    return legalMoves(game);
  }
  if (chessEngine.getCurrentPlayerId(game) !== playerId) throw new GameError('Wait for your turn.', 409);
  return legalChessMoves(game);
}

export async function claimChessDraw(id: string, suppliedPlayerId: unknown, accountId?: string): Promise<ChessGame> {
  const stored = await requireGame(id);
  const game = stored.game.roundId && stored.game.reviewStartState
    ? stored.game as ChessGame
    : startReviewRound(stored.game as ChessGame);
  if (game.gameType !== 'chess') throw new GameError('Draw claims are only available in Chess.', 400);
  const playerId = requirePlayerId(game, accountId, suppliedPlayerId);
  if (game.status !== 'in_progress' || chessEngine.getCurrentPlayerId(game) !== playerId) {
    throw new GameError('Only the player to move can claim a draw.', 409);
  }
  const drawReason = claimableDrawReason(game);
  if (!drawReason) throw new GameError('This position does not meet a draw-claim rule.', 409);
  const updated: ChessGame = { ...game, status: 'finished', winner: null, drawReason, drawClaimAvailable: false, updatedAt: new Date().toISOString() };
  await persist(updated, stored.revision);
  return updated;
}

export async function joinGame(id: string, playerName: unknown, account?: { id: string; username: string }): Promise<{ game: PlatformGame; playerId: string }> {
  const stored = await requireGame(id);
  const game = stored.game;
  if (game.status !== 'waiting' || game.players[1]) throw new GameError('This game already has two players.', 409);
  if (game.challengeTo && account && account.id !== game.challengeTo.userId) {
    throw new GameError('This match request belongs to another player.', 403);
  }
  const accountGame = game.players.some((player) => Boolean(player?.userId));
  if (accountGame && !account) throw new GameError('Sign in to join this game.', 401);
  const joinedUserId = accountGame ? account?.id : undefined;
  const name = cleanName(account?.username ?? playerName);
  let updated: PlatformGame;
  let playerId: string;
  if (game.gameType === 'connect4') {
    const second = { id: randomUUID(), ...(joinedUserId ? { userId: joinedUserId } : {}), name, disc: 'yellow' as const };
    playerId = second.id;
    updated = { ...game, status: game.challengeTo ? 'waiting' : 'in_progress', challengeStatus: game.challengeTo ? 'accepted' : undefined, readyPlayerIds: game.challengeTo ? [] : undefined, players: [game.players[0], second], updatedAt: new Date().toISOString() };
  } else if (game.gameType === 'checkers') {
    const second = { id: randomUUID(), ...(joinedUserId ? { userId: joinedUserId } : {}), name, side: 'black' as const };
    playerId = second.id;
    updated = { ...game, status: game.challengeTo ? 'waiting' : 'in_progress', challengeStatus: game.challengeTo ? 'accepted' : undefined, readyPlayerIds: game.challengeTo ? [] : undefined, players: [game.players[0], second], updatedAt: new Date().toISOString() };
  } else if (game.gameType === 'chess') {
    const second = chessPlayer(name, 'black', false, joinedUserId);
    playerId = second.id;
    updated = { ...game, status: game.challengeTo ? 'waiting' : 'in_progress', challengeStatus: game.challengeTo ? 'accepted' : undefined, readyPlayerIds: game.challengeTo ? [] : undefined, players: [game.players[0], second], updatedAt: new Date().toISOString() };
  } else {
    const second: LudoPlayer = { id: randomUUID(), ...(joinedUserId ? { userId: joinedUserId } : {}), name, side: 'blue' };
    playerId = second.id;
    updated = { ...game, status: game.challengeTo ? 'waiting' : 'in_progress', challengeStatus: game.challengeTo ? 'accepted' : undefined, readyPlayerIds: game.challengeTo ? [] : undefined, players: [game.players[0], second], updatedAt: new Date().toISOString() };
  }
  await persist(updated, stored.revision);
  return { game: updated, playerId };
}

export async function leaveGame(id: string, suppliedPlayerId: unknown, accountId?: string): Promise<PlatformGame> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const stored = await requireGame(id);
    const game = stored.game;
    const playerId = requirePlayerId(game, accountId, suppliedPlayerId);
    const participant = game.players.find((candidate) => candidate?.id === playerId);
    if (!participant || participant.isComputer) throw new GameError('You are not a player in this room.', 403);
    if (game.players.some((candidate) => candidate?.isComputer)) {
      try {
        await gameRepository.delete(game.id, stored.revision);
        return game;
      } catch (error) {
        if (!(error instanceof ConcurrentGameUpdateError) || attempt === 2) {
          if (error instanceof ConcurrentGameUpdateError) {
            throw new GameError('The match changed while leaving. Please try again.', 409);
          }
          throw error;
        }
        continue;
      }
    }
    if (game.closedBy || game.status === 'finished') return game;

    const closed: PlatformGame = {
      ...game,
      status: 'finished',
      winner: null,
      closedBy: { playerId: participant.id, playerName: participant.name },
      updatedAt: new Date().toISOString(),
    };
    try {
      await gameRepository.update(closed, stored.revision);
      return closed;
    } catch (error) {
      if (!(error instanceof ConcurrentGameUpdateError) || attempt === 2) {
        if (error instanceof ConcurrentGameUpdateError) {
          throw new GameError('The room changed while closing. Please try again.', 409);
        }
        throw error;
      }
    }
  }
  throw new GameError('Could not close this room. Please try again.', 409);
}

function validationError(code: string): GameError {
  switch (code) {
    case 'game_not_active': return new GameError('This game is not accepting moves.', 409);
    case 'player_not_in_game': return new GameError('You are not a player in this game.', 403);
    case 'not_players_turn': return new GameError('Wait for your turn.', 409);
    default: return new GameError('That is not a legal move.');
  }
}

export async function makeMove(id: string, suppliedPlayerId: unknown, move: unknown, accountId?: string): Promise<PlatformGame> {
  const stored = await requireGame(id);
  const game = stored.game.roundId && stored.game.reviewStartState
    ? stored.game
    : startReviewRound(stored.game);
  const playerId = requirePlayerId(game, accountId, suppliedPlayerId);

  let updated: PlatformGame | null;
  if (game.gameType === 'connect4') {
    const column = typeof move === 'number' ? move : (move as { column?: number } | null)?.column;
    if (typeof column !== 'number') throw new GameError('Choose a valid player and column.');
    const validation = connectFourEngine.validateMove(game, playerId, column);
    if (!validation.valid) throw validationError(validation.code);
    updated = applyMove(game, column);
    if (updated) updated = appendReviewMove(updated, playerId, { type: 'drop', column });
  } else if (game.gameType === 'checkers') {
    const checkersMove = move as CheckersMove | null;
    if (!checkersMove || typeof checkersMove !== 'object') throw new GameError('Choose a valid player and move.');
    const validation = checkersEngine.validateMove(game, playerId, checkersMove);
    if (!validation.valid) throw validationError(validation.code);
    updated = applyCheckersMove(game, checkersMove);
    if (updated) updated = appendReviewMove(updated, playerId, { type: 'move', from: checkersMove.from, to: checkersMove.to });
  } else if (game.gameType === 'chess') {
    const chessMove = move as ChessMove | null;
    if (!chessMove || typeof chessMove !== 'object') throw new GameError('Choose a valid player and move.');
    const validation = chessEngine.validateMove(game, playerId, chessMove);
    if (!validation.valid) throw validationError(validation.code);
    updated = applyChessMove(game, chessMove);
    if (updated) updated = appendChessReviewMove(game, playerId, chessMove, updated);
  } else {
    if (!isLudoAction(move)) throw new GameError('Roll the dice or choose a movable token.');
    const ludoAction = move as LudoAction;
    const validation = ludoEngine.validateMove(game, playerId, ludoAction);
    if (!validation.valid) throw validationError(validation.code);
    updated = applyLudoAction(game, ludoAction);
    if (updated) updated = appendReviewMove(updated, playerId, ludoAction.action === 'roll'
      ? { type: 'roll' }
      : { type: 'move-token', token: ludoAction.token });
  }
  if (!updated) throw new GameError('That move is not legal.');

  if (updated.gameType === 'connect4') {
    let connectFourGame = updated;
    const computer = connectFourGame.players.find((candidate) => candidate?.isComputer && candidate.disc === connectFourGame.currentTurn);
    if (computer && connectFourGame.status === 'in_progress') {
      const column = chooseComputerMove(connectFourGame, computer.disc as Disc, connectFourGame.difficulty ?? 'medium');
      const after = applyMove(connectFourGame, column);
      if (after) connectFourGame = appendReviewMove(after, computer.id, { type: 'drop', column });
    }
    updated = connectFourGame;
  } else if (updated.gameType === 'checkers') {
    let checkersGame = updated;
    for (let turn = 0; turn < 12 && checkersGame.status === 'in_progress'; turn += 1) {
      const computer = checkersGame.players.find((candidate) => candidate?.isComputer && candidate?.side === checkersGame.currentTurn);
      if (!computer) break;
      const computerMove = chooseCheckersMove(checkersGame, checkersGame.difficulty ?? 'medium');
      if (!computerMove) break;
      const after = applyCheckersMove(checkersGame, computerMove);
      if (!after) break;
      checkersGame = appendReviewMove(after, computer.id, { type: 'move', from: computerMove.from, to: computerMove.to });
      if (checkersGame.currentTurn !== computer.side) break;
    }
    updated = checkersGame;
  } else if (updated.gameType === 'chess') {
    let chessGame = updated;
    const computer = chessGame.players.find((candidate) => candidate?.isComputer && candidate.color === chessGame.currentTurn);
    if (computer && chessGame.status === 'in_progress') {
      const chessMove = chooseChessMove(chessGame, chessGame.difficulty ?? 'medium');
      if (chessMove) {
        const after = applyChessMove(chessGame, chessMove);
        if (after) chessGame = appendChessReviewMove(chessGame, computer.id, chessMove, after);
      }
    }
    updated = chessGame;
  } else {
    let ludoGame = updated;
    for (let turn = 0; turn < 12 && ludoGame.status === 'in_progress'; turn += 1) {
      const computer = ludoGame.players.find((candidate) => candidate?.isComputer && candidate.side === ludoGame.currentTurn);
      if (!computer) break;
      const rolled = rollLudoDice(ludoGame);
      if (!rolled) break;
      ludoGame = appendReviewMove(rolled, computer.id, { type: 'roll' });
      if (ludoGame.dice === null || ludoGame.currentTurn !== computer.side) break;
      const token = chooseLudoToken(ludoGame, ludoGame.difficulty ?? 'medium');
      if (token === null) break;
      const moved = moveLudoToken(ludoGame, token);
      if (!moved) break;
      ludoGame = appendReviewMove(moved, computer.id, { type: 'move-token', token });
      if (ludoGame.currentTurn !== computer.side) break;
    }
    updated = ludoGame;
  }

  if (updated.status === 'finished') {
    updated = { ...updated, updatedAt: new Date().toISOString() } as PlatformGame;
  }
  await persist(updated, stored.revision);
  return updated;
}

export async function rematch(id: string, suppliedPlayerId: unknown, accountId?: string, action?: unknown): Promise<PlatformGame> {
  const stored = await requireGame(id);
  const game = stored.game;
  const playerId = requirePlayerId(game, accountId, suppliedPlayerId);
  const participant = game.players.find((candidate) => candidate?.id === playerId);
  if (!participant || participant.isComputer) throw new GameError('You are not a player in this game.', 403);
  if (game.closedBy) throw new GameError('This room was closed because a player left.', 409);
  if (game.status === 'in_progress') return game;
  if (game.status !== 'finished') throw new GameError('A rematch is available after the game ends.', 409);

  const secondPlayer = game.players.find((candidate) => candidate && !candidate.isComputer && candidate.id !== playerId);
  if (!secondPlayer) {
    // Computer matches rematch immediately and do not require consent.
  } else {
    const requestedAction = action === 'accept' ? 'accept' : action === 'reject' ? 'reject' : 'request';
    if (requestedAction === 'reject') {
      const updated = { ...game, rematchRequests: [], rematchDeclinedBy: { playerId, playerName: participant.name }, updatedAt: new Date().toISOString() } as PlatformGame;
      await persist(updated, stored.revision);
      return updated;
    }

    const rematchRequests = [...new Set([...(game.rematchRequests ?? []), playerId])];
    const humanPlayers = game.players.filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate && !candidate.isComputer));
    const bothAccepted = humanPlayers.length === 2 && humanPlayers.every((candidate) => rematchRequests.includes(candidate.id));
    if (!bothAccepted) {
      const updated = { ...game, rematchRequests, rematchDeclinedBy: undefined, updatedAt: new Date().toISOString() } as PlatformGame;
      await persist(updated, stored.revision);
      return updated;
    }
  }

  let updated: PlatformGame;
  if (game.gameType === 'connect4') {
    updated = { ...game, status: 'in_progress', board: createEmptyBoard(), currentTurn: 'red', winner: null, rematchRequests: undefined, rematchDeclinedBy: undefined, updatedAt: new Date().toISOString() };
  } else if (game.gameType === 'checkers') {
    updated = { ...game, status: 'in_progress', board: createCheckersBoard(), currentTurn: 'red', winner: null, forcedFrom: undefined, rematchRequests: undefined, rematchDeclinedBy: undefined, updatedAt: new Date().toISOString() };
  } else if (game.gameType === 'chess') {
    updated = { ...game, ...newChessGameState(), gameType: 'chess', status: 'in_progress', rematchRequests: undefined, rematchDeclinedBy: undefined, updatedAt: new Date().toISOString() };
  } else {
    updated = { ...game, ...newLudoGameState(), status: 'in_progress', rematchRequests: undefined, rematchDeclinedBy: undefined, updatedAt: new Date().toISOString() };
  }
  updated = startReviewRound(updated);
  await persist(updated, stored.revision);
  return updated;
}
