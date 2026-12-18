import { useCallback, useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { FiDownload, FiRotateCcw, FiSearch } from 'react-icons/fi';
import {
  formatHours,
  formatInteger,
  formatPercentChange,
} from '../../../../utils/time';
import {
  clearColumnState,
  ensureAgGridModules,
  getAgGridTheme,
  loadColumnState,
  saveColumnState,
} from '../gridShared';

ensureAgGridModules();

const REPORT_COLUMN_STATE_KEY = 'impact:reports-dashboard:grid-state:v1';

export const VIEW_BY_OPTIONS = [
  { value: 'client', label: 'Client' },
  { value: 'role', label: 'Role' },
  { value: 'clientRole', label: 'Client + Role' },
];

function PercentChangeCell({ value }) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return <span className="report-pct-neutral">—</span>;
  }
  const num = Number(value);
  const cls =
    num > 0 ? 'report-pct-up' : num < 0 ? 'report-pct-down' : 'report-pct-neutral';
  return <span className={cls}>{formatPercentChange(num)}</span>;
}

export default function ReportGrid({
  rows,
  pinnedBottomRow,
  viewBy,
  onViewByChange,
  isDark,
}) {
  const gridRef = useRef(null);
  const [quickFilter, setQuickFilter] = useState('');

  const columnDefs = useMemo(
    () => [
      {
        field: 'period',
        headerName: 'Period',
        pinned: 'left',
        minWidth: 120,
        width: 130,
        sort: 'asc',
        sortIndex: 0,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'client',
        headerName: 'Client',
        minWidth: 130,
        flex: 1,
        hide: viewBy === 'role',
        filter: 'agTextColumnFilter',
      },
      {
        field: 'rolename',
        headerName: 'Role',
        minWidth: 140,
        flex: 1,
        hide: viewBy === 'client',
        filter: 'agTextColumnFilter',
      },
      {
        field: 'users',
        headerName: 'Users',
        minWidth: 95,
        width: 105,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) => formatInteger(params.value),
      },
      {
        field: 'sessions',
        headerName: 'Sessions',
        minWidth: 105,
        width: 115,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) => formatInteger(params.value),
      },
      {
        field: 'docs',
        headerName: 'Docs',
        minWidth: 95,
        width: 105,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) =>
          params.value !== null && params.value !== undefined
            ? formatInteger(params.value)
            : '—',
      },
      {
        field: 'hours',
        headerName: 'Hours',
        minWidth: 120,
        width: 130,
        sort: 'desc',
        sortIndex: 1,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) => formatHours(params.value),
      },
      {
        field: 'avgHoursPerUser',
        headerName: 'Avg Hours / User',
        minWidth: 140,
        width: 150,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) => formatHours(params.value),
      },
      {
        field: 'pctChange',
        headerName: '% Change vs Prev',
        minWidth: 140,
        width: 145,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
        cellRenderer: (params) => <PercentChangeCell value={params.value} />,
      },
    ],
    [viewBy]
  );

  const defaultColDef = useMemo(
    () => ({
      sortable: true,
      filter: true,
      resizable: true,
    }),
    []
  );

  const persistState = useCallback((event) => {
    if (event && event.api) {
      saveColumnState(REPORT_COLUMN_STATE_KEY, event.api);
    }
  }, []);

  const onGridReady = useCallback((params) => {
    const savedState = loadColumnState(REPORT_COLUMN_STATE_KEY);
    if (savedState && savedState.length > 0) {
      params.api.applyColumnState({
        state: savedState.map((col) => {
          if (col.colId === 'client') {
            return { ...col, hide: viewBy === 'role' };
          }
          if (col.colId === 'rolename') {
            return { ...col, hide: viewBy === 'client' };
          }
          return col;
        }),
        applyOrder: true,
      });
    }
  }, [viewBy]);

  const handleResetColumns = () => {
    clearColumnState(REPORT_COLUMN_STATE_KEY);
    if (gridRef.current && gridRef.current.api) {
      gridRef.current.api.resetColumnState();
      gridRef.current.api.applyColumnState({
        state: [
          { colId: 'period', sort: 'asc', sortIndex: 0 },
          { colId: 'hours', sort: 'desc', sortIndex: 1 },
          { colId: 'client', hide: viewBy === 'role' },
          { colId: 'rolename', hide: viewBy === 'client' },
        ],
      });
    }
  };

  const handleExportCsv = () => {
    if (!gridRef.current || !gridRef.current.api) {
      return;
    }
    gridRef.current.api.exportDataAsCsv({
      fileName:
        'activity-report-' +
        viewBy +
        '-' +
        new Date().toISOString().slice(0, 10) +
        '.csv',
      processCellCallback: (params) => {
        const colId = params.column.getColId();
        if (colId === 'hours' || colId === 'avgHoursPerUser') {
          return formatHours(params.value);
        }
        if (colId === 'pctChange') {
          return formatPercentChange(params.value);
        }
        if (colId === 'docs' && (params.value === null || params.value === undefined)) {
          return '—';
        }
        return params.value;
      },
    });
  };

  return (
    <section className="live-grids-section" aria-label="Activity report breakdown table">
      <div className="report-grid-header">
        <div className="report-viewby-group">
          <span className="report-viewby-label">View by</span>
          <div className="report-segmented" role="group" aria-label="Report view grouping">
            {VIEW_BY_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={
                  'report-segment-btn' + (viewBy === opt.value ? ' active' : '')
                }
                aria-pressed={viewBy === opt.value}
                onClick={() => onViewByChange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="live-grid-actions">
          <div className="live-search-box report-search-box">
            <FiSearch className="live-search-icon" aria-hidden="true" />
            <input
              type="text"
              value={quickFilter}
              onChange={(e) => setQuickFilter(e.target.value)}
              placeholder="Quick search period, client, role…"
              className="live-search-input"
              aria-label="Quick filter report table"
            />
          </div>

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

      <div className="live-grid-panel">
        <div className="live-grid-container">
          <AgGridReact
            ref={gridRef}
            theme={getAgGridTheme(isDark)}
            rowData={rows}
            pinnedBottomRowData={pinnedBottomRow ? [pinnedBottomRow] : []}
            columnDefs={columnDefs}
            defaultColDef={defaultColDef}
            getRowId={(params) => params.data.rowId}
            getRowClass={(params) =>
              params.node && params.node.rowPinned ? 'report-pinned-total-row' : ''
            }
            quickFilterText={quickFilter}
            animateRows={true}
            pagination={true}
            paginationPageSize={25}
            paginationPageSizeSelector={[25, 50, 100]}
            overlayNoRowsTemplate={
              '<div class="live-grid-empty">No report rows found for the selected range and filters.</div>'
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
    </section>
  );
}
