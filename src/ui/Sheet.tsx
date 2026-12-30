import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './icons';

/**
 * Open modals share one Escape handler and one body scroll lock. Escape only
 * closes the topmost modal (e.g. the preset name prompt on top of the
 * equalizer sheet), never every open sheet at once.
 */
const modalStack: { current: () => void }[] = [];
let scrollLocks = 0;
let previousBodyOverflow = '';

function useModalBehavior(onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const entry = closeRef;
    modalStack.push(entry);
    if (scrollLocks === 0) previousBodyOverflow = document.body.style.overflow;
    scrollLocks += 1;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (modalStack[modalStack.length - 1] !== entry) return;
      event.stopPropagation();
      entry.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      const index = modalStack.lastIndexOf(entry);
      if (index >= 0) modalStack.splice(index, 1);
      scrollLocks = Math.max(0, scrollLocks - 1);
      if (scrollLocks === 0) document.body.style.overflow = previousBodyOverflow;
    };
  }, []);
}

interface SheetProps {
  title?: string;
  onClose: () => void;
  children: ReactNode;
  /** `undefined` = default close button, `null` = no button, otherwise custom node (e.g. "완료"). */
  headerRight?: ReactNode;
  className?: string;
}

/** Bottom sheet used for menus, the equalizer and pickers. */
export function Sheet({ title, onClose, children, headerRight, className }: SheetProps) {
  useModalBehavior(onClose);
  const right = headerRight === undefined ? (
    <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
      <Icon name="close" size={20} />
    </button>
  ) : (
    headerRight
  );
  return createPortal(
    <div className="modal-root sheet-root">
      <div className="modal-backdrop" onClick={onClose} aria-hidden="true" />
      <section className={`sheet ${className ?? ''}`} role="dialog" aria-modal="true" aria-label={title ?? '메뉴'}>
        <div className="sheet-grabber" aria-hidden="true" />
        {title !== undefined && (
          <header className="sheet-header">
            <h2 className="sheet-title">{title}</h2>
            {right}
          </header>
        )}
        <div className="sheet-body">{children}</div>
      </section>
    </div>,
    document.body,
  );
}

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Centered alert dialog (R10 web replacement for the delete confirmation). */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = '취소',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useModalBehavior(onCancel);
  return createPortal(
    <div className="modal-root dialog-root">
      <div className="modal-backdrop" onClick={onCancel} aria-hidden="true" />
      <div className="dialog" role="alertdialog" aria-modal="true" aria-label={title}>
        <h2 className="dialog-title">{title}</h2>
        <p className="dialog-message">{message}</p>
        <div className="dialog-actions">
          <button type="button" className="dialog-btn" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`dialog-btn strong ${destructive ? 'destructive' : ''}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

interface PromptDialogProps {
  title: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

/** Small text prompt (used for naming saved EQ presets). */
export function PromptDialog({
  title,
  initialValue = '',
  placeholder,
  confirmLabel = '저장',
  onConfirm,
  onCancel,
}: PromptDialogProps) {
  useModalBehavior(onCancel);
  const [value, setValue] = useState(initialValue);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onConfirm(value);
  };
  return createPortal(
    <div className="modal-root dialog-root">
      <div className="modal-backdrop" onClick={onCancel} aria-hidden="true" />
      <form className="dialog" role="dialog" aria-modal="true" aria-label={title} onSubmit={submit}>
        <h2 className="dialog-title">{title}</h2>
        <input
          className="dialog-input"
          type="text"
          value={value}
          maxLength={40}
          placeholder={placeholder}
          autoFocus
          enterKeyHint="done"
          onChange={(event) => setValue(event.target.value)}
          aria-label={title}
        />
        <div className="dialog-actions">
          <button type="button" className="dialog-btn" onClick={onCancel}>
            취소
          </button>
          <button type="submit" className="dialog-btn strong">
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
