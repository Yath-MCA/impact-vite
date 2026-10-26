const COMMON_CSS = [
  '/assets/css/common/editor_common.css',
  '/assets/css/common/editor_track_color.css',
];
const REFERENCE_COLOR_CSS = '/assets/css/common/editor_ref_color.css';

function normalizeClientName(client) {
  return String(client || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

function isAuthor(userInfo) {
  return Boolean(userInfo?.IS_AUTHOR === true || userInfo?.ROLE_NAME === 'Author');
}

function warnMissingClientStyle(client) {
  const warned = (globalThis.__ckeditorMissingClientStyleWarnings ||= new Set());
  if (warned.has(client)) return;
  warned.add(client);
  console.warn(`[CKEditor] No packaged client stylesheet for "${client}"; using shared styles.`);
}

export function resolveCkeditorContentCss({ client, userInfo, availableClients } = {}) {
  const styles = [...COMMON_CSS];
  const normalizedClient = normalizeClientName(client);
  const available = Array.isArray(availableClients)
    ? Object.fromEntries(
      availableClients.map(normalizeClientName).filter(Boolean).map((name) => [name, name])
    )
    : availableClients && typeof availableClients === 'object'
      ? Object.fromEntries(
        Object.entries(availableClients)
          .map(([name, filename]) => [normalizeClientName(name), String(filename || '')])
          .filter(([name, filename]) => name && filename)
      )
      : {};

  if (normalizedClient) {
    if (available[normalizedClient]) {
      styles.push(`/assets/css/clients/${available[normalizedClient]}.css`);
    } else {
      warnMissingClientStyle(normalizedClient);
    }
  }

  if (!isAuthor(userInfo)) styles.push(REFERENCE_COLOR_CSS);
  return styles;
}

export function applyCkeditorContentStyles(target = globalThis) {
  target.resolveCkeditorContentCss = function resolveForCurrentEditor() {
    return resolveCkeditorContentCss({
      client: target.SHARED_KEY?.client,
      userInfo: target.USER_INFO,
      availableClients: target.CKEDITOR_CLIENT_CSS,
    });
  };
  return target.resolveCkeditorContentCss;
}
