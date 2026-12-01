import { describe, it, expect } from 'vitest';
import { matchShortcut, GLOBAL_NAVIGATION_SHORTCUTS } from '../lib/shortcuts';

function mockKeyEvent(overrides: Partial<KeyboardEvent>): KeyboardEvent {
  return {
    key: '',
    code: '',
    altKey: false,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    ...overrides,
  } as KeyboardEvent;
}

describe('Global Keyboard Shortcuts Registry', () => {
  it('matches Alt + P to /products', () => {
    const event = mockKeyEvent({
      key: 'p',
      code: 'KeyP',
      altKey: true,
      shiftKey: false,
    });
    const match = matchShortcut(event);
    expect(match).toBeDefined();
    expect(match?.path).toBe('/products');
    expect(match?.id).toBe('nav-products');
  });

  it('matches Alt + Shift + P to /products/new', () => {
    const event = mockKeyEvent({
      key: 'P',
      code: 'KeyP',
      altKey: true,
      shiftKey: true,
    });
    const match = matchShortcut(event);
    expect(match).toBeDefined();
    expect(match?.path).toBe('/products/new');
    expect(match?.id).toBe('nav-add-new-product');
  });

  it('matches Alt + C to /customers', () => {
    const event = mockKeyEvent({
      key: 'c',
      code: 'KeyC',
      altKey: true,
      shiftKey: false,
    });
    const match = matchShortcut(event);
    expect(match).toBeDefined();
    expect(match?.path).toBe('/customers');
    expect(match?.id).toBe('nav-customers');
  });

  it('matches Alt + S to /pos/history', () => {
    const event = mockKeyEvent({
      key: 's',
      code: 'KeyS',
      altKey: true,
      shiftKey: false,
    });
    const match = matchShortcut(event);
    expect(match).toBeDefined();
    expect(match?.path).toBe('/pos/history');
    expect(match?.id).toBe('nav-sales-history');
  });

  it('does NOT match when Alt is not pressed (plain typing)', () => {
    const event = mockKeyEvent({
      key: 'p',
      code: 'KeyP',
      altKey: false,
      shiftKey: false,
    });
    const match = matchShortcut(event);
    expect(match).toBeUndefined();
  });

  it('does NOT match when Ctrl is pressed with Alt (AltGr isolation)', () => {
    const event = mockKeyEvent({
      key: 'p',
      code: 'KeyP',
      altKey: true,
      ctrlKey: true,
      shiftKey: false,
    });
    const match = matchShortcut(event);
    expect(match).toBeUndefined();
  });

  it('ignores bare modifier key presses like pressing only Alt or Shift', () => {
    const altOnly = mockKeyEvent({ key: 'Alt', altKey: true });
    expect(matchShortcut(altOnly)).toBeUndefined();

    const shiftOnly = mockKeyEvent({ key: 'Shift', shiftKey: true });
    expect(matchShortcut(shiftOnly)).toBeUndefined();
  });
});
