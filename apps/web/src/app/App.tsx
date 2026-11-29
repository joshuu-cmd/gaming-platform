import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import ChessPieceGlyph from './ChessPieceGlyph';
import LudoBoard from './LudoBoard';
import GameHistory, { type GameHistoryRecord } from './GameHistory';
import './app.css';

type Difficulty = 'easy' | 'medium' | 'hard';
type Disc = 'red' | 'yellow';
type RoomClosure = { playerId: string; playerName: string };
type Player = { id: string; userId?: string; name: string; disc?: Disc; side?: 'red' | 'black' | 'blue'; color?: 'white' | 'black'; isComputer?: boolean };
type AccountUser = { id: string; username: string };
type GameStatus = 'waiting' | 'in_progress' | 'finished';
type ConnectFourGame = {
  gameType: 'connect4';
  id: string;
  status: GameStatus;
  closedBy?: RoomClosure;
  difficulty?: Difficulty;
  board: (Disc | null)[];
  players: [Player, Player | null];
  currentTurn: 'red' | 'yellow';
  winner: 'red' | 'yellow' | null;
  rematchRequests?: string[];
  rematchDeclinedBy?: RoomClosure;
  challengeTo?: { userId: string; username: string };
  challengeStatus?: 'pending' | 'accepted' | 'rejected';
  readyPlayerIds?: string[];
};
type CheckersGame = {
  gameType: 'checkers';
  id: string;
  status: GameStatus;
  closedBy?: RoomClosure;
  difficulty?: Difficulty;
  board: ({ side: 'red' | 'black'; king: boolean } | null)[];
  players: [Player, Player | null];
  currentTurn: 'red' | 'black';
  winner: 'red' | 'black' | null;
  forcedFrom?: number;
  rematchRequests?: string[];
  rematchDeclinedBy?: RoomClosure;
  challengeTo?: { userId: string; username: string };
  challengeStatus?: 'pending' | 'accepted' | 'rejected';
  readyPlayerIds?: string[];
};
type ChessPiece = { color: 'white' | 'black'; type: 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king' };
type ChessGame = {
  gameType: 'chess';
  id: string;
  status: GameStatus;
  closedBy?: RoomClosure;
  difficulty?: Difficulty;
  board: (ChessPiece | null)[];
  players: [Player, Player | null];
  currentTurn: 'white' | 'black';
  winner: 'white' | 'black' | null;
  castling: {
    white: {
      kingSide: boolean;
      queenSide: boolean;
    };
    black: {
      kingSide: boolean;
      queenSide: boolean;
    };
  };
  enPassantTarget: number | null;
  halfmoveClock: number;
  positionCounts: Record<string, number>;
  drawClaimAvailable: boolean;
  drawReason?:
    | 'stalemate'
    | 'fifty_move'
    | 'seventy_five_move'
    | 'repetition'
    | 'insufficient_material';
  rematchRequests?: string[];
  rematchDeclinedBy?: RoomClosure;
  challengeTo?: { userId: string; username: string };
  challengeStatus?: 'pending' | 'accepted' | 'rejected';
  readyPlayerIds?: string[];
};
type LudoColor = 'red' | 'blue';
type LudoGame = {
  gameType: 'ludo';
  id: string;
  status: GameStatus;
  closedBy?: RoomClosure;
  difficulty?: Difficulty;
  players: [Player, Player | null];
  tokens: Record<LudoColor, number[]>;
  currentTurn: LudoColor;
  winner: LudoColor | null;
  dice: number | null;
  lastDice: number | null;
  lastRollNoMoves: boolean;
  legalTokens: number[];
  rematchRequests?: string[];
  rematchDeclinedBy?: RoomClosure;
  challengeTo?: { userId: string; username: string };
  challengeStatus?: 'pending' | 'accepted' | 'rejected';
  readyPlayerIds?: string[];
};
type Game = ConnectFourGame | CheckersGame | ChessGame | LudoGame;
type GameType = Game['gameType'];
type LastMove = { gameId: string; from: number; to: number };
type MoveSound = 'move' | 'capture' | 'roll' | 'win' | 'loss' | 'draw';
type MatchResult = 'win' | 'loss' | 'draw';
type BoardMoveHint = { from: number; to: number };
type StartingMatch = 'friend' | Difficulty | null;
type PendingChessMove = { gameId: string; from: number; to: number; promotion: ChessPiece['type'] };

function previewChessMove(game: ChessGame, move: PendingChessMove): (ChessPiece | null)[] {
  const board = [...game.board];
  const piece = board[move.from];
  if (!piece) return board;
  board[move.from] = null;
  if (piece.type === 'pawn' && move.to === game.enPassantTarget && !board[move.to]
    && move.from % 8 !== move.to % 8) {
    board[move.to + (piece.color === 'white' ? 8 : -8)] = null;
  }
  if (piece.type === 'king' && Math.abs((move.to % 8) - (move.from % 8)) === 2) {
    const rookFrom = Math.floor(move.from / 8) * 8 + (move.to > move.from ? 7 : 0);
    const rookTo = Math.floor(move.from / 8) * 8 + (move.to > move.from ? 5 : 3);
    board[rookTo] = board[rookFrom];
    board[rookFrom] = null;
  }
  board[move.to] = piece.type === 'pawn' && (Math.floor(move.to / 8) === 0 || Math.floor(move.to / 8) === 7)
    ? { color: piece.color, type: move.promotion }
    : piece;
  return board;
}

function CrownIcon() {
  return <svg viewBox="0 0 24 20" aria-hidden="true" focusable="false">
    <path d="M2 5.5 7 10l5-8 5 8 5-4.5-2 12H4L2 5.5Z" fill="currentColor" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.5" />
    <path d="M4.2 15.2h15.6" fill="none" stroke="#fffdf6" strokeLinecap="round" strokeWidth="1.2" />
  </svg>;
}

function LobbyGameIcon({ game }: { game: GameType }) {
  if (game === 'chess') return <ChessPieceGlyph type="knight" color="white" className="lobby-icon-piece" />;
  if (game === 'checkers') return <svg viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="17" r="12" fill="#f16e53" stroke="#192e2c" strokeWidth="2" />
    <circle cx="16" cy="17" r="8.5" fill="none" stroke="#ffd2a5" strokeWidth="1.5" />
    <path d="m9 15 4 3 3-6 3 6 4-3-1.5 7h-11L9 15Z" fill="#fffdf6" stroke="#192e2c" strokeLinejoin="round" strokeWidth="1" />
  </svg>;
  if (game === 'ludo') return <svg viewBox="0 0 32 32" aria-hidden="true">
    <rect x="4" y="4" width="24" height="24" rx="6" fill="#fffdf6" stroke="#192e2c" strokeWidth="2" />
    <circle cx="10" cy="10" r="2.5" fill="#f16e53" />
    <circle cx="22" cy="10" r="2.5" fill="#315be8" />
    <circle cx="16" cy="16" r="2.5" fill="#6e9a3e" />
    <circle cx="10" cy="22" r="2.5" fill="#f3c74f" />
    <circle cx="22" cy="22" r="2.5" fill="#f16e53" />
  </svg>;
  return <svg viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="10" cy="11" r="7" fill="#f3c74f" stroke="#192e2c" strokeWidth="2" />
    <circle cx="22" cy="21" r="7" fill="#f16e53" stroke="#192e2c" strokeWidth="2" />
    <circle cx="10" cy="11" r="2.4" fill="#fffdf6" />
    <circle cx="22" cy="21" r="2.4" fill="#fffdf6" />
  </svg>;
}

let moveAudioContext: AudioContext | null = null;
let moveAudioUnlocked = false;

function prepareMoveAudio(): void {
  try {
    moveAudioContext ??= new window.AudioContext();
    moveAudioUnlocked = true;
    if (moveAudioContext.state === 'suspended') void moveAudioContext.resume().catch(() => undefined);
  } catch {
    // Sound is optional; unsupported browsers can still play normally.
  }
}

function playMoveSound(kind: MoveSound): void {
  try {
    prepareMoveAudio();
    const context = moveAudioContext;
    if (!context) return;
    const notes = kind === 'capture' ? [235, 175]
      : kind === 'roll' ? [520, 390]
      : kind === 'win' ? [523, 659, 784, 1047]
        : kind === 'loss' ? [330, 262, 196]
          : kind === 'draw' ? [392, 349, 392] : [360];
    const start = context.currentTime;
    notes.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const volume = context.createGain();
      const noteStart = start + index * 0.075;
      const duration = ['win', 'loss', 'draw'].includes(kind) ? 0.2 : 0.12;
      oscillator.type = kind === 'capture' || kind === 'loss' ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(frequency, noteStart);
      volume.gain.setValueAtTime(0.0001, noteStart);
      volume.gain.exponentialRampToValueAtTime(
        kind === 'win' ? 0.28 : kind === 'loss' ? 0.26 : kind === 'draw' ? 0.25
          : kind === 'capture' ? 0.42 : kind === 'roll' ? 0.36 : 0.34,
        noteStart + 0.012,
      );
      volume.gain.exponentialRampToValueAtTime(0.0001, noteStart + duration);
      oscillator.connect(volume);
      volume.connect(context.destination);
      oscillator.start(noteStart);
      oscillator.stop(noteStart + duration);
    });
  } catch {
    // Sound is optional; unsupported browsers can still play normally.
  }
}

