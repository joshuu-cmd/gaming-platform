import { useState } from 'react';
import ChessPieceGlyph from './ChessPieceGlyph';
import LudoBoard from './LudoBoard';

type ReviewPlayer = {
  id: string;
  userId?: string;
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
  chessAnalysis?: {
    bestAlternative?: { from: number; to: number };
    forkedTargets: number[];
    evaluation: number;
  };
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

function moveText(move: ReviewMove, gameType: GameHistoryRecord['gameType'], previousState?: ReviewState): string {
  const { action } = move;
  if (gameType === 'connect4') return `Column ${Number(action.column) + 1}`;
  if (gameType === 'ludo') return action.type === 'roll' ? 'Roll the dice' : `Move token ${Number(action.token) + 1}`;
  if (gameType === 'chess') {
    const square = (index: number) => `${String.fromCharCode(97 + index % 8)}${8 - Math.floor(index / 8)}`;
    const from = Number(action.from);
    const to = Number(action.to);
    const piece = previousState?.gameType === 'chess' ? previousState.board[from] : null;
    if (piece?.type === 'king' && Math.abs(from % 8 - to % 8) === 2) return to % 8 > from % 8 ? 'O-O' : 'O-O-O';
    const symbol = piece?.type === 'knight' ? 'N' : piece?.type === 'king' ? 'K' : piece?.type === 'queen' ? 'Q' : piece?.type === 'rook' ? 'R' : piece?.type === 'bishop' ? 'B' : '';
    const capture = previousState?.gameType === 'chess' && Boolean(previousState.board[to]);
    const pawnCapture = piece?.type === 'pawn' && capture ? String.fromCharCode(97 + from % 8) : '';
    const promotion = action.promotion ? `=${String(action.promotion).slice(0, 1).toUpperCase()}` : '';
    const checkmate = move.snapshot.status === 'finished' && move.snapshot.winner ? '#' : '';
    return `${symbol}${pawnCapture}${capture ? 'x' : ''}${square(to)}${promotion}${checkmate}`;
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

function chessSquare(index: number): string {
  return `${String.fromCharCode(97 + index % 8)}${8 - Math.floor(index / 8)}`;
}

function evaluationLabel(value: number): string {
  if (Math.abs(value) >= 10_000) return value > 0 ? '+M' : '−M';
  return `${value > 0 ? '+' : ''}${(value / 100).toFixed(2)}`;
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
    const evaluation = activeMove?.chessAnalysis?.evaluation ?? 0;
    const whiteShare = Math.min(95, Math.max(5, 50 + evaluation / 30));
    const arrowLine = (from: number, to: number) => ({
      x1: (from % 8 + 0.5) * 100,
      y1: (Math.floor(from / 8) + 0.5) * 100,
      x2: (to % 8 + 0.5) * 100,
      y2: (Math.floor(to / 8) + 0.5) * 100,
    });
    const showPlayedArrow = Boolean(activeMove && ['inaccuracy', 'mistake', 'blunder'].includes(activeMove.quality ?? ''));
    return <div className="review-board-stage">
      <div className="review-evaluation" aria-label={`Estimated position evaluation ${evaluationLabel(evaluation)}`}>
        <span>{evaluationLabel(evaluation)}</span>
        <div className="review-evaluation-track"><div className="review-evaluation-white" style={{ height: `${whiteShare}%` }} /></div>
      </div>
      <div className="chess-board-wrap review-chess">
        <div className="chess-board" role="grid" aria-label="Chess position">
          {state.board.map((piece, index) => {
            const squareClasses = ['chess-square', (Math.floor(index / 8) + index % 8) % 2 === 0 ? 'light' : 'dark'];
            if (activeMove && Number(activeMove.action.from) === index) squareClasses.push('review-move-from');
            if (activeMove && Number(activeMove.action.to) === index) squareClasses.push('review-move-to', activeMove.quality ?? '');
            if (activeMove?.chessAnalysis?.forkedTargets.includes(index)) squareClasses.push('review-fork-target');
            return <div className={squareClasses.join(' ')} role="gridcell" key={index}>
              {piece && <ChessPieceGlyph type={piece.type} color={piece.color} />}
              {index % 8 === 0 && <span className="chess-coordinate rank-coordinate">{8 - Math.floor(index / 8)}</span>}
              {Math.floor(index / 8) === 7 && <span className="chess-coordinate file-coordinate">{String.fromCharCode(97 + index % 8)}</span>}
              {activeMove?.quality && Number(activeMove.action.to) === index && qualityMark(activeMove.quality) && (
                <span className={`review-quality-marker ${activeMove.quality}`} title={`Move quality: ${activeMove.quality}`} aria-label={`Move quality: ${activeMove.quality}`}>
                  {qualityMark(activeMove.quality)}
                </span>
              )}
            </div>;
          })}
          <svg className="review-arrows" viewBox="0 0 800 800" aria-hidden="true">
            <defs>
              <marker id="review-arrow-suggestion" className="review-arrow-marker suggestion" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" /></marker>
              <marker id="review-arrow-fork" className="review-arrow-marker fork" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" /></marker>
              <marker id="review-arrow-error" className="review-arrow-marker error" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" /></marker>
              <marker id="review-arrow-inaccuracy" className="review-arrow-marker inaccuracy" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" /></marker>
            </defs>
            {showPlayedArrow && activeMove && (() => {
              const line = arrowLine(Number(activeMove.action.from), Number(activeMove.action.to));
              const marker = activeMove.quality === 'inaccuracy' ? 'review-arrow-inaccuracy' : 'review-arrow-error';
              return <line className={`review-arrow played ${activeMove.quality}`} {...line} markerEnd={`url(#${marker})`} />;
            })()}
            {activeMove?.chessAnalysis?.bestAlternative && (() => {
              const line = arrowLine(activeMove.chessAnalysis.bestAlternative.from, activeMove.chessAnalysis.bestAlternative.to);
              return <line className="review-arrow suggestion" {...line} markerEnd="url(#review-arrow-suggestion)" />;
            })()}
            {(activeMove?.chessAnalysis?.forkedTargets.length ?? 0) >= 2 && activeMove?.chessAnalysis?.forkedTargets.map((target) => {
              const line = arrowLine(Number(activeMove.action.to), target);
              return <line className="review-arrow fork" key={target} {...line} markerEnd="url(#review-arrow-fork)" />;
            })}
          </svg>
        </div>
      </div>
    </div>;
  }
  return <LudoBoard game={state} busy playerColor={undefined} onRoll={() => undefined} onMoveToken={() => undefined} />;
}

export default function GameHistory({ games, loading, error, accountId, onClose }: {
  games: GameHistoryRecord[];
  loading: boolean;
  error: string;
  accountId: string;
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
  const forkedPieces = position?.gameType === 'chess'
    ? activeMove?.chessAnalysis?.forkedTargets.map((square) => {
      const piece = position.board[square];
      return piece ? `${piece.color} ${piece.type} on ${chessSquare(square)}` : null;
    }).filter((piece): piece is string => piece !== null) ?? []
    : [];
  const alternative = activeMove?.chessAnalysis?.bestAlternative;
  const ownPlayerId = selected?.finalState.players.find((player) => player?.userId === accountId)?.id;
  const whitePlayer = selected?.finalState.players.find((player) => player?.color === 'white');
  const blackPlayer = selected?.finalState.players.find((player) => player?.color === 'black');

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
          <div><p className="eyebrow">GAME REVIEW · {gameName(selected.gameType).toUpperCase()}</p><h3>{selected.result === 'draw' ? 'Draw' : `${selected.result === 'win' ? 'Victory' : 'Defeat'} vs ${selected.opponent}`}</h3></div>
          <span>{step === 0 ? 'Starting position' : step === selected.moves.length ? 'Final position' : `Move ${step} of ${selected.moves.length}`}</span>
        </div>
        <div className="review-board-column">
          {selected.gameType === 'chess' && <div className="review-player black">
            <span className="review-player-piece">♚</span>
            <span className="review-player-name">{blackPlayer?.name ?? 'Black'}</span>
            <span className="review-player-role">{blackPlayer?.isComputer ? 'COMPUTER' : blackPlayer?.id === ownPlayerId ? 'YOU' : 'OPPONENT'}</span>
          </div>}
          <ReviewBoard state={position} activeMove={activeMove} />
          {selected.gameType === 'chess' && <div className="review-player white">
            <span className="review-player-piece">♔</span>
            <span className="review-player-name">{whitePlayer?.name ?? 'White'}</span>
            <span className="review-player-role">{whitePlayer?.isComputer ? 'COMPUTER' : whitePlayer?.id === ownPlayerId ? 'YOU' : 'OPPONENT'}</span>
          </div>}
          {selected.gameType !== 'chess' && <div className="review-controls">
            <button className="secondary-button" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0}>← Previous</button>
            <button className="secondary-button" onClick={() => setStep((current) => Math.min(selected.moves.length, current + 1))} disabled={step >= selected.moves.length}>Next →</button>
          </div>}
          {selected.gameType === 'chess' && <>
            <p className="review-disclaimer">Move labels and suggestions are estimates from a short engine search.</p>
            <div className="review-legend"><span><i className="suggestion" /> Better move</span><span><i className="fork" /> Fork threat</span><span><i className="mistake" /> Played mistake</span></div>
            {alternative && <p className="review-insight">Suggested alternative: {chessSquare(alternative.from)} → {chessSquare(alternative.to)}</p>}
            {forkedPieces.length >= 2 && <p className="review-insight">Fork: this move attacks {forkedPieces.join(' and ')}.</p>}
          </>}
        </div>
        {selected.gameType === 'chess' ? <div className="review-move-panel">
          <div className="review-move-heading">
            <strong>Moves</strong>
            <span>{selected.moves.length} plies</span>
          </div>
          <div className="review-move-columns"><span>WHITE · {whitePlayer?.name ?? 'White'}</span><span>BLACK · {blackPlayer?.name ?? 'Black'}</span></div>
          <ol className="review-moves chess-review-moves">
            {Array.from({ length: Math.ceil(selected.moves.length / 2) }, (_, row) => {
              const firstIndex = row * 2;
              return <li className="review-move-row" key={row}>
                <span className="review-move-number">{row + 1}.</span>
                {selected.moves.slice(firstIndex, firstIndex + 2).map((move, offset) => {
                  const index = firstIndex + offset;
                  const previousState = index === 0 ? selected.startState : selected.moves[index - 1].snapshot;
                  const notation = moveText(move, selected.gameType, previousState);
                  return <button key={`${move.playerId}-${index}`} className={`review-chess-move ${step === index + 1 ? 'active' : ''}`} onClick={() => setStep(index + 1)} aria-label={`${move.playerName}, move ${row + 1}: ${notation}${move.quality ? `, ${move.quality}` : ''}`}>
                    <span>{notation}</span>
                    {move.quality && qualityMark(move.quality) && <span className={`review-move-mark ${move.quality}`} title={move.quality}>{qualityMark(move.quality)}</span>}
                  </button>;
                })}
              </li>;
            })}
          </ol>
          <div className="review-move-navigation">
            <button className="secondary-button" onClick={() => setStep(0)} disabled={step === 0} aria-label="Go to start">⏮</button>
            <button className="secondary-button" onClick={() => setStep((current) => Math.max(0, current - 1))} disabled={step === 0} aria-label="Previous move">◀</button>
            <button className="secondary-button" onClick={() => setStep((current) => Math.min(selected.moves.length, current + 1))} disabled={step >= selected.moves.length} aria-label="Next move">▶</button>
            <button className="secondary-button" onClick={() => setStep(selected.moves.length)} disabled={step >= selected.moves.length} aria-label="Go to end">⏭</button>
          </div>
        </div> : <ol className="review-moves">
          {selected.moves.map((move, index) => <li key={`${move.playerId}-${index}`}>
            <button className={step === index + 1 ? 'active' : ''} onClick={() => setStep(index + 1)}>
              <span>{index + 1}. {moveText(move, selected.gameType, index === 0 ? selected.startState : selected.moves[index - 1].snapshot)}</span>
            </button>
          </li>)}
        </ol>}
      </section>}
    </div>}
  </section>;
}
