import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleSessions } from '../../src/pages/dashboard/data/sampleSessions.js';
import { classifySessions } from '../../src/utils/classify.js';

globalThis.React = React;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../src/api/dashboard.js', () => ({
  fetchSessions: vi.fn(),
  normalizeResponse: vi.fn((x) => (Array.isArray(x) ? x : [])),
}));

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

import { fetchSessions } from '../../src/api/dashboard.js';
import LiveDashboard from '../../src/pages/dashboard/LiveDashboard.jsx';
import UserDrawer from '../../src/pages/dashboard/components/UserDrawer.jsx';

async function flushPromises() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
}

describe('LiveDashboard component integration', () => {
  let container;
  let root;

  beforeEach(() => {
    globalThis.ResizeObserver = MockResizeObserver;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.clearAllMocks();
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
  });

  it('renders KPIs, switches tabs, and filters client-side without refetching', async () => {
    fetchSessions.mockResolvedValueOnce(sampleSessions);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    await act(async () => {
      root.render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(LiveDashboard)
        )
      );
    });

    await flushPromises();

    expect(fetchSessions).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('Live Activity Dashboard');
    expect(container.textContent).toContain('Active users');
    expect(container.textContent).toContain('Open sessions');
    expect(container.textContent).toContain('Pending requests');

    const sessionsTab = container.querySelector('[role="tab"]:nth-of-type(2)');
    expect(sessionsTab).not.toBeNull();
    await act(async () => {
      sessionsTab.click();
    });
    expect(sessionsTab.getAttribute('aria-selected')).toBe('true');

    const idleInput = container.querySelector('input[aria-label="Idle threshold minutes"]');
    expect(idleInput).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(idleInput, '5');
      idleInput.dispatchEvent(new Event('input', { bubbles: true }));
      idleInput.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(fetchSessions).toHaveBeenCalledTimes(1);
  });

  it('shows error banner with Retry while keeping last good data visible on refetch failure', async () => {
    fetchSessions.mockResolvedValueOnce(sampleSessions);
    fetchSessions.mockRejectedValueOnce(new Error('Backend timeout'));

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    await act(async () => {
      root.render(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(LiveDashboard)
        )
      );
    });

    await flushPromises();
    expect(container.textContent).toContain('Open sessions');

    const refreshBtn = container.querySelector('button[aria-label="Refresh sessions now"]');
    await act(async () => {
      refreshBtn.click();
    });
    await flushPromises();

    expect(fetchSessions).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain('Refresh failed:');
    expect(container.textContent).toContain('Backend timeout');
    expect(container.textContent).toContain('Showing last known data.');
    expect(container.textContent).toContain('Retry');
    expect(container.textContent).toContain('Open sessions');
  });

  it('renders UserDrawer with that user sessions and closes on Escape', async () => {
    const classified = classifySessions(sampleSessions, {
      now: '2026-12-18T10:00:00.000Z',
    });
    const alice = classified.users.find((u) => u.username === 'alice@newgen.co');
    const onClose = vi.fn();

    await act(async () => {
      root.render(
        React.createElement(UserDrawer, {
          user: alice,
          now: new Date('2026-12-18T10:00:00.000Z'),
          isDark: false,
          onClose: onClose,
        })
      );
    });

    expect(container.textContent).toContain('alice@newgen.co');
    expect(container.textContent).toContain('DOC-1001');
    expect(container.textContent).toContain('DOC-1002');
    expect(container.textContent).toContain('Open Sessions (2)');

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