function inferLastMove(previous: Game, current: Game): LastMove | null {
  if (previous.id !== current.id || previous.gameType !== current.gameType) return null;
  if (current.gameType === 'connect4' && previous.gameType === 'connect4') {
    const to = current.board.findIndex((piece, index) => !previous.board[index] && Boolean(piece));
    return to < 0 ? null : { gameId: current.id, from: to, to };
  }

  if (current.gameType === 'checkers' && previous.gameType === 'checkers') {
    const changedTo = current.board
      .map((piece, index) => ({ piece, index, before: previous.board[index] }))
      .filter(({ piece, before }) => piece && JSON.stringify(piece) !== JSON.stringify(before));
    const destination = changedTo.find(({ piece }) => piece?.king) ?? changedTo[0];
    if (!destination?.piece) return null;
    const source = previous.board.findIndex((piece, index) => piece?.side === destination.piece?.side && !current.board[index]);
    return source < 0 ? null : { gameId: current.id, from: source, to: destination.index };
  }

  if (current.gameType === 'chess' && previous.gameType === 'chess') {
    const changedTo = current.board
      .map((piece, index) => ({ piece, index, before: previous.board[index] }))
      .filter(({ piece, before }) => piece && JSON.stringify(piece) !== JSON.stringify(before));
    const destination = changedTo.find(({ piece }) => piece?.type === 'king') ?? changedTo[0];
    if (!destination?.piece) return null;
    const sourceCandidates = previous.board
      .map((piece, index) => ({ piece, index }))
      .filter(({ piece, index }) => piece?.color === destination.piece?.color && !current.board[index]);
    const source = (sourceCandidates.find(({ piece }) => piece?.type === destination.piece?.type)
      ?? sourceCandidates.find(({ piece }) => piece?.type === 'pawn')
      ?? sourceCandidates[0])?.index ?? -1;
    return source < 0 ? null : { gameId: current.id, from: source, to: destination.index };
  }
  return null;
}

function playerSide(player: Player | null | undefined): string | undefined {
  return player?.disc ?? player?.side ?? player?.color;
}

function gamePieceCount(game: Game): number {
  if (game.gameType === 'ludo') return game.tokens.red.filter((progress) => progress >= 0).length + game.tokens.blue.filter((progress) => progress >= 0).length;
  return game.board.filter(Boolean).length;
}

