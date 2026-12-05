import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { appConfig } from './app.config';

/** Starts an injector with the app's providers and an ErrorHandler the test can watch. */
function start() {
  const handleError = vi.fn();
  TestBed.configureTestingModule({
    providers: [...appConfig.providers, { provide: ErrorHandler, useValue: { handleError } }],
    rethrowApplicationErrors: false,
  });
  TestBed.inject(ErrorHandler); // creates the injector, which installs the listeners
  return handleError;
}

describe('appConfig', () => {
  it('reports errors nobody caught to the error handler', () => {
    const handleError = start();
    const error = new Error('boom');
    const event = new ErrorEvent('error', { error, message: 'boom', cancelable: true });
    window.dispatchEvent(event);
    expect(handleError).toHaveBeenCalledWith(error);
    expect(event.defaultPrevented).toBe(true);
  });

  it('reports promise rejections nobody handled', () => {
    const handleError = start();
    const reason = new Error('rejected');
    const event = Object.assign(new Event('unhandledrejection', { cancelable: true }), { reason });
    window.dispatchEvent(event);
    expect(handleError).toHaveBeenCalledWith(reason);
  });

  it('stops listening when the app is torn down', () => {
    const handleError = start();
    TestBed.resetTestingModule();
    // With the app gone nobody handles the error, so catch it here (Vitest would report it).
    const swallow = (e: Event) => e.preventDefault();
    window.addEventListener('error', swallow);
    try {
      window.dispatchEvent(new ErrorEvent('error', { error: new Error('late'), cancelable: true }));
    } finally {
      window.removeEventListener('error', swallow);
    }
    expect(handleError).not.toHaveBeenCalled();
  });

  it('runs without zone.js (zoneless change detection)', () => {
    expect(typeof (globalThis as { Zone?: unknown }).Zone).toBe('undefined');
    expect(appConfig.providers).toHaveLength(1);
  });
});
