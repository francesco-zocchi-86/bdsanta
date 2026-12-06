import { useCallback, useEffect, useRef, useState } from 'react';

export type DPadDirection = 'up' | 'down' | 'left' | 'right';

export interface JoypadState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  /** Normalized analog/directional vector X in [-1, 1] */
  x: number;
  /** Normalized analog/directional vector Y in [-1, 1] */
  y: number;
  actionA: boolean;
  actionB: boolean;
}

export interface VirtualJoypadProps {
  /** '4way' (full D-Pad/thumbstick) or '2way' (left/right only) */
  mode?: '4way' | '2way';
  labelA?: string;
  labelB?: string;
  toneA?: 'amber' | 'cyan' | 'green' | 'danger';
  toneB?: 'amber' | 'cyan' | 'green' | 'danger';
  showB?: boolean;
  onChange: (state: JoypadState) => void;
  onPressA?: () => void;
  onPressB?: () => void;
  onDirectionTap?: (dir: DPadDirection) => void;
}

const TONE_COLORS: Record<'amber' | 'cyan' | 'green' | 'danger', { border: string; glow: string; bg: string; text: string }> = {
  amber: {
    border: 'rgba(245, 158, 11, 0.85)',
    glow: '0 0 18px rgba(245, 158, 11, 0.42)',
    bg: 'rgba(245, 158, 11, 0.16)',
    text: '#fde68a',
  },
  cyan: {
    border: 'rgba(34, 211, 238, 0.85)',
    glow: '0 0 18px rgba(34, 211, 238, 0.42)',
    bg: 'rgba(34, 211, 238, 0.16)',
    text: '#cffafe',
  },
  green: {
    border: 'rgba(34, 197, 94, 0.85)',
    glow: '0 0 18px rgba(34, 197, 94, 0.42)',
    bg: 'rgba(34, 197, 94, 0.16)',
    text: '#dcfce7',
  },
  danger: {
    border: 'rgba(239, 68, 68, 0.85)',
    glow: '0 0 18px rgba(239, 68, 68, 0.42)',
    bg: 'rgba(239, 68, 68, 0.16)',
    text: '#fee2e2',
  },
};

