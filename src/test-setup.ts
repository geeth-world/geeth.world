/** Runs before every spec: undo stubs and start each test on the home page. */
import { afterEach, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
  document.title = '';
  document.head.querySelectorAll('meta[name="description"], meta[name="robots"]').forEach((m) => m.remove());
});
