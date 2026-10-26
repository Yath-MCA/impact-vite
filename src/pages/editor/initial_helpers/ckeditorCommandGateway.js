const LEGACY_PLUGIN_COMMANDS = [
  'saveimpact',
  'add_comment',
  'ckeditor_wiris_openFormulaEditor',
  'zoomin',
  'zoomout',
  'Symbol',
];

function warnUnavailable(commandName) {
  const warned = (globalThis.__ckeditorUnavailableCommandWarnings ||= new Set());
  if (warned.has(commandName)) return false;
  warned.add(commandName);
  console.warn(
    `[CKEditor] Command "${commandName}" is unavailable in the Vite CKEditor subset; action skipped.`
  );
  return false;
}

function commandFor(editor, commandName) {
  if (!editor || typeof editor.getCommand !== 'function') return null;
  return editor.getCommand(commandName) || null;
}

export function runEditorCommand(editor, commandName, ...args) {
  const command = commandFor(editor, commandName);
  if (!command) return warnUnavailable(commandName);
  if (typeof editor.execCommand !== 'function') return warnUnavailable(commandName);
  return editor.execCommand(commandName, ...args);
}

export function setEditorCommandState(editor, commandName, state) {
  const command = commandFor(editor, commandName);
  if (!command) return warnUnavailable(commandName);

  if (state === 'enable' && typeof command.enable === 'function') {
    command.enable();
    return true;
  }
  if (state === 'disable' && typeof command.disable === 'function') {
    command.disable();
    return true;
  }
  if (typeof command.setState === 'function') {
    command.setState(state);
    return true;
  }
  return warnUnavailable(commandName);
}

export function installSafeEditorCommandGateway(editor) {
  if (!editor || editor.__viteSafeCommandGatewayInstalled) return editor;
  if (typeof editor.execCommand !== 'function') return editor;

  const originalExecCommand = editor.execCommand;
  editor.execCommand = function safeExecCommand(commandName, ...args) {
    if (!commandFor(editor, commandName)) return warnUnavailable(commandName);
    return originalExecCommand.call(this, commandName, ...args);
  };
  editor.__viteSafeCommandGatewayInstalled = true;
  return editor;
}

export function reportEditorCommandCapabilities(editor) {
  const unavailable = LEGACY_PLUGIN_COMMANDS.filter(
    (commandName) => !commandFor(editor, commandName)
  );
  if (unavailable.length) {
    console.warn(
      `[CKEditor] Vite subset disabled legacy plugin commands: ${unavailable.join(', ')}`
    );
  }
  return unavailable;
}

export function applyCkeditorCommandGateway(target = globalThis) {
  target.EditorCommandGateway = {
    install: installSafeEditorCommandGateway,
    run: runEditorCommand,
    setState: setEditorCommandState,
    report: reportEditorCommandCapabilities,
  };
  return target.EditorCommandGateway;
}
