import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModuleTemplateStore } from '../../src/pages/editor/modules/context/store/template-store.js';

const originalImport = ModuleTemplateStore._importTemplateMap;
const originalViteMode = ModuleTemplateStore._isViteDevelopment;
const originalFetch = globalThis.fetch;

function resetStore() {
  ModuleTemplateStore._bundleLoaded = false;
  ModuleTemplateStore._bundleLoading = null;
  ModuleTemplateStore._templateCache.clear();
}

describe('ModuleTemplateStore', () => {
  beforeEach(() => {
    resetStore();
    ModuleTemplateStore._isViteDevelopment = () => false;
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    ModuleTemplateStore._importTemplateMap = originalImport;
    ModuleTemplateStore._isViteDevelopment = originalViteMode;
    globalThis.fetch = originalFetch;
    resetStore();
  });

  it('normalizes paths and resolves templates from the imported map', async () => {
    const importer = vi.fn().mockResolvedValue({
      default: { 'standalone/example/template.html': '<div class="mDialog">Example</div>' },
    });
    ModuleTemplateStore._importTemplateMap = importer;

    await expect(
      ModuleTemplateStore.getTemplate('./standalone\\example/template.html')
    ).resolves.toContain('Example');
    expect(importer).toHaveBeenCalledOnce();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('falls back to the legacy HTML bundle when the template module cannot import', async () => {
    ModuleTemplateStore._importTemplateMap = vi.fn().mockRejectedValue(new Error('module unavailable'));
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '<template data-template-path="tables/template.html"><div class="mDialog">Table</div></template>',
    });

    await expect(ModuleTemplateStore.getTemplate('./tables/template.html')).resolves.toContain('Table');
    expect(globalThis.fetch).toHaveBeenCalledOnce();
  });

  it('returns no template only after both bundle strategies fail', async () => {
    ModuleTemplateStore._importTemplateMap = vi.fn().mockRejectedValue(new Error('module unavailable'));
    globalThis.fetch.mockResolvedValue({ ok: false, status: 404 });

    await expect(ModuleTemplateStore.getTemplate('./missing/template.html')).resolves.toBeNull();
    expect(globalThis.fetch).toHaveBeenCalledOnce();
  });
});
