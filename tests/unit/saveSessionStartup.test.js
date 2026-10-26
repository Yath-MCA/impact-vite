import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const source = readFileSync('src/pages/editor/js/editor_page_events_fn.js', 'utf8');
const saveClass = source.slice(source.indexOf('class SaveModule {'), source.indexOf('window.IMPACT_SAVE = new SaveModule();'));

function createSaveModule() {
  const browser = {};
  const context = {
    window: browser,
    FetchService: class {},
    console,
    setTimeout,
    clearTimeout,
    IS_LOCAL_HOST: false,
    getCurrentSessionId: () => 'session-1',
  };
  const SaveModule = runInNewContext(`${saveClass}\nSaveModule`, context);
  const save = new SaveModule({ retryInterval: 100 });
  save.isOnline = () => true;
  return { save, browser };
}

describe('save session initialization', () => {
  it('postpones an online save until the session service initializes', async () => {
    const { save, browser } = createSaveModule();
    save.postponeSaveAfterValidationError = vi.fn();
    const result = await save.validateSessionBeforeSave({ forceSave: true });
    expect(result.isValid).toBe(false);
    expect(result.reason).toBe('session_service_unavailable');
    expect(save.postponeSaveAfterValidationError).toHaveBeenCalledOnce();

    const guard = vi.fn().mockResolvedValue({ ok: true, row: { docid: 'doc-1' } });
    browser.LinkSessionService = { getInstance: () => ({ guardEditorSession: guard }) };
    const ready = await save.validateSessionBeforeSave({ forceSave: true });
    expect(guard).toHaveBeenCalledOnce();
    expect(ready.isValid).toBe(true);
    expect(ready.remark).toBe('active_session');
  });

  it('blocks a stale session after the service initializes', async () => {
    const { save, browser } = createSaveModule();
    save.redirectStaleSession = vi.fn();
    browser.LinkSessionService = { getInstance: () => ({
      guardEditorSession: async () => ({ ok: false, reason: 'record_mismatch' }),
    }) };
    const result = await save.validateSessionBeforeSave({});
    expect(result.isValid).toBe(false);
    expect(result.remark).toBe('stale_session');
    expect(save.redirectStaleSession).toHaveBeenCalledOnce();
  });
});