function resultSound(game: Game, currentPlayerId: string | null): Exclude<MoveSound, 'move' | 'capture'> {
  if (!game.winner) return 'draw';
  const currentPlayer = game.players.find((player) => player?.id === currentPlayerId);
  return currentPlayer && playerSide(currentPlayer) === game.winner ? 'win' : 'loss';
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });

  const body = await response.text();
  let result: unknown;
  if (body.trim()) {
    try {
      result = JSON.parse(body);
    } catch {
      throw new Error(`The server returned an invalid response (HTTP ${response.status}).`);
    }
  } else if (response.status === 204) {
    return undefined as T;
  } else if (response.ok) {
    throw new Error('The server returned an empty response. Please try again.');
  }

  if (!response.ok) {
    const message = result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
      ? result.error
      : `Request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }
  return result as T;
}

function setGameInUrl(id: string | null): void {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('game', id);
  else url.searchParams.delete('game');
  window.history.replaceState({}, '', url);
}

export default function App() {
  const [playerName, setPlayerName] = useState('Player');
  const [selectedGame, setSelectedGame] = useState<GameType>('connect4');
  const [roomCode, setRoomCode] = useState(() => new URLSearchParams(window.location.search).get('game') ?? '');
  const [opponentUsername, setOpponentUsername] = useState('');
  const [incomingChallenges, setIncomingChallenges] = useState<Game[]>([]);
  const [game, setGame] = useState<Game | null>(null);
  const [playerId, setPlayerId] = useState(() => {
    const id = new URLSearchParams(window.location.search).get('game');
    return id ? window.sessionStorage.getItem(`player:${id}`) : null;
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [startingMatch, setStartingMatch] = useState<StartingMatch>(null);
  const [account, setAccount] = useState<AccountUser | null>(null);
  const [historyGames, setHistoryGames] = useState<GameHistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [selectedSquare, setSelectedSquare] = useState<number | null>(null);
  const [legalTargets, setLegalTargets] = useState<number[]>([]);
  const [availableMoves, setAvailableMoves] = useState<BoardMoveHint[]>([]);
  const [optimisticGame, setOptimisticGame] = useState<Game | null>(null);
  const [pendingChessMove, setPendingChessMove] = useState<PendingChessMove | null>(null);
  const [promotionSquare, setPromotionSquare] = useState<number | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(() => window.localStorage.getItem('move-sounds') !== 'off');
  const [lastMove, setLastMove] = useState<LastMove | null>(null);
  const [animatingChessMove, setAnimatingChessMove] = useState<LastMove | null>(null);
  const [dismissedResultGameId, setDismissedResultGameId] = useState<string | null>(null);
  const [dismissedRoomClosedGameId, setDismissedRoomClosedGameId] = useState<string | null>(null);
  const previousGameRef = useRef<Game | null>(null);
  const moveHintsPositionKey = game?.gameType === 'chess'
    ? `${game.board.map((piece) => piece ? `${piece.color}:${piece.type}` : '-').join('|')}:${JSON.stringify(game.castling)}:${game.enPassantTarget}`
    : game?.gameType === 'checkers'
      ? `${game.forcedFrom ?? ''}:${game.board.map((piece) => piece ? `${piece.side[0]}${piece.king ? 'k' : 'm'}` : '-').join('')}`
      : '';

  useEffect(() => {
    if (!game) {
      previousGameRef.current = null;
      setLastMove(null);
      return;
    }
    const previous = previousGameRef.current;
    if (previous?.id !== game.id) {
      setLastMove(null);
    } else if (previous) {
      const move = inferLastMove(previous, game);
      if (move) {
        setLastMove(move);
        if (game.gameType === 'chess') setAnimatingChessMove(move);
        if (soundEnabled) {
          const previousPieceCount = gamePieceCount(previous);
          const currentPieceCount = gamePieceCount(game);
          const sound: MoveSound = game.status === 'finished'
            ? resultSound(game, playerId)
            : currentPieceCount < previousPieceCount ? 'capture' : 'move';
          playMoveSound(sound);
        }
      } else if (previous.status !== 'finished' && game.status === 'finished' && soundEnabled) {
        playMoveSound(resultSound(game, playerId));
      } else if (previous.gameType === 'ludo' && game.gameType === 'ludo'
        && JSON.stringify(previous.tokens) !== JSON.stringify(game.tokens) && soundEnabled) {
        playMoveSound('move');
      }
    }
    if (game.closedBy && game.closedBy.playerId !== playerId
      && (previous?.id !== game.id || previous.closedBy?.playerId !== game.closedBy.playerId)) {
      setNotice('');
    }
    previousGameRef.current = game;
  }, [game, playerId, soundEnabled]);

  useEffect(() => {
    if (!animatingChessMove) return;
    const timeout = window.setTimeout(() => setAnimatingChessMove(null), 280);
    return () => window.clearTimeout(timeout);
  }, [animatingChessMove]);

  useEffect(() => {
    if (!game || !account) return;
    const accountPlayer = game.players.find((player) => player?.userId === account.id);
    if (!accountPlayer) return;
    setPlayerId(accountPlayer.id);
    window.sessionStorage.setItem(`player:${game.id}`, accountPlayer.id);
  }, [account, game]);

  useEffect(() => {
    request<{ user: AccountUser | null }>('/api/auth/me')
      .then(({ user }) => {
        setAccount(user);
        if (user) {
          setPlayerName(user.username);
          setAuthUsername(user.username);
        }
      })
      .catch(() => undefined)
      .finally(() => setAuthLoading(false));
  }, []);

  useEffect(() => {
    if (!account) {
      setIncomingChallenges([]);
      return;
    }
    const refreshChallenges = () => {
      request<{ games: Game[] }>('/api/games/challenges')
        .then(({ games }) => setIncomingChallenges(games))
        .catch(() => undefined);
    };
    refreshChallenges();
    const timer = window.setInterval(refreshChallenges, 2000);
    return () => window.clearInterval(timer);
  }, [account?.id]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('game');
    if (!id) return;
    request<{ game: Game }>(`/api/games/${encodeURIComponent(id)}`)
      .then(({ game: latest }) => { setGame(latest); setSelectedGame(latest.gameType); })
      .catch((reason: Error) => setError(reason.message));
  }, []);

  useEffect(() => {
    if (!game || game.closedBy) return;
    const timer = window.setInterval(() => {
      request<{ game: Game }>(`/api/games/${encodeURIComponent(game.id)}`)
        .then(({ game: latest }) => { if (!busy) setGame(latest); })
        .catch(() => undefined);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [game?.id, game?.closedBy?.playerId, busy]);

  useEffect(() => {
    if (!game || !playerId || game.status !== 'finished') return;
    const requester = game.players.find((player) => player && player.id !== playerId && game.rematchRequests?.includes(player.id));
    if (requester) setDismissedResultGameId((dismissed) => dismissed === game.id ? null : dismissed);
  }, [game?.id, game?.status, game?.rematchRequests, playerId]);

  useEffect(() => {
    if (!game || (game.gameType !== 'chess' && game.gameType !== 'checkers')
      || game.status !== 'in_progress' || !playerId) {
      setAvailableMoves([]);
      return;
    }
    const currentPlayer = game.players.find((player) => player?.id === playerId);
    if (playerSide(currentPlayer) !== game.currentTurn) {
      setAvailableMoves([]);
      return;
    }
    let active = true;
    request<{ moves: BoardMoveHint[] }>(
      `/api/games/${encodeURIComponent(game.id)}/legal-moves?playerId=${encodeURIComponent(playerId)}`,
    ).then(({ moves }) => {
      if (active) setAvailableMoves(moves);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [game?.id, game?.gameType, game?.status, game?.currentTurn, moveHintsPositionKey, playerId]);

  useEffect(() => {
    if (selectedSquare === null) return;
    setLegalTargets(availableMoves.filter((move) => move.from === selectedSquare).map((move) => move.to));
  }, [availableMoves, selectedSquare]);

  async function registerAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const username = authUsername.trim();
    if (username.length < 3) {
      setError('Username must be at least 3 characters.');
      return;
    }
    if (username.length > 24) {
      setError('Username must be no more than 24 characters.');
      return;
    }
    if (!/^[A-Za-z0-9_]+$/.test(username)) {
      setError('Username may contain only letters, numbers, and underscores.');
      return;
    }
    if (authPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (authPassword.length > 128) {
      setError('Password must be no more than 128 characters.');
      return;
    }
    if (authPassword !== authConfirmPassword) {
      setError('Password confirmation does not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await request<{ user: AccountUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username: authUsername, password: authPassword, confirmPassword: authConfirmPassword }),
      });
      setAccount(result.user);
      setPlayerName(result.user.username);
      setNotice('Your account is ready. You are signed in.');
    } catch (reason) {
      const message = (reason as Error).message;
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authUsername.trim()) {
      setError('Enter your username.');
      return;
    }
    if (!authPassword) {
      setError('Enter your password.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await request<{ user: AccountUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: authUsername, password: authPassword }),
      });
      setAccount(result.user);
      setPlayerName(result.user.username);
      setNotice('Welcome back.');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await request('/api/auth/logout', { method: 'POST' });
      setAccount(null);
      setHistoryGames([]);
      setShowHistory(false);
      setAuthMode('login');
      setNotice('You have signed out.');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openGameHistory() {
    setShowHistory(true);
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const result = await request<{ games: GameHistoryRecord[] }>('/api/games/history');
      setHistoryGames(result.games);
    } catch (reason) {
      setHistoryError((reason as Error).message);
    } finally {
      setHistoryLoading(false);
    }
  }

  async function createGame(opponent: 'player' | 'computer', difficulty?: Difficulty, gameType = selectedGame) {
    prepareMoveAudio();
    setStartingMatch(opponent === 'computer' ? difficulty ?? 'medium' : 'friend');
    setBusy(true);
    setError('');
    try {
      const result = await request<{ game: Game; playerId: string }>('/api/games', {
        method: 'POST',
        body: JSON.stringify({ playerName, opponent, gameType, ...(difficulty ? { difficulty } : {}) }),
      });
      window.sessionStorage.setItem(`player:${result.game.id}`, result.playerId);
      setPlayerId(result.playerId);
      setGame(result.game);
      setSelectedSquare(null);
      setAvailableMoves([]);
      setLegalTargets([]);
      setPromotionSquare(null);
      setDismissedResultGameId(null);
      setRoomCode(result.game.id);
      setGameInUrl(result.game.id);
      if (opponent === 'computer') {
        setNotice(`Started a game against the computer on ${difficulty ?? 'medium'} difficulty.`);
      } else if (opponentUsername.trim()) {
        const challenged = await request<{ game: Game }>(`/api/games/${encodeURIComponent(result.game.id)}/challenge`, {
          method: 'POST',
          body: JSON.stringify({ username: opponentUsername }),
        });
        setGame(challenged.game);
        setNotice(`Match request sent to ${opponentUsername.trim()}.`);
      } else {
        setError('Enter an opponent username.');
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setStartingMatch(null);
      setBusy(false);
    }
  }

  async function joinGame(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    prepareMoveAudio();
    setBusy(true);
    setError('');
    try {
      const result = await request<{ game: Game; playerId: string }>(
        `/api/games/${encodeURIComponent(roomCode.trim())}/join`,
        { method: 'POST', body: JSON.stringify({ playerName }) },
      );
      window.sessionStorage.setItem(`player:${result.game.id}`, result.playerId);
      setPlayerId(result.playerId);
      setGame(result.game);
      setSelectedSquare(null);
      setAvailableMoves([]);
      setLegalTargets([]);
      setPromotionSquare(null);
      setGameInUrl(result.game.id);
      setNotice('You joined the game. Red moves first.');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function dropDisc(column: number) {
    if (!game || game.gameType !== 'connect4' || !playerId || busy) return;
    const landingIndex = Array.from({ length: 6 }, (_, row) => (5 - row) * 7 + column)
      .find((index) => game.board[index] === null);
    if (landingIndex === undefined) return;
    const previewBoard = [...game.board];
    previewBoard[landingIndex] = game.currentTurn;
    setOptimisticGame({ ...game, board: previewBoard });
    prepareMoveAudio();
    setError('');
    setBusy(true);
    try {
      const result = await request<{ game: Game }>(`/api/games/${game.id}/moves`, {
        method: 'POST',
        body: JSON.stringify({ playerId, column }),
      });
      const computerEndsGame = game.players[1]?.isComputer && result.game.status === 'finished' && result.game.winner === 'yellow';
      if (computerEndsGame) {
        await new Promise((resolve) => window.setTimeout(resolve, 750));
      }
      setGame(result.game);
      setOptimisticGame(null);
    } catch (reason) {
      setOptimisticGame(null);
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rollLudoDice() {
    if (!game || game.gameType !== 'ludo' || !playerId || busy) return;
    prepareMoveAudio();
    setError('');
    setBusy(true);
    try {
      const result = await request<{ game: Game }>(`/api/games/${encodeURIComponent(game.id)}/moves`, {
        method: 'POST',
        body: JSON.stringify({ playerId, move: { action: 'roll' } }),
      });
      if (soundEnabled) playMoveSound('roll');
      setGame(result.game);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function moveLudoToken(token: number) {
    if (!game || game.gameType !== 'ludo' || !playerId || busy) return;
    const currentProgress = game.tokens[game.currentTurn][token];
    const progress = currentProgress === undefined ? undefined : currentProgress < 0 ? 0 : currentProgress + (game.dice ?? 0);
    if (progress === undefined) return;
    const tokens = { red: [...game.tokens.red], blue: [...game.tokens.blue] };
    tokens[game.currentTurn][token] = progress;
    setOptimisticGame({ ...game, tokens });
    setBusy(true);
    setError('');
    try {
      const result = await request<{ game: Game }>(`/api/games/${encodeURIComponent(game.id)}/moves`, {
        method: 'POST',
        body: JSON.stringify({ playerId, move: { action: 'move', token } }),
      });
      setGame(result.game);
      setOptimisticGame(null);
    } catch (reason) {
      setOptimisticGame(null);
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function selectChecker(square: number) {
    setSelectedSquare(square);
    setLegalTargets(availableMoves.filter((move) => move.from === square).map((move) => move.to));
  }

  async function moveChecker(square: number) {
    if (!game || game.gameType !== 'checkers' || !playerId || game.status !== 'in_progress' || busy) return;
    prepareMoveAudio();
    const piece = game.board[square];
    const ownSide = playerSide(game.players.find((candidate) => candidate?.id === playerId));
    if (selectedSquare === null) {
      if (piece?.side === ownSide && game.currentTurn === ownSide) selectChecker(square);
      return;
    }
    if (piece?.side === ownSide) {
      if (game.forcedFrom === undefined || square === game.forcedFrom) selectChecker(square);
      return;
    }
    if (!legalTargets.includes(square)) return;
    const from = selectedSquare;
    const previewBoard = [...game.board];
    const checker = previewBoard[from];
    if (checker) {
      previewBoard[from] = null;
      if (Math.abs(square - from) > 9) previewBoard[(from + square) / 2] = null;
      previewBoard[square] = {
        ...checker,
        king: checker.king || (checker.side === 'red' ? Math.floor(square / 8) === 0 : Math.floor(square / 8) === 7),
      };
      setOptimisticGame({ ...game, board: previewBoard });
    }
    setError('');
    setBusy(true);
    try {
      const result = await request<{ game: Game }>(`/api/games/${game.id}/moves`, {
        method: 'POST',
        body: JSON.stringify({ playerId, move: { from: selectedSquare, to: square } }),
      });
      const checkersResult = result.game.gameType === 'checkers' ? result.game : null;
      const computerEndsGame = game.players[1]?.isComputer && result.game.status === 'finished' && result.game.winner === 'black'
        && checkersResult?.forcedFrom === undefined;
      if (computerEndsGame) {
        await new Promise((resolve) => window.setTimeout(resolve, 750));
      }
      setGame(result.game);
      setOptimisticGame(null);
      setSelectedSquare(checkersResult?.forcedFrom ?? null);
      setAvailableMoves([]);
      setLegalTargets([]);
    } catch (reason) {
      setOptimisticGame(null);
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function moveChess(square: number) {
    if (!game || game.gameType !== 'chess' || !playerId || game.status !== 'in_progress' || busy) return;
    prepareMoveAudio();
    const piece = game.board[square];
    const ownColor = playerSide(game.players.find((candidate) => candidate?.id === playerId));
    if (piece?.color === ownColor) {
      setPromotionSquare(null);
      setSelectedSquare(square);
      setLegalTargets(availableMoves.filter((move) => move.from === square).map((move) => move.to));
      return;
    }
    if (selectedSquare === null || !legalTargets.includes(square)) return;
    const movingPiece = game.board[selectedSquare];
    const targetRow = Math.floor(square / 8);
    if (movingPiece?.type === 'pawn' && targetRow === (movingPiece.color === 'white' ? 0 : 7)) {
      setPromotionSquare(square);
      return;
    }
    await submitChessMove(square, 'queen');
  }

  async function submitChessMove(square: number, promotion: 'queen' | 'rook' | 'bishop' | 'knight') {
    if (!game || game.gameType !== 'chess' || !playerId || selectedSquare === null) return;
    const from = selectedSquare;
    const movingPiece = game.board[selectedSquare];
    const promotionMove = movingPiece?.type === 'pawn'
      && Math.floor(square / 8) === (movingPiece.color === 'white' ? 0 : 7);
    setPendingChessMove({ gameId: game.id, from, to: square, promotion: promotionMove ? promotion : 'queen' });
    setAnimatingChessMove({ gameId: game.id, from, to: square });
    setError('');
    setBusy(true);
    try {
      const result = await request<{ game: Game }>(`/api/games/${game.id}/moves`, {
        method: 'POST',
        body: JSON.stringify({ playerId, move: { from: selectedSquare, to: square, ...(promotionMove ? { promotion } : {}) } }),
      });
      const computerWon = game.players[1]?.isComputer && result.game.gameType === 'chess'
        && result.game.status === 'finished' && result.game.winner === 'black';
      if (computerWon) await new Promise((resolve) => window.setTimeout(resolve, 750));
      setGame(result.game);
      setPendingChessMove(null);
      setSelectedSquare(null);
      setAvailableMoves([]);
      setLegalTargets([]);
      setPromotionSquare(null);
    } catch (reason) {
      setPendingChessMove(null);
      setAnimatingChessMove(null);
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rematchGame(action: 'request' | 'accept' | 'reject' = 'request') {
    if (!game || !playerId) return;
    setBusy(true);
    setError('');
    try {
      const result = await request<{ game: Game }>(`/api/games/${game.id}/rematch`, {
        method: 'POST',
        body: JSON.stringify({ playerId, action }),
      });
      setGame(result.game);
      setSelectedSquare(null);
      setAvailableMoves([]);
      setLegalTargets([]);
      setPromotionSquare(null);
      setDismissedResultGameId(null);
      if (result.game.status === 'in_progress') {
        setNotice(game.difficulty
          ? `Rematch started on ${game.difficulty} difficulty.`
          : 'Rematch started.');
      } else {
        setNotice('');
      }
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function claimDraw() {
    if (!game || game.gameType !== 'chess' || !playerId || busy) return;
    setBusy(true);
    try {
      const result = await request<{ game: Game }>(`/api/games/${encodeURIComponent(game.id)}/claim-draw`, {
        method: 'POST',
        body: JSON.stringify({ playerId }),
      });
      setGame(result.game);
      setNotice('Draw claimed.');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function acceptChallenge(challenge: Game) {
    setBusy(true);
    setError('');
    try {
      const result = await request<{ game: Game; playerId: string }>(`/api/games/${challenge.id}/join`, {
        method: 'POST',
        body: JSON.stringify({ playerName }),
      });
      window.sessionStorage.setItem(`player:${result.game.id}`, result.playerId);
      setPlayerId(result.playerId);
      setGame(result.game);
      setIncomingChallenges((current) => current.filter((item) => item.id !== challenge.id));
      setNotice('Match request accepted. Press Ready when you are ready.');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rejectChallenge(challenge: Game) {
    setBusy(true);
    setError('');
    try {
      await request(`/api/games/${challenge.id}/challenge/reject`, { method: 'POST' });
      setIncomingChallenges((current) => current.filter((item) => item.id !== challenge.id));
      setNotice('Match request rejected.');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function setReady() {
    if (!game || !playerId) return;
    setBusy(true);
    setError('');
    try {
      const result = await request<{ game: Game }>(`/api/games/${game.id}/ready`, {
        method: 'POST',
        body: JSON.stringify({ playerId }),
      });
      setGame(result.game);
      setNotice(result.game.status === 'in_progress' ? '' : 'Waiting for the other player to press Ready.');
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyInvite() {
    if (!game) return;
    const invite = `${window.location.origin}${window.location.pathname}?game=${encodeURIComponent(game.id)}`;
    try {
      await navigator.clipboard.writeText(invite);
      setNotice('Invite link copied.');
    } catch {
      setNotice(`Share this room code: ${game.id}`);
    }
  }

  async function leaveRoom() {
    const activeGame = game;
    const activePlayerId = playerId;
    const isComputerMatch = Boolean(activeGame?.players.some((player) => player?.isComputer));
    const shouldCloseOnlineRoom = Boolean(activeGame && activePlayerId && activeGame.status !== 'finished' && !isComputerMatch);
    const shouldDeleteComputerMatch = Boolean(activeGame && activePlayerId && isComputerMatch);
    let leaveError = '';
    let leaveNotice = '';
    if ((shouldCloseOnlineRoom || shouldDeleteComputerMatch) && activeGame && activePlayerId) {
      setBusy(true);
      try {
        await request<{ game: Game }>(`/api/games/${encodeURIComponent(activeGame.id)}/leave`, {
          method: 'POST',
          body: JSON.stringify({ playerId: activePlayerId }),
        });
        if (shouldCloseOnlineRoom) leaveNotice = 'Room closed. Your opponent has been notified.';
      } catch (reason) {
        leaveError = (reason as Error).message;
      } finally {
        setBusy(false);
      }
    }
    setGame(null);
    setSelectedSquare(null);
    setAvailableMoves([]);
    setLegalTargets([]);
    setPromotionSquare(null);
    setPlayerId(null);
    setNotice('');
    setError('');
    setRoomCode('');
    setGameInUrl(null);
    setNotice(leaveNotice);
    setError(leaveError);
  }

  function toggleMoveSounds() {
    if (soundEnabled && !moveAudioUnlocked) {
      prepareMoveAudio();
      return;
    }
    const next = !soundEnabled;
    setSoundEnabled(next);
    window.localStorage.setItem('move-sounds', next ? 'on' : 'off');
    if (next) prepareMoveAudio();
  }

  const currentPlayer = game?.players.find((player) => player?.id === playerId) ?? null;
  const renderedGame = game && optimisticGame?.id === game.id ? optimisticGame : game;
  const showAuthScreen = authLoading || (!account && !(game && game.players.every((player) => !player?.userId)));
  const selectedGameName = selectedGame === 'checkers' ? 'Checkers'
    : selectedGame === 'chess' ? 'Chess'
      : selectedGame === 'ludo' ? 'Ludo' : 'Connect Four';
  const visibleChessBoard = game?.gameType === 'chess' && pendingChessMove?.gameId === game.id
    ? previewChessMove(game, pendingChessMove)
    : null;
  const matchResult: MatchResult | null = game?.status !== 'finished' || game.closedBy
    ? null
    : !game.winner ? 'draw'
      : currentPlayer ? (playerSide(currentPlayer) === game.winner ? 'win' : 'loss')
        : null;
  const opponentName = game?.players.find((player) => player && player.id !== playerId)?.name ?? 'your opponent';
  const rematchRequests = game?.rematchRequests ?? [];
  const myRematchRequested = Boolean(playerId && rematchRequests.includes(playerId));
  const requestingRematchPlayer = game?.players.find((player) => player && player.id !== playerId && rematchRequests.includes(player.id)) ?? null;
  const rematchDeclinedBy = game?.rematchDeclinedBy ?? null;
  const showResultPopup = Boolean(
    game &&
    matchResult &&
    (dismissedResultGameId !== game.id || myRematchRequested || requestingRematchPlayer || rematchDeclinedBy),
  );
  const showRoomClosedPopup = Boolean(game?.closedBy && dismissedRoomClosedGameId !== game.id);
  const promotionDisplayColumn = promotionSquare === null
    ? null
    : (currentPlayer?.color === 'black' ? 63 - promotionSquare : promotionSquare) % 8;
  const winnerKingSquare = game?.gameType === 'chess' && game.status === 'finished' && game.winner
    ? game.board.findIndex((piece) => piece?.type === 'king' && piece.color === game.winner)
    : -1;
  const defeatedKingSquare = game?.gameType === 'chess' && game.status === 'finished' && game.winner
    ? game.board.findIndex((piece) => piece?.type === 'king' && piece.color !== game.winner)
    : -1;
  const canJoin = game?.status === 'waiting' && !currentPlayer;
  const turnPlayer = game?.players.find((player) => playerSide(player) === game.currentTurn) ?? null;
  const gameName = game?.gameType === 'checkers' ? 'CHECKERS' : game?.gameType === 'chess' ? 'CHESS' : game?.gameType === 'ludo' ? 'LUDO' : 'CONNECT FOUR';

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); leaveRoom(); }}>
          <span className="brand-mark"><img src="/m-s-logo.jpg" alt="" /></span>
          <span>GAMING PLATFORM</span>
        </a>
        <div className="topbar-actions">
          <span className="prototype-tag"><span /> FREE PLAY · {game ? gameName : 'FOUR GAMES'}</span>
          {account && <>
            <button className="history-toggle" onClick={() => void openGameHistory()} disabled={historyLoading}>History</button>
            <button className="account-button" onClick={() => void signOut()} disabled={busy}>{account.username} · Sign out</button>
          </>}
        </div>
      </header>

      <section className="hero">
        <p className="eyebrow">QUICK MATCH · {game ? gameName : 'PICK A GAME'}</p>
        <h1>{!game ? <>Choose your game.<br /><em>Make your move.</em></> : game.gameType === 'checkers' ? <>A clever move.<br /><em>A clear path.</em></> : game.gameType === 'chess' ? <>Think ahead.<br /><em>Own the board.</em></> : game.gameType === 'ludo' ? <>Roll the dice.<br /><em>Race for home.</em></> : <>Four in a row.<br /><em>Make it count.</em></>}</h1>
        <p className="hero-copy">{!game ? <>Play Connect Four, Checkers, Chess, or Ludo.<br />Challenge a friend or take on the computer.</> : game.gameType === 'checkers' ? <>Jump, capture, and crown your pieces.<br />Play a friend or challenge the computer.</> : game.gameType === 'chess' ? <>Make a plan, protect your king, and checkmate.<br />Play a friend or challenge the computer.</> : game.gameType === 'ludo' ? <>Roll a six, race your tokens, and send rivals home.<br />Play a friend or challenge the computer.</> : <>Drop a disc, line up four, and take the bragging rights.<br />Play a friend or try your luck against the computer.</>}</p>
      </section>

      {error && <div className="feedback error" role="alert">{error}</div>}
      {notice && <div className="feedback notice" role="status">{notice}</div>}

      {showAuthScreen ? authLoading ? (
        <section className="auth-card"><p className="eyebrow">ACCOUNT</p><h2>Checking your account…</h2></section>
      ) : (
        <section className="auth-card" aria-label="Account access">
          <p className="eyebrow">FREE PLAY · PLAYER ACCOUNT</p>
          {(authMode === 'register' || authMode === 'login') && <div className="auth-tabs" role="tablist" aria-label="Account action">
            <button role="tab" aria-selected={authMode === 'register'} className={authMode === 'register' ? 'active' : ''} onClick={() => setAuthMode('register')}>Create account</button>
            <button role="tab" aria-selected={authMode === 'login'} className={authMode === 'login' ? 'active' : ''} onClick={() => setAuthMode('login')}>Sign in</button>
          </div>}
          {authMode === 'register' && <>
            <h2>Create your account</h2>
            <p className="card-copy">Choose a username and password to start playing.</p>
            <form noValidate onSubmit={(event) => void registerAccount(event)}>
              <label htmlFor="account-username">USERNAME</label>
              <input id="account-username" type="text" autoComplete="username" pattern="[A-Za-z0-9_]{3,24}" value={authUsername} onChange={(event) => setAuthUsername(event.target.value)} minLength={3} maxLength={24} required />
              <label htmlFor="account-password">PASSWORD · 6 CHARACTERS MINIMUM</label>
              <input id="account-password" type="password" autoComplete="new-password" minLength={6} maxLength={128} value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} required />
              <label htmlFor="account-confirm-password">CONFIRM PASSWORD</label>
              <input id="account-confirm-password" type="password" autoComplete="new-password" minLength={6} maxLength={128} value={authConfirmPassword} onChange={(event) => setAuthConfirmPassword(event.target.value)} required />
              <button className="primary-button" disabled={busy}>{busy ? 'Creating account…' : 'Create account'} <span>→</span></button>
            </form>
          </>}
          {authMode === 'login' && <>
            <h2>Sign in</h2>
            <p className="card-copy">Sign in to create a match or join an account-based room.</p>
            <form noValidate onSubmit={(event) => void signIn(event)}>
              <label htmlFor="signin-username">USERNAME</label>
              <input id="signin-username" type="text" autoComplete="username" value={authUsername} onChange={(event) => setAuthUsername(event.target.value)} required />
              <label htmlFor="signin-password">PASSWORD</label>
              <input id="signin-password" type="password" autoComplete="current-password" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} required />
              <button className="primary-button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <span>→</span></button>
            </form>
          </>}
        </section>
      ) : showHistory ? (
        <GameHistory games={historyGames} loading={historyLoading} error={historyError} accountId={account?.id ?? ''} onClose={() => setShowHistory(false)} />
      ) : game ? (
        <section className="game-layout">
          <div className="game-panel">
            <div className="game-heading">
              <div>
                <p className="eyebrow">{gameName}</p>
                <h2>{game.closedBy ? 'Room closed' : game.players[1]?.isComputer ? 'You vs Computer' : game.status === 'waiting' ? 'Waiting for a friend' : 'Your match'}</h2>
              </div>
              <div className="game-heading-actions">
                <button className="sound-toggle" onClick={toggleMoveSounds} aria-pressed={soundEnabled} aria-label={`Turn move sounds ${soundEnabled ? 'off' : 'on'}`}>
                  <span aria-hidden="true">{soundEnabled ? '♫' : '♪'}</span> Sound {soundEnabled ? 'on' : 'off'}
                </button>
                <button className="quiet-button" onClick={leaveRoom}>Leave room</button>
              </div>
            </div>
            <div className="board-result-anchor">
            {game.gameType === 'connect4' ? <>
              <div className="board-toolbar">
                {Array.from({ length: 7 }, (_, column) => (
                  <button className="drop-button" key={column} onClick={() => dropDisc(column)}
                    disabled={game.status !== 'in_progress' || playerSide(currentPlayer) !== game.currentTurn}
                    aria-label={`Drop disc in column ${column + 1}`}>↓</button>
                ))}
              </div>
              <div className="board" role="grid" aria-label="Connect Four board">
                {(renderedGame?.gameType === 'connect4' ? renderedGame.board : game.board).map((cell, index) => <div className={`board-slot ${lastMove?.gameId === game.id && lastMove.to === index ? 'last-destination' : ''}`} role="gridcell" key={index}><span className={`disc ${cell ?? 'empty'}`} /></div>)}
              </div>
            </> : game.gameType === 'checkers' ? <>
            <div className="checkers-board" role="grid" aria-label="Checkers board">
              {(renderedGame?.gameType === 'checkers' ? renderedGame.board : game.board).map((piece, index) => {
                const row = Math.floor(index / 8);
                const column = index % 8;
                const dark = (row + column) % 2 === 1;
                const isHint = legalTargets.includes(index);
                const ownTurn = currentPlayer && playerSide(currentPlayer) === game.currentTurn;
                return <button key={index} role="gridcell" className={`checkers-square ${dark ? 'dark' : 'light'} ${selectedSquare === index ? 'selected' : ''} ${isHint ? 'hint' : ''} ${lastMove?.gameId === game.id && (lastMove.from === index || lastMove.to === index) ? 'last-move' : ''} ${lastMove?.gameId === game.id && lastMove.to === index ? 'last-destination' : ''}`}
                  onClick={() => void moveChecker(index)} disabled={busy || game.status !== 'in_progress' || !ownTurn}
                  aria-label={`Row ${row + 1}, column ${column + 1}${piece ? `, ${piece.side}${piece.king ? ' king' : ''}` : ''}${isHint ? ', legal destination' : ''}`}>
                  {piece && <span className={`checker-piece ${piece.side}`}>{piece.king ? '♛' : ''}</span>}
                </button>;
              })}
            </div>
            </> : game.gameType === 'ludo' ? <LudoBoard
              game={renderedGame?.gameType === 'ludo' ? renderedGame : game}
              playerColor={currentPlayer?.side === 'red' || currentPlayer?.side === 'blue' ? currentPlayer.side : undefined}
              busy={busy}
              onRoll={() => void rollLudoDice()}
              onMoveToken={(token) => void moveLudoToken(token)}
            /> : <div className="chess-board-wrap">
              <div className="chess-board" role="grid" aria-label="Chess board">
              {Array.from({ length: 64 }, (_, displayIndex) => {
                const index = currentPlayer?.color === 'black' ? 63 - displayIndex : displayIndex;
                const row = Math.floor(index / 8);
                const column = index % 8;
                const piece = visibleChessBoard ? visibleChessBoard[index] : game.board[index];
                const activeMove = pendingChessMove?.gameId === game.id ? pendingChessMove : animatingChessMove?.gameId === game.id ? animatingChessMove : null;
                const isAnimatedDestination = activeMove?.to === index;
                const isHint = legalTargets.includes(index);
                const ownTurn = currentPlayer?.color === game.currentTurn;
                const displayRow = Math.floor(displayIndex / 8);
                const displayColumn = displayIndex % 8;
                const isBlackView = currentPlayer?.color === 'black';
                const fileLabel = String.fromCharCode((isBlackView ? 104 - displayColumn : 97 + displayColumn));
                const rankLabel = String(isBlackView ? displayRow + 1 : 8 - displayRow);
                const isResultKing = index === winnerKingSquare || index === defeatedKingSquare;
                const resultBadge = index === winnerKingSquare ? 'winner' : index === defeatedKingSquare ? 'defeated' : null;
                return <button key={index} role="gridcell" className={`chess-square ${(row + column) % 2 === 0 ? 'light' : 'dark'} ${selectedSquare === index ? 'selected' : ''} ${isHint ? 'hint' : ''} ${isHint && piece && piece.color !== currentPlayer?.color ? 'capture-hint' : ''} ${lastMove?.gameId === game.id && (lastMove.from === index || lastMove.to === index) ? 'last-move' : ''} ${lastMove?.gameId === game.id && lastMove.to === index ? 'last-destination' : ''} ${isResultKing ? 'chess-result-square' : ''}`}
                  onClick={() => void moveChess(index)} disabled={busy || game.status !== 'in_progress' || !ownTurn}
                  aria-label={`Row ${8 - row}, column ${String.fromCharCode(97 + column)}${piece ? `, ${piece.color} ${piece.type}` : ''}${isHint ? ', legal destination' : ''}`}>
                  {piece && !isAnimatedDestination && <ChessPieceGlyph type={piece.type} color={piece.color} />}
                  {resultBadge && <span className={`chess-result-badge ${resultBadge}`} role="img" aria-label={resultBadge === 'winner' ? 'Winning king' : 'Defeated king'}><CrownIcon /></span>}
                  {displayColumn === 0 && <span className="chess-coordinate rank-coordinate">{rankLabel}</span>}
                  {displayRow === 7 && <span className="chess-coordinate file-coordinate">{fileLabel}</span>}
                </button>;
              })}
              </div>
              {(() => {
                const activeMove = pendingChessMove?.gameId === game.id ? pendingChessMove : animatingChessMove?.gameId === game.id ? animatingChessMove : null;
                const movingPiece = activeMove && game.board[activeMove.from];
                if (!activeMove || !movingPiece) return null;
                const blackView = currentPlayer?.color === 'black';
                const fromDisplay = blackView ? 63 - activeMove.from : activeMove.from;
                const toDisplay = blackView ? 63 - activeMove.to : activeMove.to;
                const fromRow = Math.floor(fromDisplay / 8);
                const fromColumn = fromDisplay % 8;
                const rowDelta = Math.floor(toDisplay / 8) - fromRow;
                const columnDelta = (toDisplay % 8) - fromColumn;
                const promoted = movingPiece.type === 'pawn' && (Math.floor(activeMove.to / 8) === 0 || Math.floor(activeMove.to / 8) === 7);
                const promotionType: ChessPiece['type'] = 'promotion' in activeMove
                  ? activeMove.promotion as ChessPiece['type']
                  : 'queen';
                return <div key={`${activeMove.from}-${activeMove.to}`} className="chess-moving-piece" aria-hidden="true"
                  style={{ left: `calc(3px + ${fromColumn * 12.5}% - ${fromColumn * 0.75}px)`, top: `calc(3px + ${fromRow * 12.5}% - ${fromRow * 0.75}px)`, '--move-x': `${columnDelta * 100}%`, '--move-y': `${rowDelta * 100}%` } as CSSProperties}>
                  <ChessPieceGlyph type={promoted ? promotionType : movingPiece.type} color={movingPiece.color} />
                </div>;
              })()}
              {game.gameType === 'chess' && promotionSquare !== null && promotionDisplayColumn !== null && (
                <div className="promotion-menu" role="group" aria-label="Choose a promotion piece" style={{ left: `calc(3px + ${promotionDisplayColumn * 12.5}% - ${promotionDisplayColumn * 0.75}px)` }}>
                {(['queen', 'rook', 'bishop', 'knight'] as const).map((type) => (
                  <button key={type} className="promotion-menu-choice" disabled={busy} onClick={() => void submitChessMove(promotionSquare, type)} aria-label={`Promote to ${type}`} title={`Promote to ${type}`}>
                    <ChessPieceGlyph type={type} color={game.currentTurn} />
                  </button>
                ))}
                </div>
              )}
              </div>
            }
            {showRoomClosedPopup && game?.closedBy && (
              <div className="board-result-layer">
                <section className="result-dialog loss" role="dialog" aria-labelledby="room-closed-title" aria-describedby="room-closed-copy">
                  <div className="result-dialog-mark" aria-hidden="true">×</div>
                  <p className="eyebrow">{gameName} · ROOM CLOSED</p>
                  <h2 id="room-closed-title">Room closed</h2>
                  <p id="room-closed-copy">
                    {game.closedBy.playerId === playerId
                      ? 'You closed this room.'
                      : `${game.closedBy.playerName} left the room. This match is closed.`}
                  </p>
                  <div className="result-actions">
                    <button className="result-dismiss" onClick={() => setDismissedRoomClosedGameId(game.id)}>View board</button>
                    <button className="result-leave" onClick={() => void leaveRoom()} disabled={busy}>Leave room</button>
                  </div>
                </section>
              </div>
            )}
            {showResultPopup && game && matchResult && (
              <div className="board-result-layer">
                <section className={`result-dialog ${matchResult}`} role="dialog" aria-labelledby="result-title" aria-describedby="result-copy">
                  <div className="result-dialog-mark" aria-hidden="true">{matchResult === 'win' ? <CrownIcon /> : matchResult === 'loss' ? '♟' : '＝'}</div>
                  <p className="eyebrow">{gameName} · MATCH COMPLETE</p>
                  <h2 id="result-title">{matchResult === 'win' ? 'You win!' : matchResult === 'loss' ? 'You lose' : 'It’s a draw'}</h2>
                  <p id="result-copy">
                    {rematchDeclinedBy
                      ? `${rematchDeclinedBy.playerId === playerId ? 'You rejected' : `${rematchDeclinedBy.playerName} rejected`} the rematch request.`
                      : requestingRematchPlayer
                        ? `${requestingRematchPlayer.name} is requesting a rematch.`
                        : myRematchRequested
                          ? `Waiting for ${opponentName} to accept the rematch.`
                          : matchResult === 'win' ? `Great game. You beat ${opponentName}.` : matchResult === 'loss' ? `${opponentName} wins this time. Ready for a rematch?` : 'A close match. You both played well.'}
                  </p>
                  <div className="result-actions">
                    <button className="result-dismiss" onClick={() => setDismissedResultGameId(game.id)}>View board</button>
                    {myRematchRequested ? (
                      <button className="result-rematch" disabled>Waiting for opponent…</button>
                    ) : requestingRematchPlayer ? (
                      <>
                        <button className="result-rematch" onClick={() => void rematchGame('accept')} disabled={busy}>Accept ↻</button>
                        <button className="result-leave" onClick={() => void rematchGame('reject')} disabled={busy}>Reject</button>
                      </>
                    ) : (
                      <button className="result-rematch" onClick={() => void rematchGame('request')} disabled={busy}>{busy ? 'Requesting…' : 'Rematch ↻'}</button>
                    )}
                    <button className="result-leave" onClick={() => void leaveRoom()} disabled={busy}>Leave room</button>
                  </div>
                </section>
              </div>
            )}
            </div>
            <div className="game-status" aria-live="polite">
              {game.status === 'waiting' && game.challengeStatus === 'pending' && <><span className="status-dot waiting" /> Waiting for {game.challengeTo?.username ?? 'the opponent'} to accept</>}
              {game.status === 'waiting' && game.challengeStatus === 'rejected' && <><span className="status-dot waiting" /> {game.challengeTo?.username ?? 'The opponent'} rejected the match request</>}
              {game.status === 'waiting' && !game.challengeStatus && <><span className="status-dot waiting" /> Waiting for a second player</>}
              {game.status === 'in_progress' && <><span className={`status-dot ${game.currentTurn}`} /> {currentPlayer && playerSide(currentPlayer) === game.currentTurn ? 'Your turn' : `${turnPlayer?.name ?? 'Player'}’s turn`}</>}
              {game.closedBy && <><span className="status-dot waiting" /> {game.closedBy.playerId === playerId ? 'You closed this room.' : `${game.closedBy.playerName} left. This match is closed.`}</>}
              {game.status === 'finished' && !game.closedBy && (game.winner ? <><span className={`status-dot ${game.winner}`} /> {game.players.find((player) => playerSide(player) === game.winner)?.name} wins!</> : game.gameType === 'chess' && game.drawReason ? `Draw · ${game.drawReason.replaceAll('_', ' ')}` : 'It’s a draw!')}
            </div>
            {game.status === 'waiting' && game.challengeStatus === 'accepted' && game.players[1] && (
              <div className="ready-room">
                <p>{game.readyPlayerIds?.includes(playerId ?? '') ? 'You are ready. Waiting for your opponent.' : 'Both players must be ready to start.'}</p>
                <button className="rematch-button" onClick={() => void setReady()} disabled={busy || game.readyPlayerIds?.includes(playerId ?? '')}>
                  {game.readyPlayerIds?.includes(playerId ?? '') ? 'Ready ✓' : 'Ready'} <span>→</span>
                </button>
              </div>
            )}
            {game.gameType === 'chess' && game.status === 'in_progress' && game.drawClaimAvailable
              && currentPlayer && playerSide(currentPlayer) === game.currentTurn && (
                <button className="draw-claim-button" onClick={() => void claimDraw()} disabled={busy}>Claim draw</button>
              )}
            {game.status === 'finished' && !game.closedBy && currentPlayer && (
              requestingRematchPlayer && !showResultPopup ? (
                <div className="rematch-request" role="alert">
                  <p>{requestingRematchPlayer.name} is requesting a rematch</p>
                  <div className="rematch-request-actions">
                    <button onClick={() => void rematchGame('accept')} disabled={busy}>Accept</button>
                    <button onClick={() => void rematchGame('reject')} disabled={busy}>Reject</button>
                  </div>
                </div>
              ) : myRematchRequested ? (
                <button className="rematch-button" disabled>
                  Waiting for {opponentName} to accept… <span>↻</span>
                </button>
              ) : !requestingRematchPlayer ? (
                <button className="rematch-button" onClick={() => void rematchGame('request')} disabled={busy}>
                  Rematch{game.difficulty ? ` · ${game.difficulty.toUpperCase()}` : ''} <span>↻</span>
                </button>
              ) : null
            )}
          </div>

          <aside className="match-sidebar">
            <div className="side-card">
              <div className="side-card-title"><span>THE MATCH</span><span className={game.closedBy ? 'closed-label' : 'live-label'}>● {game.closedBy ? 'CLOSED' : 'LIVE'}</span></div>
              {game.players.map((player, index) => (
                <div className="player-row" key={player?.id ?? index}>
                  <span className={`avatar ${playerSide(player) ?? (index === 0 ? 'red' : game.gameType === 'connect4' ? 'yellow' : game.gameType === 'ludo' ? 'blue' : 'black')}`}>{player?.name.slice(0, 1).toUpperCase() ?? '·'}</span>
                  <span className="player-details"><strong>{player?.name ?? 'Open seat'}</strong><small>{player?.isComputer ? `COMPUTER · ${game.difficulty?.toUpperCase() ?? 'MEDIUM'}` : (playerSide(player) ?? (index === 0 ? 'red' : game.gameType === 'connect4' ? 'yellow' : game.gameType === 'ludo' ? 'blue' : 'black')).toUpperCase()}</small></span>
                  {player?.id === playerId && <span className="you-tag">YOU</span>}
                </div>
              ))}
            </div>
          </aside>
        </section>
      ) : (
        <>
        <section className="game-picker" aria-label="Choose a game">
          {([['connect4', 'Connect Four', 'Line up four discs to win.'], ['checkers', 'Checkers', 'Capture pieces and crown your kings.'], ['chess', 'Chess', 'Plan ahead and checkmate the king.'], ['ludo', 'Ludo', 'Roll a six and race home.']] as const).map(([type, title, copy]) => (
            <button key={type} className={`game-choice ${selectedGame === type ? 'active' : ''}`} onClick={() => setSelectedGame(type)} aria-pressed={selectedGame === type}>
              <span className="game-choice-name">{title}</span><span className="game-choice-copy">{copy}</span>
            </button>
          ))}
        </section>
        <section className="lobby" aria-label="Start or join a match">
          <div className="lobby-card computer-card">
            <div className="card-topline"><div className={`card-icon computer-icon ${selectedGame}`}><LobbyGameIcon key={selectedGame} game={selectedGame} /></div><span className="card-game-tag">{selectedGameName}</span></div>
            <p className="eyebrow">{selectedGameName.toUpperCase()} · SOLO PLAY</p>
            <h2>Play vs computer</h2>
            <p className="card-copy">Choose a difficulty and play {selectedGameName} against the computer.</p>
            <div className="lobby-fields">
              <label htmlFor="computer-name">YOUR NAME</label>
              <input id="computer-name" value={playerName} onChange={(event) => setPlayerName(event.target.value)} maxLength={24} />
              <div className="difficulty-buttons">
                {(['easy', 'medium', 'hard'] as const).map((difficulty) => (
                  <button type="button" key={difficulty} className="secondary-button" disabled={busy} onClick={() => void createGame('computer', difficulty)}>
                    {startingMatch === difficulty ? 'Starting…' : difficulty[0].toUpperCase() + difficulty.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lobby-card create-card">
            <div className="card-topline"><div className={`card-icon sun-icon ${selectedGame}`}><LobbyGameIcon key={selectedGame} game={selectedGame} /></div><span className="card-game-tag">{selectedGameName}</span></div>
            <p className="eyebrow">{selectedGameName.toUpperCase()} · PLAY WITH SOMEONE</p>
            <h2>Choose your opponent</h2>
            <p className="card-copy">Search for a player by username and send a match request.</p>
            <form onSubmit={(event) => { event.preventDefault(); void createGame('player'); }}>
              <label htmlFor="opponent-username">OPPONENT USERNAME</label>
              <input id="opponent-username" value={opponentUsername} onChange={(event) => setOpponentUsername(event.target.value)} maxLength={24} required />
              <button type="submit" className="primary-button" disabled={busy}>{startingMatch === 'friend' ? 'Sending…' : 'Send match request'} <span>→</span></button>
            </form>
          </div>

          <div className="lobby-card join-card">
            <div className="card-icon green-icon">
              <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5">
                <path d="M7 17 17 7M8 7h9v9" />
              </svg>
            </div>
            <p className="eyebrow">MATCH REQUESTS</p>
            <h2>{incomingChallenges.length ? 'Opponent requests' : 'No requests yet'}</h2>
            {incomingChallenges.length ? incomingChallenges.map((challenge) => (
              <div className="challenge-request" key={challenge.id}>
                <p>{challenge.players[0]?.name ?? 'A player'} wants to play {challenge.gameType === 'chess' ? 'Chess' : challenge.gameType === 'checkers' ? 'Checkers' : challenge.gameType === 'ludo' ? 'Ludo' : 'Connect Four'}.</p>
                <div className="rematch-request-actions">
                  <button type="button" onClick={() => void acceptChallenge(challenge)} disabled={busy}>Accept</button>
                  <button type="button" onClick={() => void rejectChallenge(challenge)} disabled={busy}>Reject</button>
                </div>
              </div>
            )) : <p className="card-copy">Requests from other players will appear here.</p>}
          </div>
        </section>
        </>
      )}

      {canJoin && (
        <section className="join-banner">
          <span>A friend has opened a room for you.</span>
          <button className="secondary-button" disabled={busy} onClick={() => void joinGame()}>Join as {playerName} <span>→</span></button>
        </section>
      )}

      <footer><span>PLAYROOM · A LITTLE FRIENDLY COMPETITION</span><span>JUST FOR FUN · NO MONEY INVOLVED</span></footer>
    </main>
  );
}
