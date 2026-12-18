import { useCallback, useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { FiDownload, FiRotateCcw, FiSearch } from 'react-icons/fi';
import { SESSION_STATE_RANK, getSessionStateMeta } from '../../../constants/status';
import { formatRelativeTime, formatTimestamp } from '../../../utils/time';
import StateChip from './StateChip';
import {
  clearColumnState,
  ensureAgGridModules,
  getAgGridTheme,
  loadColumnState,
  saveColumnState,
  useChangedRowIds,
} from './gridShared';

ensureAgGridModules();

const USERS_COLUMN_STATE_KEY = 'impact:live-dashboard:users-grid-state:v1';

function compareSessionStates(a, b) {
  const rankA = Object.prototype.hasOwnProperty.call(SESSION_STATE_RANK, a) ? SESSION_STATE_RANK[a] : 99;
  const rankB = Object.prototype.hasOwnProperty.call(SESSION_STATE_RANK, b) ? SESSION_STATE_RANK[b] : 99;
  return rankA - rankB;
}

export default function UsersGrid({
  rows,
  now,
  dataUpdatedAt,
  isDark,
  onSelectUser,
}) {
  const gridRef = useRef(null);
  const [quickFilter, setQuickFilter] = useState('');

  const getRowId = useCallback((row) => row.username, []);
  const getSignature = useCallback(
    (row) => String(row.state) + '|' + String(row.lastSeenMs),
    []
  );

  const flashingIds = useChangedRowIds(rows, dataUpdatedAt, getRowId, getSignature);

  const columnDefs = useMemo(
    () => [
      {
        field: 'username',
        headerName: 'Username',
        pinned: 'left',
        minWidth: 180,
        flex: 1.3,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'client',
        headerName: 'Client',
        minWidth: 120,
        flex: 0.9,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'rolename',
        headerName: 'Role',
        minWidth: 130,
        flex: 1,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'state',
        headerName: 'State',
        minWidth: 125,
        width: 130,
        sort: 'asc',
        sortIndex: 0,
        comparator: compareSessionStates,
        filter: 'agTextColumnFilter',
        filterValueGetter: (params) =>
          params.data ? getSessionStateMeta(params.data.state).label : '',
        cellRenderer: (params) => (
          <StateChip value={params.value} kind="session" isDark={isDark} />
        ),
      },
      {
        field: 'sessionCount',
        headerName: 'Sessions',
        minWidth: 100,
        width: 110,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
      },
      {
        field: 'docCount',
        headerName: 'Docs',
        minWidth: 90,
        width: 100,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
      },
      {
        field: 'lastSeenMs',
        headerName: 'Last Seen',
        minWidth: 145,
        flex: 1,
        sort: 'desc',
        sortIndex: 1,
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) => formatRelativeTime(params.value, now),
        tooltipValueGetter: (params) =>
          params.value ? formatTimestamp(params.value) : '—',
      },
      {
        field: 'idleMinutes',
        headerName: 'Idle (min)',
        minWidth: 115,
        width: 120,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) =>
          params.value !== null && params.value !== undefined ? params.value + ' min' : '—',
      },
    ],
    [isDark, now]
  );

  const defaultColDef = useMemo(
    () => ({
      sortable: true,
      filter: true,
      resizable: true,
      suppressHeaderMenuButton: false,
    }),
    []
  );

  const rowClassRules = useMemo(
    () => ({
      'live-row-flash': (params) =>
        Boolean(params.data && flashingIds[params.data.username]),
      'live-row-clickable': () => true,
    }),
    [flashingIds]
  );

  const persistState = useCallback((event) => {
    if (event && event.api) {
      saveColumnState(USERS_COLUMN_STATE_KEY, event.api);
    }
  }, []);

  const onGridReady = useCallback((params) => {
    const savedState = loadColumnState(USERS_COLUMN_STATE_KEY);
    if (savedState && savedState.length > 0) {
      params.api.applyColumnState({ state: savedState, applyOrder: true });
    }
  }, []);

  const handleResetColumns = () => {
    clearColumnState(USERS_COLUMN_STATE_KEY);
    if (gridRef.current && gridRef.current.api) {
      gridRef.current.api.resetColumnState();
      gridRef.current.api.applyColumnState({
        state: [
          { colId: 'state', sort: 'asc', sortIndex: 0 },
          { colId: 'lastSeenMs', sort: 'desc', sortIndex: 1 },
        ],
      });
    }
  };

  const handleExportCsv = () => {
    if (!gridRef.current || !gridRef.current.api) {
      return;
    }
    gridRef.current.api.exportDataAsCsv({
      fileName: 'live-users-' + new Date().toISOString().slice(0, 19).replace(/:/g, '-') + '.csv',
      processCellCallback: (params) => {
        const colId = params.column.getColId();
        if (colId === 'state') {
          return getSessionStateMeta(params.value).label;
        }
        if (colId === 'lastSeenMs') {
          return formatTimestamp(params.value);
        }
        return params.value;
      },
    });
  };

  const handleRowClicked = useCallback(
    (event) => {
      if (event && event.data && typeof onSelectUser === 'function') {
        onSelectUser(event.data);
      }
    },
    [onSelectUser]
  );

  return (
    <div className="live-grid-panel">
      <div className="live-grid-toolbar">
        <div className="live-search-box">
          <FiSearch className="live-search-icon" aria-hidden="true" />
          <input
            type="text"
            value={quickFilter}
            onChange={(e) => setQuickFilter(e.target.value)}
            placeholder="Quick search users, clients, roles…"
            className="live-search-input"
            aria-label="Quick filter users table"
          />
        </div>

        <div className="live-grid-actions">
          <span className="live-grid-hint">Click a user row to inspect open sessions</span>
          <button
            type="button"
            className="live-btn live-btn-secondary"
            onClick={handleResetColumns}
            title="Reset saved column layout and sorting"
          >
            <FiRotateCcw />
            <span>Reset Columns</span>
          </button>
          <button
            type="button"
            className="live-btn live-btn-secondary"
            onClick={handleExportCsv}
          >
            <FiDownload />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      <div className="live-grid-container">
        <AgGridReact
          ref={gridRef}
          theme={getAgGridTheme(isDark)}
          rowData={rows}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          getRowId={(params) => params.data.rowId}
          quickFilterText={quickFilter}
          rowClassRules={rowClassRules}
          animateRows={true}
          pagination={true}
          paginationPageSize={25}
          paginationPageSizeSelector={[25, 50, 100]}
          overlayNoRowsTemplate={
            '<div class="live-grid-empty">No open users match your current filters.</div>'
          }
          onGridReady={onGridReady}
          onRowClicked={handleRowClicked}
          onColumnResized={persistState}
          onColumnMoved={persistState}
          onColumnPinned={persistState}
          onColumnVisible={persistState}
          onSortChanged={persistState}
        />
      </div>
    </div>
  );
}
