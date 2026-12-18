import { useCallback, useMemo, useRef, useState } from 'react';
import { AgGridReact } from 'ag-grid-react';
import { FiDownload, FiRotateCcw, FiSearch } from 'react-icons/fi';
import { formatHours } from '../../../../utils/time';
import {
  clearColumnState,
  ensureAgGridModules,
  getAgGridTheme,
  loadColumnState,
  saveColumnState,
} from '../gridShared';

ensureAgGridModules();

const PEAK_SLOTS_COLUMN_STATE_KEY = 'impact:peak-hours:slots-grid-state:v1';

export default function PeakSlotsGrid({
  rows,
  highlightedCellKey,
  onSelectSlot,
  isDark,
}) {
  const gridRef = useRef(null);
  const [quickFilter, setQuickFilter] = useState('');

  const columnDefs = useMemo(
    () => [
      {
        field: 'rank',
        headerName: 'Rank',
        pinned: 'left',
        width: 85,
        type: 'numericColumn',
      },
      {
        field: 'weekdayFull',
        headerName: 'Weekday',
        minWidth: 120,
        flex: 1,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'hourRange',
        headerName: 'Hour Range',
        minWidth: 130,
        flex: 1,
        filter: 'agTextColumnFilter',
      },
      {
        field: 'avgUsers',
        headerName: 'Avg Users',
        minWidth: 110,
        width: 120,
        sort: 'desc',
        sortIndex: 0,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
      },
      {
        field: 'peakUsers',
        headerName: 'Peak Users',
        minWidth: 115,
        width: 120,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
      },
      {
        field: 'avgSessions',
        headerName: 'Avg Sessions',
        minWidth: 120,
        width: 130,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
      },
      {
        field: 'totalActiveHours',
        headerName: 'Active Hours',
        minWidth: 125,
        width: 135,
        type: 'numericColumn',
        filter: 'agNumberColumnFilter',
        valueFormatter: (params) => formatHours(params.value),
      },
    ],
    []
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
      'live-row-clickable': () => true,
      'peak-slot-selected': (params) =>
        Boolean(params.data && params.data.key === highlightedCellKey),
    }),
    [highlightedCellKey]
  );

  const persistState = useCallback((event) => {
    if (event && event.api) {
      saveColumnState(PEAK_SLOTS_COLUMN_STATE_KEY, event.api);
    }
  }, []);

  const onGridReady = useCallback((params) => {
    const savedState = loadColumnState(PEAK_SLOTS_COLUMN_STATE_KEY);
    if (savedState && savedState.length > 0) {
      params.api.applyColumnState({ state: savedState, applyOrder: true });
    }
  }, []);

  const handleResetColumns = () => {
    clearColumnState(PEAK_SLOTS_COLUMN_STATE_KEY);
    if (gridRef.current && gridRef.current.api) {
      gridRef.current.api.resetColumnState();
      gridRef.current.api.applyColumnState({
        state: [{ colId: 'avgUsers', sort: 'desc', sortIndex: 0 }],
      });
    }
  };

  const handleExportCsv = () => {
    if (!gridRef.current || !gridRef.current.api) {
      return;
    }
    gridRef.current.api.exportDataAsCsv({
      fileName: 'peak-hours-top-slots-' + new Date().toISOString().slice(0, 10) + '.csv',
      processCellCallback: (params) => {
        if (params.column.getColId() === 'totalActiveHours') {
          return formatHours(params.value);
        }
        return params.value;
      },
    });
  };

  const handleRowClicked = useCallback(
    (event) => {
      if (event && event.data && typeof onSelectSlot === 'function') {
        onSelectSlot(event.data.key);
      }
    },
    [onSelectSlot]
  );

  return (
    <section className="live-grids-section" aria-label="Top peak hour slots">
      <div className="report-grid-header">
        <div className="report-viewby-group">
          <h3 className="live-chart-title">Top Slots</h3>
          <span className="live-grid-hint">Click a row to highlight the cell in the heatmap</span>
        </div>

        <div className="live-grid-actions">
          <div className="live-search-box report-search-box">
            <FiSearch className="live-search-icon" aria-hidden="true" />
            <input
              type="text"
              value={quickFilter}
              onChange={(e) => setQuickFilter(e.target.value)}
              placeholder="Quick search weekday or hour…"
              className="live-search-input"
              aria-label="Quick filter top slots table"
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
        <div className="live-grid-container peak-slots-grid-container">
          <AgGridReact
            ref={gridRef}
            theme={getAgGridTheme(isDark)}
            rowData={rows}
            columnDefs={columnDefs}
            defaultColDef={defaultColDef}
            getRowId={(params) => params.data.key}
            rowClassRules={rowClassRules}
            quickFilterText={quickFilter}
            animateRows={true}
            overlayNoRowsTemplate={
              '<div class="live-grid-empty">No peak slots recorded for the selected filters.</div>'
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
    </section>
  );
}
