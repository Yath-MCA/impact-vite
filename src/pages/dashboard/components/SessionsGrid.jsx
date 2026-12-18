import { useCallback, useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { FiDownload, FiRotateCcw, FiSearch } from 'react-icons/fi';
import {
  SESSION_STATE_RANK,
  getRequestStatusMeta,
  getSessionStateMeta,
} from '../../../constants/status';
import { formatTimestamp } from '../../../utils/time';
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

const SESSIONS_COLUMN_STATE_KEY = 'impact:live-dashboard:sessions-grid-state:v1';

function compareSessionStates(a, b) {
  const rankA = Object.prototype.hasOwnProperty.call(SESSION_STATE_RANK, a) ? SESSION_STATE_RANK[a] : 99;
  const rankB = Object.prototype.hasOwnProperty.call(SESSION_STATE_RANK, b) ? SESSION_STATE_RANK[b] : 99;
  return rankA - rankB;
}

export default function SessionsGrid({
  rows,
  dataUpdatedAt,
  isDark,
}) {
  const gridRef = useRef(null);
  const [quickFilter, setQuickFilter] = useState('');

  const getRowId = useCallback((row) => row.rowId, []);
  const getSignature = useCallback(
    (row) => String(row.state) + '|' + String(row.lastActivityMs),
    []
  );

  const flashingIds = useChangedRowIds(rows, dataUpdatedAt, getRowId, getSignature);

  const columnDefs = useMemo(
    () => [
      {
        field: 'username',
        headerName: 'Username',
        pinned: 'left',
        minWidth: 175,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'client',
        headerName: 'Client',
        minWidth: 110,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'rolename',
        headerName: 'Role',
        minWidth: 120,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'process',
        headerName: 'Process',
        minWidth: 130,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'remarks',
        headerName: 'Remarks',
        minWidth: 150,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'identifier',
        headerName: 'Identifier (DOI)',
        minWidth: 165,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'docid',
        headerName: 'Doc ID',
        minWidth: 160,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'sessionStartMs',
        headerName: 'Session Start',
        minWidth: 165,
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) => formatTimestamp(params.value),
      },
      {
        field: 'lastSavedMs',
        headerName: 'Last Saved',
        minWidth: 165,
        sort: 'desc',
        sortIndex: 1,
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) =>
          params.value ? formatTimestamp(params.value) : 'Not saved',
      },
      {
        field: 'idleMinutes',
        headerName: 'Idle (min)',
        minWidth: 110,
        width: 115,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) =>
          params.value !== null && params.value !== undefined ? params.value + ' min' : '—',
      },
      {
        field: 'state',
        headerName: 'State',
        minWidth: 120,
        width: 125,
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
        field: 'requeststatus',
        headerName: 'Request Status',
        minWidth: 140,
        width: 145,
        filter: 'agTextColumnFilter',
        filterValueGetter: (params) =>
          params.data ? getRequestStatusMeta(params.data.requeststatus).label : '',
        cellRenderer: (params) => (
          <StateChip value={params.value} kind="request" isDark={isDark} />
        ),
      },
    ],
    [isDark]
  );

  const defaultColDef = useMemo(
    () => ({
      sortable: true,
      filter: true,
      resizable: true,
    }),
    []
  );

  const rowClassRules = useMemo(
    () => ({
      'live-row-flash': (params) =>
        Boolean(params.data && flashingIds[params.data.rowId]),
    }),
    [flashingIds]
  );

  const persistState = useCallback((event) => {
    if (event && event.api) {
      saveColumnState(SESSIONS_COLUMN_STATE_KEY, event.api);
    }
  }, []);

  const onGridReady = useCallback((params) => {
    const savedState = loadColumnState(SESSIONS_COLUMN_STATE_KEY);
    if (savedState && savedState.length > 0) {
      params.api.applyColumnState({ state: savedState, applyOrder: true });
    }
  }, []);

  const handleResetColumns = () => {
    clearColumnState(SESSIONS_COLUMN_STATE_KEY);
    if (gridRef.current && gridRef.current.api) {
      gridRef.current.api.resetColumnState();
      gridRef.current.api.applyColumnState({
        state: [
          { colId: 'state', sort: 'asc', sortIndex: 0 },
          { colId: 'lastSavedMs', sort: 'desc', sortIndex: 1 },
        ],
      });
    }
  };

  const handleExportCsv = () => {
    if (!gridRef.current || !gridRef.current.api) {
      return;
    }
    gridRef.current.api.exportDataAsCsv({
      fileName: 'live-sessions-' + new Date().toISOString().slice(0, 19).replace(/:/g, '-') + '.csv',
      processCellCallback: (params) => {
        const colId = params.column.getColId();
        if (colId === 'state') {
          return getSessionStateMeta(params.value).label;
        }
        if (colId === 'requeststatus') {
          return getRequestStatusMeta(params.value).label;
        }
        if (colId === 'sessionStartMs') {
          return formatTimestamp(params.value);
        }
        if (colId === 'lastSavedMs') {
          return params.value ? formatTimestamp(params.value) : 'Not saved';
        }
        return params.value;
      },
    });
  };

  return (
    <div className="live-grid-panel">
      <div className="live-grid-toolbar">
        <div className="live-search-box">
          <FiSearch className="live-search-icon" aria-hidden="true" />
          <input
            type="text"
            value={quickFilter}
            onChange={(e) => setQuickFilter(e.target.value)}
            placeholder="Quick search sessions, DOI, docid, remarks…"
            className="live-search-input"
            aria-label="Quick filter sessions table"
          />
        </div>

        <div className="live-grid-actions">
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
            '<div class="live-grid-empty">No open sessions match your current filters.</div>'
          }
          onGridReady={onGridReady}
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
