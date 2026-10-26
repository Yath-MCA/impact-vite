import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { packDialogModuleCss } from '../../scripts/pack-editor-assets.js';

describe('dialog CSS pack', () => {
  it('emits the combined CSS and retains CSS and SCSS dialog selectors', async () => {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'impact-dialog-css-'));
    const bundle = path.join(temp, 'dialog_module.css');
    try {
      await packDialogModuleCss(bundle);
      expect(fs.existsSync(bundle)).toBe(true);
      const css = fs.readFileSync(bundle, 'utf8');
      expect(css).toContain('#TrackEntryIndex');
      expect(css).toContain('.dialog-container');
      expect(css).toContain('.query-item');
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }, 120000);
});
