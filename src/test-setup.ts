/**
 * Runs before every spec (after Angular's TestBed is initialised). Specs share one jsdom window,
 * so browser APIs that jsdom lacks (WebAuthn, the clipboard, canvas drawing, createImageBitmap)
 * are stubbed per test with vi.stubGlobal / Object.defineProperty, and undone here.
 */
import { afterEach, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  // The pages read ?tx=, ?tenant= and ?s= when they are created; start each test from a clean URL.
  history.replaceState(null, '', '/');
});