export function VirtualJoypad({
  mode = '4way',
  labelA = 'A',
  labelB = 'B',
  toneA = 'amber',
  toneB = 'cyan',
  showB = true,
  onChange,
  onPressA,
  onPressB,
  onDirectionTap,
}: VirtualJoypadProps) {
  const stateRef = useRef<JoypadState>({
    up: false,
    down: false,
    left: false,
    right: false,
    x: 0,
    y: 0,
    actionA: false,
    actionB: false,
  });

  const [uiState, setUiState] = useState<JoypadState>(stateRef.current);
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePadPointerRef = useRef<number | null>(null);
  const lastTapDirRef = useRef<DPadDirection | null>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onPressARef = useRef(onPressA);
  onPressARef.current = onPressA;
  const onPressBRef = useRef(onPressB);
  onPressBRef.current = onPressB;
  const onDirectionTapRef = useRef(onDirectionTap);
  onDirectionTapRef.current = onDirectionTap;

  const emit = useCallback((next: JoypadState) => {
    stateRef.current = next;
    setUiState(next);
    onChangeRef.current(next);
  }, []);

  const updateStickFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = Math.max(16, rect.width * 0.38);

      let dx = (clientX - cx) / maxR;
      let dy = mode === '2way' ? 0 : (clientY - cy) / maxR;
      const mag = Math.hypot(dx, dy);
      if (mag > 1) {
        dx /= mag;
        dy /= mag;
      }

      const dead = 0.22;
      const nx = Math.abs(dx) < dead ? 0 : dx;
      const ny = Math.abs(dy) < dead ? 0 : dy;

      const left = nx < -0.35;
      const right = nx > 0.35;
      const up = mode === '4way' && ny < -0.35;
      const down = mode === '4way' && ny > 0.35;

      let dominant: DPadDirection | null = null;
      if (Math.abs(nx) >= Math.abs(ny)) {
        if (left) dominant = 'left';
        else if (right) dominant = 'right';
      } else {
        if (up) dominant = 'up';
        else if (down) dominant = 'down';
      }

      if (dominant && dominant !== lastTapDirRef.current) {
        lastTapDirRef.current = dominant;
        onDirectionTapRef.current?.(dominant);
      } else if (!dominant) {
        lastTapDirRef.current = null;
      }

      emit({
        ...stateRef.current,
        up,
        down,
        left,
        right,
        x: Number(nx.toFixed(3)),
        y: Number(ny.toFixed(3)),
      });
    },
    [emit, mode],
  );

  const releaseStick = useCallback(() => {
    activePadPointerRef.current = null;
    lastTapDirRef.current = null;
    emit({
      ...stateRef.current,
      up: false,
      down: false,
      left: false,
      right: false,
      x: 0,
      y: 0,
    });
  }, [emit]);

  const setAction = useCallback(
    (which: 'A' | 'B', pressed: boolean) => {
      const prev = stateRef.current;
      if (which === 'A') {
        if (pressed && !prev.actionA) {
          onPressARef.current?.();
        }
        emit({ ...prev, actionA: pressed });
      } else {
        if (pressed && !prev.actionB) {
          onPressBRef.current?.();
        }
        emit({ ...prev, actionB: pressed });
      }
    },
    [emit],
  );

  useEffect(() => {
    const keys = new Set<string>();

    const syncKeys = (e: KeyboardEvent, isDown: boolean) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const handled =
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === ' ' ||
        e.key === 'a' ||
        e.key === 'A' ||
        e.key === 'd' ||
        e.key === 'D' ||
        e.key === 'w' ||
        e.key === 'W' ||
        e.key === 's' ||
        e.key === 'S' ||
        e.key === 'z' ||
        e.key === 'Z' ||
        e.key === 'x' ||
        e.key === 'X';

      if (!handled) return;
      e.preventDefault();

      const key = e.key.toLowerCase();
      const wasDown = keys.has(key);
      if (isDown) keys.add(key);
      else keys.delete(key);

      const left = keys.has('arrowleft') || keys.has('a');
      const right = keys.has('arrowright') || keys.has('d');
      const up = mode === '4way' && (keys.has('arrowup') || keys.has('w'));
      const down = mode === '4way' && (keys.has('arrowdown') || keys.has('s'));
      const actionA = keys.has(' ') || keys.has('z');
      const actionB = keys.has('x');

      if (isDown && !wasDown) {
        if (key === 'arrowleft' || key === 'a') onDirectionTapRef.current?.('left');
        if (key === 'arrowright' || key === 'd') onDirectionTapRef.current?.('right');
        if (mode === '4way' && (key === 'arrowup' || key === 'w')) onDirectionTapRef.current?.('up');
        if (mode === '4way' && (key === 'arrowdown' || key === 's')) onDirectionTapRef.current?.('down');
        if (key === ' ' || key === 'z') onPressARef.current?.();
        if (key === 'x') onPressBRef.current?.();
      }

      emit({
        up,
        down,
        left,
        right,
        x: (right ? 1 : 0) - (left ? 1 : 0),
        y: (down ? 1 : 0) - (up ? 1 : 0),
        actionA,
        actionB,
      });
    };

    const handleDown = (e: KeyboardEvent) => syncKeys(e, true);
    const handleUp = (e: KeyboardEvent) => syncKeys(e, false);

    window.addEventListener('keydown', handleDown);
    window.addEventListener('keyup', handleUp);
    return () => {
      window.removeEventListener('keydown', handleDown);
      window.removeEventListener('keyup', handleUp);
    };
  }, [emit, mode]);

  const styleA = TONE_COLORS[toneA];
  const styleB = TONE_COLORS[toneB];

  return (
    <div
      className="virtual-joypad"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '12px 14px',
        borderRadius: 16,
        background: 'linear-gradient(180deg, rgba(20, 31, 44, 0.92), rgba(11, 16, 22, 0.96))',
        border: '1px solid rgba(56, 189, 248, 0.22)',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        touchAction: 'none',
      }}
    >
      {/* Left Thumbstick / D-Pad */}
      <div
        ref={padRef}
        role="group"
        aria-label="Joypad direzionale"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          activePadPointerRef.current = e.pointerId;
          updateStickFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (activePadPointerRef.current !== e.pointerId) return;
          e.preventDefault();
          updateStickFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (activePadPointerRef.current !== e.pointerId) return;
          releaseStick();
        }}
        onPointerCancel={(e) => {
          if (activePadPointerRef.current !== e.pointerId) return;
          releaseStick();
        }}
        style={{
          position: 'relative',
          width: mode === '2way' ? 132 : 114,
          height: mode === '2way' ? 76 : 114,
          borderRadius: mode === '2way' ? 999 : '50%',
          background: 'radial-gradient(circle at 50% 45%, rgba(34, 211, 238, 0.14), rgba(15, 23, 34, 0.92))',
          border: '1.5px solid rgba(148, 163, 184, 0.3)',
          boxShadow: 'inset 0 2px 12px rgba(0,0,0,0.65)',
          touchAction: 'none',
          flexShrink: 0,
        }}
      >
        {mode === '4way' && (
          <>
            <span
              style={{
                position: 'absolute',
                top: 7,
                left: '50%',
                transform: 'translateX(-50%)',
                fontSize: 11,
                color: uiState.up ? '#22d3ee' : 'rgba(148, 163, 184, 0.55)',
                pointerEvents: 'none',
              }}
            >
              ▲
            </span>
            <span
              style={{
                position: 'absolute',
                bottom: 7,
                left: '50%',
                transform: 'translateX(-50%)',
                fontSize: 11,
                color: uiState.down ? '#22d3ee' : 'rgba(148, 163, 184, 0.55)',
                pointerEvents: 'none',
              }}
            >
              ▼
            </span>
          </>
        )}
        <span
          style={{
            position: 'absolute',
            left: 9,
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: 11,
            color: uiState.left ? '#22d3ee' : 'rgba(148, 163, 184, 0.55)',
            pointerEvents: 'none',
          }}
        >
          ◀
        </span>
        <span
          style={{
            position: 'absolute',
            right: 9,
            top: '50%',
            transform: 'translateY(-50%)',
            fontSize: 11,
            color: uiState.right ? '#22d3ee' : 'rgba(148, 163, 184, 0.55)',
            pointerEvents: 'none',
          }}
        >
          ▶
        </span>

        {/* Movable glass thumb knob */}
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: 44,
            height: 44,
            borderRadius: '50%',
            transform: `translate(calc(-50% + ${uiState.x * 26}px), calc(-50% + ${uiState.y * 26}px))`,
            background:
              uiState.x !== 0 || uiState.y !== 0
                ? 'radial-gradient(circle at 35% 30%, rgba(165, 243, 252, 0.5), rgba(34, 211, 238, 0.25))'
                : 'radial-gradient(circle at 35% 30%, rgba(148, 163, 184, 0.35), rgba(30, 41, 59, 0.85))',
            border: '1.5px solid rgba(207, 250, 254, 0.45)',
            boxShadow:
              uiState.x !== 0 || uiState.y !== 0
                ? '0 0 14px rgba(34, 211, 238, 0.45)'
                : '0 2px 8px rgba(0, 0, 0, 0.5)',
            pointerEvents: 'none',
            transition: activePadPointerRef.current === null ? 'transform 110ms ease-out' : 'none',
          }}
        />
      </div>

      {/* Right Arcade Action Buttons */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexShrink: 0,
        }}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            setAction('A', true);
          }}
          onPointerUp={() => setAction('A', false)}
          onPointerCancel={() => setAction('A', false)}
          style={{
            width: 66,
            height: 66,
            borderRadius: '50%',
            border: `2px solid ${styleA.border}`,
            background: uiState.actionA ? styleA.border : styleA.bg,
            color: uiState.actionA ? '#0b1016' : styleA.text,
            boxShadow: uiState.actionA ? `${styleA.glow}, inset 0 0 10px rgba(255,255,255,0.4)` : styleA.glow,
            fontWeight: 800,
            fontSize: '0.78rem',
            letterSpacing: '0.04em',
            cursor: 'pointer',
            touchAction: 'none',
            transform: uiState.actionA ? 'scale(0.94)' : 'scale(1)',
            transition: 'transform 70ms ease',
            marginTop: showB ? 18 : 0,
          }}
        >
          {labelA}
        </button>

        {showB && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              setAction('B', true);
            }}
            onPointerUp={() => setAction('B', false)}
            onPointerCancel={() => setAction('B', false)}
            style={{
              width: 66,
              height: 66,
              borderRadius: '50%',
              border: `2px solid ${styleB.border}`,
              background: uiState.actionB ? styleB.border : styleB.bg,
              color: uiState.actionB ? '#0b1016' : styleB.text,
              boxShadow: uiState.actionB ? `${styleB.glow}, inset 0 0 10px rgba(255,255,255,0.4)` : styleB.glow,
              fontWeight: 800,
              fontSize: '0.78rem',
              letterSpacing: '0.04em',
              cursor: 'pointer',
              touchAction: 'none',
              transform: uiState.actionB ? 'scale(0.94)' : 'scale(1)',
              transition: 'transform 70ms ease',
              marginBottom: 18,
            }}
          >
            {labelB}
          </button>
        )}
      </div>
    </div>
  );
}
