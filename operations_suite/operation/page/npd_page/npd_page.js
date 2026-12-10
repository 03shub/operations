frappe.pages['npd-page'].on_page_load = function (wrapper) {
    const page = frappe.ui.make_app_page({
        parent: wrapper,
        title: 'NPD Launch Control Tower',
        single_column: true
    });

    page.set_primary_action('Refresh', () => loadData(), 'refresh');
    page.add_inner_button('Export Item Detail', () => exportItems(), 'Exports');
    page.add_inner_button('Export Monthly Summary', () => exportMonths(), 'Exports');

    const root = $(page.body);

    const STAGES = [
        { key: 'bom', label: 'BOM Creation', short: 'BOM', field: 'custom_bom_creation_check', days: 'bom_creation' },
        { key: 'po', label: 'PO Placement', short: 'PO', field: 'custom_po_placement_check', days: 'po_placement' },
        { key: 'material', label: 'Material Ready by Vendors', short: 'Material', field: 'custom_material_ready_by_vendors_check', days: 'material_ready_by_vendors' },
        { key: 'production', label: 'Production', short: 'Production', field: 'custom_production_check', days: 'production' }
    ];

    const ITEM_FIELDS = [
        'name', 'item_code', 'item_name', 'image',
        'custom_brand_child',
        ...STAGES.map(s => s.field)
    ];

    const BRAND_FIELDS = [
        'name', 'sub_brand_name', 'main_brand', 'enabled',
        'bom_creation', 'po_placement',
        'material_ready_by_vendors', 'production',
        'total_lead_time', 'product_launch_day_of_month',
        'custom_completion_date'
    ];

    let brands = [];
    let items = [];
    let itemMap = {};
    let rows = [];
    let currentPage = 1;
    const PAGE_SIZE = 25;

    const esc = v => $('<div>').text(v == null ? '' : String(v)).html();
    const n = v => Number(v) || 0;

    const resolveImg = url => {
        if (!url) return '';
        if (frappe.utils && frappe.utils.get_file_link) {
            return frappe.utils.get_file_link(url);
        }
        return url;
    };

    const d = v => {
        if (!v) return null;
        const p = String(v).slice(0, 10).split('-');
        if (p.length !== 3) return null;
        const x = new Date(+p[0], +p[1] - 1, +p[2]);
        return isNaN(x) ? null : x;
    };

    const iso = x => x
        ? `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
        : '';

    const fmt = x => x
        ? `${String(x.getDate()).padStart(2, '0')} ${x.toLocaleString('en-IN', { month: 'short' })} ${x.getFullYear()}`
        : '—';

    const add = (x, days) => {
        const y = new Date(x);
        y.setDate(y.getDate() + days);
        return y;
    };

    const monthKey = x => x
        ? `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`
        : '';

    const monthLabel = k => {
        const p = k.split('-');
        return new Date(+p[0], +p[1] - 1, 1)
            .toLocaleString('en-IN', { month: 'short', year: 'numeric' });
    };

    const today = () => d(new Date());

    function getItems(row) {
        return itemMap[row.name] || [];
    }

    function itemDone(item, stage) {
        return n(item[stage.field]) === 1;
    }

    function stageDone(row, stage) {
        const a = getItems(row);
        return a.length > 0 && a.every(i => itemDone(i, stage));
    }

    function makePlan(row) {
        const deadline = d(row.custom_completion_date);
        const durations = STAGES.map(s => n(row[s.days]));

        if (!deadline || durations.some(x => x <= 0)) {
            return { valid: false, deadline, stages: [] };
        }

        let cursor = new Date(deadline);
        const stages = [];

        for (let i = 3; i >= 0; i--) {
            const end = new Date(cursor);
            const start = add(end, -(durations[i] - 1));

            stages[i] = {
                ...STAGES[i],
                start,
                end,
                done: stageDone(row, STAGES[i]),
                duration: durations[i]
            };

            cursor = add(start, -1);
        }

        return {
            valid: true,
            deadline,
            start: stages[0].start,
            stages
        };
    }

    function getProgress(row) {
        const its = getItems(row);
        if (!its.length) return 0;
        const totalChecks = its.length * 4;
        let doneChecks = 0;
        its.forEach(it => {
            STAGES.forEach(s => {
                if (itemDone(it, s)) doneChecks++;
            });
        });
        return Math.round((doneChecks / totalChecks) * 100);
    }

    function getStatus(row) {
        const p = makePlan(row);

        if (!p.valid) {
            return { label: 'PLAN INCOMPLETE', cls: 'muted', color: '#94a3b8', late: 0 };
        }

        if (p.stages.every(s => s.done)) {
            return { label: 'COMPLETED', cls: 'good', color: '#10b981', late: 0 };
        }

        const now = today();
        let late = 0;

        p.stages.forEach(s => {
            if (!s.done && s.end < now) {
                late = Math.max(late, Math.round((now - s.end) / 86400000));
            }
        });

        if (late) {
            return { label: 'OVERDUE', cls: 'bad', color: '#ef4444', late };
        }

        if (iso(p.deadline) === iso(now)) {
            return { label: 'DUE TODAY', cls: 'warn', color: '#f97316', late: 0 };
        }

        if (
            p.stages.some(s => s.done) ||
            p.stages.some(s => !s.done && now >= s.start && now <= s.end)
        ) {
            return { label: 'IN PROGRESS', cls: 'info', color: '#3b82f6', late: 0 };
        }

        const left = Math.round((p.deadline - now) / 86400000);

        if (left >= 0 && left <= 7) {
            return { label: 'AT RISK', cls: 'warn', color: '#f59e0b', late: 0 };
        }

        return { label: 'ON TRACK', cls: 'teal', color: '#0ea5e9', late: 0 };
    }

    async function fetchAll(doctype, fields, filters, pageSize = 500) {
        let out = [];
        let start = 0;

        while (true) {
            const r = await frappe.call({
                method: 'frappe.client.get_list',
                args: {
                    doctype,
                    fields,
                    filters: filters || {},
                    limit_start: start,
                    limit_page_length: pageSize,
                    order_by: doctype === 'Item' ? 'item_name asc' : 'modified desc'
                }
            });

            const batch = r.message || [];
            out = out.concat(batch);

            if (batch.length < pageSize) break;
            start += pageSize;
        }

        return out;
    }

    function buildItemMap() {
        itemMap = {};
        items.forEach(it => {
            if (!it.custom_brand_child) return;
            if (!itemMap[it.custom_brand_child]) itemMap[it.custom_brand_child] = [];
            itemMap[it.custom_brand_child].push(it);
        });
    }

    function css() {
        return `<style>
        .npd {
            --bg-surface: #ffffff;
            --bg-subtle: #f8fafc;
            --border-color: #e2e8f0;
            --border-hover: #cbd5e1;
            --text-primary: #0f172a;
            --text-secondary: #475569;
            --text-muted: #94a3b8;
            --accent: #1e293b;
            font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
            color: var(--text-primary);
            padding-top: 6px;
        }
        .npd * { box-sizing: border-box; }

        .npd-kpis {
            display: grid;
            grid-template-columns: repeat(6, minmax(0, 1fr));
            gap: 12px;
            margin-bottom: 16px;
        }
        .npd-kpi {
            background: var(--bg-surface);
            border: 1px solid var(--border-color);
            border-radius: 10px;
            padding: 14px 16px;
            transition: all 0.18s ease;
            cursor: pointer;
            position: relative;
        }
        .npd-kpi:hover {
            border-color: #94a3b8;
            transform: translateY(-1px);
            box-shadow: 0 4px 12px rgba(15, 23, 42, 0.05);
        }
        .npd-kpi.active-filter {
            border-color: #2563eb;
            background: #eff6ff;
        }
        .npd-kpi-top {
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .npd-kpi label {
            color: var(--text-secondary);
            font-size: 11px;
            font-weight: 600;
            letter-spacing: 0.02em;
            margin: 0;
            cursor: pointer;
        }
        .npd-kpi-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
        }
        .npd-kpi strong {
            display: block;
            font-size: 26px;
            font-weight: 700;
            letter-spacing: -0.02em;
            color: var(--text-primary);
            margin: 6px 0 2px;
            line-height: 1.1;
        }
        .npd-kpi small {
            font-size: 11px;
            color: var(--text-muted);
            display: block;
        }

        .npd-panel {
            background: var(--bg-surface);
            border: 1px solid var(--border-color);
            border-radius: 10px;
            padding: 18px 20px;
            margin-bottom: 16px;
        }
        .npd-charts {
            display: grid;
            grid-template-columns: 1fr 1.35fr;
            gap: 16px;
            margin-bottom: 16px;
        }
        .npd-charts .npd-panel { margin-bottom: 0; }
        .npd-panel-head {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            margin-bottom: 14px;
            gap: 12px;
        }
        .npd-panel-title {
            font-size: 14px;
            font-weight: 650;
            color: var(--text-primary);
            letter-spacing: -0.01em;
        }
        .npd-panel-sub {
            font-size: 12px;
            color: var(--text-muted);
        }

        .npd-health-bar {
            display: flex;
            height: 12px;
            border-radius: 99px;
            overflow: hidden;
            background: #f1f5f9;
            gap: 2px;
            margin: 18px 0 20px;
        }
        .npd-health-seg {
            height: 100%;
            transition: width 0.4s ease;
            min-width: 4px;
        }
        .npd-legend-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px 16px;
        }
        .npd-legend-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 12px;
            padding: 6px 10px;
            border-radius: 6px;
            background: var(--bg-subtle);
            cursor: pointer;
            transition: background 0.15s;
        }
        .npd-legend-item:hover { background: #f1f5f9; }
        .npd-legend-left {
            display: flex;
            align-items: center;
            gap: 8px;
            color: var(--text-secondary);
            font-weight: 500;
        }
        .npd-legend-val {
            font-weight: 700;
            color: var(--text-primary);
        }
        .npd-legend-pct {
            color: var(--text-muted);
            font-weight: 400;
            font-size: 11px;
            margin-left: 4px;
        }

        .npd-stage-bars {
            display: flex;
            flex-direction: column;
            gap: 13px;
            margin-top: 6px;
        }
        .npd-sbar-row { display: flex; flex-direction: column; gap: 5px; }
        .npd-sbar-meta {
            display: flex;
            justify-content: space-between;
            font-size: 12px;
        }
        .npd-sbar-label { font-weight: 600; color: var(--text-primary); }
        .npd-sbar-nums { color: var(--text-secondary); font-size: 11px; }
        .npd-sbar-track {
            height: 9px;
            background: #fee2e2;
            border-radius: 99px;
            overflow: hidden;
            display: flex;
        }
        .npd-sbar-fill {
            height: 100%;
            background: #10b981;
            border-radius: 99px;
            transition: width 0.4s ease;
        }

        .npd-filters {
            display: grid;
            grid-template-columns: 2.2fr repeat(4, 1fr) auto;
            gap: 12px;
            align-items: end;
            padding: 14px 18px;
        }
        .npd-filter label {
            display: block;
            font-size: 11px;
            font-weight: 600;
            color: var(--text-secondary);
            margin-bottom: 5px;
        }
        .npd-filter input, .npd-filter select {
            width: 100%;
            height: 34px;
            border: 1px solid var(--border-color);
            border-radius: 7px;
            padding: 0 10px;
            font-size: 12.5px;
            background: #fff;
            color: var(--text-primary);
            transition: border-color 0.15s, box-shadow 0.15s;
        }
        .npd-filter input:focus, .npd-filter select:focus {
            outline: none;
            border-color: #3b82f6;
            box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.1);
        }
        .npd-clear-btn {
            height: 34px;
            padding: 0 12px;
            border: 1px solid var(--border-color);
            background: var(--bg-subtle);
            color: var(--text-secondary);
            border-radius: 7px;
            font-size: 12px;
            font-weight: 500;
            cursor: pointer;
        }
        .npd-clear-btn:hover { background: #e2e8f0; color: var(--text-primary); }

        .npd-table-wrap { overflow-x: auto; }
        .npd-table {
            width: 100%;
            border-collapse: collapse;
            min-width: 1060px;
        }
        .npd-table th {
            background: var(--bg-subtle);
            color: var(--text-secondary);
            font-size: 11px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.03em;
            padding: 10px 12px;
            text-align: left;
            white-space: nowrap;
            border-top: 1px solid var(--border-color);
            border-bottom: 1px solid var(--border-color);
        }
        .npd-table td {
            border-bottom: 1px solid #f1f5f9;
            padding: 12px;
            font-size: 12.5px;
            vertical-align: middle;
        }
        .npd-table tbody tr { transition: background 0.12s; }
        .npd-table tbody tr:hover td { background: #f8fafc; }
        .npd-name { font-weight: 650; color: var(--text-primary); font-size: 13px; }
        .npd-muted { font-size: 11px; color: var(--text-muted); margin-top: 2px; }

        .npd-badge {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            border-radius: 6px;
            padding: 3px 8px;
            font-size: 10.5px;
            font-weight: 650;
            letter-spacing: 0.02em;
            white-space: nowrap;
        }
        .npd-badge.good { background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }
        .npd-badge.teal { background: #f0f9ff; color: #0284c7; border: 1px solid #bae6fd; }
        .npd-badge.bad { background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; }
        .npd-badge.warn { background: #fffbeb; color: #d97706; border: 1px solid #fde68a; }
        .npd-badge.info { background: #eff6ff; color: #2563eb; border: 1px solid #bfdbfe; }
        .npd-badge.muted { background: #f1f5f9; color: #64748b; border: 1px solid #e2e8f0; }

        .npd-progress-wrap { display: flex; align-items: center; gap: 8px; }
        .npd-progress {
            height: 6px;
            width: 64px;
            background: #e2e8f0;
            border-radius: 99px;
            overflow: hidden;
        }
        .npd-progress span { display: block; height: 100%; background: #10b981; border-radius: 99px; }

        .npd-stage-pill {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 3px 7px;
            border-radius: 5px;
            font-size: 11px;
            font-weight: 600;
        }
        .npd-stage-pill.done { background: #ecfdf5; color: #059669; }
        .npd-stage-pill.pending { background: #fff1f2; color: #e11d48; }

        .npd-inspect-btn {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            background: #fff;
            border: 1px solid var(--border-color);
            border-radius: 7px;
            padding: 6px 11px;
            font-size: 12px;
            font-weight: 600;
            color: var(--text-primary);
            cursor: pointer;
            transition: all 0.15s;
        }
        .npd-inspect-btn:hover {
            border-color: #2563eb;
            color: #2563eb;
            background: #eff6ff;
        }
        .npd-pill-mini {
            font-size: 10.5px;
            padding: 1px 6px;
            border-radius: 99px;
            font-weight: 700;
        }
        .npd-pill-mini.ok { background: #dcfce7; color: #15803d; }
        .npd-pill-mini.pend { background: #fee2e2; color: #b91c1c; }

        .npd-pagination {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding-top: 14px;
            margin-top: 4px;
            border-top: 1px solid #f1f5f9;
            font-size: 12px;
            color: var(--text-secondary);
        }
        .npd-page-btns { display: flex; gap: 6px; }
        .npd-page-btn {
            border: 1px solid var(--border-color);
            background: #fff;
            border-radius: 6px;
            padding: 5px 11px;
            font-size: 12px;
            font-weight: 500;
            cursor: pointer;
        }
        .npd-page-btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .npd-page-btn:not(:disabled):hover { background: var(--bg-subtle); }

        .npd-drawer-backdrop {
            position: fixed;
            inset: 0;
            background: rgba(15, 23, 42, 0.42);
            backdrop-filter: blur(2px);
            z-index: 1040;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.22s ease;
        }
        .npd-drawer-backdrop.open {
            opacity: 1;
            pointer-events: auto;
        }
        .npd-drawer {
            position: fixed;
            top: 0;
            right: 0;
            bottom: 0;
            width: 560px;
            max-width: 94vw;
            background: #ffffff;
            box-shadow: -8px 0 32px rgba(15, 23, 42, 0.14);
            z-index: 1050;
            display: flex;
            flex-direction: column;
            transform: translateX(100%);
            transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .npd-drawer.open { transform: translateX(0); }
        .npd-drawer-head {
            padding: 18px 22px;
            border-bottom: 1px solid var(--border-color);
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 12px;
            background: #fff;
        }
        .npd-drawer-title { font-size: 16px; font-weight: 700; color: var(--text-primary); }
        .npd-drawer-sub { font-size: 12px; color: var(--text-secondary); margin-top: 3px; }
        .npd-drawer-close {
            border: 1px solid var(--border-color);
            background: var(--bg-subtle);
            width: 30px;
            height: 30px;
            border-radius: 7px;
            font-size: 16px;
            line-height: 1;
            cursor: pointer;
            color: var(--text-secondary);
        }
        .npd-drawer-close:hover { background: #e2e8f0; color: var(--text-primary); }
        .npd-drawer-body {
            flex: 1;
            overflow-y: auto;
            padding: 18px 22px;
            background: #f8fafc;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        .npd-card {
            background: #fff;
            border: 1px solid var(--border-color);
            border-radius: 10px;
            padding: 14px;
            display: flex;
            gap: 14px;
            box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
        }
        .npd-card-img {
            width: 96px;
            height: 96px;
            min-width: 96px;
            border-radius: 8px;
            border: 1px solid var(--border-color);
            background: #f8fafc;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow: hidden;
            position: relative;
        }
        .npd-card-img.has-img { cursor: zoom-in; }
        .npd-card-img img {
            width: 100%;
            height: 100%;
            object-fit: contain;
            padding: 4px;
            transition: transform 0.2s ease;
        }
        .npd-card-img.has-img:hover img { transform: scale(1.08); }
        .npd-card-placeholder {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 4px;
            color: #94a3b8;
            font-size: 10px;
            font-weight: 500;
        }
        .npd-card-content { flex: 1; min-width: 0; }
        .npd-card-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 8px;
        }
        .npd-card-title {
            font-size: 13px;
            font-weight: 650;
            color: var(--text-primary);
            line-height: 1.35;
        }
        .npd-card-code {
            font-size: 11px;
            color: var(--text-muted);
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            margin-top: 2px;
        }
        .npd-card-stages {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 6px;
            margin-top: 10px;
        }
        .npd-cstage {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 5px 8px;
            border-radius: 6px;
            font-size: 11px;
            font-weight: 500;
        }
        .npd-cstage.done { background: #ecfdf5; color: #065f46; }
        .npd-cstage.pend { background: #fff1f2; color: #9f1239; }

        .npd-empty { text-align: center; padding: 32px !important; color: var(--text-muted); }
        .npd-footer { font-size: 11.5px; color: var(--text-muted); padding: 4px 2px 20px; }

        @media(max-width: 1150px) {
            .npd-kpis { grid-template-columns: repeat(3, 1fr); }
            .npd-charts { grid-template-columns: 1fr; }
            .npd-filters { grid-template-columns: repeat(3, 1fr); }
        }
        @media(max-width: 680px) {
            .npd-kpis { grid-template-columns: repeat(2, 1fr); }
            .npd-filters { grid-template-columns: 1fr; }
        }
        </style>`;
    }

    function buildUI() {
        root.html(css() + `<div class="npd">
            <div class="npd-kpis" id="npd-kpis"></div>

            <div class="npd-charts">
                <div class="npd-panel">
                    <div class="npd-panel-head">
                        <div class="npd-panel-title">Launch Health Overview</div>
                        <div class="npd-panel-sub" id="npd-health-total">0 total</div>
                    </div>
                    <div id="npd-health-chart"></div>
                </div>
                <div class="npd-panel">
                    <div class="npd-panel-head">
                        <div class="npd-panel-title">Stage-Wise Item Readiness</div>
                        <div class="npd-panel-sub">Completed vs. Pending across active items</div>
                    </div>
                    <div id="npd-stage-chart"></div>
                </div>
            </div>

            <div class="npd-panel npd-filters">
                <div class="npd-filter">
                    <label>Search</label>
                    <input id="npd-search" placeholder="Filter by sub-brand, main brand, or item code...">
                </div>
                <div class="npd-filter">
                    <label>Main Brand</label>
                    <select id="npd-brand"><option value="">All Brands</option></select>
                </div>
                <div class="npd-filter">
                    <label>Status</label>
                    <select id="npd-status">
                        <option value="">All Statuses</option>
                        <option>ON TRACK</option>
                        <option>IN PROGRESS</option>
                        <option>AT RISK</option>
                        <option>DUE TODAY</option>
                        <option>OVERDUE</option>
                        <option>COMPLETED</option>
                        <option>PLAN INCOMPLETE</option>
                    </select>
                </div>
                <div class="npd-filter">
                    <label>Record State</label>
                    <select id="npd-enabled">
                        <option value="enabled">Enabled Only</option>
                        <option value="all">All Records</option>
                        <option value="disabled">Disabled Only</option>
                    </select>
                </div>
                <div class="npd-filter">
                    <label>Target Month</label>
                    <select id="npd-month"><option value="ALL">All Months</option></select>
                </div>
                <button class="npd-clear-btn" id="npd-reset-filters" title="Reset all filters">Reset</button>
            </div>

            <div class="npd-panel">
                <div class="npd-panel-head">
                    <div>
                        <div class="npd-panel-title">NPD Launch Register</div>
                        <div class="npd-panel-sub">Click any row's Item button to inspect product visuals and stage checklists</div>
                    </div>
                    <div class="npd-panel-sub" id="npd-reg-count"></div>
                </div>
                <div class="npd-table-wrap">
                    <table class="npd-table">
                        <thead>
                            <tr>
                                <th>Sub-Brand</th>
                                <th>Main Brand</th>
                                <th>Launch Date</th>
                                <th>Status</th>
                                <th>Item Readiness</th>
                                <th>BOM</th>
                                <th>PO</th>
                                <th>Material</th>
                                <th>Production</th>
                                <th>Linked Items</th>
                                <th>Delay</th>
                            </tr>
                        </thead>
                        <tbody id="npd-register"></tbody>
                    </table>
                </div>
                <div class="npd-pagination" id="npd-pagination"></div>
            </div>

            <div class="npd-panel">
                <div class="npd-panel-head">
                    <div>
                        <div class="npd-panel-title">Monthly Milestone Schedule</div>
                        <div class="npd-panel-sub">Aggregated launches and stage deadlines by calendar month</div>
                    </div>
                </div>
                <div class="npd-table-wrap">
                    <table class="npd-table">
                        <thead>
                            <tr>
                                <th>Month</th><th>Launches</th><th>Completed</th>
                                <th>Overdue</th><th>In Progress</th><th>At Risk</th>
                                <th>BOM</th><th>PO</th><th>Material</th><th>Production</th>
                            </tr>
                        </thead>
                        <tbody id="npd-month-summary"></tbody>
                    </table>
                </div>
            </div>

            <div class="npd-footer" id="npd-footer">Waiting for data...</div>

            <div class="npd-drawer-backdrop" id="npd-backdrop"></div>
            <aside class="npd-drawer" id="npd-drawer">
                <div class="npd-drawer-head">
                    <div>
                        <div class="npd-drawer-title" id="npd-drawer-title">Sub-Brand Items</div>
                        <div class="npd-drawer-sub" id="npd-drawer-sub"></div>
                    </div>
                    <button class="npd-drawer-close" id="npd-drawer-close" title="Close">×</button>
                </div>
                <div class="npd-drawer-body" id="npd-drawer-body"></div>
            </aside>
        </div>`);

        $('#npd-search,#npd-brand,#npd-status,#npd-enabled,#npd-month')
            .on('input change', () => {
                currentPage = 1;
                applyFilters();
            });

        $('#npd-reset-filters').on('click', () => {
            $('#npd-search').val('');
            $('#npd-brand').val('');
            $('#npd-status').val('');
            $('#npd-enabled').val('enabled');
            $('#npd-month').val('ALL');
            currentPage = 1;
            applyFilters();
        });

        root.on('click', '.npd-kpi[data-status]', function () {
            const st = $(this).attr('data-status');
            const current = $('#npd-status').val();
            $('#npd-status').val(current === st ? '' : st);
            currentPage = 1;
            applyFilters();
        });

        root.on('click', '.npd-inspect-btn', function () {
            const brandChildId = $(this).attr('data-id');
            openDrawer(brandChildId);
        });

        $('#npd-drawer-close, #npd-backdrop').on('click', closeDrawer);
        $(document).on('keydown.npd', e => {
            if (e.key === 'Escape') closeDrawer();
        });

        root.on('click', '.npd-card-img.has-img img', function () {
            const src = $(this).attr('src');
            const title = $(this).attr('alt') || 'Item Preview';
            if (!src) return;

            const dlg = new frappe.ui.Dialog({
                title: title,
                size: 'large'
            });
            dlg.$body.html(`
                <div style="display:flex;align-items:center;justify-content:center;padding:16px;background:#f8fafc;border-radius:8px;min-height:320px;">
                    <img src="${esc(src)}" style="max-width:100%;max-height:72vh;object-fit:contain;border-radius:6px;">
                </div>
            `);
            dlg.show();
        });
    }

    function openDrawer(brandChildId) {
        const row = brands.find(b => b.name === brandChildId);
        if (!row) return;

        const a = getItems(row);
        const doneCount = a.filter(i => STAGES.every(s => itemDone(i, s))).length;

        $('#npd-drawer-title').text(row.sub_brand_name || row.name);
        $('#npd-drawer-sub').text(
            `${row.main_brand || 'No Main Brand'} · Launch: ${fmt(d(row.custom_completion_date))} · ${doneCount}/${a.length} Items Ready`
        );

        if (!a.length) {
            $('#npd-drawer-body').html('<div class="npd-empty">No active items linked to this sub-brand.</div>');
        } else {
            $('#npd-drawer-body').html(a.map(i => {
                const checks = STAGES.map(s => ({
                    label: s.short,
                    full: s.label,
                    done: itemDone(i, s)
                }));
                const all = checks.every(c => c.done);
                const imgUrl = resolveImg(i.image);

                return `
                    <div class="npd-card">
                        <div class="npd-card-img ${imgUrl ? 'has-img' : ''}" title="${imgUrl ? 'Click to inspect full image' : 'No image'}">
                            ${imgUrl
                                ? `<img src="${esc(imgUrl)}" loading="lazy" alt="${esc(i.item_name || i.item_code || '')}"
                                    onerror="this.onerror=null;this.parentNode.classList.remove('has-img');this.parentNode.innerHTML='<div class=\\'npd-card-placeholder\\'><svg width=\\'22\\' height=\\'22\\' viewBox=\\'0 0 24 24\\' fill=\\'none\\' stroke=\\'currentColor\\' stroke-width=\\'1.8\\'><rect x=\\'3\\' y=\\'3\\' width=\\'18\\' height=\\'18\\' rx=\\'2\\'/><circle cx=\\'8.5\\' cy=\\'8.5\\' r=\\'1.5\\'/><path d=\\'m21 15-5-5L5 21\\'/></svg><span>No Image</span></div>';">`
                                : `<div class="npd-card-placeholder">
                                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                                            <rect x="3" y="3" width="18" height="18" rx="2"/>
                                            <circle cx="8.5" cy="8.5" r="1.5"/>
                                            <path d="m21 15-5-5L5 21"/>
                                        </svg>
                                        <span>No Image</span>
                                   </div>`
                            }
                        </div>
                        <div class="npd-card-content">
                            <div class="npd-card-header">
                                <div>
                                    <div class="npd-card-title">${esc(i.item_name || i.item_code || i.name)}</div>
                                    <div class="npd-card-code">${esc(i.item_code || i.name)}</div>
                                </div>
                                <span class="npd-badge ${all ? 'good' : 'warn'}">${all ? 'READY' : 'PENDING'}</span>
                            </div>
                            <div class="npd-card-stages">
                                ${checks.map(c => `
                                    <div class="npd-cstage ${c.done ? 'done' : 'pend'}" title="${esc(c.full)}">
                                        <span>${esc(c.label)}</span>
                                        <b>${c.done ? '✓' : 'Pending'}</b>
                                    </div>
                                `).join('')}
                            </div>
                        </div>
                    </div>
                `;
            }).join(''));
        }

        $('#npd-backdrop, #npd-drawer').addClass('open');
    }

    function closeDrawer() {
        $('#npd-backdrop, #npd-drawer').removeClass('open');
    }

    function populateFilters() {
        const brandVal = $('#npd-brand').val() || '';
        const bs = [...new Set(brands.map(r => r.main_brand).filter(Boolean))].sort();

        $('#npd-brand')
            .html('<option value="">All Brands</option>' +
                bs.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('')
            )
            .val(brandVal);

        const ms = new Set();
        brands.forEach(r => {
            const p = makePlan(r);
            if (p.deadline) ms.add(monthKey(p.deadline));
            p.stages.forEach(s => ms.add(monthKey(s.end)));
        });

        const old = $('#npd-month').val() || 'ALL';
        $('#npd-month')
            .html('<option value="ALL">All Months</option>' +
                [...ms].filter(Boolean).sort()
                    .map(k => `<option value="${k}">${monthLabel(k)}</option>`).join('')
            )
            .val(old);
    }

    function applyFilters() {
        const q = ($('#npd-search').val() || '').toLowerCase().trim();
        const brand = $('#npd-brand').val() || '';
        const statusFilter = $('#npd-status').val() || '';
        const enabled = $('#npd-enabled').val() || 'enabled';
        const selectedMonth = $('#npd-month').val() || 'ALL';

        rows = brands.filter(r => {
            if (brand && r.main_brand !== brand) return false;
            if (enabled === 'enabled' && !n(r.enabled)) return false;
            if (enabled === 'disabled' && n(r.enabled)) return false;

            const its = getItems(r);
            const search = [
                r.name, r.sub_brand_name, r.main_brand,
                ...its.map(i => i.item_code),
                ...its.map(i => i.item_name)
            ].join(' ').toLowerCase();

            if (q && !search.includes(q)) return false;
            if (statusFilter && getStatus(r).label !== statusFilter) return false;

            if (selectedMonth !== 'ALL') {
                const p = makePlan(r);
                if (
                    monthKey(p.deadline) !== selectedMonth &&
                    !p.stages.some(s => monthKey(s.end) === selectedMonth)
                ) return false;
            }

            return true;
        });

        renderKPIs(statusFilter);
        renderCharts();
        renderMonthly();
        renderRegister();
    }

    function renderKPIs(activeStatus) {
        let completed = 0;
        let overdue = 0;
        let progress = 0;
        let risk = 0;
        let itemTotal = 0;
        let itemPending = 0;

        rows.forEach(r => {
            const s = getStatus(r);
            if (s.label === 'COMPLETED') completed++;
            if (s.label === 'OVERDUE') overdue++;
            if (s.label === 'IN PROGRESS') progress++;
            if (s.label === 'AT RISK') risk++;

            getItems(r).forEach(i => {
                itemTotal++;
                if (!STAGES.every(st => itemDone(i, st))) itemPending++;
            });
        });

        const cards = [
            { label: 'NPD RECORDS', val: rows.length, sub: 'Filtered launches', dot: '#64748b', filter: '' },
            { label: 'COMPLETED', val: completed, sub: 'All stages verified', dot: '#10b981', filter: 'COMPLETED' },
            { label: 'OVERDUE', val: overdue, sub: 'Past milestone date', dot: '#ef4444', filter: 'OVERDUE' },
            { label: 'IN PROGRESS', val: progress, sub: 'Active execution', dot: '#3b82f6', filter: 'IN PROGRESS' },
            { label: 'AT RISK', val: risk, sub: 'Due within 7 days', dot: '#f59e0b', filter: 'AT RISK' },
            { label: 'PENDING ITEMS', val: itemPending, sub: `Out of ${itemTotal} active items`, dot: '#e11d48', filter: '' }
        ];

        $('#npd-kpis').html(cards.map(c => `
            <div class="npd-kpi ${c.filter && activeStatus === c.filter ? 'active-filter' : ''}"
                 ${c.filter ? `data-status="${c.filter}" title="Click to filter by ${c.label}"` : ''}>
                <div class="npd-kpi-top">
                    <label>${c.label}</label>
                    <span class="npd-kpi-dot" style="background:${c.dot}"></span>
                </div>
                <strong>${c.val.toLocaleString('en-IN')}</strong>
                <small>${c.sub}</small>
            </div>
        `).join(''));
    }

    function renderCharts() {
        const total = rows.length;
        $('#npd-health-total').text(`${total.toLocaleString('en-IN')} filtered records`);

        if (!total) {
            $('#npd-health-chart').html('<div class="npd-empty">No matching records</div>');
            $('#npd-stage-chart').html('<div class="npd-empty">No stage data</div>');
            return;
        }

        const statusDefs = [
            { key: 'COMPLETED', label: 'Completed', color: '#10b981' },
            { key: 'ON TRACK', label: 'On Track', color: '#0ea5e9' },
            { key: 'IN PROGRESS', label: 'In Progress', color: '#3b82f6' },
            { key: 'AT RISK', label: 'At Risk', color: '#f59e0b' },
            { key: 'DUE TODAY', label: 'Due Today', color: '#f97316' },
            { key: 'OVERDUE', label: 'Overdue', color: '#ef4444' },
            { key: 'PLAN INCOMPLETE', label: 'Plan Incomplete', color: '#94a3b8' }
        ];

        const counts = {};
        rows.forEach(r => {
            const lbl = getStatus(r).label;
            counts[lbl] = (counts[lbl] || 0) + 1;
        });

        const activeStatuses = statusDefs.filter(s => counts[s.key] > 0);

        const barHtml = activeStatuses.map(s => {
            const pct = (counts[s.key] / total) * 100;
            return `<div class="npd-health-seg" style="width:${pct}%;background:${s.color}" title="${s.label}: ${counts[s.key]} (${pct.toFixed(1)}%)"></div>`;
        }).join('');

        const legendHtml = activeStatuses.map(s => {
            const cnt = counts[s.key];
            const pct = ((cnt / total) * 100).toFixed(1);
            return `
                <div class="npd-legend-item" onclick="$('#npd-status').val('${s.key}').trigger('change')">
                    <div class="npd-legend-left">
                        <span class="npd-kpi-dot" style="background:${s.color}"></span>
                        <span>${s.label}</span>
                    </div>
                    <div>
                        <span class="npd-legend-val">${cnt.toLocaleString('en-IN')}</span>
                        <span class="npd-legend-pct">(${pct}%)</span>
                    </div>
                </div>
            `;
        }).join('');

        $('#npd-health-chart').html(`
            <div class="npd-health-bar">${barHtml}</div>
            <div class="npd-legend-grid">${legendHtml}</div>
        `);

        let totalItems = 0;
        rows.forEach(r => { totalItems += getItems(r).length; });

        const stageHtml = STAGES.map(st => {
            let doneCount = 0;
            rows.forEach(r => {
                getItems(r).forEach(it => {
                    if (itemDone(it, st)) doneCount++;
                });
            });
            const pendCount = totalItems - doneCount;
            const pct = totalItems ? Math.round((doneCount / totalItems) * 100) : 0;

            return `
                <div class="npd-sbar-row">
                    <div class="npd-sbar-meta">
                        <span class="npd-sbar-label">${st.label}</span>
                        <span class="npd-sbar-nums">
                            <b style="color:#059669">${doneCount.toLocaleString('en-IN')} Done</b> · 
                            <span style="color:#e11d48">${pendCount.toLocaleString('en-IN')} Pending</span> (${pct}%)
                        </span>
                    </div>
                    <div class="npd-sbar-track">
                        <div class="npd-sbar-fill" style="width:${pct}%"></div>
                    </div>
                </div>
            `;
        }).join('');

        $('#npd-stage-chart').html(`<div class="npd-stage-bars">${stageHtml}</div>`);
    }

    function monthlyData() {
        const map = {};

        brands.filter(r => n(r.enabled)).forEach(r => {
            const p = makePlan(r);
            if (!p.valid) return;

            const k = monthKey(p.deadline);
            if (!map[k]) {
                map[k] = {
                    key: k, launches: 0, completed: 0, overdue: 0,
                    progress: 0, risk: 0, bom: 0, po: 0,
                    material: 0, production: 0
                };
            }

            map[k].launches++;
            const s = getStatus(r);
            if (s.label === 'COMPLETED') map[k].completed++;
            if (s.label === 'OVERDUE') map[k].overdue++;
            if (s.label === 'IN PROGRESS') map[k].progress++;
            if (s.label === 'AT RISK') map[k].risk++;

            p.stages.forEach(st => {
                const sk = monthKey(st.end);
                if (!map[sk]) {
                    map[sk] = {
                        key: sk, launches: 0, completed: 0, overdue: 0,
                        progress: 0, risk: 0, bom: 0, po: 0,
                        material: 0, production: 0
                    };
                }
                map[sk][st.key]++;
            });
        });

        return Object.values(map).sort((a, b) => a.key.localeCompare(b.key));
    }

    function renderMonthly() {
        let data = monthlyData();
        const k = $('#npd-month').val() || 'ALL';
        if (k !== 'ALL') data = data.filter(x => x.key === k);

        $('#npd-month-summary').html(
            data.length
                ? data.map(m => `
                    <tr>
                        <td><b>${monthLabel(m.key)}</b></td>
                        <td>${m.launches}</td>
                        <td>${m.completed}</td>
                        <td>${m.overdue}</td>
                        <td>${m.progress}</td>
                        <td>${m.risk}</td>
                        <td>${m.bom}</td>
                        <td>${m.po}</td>
                        <td>${m.material}</td>
                        <td>${m.production}</td>
                    </tr>
                `).join('')
                : '<tr><td colspan="10" class="npd-empty">No monthly schedule data</td></tr>'
        );
    }

    function renderRegister() {
        const total = rows.length;
        const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        if (currentPage > totalPages) currentPage = totalPages;

        const startIdx = (currentPage - 1) * PAGE_SIZE;
        const slice = rows.slice(startIdx, startIdx + PAGE_SIZE);

        $('#npd-reg-count').text(
            total ? `Showing ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, total)} of ${total}` : '0 records'
        );

        if (!slice.length) {
            $('#npd-register').html('<tr><td colspan="11" class="npd-empty">No matching records found</td></tr>');
            $('#npd-pagination').empty();
            return;
        }

        $('#npd-register').html(slice.map(r => {
            const p = makePlan(r);
            const s = getStatus(r);
            const pct = getProgress(r);
            const a = getItems(r);
            const doneItems = a.filter(i => STAGES.every(st => itemDone(i, st))).length;
            const pendItems = a.length - doneItems;

            const stageCells = STAGES.map(st => {
                const done = stageDone(r, st);
                const count = a.filter(i => itemDone(i, st)).length;
                const pl = p.valid ? p.stages.find(x => x.key === st.key) : null;

                return `
                    <td>
                        <span class="npd-stage-pill ${done ? 'done' : 'pending'}">
                            ${done ? '✓' : '○'} ${count}/${a.length}
                        </span>
                        ${pl ? `<div class="npd-muted">${fmt(pl.end)}</div>` : ''}
                    </td>
                `;
            }).join('');

            return `
                <tr>
                    <td>
                        <div class="npd-name">${esc(r.sub_brand_name || r.name)}</div>
                        <div class="npd-muted">${esc(r.name)}</div>
                    </td>
                    <td>${esc(r.main_brand || '—')}</td>
                    <td style="white-space:nowrap;font-weight:500">${fmt(d(r.custom_completion_date))}</td>
                    <td><span class="npd-badge ${s.cls}">${s.label}</span></td>
                    <td>
                        <div class="npd-progress-wrap">
                            <div class="npd-progress"><span style="width:${pct}%"></span></div>
                            <span style="font-size:11.5px;font-weight:600">${pct}%</span>
                        </div>
                    </td>
                    ${stageCells}
                    <td>
                        ${a.length
                            ? `<button class="npd-inspect-btn" data-id="${esc(r.name)}">
                                <span>${a.length} Items</span>
                                ${doneItems ? `<span class="npd-pill-mini ok">${doneItems}✓</span>` : ''}
                                ${pendItems ? `<span class="npd-pill-mini pend">${pendItems}</span>` : ''}
                               </button>`
                            : '<span class="npd-muted">No items</span>'
                        }
                    </td>
                    <td>${s.late ? `<span style="color:#dc2626;font-weight:600">${s.late}d</span>` : '<span class="npd-muted">—</span>'}</td>
                </tr>
            `;
        }).join(''));

        $('#npd-pagination').html(`
            <div>Page <b>${currentPage}</b> of <b>${totalPages}</b></div>
            <div class="npd-page-btns">
                <button class="npd-page-btn" id="npd-prev" ${currentPage <= 1 ? 'disabled' : ''}>← Previous</button>
                <button class="npd-page-btn" id="npd-next" ${currentPage >= totalPages ? 'disabled' : ''}>Next →</button>
            </div>
        `);

        $('#npd-prev').on('click', () => { if (currentPage > 1) { currentPage--; renderRegister(); } });
        $('#npd-next').on('click', () => { if (currentPage < totalPages) { currentPage++; renderRegister(); } });
    }

    function csvDownload(filename, headers, data) {
        const cell = v => {
            let x = v == null ? '' : String(v);
            if (/^[=+@\-]/.test(x)) x = "'" + x;
            return '"' + x.replace(/"/g, '""') + '"';
        };

        const content = '\ufeff' +
            [headers, ...data]
                .map(row => row.map(cell).join(','))
                .join('\r\n');

        const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1200);
    }

    function exportItems() {
        const headers = [
            'Main Brand', 'Sub-brand', 'Brand Child ID',
            'Launch Deadline', 'NPD Status', 'Item Code',
            'Item Name', 'Image URL', 'Item Status',
            'BOM Creation', 'PO Placement',
            'Material Ready by Vendors', 'Production',
            'Pending Stages', 'Completed Stages',
            'Completed Count', 'Pending Count'
        ];

        const out = [];
        rows.forEach(r => {
            const s = getStatus(r);
            const a = getItems(r);

            if (!a.length) {
                out.push([
                    r.main_brand, r.sub_brand_name, r.name,
                    r.custom_completion_date, s.label,
                    '', '', '', 'NO LINKED ITEMS',
                    '', '', '', '',
                    'No active linked Items', '', 0, 4
                ]);
                return;
            }

            a.forEach(i => {
                const complete = STAGES.filter(st => itemDone(i, st)).map(st => st.label);
                const pending = STAGES.filter(st => !itemDone(i, st)).map(st => st.label);

                out.push([
                    r.main_brand, r.sub_brand_name, r.name,
                    r.custom_completion_date, s.label,
                    i.item_code || i.name, i.item_name, i.image,
                    pending.length ? 'PENDING' : 'COMPLETE',
                    ...STAGES.map(st => itemDone(i, st) ? 'Done' : 'Pending'),
                    pending.join('; ') || 'None',
                    complete.join('; ') || 'None',
                    complete.length, pending.length
                ]);
            });
        });

        csvDownload('NPD_Item_Wise_Pending_Detail.csv', headers, out);
    }

    function exportMonths() {
        const data = monthlyData();
        csvDownload(
            'NPD_Monthly_Summary.csv',
            [
                'Month', 'Launches', 'Completed', 'Overdue',
                'In Progress', 'At Risk', 'BOM Milestones',
                'PO Milestones', 'Material Milestones',
                'Production Milestones'
            ],
            data.map(m => [
                monthLabel(m.key), m.launches, m.completed,
                m.overdue, m.progress, m.risk, m.bom,
                m.po, m.material, m.production
            ])
        );
    }

    async function loadData() {
        frappe.dom.freeze('Loading NPD Launch Control...');

        try {
            [brands, items] = await Promise.all([
                fetchAll('Brand Child', BRAND_FIELDS, {}),
                fetchAll('Item', ITEM_FIELDS, { disabled: 0 })
            ]);

            buildItemMap();
            populateFilters();
            currentPage = 1;
            applyFilters();

            $('#npd-footer').text(
                `Synced ${brands.length.toLocaleString('en-IN')} Brand Child records and ${items.length.toLocaleString('en-IN')} active Items · Last updated ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
            );

        } catch (err) {
            console.error('NPD Launch Control loading error:', err);
            frappe.msgprint({
                title: 'NPD Loading Error',
                indicator: 'red',
                message: esc(err.message || err)
            });
        } finally {
            frappe.dom.unfreeze();
        }
    }

    buildUI();
    loadData();
};
