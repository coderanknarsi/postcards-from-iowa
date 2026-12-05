import { useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import { Cube, GameBoard, HitchLinks, type Sprite } from '../../BoardRenderer';
import {
  activeLevel,
  createGame,
  gameReducer,
  isComplete,
  isJam,
  remainingPollen,
  supplyBundleSize,
  totalRemainingTiles,
  type Level,
} from '../../game';

export interface AdminPlaytestModalProps {
  level: Level;
  seed?: number;
  photoPreviewUrl?: string | null;
  subtitle?: string;
  onClose: () => void;
  onVerified?: (seed: number) => void;
}

/**
 * Isolated real-engine playtest modal for the Admin Console.
 * Runs the exact production puzzle engine (`createGame` + `gameReducer` + `GameBoard`)
 * in pure React component state — zero writes to localStorage, progress, diesel,
 * coins, Pop Cans XP, leaderboards, ads, or sponsor tracking.
 */
export function AdminPlaytestModal({
  level,
  seed,
  subtitle,
  onClose,
  onVerified,
}: AdminPlaytestModalProps) {
  const [game, dispatch] = useReducer(gameReducer, level, (lvl) => createGame(lvl));
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [showAccessible, setShowAccessible] = useState(true);
  const [sprite, setSprite] = useState<Sprite>('bee');
  const slotsRef = useRef<HTMLElement | null>(null);
  const trayRef = useRef<HTMLElement | null>(null);

  const currentLevel = activeLevel(game);
  const totalSolid = useMemo(() => {
    let sum = 0;
    for (const row of currentLevel.board) {
      for (const cell of row) {
        if (cell > 0) sum += 1;
      }
    }
    return sum;
  }, [currentLevel.board]);

  const remaining = totalRemainingTiles(game.board);
  const cleared = Math.max(0, totalSolid - remaining);
  const percent = totalSolid > 0 ? Math.round((cleared / totalSolid) * 100) : 0;
  const complete = isComplete(game);
  const jammed = isJam(game);
  const effectiveSeed = seed ?? currentLevel.difficulty.seed;

  const reachable = useMemo(() => {
    const set = new Set<number>();
    for (const row of game.board) {
      for (const tile of row) {
        if (tile.state === 'SOLID' && tile.isAccessible && !tile.isHidden) {
          set.add(tile.colorId);
        }
      }
    }
    return set;
  }, [game.board]);

  const slotsFull = game.slots.length >= game.slotCapacity;
  const tapsCount = game.actionLog.filter((a) => a.t === 'S').length;
  const visibleRows = 4;

  const handleRestart = () => {
    dispatch({ type: 'RESTART', levelId: level.id, customLevel: level });
  };

  return (
    <div className="adm-modal-backdrop" role="dialog" aria-modal="true" aria-label={`Playtest ${currentLevel.name}`}>
      <div className="adm-playtest-dialog">
        <div className="adm-playtest-head">
          <div>
            <span className="adm-playtest-badge">Isolated Engine Playtest · Zero Player Side Effects</span>
            <h3 style={{ margin: 0 }}>{currentLevel.name}</h3>
            <small style={{ color: '#d7c29e' }}>
              {currentLevel.county} · {currentLevel.board.length}×{currentLevel.board.length} · Seed #{effectiveSeed}
              {subtitle ? ` · ${subtitle}` : ''}
            </small>
          </div>
          <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="adm-row-gap" style={{ flexWrap: 'wrap', marginBottom: 10 }}>
          <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}>
            {speed}× Speed
          </button>
          <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => setShowAccessible((v) => !v)}>
            {showAccessible ? 'Dots On' : 'Dots Off'}
          </button>
          <button
            type="button"
            className="adm-btn adm-btn-ghost adm-btn-sm"
            onClick={() => setSprite((s) => (s === 'goldfinch' ? 'bee' : 'goldfinch'))}
          >
            {sprite === 'goldfinch' ? 'Goldfinch' : 'Honeybee'}
          </button>
          <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={() => dispatch({ type: 'UNDO' })}>
            Undo
          </button>
          <button type="button" className="adm-btn adm-btn-ghost adm-btn-sm" onClick={handleRestart}>
            Restart
          </button>
          <span style={{ marginLeft: 'auto', fontSize: 12, color: '#ead8b8' }}>
            {cleared}/{totalSolid} ({percent}%) · {tapsCount} taps
          </span>
        </div>

        {complete && (
          <div className="adm-callout kind-ok" style={{ marginBottom: 10 }}>
            <b>Cleared in {tapsCount} taps ({game.elapsedSeconds.toFixed(1)}s)!</b>
            <div className="adm-action-bar" style={{ marginTop: 8 }}>
              {onVerified && (
                <button
                  type="button"
                  className="adm-btn adm-btn-primary adm-btn-sm"
                  onClick={() => {
                    onVerified(effectiveSeed);
                    onClose();
                  }}
                >
                  Mark Seed #{effectiveSeed} Human-Verified &amp; Close
                </button>
              )}
            </div>
          </div>
        )}

        {jammed && !complete && (
          <div className="adm-callout kind-error" style={{ marginBottom: 10 }}>
            <b>Holding Barn Full!</b>
            <p>Undo a step or restart to test another tap sequence.</p>
          </div>
        )}

        <div className="adm-playtest-stage">
          <section className="board-zone" style={{ width: '100%', maxWidth: 380 }}>
            <GameBoard
              game={game}
              showAccessible={showAccessible}
              sprite={sprite}
              speed={speed}
              paused={complete || jammed}
              dispatch={dispatch}
            />
          </section>

          <section
            ref={slotsRef}
            data-slots={game.slotCapacity}
            className="slots"
            style={{ '--slots': game.slotCapacity, width: '100%', maxWidth: 380 } as CSSProperties}
            aria-label="Holding slots"
          >
            <HitchLinks rootRef={slotsRef} watch={game.slots} palette={currentLevel.palette} />
            {Array.from({ length: game.slotCapacity }, (_, index) => {
              const slot = game.slots.find((item) => item.boxIndex === index);
              const hasSlotPartner =
                slot != null &&
                Boolean(slot.linkId) &&
                game.slots.some(
                  (other) =>
                    other.linkId === slot.linkId &&
                    other.id !== slot.id &&
                    Math.abs(other.boxIndex - slot.boxIndex) === 1,
                );
              return (
                <div className={`slot-well ${index >= 5 ? 'slot-extra' : ''}`} key={index}>
                  {slot && (
                    <button
                      type="button"
                      data-link-id={hasSlotPartner ? slot.linkId : undefined}
                      data-link-color={hasSlotPartner ? currentLevel.palette[slot.colorId] : undefined}
                      className={`slot-button ${hasSlotPartner ? 'is-hitched' : ''}`}
                      disabled
                    >
                      <Cube
                        color={currentLevel.palette[slot.colorId]}
                        count={slot.remainingCount}
                        status={slot.status}
                        reachable={reachable.has(slot.colorId)}
                      />
                    </button>
                  )}
                </div>
              );
            })}
          </section>

          <section
            ref={trayRef}
            className={`tray ${slotsFull ? 'tray-blocked' : ''}`}
            style={{ '--cols': game.columns.length, width: '100%', maxWidth: 380 } as CSSProperties}
            aria-label="Supply queue"
          >
            <HitchLinks rootRef={trayRef} watch={game.columns} palette={currentLevel.palette} />
            {game.columns.map((column, columnIndex) => (
              <div className="tray-column" key={columnIndex}>
                {column.slice(0, visibleRows).map((block, rowIndex) => {
                  const bundleSize = supplyBundleSize(game.columns, block);
                  const hasPartner = bundleSize > 1;
                  const hidden = block.isMystery;
                  const locked = Boolean(block.isLocked || (block.pollenCache && remainingPollen(game.board) > 0));
                  const selectable = rowIndex === 0 && !locked && !slotsFull && game.slots.length + bundleSize <= game.slotCapacity && !complete;
                  return (
                    <button
                      type="button"
                      key={block.id}
                      data-link-id={hasPartner ? block.linkId : undefined}
                      data-link-color={
                        hasPartner ? (hidden || locked ? '#7d8796' : currentLevel.palette[block.colorId]) : undefined
                      }
                      disabled={!selectable}
                      className={`tray-block row-${rowIndex} ${hasPartner ? 'is-hitched' : ''} ${locked ? 'is-locked' : ''} ${block.pollenCache ? 'is-field-cache' : ''}`}
                      onClick={() => {
                        if (selectable) dispatch({ type: 'SELECT', column: columnIndex });
                      }}
                    >
                      <Cube
                        color={currentLevel.palette[block.colorId]}
                        count={block.count}
                        mystery={hidden}
                        locked={locked}
                        reachable={reachable.has(block.colorId)}
                      />
                    </button>
                  );
                })}
                {column.length === 0 && <span className="tray-empty" />}
                {column.length > visibleRows && <span className="tray-more">+{column.length - visibleRows}</span>}
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
