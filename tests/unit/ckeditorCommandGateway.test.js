import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  installSafeEditorCommandGateway,
  runEditorCommand,
  setEditorCommandState,
} from '../../src/pages/editor/initial_helpers/ckeditorCommandGateway.js';

function makeEditor(commands = {}) {
  return {
    getCommand: vi.fn((name) => commands[name] || null),
    execCommand: vi.fn(() => true),
  };
}

describe('ckeditorCommandGateway', () => {
  it('uses the Vite-local CKEditor configuration without DOMAIN_ROOT', () => {
    const editorOpenSource = readFileSync('src/pages/editor/js/editor_open.js', 'utf8');
    expect(editorOpenSource).toContain("'/ckeditor4/config.js?v='");
    expect(editorOpenSource).toContain('customConfig: _cusConfig');
    expect(editorOpenSource).not.toContain('customConfig: DOMAIN_ROOT');
    expect(editorOpenSource).not.toContain('config6.min.js');
  });

  it('runs available commands', () => {
    const editor = makeEditor({ bold: {} });
    expect(runEditorCommand(editor, 'bold')).toBe(true);
    expect(editor.execCommand).toHaveBeenCalledWith('bold');
  });

  it('skips unavailable commands without calling CKEditor', () => {
    const editor = makeEditor();
    expect(runEditorCommand(editor, 'saveimpact')).toBe(false);
    expect(editor.execCommand).not.toHaveBeenCalled();
  });

  it('sets state only when the command exists', () => {
    const command = { setState: vi.fn() };
    expect(setEditorCommandState(makeEditor({ saveimpact: command }), 'saveimpact', 0)).toBe(true);
    expect(command.setState).toHaveBeenCalledWith(0);
    expect(setEditorCommandState(makeEditor(), 'saveimpact', 0)).toBe(false);
  });

  it('guards legacy direct execCommand calls after installation', () => {
    const editor = makeEditor();
    installSafeEditorCommandGateway(editor);
    expect(editor.execCommand('ckeditor_wiris_openFormulaEditor')).toBe(false);
  });
});
