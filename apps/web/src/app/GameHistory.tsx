import { useState } from 'react';
import ChessPieceGlyph from './ChessPieceGlyph';
import LudoBoard from './LudoBoard';

type ReviewPlayer = {
  id: string;
  name: string;
  disc?: 'red' | 'yellow';
  side?: 'red' | 'black' | 'blue';
  color?: 'white' | 'black';
  isComputer?: boolean;
};

type ReviewBase = {
  id: string;
  status: 'waiting' | 'in_progress' | 'finished';
  players: [ReviewPlayer, ReviewPlayer | null];
  currentTurn: string;
  winner: string | null;
};

type ReviewState =
  | (ReviewBase & { gameType: 'connect4'; board: ('red' | 'yellow' | null)[] })
  | (ReviewBase & { gameType: 'checkers'; board: ({ side: 'red' | 'black'; king: boolean } | null)[] })
  | (ReviewBase & { gameType: 'chess'; board: ({ color: 'white' | 'black'; type: 'pawn' | 'knight' | 'bishop' | 'rook' | 'queen' | 'king' } | null)[] })
  | (ReviewBase & {
    gameType: 'ludo';
    currentTurn: 'red' | 'blue';
    winner: 'red' | 'blue' | null;
    tokens: Record<'red' | 'blue', number[]>;
    dice: number | null;
    lastDice: number | null;
    lastRollNoMoves: boolean;
    legalTokens: number[];
  });

type ReviewMove = {
  playerId: string;
  playerName: string;
  action: Record<string, string | number>;
  snapshot: ReviewState;
  quality?: 'brilliant' | 'great' | 'good' | 'common' | 'inaccuracy' | 'mistake' | 'blunder';
};

export type GameHistoryRecord = {
  id: string;
  gameId: string;
  roundId: string;
  gameType: ReviewState['gameType'];
  opponent: string;
  result: 'win' | 'loss' | 'draw';
  startState: ReviewState;
  moves: ReviewMove[];
  finalState: ReviewState;
  finishedAt: string;
};

function gameName(type: GameHistoryRecord['gameType']): string {
  return type === 'connect4' ? 'Connect Four' : type === 'checkers' ? 'Checkers' : type === 'chess' ? 'Chess' : 'Ludo';
}

function moveText(move: ReviewMove, gameType: GameHistoryRecord['gameType']): string {
  const { action } = move;
  if (gameType === 'connect4') return `Column ${Number(action.column) + 1}`;
  if (gameType === 'ludo') return action.type === 'roll' ? 'Roll the dice' : `Move token ${Number(action.token) + 1}`;
  if (gameType === 'chess') {
    const square = (index: number) => `${String.fromCharCode(97 + index % 8)}${8 - Math.floor(index / 8)}`;
    const from = Number(action.from);
    const to = Number(action.to);
    const promotion = action.promotion === 'queen' ? '' : `=${String(action.promotion).slice(0, 1).toUpperCase()}`;
    return `${square(from)}–${square(to)}${promotion}`;
  }
  const square = (index: number) => `${String.fromCharCode(65 + index % 8)}${Math.floor(index / 8) + 1}`;
  return `${square(Number(action.from))}–${square(Number(action.to))}`;
}

function qualityMark(quality: NonNullable<ReviewMove['quality']>): string | null {
  switch (quality) {
    case 'brilliant': return '★';
    case 'great': return '!!';
    case 'good': return '!';
    case 'inaccuracy': return '?!';
    case 'mistake': return '?';
    case 'blunder': return '??';
    case 'common': return null;
  }
}

