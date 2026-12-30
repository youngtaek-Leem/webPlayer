import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';

interface RangeSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
  /** Live value while dragging (or each keyboard adjustment when no commit handler exists). */
  onChange?: (value: number) => void;
  /** Final value when a drag ends; keyboard adjustments commit immediately. */
  onCommit?: (value: number) => void;
  onDragStart?: (value: number) => void;
  onDragEnd?: (value: number) => void;
  /** Live drag value, or null once the drag has ended (for time labels). */
  onPreview?: (value: number | null) => void;
}

/**
 * Range input with explicit drag lifecycle. Native range inputs are used (so
 * touch dragging, keyboard and accessibility keep working), while pointer
 * events tell callers when a drag starts/ends — needed for commit-on-release
 * seeking (R24W) and live video scrubbing (R27W).
 */
export function RangeSlider({
  value,
  min,
  max,
  step,
  ariaLabel,
  disabled = false,
  className,
  onChange,
  onCommit,
  onDragStart,
  onDragEnd,
  onPreview,
}: RangeSliderProps) {
  const [dragValue, setDragValue] = useState<number | null>(null);
  const draggingRef = useRef(false);
  const dragValueRef = useRef<number | null>(null);
  const callbacks = useRef({ value, onChange, onCommit, onDragStart, onDragEnd, onPreview });
  callbacks.current = { value, onChange, onCommit, onDragStart, onDragEnd, onPreview };

  const setDrag = (next: number | null) => {
    dragValueRef.current = next;
    setDragValue(next);
  };

  const safeMax = max > min ? max : min + 1;
  const display = Math.min(safeMax, Math.max(min, dragValue ?? value));
  const percent = ((display - min) / (safeMax - min)) * 100;

  const handlePointerDown = (event: PointerEvent<HTMLInputElement>) => {
    if (disabled || event.button > 0) return;
    draggingRef.current = true;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is best-effort */
    }
    callbacks.current.onDragStart?.(display);
    callbacks.current.onPreview?.(display);
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(event.currentTarget.value);
    if (!Number.isFinite(next)) return;
    if (draggingRef.current) {
      setDrag(next);
      callbacks.current.onChange?.(next);
      callbacks.current.onPreview?.(next);
    } else {
      // Keyboard / assistive adjustments skip pointer events: commit at once.
      const commit = callbacks.current.onCommit ?? callbacks.current.onChange;
      commit?.(next);
    }
  };

  const finishDrag = (event: PointerEvent<HTMLInputElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }
    const final = dragValueRef.current ?? callbacks.current.value;
    setDrag(null);
    callbacks.current.onPreview?.(null);
    callbacks.current.onCommit?.(final);
    callbacks.current.onDragEnd?.(final);
  };

  return (
    <input
      type="range"
      className={`slider ${className ?? ''}`}
      min={min}
      max={safeMax}
      step={step}
      value={display}
      disabled={disabled}
      aria-label={ariaLabel}
      style={{ '--fill': `${percent}%` } as CSSProperties}
      onPointerDown={handlePointerDown}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onChange={handleChange}
    />
  );
}
