import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { autoRefresh } from './auto-refresh';

const refresh = vi.fn();

@Component({ template: '' })
class Host {
  constructor() {
    autoRefresh(refresh);
  }
}

describe('autoRefresh', () => {
  let visibility: DocumentVisibilityState;

  const show = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('refreshes every 30 s only while visible, and at once on return if stale', () => {
    TestBed.createComponent(Host);
    vi.advanceTimersByTime(29_999);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(1);

    show('hidden');
    vi.advanceTimersByTime(90_000);
    expect(refresh).toHaveBeenCalledTimes(1);

    show('visible');
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('does nothing on a quick return', () => {
    TestBed.createComponent(Host);
    vi.advanceTimersByTime(10_000);
    show('hidden');
    show('visible');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('stops when the component is destroyed', () => {
    TestBed.createComponent(Host).destroy();
    vi.advanceTimersByTime(90_000);
    show('visible');
    expect(refresh).not.toHaveBeenCalled();
  });
});