function ReviewBoard({ state, activeMove }: { state: ReviewState; activeMove?: ReviewMove }) {
  if (state.gameType === 'connect4') {
    return <div className="board review-connect4" role="grid" aria-label="Connect Four position">
      {state.board.map((cell, index) => <div className="board-slot" role="gridcell" key={index}><span className={`disc ${cell ?? 'empty'}`} /></div>)}
    </div>;
  }
  if (state.gameType === 'checkers') {
    return <div className="checkers-board review-checkers" role="grid" aria-label="Checkers position">
      {state.board.map((piece, index) => {
        const dark = (Math.floor(index / 8) + index % 8) % 2 === 1;
        return <div className={`checkers-square ${dark ? 'dark' : 'light'}`} role="gridcell" key={index}>
          {piece && <span className={`checker-piece ${piece.side}`}>{piece.king ? '♛' : ''}</span>}
        </div>;
      })}
    </div>;
  }
  if (state.gameType === 'chess') {
    return <div className="chess-board-wrap review-chess">
      <div className="chess-board" role="grid" aria-label="Chess position">
        {state.board.map((piece, index) => <div className={`chess-square ${(Math.floor(index / 8) + index % 8) % 2 === 0 ? 'light' : 'dark'}`} role="gridcell" key={index}>
          {piece && <ChessPieceGlyph type={piece.type} color={piece.color} />}
          {index % 8 === 0 && <span className="chess-coordinate rank-coordinate">{8 - Math.floor(index / 8)}</span>}
          {Math.floor(index / 8) === 7 && <span className="chess-coordinate file-coordinate">{String.fromCharCode(97 + index % 8)}</span>}
          {activeMove?.quality && Number(activeMove.action.to) === index && qualityMark(activeMove.quality) && (
            <span className={`review-quality-marker ${activeMove.quality}`} title={`Move quality: ${activeMove.quality}`} aria-label={`Move quality: ${activeMove.quality}`}>
              {qualityMark(activeMove.quality)}
            </span>
          )}
        </div>)}
      </div>
    </div>;
  }
  return <LudoBoard game={state} busy playerColor={undefined} onRoll={() => undefined} onMoveToken={() => undefined} />;
}

export default function GameHistory({ games, loading, error, onClose }: {
  games: GameHistoryRecord[];
  loading: boolean;
  error: string;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const selected = games.find((game) => game.id === selectedId) ?? null;
  const position = selected
    ? step === 0 ? selected.startState
      : step === selected.moves.length ? selected.finalState
        : selected.moves[step - 1]?.snapshot ?? selected.startState
    : null;
  const activeMove = selected && step > 0 ? selected.moves[step - 1] : undefined;

  function selectGame(game: GameHistoryRecord) {
    setSelectedId(game.id);
    setStep(0);
  }

  return <section className="history-layout" aria-label="Completed game history">
    <div className="history-heading">
      <div><p className="eyebrow">YOUR ACCOUNT</p><h2>Game history</h2><p className="card-copy">Completed matches are saved here for review.</p></div>
      <button className="quiet-button" onClick={onClose}>Back to games</button>
    </div>
    {error && <p className="history-error" role="alert">{error}</p>}
    {loading && <p className="card-copy">Loading your matches…</p>}
    {!loading && !error && games.length === 0 && <p className="history-empty">Completed matches will appear here after you play.</p>}
    {games.length > 0 && <div className="history-content">
      <div className="history-list" aria-label="Completed matches">
        {games.map((game) => <button key={game.id} className={`history-item ${selected?.id === game.id ? 'active' : ''}`} onClick={() => selectGame(game)}>
          <span><strong>{gameName(game.gameType)}</strong><small>vs {game.opponent}</small></span>
          <span className={`history-result ${game.result}`}>{game.result}</span>
          <time dateTime={game.finishedAt}>{new Date(game.finishedAt).toLocaleDateString()}</time>
        </button>)}
      </div>
      {selected && position && <section className="history-review" aria-label="Game review">
        <div className="review-title">
          <div><p className="eyebrow">{gameName(selected.gameType).toUpperCase()} · {selected.result.toUpperCase()}</p><h3>vs {selected.opponent}</h3></div>
          <span>{step === 0 ? 'Starting position' : step === selected.moves.length ? 'Final position' : `Move ${step} of ${selected.moves.length}`}</span>
        </div>
        <ReviewBoard state={position} activeMove={activeMove} />
        <div className="review-controls">
          <button className="secondary-button" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0}>← Previous</button>
          <button className="secondary-button" onClick={() => setStep((current) => Math.min(selected.moves.length, current + 1))} disabled={step >= selected.moves.length}>Next →</button>
        </div>
        {selected.gameType === 'chess' && <p className="review-disclaimer">Chess move labels are estimates based on the position and material change.</p>}
        <ol className="review-moves">
          {selected.moves.map((move, index) => <li key={`${move.playerId}-${index}`}>
            <button className={step === index + 1 ? 'active' : ''} onClick={() => setStep(index + 1)}>
              <span>{index + 1}. {move.playerName}: {moveText(move, selected.gameType)}</span>
              {move.quality && <span className={`move-quality ${move.quality}`}>{move.quality}</span>}
            </button>
          </li>)}
        </ol>
      </section>}
    </div>}
  </section>;
}
