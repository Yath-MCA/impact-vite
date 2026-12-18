import { useEffect, useRef, useState } from 'react';
import {
  AllCommunityModule,
  ModuleRegistry,
  colorSchemeDark,
  colorSchemeLight,
  themeQuartz,
} from 'ag-grid-community';

let modulesRegistered = false;

export function ensureAgGridModules() {
  if (!modulesRegistered) {
    ModuleRegistry.registerModules([AllCommunityModule]);
    modulesRegistered = true;
  }
}

const lightGridTheme = themeQuartz.withPart(colorSchemeLight);
const darkGridTheme = themeQuartz.withPart(colorSchemeDark);

export function getAgGridTheme(isDark) {
  return isDark ? darkGridTheme : lightGridTheme;
}

export function loadColumnState(storageKey) {
  if (typeof localStorage === 'undefined' || !storageKey) {
    return null;
  }
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch (_err) {
    return null;
  }
}

export function saveColumnState(storageKey, gridApi) {
  if (typeof localStorage === 'undefined' || !storageKey || !gridApi) {
    return;
  }
  try {
    const state = gridApi.getColumnState();
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch (_err) {
    // Ignore storage quota / privacy mode errors.
  }
}

export function clearColumnState(storageKey) {
  if (typeof localStorage === 'undefined' || !storageKey) {
    return;
  }
  try {
    localStorage.removeItem(storageKey);
  } catch (_err) {
    // Ignore storage errors.
  }
}

/**
 * Tracks row IDs whose state or lastSeen changed since the previous data refresh.
 * Only triggers flashes when `dataUpdatedAt` advances (actual refresh), not on filter changes.
 */
export function useChangedRowIds(rows, dataUpdatedAt, getRowId, getSignature) {
  const prevSnapshotsRef = useRef({});
  const prevUpdatedAtRef = useRef(0);
  const [flashingIds, setFlashingIds] = useState({});

  useEffect(() => {
    if (!dataUpdatedAt || dataUpdatedAt === prevUpdatedAtRef.current) {
      return undefined;
    }

    const list = Array.isArray(rows) ? rows : [];
    const nextSnapshots = {};
    const changed = {};
    const isInitialLoad = prevUpdatedAtRef.current === 0;

    for (let i = 0; i < list.length; i += 1) {
      const row = list[i];
      const id = getRowId(row);
      const sig = getSignature(row);
      nextSnapshots[id] = sig;

      if (!isInitialLoad && Object.prototype.hasOwnProperty.call(prevSnapshotsRef.current, id)) {
        if (prevSnapshotsRef.current[id] !== sig) {
          changed[id] = true;
        }
      }
    }

    prevSnapshotsRef.current = nextSnapshots;
    prevUpdatedAtRef.current = dataUpdatedAt;

    const changedKeys = Object.keys(changed);
    if (changedKeys.length === 0) {
      return undefined;
    }

    setFlashingIds(changed);
    const timerId = setTimeout(() => {
      setFlashingIds({});
    }, 1600);

    return () => {
      clearTimeout(timerId);
    };
  }, [rows, dataUpdatedAt, getRowId, getSignature]);

  return flashingIds;
}
