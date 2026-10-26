import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resolveCkeditorContentCss,
} from '../../src/pages/editor/initial_helpers/ckeditorContentStyles.js';

const common = [
  '/assets/css/common/editor_common.css',
  '/assets/css/common/editor_track_color.css',
];
const reference = '/assets/css/common/editor_ref_color.css';

describe('ckeditorContentStyles', () => {
  beforeEach(() => {
    delete globalThis.__ckeditorMissingClientStyleWarnings;
    vi.restoreAllMocks();
  });

  it('loads LWW and reference colors for non-authors', () => {
    expect(resolveCkeditorContentCss({
      client: 'lww', availableClients: ['LWW'], userInfo: { ROLE_NAME: 'Editor' },
    })).toEqual([...common, '/assets/css/clients/LWW.css', reference]);
  });

  it('uses the manifest filename while matching clients case-insensitively', () => {
    expect(resolveCkeditorContentCss({
      client: 'brill', availableClients: { BRILL: 'Brill' }, userInfo: {},
    })).toEqual([...common, '/assets/css/clients/Brill.css', reference]);
  });

  it('excludes reference colors for authors', () => {
    expect(resolveCkeditorContentCss({
      client: 'LWW', availableClients: ['LWW'], userInfo: { IS_AUTHOR: true },
    })).toEqual([...common, '/assets/css/clients/LWW.css']);
  });

  it('uses shared styles and warns once for an unavailable client', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const args = { client: 'missing', availableClients: ['LWW'], userInfo: {} };
    expect(resolveCkeditorContentCss(args)).toEqual([...common, reference]);
    resolveCkeditorContentCss(args);
    expect(warning).toHaveBeenCalledOnce();
  });

  it('uses shared styles before client and role data are available', () => {
    expect(resolveCkeditorContentCss()).toEqual([...common, reference]);
  });
});
