import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync('src/pages/editor/modules/module_main.js', 'utf8');

describe('editor module registry startup', () => {
  for (const readyState of ['loading', 'complete']) {
    it(`initializes once with document ${readyState}`, async () => {
      const register = vi.fn(async () => {});
      const Registry = vi.fn(function () { this.registerModuleDefinition = register; });
      const manager = { startMonitoring: vi.fn(), onStateChange: vi.fn() };
      const DialogManager = vi.fn(function () { return manager; });
      const browser = { VERSION: '0.0.0', EditorLinkSessionService: class {}, EditorLinkSessionRequestModule: class {} };
      runInNewContext(source, {
        window: browser, document: { readyState }, ModuleRegistry: Registry,
        DialogStateManager: DialogManager, console, debug: { log: vi.fn() },
      });
      const first = browser.ensureEditorModuleRegistry();
      const second = browser.ensureEditorModuleRegistry();
      expect(first).toBe(second);
      expect(await first).toBe(browser.moduleRegistry);
      expect(Registry).toHaveBeenCalledOnce();
      expect(DialogManager).toHaveBeenCalledOnce();
      expect(register).toHaveBeenCalledTimes(2);
    });
  }

  it('propagates registry initialization failures', async () => {
    const browser = {};
    runInNewContext(source, {
      window: browser, document: { readyState: 'complete' },
      ModuleRegistry: function () { throw new Error('registry failed'); },
      console, debug: { log: vi.fn() },
    });
    await expect(browser.ensureEditorModuleRegistry()).rejects.toThrow('registry failed');
  });
});
