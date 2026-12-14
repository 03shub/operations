frappe.pages['npd-page'].on_page_load = function (wrapper) {
    const page = frappe.ui.make_app_page({
        parent: wrapper,
        title: 'NPD Dashboard',
        single_column: true
    });

    page.set_primary_action('Refresh', () => loadData(), 'refresh');
    page.add_inner_button('Export Item Detail', () => exportItems(), 'Exports');
    page.add_inner_button('Export Monthly Summary', () => exportMonths(), 'Exports');

    const root = $(page.body);

    const STAGES = [
        { key: 'bom', label: 'BOM Creation', short: 'BOM', field: 'custom_bom_creation_check', days: 'bom_creation', color: '#6366f1', grad: 'linear-gradient(90deg, #818cf8, #4f46e5)' },
        { key: 'po', label: 'PO Placement', short: 'PO', field: 'custom_po_placement_check', days: 'po_placement', color: '#0ea5e9', grad: 'linear-gradient(90deg, #38bdf8, #0284c7)' },
        { key: 'material', label: 'Material Ready by Vendors', short: 'Material', field: 'custom_material_ready_by_vendors_check', days: 'material_ready_by_vendors', color: '#8b5cf6', grad: 'linear-gradient(90deg, #a78bfa, #7c3aed)' },
        { key: 'production', label: 'Production', short: 'Production', field: 'custom_production_check', days: 'production', color: '#10b981', grad: 'linear-gradient(90deg, #34d399, #059669)' }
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

    // Return today's date at local midnight.
    // Passing a Date object to d() returned null because d() expects an ISO date string.
    // That caused: Cannot read properties of null (reading 'getTime').
    const today = () => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    };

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
        /* Ambient 4K Canvas Override */
        .page-container, .page-body, .layout-main-section {
            background-color: #f4f6fa !important;
        }

        .npd {
            --bg-canvas: #f4f6fa;
            --bg-surface: #ffffff;
            --bg-subtle: #f8fafc;
            --border-subtle: rgba(15, 23, 42, 0.06);
            --border-med: rgba(15, 23, 42, 0.11);
            --text-primary: #0a0f1d;
            --text-secondary: #475569;
            --text-muted: #8b98a9;
            --spring: cubic-bezier(0.16, 1, 0.3, 1);
            --shadow-card: 0 1px 2px rgba(10, 15, 29, 0.03), 0 6px 20px -4px rgba(10, 15, 29, 0.04);
            --shadow-lift: 0 14px 32px -6px rgba(10, 15, 29, 0.09), 0 4px 12px -2px rgba(10, 15, 29, 0.04);
            font-family: -apple-system, BlinkMacSystemFont, "Inter", "SF Pro Display", "Segoe UI", Roboto, sans-serif;
            -webkit-font-smoothing: antialiased;
            -moz-osx-font-smoothing: grayscale;
            text-rendering: optimizeLegibility;
            font-feature-settings: "cv02", "cv03", "cv04", "cv11";
            color: var(--text-primary);
            padding: 10px 4px 32px;
            position: relative;
        }
        .npd * { box-sizing: border-box; }
        .npd-num { font-variant-numeric: tabular-nums; }

        /* Floating Chart Hover Tooltip */
        .npd-tooltip {
            position: fixed;
            pointer-events: none;
            z-index: 9999;
            background: rgba(10, 15, 29, 0.94);
            backdrop-filter: blur(10px);
            -webkit-backdrop-filter: blur(10px);
            color: #ffffff;
            padding: 10px 14px;
            border-radius: 10px;
            font-size: 12px;
            line-height: 1.45;
            box-shadow: 0 12px 28px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.12);
            opacity: 0;
            transform: translate3d(0, 6px, 0) scale(0.97);
            transition: opacity 0.14s ease, transform 0.18s var(--spring);
            white-space: nowrap;
        }
        .npd-tooltip.show {
            opacity: 1;
            transform: translate3d(0, 0, 0) scale(1);
        }
        .npd-tt-title { font-weight: 700; font-size: 12px; color: #f8fafc; margin-bottom: 3px; }
        .npd-tt-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; color: #cbd5e1; font-size: 11.5px; }
        .npd-tt-val { font-weight: 700; color: #ffffff; }

        /* Executive Command Banner */
        .npd-hero {
            background: linear-gradient(135deg, #0b1120 0%, #162038 55%, #1e1b4b 100%);
            border-radius: 16px;
            padding: 20px 24px;
            margin-bottom: 18px;
            color: #ffffff;
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 20px;
            box-shadow: 0 12px 30px -8px rgba(11, 17, 32, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.1);
            position: relative;
            overflow: hidden;
        }
        .npd-hero::before {
            content: '';
            position: absolute;
            top: -60%; right: -10%;
            width: 340px; height: 340px;
            background: radial-gradient(circle, rgba(99, 102, 241, 0.25) 0%, transparent 70%);
            pointer-events: none;
        }
        .npd-hero-left { display: flex; flex-direction: column; gap: 4px; z-index: 2; max-width: 48%; }
        .npd-hero-kicker {
            display: inline-flex; align-items: center; gap: 7px; width: fit-content;
            margin: 0 0 5px; padding: 5px 10px; border-radius: 999px;
            color: #ddd6fe; background: rgba(139, 92, 246, .18);
            border: 1px solid rgba(196, 181, 253, .28);
            font-size: 10px; font-weight: 800; letter-spacing: .09em;
            text-transform: uppercase;
        }
        .npd-hero-visual {
            position: absolute; z-index: 1; right: 205px; bottom: -13px;
            width: min(38%, 440px); height: 158px; display: flex;
            align-items: flex-end; justify-content: center; gap: 2px;
            pointer-events: none; opacity: .96;
        }
        .npd-hero-visual img {
            display: block; width: 33%; height: 132px; object-fit: contain;
            object-position: bottom center; filter: drop-shadow(0 9px 10px rgba(0,0,0,.42));
        }
        .npd-hero-visual img:nth-child(2) { width: 39%; height: 158px; }
        .npd-hero-visual img:nth-child(3) { width: 31%; height: 122px; }
        .npd-hero-visual-fallback {
            position: absolute; inset: 0; display: flex; align-items: flex-end;
            justify-content: center; gap: 18px; font-size: 64px;
            filter: drop-shadow(0 8px 8px rgba(0,0,0,.35));
        }
        .npd-live-pill {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid rgba(255, 255, 255, 0.12);
            padding: 3px 10px;
            border-radius: 99px;
            font-size: 10.5px;
            font-weight: 650;
            letter-spacing: 0.05em;
            text-transform: uppercase;
            color: #a5b4fc;
            width: fit-content;
            margin-bottom: 4px;
        }
        .npd-live-dot {
            width: 6px; height: 6px; border-radius: 50%;
            background: #34d399;
            box-shadow: 0 0 8px #34d399;
            animation: npdPulseDot 2s infinite;
        }
        @keyframes npdPulseDot {
            0%, 100% { opacity: 1; transform: scale(1); }
            50% { opacity: 0.45; transform: scale(0.85); }
        }
        .npd-hero-title { font-size: 18px; font-weight: 750; letter-spacing: -0.02em; color: #ffffff; }
        .npd-hero-sub { font-size: 12.5px; color: #94a3b8; }
        .npd-hero-metrics {
            display: flex;
            align-items: center;
            gap: 24px;
            z-index: 1;
        }
        .npd-hero-stat {
            text-align: right;
            padding-left: 24px;
            border-left: 1px solid rgba(255, 255, 255, 0.1);
        }
        .npd-hero-stat:first-child { border-left: none; padding-left: 0; }
        .npd-hero-stat-lbl { font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8; font-weight: 600; }
        .npd-hero-stat-val { font-size: 22px; font-weight: 800; letter-spacing: -0.02em; color: #ffffff; margin-top: 2px; }

        /* 120FPS GPU KPI Strip */
        .npd-kpis {
            display: grid;
            grid-template-columns: repeat(6, minmax(0, 1fr));
            gap: 14px;
            margin-bottom: 18px;
        }
        .npd-kpi {
            background: var(--bg-surface);
            border: 1px solid var(--border-subtle);
            border-radius: 14px;
            padding: 16px 18px;
            box-shadow: var(--shadow-card);
            cursor: pointer;
            position: relative;
            overflow: hidden;
            will-change: transform, box-shadow;
            transition: transform 0.3s var(--spring), box-shadow 0.3s var(--spring), border-color 0.2s ease;
        }
        .npd-kpi::before {
            content: '';
            position: absolute;
            top: 0; left: 0; right: 0; height: 3px;
            background: var(--kpi-color);
            opacity: 0.85;
            transition: height 0.25s var(--spring);
        }
        .npd-kpi:hover {
            transform: translate3d(0, -4px, 0);
            box-shadow: var(--shadow-lift);
            border-color: var(--border-med);
        }
        .npd-kpi.active-filter {
            border-color: var(--kpi-color);
            background: linear-gradient(180deg, rgba(37, 99, 235, 0.04) 0%, #ffffff 100%);
            box-shadow: 0 0 0 2px var(--kpi-color), var(--shadow-lift);
        }
        .npd-kpi-top {
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .npd-kpi label {
            color: var(--text-secondary);
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.04em;
            margin: 0;
            cursor: pointer;
        }
        .npd-kpi-icon {
            width: 24px; height: 24px;
            border-radius: 7px;
            display: flex; align-items: center; justify-content: center;
            background: var(--kpi-bg);
            color: var(--kpi-color);
            font-size: 12px; font-weight: 700;
        }
        .npd-kpi strong {
            display: block;
            font-size: 28px;
            font-weight: 800;
            letter-spacing: -0.03em;
            color: var(--text-primary);
            margin: 8px 0 3px;
            line-height: 1.05;
        }
        .npd-kpi small {
            font-size: 11.5px;
            color: var(--text-muted);
            display: block;
        }

        /* Bento Analytics Grid */
        .npd-panel {
            background: var(--bg-surface);
            border: 1px solid var(--border-subtle);
            border-radius: 16px;
            padding: 20px 22px;
            margin-bottom: 18px;
            box-shadow: var(--shadow-card);
        }
        .npd-bento {
            display: grid;
            grid-template-columns: 1.05fr 1fr 1.25fr;
            gap: 16px;
            margin-bottom: 18px;
        }
        .npd-bento .npd-panel {
            margin-bottom: 0;
            display: flex;
            flex-direction: column;
        }
        .npd-panel-head {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            margin-bottom: 16px;
            gap: 12px;
        }
        .npd-panel-title {
            font-size: 14.5px;
            font-weight: 750;
            color: var(--text-primary);
            letter-spacing: -0.015em;
        }
        .npd-panel-sub {
            font-size: 12px;
            color: var(--text-muted);
        }

        /* Chart 1: Interactive SVG Donut Ring */
        .npd-donut-wrap {
            display: flex;
            align-items: center;
            gap: 20px;
            flex: 1;
        }
        .npd-donut-box {
            position: relative;
            width: 156px;
            height: 156px;
            min-width: 156px;
        }
        .npd-donut-svg {
            width: 156px;
            height: 156px;
            transform: rotate(-90deg);
            overflow: visible;
        }
        .npd-donut-seg {
            fill: none;
            stroke-width: 15;
            stroke-linecap: round;
            cursor: pointer;
            transition: stroke-width 0.25s var(--spring), opacity 0.2s ease, filter 0.2s ease;
        }
        .npd-donut-seg:hover {
            stroke-width: 18;
            filter: drop-shadow(0 4px 8px rgba(15, 23, 42, 0.18));
        }
        .npd-donut-center {
            position: absolute;
            inset: 0;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            pointer-events: none;
        }
        .npd-donut-center strong {
            font-size: 25px;
            font-weight: 800;
            letter-spacing: -0.03em;
            line-height: 1.05;
            color: var(--text-primary);
        }
        .npd-donut-center span {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: var(--text-muted);
            margin-top: 3px;
        }
        .npd-donut-legend {
            flex: 1;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .npd-legend-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 12px;
            padding: 6px 10px;
            border-radius: 8px;
            background: #f8fafc;
            border: 1px solid transparent;
            cursor: pointer;
            transition: transform 0.2s var(--spring), background 0.15s ease, border-color 0.15s ease;
        }
        .npd-legend-item:hover {
            background: #f1f5f9;
            border-color: var(--border-med);
            transform: translate3d(3px, 0, 0);
        }
        .npd-legend-left {
            display: flex;
            align-items: center;
            gap: 8px;
            color: var(--text-secondary);
            font-weight: 600;
        }
        .npd-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
        .npd-legend-val { font-weight: 750; color: var(--text-primary); }
        .npd-legend-pct { color: var(--text-muted); font-size: 11px; margin-left: 4px; }

        /* Chart 2: Stage Velocity Bars */
        .npd-stage-bars {
            display: flex;
            flex-direction: column;
            justify-content: center;
            gap: 15px;
            flex: 1;
        }
        .npd-sbar-row { display: flex; flex-direction: column; gap: 6px; }
        .npd-sbar-meta {
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 12px;
        }
        .npd-sbar-label {
            font-weight: 650;
            color: var(--text-primary);
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .npd-sbar-nums { color: var(--text-secondary); font-size: 11.5px; }
        .npd-sbar-track {
            height: 10px;
            background: #f1f5f9;
            border-radius: 99px;
            overflow: hidden;
        }
        .npd-sbar-fill {
            height: 100%;
            border-radius: 99px;
            transition: width 0.65s var(--spring);
        }

        /* Chart 3: Smooth Area Spline + Interactive Columns */
        .npd-pulse-wrap {
            flex: 1;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
        }
        .npd-pulse-svg {
            width: 100%;
            height: 176px;
            overflow: visible;
        }
        .npd-pulse-col { cursor: pointer; }
        .npd-pulse-col:hover .npd-bar-rect { opacity: 0.95; }
        .npd-pulse-foot {
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 11px;
            color: var(--text-muted);
            padding-top: 8px;
            border-top: 1px dashed #e2e8f0;
        }
        .npd-pulse-keys { display: flex; gap: 14px; }
        .npd-pulse-key { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: var(--text-secondary); }

        /* Brand Leaderboard Strip */
        .npd-brand-strip {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
            gap: 12px;
        }
        .npd-brand-card {
            background: #f8fafc;
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 12px 14px;
            cursor: pointer;
            transition: transform 0.25s var(--spring), background 0.18s ease, border-color 0.18s ease, box-shadow 0.25s var(--spring);
        }
        .npd-brand-card:hover {
            background: #ffffff;
            border-color: #6366f1;
            transform: translate3d(0, -2px, 0);
            box-shadow: 0 8px 20px -6px rgba(99, 102, 241, 0.16);
        }
        .npd-brand-card.active {
            background: #eef2ff;
            border-color: #6366f1;
        }
        .npd-bcard-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; }
        .npd-bcard-name { font-size: 13px; font-weight: 700; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .npd-bcard-pct { font-size: 12px; font-weight: 750; color: #4f46e5; }
        .npd-bcard-bar { height: 5px; background: #e2e8f0; border-radius: 99px; overflow: hidden; margin-bottom: 6px; }
        .npd-bcard-fill { height: 100%; background: linear-gradient(90deg, #6366f1, #10b981); border-radius: 99px; }
        .npd-bcard-sub { display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted); }

        /* Filter Bar */
        .npd-filters {
            display: grid;
            grid-template-columns: 2.2fr repeat(4, 1fr) auto;
            gap: 12px;
            align-items: end;
            padding: 16px 20px;
        }
        .npd-filter label {
            display: block;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.03em;
            color: var(--text-secondary);
            margin-bottom: 6px;
        }
        .npd-filter input, .npd-filter select {
            width: 100%;
            height: 36px;
            border: 1px solid var(--border-med);
            border-radius: 9px;
            padding: 0 12px;
            font-size: 12.5px;
            background: #f8fafc;
            color: var(--text-primary);
            transition: background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .npd-filter input:hover, .npd-filter select:hover { background: #ffffff; }
        .npd-filter input:focus, .npd-filter select:focus {
            outline: none;
            background: #ffffff;
            border-color: #4f46e5;
            box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.12);
        }
        .npd-clear-btn {
            height: 36px;
            padding: 0 15px;
            border: 1px solid var(--border-med);
            background: #ffffff;
            color: var(--text-secondary);
            border-radius: 9px;
            font-size: 12px;
            font-weight: 650;
            cursor: pointer;
            transition: all 0.2s var(--spring);
        }
        .npd-clear-btn:hover { background: #f1f5f9; color: var(--text-primary); }

        /* High-DPI Tables */
        .npd-table-wrap { overflow-x: auto; }
        .npd-table {
            width: 100%;
            border-collapse: collapse;
            min-width: 1060px;
        }
        .npd-table th {
            background: #f8fafc;
            color: var(--text-secondary);
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            padding: 11px 14px;
            text-align: left;
            white-space: nowrap;
            border-top: 1px solid var(--border-subtle);
            border-bottom: 1px solid var(--border-subtle);
        }
        .npd-table td {
            border-bottom: 1px solid #f1f5f9;
            padding: 13px 14px;
            font-size: 12.5px;
            vertical-align: middle;
        }
        .npd-table tbody tr { transition: background-color 0.12s ease; }
        .npd-table tbody tr:hover td { background: #f8fafc; }
        .npd-name { font-weight: 700; color: var(--text-primary); font-size: 13px; letter-spacing: -0.01em; }
        .npd-muted { font-size: 11px; color: var(--text-muted); margin-top: 2px; }

        .npd-badge {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            border-radius: 99px;
            padding: 3px 10px;
            font-size: 10.5px;
            font-weight: 700;
            letter-spacing: 0.03em;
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
            width: 68px;
            background: #e2e8f0;
            border-radius: 99px;
            overflow: hidden;
        }
        .npd-progress span {
            display: block;
            height: 100%;
            background: linear-gradient(90deg, #10b981, #059669);
            border-radius: 99px;
        }

        .npd-stage-pill {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 3px 8px;
            border-radius: 6px;
            font-size: 11px;
            font-weight: 650;
        }
        .npd-stage-pill.done { background: #ecfdf5; color: #059669; }
        .npd-stage-pill.pending { background: #fff1f2; color: #e11d48; }

        .npd-inspect-btn {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            background: #ffffff;
            border: 1px solid var(--border-med);
            border-radius: 8px;
            padding: 6px 12px;
            font-size: 12px;
            font-weight: 650;
            color: var(--text-primary);
            cursor: pointer;
            box-shadow: 0 1px 2px rgba(0,0,0,0.03);
            transition: transform 0.2s var(--spring), border-color 0.15s ease, background 0.15s ease, color 0.15s ease;
        }
        .npd-inspect-btn:hover {
            transform: translate3d(0, -1px, 0);
            border-color: #4f46e5;
            color: #4f46e5;
            background: #eef2ff;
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
            border: 1px solid var(--border-med);
            background: #fff;
            border-radius: 8px;
            padding: 6px 12px;
            font-size: 12px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.18s var(--spring);
        }
        .npd-page-btn:disabled { opacity: 0.4; cursor: not-allowed; }
        .npd-page-btn:not(:disabled):hover { background: #f8fafc; }

        /* 120FPS Composited Slide-Over Drawer */
        .npd-drawer-backdrop {
            position: fixed;
            inset: 0;
            background: rgba(10, 15, 29, 0.42);
            backdrop-filter: blur(5px);
            -webkit-backdrop-filter: blur(5px);
            z-index: 1040;
            opacity: 0;
            pointer-events: none;
            will-change: opacity;
            transition: opacity 0.25s ease;
        }
        .npd-drawer-backdrop.open { opacity: 1; pointer-events: auto; }
        .npd-drawer {
            position: fixed;
            top: 0; right: 0; bottom: 0;
            width: 580px;
            max-width: 94vw;
            background: #ffffff;
            box-shadow: -20px 0 50px rgba(10, 15, 29, 0.18);
            z-index: 1050;
            display: flex;
            flex-direction: column;
            will-change: transform;
            transform: translate3d(100%, 0, 0);
            transition: transform 0.34s var(--spring);
        }
        .npd-drawer.open { transform: translate3d(0, 0, 0); }
        .npd-drawer-head {
            padding: 20px 24px;
            border-bottom: 1px solid var(--border-subtle);
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 12px;
            background: #ffffff;
        }
        .npd-drawer-title { font-size: 16.5px; font-weight: 750; color: var(--text-primary); letter-spacing: -0.015em; }
        .npd-drawer-sub { font-size: 12px; color: var(--text-secondary); margin-top: 3px; }
        .npd-drawer-close {
            border: 1px solid var(--border-med);
            background: #f8fafc;
            width: 32px; height: 32px;
            border-radius: 8px;
            font-size: 18px; line-height: 1;
            cursor: pointer;
            color: var(--text-secondary);
            transition: all 0.18s var(--spring);
        }
        .npd-drawer-close:hover { background: #e2e8f0; color: var(--text-primary); }
        .npd-drawer-body {
            flex: 1;
            overflow-y: auto;
            padding: 20px 24px;
            background: #f4f6fa;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        .npd-card {
            background: #ffffff;
            border: 1px solid var(--border-subtle);
            border-radius: 12px;
            padding: 14px;
            display: flex;
            gap: 14px;
            box-shadow: var(--shadow-card);
            transition: transform 0.22s var(--spring), box-shadow 0.22s var(--spring);
        }
        .npd-card:hover { transform: translate3d(0, -1px, 0); box-shadow: var(--shadow-lift); }
        .npd-card-img {
            width: 96px; height: 96px; min-width: 96px;
            border-radius: 10px;
            border: 1px solid var(--border-subtle);
            background: #f8fafc;
            display: flex; align-items: center; justify-content: center;
            overflow: hidden;
        }
        .npd-card-img.has-img { cursor: zoom-in; }
        .npd-card-img img {
            width: 100%; height: 100%;
            object-fit: contain; padding: 4px;
            will-change: transform;
            transition: transform 0.28s var(--spring);
        }
        .npd-card-img.has-img:hover img { transform: scale(1.08); }
        .npd-card-placeholder {
            display: flex; flex-direction: column; align-items: center; gap: 4px;
            color: #94a3b8; font-size: 10px; font-weight: 500;
        }
        .npd-card-content { flex: 1; min-width: 0; }
        .npd-card-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
        .npd-card-title { font-size: 13px; font-weight: 700; color: var(--text-primary); line-height: 1.35; }
        .npd-card-code { font-size: 11px; color: var(--text-muted); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; margin-top: 2px; }
        .npd-card-stages {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 6px;
            margin-top: 10px;
        }
        .npd-cstage {
            display: flex; align-items: center; justify-content: space-between;
            padding: 5px 9px; border-radius: 7px; font-size: 11px; font-weight: 600;
        }
        .npd-cstage.done { background: #ecfdf5; color: #065f46; }
        .npd-cstage.pend { background: #fff1f2; color: #9f1239; }

        .npd-empty { text-align: center; padding: 36px !important; color: var(--text-muted); font-size: 12.5px; }
        .npd-footer { font-size: 11.5px; color: var(--text-muted); padding: 4px 4px 12px; }


        /* V2 Premium analytics layer */
        .npd-v2-grid {
            display: grid;
            grid-template-columns: 1.15fr 0.85fr;
            gap: 16px;
            margin: 0 0 18px;
        }
        .npd-v2-grid .npd-panel { margin: 0; min-width: 0; }
        .npd-v2-wide { grid-column: 1 / -1; }
        .npd-v2-metrics {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 12px;
            margin-bottom: 16px;
        }
        .npd-v2-metric {
            padding: 15px 17px;
            border: 1px solid var(--border-subtle);
            border-radius: 13px;
            background: linear-gradient(145deg,#fff,#f8fafc);
            box-shadow: var(--shadow-card);
            min-width: 0;
        }
        .npd-v2-metric-label { color: var(--text-muted); font-size: 10px; font-weight: 750; letter-spacing: .07em; text-transform: uppercase; }
        .npd-v2-metric-value { color: var(--text-primary); font-size: 25px; line-height: 1.2; font-weight: 850; letter-spacing: -.04em; margin-top: 6px; }
        .npd-v2-metric-note { color: var(--text-secondary); font-size: 11px; margin-top: 3px; }
        .npd-v2-list { display:flex; flex-direction:column; gap:12px; }
        .npd-v2-bar-row { display:grid; grid-template-columns: minmax(115px, .8fr) 2fr 42px; gap:12px; align-items:center; font-size:12px; }
        .npd-v2-bar-label { color:var(--text-secondary); font-weight:650; }
        .npd-v2-track { height:10px; border-radius:99px; background:#edf1f7; overflow:hidden; }
        .npd-v2-fill { height:100%; width:0; border-radius:99px; transition:width .85s cubic-bezier(.16,1,.3,1); }
        .npd-v2-bar-value { text-align:right; color:var(--text-primary); font-weight:800; font-variant-numeric:tabular-nums; }
        .npd-v2-heat-wrap { overflow-x:auto; }
        .npd-v2-heat { width:100%; min-width:580px; border-collapse:separate; border-spacing:5px; }
        .npd-v2-heat th { text-align:left; color:var(--text-muted); font-size:10px; text-transform:uppercase; letter-spacing:.05em; padding:5px 7px; }
        .npd-v2-heat td { padding:9px 8px; border-radius:7px; text-align:center; font-size:10px; font-weight:750; white-space:nowrap; }
        .npd-v2-heat td:first-child { text-align:left; background:#f8fafc; color:var(--text-primary); min-width:130px; }
        .npd-v2-cell-done { background:#dcfce7; color:#166534; }
        .npd-v2-cell-late { background:#fee2e2; color:#991b1b; }
        .npd-v2-cell-active { background:#dbeafe; color:#1d4ed8; }
        .npd-v2-cell-pending { background:#f1f5f9; color:#64748b; }
        .npd-v2-projects { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
        .npd-v2-project { border:1px solid var(--border-subtle); border-radius:12px; padding:13px; background:linear-gradient(145deg,#fff,#fbfcff); transition:transform .2s ease,box-shadow .2s ease; }
        .npd-v2-project:hover { transform:translateY(-2px); box-shadow:var(--shadow-lift); }
        .npd-v2-project-top { display:flex; justify-content:space-between; gap:8px; align-items:flex-start; }
        .npd-v2-project-name { font-size:12px; font-weight:800; color:var(--text-primary); }
        .npd-v2-project-brand { font-size:10px; color:var(--text-muted); margin-top:2px; }
        .npd-v2-project-date { font-size:10px; color:var(--text-secondary); white-space:nowrap; }
        .npd-v2-project-progress { height:7px; background:#edf1f7; border-radius:99px; overflow:hidden; margin:11px 0 7px; }
        .npd-v2-project-progress span { display:block; height:100%; border-radius:99px; background:linear-gradient(90deg,#818cf8,#4f46e5); }
        .npd-v2-project-foot { display:flex; justify-content:space-between; color:var(--text-muted); font-size:10px; gap:8px; }
        .npd-v2-risk { display:inline-flex; padding:3px 7px; border-radius:99px; font-size:9px; font-weight:800; letter-spacing:.04em; white-space:nowrap; }
        .npd-v2-risk.good { background:#dcfce7;color:#166534; }
        .npd-v2-risk.warn { background:#fef3c7;color:#92400e; }
        .npd-v2-risk.bad { background:#fee2e2;color:#991b1b; }
        .npd-v2-risk.neutral { background:#f1f5f9;color:#64748b; }
        .npd-v2-note { color:var(--text-muted); font-size:10px; line-height:1.5; margin-top:10px; }
        @media(max-width:1100px) {
            .npd-v2-metrics { grid-template-columns:repeat(2,minmax(0,1fr)); }
        }
        @media(max-width:720px) {
            .npd-v2-grid { grid-template-columns:1fr; }
            .npd-v2-wide { grid-column:auto; }
            .npd-v2-projects { grid-template-columns:1fr; }
            .npd-v2-bar-row { grid-template-columns:100px 1fr 34px; gap:8px; }
        }
        @media(prefers-reduced-motion:reduce) {
            .npd-v2-fill,.npd-v2-project { transition:none !important; }
        }

        @media(max-width: 1280px) {
            .npd-bento { grid-template-columns: 1fr 1fr; }
            .npd-bento .npd-panel:last-child { grid-column: span 2; }
        }
        @media(max-width: 1100px) {
            .npd-kpis { grid-template-columns: repeat(3, 1fr); }
            .npd-filters { grid-template-columns: repeat(3, 1fr); }
            .npd-hero { flex-direction: column; align-items: flex-start; }
            .npd-hero-left { max-width: 100%; }
            .npd-hero-visual { display: none; }
        }
        @media(max-width: 720px) {
            .npd-kpis { grid-template-columns: repeat(2, 1fr); }
            .npd-bento { grid-template-columns: 1fr; }
            .npd-bento .npd-panel:last-child { grid-column: span 1; }
            .npd-donut-wrap { flex-direction: column; align-items: stretch; }
            .npd-donut-box { margin: 0 auto; }
            .npd-filters { grid-template-columns: 1fr; }
        }
        </style>`;
    }

    function buildUI() {
        root.html(css() + `<div class="npd">
            <div class="npd-hero" id="npd-hero">
                <div class="npd-hero-left">
                    <div class="npd-live-pill"><span class="npd-live-dot"></span> Live Pipeline Telemetry</div>
                    <div class="npd-hero-kicker">INDUSTRY SHOWCASE</div>
                    <div class="npd-hero-title">New Product Development Center</div>
                    <div class="npd-hero-sub" id="npd-hero-sub">Synchronizing brand launches and vendor readiness...</div>
                </div>
                <div class="npd-hero-visual" aria-hidden="true">
                    <div class="npd-hero-visual-fallback"></div>
                    <img src="/files/vehicle_image_1.png" alt="" loading="lazy" onerror="this.style.display='none'">
                    <img src="/files/vehicle_image_2.png" alt="" loading="lazy" onerror="this.style.display='none'">
                    <img src="/files/vehicle_image_3.png" alt="" loading="lazy" onerror="this.style.display='none'">
                </div>
                <div class="npd-hero-metrics" id="npd-hero-metrics"></div>
            </div>

            <div class="npd-kpis" id="npd-kpis"></div>

            <div class="npd-bento">
                <div class="npd-panel">
                    <div class="npd-panel-head">
                        <div class="npd-panel-title">Launch Status Mix</div>
                        <div class="npd-panel-sub npd-num" id="npd-health-total">0 total</div>
                    </div>
                    <div id="npd-health-chart" style="flex:1;display:flex;"></div>
                </div>
                <div class="npd-panel">
                    <div class="npd-panel-head">
                        <div class="npd-panel-title">Stage Readiness Velocity</div>
                        <div class="npd-panel-sub">Active SKU completion</div>
                    </div>
                    <div id="npd-stage-chart" style="flex:1;display:flex;"></div>
                </div>
                <div class="npd-panel">
                    <div class="npd-panel-head">
                        <div class="npd-panel-title">Monthly Launch Cadence</div>
                        <div class="npd-panel-sub">Planned vs. Completed</div>
                    </div>
                    <div id="npd-pulse-chart" style="flex:1;display:flex;"></div>
                </div>
            </div>

            <div class="npd-panel">
                <div class="npd-panel-head">
                    <div>
                        <div class="npd-panel-title">Brand Portfolio Readiness</div>
                        <div class="npd-panel-sub">Click any brand card to filter the control tower</div>
                    </div>
                    <div class="npd-panel-sub" id="npd-brand-count"></div>
                </div>
                <div class="npd-brand-strip" id="npd-brand-strip"></div>
            </div>

            <div class="npd-v2-metrics" id="npd-v2-metrics"></div>

            <div class="npd-v2-grid">
                <div class="npd-panel">
                    <div class="npd-panel-head">
                        <div>
                            <div class="npd-panel-title">Stage Bottleneck Intelligence</div>
                            <div class="npd-panel-sub">Pending work by stage across the filtered portfolio</div>
                        </div>
                        <span class="npd-panel-sub">SKU-level</span>
                    </div>
                    <div class="npd-v2-list" id="npd-v2-bottlenecks"></div>
                    <div class="npd-v2-note">Bars show the number of linked active Items whose stage checkbox is still pending. This is workload visibility, not a supplier performance score.</div>
                </div>

                <div class="npd-panel">
                    <div class="npd-panel-head">
                        <div>
                            <div class="npd-panel-title">Launch Confidence Index</div>
                            <div class="npd-panel-sub">Transparent readiness and schedule indicator</div>
                        </div>
                    </div>
                    <div id="npd-v2-confidence"></div>
                    <div class="npd-v2-note">Calculated from item-stage completion and project schedule status using the existing four stage checkboxes and planned milestone dates. It is an operational indicator, not an AI prediction.</div>
                </div>

                <div class="npd-panel npd-v2-wide">
                    <div class="npd-panel-head">
                        <div>
                            <div class="npd-panel-title">Milestone Risk Heatmap</div>
                            <div class="npd-panel-sub">Project-by-project stage status based on planned dates and completion checkboxes</div>
                        </div>
                        <span class="npd-panel-sub">Select a project in the register for item detail</span>
                    </div>
                    <div class="npd-v2-heat-wrap" id="npd-v2-heatmap"></div>
                </div>

                <div class="npd-panel npd-v2-wide">
                    <div class="npd-panel-head">
                        <div>
                            <div class="npd-panel-title">Upcoming Launch Radar</div>
                            <div class="npd-panel-sub">Nearest launch deadlines in the current filtered portfolio</div>
                        </div>
                        <span class="npd-panel-sub">Sorted by launch date</span>
                    </div>
                    <div class="npd-v2-projects" id="npd-v2-launch-radar"></div>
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
                    <div class="npd-panel-sub npd-num" id="npd-reg-count"></div>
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

            <div class="npd-tooltip" id="npd-tooltip"></div>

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

        const $tt = $('#npd-tooltip');
        root.on('mousemove', '[data-tt]', function (e) {
            const html = $(this).attr('data-tt');
            if (!html) return;
            $tt.html(html).addClass('show').css({
                left: Math.min(e.clientX + 14, window.innerWidth - 220) + 'px',
                top: Math.max(e.clientY - 56, 12) + 'px'
            });
        }).on('mouseleave', '[data-tt]', () => {
            $tt.removeClass('show');
        });

        let searchTimer;
        $('#npd-search').on('input', () => {
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => {
                currentPage = 1;
                applyFilters();
            }, 80);
        });

        $('#npd-brand,#npd-status,#npd-enabled,#npd-month').on('change', () => {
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

        root.on('click', '.npd-kpi[data-status], .npd-donut-seg[data-status], .npd-legend-item[data-status]', function () {
            const st = $(this).attr('data-status');
            const current = $('#npd-status').val();
            $('#npd-status').val(current === st ? '' : st);
            currentPage = 1;
            applyFilters();
        });

        root.on('click', '.npd-brand-card[data-brand]', function () {
            const br = $(this).attr('data-brand');
            const current = $('#npd-brand').val();
            $('#npd-brand').val(current === br ? '' : br);
            currentPage = 1;
            applyFilters();
        });

        root.on('click', '.npd-pulse-col[data-month]', function () {
            const m = $(this).attr('data-month');
            const current = $('#npd-month').val();
            $('#npd-month').val(current === m ? 'ALL' : m);
            currentPage = 1;
            applyFilters();
        });

        root.on('click', '.npd-inspect-btn', function () {
            openDrawer($(this).attr('data-id'));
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
                <div style="display:flex;align-items:center;justify-content:center;padding:16px;background:#f8fafc;border-radius:10px;min-height:320px;">
                    <img src="${esc(src)}" style="max-width:100%;max-height:72vh;object-fit:contain;border-radius:8px;">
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

        requestAnimationFrame(() => {
            $('#npd-backdrop, #npd-drawer').addClass('open');
        });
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

        renderHero();
        renderKPIs(statusFilter);
        renderCharts();
        renderBrandLeaderboard(brand);
        renderAdvancedAnalytics();
        renderMonthly();
        renderRegister();
    }

    function animateNumbers() {
        root.find('[data-count]').each(function () {
            const el = this;
            const target = Number(el.getAttribute('data-count')) || 0;
            const suffix = el.getAttribute('data-suffix') || '';
            const startVal = Number(el.textContent.replace(/[^0-9.-]/g, '')) || 0;
            if (startVal === target) {
                el.textContent = target.toLocaleString('en-IN') + suffix;
                return;
            }
            const duration = 380;
            const startTime = performance.now();

            function step(now) {
                const progress = Math.min((now - startTime) / duration, 1);
                const eased = 1 - Math.pow(1 - progress, 4);
                const current = Math.round(startVal + (target - startVal) * eased);
                el.textContent = current.toLocaleString('en-IN') + suffix;
                if (progress < 1) requestAnimationFrame(step);
            }
            requestAnimationFrame(step);
        });
    }

    function renderHero() {
        let totalChecks = 0;
        let doneChecks = 0;
        let onSchedule = 0;

        rows.forEach(r => {
            const st = getStatus(r).label;
            if (st === 'COMPLETED' || st === 'ON TRACK' || st === 'IN PROGRESS') onSchedule++;
            getItems(r).forEach(it => {
                totalChecks += 4;
                STAGES.forEach(s => { if (itemDone(it, s)) doneChecks++; });
            });
        });

        const readinessScore = totalChecks ? Math.round((doneChecks / totalChecks) * 100) : 0;
        const scheduleHealth = rows.length ? Math.round((onSchedule / rows.length) * 100) : 0;

        $('#npd-hero-sub').text(
            `Monitoring ${rows.length.toLocaleString('en-IN')} active brand launches across 4 critical supply-chain milestones`
        );

        $('#npd-hero-metrics').html(`
            <div class="npd-hero-stat">
                <div class="npd-hero-stat-lbl">Overall SKU Readiness</div>
                <div class="npd-hero-stat-val npd-num" data-count="${readinessScore}" data-suffix="%" style="color:#34d399">${readinessScore}%</div>
            </div>
            <div class="npd-hero-stat">
                <div class="npd-hero-stat-lbl">Schedule Health</div>
                <div class="npd-hero-stat-val npd-num" data-count="${scheduleHealth}" data-suffix="%" style="color:#818cf8">${scheduleHealth}%</div>
            </div>
        `);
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
            { label: 'NPD RECORDS', val: rows.length, sub: 'Filtered launches', color: '#4f46e5', bg: '#eef2ff', icon: '◈', filter: '' },
            { label: 'COMPLETED', val: completed, sub: 'All stages verified', color: '#10b981', bg: '#ecfdf5', icon: '✓', filter: 'COMPLETED' },
            { label: 'OVERDUE', val: overdue, sub: 'Past milestone date', color: '#ef4444', bg: '#fef2f2', icon: '!', filter: 'OVERDUE' },
            { label: 'IN PROGRESS', val: progress, sub: 'Active execution', color: '#3b82f6', bg: '#eff6ff', icon: '↻', filter: 'IN PROGRESS' },
            { label: 'AT RISK', val: risk, sub: 'Due within 7 days', color: '#f59e0b', bg: '#fffbeb', icon: '⚡', filter: 'AT RISK' },
            { label: 'PENDING ITEMS', val: itemPending, sub: `Out of ${itemTotal.toLocaleString('en-IN')} active SKUs`, color: '#e11d48', bg: '#fff1f2', icon: '◫', filter: '' }
        ];

        $('#npd-kpis').html(cards.map(c => `
            <div class="npd-kpi ${c.filter && activeStatus === c.filter ? 'active-filter' : ''}"
                 style="--kpi-color:${c.color};--kpi-bg:${c.bg}"
                 ${c.filter ? `data-status="${c.filter}" title="Click to filter by ${c.label}"` : ''}>
                <div class="npd-kpi-top">
                    <label>${c.label}</label>
                    <span class="npd-kpi-icon">${c.icon}</span>
                </div>
                <strong class="npd-num" data-count="${c.val}">${c.val.toLocaleString('en-IN')}</strong>
                <small>${c.sub}</small>
            </div>
        `).join(''));

        animateNumbers();
    }

    function renderCharts() {
        const total = rows.length;
        $('#npd-health-total').text(`${total.toLocaleString('en-IN')} records`);

        if (!total) {
            $('#npd-health-chart').html('<div class="npd-empty" style="width:100%">No matching records</div>');
            $('#npd-stage-chart').html('<div class="npd-empty" style="width:100%">No stage data</div>');
            $('#npd-pulse-chart').html('<div class="npd-empty" style="width:100%">No timeline data</div>');
            return;
        }

        // 1. High-DPI Interactive Donut Chart
        const statusDefs = [
            { key: 'COMPLETED', label: 'Completed', color: '#10b981' },
            { key: 'ON TRACK', label: 'On Track', color: '#0ea5e9' },
            { key: 'IN PROGRESS', label: 'In Progress', color: '#3b82f6' },
            { key: 'AT RISK', label: 'At Risk', color: '#f59e0b' },
            { key: 'DUE TODAY', label: 'Due Today', color: '#f97316' },
            { key: 'OVERDUE', label: 'Overdue', color: '#ef4444' },
            { key: 'PLAN INCOMPLETE', label: 'Incomplete', color: '#94a3b8' }
        ];

        const counts = {};
        rows.forEach(r => {
            const lbl = getStatus(r).label;
            counts[lbl] = (counts[lbl] || 0) + 1;
        });

        const activeStatuses = statusDefs.filter(s => counts[s.key] > 0);
        const radius = 60;
        const circumference = 2 * Math.PI * radius;
        const gap = activeStatuses.length > 1 ? 4.5 : 0;
        let offset = 0;

        const segmentsHtml = activeStatuses.map(s => {
            const fraction = counts[s.key] / total;
            const dash = Math.max(0, fraction * circumference - gap);
            const tt = esc(`<div class='npd-tt-title'>${s.label}</div><div class='npd-tt-row'><span>Launches</span><span class='npd-tt-val'>${counts[s.key]} (${(fraction * 100).toFixed(1)}%)</span></div>`);
            const seg = `<circle class="npd-donut-seg" cx="78" cy="78" r="${radius}"
                stroke="${s.color}"
                stroke-dasharray="${dash} ${circumference}"
                stroke-dashoffset="${-offset}"
                data-status="${s.key}"
                data-tt="${tt}"></circle>`;
            offset += fraction * circumference;
            return seg;
        }).join('');

        const completedPct = Math.round(((counts['COMPLETED'] || 0) / total) * 100);

        const legendHtml = activeStatuses.map(s => {
            const cnt = counts[s.key];
            const pct = Math.round((cnt / total) * 100);
            return `
                <div class="npd-legend-item" data-status="${s.key}">
                    <div class="npd-legend-left">
                        <span class="npd-dot" style="background:${s.color}"></span>
                        <span>${s.label}</span>
                    </div>
                    <div class="npd-num">
                        <span class="npd-legend-val">${cnt.toLocaleString('en-IN')}</span>
                        <span class="npd-legend-pct">${pct}%</span>
                    </div>
                </div>
            `;
        }).join('');

        $('#npd-health-chart').html(`
            <div class="npd-donut-wrap">
                <div class="npd-donut-box">
                    <svg class="npd-donut-svg" viewBox="0 0 156 156">
                        <circle cx="78" cy="78" r="${radius}" fill="none" stroke="#f1f5f9" stroke-width="15"/>
                        ${segmentsHtml}
                    </svg>
                    <div class="npd-donut-center">
                        <strong class="npd-num">${completedPct}%</strong>
                        <span>Done</span>
                    </div>
                </div>
                <div class="npd-donut-legend">${legendHtml}</div>
            </div>
        `);

        // 2. Stage Velocity Capsule Bars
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
            const tt = esc(`<div class='npd-tt-title'>${st.label}</div><div class='npd-tt-row'><span>Completed</span><span class='npd-tt-val'>${doneCount} SKUs</span></div><div class='npd-tt-row'><span>Pending</span><span class='npd-tt-val'>${pendCount} SKUs</span></div>`);

            return `
                <div class="npd-sbar-row" data-tt="${tt}">
                    <div class="npd-sbar-meta">
                        <span class="npd-sbar-label">
                            <span class="npd-dot" style="background:${st.color}"></span>
                            ${st.label}
                        </span>
                        <span class="npd-sbar-nums npd-num">
                            <b style="color:var(--text-primary)">${doneCount.toLocaleString('en-IN')}</b>/${totalItems.toLocaleString('en-IN')}
                            <span style="color:var(--text-muted);margin-left:4px">(${pct}%)</span>
                        </span>
                    </div>
                    <div class="npd-sbar-track">
                        <div class="npd-sbar-fill" style="width:${pct}%;background:${st.grad}"></div>
                    </div>
                </div>
            `;
        }).join('');

        $('#npd-stage-chart').html(`<div class="npd-stage-bars">${stageHtml}</div>`);

        // 3. Monthly Launch Cadence Area Spline + Gradient Columns
        const mMap = {};
        rows.forEach(r => {
            const p = makePlan(r);
            if (!p.valid) return;
            const k = monthKey(p.deadline);
            if (!mMap[k]) mMap[k] = { key: k, total: 0, completed: 0 };
            mMap[k].total++;
            if (getStatus(r).label === 'COMPLETED') mMap[k].completed++;
        });

        const series = Object.values(mMap).sort((a, b) => a.key.localeCompare(b.key)).slice(-8);

        if (!series.length) {
            $('#npd-pulse-chart').html('<div class="npd-empty" style="width:100%">No valid completion dates</div>');
            return;
        }

        const W = 430, H = 172, padX = 26, padTop = 20, padBot = 26;
        const plotH = H - padTop - padBot;
        const maxVal = Math.max(...series.map(s => s.total), 1);
        const stepX = series.length > 1 ? (W - padX * 2) / (series.length - 1) : 0;
        const barW = Math.min(28, series.length > 1 ? stepX * 0.54 : 30);

        const pts = series.map((s, idx) => {
            const cx = series.length === 1 ? W / 2 : padX + idx * stepX;
            const totalH = (s.total / maxVal) * plotH;
            const compH = (s.completed / maxVal) * plotH;
            return {
                ...s,
                cx,
                barY: padTop + plotH - totalH,
                barH: Math.max(totalH, 4),
                lineY: padTop + plotH - compH,
                shortMonth: monthLabel(s.key).split(' ')[0]
            };
        });

        let splinePath = '';
        let areaPath = '';
        if (pts.length > 1) {
            splinePath = `M ${pts[0].cx} ${pts[0].lineY}`;
            for (let i = 0; i < pts.length - 1; i++) {
                const p0 = pts[i];
                const p1 = pts[i + 1];
                const midX = (p0.cx + p1.cx) / 2;
                splinePath += ` C ${midX} ${p0.lineY}, ${midX} ${p1.lineY}, ${p1.cx} ${p1.lineY}`;
            }
            areaPath = `${splinePath} L ${pts[pts.length - 1].cx} ${padTop + plotH} L ${pts[0].cx} ${padTop + plotH} Z`;
        }

        const gridLines = [0, 0.5, 1].map(f => {
            const y = padTop + plotH * (1 - f);
            return `<line x1="6" y1="${y}" x2="${W - 6}" y2="${y}" stroke="#f1f5f9" stroke-width="1" />`;
        }).join('');

        $('#npd-pulse-chart').html(`
            <div class="npd-pulse-wrap">
                <svg class="npd-pulse-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
                    <defs>
                        <linearGradient id="npdBarGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stop-color="#6366f1" stop-opacity="0.32"/>
                            <stop offset="100%" stop-color="#6366f1" stop-opacity="0.06"/>
                        </linearGradient>
                        <linearGradient id="npdAreaGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stop-color="#10b981" stop-opacity="0.26"/>
                            <stop offset="100%" stop-color="#10b981" stop-opacity="0.0"/>
                        </linearGradient>
                    </defs>
                    ${gridLines}
                    ${areaPath ? `<path d="${areaPath}" fill="url(#npdAreaGrad)"/>` : ''}
                    ${pts.map(p => {
                        const tt = esc(`<div class='npd-tt-title'>${monthLabel(p.key)}</div><div class='npd-tt-row'><span>Planned</span><span class='npd-tt-val'>${p.total}</span></div><div class='npd-tt-row'><span>Completed</span><span class='npd-tt-val' style='color:#34d399'>${p.completed}</span></div>`);
                        return `
                        <g class="npd-pulse-col" data-month="${p.key}" data-tt="${tt}">
                            <rect class="npd-bar-rect" x="${p.cx - barW / 2}" y="${p.barY}" width="${barW}" height="${p.barH}" rx="6" fill="url(#npdBarGrad)" stroke="#6366f1" stroke-opacity="0.4" stroke-width="1"/>
                            <text x="${p.cx}" y="${H - 7}" text-anchor="middle" fill="#64748b" font-size="10.5" font-weight="650">${p.shortMonth}</text>
                            <text x="${p.cx}" y="${p.barY - 6}" text-anchor="middle" fill="#334155" font-size="10" font-weight="750">${p.total}</text>
                        </g>`;
                    }).join('')}
                    ${splinePath ? `<path d="${splinePath}" fill="none" stroke="#10b981" stroke-width="2.6" stroke-linecap="round"/>` : ''}
                    ${pts.map(p => `
                        <circle cx="${p.cx}" cy="${p.lineY}" r="4" fill="#ffffff" stroke="#10b981" stroke-width="2.4"/>
                    `).join('')}
                </svg>
                <div class="npd-pulse-foot">
                    <div class="npd-pulse-keys">
                        <span class="npd-pulse-key"><span class="npd-dot" style="background:#6366f1"></span>Planned Launches</span>
                        <span class="npd-pulse-key"><span class="npd-dot" style="background:#10b981"></span>Completed</span>
                    </div>
                    <span>Click column to filter</span>
                </div>
            </div>
        `);
    }


    function renderAdvancedAnalytics() {
        const totalItems = rows.reduce((sum, r) => sum + getItems(r).length, 0);
        const totalChecks = totalItems * STAGES.length;
        let doneChecks = 0;
        let completedProjects = 0;
        let overdueProjects = 0;
        let atRiskProjects = 0;
        let projectsWithPlan = 0;

        rows.forEach(r => {
            const status = getStatus(r).label;
            if (status === 'COMPLETED') completedProjects++;
            if (status === 'OVERDUE') overdueProjects++;
            if (status === 'AT RISK' || status === 'DUE TODAY') atRiskProjects++;
            if (makePlan(r).valid) projectsWithPlan++;
            getItems(r).forEach(it => {
                STAGES.forEach(st => { if (itemDone(it, st)) doneChecks++; });
            });
        });

        const readiness = totalChecks ? Math.round((doneChecks / totalChecks) * 100) : 0;
        const scheduleHealth = rows.length
            ? Math.round(((rows.length - overdueProjects - atRiskProjects) / rows.length) * 100)
            : 0;
        const confidence = Math.max(0, Math.min(100, Math.round(readiness * 0.65 + scheduleHealth * 0.35)));
        const pendingChecks = Math.max(0, totalChecks - doneChecks);

        const metricCards = [
            { label: 'Portfolio Readiness', value: readiness, suffix: '%', note: `${doneChecks.toLocaleString('en-IN')} of ${totalChecks.toLocaleString('en-IN')} checks complete` },
            { label: 'Launch Confidence', value: confidence, suffix: '%', note: '65% readiness + 35% schedule health' },
            { label: 'Pending Stage Checks', value: pendingChecks, suffix: '', note: `${totalItems.toLocaleString('en-IN')} linked active Items` },
            { label: 'Projects With a Valid Plan', value: projectsWithPlan, suffix: '', note: `Out of ${rows.length.toLocaleString('en-IN')} filtered launches` }
        ];

        $('#npd-v2-metrics').html(metricCards.map(m => `
            <div class="npd-v2-metric">
                <div class="npd-v2-metric-label">${m.label}</div>
                <div class="npd-v2-metric-value npd-num" data-count="${m.value}" data-suffix="${m.suffix}">${m.value.toLocaleString('en-IN')}${m.suffix}</div>
                <div class="npd-v2-metric-note">${m.note}</div>
            </div>
        `).join(''));

        // Stage bottlenecks: count pending item-stage checks using existing checkbox fields.
        const stageStats = STAGES.map(st => {
            let done = 0;
            let pending = 0;
            rows.forEach(r => getItems(r).forEach(it => {
                if (itemDone(it, st)) done++;
                else pending++;
            }));
            return { ...st, done, pending, total: done + pending };
        });
        const maxPending = Math.max(1, ...stageStats.map(s => s.pending));

        $('#npd-v2-bottlenecks').html(totalItems
            ? stageStats.map(st => {
                const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
                const width = Math.round((st.pending / maxPending) * 100);
                return `
                    <div class="npd-v2-bar-row">
                        <div class="npd-v2-bar-label">${esc(st.short)}</div>
                        <div class="npd-v2-track" title="${st.pending} pending of ${st.total}">
                            <div class="npd-v2-fill" style="width:${width}%;background:${st.grad}"></div>
                        </div>
                        <div class="npd-v2-bar-value npd-num">${st.pending}</div>
                    </div>
                    <div style="font-size:10px;color:var(--text-muted);margin:-7px 0 1px 0;padding-left:2px">${st.done} complete · ${pct}% ready</div>
                `;
            }).join('')
            : '<div class="npd-empty">No linked active Items in this selection.</div>');

        // Confidence ring. Score is deliberately transparent and reproducible.
        const ringColor = confidence >= 80 ? '#10b981' : confidence >= 60 ? '#f59e0b' : '#ef4444';
        $('#npd-v2-confidence').html(`
            <div style="display:flex;align-items:center;gap:18px;min-height:132px">
                <div style="width:124px;height:124px;flex:0 0 124px;position:relative">
                    <svg viewBox="0 0 124 124" width="124" height="124" style="transform:rotate(-90deg)">
                        <circle cx="62" cy="62" r="51" fill="none" stroke="#edf1f7" stroke-width="11"/>
                        <circle cx="62" cy="62" r="51" fill="none" stroke="${ringColor}" stroke-width="11"
                            stroke-linecap="round" stroke-dasharray="${2 * Math.PI * 51}"
                            stroke-dashoffset="${2 * Math.PI * 51 * (1 - confidence / 100)}"
                            style="transition:stroke-dashoffset .9s cubic-bezier(.16,1,.3,1)"/>
                    </svg>
                    <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column">
                        <strong class="npd-num" style="font-size:27px;letter-spacing:-.04em">${confidence}%</strong>
                        <span style="font-size:9px;color:var(--text-muted);font-weight:800;letter-spacing:.06em">INDEX</span>
                    </div>
                </div>
                <div style="min-width:0">
                    <div style="font-size:14px;font-weight:800;color:var(--text-primary)">${confidence >= 80 ? 'Healthy portfolio' : confidence >= 60 ? 'Needs attention' : 'Intervention required'}</div>
                    <div style="font-size:11px;color:var(--text-secondary);margin-top:5px">${overdueProjects} overdue · ${atRiskProjects} at risk / due today</div>
                    <div style="font-size:11px;color:var(--text-secondary);margin-top:4px">${completedProjects} completed launches</div>
                </div>
            </div>
        `);

        // Milestone heatmap: done, overdue pending, currently in planned window, or upcoming.
        const heatRows = rows.slice().sort((a, b) => {
            const da = d(a.custom_completion_date), db = d(b.custom_completion_date);
            return (da ? da.getTime() : Infinity) - (db ? db.getTime() : Infinity);
        }).slice(0, 12);

        if (!heatRows.length) {
            $('#npd-v2-heatmap').html('<div class="npd-empty">No projects match the current filters.</div>');
        } else {
            const todayDate = today();
            const cells = heatRows.map(r => {
                const plan = makePlan(r);
                const status = getStatus(r);
                const label = esc(r.sub_brand_name || r.name);
                const stageCells = STAGES.map(st => {
                    const done = stageDone(r, st);
                    const stagePlan = plan.valid ? plan.stages.find(x => x.key === st.key) : null;
                    let cls = 'npd-v2-cell-pending', text = 'Pending', tip = 'No completed item checkboxes';
                    if (done) {
                        cls = 'npd-v2-cell-done'; text = 'Done'; tip = 'All linked active Items complete this stage';
                    } else if (stagePlan && stagePlan.end < todayDate) {
                        cls = 'npd-v2-cell-late'; text = 'Late'; tip = `Planned end ${fmt(stagePlan.end)}; stage is not complete`;
                    } else if (stagePlan && todayDate >= stagePlan.start && todayDate <= stagePlan.end) {
                        cls = 'npd-v2-cell-active'; text = 'Active'; tip = `Current planned window ${fmt(stagePlan.start)} – ${fmt(stagePlan.end)}`;
                    } else if (!plan.valid) {
                        tip = 'Plan incomplete: verify launch date and all four stage durations';
                    } else if (stagePlan) {
                        tip = `Upcoming window ${fmt(stagePlan.start)} – ${fmt(stagePlan.end)}`;
                    }
                    return `<td class="${cls}" title="${esc(tip)}">${text}</td>`;
                }).join('');
                return `<tr><td title="${esc(r.main_brand || '')}">${label}</td>${stageCells}<td><span class="npd-v2-risk ${status.label === 'OVERDUE' ? 'bad' : (status.label === 'AT RISK' || status.label === 'DUE TODAY') ? 'warn' : status.label === 'COMPLETED' ? 'good' : 'neutral'}">${esc(status.label)}</span></td></tr>`;
            }).join('');

            $('#npd-v2-heatmap').html(`
                <table class="npd-v2-heat">
                    <thead><tr><th>Project</th>${STAGES.map(st => `<th>${esc(st.short)}</th>`).join('')}<th>Overall</th></tr></thead>
                    <tbody>${cells}</tbody>
                </table>
            `);
        }

        // Upcoming Launch Radar uses the existing target launch date and current progress.
        const upcoming = rows.filter(r => d(r.custom_completion_date))
            .slice()
            .sort((a, b) => d(a.custom_completion_date) - d(b.custom_completion_date))
            .slice(0, 6);

        if (!upcoming.length) {
            $('#npd-v2-launch-radar').html('<div class="npd-empty" style="grid-column:1/-1">No launch dates available for the selected records.</div>');
        } else {
            const todayMs = today().getTime();
            $('#npd-v2-launch-radar').html(upcoming.map(r => {
                const deadline = d(r.custom_completion_date);
                const days = Math.round((deadline.getTime() - todayMs) / 86400000);
                const status = getStatus(r);
                const pct = getProgress(r);
                const countdown = days < 0 ? `${Math.abs(days)} days past` : days === 0 ? 'Due today' : `${days} days left`;
                const tone = status.label === 'OVERDUE' ? 'bad' : (status.label === 'AT RISK' || status.label === 'DUE TODAY') ? 'warn' : status.label === 'COMPLETED' ? 'good' : 'neutral';
                return `
                    <div class="npd-v2-project">
                        <div class="npd-v2-project-top">
                            <div style="min-width:0">
                                <div class="npd-v2-project-name">${esc(r.sub_brand_name || r.name)}</div>
                                <div class="npd-v2-project-brand">${esc(r.main_brand || 'Unassigned')}</div>
                            </div>
                            <span class="npd-v2-risk ${tone}">${esc(status.label)}</span>
                        </div>
                        <div class="npd-v2-project-progress"><span style="width:${pct}%"></span></div>
                        <div class="npd-v2-project-foot">
                            <span>${pct}% item-stage readiness</span>
                            <span>${esc(countdown)} · ${fmt(deadline)}</span>
                        </div>
                    </div>
                `;
            }).join(''));
        }

        animateNumbers();
    }

    function renderBrandLeaderboard(selectedBrand) {
        const enabledMode = $('#npd-enabled').val() || 'enabled';
        const pool = brands.filter(r => {
            if (enabledMode === 'enabled' && !n(r.enabled)) return false;
            if (enabledMode === 'disabled' && n(r.enabled)) return false;
            return true;
        });

        const map = {};
        pool.forEach(r => {
            const b = r.main_brand || 'Unassigned';
            if (!map[b]) map[b] = { name: b, launches: 0, totalChecks: 0, doneChecks: 0, overdue: 0 };
            map[b].launches++;
            if (getStatus(r).label === 'OVERDUE') map[b].overdue++;
            getItems(r).forEach(it => {
                map[b].totalChecks += 4;
                STAGES.forEach(s => { if (itemDone(it, s)) map[b].doneChecks++; });
            });
        });

        const list = Object.values(map)
            .sort((a, b) => b.launches - a.launches)
            .slice(0, 6);

        $('#npd-brand-count').text(`Top ${list.length} active portfolios`);

        if (!list.length) {
            $('#npd-brand-strip').html('<div class="npd-empty" style="grid-column:1/-1">No brand data available</div>');
            return;
        }

        $('#npd-brand-strip').html(list.map(b => {
            const pct = b.totalChecks ? Math.round((b.doneChecks / b.totalChecks) * 100) : 0;
            return `
                <div class="npd-brand-card ${selectedBrand === b.name ? 'active' : ''}" data-brand="${esc(b.name)}">
                    <div class="npd-bcard-top">
                        <span class="npd-bcard-name">${esc(b.name)}</span>
                        <span class="npd-bcard-pct npd-num">${pct}%</span>
                    </div>
                    <div class="npd-bcard-bar"><div class="npd-bcard-fill" style="width:${pct}%"></div></div>
                    <div class="npd-bcard-sub npd-num">
                        <span>${b.launches} Launches</span>
                        <span style="color:${b.overdue ? '#dc2626' : '#059669'};font-weight:650">
                            ${b.overdue ? `${b.overdue} Overdue` : 'On Schedule'}
                        </span>
                    </div>
                </div>
            `;
        }).join(''));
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
                    <tr class="npd-num">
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
                    <td class="npd-num">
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
                    <td class="npd-num" style="white-space:nowrap;font-weight:600">${fmt(d(r.custom_completion_date))}</td>
                    <td><span class="npd-badge ${s.cls}">${s.label}</span></td>
                    <td class="npd-num">
                        <div class="npd-progress-wrap">
                            <div class="npd-progress"><span style="width:${pct}%"></span></div>
                            <span style="font-size:11.5px;font-weight:700">${pct}%</span>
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
                    <td class="npd-num">${s.late ? `<span style="color:#dc2626;font-weight:750">${s.late}d</span>` : '<span class="npd-muted">—</span>'}</td>
                </tr>
            `;
        }).join(''));

        $('#npd-pagination').html(`
            <div class="npd-num">Page <b>${currentPage}</b> of <b>${totalPages}</b></div>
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
