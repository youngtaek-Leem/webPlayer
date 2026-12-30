// @vitest-environment jsdom
import '../helpers/dom';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PromptDialog, Sheet } from '../../src/ui/Sheet';
import { RangeSlider } from '../../src/ui/RangeSlider';

afterEach(() => {
  cleanup();
  document.body.style.overflow = '';
});

describe('Sheet / modal stack', () => {
  it('locks body scroll while open, closes on Escape and restores overflow afterwards', () => {
    document.body.style.overflow = 'auto';
    const onClose = vi.fn();
    const { unmount } = render(
      <Sheet title="정렬" onClose={onClose}>
        <p>내용</p>
      </Sheet>,
    );
    const dialog = screen.getByRole('dialog', { name: '정렬' });
    expect(dialog).toBeTruthy();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.body.style.overflow).toBe('auto');
  });

  it('closes on the close button and on a backdrop tap', () => {
    const onClose = vi.fn();
    render(
      <Sheet title="폴더" onClose={onClose}>
        <p>내용</p>
      </Sheet>,
    );
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    const backdrop = document.querySelector('.modal-backdrop') as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('Escape closes only the topmost modal, not a sheet underneath a dialog', () => {
    const onSheetClose = vi.fn();
    const onPromptCancel = vi.fn();
    const { rerender } = render(
      <>
        <Sheet title="이퀄라이저" onClose={onSheetClose}>
          <p>시트</p>
        </Sheet>
        <PromptDialog title="프리셋 이름" onConfirm={() => {}} onCancel={onPromptCancel} />
      </>,
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onPromptCancel).toHaveBeenCalledTimes(1);
    expect(onSheetClose).not.toHaveBeenCalled();
    expect(document.body.style.overflow).toBe('hidden');

    // The prompt disappears; the sheet stays open and now owns Escape.
    rerender(
      <Sheet title="이퀄라이저" onClose={onSheetClose}>
        <p>시트</p>
      </Sheet>,
    );
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onSheetClose).toHaveBeenCalledTimes(1);

    rerender(<></>);
    expect(document.body.style.overflow).toBe('');
  });

  it('PromptDialog submits its text and supports cancel', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<PromptDialog title="프리셋 이름" placeholder="프리셋 1" onConfirm={onConfirm} onCancel={onCancel} />);
    const input = screen.getByRole('textbox', { name: '프리셋 이름' }) as HTMLInputElement;
    expect(input.placeholder).toBe('프리셋 1');
    fireEvent.change(input, { target: { value: '내 목소리' } });
    fireEvent.submit(input.closest('form')!);
    expect(onConfirm).toHaveBeenCalledWith('내 목소리');

    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

function SliderHarness(props: {
  onCommit: (value: number) => void;
  onChange?: (value: number) => void;
  onDragStart?: (value: number) => void;
  onDragEnd?: (value: number) => void;
  onPreview?: (value: number | null) => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState(10);
  return (
    <RangeSlider
      value={value}
      min={0}
      max={100}
      step={1}
      ariaLabel="테스트 슬라이더"
      disabled={props.disabled}
      onDragStart={props.onDragStart}
      onDragEnd={props.onDragEnd}
      onPreview={props.onPreview}
      onChange={(next) => {
        setValue(next);
        props.onChange?.(next);
      }}
      onCommit={(next) => {
        setValue(next);
        props.onCommit(next);
      }}
    />
  );
}

describe('RangeSlider drag lifecycle (R24W/R27W)', () => {
  it('previews live while dragging and commits only on pointer release', () => {
    const events: string[] = [];
    render(
      <SliderHarness
        onDragStart={(value) => events.push(`start:${value}`)}
        onPreview={(value) => events.push(`preview:${value}`)}
        onChange={(value) => events.push(`change:${value}`)}
        onCommit={(value) => events.push(`commit:${value}`)}
        onDragEnd={(value) => events.push(`end:${value}`)}
      />,
    );
    const slider = screen.getByLabelText('테스트 슬라이더') as HTMLInputElement;
    events.length = 0;

    fireEvent.pointerDown(slider, { pointerId: 1, button: 0 });
    expect(events).toEqual(['start:10', 'preview:10']);
    fireEvent.change(slider, { target: { value: '35' } });
    fireEvent.change(slider, { target: { value: '60' } });
    expect(events).toEqual(['start:10', 'preview:10', 'change:35', 'preview:35', 'change:60', 'preview:60']);
    expect(events.some((entry) => entry.startsWith('commit:'))).toBe(false);
    expect(slider.value).toBe('60');

    fireEvent.pointerUp(slider, { pointerId: 1 });
    expect(events.slice(-3)).toEqual(['preview:null', 'commit:60', 'end:60']);
    expect(events.filter((entry) => entry.startsWith('commit:'))).toEqual(['commit:60']);
  });

  it('commits immediately for keyboard / assistive changes (no pointer drag)', () => {
    const events: string[] = [];
    render(
      <SliderHarness
        onDragStart={(value) => events.push(`start:${value}`)}
        onChange={(value) => events.push(`change:${value}`)}
        onCommit={(value) => events.push(`commit:${value}`)}
        onDragEnd={(value) => events.push(`end:${value}`)}
      />,
    );
    const slider = screen.getByLabelText('테스트 슬라이더') as HTMLInputElement;
    fireEvent.change(slider, { target: { value: '42' } });
    expect(events).toEqual(['commit:42']);
    expect(slider.value).toBe('42');
  });

  it('also commits on pointercancel and ignores non-primary buttons', () => {
    const onCommit = vi.fn();
    const onDragStart = vi.fn();
    render(<SliderHarness onCommit={onCommit} onDragStart={onDragStart} />);
    const slider = screen.getByLabelText('테스트 슬라이더') as HTMLInputElement;

    fireEvent.pointerDown(slider, { pointerId: 2, button: 1 });
    expect(onDragStart).not.toHaveBeenCalled();

    fireEvent.pointerDown(slider, { pointerId: 2, button: 0 });
    fireEvent.change(slider, { target: { value: '70' } });
    fireEvent.pointerCancel(slider, { pointerId: 2 });
    expect(onCommit).toHaveBeenCalledWith(70);
  });

  it('ignores pointer interaction when disabled', () => {
    const onDragStart = vi.fn();
    render(<SliderHarness disabled onCommit={() => {}} onDragStart={onDragStart} />);
    const slider = screen.getByLabelText('테스트 슬라이더') as HTMLInputElement;
    expect(slider.disabled).toBe(true);
    fireEvent.pointerDown(slider, { pointerId: 1, button: 0 });
    expect(onDragStart).not.toHaveBeenCalled();
    act(() => {
      /* nothing to flush; state stays untouched */
    });
  });
});
