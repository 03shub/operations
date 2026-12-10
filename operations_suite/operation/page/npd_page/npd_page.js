
frappe.pages['npd-page'].on_page_load = function (wrapper) {
    const page = frappe.ui.make_app_page({
        parent: wrapper,
        title: 'NPD Launch Control',
        single_column: true
    });

    const root = $(page.body);

    const STAGES = [
        { key: 'bom', label: 'BOM Creation', field: 'custom_bom_creation_check', days: 'bom_creation' },
        { key: 'po', label: 'PO Placement', field: 'custom_po_placement_check', days: 'po_placement' },
        { key: 'material', label: 'Material Ready by Vendors', field: 'custom_material_ready_by_vendors_check', days: 'material_ready_by_vendors' },
        { key: 'production', label: 'Production', field: 'custom_production_check', days: 'production' }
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

    const esc = v => $('<div>').text(v == null ? '' : String(v)).html();
    const n = v => Number(v) || 0;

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
        ? `${String(x.getDate()).padStart(2, '0')}-${String(x.getMonth() + 1).padStart(2, '0')}-${x.getFullYear()}`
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
            .toLocaleString('en-IN', { month: 'long', year: 'numeric' });
    };

    const today = () => d(new Date());

    function getItems(row) {
        return itemMap[row.name] || [];
    }

    function itemDone(item, stage) {
        return n(item[stage.field]) === 1;
    }

    // A stage is complete only when every linked active Item is complete.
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
        return Math.round(
            STAGES.filter(s => stageDone(row, s)).length / 4 * 100
        );
    }

    function getStatus(row) {
        const p = makePlan(row);

        if (!p.valid) {
            return { label: 'PLAN INCOMPLETE', cls: 'muted', late: 0 };
        }

        if (p.stages.every(s => s.done)) {
            return { label: 'COMPLETED', cls: 'good', late: 0 };
        }

        const now = today();
        let late = 0;

        p.stages.forEach(s => {
            if (!s.done && s.end < now) {
                late = Math.max(
                    late,
                    Math.round((now - s.end) / 86400000)
                );
            }
        });

        if (late) {
            return { label: 'OVERDUE', cls: 'bad', late };
        }

        if (iso(p.deadline) === iso(now)) {
            return { label: 'DUE TODAY', cls: 'warn', late: 0 };
        }

        if (
            p.stages.some(s => s.done) ||
            p.stages.some(s => !s.done && now >= s.start && now <= s.end)
        ) {
            return { label: 'IN PROGRESS', cls: 'info', late: 0 };
        }

        const left = Math.round((p.deadline - now) / 86400000);

        if (left >= 0 && left <= 7) {
            return { label: 'AT RISK', cls: 'warn', late: 0 };
        }

        return { label: 'ON TRACK', cls: 'good', late: 0 };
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
                    order_by: doctype === 'Item'
                        ? 'item_name asc'
                        : 'modified desc'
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

            if (!itemMap[it.custom_brand_child]) {
                itemMap[it.custom_brand_child] = [];
            }

            itemMap[it.custom_brand_child].push(it);
        });
    }

    function css() {
        return `<style>
        .npd{font-family:Inter,Arial,sans-serif;color:#172033}
        .npd *{box-sizing:border-box}
        .npd-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin:4px 0 18px}
        .npd-title{font-size:25px;font-weight:850;letter-spacing:-.5px}
        .npd-sub{color:#778397;font-size:12px;margin-top:4px}
        .npd-actions{display:flex;gap:8px;flex-wrap:wrap}
        .npd-btn{border:1px solid #dbe2ec;background:#fff;border-radius:8px;padding:9px 13px;font-size:11px;font-weight:750;cursor:pointer}
        .npd-btn.primary{background:#253b80;color:white;border-color:#253b80}
        .npd-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;margin-bottom:14px}
        .npd-kpi,.npd-panel{background:#fff;border:1px solid #e6ebf2;border-radius:12px;box-shadow:0 2px 8px #17203308}
        .npd-kpi{padding:14px;min-height:92px}
        .npd-kpi label{display:block;color:#778397;font-size:10px;font-weight:800}
        .npd-kpi strong{display:block;font-size:26px;margin-top:8px}
        .npd-kpi small{font-size:10px;color:#8993a3}
        .npd-filters{display:grid;grid-template-columns:2fr repeat(4,1fr);gap:10px;padding:13px;margin-bottom:14px}
        .npd-filter label{display:block;font-size:10px;font-weight:800;color:#778397;margin-bottom:5px}
        .npd-filter input,.npd-filter select{width:100%;height:36px;border:1px solid #dce3ed;border-radius:7px;padding:0 9px;font-size:11px;background:#fff}
        .npd-panel{padding:15px;margin-bottom:14px}
        .npd-panel-title{font-size:15px;font-weight:850;margin-bottom:4px}
        .npd-panel-sub{font-size:11px;color:#8993a3;margin-bottom:12px}
        .npd-table-wrap{overflow:auto}
        .npd-table{width:100%;border-collapse:collapse;min-width:1050px}
        .npd-table th{background:#f5f7fb;color:#657187;font-size:10px;text-transform:uppercase;padding:11px 9px;text-align:left;white-space:nowrap}
        .npd-table td{border-bottom:1px solid #edf0f5;padding:10px 9px;font-size:11px;vertical-align:top}
        .npd-table tr:hover td{background:#fafcff}
        .npd-name{font-weight:800;color:#253b80}
        .npd-muted{font-size:10px;color:#8993a3;margin-top:4px}
        .npd-badge{display:inline-block;border-radius:20px;padding:5px 8px;font-size:9px;font-weight:850;white-space:nowrap}
        .npd-badge.good{background:#dcfce7;color:#166534}
        .npd-badge.bad{background:#fee2e2;color:#b91c1c}
        .npd-badge.warn{background:#fef3c7;color:#92400e}
        .npd-badge.info{background:#dbeafe;color:#1d4ed8}
        .npd-badge.muted{background:#f1f5f9;color:#475569}
        .npd-progress{height:6px;width:76px;background:#e9edf4;border-radius:9px;margin-top:5px;overflow:hidden}
        .npd-progress span{display:block;height:100%;background:#15945a}
        .npd-stage{display:inline-block;padding:5px 7px;border-radius:6px;font-size:9px;font-weight:800}
        .npd-stage.done{background:#dcfce7;color:#166534}
        .npd-stage.pending{background:#fff1f2;color:#be123c}
        .npd-items{min-width:270px;max-width:520px}
        .npd-items summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:7px;flex-wrap:wrap;background:#f7f9fd;border:1px solid #dfe6f1;border-radius:8px;padding:9px;font-weight:800;color:#253b80;min-width:250px}
        .npd-items[open] summary{background:#edf3ff;border-color:#b9c9ef}
        .npd-items summary::-webkit-details-marker{display:none}
        .npd-count{font-size:9px;padding:4px 7px;border-radius:15px;background:#dcfce7;color:#166534}
        .npd-count.pending{background:#fff1f2;color:#be123c}
        .npd-item-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px;padding:12px 0}
        .npd-item-card{display:flex;gap:12px;padding:12px;border:1px solid #e4eaf2;border-left:4px solid #d88919;border-radius:12px;min-width:0;background:#fff;box-shadow:0 3px 12px #17203308;transition:box-shadow .2s,transform .2s}
        .npd-item-card:hover{box-shadow:0 8px 22px #17203312;transform:translateY(-1px)}
        .npd-item-card.complete{border-left-color:#15945a}
        .npd-photo{width:104px;min-width:104px;height:116px;border-radius:10px;background:linear-gradient(145deg,#f1f5ff,#eef7f4);display:flex;align-items:center;justify-content:center;overflow:hidden;color:#94a3b8;font-size:30px;border:1px solid #e5eaf2}
        .npd-photo img{width:100%;height:100%;object-fit:contain;padding:7px;transition:transform .2s}
        .npd-item-card:hover .npd-photo img{transform:scale(1.06)}
        .npd-item-info{min-width:0;flex:1}
        .npd-item-name{font-size:11px;font-weight:850;color:#253b80;overflow-wrap:anywhere}
        .npd-item-code{font-size:9px;color:#8993a3;margin-top:3px}
        .npd-checks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;margin-top:7px}
        .npd-check{padding:5px;border-radius:5px;font-size:9px;background:#f0fdf4;color:#166534}
        .npd-check.no{background:#fff7ed;color:#c2410c}
        .npd-check b{display:block;margin-top:2px}
        .npd-pending{font-size:9px;font-weight:800;color:#be123c;margin-top:7px;overflow-wrap:anywhere}
        .npd-pending.none{color:#15803d}
        .npd-empty{text-align:center;padding:25px!important;color:#8993a3}
        .npd-footer{font-size:10px;color:#8993a3;padding:5px 0 14px}
        @media(max-width:1100px){.npd-kpis{grid-template-columns:repeat(3,1fr)}.npd-filters{grid-template-columns:repeat(3,1fr)}}
        @media(max-width:760px){.npd-item-grid{grid-template-columns:1fr}.npd-kpis{grid-template-columns:repeat(2,1fr)}.npd-filters{grid-template-columns:1fr 1fr}}
        @media(max-width:480px){.npd-filters{grid-template-columns:1fr}.npd-item-card{flex-direction:column}.npd-photo{width:100%;height:140px}}
        </style>`;
    }

    function buildUI() {
        root.html(css() + `<div class="npd">
            <div class="npd-head">
                <div>
                    <div class="npd-title">🚀 NPD Launch Control Tower</div>
                    <div class="npd-sub">Launch planning · Item-wise completion · Pending action tracking</div>
                </div>
                <div class="npd-actions">
                    <button class="npd-btn" id="npd-export-items">Export Item Detail</button>
                    <button class="npd-btn" id="npd-export-month">Export Monthly Summary</button>
                    <button class="npd-btn primary" id="npd-refresh">↻ Refresh</button>
                </div>
            </div>

            <div class="npd-kpis" id="npd-kpis"></div>

            <div class="npd-panel npd-filters">
                <div class="npd-filter">
                    <label>Search brand, sub-brand or item</label>
                    <input id="npd-search" placeholder="Search...">
                </div>
                <div class="npd-filter">
                    <label>Main Brand</label>
                    <select id="npd-brand"><option value="">All Brands</option></select>
                </div>
                <div class="npd-filter">
                    <label>Status</label>
                    <select id="npd-status">
                        <option value="">All Statuses</option>
                        <option>COMPLETED</option>
                        <option>OVERDUE</option>
                        <option>DUE TODAY</option>
                        <option>IN PROGRESS</option>
                        <option>AT RISK</option>
                        <option>PLAN INCOMPLETE</option>
                        <option>ON TRACK</option>
                    </select>
                </div>
                <div class="npd-filter">
                    <label>Record Type</label>
                    <select id="npd-enabled">
                        <option value="enabled">Enabled</option>
                        <option value="all">All</option>
                        <option value="disabled">Disabled</option>
                    </select>
                </div>
                <div class="npd-filter">
                    <label>Month</label>
                    <select id="npd-month"><option value="ALL">All Months</option></select>
                </div>
            </div>

            <div class="npd-panel">
                <div class="npd-panel-title">📊 Monthly Launch Summary</div>
                <div class="npd-panel-sub">Launch count and stage milestones by month</div>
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

            <div class="npd-panel">
                <div class="npd-panel-title">📋 NPD Register & Item-wise Pending Actions</div>
                <div class="npd-panel-sub">Expand an Item group to see images, stage status and exact pending activities.</div>
                <div class="npd-table-wrap">
                    <table class="npd-table">
                        <thead>
                            <tr>
                                <th>Sub-brand</th><th>Main Brand</th><th>Launch Date</th>
                                <th>Status</th><th>Progress</th><th>BOM</th><th>PO</th>
                                <th>Material</th><th>Production</th>
                                <th>Items / Pending Actions</th><th>Days Late</th>
                            </tr>
                        </thead>
                        <tbody id="npd-register"></tbody>
                    </table>
                </div>
            </div>

            <div class="npd-footer" id="npd-footer">Waiting for data...</div>
        </div>`);

        $('#npd-refresh').on('click', loadData);
        $('#npd-export-items').on('click', exportItems);
        $('#npd-export-month').on('click', exportMonths);

        $('#npd-search,#npd-brand,#npd-status,#npd-enabled,#npd-month')
            .on('input change', applyFilters);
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

        renderKPIs();
        renderMonthly();
        renderRegister();
    }

    function renderKPIs() {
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
            ['NPD RECORDS', rows.length, 'Current filtered records'],
            ['COMPLETED', completed, 'Every linked Item complete'],
            ['OVERDUE', overdue, 'Past planned milestone'],
            ['IN PROGRESS', progress, 'Work underway'],
            ['AT RISK', risk, 'Deadline within 7 days'],
            ['ITEMS WITH PENDING', itemPending, `Of ${itemTotal} active Items`]
        ];

        $('#npd-kpis').html(cards.map(c => `
            <div class="npd-kpi">
                <label>${c[0]}</label>
                <strong>${c[1]}</strong>
                <small>${c[2]}</small>
            </div>
        `).join(''));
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

        if (k !== 'ALL') {
            data = data.filter(x => x.key === k);
        }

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
                : '<tr><td colspan="10" class="npd-empty">No monthly data</td></tr>'
        );
    }

    function renderItemDetails(row) {
        const a = getItems(row);

        if (!a.length) {
            return '<span class="npd-muted">No active linked Items</span>';
        }

        const done = a.filter(i => STAGES.every(s => itemDone(i, s))).length;

        return `
            <details class="npd-items">
                <summary>
                    ▸ View ${a.length} Items
                    <span class="npd-count">${done} Complete</span>
                    <span class="npd-count pending">${a.length - done} Need Action</span>
                </summary>

                <div class="npd-item-grid">
                    ${a.map(i => {
                        const checks = STAGES.map(s => ({
                            label: s.label,
                            done: itemDone(i, s)
                        }));

                        const pending = checks
                            .filter(x => !x.done)
                            .map(x => x.label);

                        const all = !pending.length;

                        return `
                            <div class="npd-item-card ${all ? 'complete' : ''}">
                                <div class="npd-photo">
                                    ${i.image
                                        ? `<img src="${esc(i.image)}"
                                            loading="lazy"
                                            alt="${esc(i.item_name || i.item_code || 'Item image')}"
                                            onerror="this.onerror=null;this.remove();this.parentNode.innerHTML='📦';">`
                                        : '📦'
                                    }
                                </div>

                                <div class="npd-item-info">
                                    <div class="npd-item-name">
                                        ${esc(i.item_name || i.item_code || i.name)}
                                    </div>

                                    <div class="npd-item-code">
                                        ${esc(i.item_code || i.name)}
                                    </div>

                                    <span class="npd-badge ${all ? 'good' : 'bad'}">
                                        ${all ? 'ALL COMPLETE' : 'ACTION REQUIRED'}
                                    </span>

                                    <div class="npd-checks">
                                        ${checks.map(c => `
                                            <div class="npd-check ${c.done ? '' : 'no'}">
                                                ${esc(c.label)}
                                                <b>${c.done ? '✓ Done' : '○ Pending'}</b>
                                            </div>
                                        `).join('')}
                                    </div>

                                    <div class="npd-pending ${all ? 'none' : ''}">
                                        ${all ? 'No pending activity' : 'Pending: ' + pending.join(' · ')}
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </details>
        `;
    }

    function renderRegister() {
        if (!rows.length) {
            $('#npd-register').html(
                '<tr><td colspan="11" class="npd-empty">No matching records</td></tr>'
            );
            return;
        }

        $('#npd-register').html(rows.map(r => {
            const p = makePlan(r);
            const s = getStatus(r);
            const pct = getProgress(r);

            const stageCells = STAGES.map(st => {
                const done = stageDone(r, st);
                const a = getItems(r);
                const count = a.filter(i => itemDone(i, st)).length;
                const pl = p.valid ? p.stages.find(x => x.key === st.key) : null;

                return `
                    <td>
                        <span class="npd-stage ${done ? 'done' : 'pending'}">
                            ${done ? '✓ Complete' : '○ Pending'}
                        </span>
                        <div class="npd-muted">${count}/${a.length} Items</div>
                        ${pl ? `<div class="npd-muted">${fmt(pl.start)} – ${fmt(pl.end)}</div>` : ''}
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
                    <td>${fmt(d(r.custom_completion_date))}</td>
                    <td><span class="npd-badge ${s.cls}">${s.label}</span></td>
                    <td>
                        <b>${pct}%</b>
                        <div class="npd-progress"><span style="width:${pct}%"></span></div>
                    </td>
                    ${stageCells}
                    <td>${renderItemDetails(r)}</td>
                    <td>${s.late ? `<b style="color:#b91c1c">${s.late} days</b>` : '—'}</td>
                </tr>
            `;
        }).join(''));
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

        const blob = new Blob([content], {
            type: 'text/csv;charset=utf-8;'
        });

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
                const complete = STAGES
                    .filter(st => itemDone(i, st))
                    .map(st => st.label);

                const pending = STAGES
                    .filter(st => !itemDone(i, st))
                    .map(st => st.label);

                out.push([
                    r.main_brand,
                    r.sub_brand_name,
                    r.name,
                    r.custom_completion_date,
                    s.label,
                    i.item_code || i.name,
                    i.item_name,
                    i.image,
                    pending.length ? 'PENDING' : 'COMPLETE',
                    ...STAGES.map(st => itemDone(i, st) ? 'Done' : 'Pending'),
                    pending.join('; ') || 'None',
                    complete.join('; ') || 'None',
                    complete.length,
                    pending.length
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
        frappe.dom.freeze('Loading Brand Child and Item Master data...');

        try {
            [brands, items] = await Promise.all([
                fetchAll('Brand Child', BRAND_FIELDS, {}),
                fetchAll('Item', ITEM_FIELDS, { disabled: 0 })
            ]);

            buildItemMap();
            populateFilters();
            applyFilters();

            $('#npd-footer').text(
                `Loaded ${brands.length} Brand Child records and ${items.length} active Items. Last refreshed: ${new Date().toLocaleString()}`
            );

        } catch (err) {
            console.error('NPD Launch Control loading error:', err);

            frappe.msgprint({
                title: 'NPD Loading Error',
                indicator: 'red',
                message: esc(err.message || err)
            });

            $('#npd-footer').text(
                'Data loading failed. Check browser console and field permissions.'
            );

        } finally {
            frappe.dom.unfreeze();
        }
    }

    buildUI();
    loadData();
};

