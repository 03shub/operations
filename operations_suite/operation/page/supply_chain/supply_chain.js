function initInventory(wrapper, page, bus) {

    const REPORT_NAME = 'Inventory Status';

    const REORDER_QTY_FIELDS = [
        'reorder_qty', 'reorder_quantity', 'reorder_level_qty',
        're_order_qty', 'reorder_order_qty', 'warehouse_reorder_qty'
    ];

    const WORKCENTER_FIELDS = [
        'item_workcenter', 'item_work_center', 'work_center', 'workcenter',
        'workcenter_name', 'item_workcenter_place', 'workcenter_place'
    ];

    const PURCHASE_GROUP_FIELDS = ['item_group', 'planning_group', 'item_category'];
    const SUPPLIER_FIELDS = ['default_supplier', 'supplier', 'preferred_supplier'];
    const SUM_FIELDS = [
        'on_hand', 'reserved_stock', 'available_stock', 'planning_stock', 'safety_stock', 'reorder_point',
        'purchase_required_qty', 'manufacturing_required_qty', 'excess_transferable_qty',
        'historical_demand', 'ams', 'daily_demand', 'pending_so_demand',
        'target_opening_stock', 'transfer_in_qty', 'transfer_out_qty'
    ];

    const WC_SERIES = [
        { k: 'onhand', label: 'On Hand', color: '#168C83' },
        { k: 'avail', label: 'Available', color: '#4D9B70' },
        { k: 'safety', label: 'Safety Stock', color: '#D99A45' },
        { k: 'rop', label: 'Reorder Point', color: '#8B6BB8' },
        { k: 'rqty', label: 'Reorder Qty', color: '#36A89A' }
    ];

    const POS_BUCKETS = [
        { k: 'p0', label: 'Zero stock', sub: '0%', color: '#D96B63' },
        { k: 'p25', label: '1–25%', sub: 'of reorder pt', color: '#F2875F' },
        { k: 'p50', label: '25–50%', sub: 'of reorder pt', color: '#D99A45' },
        { k: 'p75', label: '50–75%', sub: 'of reorder pt', color: '#EFC24F' },
        { k: 'p100', label: '75–100%', sub: 'of reorder pt', color: '#D4CE57' },
        { k: 'p125', label: '100–125%', sub: 'watch zone', color: '#7CCB8C' },
        { k: 'p200', label: '125–200%', sub: 'comfortable', color: '#4D9B70' },
        { k: 'p300', label: '200%+', sub: 'well stocked', color: '#8B6BB8' },
        { k: 'pn', label: 'No reorder pt', sub: 'not set', color: '#87938F' }
    ];

    const COVER_BUCKETS = [
        { k: 'zero', label: 'Stock-out', sub: 'has demand', color: '#D96B63' },
        { k: 'c1', label: '< 1 month', sub: 'cover', color: '#F2875F' },
        { k: 'c3', label: '1–3 months', sub: 'cover', color: '#F2C94A' },
        { k: 'c6', label: '3–6 months', sub: 'cover', color: '#4D9B70' },
        { k: 'c12', label: '6–12 months', sub: 'cover', color: '#168C83' },
        { k: 'c12p', label: '12 months+', sub: 'cover', color: '#8B6BB8' },
        { k: 'nd', label: 'No demand', sub: 'no sales', color: '#87938F' }
    ];

    let rows = [];
    let rawRows = [];
    let viewMode = 'warehouse';
    let activeTab = 'all';
    let drill = null;
    let heatMetric = 'suggested_order_qty';
    let heatDim = 'warehouse';
    let insightList = [];
    let reorderField = null;
    let wcField = null;
    let wcScope = 'all';
    let wcSeries = { onhand: true, avail: false, safety: true, rop: false, rqty: true };
    let purDim = 'group';
    let purSeries = { onhand: true, avail: false, safety: true, rop: true, rqty: true };
    let rpSort = 'gap';
    let rpLimit = 50;

    const C = {
        blue: '#168C83', cyan: '#36A89A', purple: '#8B6BB8', green: '#4D9B70',
        orange: '#D99A45', yellow: '#C6B45B', red: '#D96B63', muted: '#87938F'
    };

    $(page.main).html(`
    <style>
        .px-wrap{padding:18px;background:var(--bg-color);color:var(--text-color);min-height:100vh}
        .px-wrap *{box-sizing:border-box}
        @keyframes pxup{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
        @keyframes pxgrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
        @keyframes pxgrowy{from{transform:scaleY(0)}to{transform:scaleY(1)}}
        @keyframes pxdraw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
        @keyframes pxdial{from{stroke-dasharray:0 100}}
        @keyframes pxpop{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}
        @keyframes pxpulse{0%,100%{box-shadow:0 0 0 0 rgba(56,214,160,.55)}50%{box-shadow:0 0 0 6px rgba(56,214,160,0)}}

        .px-hero{position:relative;overflow:hidden;padding:26px 28px;border-radius:20px;margin-bottom:18px;color:#fff;
            background:radial-gradient(circle at 85% 10%,rgba(81,133,255,.48),transparent 30%),
                       radial-gradient(circle at 70% 110%,rgba(133,83,255,.32),transparent 35%),
                       linear-gradient(120deg,#263A34,#456457 55%,#3A5148);
            box-shadow:0 14px 35px rgba(17,35,75,.22)}
        .px-hero:after{content:'';position:absolute;width:240px;height:240px;border:1px solid rgba(255,255,255,.12);
            border-radius:50%;right:-65px;top:-125px;box-shadow:0 0 0 25px rgba(255,255,255,.025),0 0 0 55px rgba(255,255,255,.025)}
        .px-hero-inner{position:relative;z-index:1;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:18px}
        .px-title{font-size:26px;font-weight:850;letter-spacing:-.7px}
        .px-subtitle{font-size:12px;color:#D0DED7;margin-top:7px}
        .px-live{display:inline-flex;align-items:center;gap:7px;font-size:10px;font-weight:750;letter-spacing:.6px;padding:7px 11px;
            border:1px solid rgba(255,255,255,.2);border-radius:30px;background:rgba(255,255,255,.08);color:#E1EEE7}
        .px-live i{width:7px;height:7px;border-radius:50%;background:#38D6A0;animation:pxpulse 1.8s infinite}
        .px-hero-links{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
        .px-hero-links a{padding:7px 12px;border-radius:20px;font-size:10px;font-weight:750;color:#E1EEE7;cursor:pointer;
            border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08)}
        .px-hero-links a:hover{background:rgba(255,255,255,.18)}

        .px-hero-stats{position:relative;z-index:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-top:20px}
        .px-hero-stats:empty{display:none}
        .px-hstat{padding:12px 14px;border-radius:13px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);backdrop-filter:blur(3px)}
        .px-hstat b{display:block;font-size:22px;font-weight:850;letter-spacing:-.5px;font-variant-numeric:tabular-nums}
        .px-hstat span{font-size:10px;color:#D0DED7;font-weight:650;text-transform:uppercase;letter-spacing:.5px}

        .px-filters{display:grid;grid-template-columns:1.5fr 1fr 1fr auto auto;gap:13px;padding:17px;background:var(--card-bg);
            border:1px solid var(--border-color);border-radius:15px;box-shadow:0 5px 18px rgba(20,35,65,.045);margin-bottom:19px}
        .px-filters .frappe-control{margin:0}
        .px-filters .control-label{font-size:11px;font-weight:750}
        .px-viewbtn{align-self:end}
        .px-viewbtn .px-seg button{font-size:10px;padding:8px 12px}
        .px-mode{display:inline-block;padding:3px 9px;border-radius:12px;font-weight:800;background:rgba(71,136,245,.14);color:#168C83}

        .px-scope{display:flex;flex-wrap:wrap;gap:8px 18px;padding:11px 15px;margin-bottom:16px;border-radius:12px;background:var(--subtle-fg);
            font-size:11px;color:var(--text-muted);align-items:center}
        .px-scope b{color:var(--text-color);font-variant-numeric:tabular-nums}

        .px-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:13px;margin-bottom:22px}
        .px-kpi{position:relative;overflow:hidden;background:var(--card-bg);border:1px solid var(--border-color);border-radius:16px;
            padding:17px;min-height:125px;box-shadow:0 7px 22px rgba(20,35,65,.055);transition:transform .2s,box-shadow .2s;
            animation:pxup .55s ease both;animation-delay:calc(var(--i,0)*55ms)}
        .px-kpi.click{cursor:pointer}
        .px-kpi:hover{transform:translateY(-3px);box-shadow:0 13px 28px rgba(20,35,65,.12)}
        .px-kpi:after{content:'';position:absolute;right:-24px;top:-35px;width:100px;height:100px;border-radius:50%;opacity:.10;background:var(--kpi-color)}
        .px-kpi.hot{border-color:var(--kpi-color)}
        .px-kpi-top{display:flex;align-items:center;justify-content:space-between;gap:8px}
        .px-kpi-label{font-size:10px;color:var(--text-muted);font-weight:750;text-transform:uppercase;letter-spacing:.5px}
        .px-kpi-icon{width:31px;height:31px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--kpi-color);
            background:color-mix(in srgb,var(--kpi-color) 12%,transparent)}
        .px-kpi-value{font-size:27px;font-weight:850;letter-spacing:-.8px;margin-top:13px;line-height:1.1;font-variant-numeric:tabular-nums}
        .px-kpi-note{font-size:10px;color:var(--text-muted);margin-top:7px}

        .px-section-head{display:flex;align-items:center;gap:12px;margin:32px 2px 14px;scroll-margin-top:110px}
        .px-section-bar{width:5px;height:36px;border-radius:5px;background:var(--sec-color,#168C83);flex:0 0 5px}
        .px-section-title{font-size:18px;font-weight:850;letter-spacing:-.3px}
        .px-section-sub{color:var(--text-muted);font-size:11px;margin-top:3px}

        .px-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px;margin-bottom:19px}
        .px-chart{min-width:0;background:var(--card-bg);border:1px solid var(--border-color);border-radius:17px;padding:19px;
            box-shadow:0 8px 24px rgba(20,35,65,.055);transition:box-shadow .2s;animation:pxup .6s ease both}
        .px-chart:hover{box-shadow:0 13px 30px rgba(20,35,65,.09)}
        .px-chart.full{grid-column:1/-1}
        .px-chart-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:15px;flex-wrap:wrap}
        .px-chart-title{font-size:13px;font-weight:850}
        .px-chart-sub{color:var(--text-muted);font-size:10px;margin-top:5px;line-height:1.55;max-width:760px}
        .px-chart-tag{font-size:9px;font-weight:750;color:var(--text-muted);background:var(--subtle-fg);padding:6px 9px;border-radius:20px;white-space:nowrap}
        .px-read{margin-top:13px;padding:9px 11px;border-radius:9px;background:var(--subtle-fg);font-size:10px;color:var(--text-muted);line-height:1.55}
        .px-read b{color:var(--text-color)}
        .px-scroll{max-height:560px;overflow:auto;padding-right:4px}

        .px-svg{display:block;width:100%;height:auto;overflow:visible}
        .px-svg text{font-family:inherit;fill:var(--text-muted);font-size:11px}
        .px-svg .px-value{fill:var(--text-color);font-weight:800;font-size:11px;font-variant-numeric:tabular-nums}
        .px-svg .px-click{cursor:pointer}
        .px-svg .px-click:hover{opacity:.78}
        .px-svg .px-grid-line{stroke:var(--border-color);stroke-dasharray:3 4;stroke-width:1}
        .px-svg .px-cell{transition:transform .15s,opacity .15s;transform-box:fill-box;transform-origin:center}
        .px-svg .px-cell:hover{transform:scale(1.04)}
        .px-svg .px-line-glow{filter:drop-shadow(0 6px 7px rgba(146,112,245,.45))}
        .px-svg .px-cell-text{fill:var(--text-color);font-weight:800;font-size:11px;text-anchor:middle}
        .px-svg .px-grow{transform-box:fill-box;transform-origin:left center;animation:pxgrow .9s cubic-bezier(.2,.8,.2,1) both}
        .px-svg .px-growy{transform-box:fill-box;transform-origin:center bottom;animation:pxgrowy .9s cubic-bezier(.2,.8,.2,1) both}
        .px-svg .px-draw{stroke-dasharray:1;animation:pxdraw 1.4s ease both}
        .px-dial{animation:pxdial 1.3s cubic-bezier(.2,.8,.2,1) both}

        .px-seg{display:inline-flex;gap:4px;padding:3px;background:var(--subtle-fg);border-radius:9px;flex-wrap:wrap}
        .px-seg button{border:0;background:transparent;color:var(--text-muted);font-size:9px;font-weight:800;padding:6px 10px;border-radius:7px;cursor:pointer}
        .px-seg button.active{background:var(--card-bg);color:var(--text-color);box-shadow:0 2px 7px rgba(20,35,65,.14)}

        .px-chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
        .px-chip{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--border-color);background:var(--control-bg);color:var(--text-muted);
            border-radius:20px;padding:6px 12px;font-size:10px;font-weight:800;cursor:pointer;transition:all .15s;user-select:none}
        .px-chip i{width:9px;height:9px;border-radius:3px;background:var(--chip);opacity:.35}
        .px-chip.active{color:var(--text-color);border-color:var(--chip);background:color-mix(in srgb,var(--chip) 10%,transparent)}
        .px-chip.active i{opacity:1}

        .px-legend{display:flex;flex-wrap:wrap;gap:15px;margin-top:13px;font-size:10px;color:var(--text-muted)}
        .px-legend span{display:flex;align-items:center;gap:6px}
        .px-dot{width:9px;height:9px;display:inline-block;border-radius:3px}

        .px-donut-layout{display:flex;align-items:center;justify-content:center;gap:30px;min-height:200px;flex-wrap:wrap}
        .px-donut{width:165px;height:165px;border-radius:50%;position:relative;flex-shrink:0;filter:drop-shadow(0 8px 13px rgba(20,35,65,.15));animation:pxpop .8s ease both}
        .px-donut:after{content:'';position:absolute;inset:27px;border-radius:50%;background:var(--card-bg);box-shadow:inset 0 2px 8px rgba(20,35,65,.06)}
        .px-donut-center{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:center;z-index:2;pointer-events:none}
        .px-donut-center strong{font-size:23px;font-weight:850;font-variant-numeric:tabular-nums}
        .px-donut-center small{font-size:10px;color:var(--text-muted)}
        .px-donut-list{min-width:215px}
        .px-donut-row{display:flex;justify-content:space-between;gap:18px;align-items:center;padding:10px 0;border-bottom:1px solid var(--border-color);font-size:11px;cursor:pointer}
        .px-donut-row:hover{opacity:.7}
        .px-donut-row span:first-child{display:flex;align-items:center;gap:8px}
        .px-donut-row b{font-variant-numeric:tabular-nums}

        .px-mini{width:100%;border-collapse:collapse;font-size:10px;margin-top:16px}
        .px-mini th{color:var(--text-muted);font-weight:700;text-align:right;padding:7px 6px;border-bottom:1px solid var(--border-color);white-space:nowrap}
        .px-mini td{text-align:right;padding:8px 6px;border-bottom:1px solid var(--border-color);font-variant-numeric:tabular-nums}
        .px-mini th:first-child,.px-mini td:first-child{text-align:left}

        .px-wc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(285px,1fr));gap:13px}
        .px-wc-card{position:relative;overflow:hidden;padding:16px;border:1px solid var(--border-color);border-radius:15px;background:var(--control-bg);
            cursor:pointer;transition:transform .2s,box-shadow .2s;animation:pxup .6s ease both}
        .px-wc-card:hover{transform:translateY(-3px);box-shadow:0 10px 24px rgba(20,35,65,.11)}
        .px-wc-card:before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--wc)}
        .px-wc-top{display:flex;justify-content:space-between;align-items:center;gap:10px}
        .px-wc-name{font-size:14px;font-weight:850;overflow-wrap:anywhere}
        .px-wc-sub{font-size:10px;color:var(--text-muted);margin-top:3px}
        .px-ring{position:relative;width:62px;height:62px;flex:0 0 62px}
        .px-ring svg{width:100%;height:100%}
        .px-ring b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:850;font-variant-numeric:tabular-nums}
        .px-wc-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:14px}
        .px-wc-stats div{padding:8px 7px;border-radius:9px;background:var(--subtle-fg);font-size:9px;color:var(--text-muted)}
        .px-wc-stats b{display:block;font-size:13px;color:var(--text-color);margin-top:2px;font-variant-numeric:tabular-nums}
        .px-wc-bar{display:flex;height:8px;border-radius:6px;overflow:hidden;margin-top:13px;background:var(--subtle-fg)}
        .px-wc-bar i{display:block;height:100%}
        .px-wc-foot{font-size:9px;color:var(--text-muted);margin-top:7px}

        .px-flow-list{display:flex;flex-direction:column;gap:10px}
        .px-flow-row{display:grid;grid-template-columns:minmax(0,1fr) 30px minmax(0,1fr) 120px;gap:9px;align-items:center;padding:12px;
            border:1px solid var(--border-color);border-radius:12px;background:var(--control-bg);cursor:pointer;transition:all .2s;position:relative;overflow:hidden}
        .px-flow-row:hover{transform:translateX(3px);box-shadow:0 5px 15px rgba(20,35,65,.08)}
        .px-flow-bar{position:absolute;left:0;bottom:0;height:3px;background:linear-gradient(90deg,#D99A45,#4D9B70);border-radius:3px}
        .px-flow-node{min-width:0;font-size:10px;font-weight:750;overflow-wrap:anywhere}
        .px-flow-node small{display:block;font-size:9px;font-weight:500;color:var(--text-muted);margin-bottom:4px}
        .px-flow-arrow{text-align:center;color:#36A89A;font-size:19px}
        .px-flow-qty{text-align:right;font-size:13px;font-weight:850}
        .px-flow-qty small{display:block;font-size:9px;color:var(--text-muted);font-weight:500}

        .px-risk-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:11px}
        .px-risk{padding:15px;border:1px solid var(--border-color);border-radius:13px;background:var(--control-bg);cursor:pointer;transition:all .2s}
        .px-risk:hover{transform:translateY(-3px);box-shadow:0 8px 20px rgba(20,35,65,.09)}
        .px-risk strong{display:block;font-size:25px;font-weight:850;font-variant-numeric:tabular-nums}
        .px-risk-label{font-size:10px;font-weight:750;margin-top:5px}
        .px-risk-note{font-size:9px;color:var(--text-muted);margin-top:5px}

        .px-split{display:grid;grid-template-columns:minmax(0,330px) minmax(0,1fr);gap:15px;margin-bottom:19px}
        .px-gauge-wrap{text-align:center}
        .px-gauge-grade{font-size:13px;font-weight:850;margin-top:-4px}
        .px-gauge-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:15px}
        .px-gauge-stats div{padding:9px 6px;border-radius:10px;background:var(--subtle-fg);font-size:9px;color:var(--text-muted);cursor:pointer}
        .px-gauge-stats b{display:block;font-size:16px;color:var(--text-color);margin-bottom:2px;font-variant-numeric:tabular-nums}

        .px-insights{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
        .px-insight{display:flex;gap:11px;padding:12px;border:1px solid var(--border-color);border-radius:12px;background:var(--control-bg);cursor:pointer;transition:all .2s}
        .px-insight:hover{transform:translateY(-2px);box-shadow:0 8px 20px rgba(20,35,65,.09)}
        .px-insight-icon{flex:0 0 32px;height:32px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--ins-color);
            background:color-mix(in srgb,var(--ins-color) 14%,transparent)}
        .px-insight-title{font-size:11px;font-weight:800}
        .px-insight-text{font-size:10px;color:var(--text-muted);margin-top:3px;line-height:1.5}

        .px-tip{position:fixed;z-index:99999;display:none;pointer-events:none;max-width:290px;padding:8px 11px;border-radius:9px;background:#202D2B;color:#fff;
            font-size:10px;line-height:1.55;box-shadow:0 10px 25px rgba(0,0,0,.32)}

        .px-demand-legend{display:flex;gap:14px;flex-wrap:wrap;margin-bottom:10px;font-size:9px;color:var(--text-muted)}
        .px-demand-legend span{display:flex;align-items:center;gap:5px}
        .px-demand-legend i{width:9px;height:9px;border-radius:3px;display:inline-block}
        .px-demand-list{display:flex;flex-direction:column;gap:7px}
        .px-demand-row{display:grid;grid-template-columns:minmax(150px,.8fr) minmax(250px,2fr) 110px;gap:12px;align-items:center;padding:10px;border:1px solid var(--border-color);border-radius:10px;cursor:pointer}
        .px-demand-row:hover{background:var(--subtle-fg)}
        .px-demand-name{min-width:0;font-size:10px;overflow-wrap:anywhere}
        .px-demand-name small{display:block;color:var(--text-muted);font-size:9px;margin-top:3px}
        .px-demand-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 14px}
        .px-demand-metrics div{display:grid;grid-template-columns:75px minmax(40px,1fr) 55px;gap:6px;align-items:center;font-size:9px}
        .px-demand-metrics span{color:var(--text-muted)}
        .px-demand-metrics b{text-align:right;font-variant-numeric:tabular-nums}
        .px-demand-track{height:8px;background:var(--subtle-fg);border-radius:8px;overflow:hidden}
        .px-demand-track i{display:block;height:100%;border-radius:8px}
        .px-demand-open{text-align:right;font-size:9px;font-weight:800;color:var(--blue-500)}
        .px-pareto-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:12px}
        .px-pareto-summary div{padding:11px;border-radius:10px;background:var(--subtle-fg);min-width:0}
        .px-pareto-summary b{display:block;font-size:18px;font-weight:850;font-variant-numeric:tabular-nums}
        .px-pareto-summary span{display:block;font-size:9px;color:var(--text-muted);margin-top:3px}
        .px-pareto-explain{font-size:10px;color:var(--text-muted);line-height:1.5;padding:9px 11px;background:var(--subtle-fg);border-radius:9px;margin-bottom:10px}
        .px-pareto-list{display:flex;flex-direction:column;gap:6px}
        .px-pareto-row{display:grid;grid-template-columns:25px minmax(100px,1.1fr) minmax(100px,1.7fr) 65px 65px;gap:8px;align-items:center;padding:8px;border:1px solid var(--border-color);border-radius:9px;cursor:pointer}
        .px-pareto-row:hover{background:var(--subtle-fg)}
        .px-pareto-rank{font-size:10px;font-weight:850;color:var(--text-muted)}
        .px-pareto-item{min-width:0;font-size:10px;font-weight:800;overflow:hidden}
        .px-pareto-item small{display:block;color:var(--text-muted);font-size:9px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .px-pareto-bars{min-width:0}
        .px-pareto-track{height:9px;background:var(--subtle-fg);border-radius:8px;overflow:hidden}
        .px-pareto-track i{display:block;height:100%;background:linear-gradient(90deg,#168C83,#8B6BB8);border-radius:8px}
        .px-pareto-bars small{display:block;font-size:9px;color:var(--text-muted);margin-top:3px}
        .px-pareto-value{text-align:right;font-size:10px;font-weight:850;font-variant-numeric:tabular-nums}
        .px-pareto-tag{font-size:8px;text-align:center;padding:4px;border-radius:12px;background:var(--subtle-fg);color:var(--text-muted)}
        .px-pareto-tag.vital{background:rgba(32,184,137,.13);color:#3E8C68}
        .px-pareto-foot{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:10px;font-size:9px;color:var(--text-muted)}
        .px-pareto-foot i{display:inline-block;width:8px;height:8px;border-radius:50%;background:#4D9B70;margin-right:5px}
        .px-rp{display:flex;flex-direction:column;gap:8px}
        .px-rp-row{display:grid;grid-template-columns:30px minmax(170px,1.1fr) minmax(220px,2fr) 125px;gap:14px;align-items:center;padding:10px 12px;
            border:1px solid var(--border-color);border-radius:12px;background:var(--control-bg);cursor:pointer;transition:all .2s}
        .px-rp-row:hover{transform:translateX(3px);box-shadow:0 5px 15px rgba(20,35,65,.08)}
        .px-rank{min-width:26px;height:24px;padding:0 4px;border-radius:8px;background:var(--subtle-fg);font-size:9px;font-weight:850;display:flex;align-items:center;justify-content:center}
        .px-rp-name{min-width:0;font-size:11px;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .px-rp-name small{display:block;font-weight:500;color:var(--text-muted);font-size:9px;margin-top:2px;overflow:hidden;text-overflow:ellipsis}
        .px-rp-track{position:relative;height:12px;border-radius:7px;background:color-mix(in srgb,var(--text-muted) 20%,transparent);margin:5px 0 0}
        .px-rp-fill{position:absolute;left:0;top:0;height:100%;border-radius:7px;min-width:3px}
        .px-rp-mark{position:absolute;top:-4px;width:3px;height:20px;border-radius:2px;background:#C58B36}
        .px-rp-meta{font-size:9px;color:var(--text-muted);margin-top:9px}
        .px-rp-meta b{color:var(--text-color)}
        .px-rp-val{text-align:right;font-size:14px;font-weight:850;font-variant-numeric:tabular-nums}
        .px-rp-val small{display:block;font-size:9px;color:var(--text-muted);font-weight:500}
        .px-more{display:flex;justify-content:center;align-items:center;gap:12px;margin-top:13px;font-size:10px;color:var(--text-muted)}

        .px-table-panel{background:var(--card-bg);border:1px solid var(--border-color);border-radius:17px;padding:18px;box-shadow:0 8px 24px rgba(20,35,65,.05);margin-top:22px;scroll-margin-top:110px}
        .px-tabs{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:17px}
        .px-tab{border:1px solid var(--border-color);background:var(--control-bg);color:var(--text-color);border-radius:8px;padding:8px 12px;font-size:10px;font-weight:750;cursor:pointer}
        .px-tab.active{color:#fff;background:#277B72;border-color:#277B72;box-shadow:0 4px 10px rgba(49,95,200,.22)}
        .px-tools{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:13px}
        .px-search{width:260px;max-width:100%;padding:8px 11px;border:1px solid var(--border-color);border-radius:8px;background:var(--control-bg);color:var(--text-color);font-size:11px}
        .px-table-wrap{overflow:auto;max-height:600px;border:1px solid var(--border-color);border-radius:10px}
        .px-table{width:100%;min-width:1050px;border-collapse:separate;border-spacing:0;font-size:10px}
        .px-table th{position:sticky;top:0;z-index:2;background:var(--subtle-fg);color:var(--text-color);font-weight:800;white-space:nowrap}
        .px-table th,.px-table td{padding:11px 12px;border-bottom:1px solid var(--border-color);text-align:left}
        .px-table tbody tr:hover{background:var(--subtle-fg)}
        .px-table td.hl,.px-table th.hl{background:color-mix(in srgb,#168C83 9%,transparent)}
        .px-item-link{color:var(--blue-500);font-weight:800;cursor:pointer}
        .px-item-link:hover{text-decoration:underline}
        .px-badge{display:inline-block;border-radius:20px;padding:4px 8px;font-size:9px;font-weight:800;background:var(--subtle-fg)}
        .px-good{color:#3E8C68}.px-warn{color:#B9822F}.px-bad{color:#C85F58}
        .px-empty{text-align:center;padding:35px 15px;color:var(--text-muted);font-size:11px}
        .px-drill{display:flex;align-items:center;flex-wrap:wrap;gap:7px;padding:9px 11px;background:var(--subtle-fg);border-radius:9px;font-size:10px;margin-bottom:13px}
        .px-drill button{border:0;background:transparent;color:var(--blue-500);font-weight:800;cursor:pointer}
        .px-message{margin-bottom:13px}

        @media(max-width:1100px){.px-kpis{grid-template-columns:repeat(3,1fr)}}
        @media(max-width:1000px){.px-split{grid-template-columns:1fr}}
        @media(max-width:750px){
            .px-grid{grid-template-columns:1fr}
            .px-chart.full{grid-column:auto}
            .px-filters{grid-template-columns:1fr 1fr}
            .px-risk-grid{grid-template-columns:repeat(2,1fr)}
            .px-insights{grid-template-columns:1fr}
            .px-flow-row{grid-template-columns:minmax(0,1fr) 25px minmax(0,1fr) 85px}
            .px-rp-row{grid-template-columns:30px minmax(0,1fr) 105px}
            .px-demand-legend{display:flex;gap:14px;flex-wrap:wrap;margin-bottom:10px;font-size:9px;color:var(--text-muted)}
        .px-demand-legend span{display:flex;align-items:center;gap:5px}
        .px-demand-legend i{width:9px;height:9px;border-radius:3px;display:inline-block}
        .px-demand-list{display:flex;flex-direction:column;gap:7px}
        .px-demand-row{display:grid;grid-template-columns:minmax(150px,.8fr) minmax(250px,2fr) 110px;gap:12px;align-items:center;padding:10px;border:1px solid var(--border-color);border-radius:10px;cursor:pointer}
        .px-demand-row:hover{background:var(--subtle-fg)}
        .px-demand-name{min-width:0;font-size:10px;overflow-wrap:anywhere}
        .px-demand-name small{display:block;color:var(--text-muted);font-size:9px;margin-top:3px}
        .px-demand-metrics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 14px}
        .px-demand-metrics div{display:grid;grid-template-columns:75px minmax(40px,1fr) 55px;gap:6px;align-items:center;font-size:9px}
        .px-demand-metrics span{color:var(--text-muted)}
        .px-demand-metrics b{text-align:right;font-variant-numeric:tabular-nums}
        .px-demand-track{height:8px;background:var(--subtle-fg);border-radius:8px;overflow:hidden}
        .px-demand-track i{display:block;height:100%;border-radius:8px}
        .px-demand-open{text-align:right;font-size:9px;font-weight:800;color:var(--blue-500)}
        .px-pareto-summary{grid-template-columns:1fr}
            .px-pareto-row{grid-template-columns:22px minmax(0,1fr) 62px}
            .px-pareto-bars{grid-column:2/-1;grid-row:2}
            .px-pareto-tag{grid-column:3;grid-row:1}
            .px-rp-bar{grid-column:1/-1;order:5}
        }
        @media(max-width:480px){
            .px-wrap{padding:10px}
            .px-filters{grid-template-columns:1fr}
            .px-kpis{grid-template-columns:1fr 1fr}
            .px-title{font-size:21px}
            .px-hero{padding:20px}
            .px-flow-row{grid-template-columns:1fr 22px 1fr}
            .px-flow-qty{grid-column:1/-1;text-align:left}
        }
    </style>

    <div class="px-wrap">

        <div class="px-hero">
            <div class="px-hero-inner">
                <div>
                    <div class="px-title">Production & Inventory Intelligence</div>
                    <div class="px-subtitle">Work Centers · Purchase Items · Reorder Planning · Procurement · Manufacturing · Warehouse Transfers</div>
                </div>
                <div class="px-hero-links">
                    <a data-nav="item"><i class="fa fa-search"></i> Item 360°</a>
                    <a data-nav="warehouse"><i class="fa fa-building"></i> Warehouse 360°</a>
                    <a data-nav="exec"><i class="fa fa-tachometer"></i> Executive Dashboard</a>
                    <div class="px-live"><i></i> LIVE REPORT DATA</div>
                </div>
            </div>
            <div class="px-hero-stats" id="px-hero-stats"></div>
        </div>

        <div class="px-filters">
            <div id="px-company"></div>
            <div id="px-from"></div>
            <div id="px-to"></div>
            <div class="px-viewbtn">
                <div class="px-seg" id="px-view">
                    <button class="active" data-view="warehouse"><i class="fa fa-building-o"></i> Warehouse-wise</button>
                    <button data-view="company"><i class="fa fa-globe"></i> Company-wise</button>
                </div>
            </div>
            <button class="btn btn-primary" id="px-run" style="align-self:end">
                <i class="fa fa-line-chart"></i> Generate Dashboard
            </button>
        </div>

        <div class="px-message" id="px-message"></div>

        <div id="px-dashboard" style="display:none">

            <div class="px-scope" id="px-scope"></div>
            <div class="px-kpis" id="px-kpis"></div>

            <div class="px-split">
                <div class="px-chart">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Inventory Health Score</div>
                            <div class="px-chart-sub">Calculated across every item-warehouse record. Combines stock-outs, reorder gaps, A-class risk, dead and excess stock.</div>
                        </div>
                        <span class="px-chart-tag">ALL RECORDS</span>
                    </div>
                    <div id="px-gauge"></div>
                </div>
                <div class="px-chart">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Key Findings</div>
                            <div class="px-chart-sub">Generated automatically from your data. Click any card to open the records behind it.</div>
                        </div>
                        <span class="px-chart-tag">AUTO ANALYSIS</span>
                    </div>
                    <div id="px-insights"></div>
                </div>
            </div>

            <div class="px-section-head" style="--sec-color:#36A89A">
                <div class="px-section-bar"></div>
                <div>
                    <div class="px-section-title">Work Center Analysis</div>
                    <div class="px-section-sub">On hand, safety stock and reorder quantity for every work center</div>
                </div>
            </div>

            <div class="px-grid">
                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Work Center Stock Position</div>
                            <div class="px-chart-sub">Every work center, all items. Switch measures on or off with the chips. Click a work center to open its records.</div>
                        </div>
                        <div class="px-seg" id="px-wc-scope">
                            <button class="active" data-scope="all">All items</button>
                            <button data-scope="mfg">Manufactured only</button>
                            <button data-scope="buy">Purchased only</button>
                        </div>
                    </div>
                    <div class="px-chips" id="px-wc-chips"></div>
                    <div class="px-scroll" id="px-wc-chart"></div>
                </div>

                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Work Center Scorecards</div>
                            <div class="px-chart-sub">Ring = available stock as % of safety stock. Bar = share of records by stock status (red zero, orange below reorder, yellow watch, purple excess, green healthy).</div>
                        </div>
                        <span class="px-chart-tag">ALL WORK CENTERS</span>
                    </div>
                    <div id="px-wc-cards"></div>
                </div>
            </div>

            <div class="px-section-head" style="--sec-color:#8B6BB8">
                <div class="px-section-bar"></div>
                <div>
                    <div class="px-section-title">Purchase Items</div>
                    <div class="px-section-sub">Bought-out items: on hand, safety stock, reorder point and reorder quantity</div>
                </div>
            </div>

            <div class="px-kpis" id="px-pur-kpis"></div>

            <div class="px-grid">
                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Purchase Item Stock Position</div>
                            <div class="px-chart-sub">Switch the grouping and the measures. Click a bar to open its records.</div>
                        </div>
                        <div class="px-seg" id="px-pur-dim">
                            <button class="active" data-pdim="group">Item Group</button>
                            <button data-pdim="supplier">Supplier</button>
                            <button data-pdim="wc">Work Center</button>
                        </div>
                    </div>
                    <div class="px-chips" id="px-pur-chips"></div>
                    <div class="px-scroll" id="px-pur-chart"></div>
                </div>

                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Purchase Item Scorecards</div>
                            <div class="px-chart-sub">Ring = available stock as % of safety stock. Bar = share of records by stock status.</div>
                        </div>
                        <span class="px-chart-tag">PURCHASED ITEMS</span>
                    </div>
                    <div id="px-pur-cards"></div>
                </div>
            </div>

            <div class="px-section-head" style="--sec-color:#168C83">
                <div class="px-section-bar"></div>
                <div>
                    <div class="px-section-title">Reorder Planning</div>
                    <div class="px-section-sub">Every record against its reorder point and reorder quantity</div>
                </div>
            </div>

            <div class="px-grid">
                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Where Does All Inventory Sit Against Its Reorder Point?</div>
                            <div class="px-chart-sub">Each column counts item-warehouse records by available stock as a % of reorder point. Red and orange columns need ordering. Click a column to list its records.</div>
                        </div>
                        <span class="px-chart-tag">ALL RECORDS</span>
                    </div>
                    <div id="px-pos-chart"></div>
                </div>

                <div class="px-chart">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Reorder Status</div>
                            <div class="px-chart-sub">All records by position against the reorder point</div>
                        </div>
                        <span class="px-chart-tag">STATUS</span>
                    </div>
                    <div id="px-reorder-status"></div>
                    <div class="px-read"><b>Order Now</b> = below reorder point. <b>Watch</b> = within 25% above it. <b>Comfortable</b> = safely above. <b>No reorder point</b> = not configured.</div>
                </div>

                <div class="px-chart">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Is the Reorder Quantity Right-Sized?</div>
                            <div class="px-chart-sub">How many months of sales one reorder quantity covers, for all records</div>
                        </div>
                        <span class="px-chart-tag">QTY FIT</span>
                    </div>
                    <div id="px-reorder-fit"></div>
                    <div class="px-read"><b>Too small</b> (&lt; 1 month) means constant re-ordering. <b>Oversized</b> (&gt; 12 months) locks up cash and storage.</div>
                </div>

                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Suggested Reorder Quantity vs Purchase Required (All Warehouses)</div>
                            <div class="px-chart-sub">Blue = order suggested by the reorder-quantity rule. Purple = purchase requirement from the report. Click a warehouse to inspect.</div>
                        </div>
                        <span class="px-chart-tag">ALL WAREHOUSES</span>
                    </div>
                    <div class="px-scroll" id="px-reorder-wh"></div>
                    <div class="px-legend">
                        <span><i class="px-dot" style="background:${C.blue}"></i> Suggested reorder order qty</span>
                        <span><i class="px-dot" style="background:${C.purple}"></i> Purchase required</span>
                    </div>
                </div>

                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Reorder Explorer: Every Record Below Reorder Point</div>
                            <div class="px-chart-sub">Bar = available stock, orange marker = reorder point. Right side = suggested order from the reorder quantity. Scroll to see all, change the sort as needed.</div>
                        </div>
                        <div class="px-seg" id="px-rp-sort">
                            <button class="active" data-rps="gap">Largest gap</button>
                            <button data-rps="pct">Lowest % of ROP</button>
                            <button data-rps="qty">Largest order</button>
                            <button data-rps="abc">A-class first</button>
                        </div>
                    </div>
                    <div class="px-scroll" id="px-reorder-list" style="max-height:620px"></div>
                    <div class="px-more" id="px-reorder-more"></div>
                </div>
            </div>

            <div class="px-section-head" style="--sec-color:#8B6BB8">
                <div class="px-section-bar"></div>
                <div>
                    <div class="px-section-title">Supply Actions</div>
                    <div class="px-section-sub">Buy, make or move: where the quantity is going</div>
                </div>
            </div>

            <div class="px-grid">
                <div class="px-chart">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Buy vs Make</div>
                            <div class="px-chart-sub">Total purchase against total manufacturing requirement</div>
                        </div>
                        <span class="px-chart-tag">ACTION MIX</span>
                    </div>
                    <div id="px-action-chart"></div>
                </div>

                <div class="px-chart">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Inventory Health (All Records)</div>
                            <div class="px-chart-sub">Every record sits in exactly one group, so the total equals all inventory records</div>
                        </div>
                        <span class="px-chart-tag">STOCK HEALTH</span>
                    </div>
                    <div id="px-health-chart"></div>
                </div>

                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Warehouse Transfer Lanes (All)</div>
                            <div class="px-chart-sub">Move excess stock before buying. Largest source to destination lanes first. Click a lane to inspect its items.</div>
                        </div>
                        <span class="px-chart-tag">TRANSFERS</span>
                    </div>
                    <div class="px-scroll" id="px-transfer-chart" style="max-height:520px"></div>
                </div>
            </div>

            <div class="px-section-head" style="--sec-color:#4D9B70">
                <div class="px-section-bar"></div>
                <div>
                    <div class="px-section-title">Warehouse & Item Analysis</div>
                    <div class="px-section-sub">Where quantities concentrate and which items matter most</div>
                </div>
            </div>

            <div class="px-grid">
                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Warehouse Workload (All Warehouses)</div>
                            <div class="px-chart-sub">Reorder, purchase, manufacturing and excess quantity per warehouse. Click a bar to drill down.</div>
                        </div>
                        <span class="px-chart-tag">STACKED</span>
                    </div>
                    <div class="px-scroll" id="px-stack-chart"></div>
                    <div class="px-legend">
                        <span><i class="px-dot" style="background:${C.cyan}"></i> Reorder order qty</span>
                        <span><i class="px-dot" style="background:${C.blue}"></i> Purchase</span>
                        <span><i class="px-dot" style="background:${C.purple}"></i> Manufacturing</span>
                        <span><i class="px-dot" style="background:${C.green}"></i> Excess</span>
                    </div>
                </div>

                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Concentration Heatmap</div>
                            <div class="px-chart-sub">Darker cell = larger quantity. Rows are all warehouses or all work centers, columns are ABC classes. Click a cell to inspect.</div>
                        </div>
                        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">
                            <div class="px-seg" id="px-heat-dim">
                                <button class="active" data-dim="warehouse">Warehouse</button>
                                <button data-dim="line">Work Center</button>
                            </div>
                            <div class="px-seg" id="px-heat-seg">
                                <button class="active" data-heat="suggested_order_qty">Reorder</button>
                                <button data-heat="on_hand">On Hand</button>
                                <button data-heat="safety_stock">Safety</button>
                                <button data-heat="purchase_required_qty">Purchase</button>
                                <button data-heat="manufacturing_required_qty">Manufacturing</button>
                                <button data-heat="excess_transferable_qty">Excess</button>
                            </div>
                        </div>
                    </div>
                    <div class="px-scroll" id="px-heat-chart" style="max-height:640px"></div>
                </div>

                <div class="px-chart full">
                    <div class="px-chart-head"><div>
                        <div class="px-chart-title">Target Opening & Sales Order Demand by Warehouse</div>
                        <div class="px-chart-sub">Shows report-provided target opening stock and pending sales-order demand for each warehouse. Click a warehouse to inspect its inventory.</div>
                    </div><span class="px-chart-tag">PLANNING DEMAND</span></div>
                    <div class="px-scroll" id="px-demand-plan"></div>
                </div>
                <div class="px-chart">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">ABC Profile</div>
                            <div class="px-chart-sub">All unique items by ABC class, with the stock figures behind each class. Click a class to list its items.</div>
                        </div>
                        <span class="px-chart-tag">ABC</span>
                    </div>
                    <div id="px-abc-chart"></div>
                </div>

                <div class="px-chart">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Consumption Pareto (80/20)</div>
                            <div class="px-chart-sub">How few items make up most of the demand</div>
                        </div>
                        <span class="px-chart-tag">PARETO</span>
                    </div>
                    <div id="px-pareto-chart"></div>
                </div>

                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Stock Cover Profile (All Records)</div>
                            <div class="px-chart-sub">Every record by months of cover, including stock-outs and items with no demand. Click a column to list its records.</div>
                        </div>
                        <span class="px-chart-tag">ALL RECORDS</span>
                    </div>
                    <div id="px-cover-chart"></div>
                </div>

                <div class="px-chart full">
                    <div class="px-chart-head">
                        <div>
                            <div class="px-chart-title">Management Attention Required</div>
                            <div class="px-chart-sub">Click an indicator to open the underlying inventory records</div>
                        </div>
                    </div>
                    <div id="px-risk-chart"></div>
                </div>
            </div>
        </div>

        <div class="px-table-panel" id="px-table-panel">
            <div class="px-section-title" style="margin-bottom:13px">Inventory Drill-Down</div>
            <div class="px-tabs" id="px-tabs">
                <button class="px-tab active" data-tab="all">All Inventory</button>
                <button class="px-tab" data-tab="reorder">Reorder Planning</button>
                <button class="px-tab" data-tab="transfers">Transfers</button>
                <button class="px-tab" data-tab="purchase">Purchase</button>
                <button class="px-tab" data-tab="manufacturing">Manufacturing</button>
                <button class="px-tab" data-tab="opening">Target Opening</button>
                <button class="px-tab" data-tab="so-demand">Sales Order Demand</button>
                <button class="px-tab" data-tab="excess">Excess Stock</button>
                <button class="px-tab" data-tab="dead">Dead Stock</button>
                <button class="px-tab" data-tab="abc">ABC Analysis</button>
                <button class="px-tab" data-tab="consumption">Consumption</button>
            </div>
            <div id="px-drill"></div>
            <div class="px-tools">
                <div>
                    <div class="px-section-title" id="px-table-title" style="font-size:15px">All Inventory</div>
                    <div class="px-section-sub" id="px-table-count"></div>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap">
                    <input class="px-search" id="px-search" placeholder="Search item, work center, warehouse...">
                    <button class="btn btn-default btn-sm" id="px-export"><i class="fa fa-download"></i> Export CSV</button>
                </div>
            </div>
            <div class="px-table-wrap" id="px-table"></div>
        </div>
    </div>
    `);

    const company = frappe.ui.form.make_control({
        parent: $('#px-company')[0],
        df: { fieldtype: 'Link', options: 'Company', label: 'Company', fieldname: 'company', reqd: 1 },
        render_input: true
    });
    const fromDate = frappe.ui.form.make_control({
        parent: $('#px-from')[0],
        df: { fieldtype: 'Date', label: 'From Date', fieldname: 'from_date', reqd: 1 },
        render_input: true
    });
    const toDate = frappe.ui.form.make_control({
        parent: $('#px-to')[0],
        df: { fieldtype: 'Date', label: 'To Date', fieldname: 'to_date', reqd: 1 },
        render_input: true
    });

    fromDate.set_value(frappe.datetime.add_months(frappe.datetime.get_today(), -12));
    toDate.set_value(frappe.datetime.get_today());

    const esc = v => String(v == null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    const num = (r, k) => {
        const x = Number(r && r[k] || 0);
        return Number.isFinite(x) ? x : 0;
    };
    const fmt = x => Number(x || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    const value = (r, k) => r && r[k] != null ? String(r[k]) : '';
    const total = (data, field) => data.reduce((s, r) => s + num(r, field), 0);
    const trunc = (s, n) => String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s);
    const uniqueItems = data => {
        const map = new Map();
        data.forEach(r => {
            const key = r.item_code || JSON.stringify(r);
            if (!map.has(key)) map.set(key, r);
        });
        return Array.from(map.values());
    };
    const uniqueCount = data => uniqueItems(data).length;
    function empty(msg) { return `<div class="px-empty">${esc(msg)}</div>`; }

    function cnt(v, suffix) {
        v = Number(v) || 0;
        const dec = Number.isInteger(v) ? 0 : 2;
        return `<span data-count="${v}" data-dec="${dec}" data-suffix="${esc(suffix || '')}">${fmt(v)}${esc(suffix || '')}</span>`;
    }

    function animateCounts(root) {
        if (!root) return;
        root.querySelectorAll('[data-count]').forEach(el => {
            const target = Number(el.getAttribute('data-count')) || 0;
            const dec = Number(el.getAttribute('data-dec') || 0);
            const suffix = el.getAttribute('data-suffix') || '';
            const dur = 1300;
            const t0 = performance.now();
            const show = v => {
                el.textContent = v.toLocaleString('en-IN', { maximumFractionDigits: dec, minimumFractionDigits: 0 }) + suffix;
            };
            show(0);
            const step = t => {
                const p = Math.min(1, (t - t0) / dur);
                show(target * (1 - Math.pow(1 - p, 3)));
                if (p < 1) requestAnimationFrame(step); else show(target);
            };
            requestAnimationFrame(step);
        });
    }

    function put(sel, html) {
        const $el = $(sel);
        $el.html(html);
        if ($el[0]) animateCounts($el[0]);
    }

    function detectWorkcenterField() {
        wcField = WORKCENTER_FIELDS.find(f => rows.some(r => r && r[f] != null && String(r[f]).trim() !== '')) || null;
        if (!wcField) {
            const keys = Object.keys(rows.find(r => r) || {});
            wcField = keys.find(k => /work.?cent/i.test(k)) || null;
        }
    }

    function wcName(r) {
        if (wcField && r[wcField] != null && String(r[wcField]).trim() !== '') return String(r[wcField]).trim();
        for (const f of WORKCENTER_FIELDS) {
            if (r[f] != null && String(r[f]).trim() !== '') return String(r[f]).trim();
        }
        return 'Not Assigned';
    }

    function isManufacturingRow(r) {
        return Number(r && r.include_item_in_manufacturing || 0) === 1 || String(r && r.manufacturing_item || '').toLowerCase() === 'yes';
    }

    function isPurchaseRow(r) {
        if (r && r.is_purchase_item != null) return Number(r.is_purchase_item) === 1;
        return !isManufacturingRow(r);
    }

    function firstOf(r, fields) {
        for (const f of fields) if (r[f] != null && String(r[f]).trim() !== '') return String(r[f]).trim();
        return '';
    }

    function purKeyOf(r, dim) {
        if (dim === 'supplier') return firstOf(r, SUPPLIER_FIELDS) || 'No Supplier';
        if (dim === 'wc') return wcName(r);
        return firstOf(r, PURCHASE_GROUP_FIELDS) || 'Not Grouped';
    }

    function detectReorderField() {
        const keys = Object.keys(rows.find(r => r) || {});
        reorderField = REORDER_QTY_FIELDS.find(f => keys.includes(f)) || null;
        if (!reorderField) {
            reorderField = keys.find(k => /re-?order/i.test(k) && /(qty|quantity)/i.test(k) && !/point|suggest|required/i.test(k)) || null;
        }
    }

    function rq(r) { return reorderField ? Math.max(0, num(r, reorderField)) : 0; }

    function reorderInfo(r) {
        const rop = num(r, 'reorder_point');
        const av = num(r, 'available_stock');
        const q = rq(r);
        const ams = num(r, 'ams');
        const gap = Math.max(0, rop - av);
        const orders = gap > 0 ? (q > 0 ? Math.ceil(gap / q) : 1) : 0;
        const qty = gap > 0 ? (q > 0 ? orders * q : gap) : 0;
        let status = 'none';
        if (rop > 0) status = av < rop ? 'now' : (av < rop * 1.25 ? 'watch' : 'ok');
        const lasts = (q > 0 && ams > 0) ? q / ams : null;
        let fit = null;
        if (lasts != null) fit = lasts < 1 ? 'small' : (lasts <= 6 ? 'ok' : (lasts <= 12 ? 'large' : 'huge'));
        return { rop: rop, av: av, q: q, gap: gap, orders: orders, qty: qty, status: status, lasts: lasts, fit: fit };
    }

    function metricVal(r, m) { return m === 'suggested_order_qty' ? reorderInfo(r).qty : num(r, m); }
    function reorderRows(data) { return data.filter(r => reorderInfo(r).gap > 0); }

    function recState(r) {
        const av = num(r, 'available_stock');
        const rop = num(r, 'reorder_point');
        if (av <= 0) return 'zero';
        if (rop > 0 && av < rop) return 'now';
        if (rop > 0 && av < rop * 1.25) return 'watch';
        if (num(r, 'excess_transferable_qty') > 0) return 'excess';
        return 'ok';
    }

    function posKey(r) {
        const rop = num(r, 'reorder_point');
        const av = num(r, 'available_stock');
        if (rop <= 0) return 'pn';
        if (av <= 0) return 'p0';
        const p = av / rop;
        if (p < 0.25) return 'p25';
        if (p < 0.5) return 'p50';
        if (p < 0.75) return 'p75';
        if (p < 1) return 'p100';
        if (p < 1.25) return 'p125';
        if (p < 2) return 'p200';
        return 'p300';
    }

    function coverKey(r) {
        const ams = num(r, 'ams');
        const av = num(r, 'available_stock');
        if (ams <= 0) return 'nd';
        if (av <= 0) return 'zero';
        const c = r.cover_months != null ? num(r, 'cover_months') : av / ams;
        if (c < 1) return 'c1';
        if (c < 3) return 'c3';
        if (c < 6) return 'c6';
        if (c < 12) return 'c12';
        return 'c12p';
    }

    function parseMoves(r) {
        let m = r.transfer_moves;
        if (typeof m === 'string') { try { m = JSON.parse(m); } catch (e) { m = []; } }
        return Array.isArray(m) ? m : [];
    }

    function consolidate(list) {
        const map = new Map();
        const sumF = SUM_FIELDS.concat(reorderField ? [reorderField] : []);
        list.forEach(r => {
            const key = r.item_code || JSON.stringify(r);
            let a = map.get(key);
            if (!a) {
                a = Object.assign({}, r);
                sumF.forEach(f => { a[f] = 0; });
                a.warehouse = 'All Warehouses';
                a.transfer_moves = [];
                map.set(key, a);
            }
            sumF.forEach(f => { a[f] += num(r, f); });
            a.transfer_moves = a.transfer_moves.concat(parseMoves(r));
        });
        return Array.from(map.values()).map(a => {
            const av = num(a, 'available_stock'), ams = num(a, 'ams'), dd = num(a, 'daily_demand');
            a.cover_months = ams > 0 ? av / ams : 0;
            a.days_cover = dd > 0 ? av / dd : 0;
            const rop = num(a, 'reorder_point');
            a.status = av <= 0 ? 'Stock-out' : (rop > 0 && av < rop ? 'Order Now' : (num(a, 'excess_transferable_qty') > 0 ? 'Excess' : 'Healthy'));
            return a;
        });
    }

    function applyView() { rows = viewMode === 'company' ? consolidate(rawRows) : rawRows.slice(); }

    function wcAgg(scope) {
        const g = {};
        rows.forEach(r => {
            if (scope === 'mfg' && !isManufacturingRow(r)) return;
            if (scope === 'buy' && isManufacturingRow(r)) return;
            const n = wcName(r);
            if (!g[n]) {
                g[n] = {
                    name: n, onhand: 0, avail: 0, safety: 0, rop: 0, rqty: 0, sugg: 0, mfg: 0, purchase: 0,
                    items: new Set(), recs: 0, zero: 0, now: 0, watch: 0, excess: 0, ok: 0
                };
            }
            const a = g[n];
            const x = reorderInfo(r);
            a.onhand += num(r, 'on_hand');
            a.avail += num(r, 'available_stock');
            a.safety += num(r, 'safety_stock');
            a.rop += num(r, 'reorder_point');
            a.rqty += x.q;
            a.sugg += x.qty;
            a.mfg += num(r, 'manufacturing_required_qty');
            a.purchase += num(r, 'purchase_required_qty');
            a.items.add(r.item_code);
            a.recs++;
            a[recState(r)]++;
        });
        return Object.values(g).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    }

    function purAgg() {
        const g = {};
        rows.forEach(r => {
            if (!isPurchaseRow(r)) return;
            const n = purKeyOf(r, purDim);
            if (!g[n]) {
                g[n] = {
                    name: n, onhand: 0, avail: 0, safety: 0, rop: 0, rqty: 0, sugg: 0, purchase: 0,
                    items: new Set(), recs: 0, zero: 0, now: 0, watch: 0, excess: 0, ok: 0
                };
            }
            const a = g[n], x = reorderInfo(r);
            a.onhand += num(r, 'on_hand');
            a.avail += num(r, 'available_stock');
            a.safety += num(r, 'safety_stock');
            a.rop += num(r, 'reorder_point');
            a.rqty += x.q;
            a.sugg += x.qty;
            a.purchase += num(r, 'purchase_required_qty');
            a.items.add(r.item_code);
            a.recs++;
            a[recState(r)]++;
        });
        return Object.values(g).sort((a, b) => b.onhand - a.onhand);
    }

    function getMoves() {
        const out = [];
        rows.forEach(r => {
            parseMoves(r).forEach(m => {
                const qty = Number(m.transfer_qty || 0);
                if (qty <= 0 || !m.item_code || !m.from_warehouse || !m.to_warehouse) return;
                out.push({
                    item_code: m.item_code,
                    item_name: m.item_name || '',
                    line: m.item_workcenter || m.workcenter || m.workcenter_place || '',
                    from_warehouse: m.from_warehouse,
                    to_warehouse: m.to_warehouse,
                    transfer_qty: qty,
                    stock_uom: m.stock_uom || ''
                });
            });
        });
        return out;
    }

    function filteredMoves() {
        let data = getMoves();
        if (drill && drill.field === 'wc') data = data.filter(m => (m.line || 'Not Assigned') === drill.value);
        if (drill && drill.field === 'warehouse') data = data.filter(m => m.from_warehouse === drill.value || m.to_warehouse === drill.value);
        if (drill && drill.field === 'item_code') data = data.filter(m => m.item_code === drill.value);
        return data;
    }

    function warehouseNames() {
        const map = {};
        rows.forEach(r => {
            const w = value(r, 'warehouse') || 'Unassigned';
            map[w] = (map[w] || 0) + num(r, 'purchase_required_qty') + num(r, 'manufacturing_required_qty') +
                num(r, 'excess_transferable_qty') + reorderInfo(r).qty;
        });
        return Object.keys(map).sort((a, b) => map[b] - map[a]);
    }

    function smoothPath(p) {
        if (p.length < 2) return '';
        let d = `M${p[0][0]},${p[0][1]}`;
        for (let i = 0; i < p.length - 1; i++) {
            const p0 = p[i - 1] || p[i], p1 = p[i], p2 = p[i + 1], p3 = p[i + 2] || p2;
            const c1x = p1[0] + (p2[0] - p0[0]) / 6, c1y = p1[1] + (p2[1] - p0[1]) / 6;
            const c2x = p2[0] - (p3[0] - p1[0]) / 6, c2y = p2[1] - (p3[1] - p1[1]) / 6;
            d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`;
        }
        return d;
    }

    function donutHTML(parts, label) {
        const totalQty = parts.reduce((s, p) => s + p.qty, 0);
        if (!totalQty) return empty('No data available.');
        let current = 0;
        const stops = [];
        parts.forEach(p => {
            const start = current;
            current += p.qty / totalQty * 100;
            stops.push(`${p.color} ${start}% ${current}%`);
        });
        return `
            <div class="px-donut-layout">
                <div class="px-donut" style="background:conic-gradient(${stops.join(',')})">
                    <div class="px-donut-center"><strong>${cnt(totalQty)}</strong><small>${esc(label)}</small></div>
                </div>
                <div class="px-donut-list">
                    ${parts.map(p => `
                        <div class="px-donut-row" data-drill-tab="${esc(p.tab || '')}" data-drill-abc="${esc(p.filter || '')}"
                            data-drill-risk="${esc(p.risk || '')}" data-drill-label="${esc(p.label)}">
                            <span><i class="px-dot" style="background:${p.color}"></i>${esc(p.label)}</span>
                            <b>${cnt(p.qty)} <small style="color:var(--text-muted);font-weight:500">(${Math.round(p.qty / totalQty * 100)}%)</small></b>
                        </div>`).join('')}
                </div>
            </div>`;
    }

    function columnChart(items, totalCount) {
        const W = 900, H = 310, L = 50, R = 16, T = 38, B = 62;
        const pw = W - L - R, ph = H - T - B;
        const n = items.length;
        const slot = pw / n;
        const bw = Math.min(92, slot * 0.62);
        const max = Math.max(1, ...items.map(i => i.value));
        let body = '';
        [0, 0.5, 1].forEach(p => {
            const y = T + ph - p * ph;
            body += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="px-grid-line"/>
                     <text x="${L - 8}" y="${y + 4}" text-anchor="end">${fmt(Math.round(max * p))}</text>`;
        });
        items.forEach((it, i) => {
            const cx = L + i * slot + slot / 2;
            const x = cx - bw / 2;
            const h = it.value / max * ph;
            const y = T + ph - h;
            const pct = totalCount ? Math.round(it.value / totalCount * 100) : 0;
            body += `
                <g class="px-click" data-bucket="${esc(it.key)}" data-bucket-label="${esc(it.label)}"
                    data-tip="${esc(it.label + ' | ' + fmt(it.value) + ' records | ' + pct + '% of all records')}">
                    <rect x="${cx - slot / 2}" y="${T}" width="${slot}" height="${ph + 40}" fill="transparent"/>
                    <rect x="${x}" y="${y}" width="${bw}" height="${it.value > 0 ? Math.max(3, h) : 0}" rx="8"
                        fill="${it.color}" fill-opacity=".92" class="px-growy"/>
                    <text x="${cx}" y="${y - 19}" text-anchor="middle" class="px-value" data-count="${it.value}" data-dec="0">${fmt(it.value)}</text>
                    <text x="${cx}" y="${y - 6}" text-anchor="middle" font-size="9">${pct}%</text>
                    <text x="${cx}" y="${H - 34}" text-anchor="middle" class="px-value">${esc(it.label)}</text>
                    <text x="${cx}" y="${H - 20}" text-anchor="middle" font-size="9">${esc(it.sub || '')}</text>
                </g>`;
        });
        return `<svg class="px-svg" viewBox="0 0 ${W} ${H}">${body}</svg>`;
    }

    function groupBars(data, defs, attr) {
        const W = 900, left = 175, right = 105, bh = 13, bgap = 4, pad = 20;
        const gh = defs.length * (bh + bgap) + pad;
        const H = data.length * gh + 8;
        const pw = W - left - right;
        const max = Math.max(1, ...data.map(d => Math.max(...defs.map(s => d[s.k]))));
        let body = '';
        data.forEach((d, i) => {
            const y0 = 4 + i * gh;
            const tip = d.name + ' | On Hand ' + fmt(d.onhand) + ' | Available ' + fmt(d.avail) + ' | Safety Stock ' + fmt(d.safety) +
                ' | Reorder Point ' + fmt(d.rop) + ' | Reorder Qty ' + fmt(d.rqty) + ' | ' + fmt(d.items.size) + ' items';
            body += `<g class="px-click" data-${attr}="${esc(d.name)}" data-tip="${esc(tip)}">
                <rect x="0" y="${y0}" width="${W}" height="${gh - 2}" fill="transparent"/>
                <text x="4" y="${y0 + (gh - pad) / 2 + 4}" class="px-value">${esc(trunc(d.name, 24))}</text>
                <text x="4" y="${y0 + (gh - pad) / 2 + 17}" font-size="9">${fmt(d.items.size)} items</text>`;
            defs.forEach((s, si) => {
                const by = y0 + si * (bh + bgap);
                const w = d[s.k] / max * pw;
                body += `<rect x="${left}" y="${by}" width="${Math.max(d[s.k] > 0 ? 2 : 0, w)}" height="${bh}" rx="6"
                        fill="${s.color}" fill-opacity=".92" class="px-grow"/>
                    <text x="${Math.min(left + w + 8, W - 98)}" y="${by + 10.5}" class="px-value"
                        data-count="${d[s.k]}" data-dec="${Number.isInteger(d[s.k]) ? 0 : 2}">${fmt(d[s.k])}</text>`;
            });
            body += `</g><line x1="0" x2="${W}" y1="${y0 + gh - 3}" y2="${y0 + gh - 3}" class="px-grid-line"/>`;
        });
        return `<svg class="px-svg" viewBox="0 0 ${W} ${H}">${body}</svg>`;
    }

    function healthScore() {
        const n = rows.length || 1;
        let zero = 0, reorder = 0, aTot = 0, aRisk = 0, dead = 0, excess = 0;
        rows.forEach(r => {
            const av = num(r, 'available_stock');
            const rop = num(r, 'reorder_point');
            if (av <= 0) zero++;
            else if (av < rop) reorder++;
            if (value(r, 'abc_class').toUpperCase() === 'A') {
                aTot++;
                if (av < num(r, 'safety_stock')) aRisk++;
            }
            if (num(r, 'ams') <= 0 && num(r, 'on_hand') > 0) dead++;
            if (num(r, 'excess_transferable_qty') > 0) excess++;
        });
        let score = 100 - zero / n * 45 - reorder / n * 20 - (aTot ? aRisk / aTot : 0) * 20 - dead / n * 8 - excess / n * 7;
        score = Math.max(0, Math.min(100, Math.round(score)));
        return { score: score, zero: zero, reorder: reorder, aRisk: aRisk, aTotal: aTot, dead: dead, excess: excess, n: n };
    }

    function reorderTotals() {
        let qty = 0, orders = 0, gap = 0, recs = 0, cfg = 0;
        const st = { now: 0, watch: 0, ok: 0, none: 0 };
        const fit = { small: 0, ok: 0, large: 0, huge: 0, na: 0 };
        rows.forEach(r => {
            const i = reorderInfo(r);
            cfg += i.q;
            if (i.gap > 0) { qty += i.qty; orders += i.orders; gap += i.gap; recs++; }
            st[i.status]++;
            fit[i.fit || 'na']++;
        });
        return { qty: qty, orders: orders, gap: gap, recs: recs, cfg: cfg, st: st, fit: fit };
    }

    function renderHero() {
        const rt = reorderTotals();
        const stats = [
            { l: 'Total On Hand', v: total(rows, 'on_hand') },
            { l: 'Safety Stock', v: total(rows, 'safety_stock') },
            { l: 'Target Opening', v: total(rows, 'target_opening_stock') },
            { l: 'Pending SO Demand', v: total(rows, 'pending_so_demand') },
            { l: 'Reorder Qty (configured)', v: rt.cfg },
            { l: 'Suggested Order Now', v: rt.qty },
            { l: 'Records Below Reorder', v: rt.recs }
        ];
        put('#px-hero-stats', stats.map(s => `<div class="px-hstat"><b>${cnt(s.v)}</b><span>${esc(s.l)}</span></div>`).join(''));
    }

    function renderScope() {
        const whs = new Set(rows.map(r => value(r, 'warehouse')));
        const wcs = new Set(rows.map(r => wcName(r)));
        put('#px-scope', `
            <span class="px-mode">${viewMode === 'company' ? 'Company-wise (warehouses combined)' : 'Warehouse-wise'}</span>
            <span><i class="fa fa-database"></i> Analysis covers</span>
            <span><b>${cnt(rows.length)}</b> ${viewMode === 'company' ? 'consolidated item records' : 'item-warehouse records'}</span>
            <span><b>${cnt(uniqueCount(rows))}</b> unique items</span>
            <span><b>${cnt(whs.size)}</b> warehouses</span>
            <span><b>${cnt(wcs.size)}</b> work centers</span>
            <span>Reorder qty column: <b>${esc(reorderField || 'not found')}</b></span>
            <span>Work center column: <b>${esc(wcField || 'not found')}</b></span>
        `);
    }

    function renderKPIs() {
        const moves = getMoves();
        const rt = reorderTotals();
        const hs = healthScore();
        const cards = [
            { label: 'Unique Items', v: cnt(uniqueCount(rows)), note: rows.length + ' records', icon: 'fa-cubes', color: C.blue },
            { label: 'Total On Hand', v: cnt(total(rows, 'on_hand')), note: 'Across all warehouses', icon: 'fa-database', color: C.green, click: 'all' },
            { label: 'Safety Stock', v: cnt(total(rows, 'safety_stock')), note: 'Total configured', icon: 'fa-shield', color: C.orange, click: 'all' },
            { label: 'Reorder Qty', v: cnt(rt.cfg), note: 'Configured order quantity (sum)', icon: 'fa-repeat', color: C.cyan, click: 'reorder' },
            { label: 'Suggested Order Now', v: cnt(rt.qty), note: fmt(rt.recs) + ' records · ' + fmt(rt.orders) + ' reorder lots', icon: 'fa-refresh', color: C.cyan, click: 'reorder', hot: true },
            { label: 'Purchase Required', v: cnt(total(rows, 'purchase_required_qty')), note: uniqueCount(rows.filter(r => num(r, 'purchase_required_qty') > 0)) + ' items to buy', icon: 'fa-shopping-cart', color: C.purple, click: 'purchase' },
            { label: 'Manufacturing Required', v: cnt(total(rows, 'manufacturing_required_qty')), note: uniqueCount(rows.filter(r => num(r, 'manufacturing_required_qty') > 0)) + ' items to make', icon: 'fa-industry', color: C.blue, click: 'manufacturing' },
            { label: 'Target Opening Stock', v: cnt(total(rows, 'target_opening_stock')), note: 'Planned opening quantity from report', icon: 'fa-bullseye', color: C.orange, click: 'all' },
            { label: 'Pending Sales Order Demand', v: cnt(total(rows, 'pending_so_demand')), note: uniqueCount(rows.filter(r => num(r, 'pending_so_demand') > 0)) + ' items with open SO demand', icon: 'fa-file-text-o', color: C.red, click: 'all' },
            { label: 'Transfer Quantity', v: cnt(moves.reduce((s, m) => s + m.transfer_qty, 0)), note: moves.length + ' recommended movements', icon: 'fa-exchange', color: C.green, click: 'transfers' },
            { label: 'Excess Stock Items', v: cnt(uniqueCount(rows.filter(r => num(r, 'excess_transferable_qty') > 0))), note: 'Potential transfer sources', icon: 'fa-archive', color: C.orange, click: 'excess' },
            {
                label: 'Health Score', v: cnt(hs.score) + '<span style="font-size:14px;color:var(--text-muted)">/100</span>',
                note: 'Composite inventory health', icon: 'fa-heartbeat',
                color: hs.score >= 75 ? C.green : (hs.score >= 50 ? C.orange : C.red)
            }
        ];
        put('#px-kpis', cards.map((c, i) => `
            <div class="px-kpi ${c.hot ? 'hot' : ''} ${c.click ? 'click' : ''}" ${c.click ? `data-kpi-tab="${c.click}"` : ''} style="--kpi-color:${c.color};--i:${i}">
                <div class="px-kpi-top"><div class="px-kpi-label">${esc(c.label)}</div><div class="px-kpi-icon"><i class="fa ${c.icon}"></i></div></div>
                <div class="px-kpi-value">${c.v}</div>
                <div class="px-kpi-note">${esc(c.note)}</div>
            </div>`).join(''));
    }

    function renderGauge() {
        const h = healthScore();
        const s = h.score;
        const color = s >= 75 ? C.green : (s >= 50 ? C.orange : C.red);
        const grade = s >= 75 ? 'Healthy' : (s >= 50 ? 'Needs Attention' : 'Critical');
        put('#px-gauge', `
            <div class="px-gauge-wrap">
                <svg class="px-svg" viewBox="0 0 260 165" style="max-width:310px;margin:0 auto">
                    <defs>
                        <linearGradient id="pxg-grad" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stop-color="${C.red}"/><stop offset="50%" stop-color="${C.orange}"/><stop offset="100%" stop-color="${C.green}"/>
                        </linearGradient>
                        <filter id="pxg-glow" x="-20%" y="-20%" width="140%" height="160%">
                            <feDropShadow dx="0" dy="4" stdDeviation="5" flood-color="${color}" flood-opacity=".45"/>
                        </filter>
                    </defs>
                    <path d="M30,130 A100,100 0 0 1 230,130" pathLength="100" fill="none" stroke="var(--subtle-fg)" stroke-width="18" stroke-linecap="round"/>
                    <path class="px-dial" d="M30,130 A100,100 0 0 1 230,130" pathLength="100" fill="none" stroke="url(#pxg-grad)" stroke-width="18"
                        stroke-linecap="round" stroke-dasharray="${s} 100" filter="url(#pxg-glow)"/>
                    <text x="130" y="112" text-anchor="middle" class="px-value" style="font-size:40px;font-weight:850" data-count="${s}" data-dec="0">${s}</text>
                    <text x="130" y="130" text-anchor="middle" font-size="10">out of 100</text>
                    <text x="30" y="152" text-anchor="middle" font-size="9">0</text>
                    <text x="230" y="152" text-anchor="middle" font-size="9">100</text>
                </svg>
                <div class="px-gauge-grade" style="color:${color}">${grade}</div>
                <div class="px-gauge-stats">
                    <div data-gauge-risk="zero"><b style="color:${C.red}">${cnt(h.zero)}</b>Zero-stock records</div>
                    <div data-gauge-risk="reorder"><b style="color:${C.orange}">${cnt(h.reorder)}</b>Below reorder</div>
                    <div data-gauge-risk="a-risk"><b style="color:${C.red}">${cnt(h.aRisk)}</b>A-class below safety</div>
                </div>
            </div>`);
    }

    function paretoPct() {
        const items = uniqueItems(rows).map(r => num(r, 'company_ams')).filter(v => v > 0).sort((a, b) => b - a);
        if (items.length < 3) return null;
        const totalAms = items.reduce((s, v) => s + v, 0);
        let c = 0, n80 = items.length;
        for (let i = 0; i < items.length; i++) {
            c += items[i];
            if (c / totalAms >= 0.8) { n80 = i + 1; break; }
        }
        return Math.round(n80 / items.length * 100);
    }

    function buildInsights() {
        const out = [];
        const h = healthScore();
        const moves = getMoves();
        const rt = reorderTotals();
        const purchaseTotal = total(rows, 'purchase_required_qty');

        if (rt.recs) {
            out.push({
                icon: 'fa-refresh', color: C.cyan, title: fmt(rt.recs) + ' records need a reorder now',
                text: 'Suggested order: ' + fmt(rt.qty) + ' units in ' + fmt(rt.orders) + ' reorder lots' +
                    (reorderField ? '.' : ' (reorder quantity column not found, using the shortfall).'),
                act: { type: 'tab', val: 'reorder' }
            });
        }

        const wcs = wcAgg('all').filter(d => d.safety > 0);
        const under = wcs.filter(d => d.avail < d.safety);
        if (under.length) {
            const low = under.slice().sort((a, b) => a.avail / a.safety - b.avail / b.safety)[0];
            out.push({
                icon: 'fa-industry', color: C.red,
                title: fmt(under.length) + ' of ' + fmt(wcs.length) + ' work centers are below safety stock',
                text: 'Weakest: ' + low.name + ' with ' + Math.round(low.avail / low.safety * 100) + '% of safety stock available.',
                act: { type: 'wc', val: low.name }
            });
        }

        if (h.zero) {
            out.push({
                icon: 'fa-ban', color: C.red, title: fmt(h.zero) + ' records have zero stock',
                text: Math.round(h.zero / h.n * 100) + '% of all item-warehouse records cannot be issued right now.',
                act: { type: 'risk', val: 'zero' }
            });
        }

        if (h.aRisk) {
            out.push({
                icon: 'fa-exclamation-triangle', color: C.orange, title: fmt(h.aRisk) + ' A-class records below safety stock',
                text: 'Of ' + fmt(h.aTotal) + ' high-consumption records, these carry the biggest service risk.',
                act: { type: 'risk', val: 'a-risk' }
            });
        }

        if (reorderField && rt.fit.small) {
            out.push({
                icon: 'fa-compress', color: C.orange, title: fmt(rt.fit.small) + ' reorder quantities are too small',
                text: 'One reorder covers less than 1 month of sales. Consider raising these to cut order frequency.',
                act: { type: 'risk', val: 'rq-small' }
            });
        }

        if (reorderField && rt.fit.huge) {
            out.push({
                icon: 'fa-expand', color: C.purple, title: fmt(rt.fit.huge) + ' reorder quantities are oversized',
                text: 'One reorder covers more than 12 months of sales. This ties up cash and storage.',
                act: { type: 'risk', val: 'rq-huge' }
            });
        }

        const byItem = {};
        rows.forEach(r => {
            const k = value(r, 'item_code');
            if (!k) return;
            if (!byItem[k]) byItem[k] = { code: k, purchase: 0 };
            byItem[k].purchase += num(r, 'purchase_required_qty');
        });
        const topP = Object.values(byItem).sort((a, b) => b.purchase - a.purchase)[0];
        if (topP && topP.purchase > 0) {
            const share = purchaseTotal > 0 ? Math.round(topP.purchase / purchaseTotal * 100) : 0;
            out.push({
                icon: 'fa-shopping-cart', color: C.blue, title: 'Largest purchase driver: ' + topP.code,
                text: fmt(topP.purchase) + ' units to buy' + (share ? ' (' + share + '% of total purchase requirement).' : '.'),
                act: { type: 'item', val: topP.code }
            });
        }

        if (moves.length) {
            const lanes = {};
            moves.forEach(m => {
                const k = m.from_warehouse + '||' + m.to_warehouse;
                if (!lanes[k]) lanes[k] = { from: m.from_warehouse, to: m.to_warehouse, qty: 0, n: 0 };
                lanes[k].qty += m.transfer_qty;
                lanes[k].n++;
            });
            const top = Object.values(lanes).sort((a, b) => b.qty - a.qty)[0];
            out.push({
                icon: 'fa-exchange', color: C.green, title: 'Busiest transfer lane',
                text: top.from + ' → ' + top.to + ': ' + fmt(top.qty) + ' units across ' + top.n + ' item movements.',
                act: { type: 'warehouse', val: top.from }
            });
        }

        const ex = total(rows, 'excess_transferable_qty');
        if (ex > 0) {
            out.push({
                icon: 'fa-archive', color: C.purple, title: 'Excess stock can be redistributed',
                text: fmt(ex) + ' units are transferable versus ' + fmt(purchaseTotal) + ' units to purchase. Move stock before buying.',
                act: { type: 'tab', val: 'excess' }
            });
        }

        if (h.dead) {
            out.push({
                icon: 'fa-clock-o', color: C.muted, title: fmt(h.dead) + ' dead-stock records',
                text: 'On-hand stock with no consumption. Candidates for liquidation, return or write-off.',
                act: { type: 'tab', val: 'dead' }
            });
        }

        const pct = paretoPct();
        if (pct != null) {
            out.push({
                icon: 'fa-line-chart', color: C.cyan, title: pct + '% of items drive 80% of demand',
                text: 'Focus forecasting and safety-stock reviews on this vital few.',
                act: { type: 'tab', val: 'abc' }
            });
        }
        return out.slice(0, 8);
    }

    function renderInsights() {
        insightList = buildInsights();
        if (!insightList.length) { put('#px-insights', empty('No notable findings. Inventory looks balanced.')); return; }
        put('#px-insights', `<div class="px-insights">${insightList.map((x, i) => `
            <div class="px-insight" data-insight="${i}" style="--ins-color:${x.color}">
                <div class="px-insight-icon"><i class="fa ${x.icon}"></i></div>
                <div><div class="px-insight-title">${esc(x.title)}</div><div class="px-insight-text">${esc(x.text)}</div></div>
            </div>`).join('')}</div>`);
    }

    function renderWcChips() {
        $('#px-wc-chips').html(WC_SERIES.map(s => `
            <span class="px-chip ${wcSeries[s.k] ? 'active' : ''}" data-wcs="${s.k}" style="--chip:${s.color}"><i></i>${esc(s.label)}</span>`).join(''));
        $('#px-wc-scope button').removeClass('active');
        $(`#px-wc-scope button[data-scope="${wcScope}"]`).addClass('active');
    }

    function renderWcChart() {
        renderWcChips();
        const data = wcAgg(wcScope);
        const defs = WC_SERIES.filter(s => wcSeries[s.k]);
        if (!data.length) { put('#px-wc-chart', empty('No work center data for this selection.')); return; }
        if (!defs.length) { put('#px-wc-chart', empty('Select at least one measure above.')); return; }
        put('#px-wc-chart', groupBars(data, defs, 'drill-wc'));
    }

    const STATUS_SEG = [
        { k: 'zero', c: C.red, l: 'zero stock' }, { k: 'now', c: C.orange, l: 'below reorder' },
        { k: 'watch', c: C.yellow, l: 'watch' }, { k: 'excess', c: C.purple, l: 'excess' }, { k: 'ok', c: C.green, l: 'healthy' }
    ];

    function scoreCard(d, i, attr, statsHtml) {
        const ratio = d.safety > 0 ? d.avail / d.safety * 100 : null;
        const pct = ratio == null ? 0 : Math.max(0, Math.min(100, Math.round(ratio)));
        const col = ratio == null ? C.muted : (ratio >= 100 ? C.green : (ratio >= 50 ? C.orange : C.red));
        const tot = d.recs || 1;
        return `
        <div class="px-wc-card" data-${attr}="${esc(d.name)}" style="--wc:${col};animation-delay:${i * 40}ms">
            <div class="px-wc-top">
                <div style="min-width:0">
                    <div class="px-wc-name">${esc(d.name)}</div>
                    <div class="px-wc-sub">${fmt(d.items.size)} items · ${fmt(d.recs)} records</div>
                </div>
                <div class="px-ring" title="Available as % of safety stock">
                    <svg viewBox="0 0 44 44">
                        <circle cx="22" cy="22" r="18" fill="none" stroke="var(--subtle-fg)" stroke-width="5"/>
                        <circle class="px-dial" cx="22" cy="22" r="18" fill="none" stroke="${col}" stroke-width="5" stroke-linecap="round"
                            pathLength="100" stroke-dasharray="${pct} 100" transform="rotate(-90 22 22)"/>
                    </svg>
                    <b>${ratio == null ? '–' : cnt(Math.round(ratio), '%')}</b>
                </div>
            </div>
            <div class="px-wc-stats">${statsHtml}</div>
            <div class="px-wc-bar">${STATUS_SEG.map(s => `<i style="width:${d[s.k] / tot * 100}%;background:${s.c}" title="${d[s.k]} ${s.l}"></i>`).join('')}</div>
            <div class="px-wc-foot">${fmt(d.zero)} zero stock · ${fmt(d.now)} below reorder · ${fmt(d.watch)} watch · ${fmt(d.ok + d.excess)} healthy/excess</div>
        </div>`;
    }

    function renderWcCards() {
        const data = wcAgg(wcScope);
        if (!data.length) { put('#px-wc-cards', empty('No work center data for this selection.')); return; }
        put('#px-wc-cards', `<div class="px-wc-grid">${data.map((d, i) => scoreCard(d, i, 'drill-wc', `
            <div>On Hand<b>${cnt(d.onhand)}</b></div><div>Safety Stock<b>${cnt(d.safety)}</b></div>
            <div>Reorder Qty<b>${reorderField ? cnt(d.rqty) : 'n/a'}</b></div><div>Reorder Point<b>${cnt(d.rop)}</b></div>
            <div>Suggested Order<b>${cnt(d.sugg)}</b></div><div>Mfg Required<b>${cnt(d.mfg)}</b></div>`)).join('')}</div>`);
    }

    function renderPurSection() {
        const pr = rows.filter(isPurchaseRow);
        const below = pr.filter(r => reorderInfo(r).gap > 0);
        const sugg = below.reduce((s, r) => s + reorderInfo(r).qty, 0);
        const kp = [
            { l: 'Purchase Items', v: uniqueCount(pr), c: C.purple },
            { l: 'On Hand', v: total(pr, 'on_hand'), c: C.green },
            { l: 'Safety Stock', v: total(pr, 'safety_stock'), c: C.orange },
            { l: 'Reorder Point', v: total(pr, 'reorder_point'), c: C.blue },
            { l: 'Reorder Qty', v: pr.reduce((s, r) => s + rq(r), 0), c: C.cyan },
            { l: 'Below Reorder Point', v: below.length, c: C.red },
            { l: 'Suggested Order', v: sugg, c: C.cyan },
            { l: 'Purchase Required', v: total(pr, 'purchase_required_qty'), c: C.purple }
        ];
        put('#px-pur-kpis', kp.map((k, i) => `
            <div class="px-kpi" style="--kpi-color:${k.c};--i:${i};min-height:96px">
                <div class="px-kpi-label">${esc(k.l)}</div>
                <div class="px-kpi-value" style="font-size:23px">${cnt(k.v)}</div>
            </div>`).join(''));

        $('#px-pur-chips').html(WC_SERIES.map(s => `
            <span class="px-chip ${purSeries[s.k] ? 'active' : ''}" data-purs="${s.k}" style="--chip:${s.color}"><i></i>${esc(s.label)}</span>`).join(''));
        $('#px-pur-dim button').removeClass('active');
        $(`#px-pur-dim button[data-pdim="${purDim}"]`).addClass('active');

        const data = purAgg();
        const defs = WC_SERIES.filter(s => purSeries[s.k]);
        if (!data.length) {
            put('#px-pur-chart', empty('No purchase items found. If your report marks them with a field, edit isPurchaseRow().'));
            put('#px-pur-cards', '');
            return;
        }
        put('#px-pur-chart', defs.length ? groupBars(data, defs, 'drill-pg') : empty('Select at least one measure above.'));
        put('#px-pur-cards', `<div class="px-wc-grid">${data.map((d, i) => scoreCard(d, i, 'drill-pg', `
            <div>On Hand<b>${cnt(d.onhand)}</b></div><div>Safety Stock<b>${cnt(d.safety)}</b></div>
            <div>Reorder Qty<b>${reorderField ? cnt(d.rqty) : 'n/a'}</b></div><div>Reorder Point<b>${cnt(d.rop)}</b></div>
            <div>Suggested Order<b>${cnt(d.sugg)}</b></div><div>Purchase Req.<b>${cnt(d.purchase)}</b></div>`)).join('')}</div>`);
    }

    function renderPosChart() {
        const counts = {};
        POS_BUCKETS.forEach(b => { counts[b.k] = 0; });
        rows.forEach(r => { counts[posKey(r)]++; });
        put('#px-pos-chart', columnChart(POS_BUCKETS.map(b => ({ key: 'pp-' + b.k, label: b.label, sub: b.sub, color: b.color, value: counts[b.k] })), rows.length));
    }

    function renderReorderStatus() {
        const t = reorderTotals();
        put('#px-reorder-status', donutHTML([
            { label: 'Order Now', qty: t.st.now, color: C.red, tab: 'reorder', risk: 'rs-now' },
            { label: 'Watch', qty: t.st.watch, color: C.yellow, tab: 'all', risk: 'rs-watch' },
            { label: 'Comfortable', qty: t.st.ok, color: C.green, tab: 'all', risk: 'rs-ok' },
            { label: 'No reorder point', qty: t.st.none, color: C.muted, tab: 'all', risk: 'rs-none' }
        ], 'Records'));
    }

    function renderReorderFit() {
        if (!reorderField) { put('#px-reorder-fit', empty('Reorder quantity column was not found in the report result.')); return; }
        const t = reorderTotals();
        put('#px-reorder-fit', donutHTML([
            { label: 'Too small (< 1 month)', qty: t.fit.small, color: C.orange, tab: 'all', risk: 'rq-small' },
            { label: 'Right-sized (1–6 months)', qty: t.fit.ok, color: C.green, tab: 'all', risk: 'rq-ok' },
            { label: 'Large (6–12 months)', qty: t.fit.large, color: C.blue, tab: 'all', risk: 'rq-large' },
            { label: 'Oversized (> 12 months)', qty: t.fit.huge, color: C.purple, tab: 'all', risk: 'rq-huge' },
            { label: 'No reorder qty / no demand', qty: t.fit.na, color: C.muted, tab: 'all', risk: 'rq-na' }
        ], 'Records'));
    }

    function renderReorderWH() {
        const agg = {};
        rows.forEach(r => {
            const w = value(r, 'warehouse') || 'Unassigned';
            if (!agg[w]) agg[w] = { s: 0, p: 0 };
            agg[w].s += reorderInfo(r).qty;
            agg[w].p += num(r, 'purchase_required_qty');
        });
        const names = Object.keys(agg).sort((a, b) => (agg[b].s + agg[b].p) - (agg[a].s + agg[a].p));
        if (!names.length) { put('#px-reorder-wh', empty('No warehouse data.')); return; }
        const width = 900, left = 215, right = 95, rowH = 54;
        const height = names.length * rowH + 12;
        const plotW = width - left - right;
        const max = Math.max(1, ...names.map(w => Math.max(agg[w].s, agg[w].p)));
        let body = '';
        names.forEach((w, i) => {
            const y = 6 + i * rowH;
            const ws = agg[w].s / max * plotW;
            const wp = agg[w].p / max * plotW;
            body += `
                <g class="px-click" data-stack-wh="${esc(w)}" data-tip="${esc(w + ' | Suggested reorder ' + fmt(agg[w].s) + ' | Purchase required ' + fmt(agg[w].p))}">
                    <rect x="0" y="${y}" width="${width}" height="${rowH - 4}" fill="transparent"/>
                    <text x="4" y="${y + 24}" class="px-value">${esc(trunc(w, 32))}</text>
                    <rect x="${left}" y="${y + 6}" width="${Math.max(agg[w].s > 0 ? 2 : 0, ws)}" height="14" rx="6" class="px-grow" fill="${C.blue}"/>
                    <text x="${Math.min(left + ws + 8, width - 88)}" y="${y + 17}" class="px-value" data-count="${agg[w].s}" data-dec="${Number.isInteger(agg[w].s) ? 0 : 2}">${fmt(agg[w].s)}</text>
                    <rect x="${left}" y="${y + 25}" width="${Math.max(agg[w].p > 0 ? 2 : 0, wp)}" height="14" rx="6" class="px-grow" fill="${C.purple}"/>
                    <text x="${Math.min(left + wp + 8, width - 88)}" y="${y + 36}" class="px-value" data-count="${agg[w].p}" data-dec="${Number.isInteger(agg[w].p) ? 0 : 2}">${fmt(agg[w].p)}</text>
                </g>`;
        });
        put('#px-reorder-wh', `<svg class="px-svg" viewBox="0 0 ${width} ${height}">${body}</svg>`);
    }

    function renderReorderList() {
        const pctOf = r => { const x = reorderInfo(r); return x.rop > 0 ? x.av / x.rop : 0; };
        const abcRank = r => { const c = value(r, 'abc_class').toUpperCase(); return c === 'A' ? 0 : (c === 'B' ? 1 : (c === 'C' ? 2 : 3)); };
        const sorters = {
            gap: (a, b) => reorderInfo(b).gap - reorderInfo(a).gap,
            pct: (a, b) => pctOf(a) - pctOf(b),
            qty: (a, b) => reorderInfo(b).qty - reorderInfo(a).qty,
            abc: (a, b) => (abcRank(a) - abcRank(b)) || (reorderInfo(b).gap - reorderInfo(a).gap)
        };
        const list = reorderRows(rows).sort(sorters[rpSort] || sorters.gap);
        $('#px-rp-sort button').removeClass('active');
        $(`#px-rp-sort button[data-rps="${rpSort}"]`).addClass('active');
        if (!list.length) {
            $('#px-reorder-list').html(empty('No record is below its reorder point.'));
            $('#px-reorder-more').empty();
            return;
        }
        const shown = list.slice(0, rpLimit);
        $('#px-reorder-list').html(`<div class="px-rp">${shown.map((r, i) => {
            const x = reorderInfo(r);
            const scale = Math.max(x.rop, x.av, 1) * 1.1;
            const fillW = Math.max(0, x.av) / scale * 100;
            const markX = x.rop / scale * 100;
            const col = x.av <= 0 ? C.red : C.orange;
            const pc = x.rop > 0 ? Math.round(x.av / x.rop * 100) : 0;
            return `
            <div class="px-rp-row" data-item-drill="${esc(value(r, 'item_code'))}"
                data-tip="${esc(value(r, 'item_code') + ' · ' + value(r, 'item_name') + ' | ' + value(r, 'warehouse') +
                    ' | Work center ' + wcName(r) + ' | On hand ' + fmt(num(r, 'on_hand')) + ' | Available ' + fmt(x.av) +
                    ' | Safety stock ' + fmt(num(r, 'safety_stock')) + ' | Reorder point ' + fmt(x.rop) +
                    ' | Reorder qty ' + fmt(x.q) + ' | Shortfall ' + fmt(x.gap))}">
                <div class="px-rank">${i + 1}</div>
                <div class="px-rp-name">${esc(value(r, 'item_code'))} ${badge(value(r, 'abc_class'))}
                    <small>${esc(value(r, 'item_name'))} · ${warehouseLink(value(r, 'warehouse'))}</small></div>
                <div class="px-rp-bar">
                    <div class="px-rp-track">
                        <div class="px-rp-fill" style="width:${fillW}%;background:${col}"></div>
                        <div class="px-rp-mark" style="left:calc(${markX}% - 1px)"></div>
                    </div>
                    <div class="px-rp-meta">Available <b>${fmt(x.av)}</b> (${pc}% of reorder point) · Reorder point <b>${fmt(x.rop)}</b> ·
                        Reorder qty <b>${reorderField ? fmt(x.q) : 'n/a'}</b></div>
                </div>
                <div class="px-rp-val" style="color:${C.cyan}">${fmt(x.qty)}<small>${x.orders} lot${x.orders === 1 ? '' : 's'} to order</small></div>
            </div>`;
        }).join('')}</div>`);
        $('#px-reorder-more').html(`
            <span>Showing <b>${fmt(shown.length)}</b> of <b>${fmt(list.length)}</b> records below reorder point</span>
            ${shown.length < list.length ? `<button class="btn btn-default btn-xs" id="px-rp-more">Show 50 more</button>
                <button class="btn btn-default btn-xs" id="px-rp-all">Show all</button>` : ''}`);
    }

    function renderActionChart() {
        put('#px-action-chart', donutHTML([
            { label: 'Purchase', qty: total(rows, 'purchase_required_qty'), color: C.blue, tab: 'purchase' },
            { label: 'Manufacturing', qty: total(rows, 'manufacturing_required_qty'), color: C.purple, tab: 'manufacturing' }
        ], 'Total Qty'));
    }

    function renderHealthChart() {
        const c = { zero: 0, now: 0, watch: 0, excess: 0, ok: 0 };
        rows.forEach(r => { c[recState(r)]++; });
        put('#px-health-chart', donutHTML([
            { label: 'Zero stock', qty: c.zero, color: C.red, tab: 'all', risk: 'st-zero' },
            { label: 'Below reorder', qty: c.now, color: C.orange, tab: 'all', risk: 'st-now' },
            { label: 'Watch (near reorder)', qty: c.watch, color: C.yellow, tab: 'all', risk: 'st-watch' },
            { label: 'Excess', qty: c.excess, color: C.purple, tab: 'all', risk: 'st-excess' },
            { label: 'Healthy', qty: c.ok, color: C.green, tab: 'all', risk: 'st-ok' }
        ], 'Records'));
    }

    function renderTransferChart() {
        const moves = getMoves();
        if (!moves.length) { put('#px-transfer-chart', empty('No transfer movements recommended.')); return; }
        const grouped = {};
        moves.forEach(m => {
            const key = m.from_warehouse + '||' + m.to_warehouse;
            if (!grouped[key]) grouped[key] = { from: m.from_warehouse, to: m.to_warehouse, qty: 0, count: 0 };
            grouped[key].qty += m.transfer_qty;
            grouped[key].count++;
        });
        const data = Object.values(grouped).sort((a, b) => b.qty - a.qty);
        const max = Math.max(1, data[0].qty);
        put('#px-transfer-chart', `<div class="px-flow-list">${data.map(m => `
            <div class="px-flow-row" data-drill-warehouse="${esc(m.from)}" title="Click to inspect movements">
                <div class="px-flow-node"><small>SOURCE</small>${esc(m.from)}</div>
                <div class="px-flow-arrow"><i class="fa fa-long-arrow-right"></i></div>
                <div class="px-flow-node"><small>DESTINATION</small>${esc(m.to)}</div>
                <div class="px-flow-qty">${cnt(m.qty)}<small>${m.count} item movements</small></div>
                <div class="px-flow-bar" style="width:${Math.max(3, m.qty / max * 100)}%"></div>
            </div>`).join('')}</div>`);
    }

    function renderStackChart() {
        const whs = warehouseNames();
        if (!whs.length) { put('#px-stack-chart', empty('No warehouse data available.')); return; }
        const agg = {};
        whs.forEach(w => { agg[w] = { r: 0, p: 0, m: 0, e: 0 }; });
        rows.forEach(r => {
            const w = value(r, 'warehouse') || 'Unassigned';
            if (!agg[w]) return;
            agg[w].r += reorderInfo(r).qty;
            agg[w].p += num(r, 'purchase_required_qty');
            agg[w].m += num(r, 'manufacturing_required_qty');
            agg[w].e += num(r, 'excess_transferable_qty');
        });
        const sum = w => agg[w].r + agg[w].p + agg[w].m + agg[w].e;
        const order = whs.slice().sort((a, b) => sum(b) - sum(a));
        const width = 900, left = 215, right = 95, rowH = 44, top = 6;
        const height = top + order.length * rowH + 8;
        const plotW = width - left - right;
        const max = Math.max(1, ...order.map(sum));
        const segs = [{ k: 'r', c: C.cyan }, { k: 'p', c: C.blue }, { k: 'm', c: C.purple }, { k: 'e', c: C.green }];
        let body = '';
        order.forEach((w, i) => {
            const y = top + i * rowH;
            let x = left;
            body += `<g class="px-click" data-stack-wh="${esc(w)}"
                data-tip="${esc(w + ' | Reorder ' + fmt(agg[w].r) + ' | Purchase ' + fmt(agg[w].p) + ' | Manufacturing ' + fmt(agg[w].m) + ' | Excess ' + fmt(agg[w].e))}">
                <text x="4" y="${y + 24}" class="px-value">${esc(trunc(w, 32))}</text>
                <rect x="${left}" y="${y + 8}" width="${plotW}" height="20" rx="9" fill="var(--subtle-fg)"/>`;
            segs.forEach(s => {
                const wd = agg[w][s.k] / max * plotW;
                if (wd <= 0) return;
                body += `<rect x="${x}" y="${y + 8}" width="${wd}" height="20" rx="5" fill="${s.c}" fill-opacity=".92" class="px-grow"/>`;
                x += wd;
            });
            body += `<text x="${Math.min(x + 10, width - 85)}" y="${y + 23}" class="px-value" data-count="${sum(w)}" data-dec="${Number.isInteger(sum(w)) ? 0 : 2}">${fmt(sum(w))}</text></g>`;
        });
        put('#px-stack-chart', `<svg class="px-svg" viewBox="0 0 ${width} ${height}">${body}</svg>`);
    }

    function cellKey(r, dim) { return dim === 'line' ? wcName(r) : (value(r, 'warehouse') || 'Unassigned'); }

    function renderHeatChart() {
        const classes = ['A', 'B', 'C'];
        const tot = {};
        rows.forEach(r => {
            const k = cellKey(r, heatDim);
            tot[k] = (tot[k] || 0) + Math.abs(metricVal(r, heatMetric));
        });
        const keys = Object.keys(tot).sort((a, b) => tot[b] - tot[a]);
        if (!keys.length) { $('#px-heat-chart').html(empty('No data available.')); return; }
        const grid = {};
        keys.forEach(k => { grid[k] = { A: 0, B: 0, C: 0, T: 0 }; });
        rows.forEach(r => {
            const k = cellKey(r, heatDim);
            const v = metricVal(r, heatMetric);
            const c = value(r, 'abc_class').toUpperCase();
            grid[k].T += v;
            if (classes.includes(c)) grid[k][c] += v;
        });
        let max = 0;
        keys.forEach(k => classes.forEach(c => { max = Math.max(max, grid[k][c]); }));
        max = max || 1;
        const colTot = { A: 0, B: 0, C: 0, T: 0 };
        keys.forEach(k => { classes.forEach(c => { colTot[c] += grid[k][c]; }); colTot.T += grid[k].T; });
        const mcolor = {
            suggested_order_qty: C.cyan, on_hand: C.green, safety_stock: C.orange,
            purchase_required_qty: C.blue, manufacturing_required_qty: C.purple, excess_transferable_qty: C.green
        }[heatMetric] || C.blue;
        const labelW = 215, cellW = 170, totW = 120, cellH = 42, gap = 6, topH = 32;
        const width = labelW + classes.length * (cellW + gap) + totW + 10;
        const height = topH + (keys.length + 1) * (cellH + gap) + 8;
        const totX = labelW + classes.length * (cellW + gap);
        let body = '';
        classes.forEach((c, ci) => {
            body += `<text x="${labelW + ci * (cellW + gap) + cellW / 2}" y="20" text-anchor="middle" class="px-value">Class ${c}</text>`;
        });
        body += `<text x="${totX + totW / 2}" y="20" text-anchor="middle" class="px-value">Total</text>`;
        keys.forEach((k, ki) => {
            const y = topH + ki * (cellH + gap);
            body += `<text x="4" y="${y + cellH / 2 + 4}" class="px-value">${esc(trunc(k, 30))}</text>`;
            classes.forEach((c, ci) => {
                const v = grid[k][c];
                const x = labelW + ci * (cellW + gap);
                const inten = v > 0 ? v / max : 0;
                const op = v > 0 ? 0.12 + inten * 0.84 : 0.05;
                body += `
                    <g class="px-click px-cell" data-heat-key="${esc(k)}" data-heat-dim="${heatDim}" data-heat-abc="${c}" data-tip="${esc(k + ' | Class ' + c + ' | ' + fmt(v))}">
                        <rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="9" fill="${mcolor}" fill-opacity="${op}" stroke="${mcolor}" stroke-opacity=".3"/>
                        <text x="${x + cellW / 2}" y="${y + cellH / 2 + 4}" class="px-cell-text" ${inten > 0.55 ? 'style="fill:#fff"' : ''}>${v ? fmt(v) : '–'}</text>
                    </g>`;
            });
            body += `<text x="${totX + totW / 2}" y="${y + cellH / 2 + 4}" text-anchor="middle" class="px-value">${fmt(grid[k].T)}</text>`;
        });
        const ty = topH + keys.length * (cellH + gap);
        body += `<text x="4" y="${ty + cellH / 2 + 4}" class="px-value">Total (all rows)</text>`;
        classes.forEach((c, ci) => {
            body += `<text x="${labelW + ci * (cellW + gap) + cellW / 2}" y="${ty + cellH / 2 + 4}" text-anchor="middle" class="px-value">${fmt(colTot[c])}</text>`;
        });
        body += `<text x="${totX + totW / 2}" y="${ty + cellH / 2 + 4}" text-anchor="middle" class="px-value">${fmt(colTot.T)}</text>`;
        $('#px-heat-chart').html(`<svg class="px-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Concentration heatmap">${body}</svg>`);
        $('#px-heat-seg button').removeClass('active');
        $(`#px-heat-seg button[data-heat="${heatMetric}"]`).addClass('active');
        $('#px-heat-dim button').removeClass('active');
        $(`#px-heat-dim button[data-dim="${heatDim}"]`).addClass('active');
    }

    function renderABCChart() {
        const items = uniqueItems(rows);
        const cls = r => { const c = value(r, 'abc_class').toUpperCase(); return (c === 'A' || c === 'B' || c === 'C') ? c : '-'; };
        const counts = { A: 0, B: 0, C: 0, '-': 0 };
        items.forEach(r => { counts[cls(r)]++; });
        const agg = {};
        ['A', 'B', 'C', '-'].forEach(k => { agg[k] = { onhand: 0, safety: 0, rqty: 0, sugg: 0, purchase: 0 }; });
        rows.forEach(r => {
            const a = agg[cls(r)];
            const x = reorderInfo(r);
            a.onhand += num(r, 'on_hand');
            a.safety += num(r, 'safety_stock');
            a.rqty += x.q;
            a.sugg += x.qty;
            a.purchase += num(r, 'purchase_required_qty');
        });
        const names = { A: 'Class A', B: 'Class B', C: 'Class C', '-': 'Unclassified' };
        const cols = { A: C.green, B: C.blue, C: C.orange, '-': C.muted };
        const parts = ['A', 'B', 'C', '-'].filter(k => counts[k] > 0)
            .map(k => ({ label: names[k] + (k === 'A' ? ' (high value)' : ''), qty: counts[k], color: cols[k], tab: 'abc', filter: k }));
        put('#px-abc-chart', donutHTML(parts, 'Unique Items') + `
            <table class="px-mini">
                <thead><tr><th>Class</th><th>Items</th><th>On Hand</th><th>Safety</th><th>Reorder Qty</th><th>Suggested</th><th>Purchase</th></tr></thead>
                <tbody>${['A', 'B', 'C', '-'].filter(k => counts[k] > 0).map(k => `
                    <tr><td><i class="px-dot" style="background:${cols[k]}"></i> ${names[k]}</td><td>${cnt(counts[k])}</td><td>${cnt(agg[k].onhand)}</td>
                    <td>${cnt(agg[k].safety)}</td><td>${reorderField ? cnt(agg[k].rqty) : 'n/a'}</td><td>${cnt(agg[k].sugg)}</td><td>${cnt(agg[k].purchase)}</td></tr>`).join('')}
                </tbody>
            </table>`);
    }

    function renderParetoChart() {
        const map = new Map();
        uniqueItems(rows).forEach(r => {
            const demand = Math.max(0, num(r, 'company_ams') || num(r, 'ams'));
            if (!demand) return;
            const code = value(r, 'item_code') || 'Unknown';
            map.set(code, { code: code, name: value(r, 'item_name'), demand: demand, abc: value(r, 'abc_class') });
        });
        const items = Array.from(map.values()).sort((a, b) => b.demand - a.demand);
        if (!items.length) {
            put('#px-pareto-chart', empty('No consumption history is available in company_ams or ams for this selection.'));
            return;
        }
        const totalDemand = items.reduce((s, x) => s + x.demand, 0);
        let running = 0, n80 = items.length;
        items.forEach((x, i) => {
            running += x.demand;
            x.share = x.demand / totalDemand * 100;
            x.cumulative = running / totalDemand * 100;
            if (n80 === items.length && x.cumulative >= 80) n80 = i + 1;
        });
        const top = items.slice(0, 15);
        const html = `
            <div class="px-pareto-summary">
                <div><b>${fmt(n80)} of ${fmt(items.length)}</b><span>items create 80% of demand</span></div>
                <div><b>${fmt(items[n80 - 1].cumulative)}%</b><span>demand covered by vital few</span></div>
                <div><b>${fmt(totalDemand)}</b><span>total average monthly demand (AMS)</span></div>
            </div>
            <div class="px-pareto-explain">Read it this way: items are ranked from highest to lowest demand. The cumulative % shows how much demand is covered as you add each item. The orange marker identifies the item where cumulative demand first reaches 80%.</div>
            <div class="px-pareto-list">${top.map((x, i) => `
                <div class="px-pareto-row" data-item-drill="${esc(x.code)}">
                    <div class="px-pareto-rank">${i + 1}</div>
                    <div class="px-pareto-item"><b>${itemLink(x.code)}</b><small>${esc(x.name)} · Class ${esc(x.abc || '—')}</small></div>
                    <div class="px-pareto-bars">
                        <div class="px-pareto-track"><i style="width:${Math.max(1, x.demand / items[0].demand * 100)}%"></i></div>
                        <small>${x.share.toFixed(1)}% item share · ${x.cumulative.toFixed(1)}% cumulative</small>
                    </div>
                    <div class="px-pareto-value">${fmt(x.demand)}</div>
                    <div class="px-pareto-tag ${i < n80 ? 'vital' : ''}">${i < n80 ? 'Vital few' : 'Other'}</div>
                </div>`).join('')}</div>
            ${items.length > 15 ? `<div class="px-read">Showing top 15 of ${fmt(items.length)} items. The 80% calculation includes every item, not just the visible 15.</div>` : ''}
            <div class="px-pareto-foot"><span><i></i> Vital few = first ${fmt(n80)} items</span><span>Remaining ${fmt(items.length - n80)} items = ${Math.max(0, 100 - items[n80 - 1].cumulative).toFixed(1)}% of demand</span></div>`;
        put('#px-pareto-chart', html);
    }

    function renderDemandPlan() {
        const agg = {};
        rows.forEach(r => {
            const wh = value(r, 'warehouse') || 'Unassigned';
            if (!agg[wh]) agg[wh] = { opening: 0, so: 0, purchase: 0, make: 0, items: new Set() };
            agg[wh].opening += num(r, 'target_opening_stock');
            agg[wh].so += num(r, 'pending_so_demand');
            agg[wh].purchase += num(r, 'purchase_required_qty');
            agg[wh].make += num(r, 'manufacturing_required_qty');
            if (r.item_code) agg[wh].items.add(r.item_code);
        });
        const data = Object.keys(agg).map(name => Object.assign({ name: name }, agg[name]))
            .sort((a, b) => (b.opening + b.so) - (a.opening + a.so));
        if (!data.length) { put('#px-demand-plan', empty('No warehouse planning data.')); return; }
        const max = Math.max(1, ...data.map(x => Math.max(x.opening, x.so, x.purchase, x.make)));
        put('#px-demand-plan', `<div class="px-demand-legend">
            <span><i style="background:${C.orange}"></i> Target opening</span>
            <span><i style="background:${C.red}"></i> Pending sales order</span>
            <span><i style="background:${C.blue}"></i> Purchase required</span>
            <span><i style="background:${C.purple}"></i> Manufacturing required</span>
        </div><div class="px-demand-list">${data.map(x => `
            <div class="px-demand-row" data-warehouse360="${esc(x.name)}">
                <div class="px-demand-name"><b>${esc(x.name)}</b><small>${fmt(x.items.size)} unique items</small></div>
                <div class="px-demand-metrics">
                    ${[['opening',C.orange,'Target opening'],['so',C.red,'Sales order'],['purchase',C.blue,'Purchase'],['make',C.purple,'Manufacturing']].map(z => `
                        <div><span>${z[2]}</span><div class="px-demand-track"><i style="width:${Math.max(0, x[z[0]] / max * 100)}%;background:${z[1]}"></i></div><b>${fmt(x[z[0]])}</b></div>`).join('')}
                </div>
                <div class="px-demand-open">Warehouse 360° ↗</div>
            </div>`).join('')}</div>`);
    }

    function renderCoverChart() {
        const counts = {};
        COVER_BUCKETS.forEach(b => { counts[b.k] = 0; });
        rows.forEach(r => { counts[coverKey(r)]++; });
        put('#px-cover-chart', columnChart(COVER_BUCKETS.map(b => ({ key: 'cv-' + b.k, label: b.label, sub: b.sub, color: b.color, value: counts[b.k] })), rows.length));
    }

    function renderRiskChart() {
        const aRisk = rows.filter(r => value(r, 'abc_class').toUpperCase() === 'A' && num(r, 'available_stock') < num(r, 'safety_stock')).length;
        const cards = [
            { label: 'A-Class Below Safety', qty: aRisk, color: C.red, type: 'a-risk' },
            { label: 'Below Reorder Point', qty: rows.filter(r => num(r, 'available_stock') < num(r, 'reorder_point')).length, color: C.orange, type: 'reorder' },
            { label: 'Zero Available Stock', qty: rows.filter(r => num(r, 'available_stock') <= 0).length, color: C.red, type: 'zero' },
            { label: 'Excess Stock', qty: rows.filter(r => num(r, 'excess_transferable_qty') > 0).length, color: C.green, type: 'excess' }
        ];
        put('#px-risk-chart', `
            <div class="px-risk-grid">${cards.map(c => `
                <div class="px-risk" data-risk="${c.type}">
                    <strong style="color:${c.color}">${cnt(c.qty)}</strong>
                    <div class="px-risk-label">${esc(c.label)}</div>
                    <div class="px-risk-note">item-warehouse records · click to inspect →</div>
                </div>`).join('')}</div>
            <div class="px-section-sub" style="margin-top:12px">Dead stock review: <b>${fmt(rows.filter(r => num(r, 'ams') <= 0 && num(r, 'on_hand') > 0).length)}</b> records</div>`);
    }

    function renderCharts() {
        renderHero(); renderScope(); renderKPIs(); renderGauge(); renderInsights();
        renderWcChart(); renderWcCards(); renderPurSection();
        renderPosChart(); renderReorderStatus(); renderReorderFit(); renderReorderWH(); renderReorderList();
        renderActionChart(); renderHealthChart(); renderTransferChart();
        renderStackChart(); renderHeatChart(); renderABCChart(); renderDemandPlan(); renderParetoChart(); renderCoverChart(); renderRiskChart();
    }

    function scrollToTable() {
        const panel = document.getElementById('px-table-panel');
        if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function setDrill(field, val, label, tab) {
        drill = { field: field, value: val, label: label };
        if (tab) activeTab = tab;
        $('#px-search').val('');
        renderTable();
        scrollToTable();
    }

    function openTab(tab) {
        activeTab = tab;
        drill = null;
        $('#px-search').val('');
        renderTable();
        scrollToTable();
    }

    function getTabRows() {
        let data = rows.slice();
        if (activeTab === 'purchase') data = data.filter(r => num(r, 'purchase_required_qty') > 0);
        else if (activeTab === 'manufacturing') data = data.filter(r => num(r, 'manufacturing_required_qty') > 0);
        else if (activeTab === 'opening') data = data.filter(r => num(r, 'target_opening_stock') > 0);
        else if (activeTab === 'so-demand') data = data.filter(r => num(r, 'pending_so_demand') > 0);
        else if (activeTab === 'excess') data = data.filter(r => num(r, 'excess_transferable_qty') > 0);
        else if (activeTab === 'dead') data = data.filter(r => num(r, 'ams') <= 0 && num(r, 'on_hand') > 0);
        else if (activeTab === 'reorder') data = reorderRows(data).sort((a, b) => reorderInfo(b).gap - reorderInfo(a).gap);
        else if (activeTab === 'abc') data = uniqueItems(data);
        else if (activeTab === 'consumption') data = data.filter(r => num(r, 'historical_demand') > 0 || num(r, 'ams') > 0);

        if (drill) {
            if (drill.field === 'wc') data = data.filter(r => wcName(r) === drill.value && (wcScope === 'all' || (wcScope === 'mfg') === isManufacturingRow(r)));
            if (drill.field === 'pg') data = data.filter(r => isPurchaseRow(r) && purKeyOf(r, drill.value.dim) === drill.value.key);
            if (drill.field === 'item_code') data = data.filter(r => value(r, 'item_code') === drill.value);
            if (drill.field === 'warehouse') data = data.filter(r => value(r, 'warehouse') === drill.value);
            if (drill.field === 'abc_class') {
                data = data.filter(r => {
                    const c = value(r, 'abc_class').toUpperCase();
                    return ((c === 'A' || c === 'B' || c === 'C') ? c : '-') === drill.value;
                });
            }
            if (drill.field === 'cell') {
                data = data.filter(r => cellKey(r, drill.value.dim) === drill.value.key && value(r, 'abc_class').toUpperCase() === drill.value.abc);
            }
            if (drill.field === 'risk') {
                const v = drill.value;
                if (v === 'zero') data = data.filter(r => num(r, 'available_stock') <= 0);
                else if (v === 'reorder') data = data.filter(r => num(r, 'available_stock') < num(r, 'reorder_point'));
                else if (v === 'a-risk') data = data.filter(r => value(r, 'abc_class').toUpperCase() === 'A' && num(r, 'available_stock') < num(r, 'safety_stock'));
                else if (v.indexOf('st-') === 0) data = data.filter(r => recState(r) === v.slice(3));
                else if (v.indexOf('rs-') === 0) data = data.filter(r => reorderInfo(r).status === v.slice(3));
                else if (v.indexOf('rq-') === 0) data = data.filter(r => (reorderInfo(r).fit || 'na') === v.slice(3));
                else if (v.indexOf('pp-') === 0) data = data.filter(r => posKey(r) === v.slice(3));
                else if (v.indexOf('cv-') === 0) data = data.filter(r => coverKey(r) === v.slice(3));
            }
        }
        return data;
    }

    function badge(s) {
        const x = String(s || '-');
        let cls = '';
        if (/stock-out|required|shortage|reorder|order now/i.test(x)) cls = 'px-bad';
        else if (/excess|dead|transfer|watch/i.test(x)) cls = 'px-warn';
        else if (/healthy|ok|available|comfortable/i.test(x)) cls = 'px-good';
        return `<span class="px-badge ${cls}">${esc(x)}</span>`;
    }

    function reorderBadge(r) {
        const s = reorderInfo(r).status;
        if (s === 'now') return badge('Order Now');
        if (s === 'watch') return badge('Watch');
        if (s === 'ok') return badge('Comfortable');
        return badge('-');
    }

    function makeTable(headers, data) {
        if (!data.length) return empty('No records found for this selection.');
        const hl = headers.map(h => h.charAt(0) === '*');
        const clean = headers.map(h => h.replace(/^\*/, ''));
        return `
            <table class="px-table">
                <thead><tr>${clean.map((h, i) => `<th class="${hl[i] ? 'hl' : ''}">${esc(h)}</th>`).join('')}</tr></thead>
                <tbody>${data.map(r => `<tr>${r.map((v, i) => `<td class="${hl[i] ? 'hl' : ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>`;
    }

    function itemLink(code) {
        return `<span class="px-item-link" data-item-drill="${esc(code)}">${esc(code)}</span> <span class="px-item-link" data-item360="${esc(code)}" title="Open Item 360°">↗</span>`;
    }

    function warehouseLink(name) {
        return name ? `<span class="px-item-link" data-warehouse360="${esc(name)}">${esc(name)} ↗</span>` : '';
    }

    function rqCell(r) { return reorderField ? `<b>${fmt(rq(r))}</b>` : '<span style="color:var(--text-muted)">n/a</span>'; }

    function renderTransferTable(data) {
        return makeTable(
            ['Item Code', 'Item Name', 'Work Center', 'From Warehouse', 'To Warehouse', 'Transfer Qty', 'UOM'],
            data.map(m => [itemLink(m.item_code), esc(m.item_name), esc(m.line), esc(m.from_warehouse), esc(m.to_warehouse), `<b>${fmt(m.transfer_qty)}</b>`, esc(m.stock_uom)])
        );
    }

    function renderRegularTable(data) {
        if (activeTab === 'reorder') {
            return makeTable(
                ['Item Code', 'Item Name', 'Work Center', 'Warehouse', 'ABC', 'On Hand', 'Available', 'Safety Stock', 'Reorder Point', 'Shortfall',
                    '*Reorder Qty', '*Lots Needed', '*Suggested Order Qty', 'Target Opening', 'Pending SO Demand', 'Purchase Required', 'AMS', 'Reorder Lasts (M)', 'Status'],
                data.map(r => {
                    const x = reorderInfo(r);
                    return [
                        itemLink(value(r, 'item_code')), esc(value(r, 'item_name')), esc(wcName(r)), warehouseLink(value(r, 'warehouse')),
                        badge(value(r, 'abc_class')), fmt(num(r, 'on_hand')), fmt(x.av), fmt(num(r, 'safety_stock')), fmt(x.rop),
                        `<span class="px-bad"><b>${fmt(x.gap)}</b></span>`, rqCell(r), fmt(x.orders), `<b>${fmt(x.qty)}</b>`,
                        fmt(num(r, 'target_opening_stock')), fmt(num(r, 'pending_so_demand')), fmt(num(r, 'purchase_required_qty')), fmt(num(r, 'ams')), x.lasts == null ? '–' : fmt(x.lasts), reorderBadge(r)
                    ];
                })
            );
        }
        if (activeTab === 'purchase' || activeTab === 'manufacturing') {
            const isPurchase = activeTab === 'purchase';
            const field = isPurchase ? 'purchase_required_qty' : 'manufacturing_required_qty';
            return makeTable(
                ['Item Code', 'Item Name', 'Work Center', 'Warehouse', 'ABC', 'AMS', 'On Hand', 'Available Stock',
                    ...(isPurchase ? ['*Reorder Qty'] : []), 'Target Opening', 'Pending SO Demand', isPurchase ? 'Purchase Required' : 'Manufacturing Required', 'UOM'],
                data.map(r => [
                    itemLink(value(r, 'item_code')), esc(value(r, 'item_name')), esc(wcName(r)), warehouseLink(value(r, 'warehouse')),
                    badge(value(r, 'abc_class')), fmt(num(r, 'ams')), fmt(num(r, 'on_hand')), fmt(num(r, 'available_stock')),
                    ...(isPurchase ? [rqCell(r)] : []), fmt(num(r, 'target_opening_stock')), fmt(num(r, 'pending_so_demand')), `<b>${fmt(num(r, field))}</b>`, esc(value(r, 'stock_uom'))
                ])
            );
        }
        if (activeTab === 'opening' || activeTab === 'so-demand') {
            const opening = activeTab === 'opening';
            return makeTable(
                ['Item Code', 'Item Name', 'Work Center', 'Warehouse', 'ABC', 'Target Opening', 'Pending SO Demand', 'On Hand', 'Available', 'Safety Stock', 'Purchase Required', 'Manufacturing Required', 'UOM'],
                data.map(r => [itemLink(value(r, 'item_code')), esc(value(r, 'item_name')), esc(wcName(r)), warehouseLink(value(r, 'warehouse')),
                    badge(value(r, 'abc_class')), `<b>${fmt(num(r, 'target_opening_stock'))}</b>`, `<b>${fmt(num(r, 'pending_so_demand'))}</b>`,
                    fmt(num(r, 'on_hand')), fmt(num(r, 'available_stock')), fmt(num(r, 'safety_stock')), fmt(num(r, 'purchase_required_qty')),
                    fmt(num(r, 'manufacturing_required_qty')), esc(value(r, 'stock_uom'))])
            );
        }
        if (activeTab === 'excess') {
            return makeTable(
                ['Item Code', 'Item Name', 'Work Center', 'Warehouse', 'AMS', 'Available Stock', 'Excess Transferable', 'Cover Months'],
                data.map(r => [itemLink(value(r, 'item_code')), esc(value(r, 'item_name')), esc(wcName(r)), warehouseLink(value(r, 'warehouse')),
                    fmt(num(r, 'ams')), fmt(num(r, 'available_stock')), `<b>${fmt(num(r, 'excess_transferable_qty'))}</b>`, fmt(num(r, 'cover_months'))])
            );
        }
        if (activeTab === 'dead') {
            return makeTable(
                ['Item Code', 'Item Name', 'Work Center', 'Warehouse', 'On Hand', 'Available Stock', 'Status'],
                data.map(r => [itemLink(value(r, 'item_code')), esc(value(r, 'item_name')), esc(wcName(r)), warehouseLink(value(r, 'warehouse')),
                    fmt(num(r, 'on_hand')), fmt(num(r, 'available_stock')), badge(value(r, 'status'))])
            );
        }
        if (activeTab === 'abc') {
            return makeTable(
                ['Item Code', 'Item Name', 'Work Center', 'ABC Class', 'Company AMS', 'UOM'],
                data.map(r => [itemLink(value(r, 'item_code')), esc(value(r, 'item_name')), esc(wcName(r)),
                    badge(value(r, 'abc_class')), fmt(num(r, 'company_ams')), esc(value(r, 'stock_uom'))])
            );
        }
        if (activeTab === 'consumption') {
            return makeTable(
                ['Item Code', 'Item Name', 'Work Center', 'Warehouse', 'Historical Demand', 'AMS', 'Daily Demand', 'Available Stock', 'Days Cover', 'Cover Months'],
                data.map(r => [itemLink(value(r, 'item_code')), esc(value(r, 'item_name')), esc(wcName(r)), warehouseLink(value(r, 'warehouse')),
                    fmt(num(r, 'historical_demand')), fmt(num(r, 'ams')), fmt(num(r, 'daily_demand')), fmt(num(r, 'available_stock')),
                    fmt(num(r, 'days_cover')), fmt(num(r, 'cover_months'))])
            );
        }
        return makeTable(
            ['Item Code', 'Item Name', 'Work Center', 'Warehouse', 'ABC', '*On Hand', 'Reserved', 'Available', 'AMS', '*Safety Stock', 'Reorder Point',
                '*Reorder Qty', 'Target Opening', 'Pending SO Demand', 'Purchase Required', 'Manufacturing Required', 'Days Cover', 'Status'],
            data.map(r => [
                itemLink(value(r, 'item_code')), esc(value(r, 'item_name')), esc(wcName(r)), warehouseLink(value(r, 'warehouse')), badge(value(r, 'abc_class')),
                `<b>${fmt(num(r, 'on_hand'))}</b>`, fmt(num(r, 'reserved_stock')), fmt(num(r, 'available_stock')), fmt(num(r, 'ams')),
                `<b>${fmt(num(r, 'safety_stock'))}</b>`, fmt(num(r, 'reorder_point')), rqCell(r), fmt(num(r, 'target_opening_stock')),
                fmt(num(r, 'pending_so_demand')), fmt(num(r, 'purchase_required_qty')), fmt(num(r, 'manufacturing_required_qty')), fmt(num(r, 'days_cover')), badge(value(r, 'status'))
            ])
        );
    }

    function renderDrill() {
        if (!drill) { $('#px-drill').empty(); return; }
        $('#px-drill').html(`<div class="px-drill"><b>Drill-down:</b><span>${esc(drill.label)}</span><button id="px-clear-drill">Clear ×</button></div>`);
    }

    function renderTable() {
        const titles = {
            all: 'All Inventory', reorder: 'Reorder Planning (all records below reorder point)', transfers: 'Warehouse Transfer Recommendations',
            purchase: 'Purchase Planning', manufacturing: 'Manufacturing Planning', opening: 'Target Opening Stock Plan',
            'so-demand': 'Pending Sales Order Demand', excess: 'Excess Stock', dead: 'Dead Stock Review',
            abc: 'ABC Analysis', consumption: 'Consumption & Stock Cover'
        };
        const data = activeTab === 'transfers' ? filteredMoves() : getTabRows();
        $('#px-table-title').text(titles[activeTab] || 'Inventory');
        $('#px-table-count').text(fmt(data.length) + ' records');
        $('#px-table').html(activeTab === 'transfers' ? renderTransferTable(data) : renderRegularTable(data));
        $('#px-tabs .px-tab').removeClass('active');
        $(`#px-tabs .px-tab[data-tab="${activeTab}"]`).addClass('active');
        renderDrill();
    }

    function searchTable() {
        const q = String($('#px-search').val() || '').toLowerCase().trim();
        if (!q) { renderTable(); return; }
        if (activeTab === 'transfers') {
            const data = filteredMoves().filter(m => [m.item_code, m.item_name, m.line, m.from_warehouse, m.to_warehouse].join(' ').toLowerCase().includes(q));
            $('#px-table').html(renderTransferTable(data));
            $('#px-table-count').text(data.length + ' matching records');
            return;
        }
        const data = getTabRows().filter(r => [r.item_code, r.item_name, wcName(r), r.planning_group, r.warehouse, r.status, r.abc_class].join(' ').toLowerCase().includes(q));
        $('#px-table').html(renderRegularTable(data));
        $('#px-table-count').text(data.length + ' matching records');
    }

    function csvCell(v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }

    function downloadCSV(name, headers, data) {
        if (!data.length) { frappe.msgprint('No records available to export.'); return; }
        const csv = [headers.map(csvCell).join(','), ...data.map(r => headers.map(h => csvCell(r[h])).join(','))].join('\r\n');
        const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }));
        const a = document.createElement('a');
        a.href = url; a.download = name; a.click();
        URL.revokeObjectURL(url);
    }

    function exportTable() {
        if (activeTab === 'transfers') {
            downloadCSV('Warehouse_Transfer_Recommendations.csv',
                ['item_code', 'item_name', 'line', 'from_warehouse', 'to_warehouse', 'transfer_qty', 'stock_uom'],
                filteredMoves().map(m => Object.assign({}, m)));
            return;
        }
        const fields = [
            'company', 'item_code', 'item_name', 'work_center', 'planning_group', 'warehouse', 'abc_class',
            'historical_demand', 'company_ams', 'ams', 'daily_demand', 'pending_so_demand',
            'on_hand', 'reserved_stock', 'available_stock', 'planning_stock', 'safety_stock', 'reorder_point', 'reorder_qty',
            'reorder_shortfall', 'reorder_lots_needed', 'suggested_order_qty', 'reorder_lasts_months',
            'target_opening_stock', 'transfer_in_qty', 'transfer_out_qty', 'excess_transferable_qty',
            'purchase_required_qty', 'manufacturing_required_qty', 'days_cover', 'cover_months', 'status'
        ];
        const data = getTabRows().map(r => {
            const x = reorderInfo(r);
            return Object.assign({}, r, {
                work_center: wcName(r), reorder_qty: x.q, reorder_shortfall: x.gap, reorder_lots_needed: x.orders,
                suggested_order_qty: x.qty, reorder_lasts_months: x.lasts == null ? '' : Math.round(x.lasts * 100) / 100
            });
        });
        downloadCSV('Inventory_' + (viewMode === 'company' ? 'CompanyWise_' : '') + activeTab + '.csv', fields, data);
    }

    function loadDashboard() {
        const c = company.get_value(), fd = fromDate.get_value(), td = toDate.get_value();
        if (!c || !fd || !td) { frappe.msgprint('Please select Company, From Date and To Date.'); return; }
        if (fd > td) { frappe.msgprint('From Date cannot be after To Date.'); return; }

        $('#px-message').html('<div class="alert alert-info"><i class="fa fa-spinner fa-spin"></i> Building executive inventory dashboard...</div>');
        $('#px-dashboard').hide();
        $('#px-hero-stats').empty();
        $('#px-table').empty();
        drill = null;
        rpLimit = 50;

        frappe.call({
            method: 'frappe.desk.query_report.run',
            args: { report_name: REPORT_NAME, filters: { company: c, from_date: fd, to_date: td }, ignore_prepared_report: 1 },
            freeze: true,
            freeze_message: 'Calculating inventory intelligence...',
            callback: r => {
                if (r.exc) {
                    $('#px-message').html('<div class="alert alert-danger">Inventory Status report failed. Check the report error.</div>');
                    console.error(r.exc);
                    return;
                }
                const result = (r.message && r.message.result) || [];
                rawRows = result.filter(x => x && typeof x === 'object' && !Array.isArray(x) && !x.chart && !x.report_summary);
                rows = rawRows;
                if (!rawRows.length) {
                    $('#px-message').html('<div class="alert alert-warning">No inventory data found for the selected company and date range.</div>');
                    return;
                }
                detectReorderField();
                detectWorkcenterField();
                applyView();
                $('#px-dashboard').show();
                renderCharts();
                renderTable();

                let msg = `<div class="alert alert-success"><i class="fa fa-check-circle"></i>
                    Dashboard generated · ${fmt(uniqueCount(rows))} unique items · ${fmt(rawRows.length)} report records</div>`;
                if (!reorderField) {
                    msg += `<div class="alert alert-warning"><b>Reorder quantity column not found</b> in the report result, so suggested orders use the shortfall.
                        Add your column's fieldname to <code>REORDER_QTY_FIELDS</code>.</div>`;
                }
                if (!wcField) {
                    msg += `<div class="alert alert-warning"><b>Work center column not found</b> in the report result, so everything is grouped as "Not Assigned".
                        Add your column's fieldname to <code>WORKCENTER_FIELDS</code>.</div>`;
                }
                if (!rawRows.some(r => Object.prototype.hasOwnProperty.call(r, 'target_opening_stock'))) {
                    msg += `<div class="alert alert-warning"><b>Target Opening is not present in the Inventory Status report output.</b> Add the SQL result alias <code>target_opening_stock</code> to the report; this dashboard cannot calculate it reliably on its own.</div>`;
                }
                if (!rawRows.some(r => Object.prototype.hasOwnProperty.call(r, 'pending_so_demand'))) {
                    msg += `<div class="alert alert-warning"><b>Sales Order demand is not present in the Inventory Status report output.</b> Add the pending Sales Order item quantity as <code>pending_so_demand</code> to the report output.</div>`;
                }
                $('#px-message').html(msg);
            },
            error: e => {
                $('#px-message').html('<div class="alert alert-danger">Could not load Inventory Status. Check report permissions and server logs.</div>');
                console.error(e);
            }
        });
    }

    $(page.main).on('click', '#px-run', loadDashboard);
    $(page.main).on('click', '#px-tabs .px-tab', function () { openTab($(this).data('tab')); });
    $(page.main).on('click', '[data-kpi-tab]', function () { openTab($(this).attr('data-kpi-tab')); });

    $(page.main).on('click', '#px-view button', function () {
        viewMode = $(this).attr('data-view');
        $('#px-view button').removeClass('active');
        $(this).addClass('active');
        if (!rawRows.length) return;
        drill = null;
        rpLimit = 50;
        applyView();
        renderCharts();
        renderTable();
    });

    $(page.main).on('click', '[data-drill-wc]', function () {
        const wc = $(this).attr('data-drill-wc');
        setDrill('wc', wc, 'Work Center: ' + wc, 'all');
    });
    $(page.main).on('click', '[data-wcs]', function () {
        const k = $(this).attr('data-wcs');
        wcSeries[k] = !wcSeries[k];
        renderWcChart();
    });
    $(page.main).on('click', '#px-wc-scope button', function () {
        wcScope = $(this).attr('data-scope');
        renderWcChart();
        renderWcCards();
    });

    $(page.main).on('click', '#px-pur-dim button', function () { purDim = $(this).attr('data-pdim'); renderPurSection(); });
    $(page.main).on('click', '[data-purs]', function () {
        const k = $(this).attr('data-purs');
        purSeries[k] = !purSeries[k];
        renderPurSection();
    });
    $(page.main).on('click', '[data-drill-pg]', function () {
        const key = $(this).attr('data-drill-pg');
        const lbl = { group: 'Item Group', supplier: 'Supplier', wc: 'Work Center' }[purDim];
        setDrill('pg', { dim: purDim, key: key }, 'Purchase items · ' + lbl + ': ' + key, 'all');
    });

    $(page.main).on('click', '[data-drill-warehouse]', function () {
        const wh = $(this).attr('data-drill-warehouse');
        setDrill('warehouse', wh, 'Warehouse: ' + wh, 'transfers');
    });

    $(page.main).on('click', '.px-donut-row', function () {
        const tab = $(this).attr('data-drill-tab');
        const abc = $(this).attr('data-drill-abc');
        const risk = $(this).attr('data-drill-risk');
        const label = $(this).attr('data-drill-label') || '';
        if (abc) { setDrill('abc_class', abc, 'ABC Class: ' + (abc === '-' ? 'Unclassified' : abc), 'abc'); return; }
        if (risk) { setDrill('risk', risk, label, tab || 'all'); return; }
        if (tab) openTab(tab);
    });

    $(page.main).on('click', '[data-bucket]', function () {
        setDrill('risk', $(this).attr('data-bucket'), $(this).attr('data-bucket-label'), 'all');
    });

    $(page.main).on('click', '[data-risk]', function () {
        const type = $(this).attr('data-risk');
        if (type === 'excess') { openTab('excess'); return; }
        setDrill('risk', type, 'Management Risk: ' + type, 'all');
    });

    $(page.main).on('click', '[data-item-drill]', function () {
        const item = $(this).attr('data-item-drill');
        setDrill('item_code', item, 'Item: ' + item, 'all');
    });

    $(page.main).on('click', '[data-item360]', function (e) {
        e.stopPropagation();
        bus.openItem($(this).attr('data-item360'));
    });

    $(page.main).on('click', '[data-warehouse360]', function (e) {
        e.stopPropagation();
        bus.openWarehouse($(this).attr('data-warehouse360'));
    });

    $(page.main).on('click', '#px-heat-seg button', function () { heatMetric = $(this).attr('data-heat'); renderHeatChart(); });
    $(page.main).on('click', '#px-heat-dim button', function () { heatDim = $(this).attr('data-dim'); renderHeatChart(); });
    $(page.main).on('click', '[data-heat-key]', function () {
        const key = $(this).attr('data-heat-key');
        const dim = $(this).attr('data-heat-dim');
        const abc = $(this).attr('data-heat-abc');
        setDrill('cell', { key: key, dim: dim, abc: abc }, (dim === 'line' ? 'Work Center: ' : 'Warehouse: ') + key + ' · Class ' + abc, 'all');
    });

    $(page.main).on('click', '#px-rp-sort button', function () { rpSort = $(this).attr('data-rps'); rpLimit = 50; renderReorderList(); });
    $(page.main).on('click', '#px-rp-more', function () { rpLimit += 50; renderReorderList(); });
    $(page.main).on('click', '#px-rp-all', function () { rpLimit = 1e9; renderReorderList(); });

    $(page.main).on('click', '[data-insight]', function () {
        const item = insightList[Number($(this).attr('data-insight'))];
        const a = item && item.act;
        if (!a) return;
        if (a.type === 'risk') setDrill('risk', a.val, 'Insight: ' + item.title, 'all');
        else if (a.type === 'item') setDrill('item_code', a.val, 'Item: ' + a.val, 'all');
        else if (a.type === 'warehouse') setDrill('warehouse', a.val, 'Warehouse: ' + a.val, 'transfers');
        else if (a.type === 'wc') setDrill('wc', a.val, 'Work Center: ' + a.val, 'all');
        else if (a.type === 'tab') openTab(a.val);
    });

    $(page.main).on('click', '[data-gauge-risk]', function () {
        const t = $(this).attr('data-gauge-risk');
        setDrill('risk', t, 'Health Score: ' + t, 'all');
    });

    $(page.main).on('click', '[data-stack-wh]', function () {
        const wh = $(this).attr('data-stack-wh');
        setDrill('warehouse', wh, 'Warehouse: ' + wh, 'all');
    });

    $('.px-tip').remove();
    const $tip = $('<div class="px-tip"></div>').appendTo('body');
    $(page.main).on('mousemove', '[data-tip]', function (e) {
        $tip.text($(this).attr('data-tip').replace(/ \| /g, '\n'))
            .css({ left: Math.min(e.clientX + 14, window.innerWidth - 300), top: e.clientY + 16, display: 'block', whiteSpace: 'pre-line' });
    });
    $(page.main).on('mouseleave', '[data-tip]', function () { $tip.hide(); });

    $(page.main).on('click', '#px-clear-drill', function () { drill = null; renderTable(); });
    $(page.main).on('input', '#px-search', searchTable);
    $(page.main).on('click', '#px-export', exportTable);

    frappe.db.get_list('Company', { fields: ['name'], limit: 1, order_by: 'name asc' }).then(list => {
        if (!list || !list.length) return;
        company.set_value(frappe.defaults.get_user_default('Company') || list[0].name);
    });
}

function initItem360(wrapper, page, bus) {

    const C = { blue: '#168C83', green: '#4D9B70', orange: '#D99A45', red: '#D96B63', purple: '#8B6BB8', cyan: '#36A89A', muted: '#87938F' };
    const CHUNK = 300;

    let itemDoc = null, meta = null, bins = [], T = {};
    let activeTab = 'sle', searchText = '', shown = CHUNK;
    let loadedFor = null;

    const TX = [
        { k: 'sle', label: 'Stock Ledger', dt: 'Stock Ledger Entry', date: 'posting_date', co: 1,
          filters: it => [['item_code', '=', it], ['is_cancelled', '=', 0]],
          cols: [
              { f: 'posting_date', l: 'Date', t: 'date' }, { f: 'posting_time', l: 'Time' },
              { f: 'voucher_type', l: 'Voucher Type' }, { f: 'voucher_no', l: 'Voucher', t: 'doc', dtf: 'voucher_type' },
              { f: 'warehouse', l: 'Warehouse' }, { f: 'actual_qty', l: 'Qty In/Out', t: 'qty', s: 1 },
              { f: 'qty_after_transaction', l: 'Balance Qty', t: 'num' }, { f: 'incoming_rate', l: 'Incoming Rate', t: 'num' },
              { f: 'valuation_rate', l: 'Valuation Rate', t: 'num' }, { f: 'stock_value_difference', l: 'Value Change', t: 'num', s: 1 },
              { f: 'batch_no', l: 'Batch' }
          ] },
        { k: 'po', label: 'Purchase Orders', dt: 'Purchase Order', child: 'Purchase Order Item', date: 'transaction_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Purchase Order' }, { f: 'transaction_date', l: 'Date', t: 'date' },
              { f: 'supplier', l: 'Supplier' }, { f: 'status', l: 'Status', t: 'status' },
              { f: 'qty', l: 'Qty', t: 'num', s: 1, c: 1 }, { f: 'received_qty', l: 'Received', t: 'num', s: 1, c: 1 },
              { f: 'uom', l: 'UOM', c: 1 }, { f: 'rate', l: 'Rate', t: 'num', c: 1 }, { f: 'amount', l: 'Amount', t: 'num', s: 1, c: 1 },
              { f: 'warehouse', l: 'Warehouse', c: 1 }, { f: 'schedule_date', l: 'Required By', t: 'date', c: 1 }
          ] },
        { k: 'pr', label: 'Purchase Receipts', dt: 'Purchase Receipt', child: 'Purchase Receipt Item', date: 'posting_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Purchase Receipt' }, { f: 'posting_date', l: 'Date', t: 'date' },
              { f: 'supplier', l: 'Supplier' }, { f: 'status', l: 'Status', t: 'status' },
              { f: 'qty', l: 'Qty', t: 'num', s: 1, c: 1 }, { f: 'rejected_qty', l: 'Rejected', t: 'num', s: 1, c: 1 },
              { f: 'rate', l: 'Rate', t: 'num', c: 1 }, { f: 'amount', l: 'Amount', t: 'num', s: 1, c: 1 },
              { f: 'warehouse', l: 'Warehouse', c: 1 }, { f: 'batch_no', l: 'Batch', c: 1 }
          ] },
        { k: 'pi', label: 'Purchase Invoices', dt: 'Purchase Invoice', child: 'Purchase Invoice Item', date: 'posting_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Purchase Invoice' }, { f: 'posting_date', l: 'Date', t: 'date' },
              { f: 'supplier', l: 'Supplier' }, { f: 'bill_no', l: 'Supplier Bill No' }, { f: 'status', l: 'Status', t: 'status' },
              { f: 'qty', l: 'Qty', t: 'num', s: 1, c: 1 }, { f: 'rate', l: 'Rate', t: 'num', c: 1 },
              { f: 'amount', l: 'Amount', t: 'num', s: 1, c: 1 }, { f: 'warehouse', l: 'Warehouse', c: 1 }
          ] },
        { k: 'sq', label: 'Supplier Quotations', dt: 'Supplier Quotation', child: 'Supplier Quotation Item', date: 'transaction_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Supplier Quotation' }, { f: 'transaction_date', l: 'Date', t: 'date' },
              { f: 'supplier', l: 'Supplier' }, { f: 'status', l: 'Status', t: 'status' },
              { f: 'qty', l: 'Qty', t: 'num', s: 1, c: 1 }, { f: 'rate', l: 'Rate', t: 'num', c: 1 }, { f: 'amount', l: 'Amount', t: 'num', s: 1, c: 1 }
          ] },
        { k: 'mr', label: 'Material Requests', dt: 'Material Request', child: 'Material Request Item', date: 'transaction_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Material Request' }, { f: 'transaction_date', l: 'Date', t: 'date' },
              { f: 'material_request_type', l: 'Type' }, { f: 'status', l: 'Status', t: 'status' },
              { f: 'qty', l: 'Qty', t: 'num', s: 1, c: 1 }, { f: 'ordered_qty', l: 'Ordered', t: 'num', s: 1, c: 1 },
              { f: 'received_qty', l: 'Received', t: 'num', s: 1, c: 1 }, { f: 'warehouse', l: 'Warehouse', c: 1 },
              { f: 'schedule_date', l: 'Required By', t: 'date', c: 1 }
          ] },
        { k: 'so', label: 'Sales Orders', dt: 'Sales Order', child: 'Sales Order Item', date: 'transaction_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Sales Order' }, { f: 'transaction_date', l: 'Date', t: 'date' },
              { f: 'customer', l: 'Customer' }, { f: 'status', l: 'Status', t: 'status' },
              { f: 'qty', l: 'Qty', t: 'num', s: 1, c: 1 }, { f: 'delivered_qty', l: 'Delivered', t: 'num', s: 1, c: 1 },
              { f: 'rate', l: 'Rate', t: 'num', c: 1 }, { f: 'amount', l: 'Amount', t: 'num', s: 1, c: 1 },
              { f: 'warehouse', l: 'Warehouse', c: 1 }, { f: 'delivery_date', l: 'Delivery Date', t: 'date', c: 1 }
          ] },
        { k: 'dn', label: 'Delivery Notes', dt: 'Delivery Note', child: 'Delivery Note Item', date: 'posting_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Delivery Note' }, { f: 'posting_date', l: 'Date', t: 'date' },
              { f: 'customer', l: 'Customer' }, { f: 'status', l: 'Status', t: 'status' },
              { f: 'qty', l: 'Qty', t: 'num', s: 1, c: 1 }, { f: 'rate', l: 'Rate', t: 'num', c: 1 },
              { f: 'amount', l: 'Amount', t: 'num', s: 1, c: 1 }, { f: 'warehouse', l: 'Warehouse', c: 1 }
          ] },
        { k: 'si', label: 'Sales Invoices', dt: 'Sales Invoice', child: 'Sales Invoice Item', date: 'posting_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Sales Invoice' }, { f: 'posting_date', l: 'Date', t: 'date' },
              { f: 'customer', l: 'Customer' }, { f: 'status', l: 'Status', t: 'status' },
              { f: 'qty', l: 'Qty', t: 'num', s: 1, c: 1 }, { f: 'rate', l: 'Rate', t: 'num', c: 1 },
              { f: 'amount', l: 'Amount', t: 'num', s: 1, c: 1 }, { f: 'warehouse', l: 'Warehouse', c: 1 }
          ] },
        { k: 'se', label: 'Stock Entries', dt: 'Stock Entry', child: 'Stock Entry Detail', date: 'posting_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Stock Entry' }, { f: 'posting_date', l: 'Date', t: 'date' },
              { f: 'stock_entry_type', l: 'Entry Type' }, { f: 'work_order', l: 'Work Order', t: 'doc', dt: 'Work Order' },
              { f: 'qty', l: 'Qty', t: 'num', s: 1, c: 1 }, { f: 's_warehouse', l: 'From Warehouse', c: 1 },
              { f: 't_warehouse', l: 'To Warehouse', c: 1 }, { f: 'basic_rate', l: 'Rate', t: 'num', c: 1 },
              { f: 'amount', l: 'Amount', t: 'num', s: 1, c: 1 }, { f: 'batch_no', l: 'Batch', c: 1 }
          ] },
        { k: 'sr', label: 'Stock Reconciliations', dt: 'Stock Reconciliation', child: 'Stock Reconciliation Item', date: 'posting_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Stock Reconciliation' }, { f: 'posting_date', l: 'Date', t: 'date' },
              { f: 'purpose', l: 'Purpose' }, { f: 'warehouse', l: 'Warehouse', c: 1 },
              { f: 'current_qty', l: 'System Qty', t: 'num', c: 1 }, { f: 'qty', l: 'Counted Qty', t: 'num', c: 1 },
              { f: 'valuation_rate', l: 'Valuation Rate', t: 'num', c: 1 }
          ] },
        { k: 'wo', label: 'Work Orders (produced)', dt: 'Work Order', date: 'planned_start_date', co: 1, ds: 1,
          filters: it => [['production_item', '=', it]],
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Work Order' }, { f: 'planned_start_date', l: 'Planned Start', t: 'date' },
              { f: 'status', l: 'Status', t: 'status' }, { f: 'qty', l: 'Qty', t: 'num', s: 1 },
              { f: 'produced_qty', l: 'Produced', t: 'num', s: 1 }, { f: 'material_transferred_for_manufacturing', l: 'Material Transferred', t: 'num' },
              { f: 'bom_no', l: 'BOM', t: 'doc', dt: 'BOM' }, { f: 'fg_warehouse', l: 'FG Warehouse' }, { f: 'wip_warehouse', l: 'WIP Warehouse' }
          ] },
        { k: 'wou', label: 'Used In Work Orders', dt: 'Work Order', child: 'Work Order Item', date: 'planned_start_date', co: 1, ds: 1,
          cols: [
              { f: 'name', l: 'Document', t: 'doc', dt: 'Work Order' }, { f: 'planned_start_date', l: 'Planned Start', t: 'date' },
              { f: 'production_item', l: 'Produces' }, { f: 'status', l: 'Status', t: 'status' },
              { f: 'required_qty', l: 'Required', t: 'num', s: 1, c: 1 }, { f: 'transferred_qty', l: 'Transferred', t: 'num', s: 1, c: 1 },
              { f: 'consumed_qty', l: 'Consumed', t: 'num', s: 1, c: 1 }, { f: 'source_warehouse', l: 'Source Warehouse', c: 1 }
          ] },
        { k: 'bom', label: 'BOMs (as product)', dt: 'BOM', date: 'creation', co: 1,
          filters: it => [['item', '=', it], ['docstatus', '<', 2]],
          cols: [
              { f: 'name', l: 'BOM', t: 'doc', dt: 'BOM' }, { f: 'creation', l: 'Created', t: 'date' },
              { f: 'is_active', l: 'Active' }, { f: 'is_default', l: 'Default' }, { f: 'quantity', l: 'Qty', t: 'num' },
              { f: 'uom', l: 'UOM' }, { f: 'total_cost', l: 'Total Cost', t: 'num' }
          ] },
        { k: 'bomu', label: 'Used In BOMs', dt: 'BOM', child: 'BOM Item', date: 'creation', co: 1,
          cols: [
              { f: 'name', l: 'BOM', t: 'doc', dt: 'BOM' }, { f: 'item', l: 'Finished Item' },
              { f: 'is_active', l: 'Active' }, { f: 'is_default', l: 'Default' },
              { f: 'qty', l: 'Qty per BOM', t: 'num', c: 1 }, { f: 'uom', l: 'UOM', c: 1 },
              { f: 'rate', l: 'Rate', t: 'num', c: 1 }, { f: 'amount', l: 'Amount', t: 'num', c: 1 }
          ] },
        { k: 'batch', label: 'Batches', dt: 'Batch', date: 'creation',
          filters: it => [['item', '=', it]],
          cols: [
              { f: 'name', l: 'Batch', t: 'doc', dt: 'Batch' }, { f: 'creation', l: 'Created', t: 'date' },
              { f: 'manufacturing_date', l: 'Manufactured', t: 'date' }, { f: 'expiry_date', l: 'Expiry', t: 'date' },
              { f: 'batch_qty', l: 'Batch Qty', t: 'num', s: 1 }
          ] },
        { k: 'serial', label: 'Serial Nos', dt: 'Serial No', date: 'creation',
          filters: it => [['item_code', '=', it]],
          cols: [
              { f: 'name', l: 'Serial No', t: 'doc', dt: 'Serial No' }, { f: 'status', l: 'Status', t: 'status' },
              { f: 'warehouse', l: 'Warehouse' }, { f: 'purchase_document_no', l: 'Purchase Doc' },
              { f: 'delivery_document_no', l: 'Delivery Doc' }, { f: 'customer', l: 'Customer' }
          ] }
    ];

    $(page.main).html(`
    <style>
        .i3{padding:18px;background:var(--bg-color);color:var(--text-color);min-height:100vh}
        .i3 *{box-sizing:border-box}
        @keyframes i3up{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
        @keyframes i3grow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
        @keyframes i3draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
        .i3-hero{padding:24px 26px;border-radius:20px;margin-bottom:16px;color:#fff;
            background:radial-gradient(circle at 88% 8%,rgba(81,133,255,.5),transparent 32%),linear-gradient(120deg,#0E1730,#172A47)}
        .i3-hero h2{margin:0;font-size:24px;font-weight:850;letter-spacing:-.5px;color:#fff}
        .i3-hero p{margin:6px 0 0;font-size:12px;color:#D0DED7}
        .i3-filters{display:grid;grid-template-columns:2fr 1.3fr 1fr 1fr auto;gap:13px;padding:16px;background:var(--card-bg);
            border:1px solid var(--border-color);border-radius:15px;margin-bottom:16px}
        .i3-filters .frappe-control{margin:0}
        .i3-card{background:var(--card-bg);border:1px solid var(--border-color);border-radius:17px;padding:18px;margin-bottom:15px;
            box-shadow:0 8px 24px rgba(20,35,65,.05);animation:i3up .5s ease both}
        .i3-h{font-size:14px;font-weight:850;margin-bottom:3px}
        .i3-s{font-size:10px;color:var(--text-muted);margin-bottom:13px;line-height:1.5}
        .i3-top{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}
        .i3-img{width:110px;height:110px;border-radius:14px;object-fit:cover;border:1px solid var(--border-color);background:var(--subtle-fg)}
        .i3-name{font-size:20px;font-weight:850;letter-spacing:-.4px}
        .i3-badges{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
        .i3-b{font-size:10px;font-weight:800;padding:4px 9px;border-radius:20px;background:var(--subtle-fg)}
        .i3-b.g{color:#3E8C68;background:rgba(32,184,137,.13)}.i3-b.r{color:#C85F58;background:rgba(241,109,120,.14)}
        .i3-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:15px}
        .i3-kpi{position:relative;padding:14px 15px;border-radius:14px;background:var(--card-bg);border:1px solid var(--border-color);
            overflow:hidden;animation:i3up .5s ease both;animation-delay:calc(var(--i,0)*40ms)}
        .i3-kpi:before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--c)}
        .i3-kpi span{font-size:9px;font-weight:750;text-transform:uppercase;letter-spacing:.5px;color:var(--text-muted)}
        .i3-kpi b{display:block;font-size:21px;font-weight:850;margin-top:6px;font-variant-numeric:tabular-nums}
        .i3-kpi small{display:block;font-size:9px;color:var(--text-muted);margin-top:4px}
        .i3-kv{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:9px}
        .i3-kv div{padding:9px 11px;border-radius:10px;background:var(--subtle-fg);min-width:0}
        .i3-kv small{display:block;font-size:9px;color:var(--text-muted);font-weight:700;text-transform:uppercase;letter-spacing:.4px}
        .i3-kv b{display:block;font-size:11px;font-weight:700;margin-top:3px;overflow-wrap:anywhere;font-weight:650}
        .i3-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}
        .i3-svg{display:block;width:100%;height:auto;overflow:visible}
        .i3-svg text{font-family:inherit;fill:var(--text-muted);font-size:11px}
        .i3-svg .v{fill:var(--text-color);font-weight:800}
        .i3-svg .gl{stroke:var(--border-color);stroke-dasharray:3 4}
        .i3-svg .gy{transform-box:fill-box;transform-origin:center bottom;animation:i3grow .8s cubic-bezier(.2,.8,.2,1) both}
        .i3-scroll{overflow:auto}
        .i3-tabs{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:14px}
        .i3-tab{border:1px solid var(--border-color);background:var(--control-bg);color:var(--text-color);border-radius:8px;padding:7px 11px;
            font-size:10px;font-weight:750;cursor:pointer;display:flex;gap:6px;align-items:center}
        .i3-tab em{font-style:normal;font-size:9px;padding:1px 6px;border-radius:10px;background:var(--subtle-fg);color:var(--text-muted)}
        .i3-tab.on{color:#fff;background:#277B72;border-color:#277B72}.i3-tab.on em{background:rgba(255,255,255,.22);color:#fff}
        .i3-tab.zero{opacity:.55}
        .i3-tools{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}
        .i3-search{width:280px;max-width:100%;padding:8px 11px;border:1px solid var(--border-color);border-radius:8px;background:var(--control-bg);
            color:var(--text-color);font-size:11px}
        .i3-tw{overflow:auto;max-height:640px;border:1px solid var(--border-color);border-radius:10px}
        .i3-t{width:100%;min-width:900px;border-collapse:separate;border-spacing:0;font-size:10px}
        .i3-t th{position:sticky;top:0;z-index:2;background:var(--subtle-fg);font-weight:800;white-space:nowrap}
        .i3-t th,.i3-t td{padding:10px 12px;border-bottom:1px solid var(--border-color);text-align:left}
        .i3-t td.n,.i3-t th.n{text-align:right;font-variant-numeric:tabular-nums}
        .i3-t tbody tr:hover{background:var(--subtle-fg)}
        .i3-t tfoot td{position:sticky;bottom:0;background:var(--subtle-fg);font-weight:850;border-top:2px solid var(--border-color)}
        .i3-link{color:var(--blue-500);font-weight:800;cursor:pointer}.i3-link:hover{text-decoration:underline}
        .i3-good{color:#3E8C68;font-weight:800}.i3-bad{color:#C85F58;font-weight:800}
        .i3-st{display:inline-block;border-radius:20px;padding:3px 8px;font-size:9px;font-weight:800;background:var(--subtle-fg)}
        .i3-empty{text-align:center;padding:34px 12px;color:var(--text-muted);font-size:11px}
        .i3-more{display:flex;gap:10px;justify-content:center;align-items:center;margin-top:11px;font-size:10px;color:var(--text-muted)}
        .i3-err{font-size:10px;color:#C85F58;margin-bottom:8px}
        @media(max-width:900px){.i3-grid2{grid-template-columns:1fr}.i3-filters{grid-template-columns:1fr 1fr}}
        @media(max-width:520px){.i3-filters{grid-template-columns:1fr}.i3{padding:10px}}
    </style>

    <div class="i3">
        <div class="i3-hero">
            <h2>Item 360° View</h2>
            <p>Type an item code to see its master data, stock in every warehouse and every transaction ever posted against it.</p>
        </div>
        <div class="i3-filters">
            <div id="i3-item"></div><div id="i3-company"></div><div id="i3-from"></div><div id="i3-to"></div>
            <button class="btn btn-primary" id="i3-run" style="align-self:end"><i class="fa fa-search"></i> Load Item</button>
        </div>
        <div id="i3-msg"></div>
        <div id="i3-body"></div>
    </div>`);

    const ctlItem = frappe.ui.form.make_control({
        parent: $('#i3-item')[0],
        df: {
            fieldtype: 'Link', options: 'Item', label: 'Item Code', fieldname: 'item_code', reqd: 1,
            change: () => { const v = ctlItem.get_value(); if (v && v !== loadedFor) load(); }
        },
        render_input: true
    });
    const ctlCompany = frappe.ui.form.make_control({
        parent: $('#i3-company')[0],
        df: { fieldtype: 'Link', options: 'Company', label: 'Company (optional)', fieldname: 'company' }, render_input: true
    });
    const ctlFrom = frappe.ui.form.make_control({
        parent: $('#i3-from')[0], df: { fieldtype: 'Date', label: 'From Date (optional)', fieldname: 'from_date' }, render_input: true
    });
    const ctlTo = frappe.ui.form.make_control({
        parent: $('#i3-to')[0], df: { fieldtype: 'Date', label: 'To Date (optional)', fieldname: 'to_date' }, render_input: true
    });

    const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    const n0 = v => { const x = Number(v || 0); return Number.isFinite(x) ? x : 0; };
    const fmt = v => n0(v).toLocaleString('en-IN', { maximumFractionDigits: 3 });
    const sum = (a, f) => a.reduce((s, r) => s + n0(r[f]), 0);
    const udate = d => d ? frappe.datetime.str_to_user(String(d).slice(0, 10)) : '';

    const call = (method, args) => new Promise((res, rej) => {
        frappe.call({ method: method, args: args, callback: r => res(r.message), error: e => rej(e) });
    });

    function txFields(t) {
        return t.cols.map(c => c.c
            ? '`tab' + t.child + '`.' + c.f + ' as ' + c.f
            : c.f);
    }

    function txFilters(t, code) {
        let f = [];
        if (t.child) f.push([t.child, 'item_code', '=', code]);
        else f = f.concat(t.filters(code));
        if (t.ds) f.push([t.dt, 'docstatus', '<', 2]);
        const co = ctlCompany.get_value(), fd = ctlFrom.get_value(), td = ctlTo.get_value();
        if (co && t.co) f.push([t.dt, 'company', '=', co]);
        if (fd && t.date) f.push([t.dt, t.date, '>=', fd]);
        if (td && t.date) f.push([t.dt, t.date, '<=', td]);
        return f;
    }

    function loadTx(t, code) {
        return call('frappe.client.get_list', {
            doctype: t.dt, fields: txFields(t), filters: txFilters(t, code), limit_page_length: 0
        }).then(rows => {
            rows = rows || [];
            rows.sort((a, b) => String(b[t.date] || '').localeCompare(String(a[t.date] || '')) ||
                String(b.posting_time || '').localeCompare(String(a.posting_time || '')));
            return { rows: rows, err: false };
        }).catch(e => { console.error(t.label, e); return { rows: [], err: true }; });
    }

    function load() {
        const code = ctlItem.get_value();
        if (!code) { frappe.msgprint('Please enter an Item Code.'); return; }
        loadedFor = code;
        $('#i3-msg').html('<div class="alert alert-info"><i class="fa fa-spinner fa-spin"></i> Loading every record for ' + esc(code) + '...</div>');
        $('#i3-body').empty();

        const co = ctlCompany.get_value();

        frappe.model.with_doctype('Item', () => {
            meta = frappe.get_meta('Item');

            const binFilters = [['item_code', '=', code]];
            const binCall = call('frappe.client.get_list', {
                doctype: 'Bin',
                fields: ['warehouse', 'actual_qty', 'reserved_qty', 'reserved_qty_for_production', 'ordered_qty', 'indented_qty',
                    'planned_qty', 'projected_qty', 'valuation_rate', 'stock_value', 'stock_uom'],
                filters: binFilters, limit_page_length: 0
            }).then(b => {
                if (!co) return b || [];
                return call('frappe.client.get_list', {
                    doctype: 'Warehouse', fields: ['name'], filters: [['company', '=', co]], limit_page_length: 0
                }).then(w => { const s = new Set((w || []).map(x => x.name)); return (b || []).filter(x => s.has(x.warehouse)); });
            }).catch(() => []);

            Promise.all([
                call('frappe.client.get', { doctype: 'Item', name: code }),
                binCall,
                Promise.all(TX.map(t => loadTx(t, code)))
            ]).then(res => {
                itemDoc = res[0]; bins = res[1];
                T = {};
                TX.forEach((t, i) => { T[t.k] = res[2][i]; });
                activeTab = 'sle'; searchText = ''; shown = CHUNK;
                render();
                const tot = TX.reduce((s, t) => s + T[t.k].rows.length, 0);
                $('#i3-msg').html('<div class="alert alert-success"><i class="fa fa-check-circle"></i> Loaded ' + esc(code) +
                    ' · ' + fmt(tot) + ' transaction lines across ' + TX.filter(t => T[t.k].rows.length).length + ' document types</div>');
            }).catch(e => {
                console.error(e);
                $('#i3-msg').html('<div class="alert alert-danger">Could not load this item. Check the Item Code and your permissions.</div>');
            });
        });
    }

    function lastRate(k, f) {
        const r = (T[k].rows || []).find(x => n0(x[f]) > 0);
        return r ? { v: n0(r[f]), d: r.posting_date || r.transaction_date } : null;
    }

    function render() {
        const it = itemDoc;
        const sle = T.sle.rows;

        const onHand = sum(bins, 'actual_qty');
        const reserved = sum(bins, 'reserved_qty');
        const ordered = sum(bins, 'ordered_qty');
        const indented = sum(bins, 'indented_qty');
        const projected = sum(bins, 'projected_qty');
        const stockVal = sum(bins, 'stock_value');
        const purchased = sum(T.pr.rows, 'qty');
        const sold = sum(T.dn.rows, 'qty') || sum(T.si.rows, 'qty');
        const lastP = lastRate('pi', 'rate') || lastRate('pr', 'rate') || lastRate('po', 'rate');
        const lastS = lastRate('si', 'rate') || lastRate('so', 'rate');
        const lastMove = sle.length ? sle[0].posting_date : null;
        const txCount = TX.reduce((s, t) => s + T[t.k].rows.length, 0);

        const reorder = (it.reorder_levels || []);

        const kpis = [
            { l: 'On Hand (all warehouses)', v: fmt(onHand), n: it.stock_uom || '', c: C.green },
            { l: 'Reserved', v: fmt(reserved), n: 'Against sales orders', c: C.orange },
            { l: 'Ordered (PO)', v: fmt(ordered), n: 'On purchase orders', c: C.purple },
            { l: 'Requested (MR)', v: fmt(indented), n: 'On material requests', c: C.cyan },
            { l: 'Projected Qty', v: fmt(projected), n: 'On hand + ordered - reserved', c: projected < 0 ? C.red : C.blue },
            { l: 'Stock Value', v: fmt(stockVal), n: 'Valuation of current stock', c: C.blue },
            { l: 'Total Purchased', v: fmt(purchased), n: 'From purchase receipts', c: C.purple },
            { l: 'Total Sold', v: fmt(sold), n: 'From delivery notes / invoices', c: C.green },
            { l: 'Last Purchase Rate', v: lastP ? fmt(lastP.v) : '-', n: lastP ? udate(lastP.d) : 'No purchase found', c: C.orange },
            { l: 'Last Selling Rate', v: lastS ? fmt(lastS.v) : '-', n: lastS ? udate(lastS.d) : 'No sale found', c: C.cyan },
            { l: 'Last Stock Movement', v: lastMove ? udate(lastMove) : '-', n: fmt(sle.length) + ' ledger entries', c: C.muted },
            { l: 'All Transactions', v: fmt(txCount), n: 'Lines across every document type', c: C.blue }
        ];

        const flags = [];
        flags.push(`<span class="i3-b ${it.disabled ? 'r' : 'g'}">${it.disabled ? 'Disabled' : 'Active'}</span>`);
        if (it.item_group) flags.push(`<span class="i3-b">${esc(it.item_group)}</span>`);
        if (it.stock_uom) flags.push(`<span class="i3-b">UOM: ${esc(it.stock_uom)}</span>`);
        if (n0(it.is_stock_item)) flags.push('<span class="i3-b">Stock Item</span>');
        if (n0(it.is_purchase_item)) flags.push('<span class="i3-b">Purchase Item</span>');
        if (n0(it.is_sales_item)) flags.push('<span class="i3-b">Sales Item</span>');
        if (n0(it.include_item_in_manufacturing)) flags.push('<span class="i3-b">Manufacturing</span>');
        if (n0(it.has_batch_no)) flags.push('<span class="i3-b">Batch</span>');
        if (n0(it.has_serial_no)) flags.push('<span class="i3-b">Serial</span>');

        const head = `
        <div class="i3-card"><div class="i3-top">
            ${it.image ? `<img class="i3-img" src="${esc(it.image)}">` : ''}
            <div style="flex:1;min-width:240px">
                <div class="i3-name">${esc(it.item_code)} · ${esc(it.item_name)}</div>
                <div class="i3-s" style="margin:6px 0 0">${esc(it.description ? String(it.description).replace(/<[^>]*>/g, ' ').slice(0, 280) : '')}</div>
                <div class="i3-badges">${flags.join('')}</div>
            </div>
            <button class="btn btn-default btn-sm" id="i3-open-item"><i class="fa fa-external-link"></i> Open Item</button>
        </div></div>

        <div class="i3-kpis">${kpis.map((k, i) => `
            <div class="i3-kpi" style="--c:${k.c};--i:${i}"><span>${esc(k.l)}</span><b>${esc(k.v)}</b><small>${esc(k.n)}</small></div>`).join('')}</div>`;

        const skip = new Set(['Section Break', 'Column Break', 'Tab Break', 'Table', 'Table MultiSelect', 'Button', 'HTML', 'Image',
            'Attach Image', 'Heading', 'Fold']);
        const fields = (meta.fields || []).filter(f => !skip.has(f.fieldtype) && f.fieldname &&
            it[f.fieldname] != null && it[f.fieldname] !== '' && it[f.fieldname] !== 0 && f.fieldname !== 'image' && f.fieldname !== 'thumbnail');
        const kv = fields.map(f => {
            let v = it[f.fieldname];
            if (f.fieldtype === 'Check') v = 'Yes';
            else if (f.fieldtype === 'Date') v = udate(v);
            else if (['Currency', 'Float', 'Int', 'Percent'].includes(f.fieldtype)) v = fmt(v);
            else if (['Text Editor', 'Text', 'Small Text', 'Long Text', 'HTML Editor'].includes(f.fieldtype)) v = String(v).replace(/<[^>]*>/g, ' ').slice(0, 300);
            return `<div><small>${esc(f.label || f.fieldname)}</small><b>${esc(v)}</b></div>`;
        }).join('');

        const childTable = (title, rows, cols) => rows && rows.length ? `
            <div class="i3-card"><div class="i3-h">${esc(title)}</div><div class="i3-scroll"><div class="i3-tw" style="max-height:300px"><table class="i3-t" style="min-width:600px">
            <thead><tr>${cols.map(c => `<th>${esc(c[1])}</th>`).join('')}</tr></thead>
            <tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${esc(r[c[0]] == null ? '' : r[c[0]])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div></div>` : '';

        const master = `
        <div class="i3-card"><div class="i3-h">Item Master Details</div>
            <div class="i3-s">Every populated field on the Item record</div><div class="i3-kv">${kv}</div></div>
        <div class="i3-grid2">
            ${childTable('Reorder Levels (Item master)', reorder, [['warehouse', 'Warehouse'], ['warehouse_reorder_level', 'Reorder Level'], ['warehouse_reorder_qty', 'Reorder Qty'], ['material_request_type', 'Request Type']])}
            ${childTable('Supplier Items', it.supplier_items, [['supplier', 'Supplier'], ['supplier_part_no', 'Supplier Part No']])}
            ${childTable('UOM Conversions', it.uoms, [['uom', 'UOM'], ['conversion_factor', 'Conversion Factor']])}
            ${childTable('Item Defaults', it.item_defaults, [['company', 'Company'], ['default_warehouse', 'Default Warehouse'], ['default_supplier', 'Default Supplier'], ['expense_account', 'Expense Account'], ['income_account', 'Income Account']])}
            ${childTable('Barcodes', it.barcodes, [['barcode', 'Barcode'], ['barcode_type', 'Type'], ['uom', 'UOM']])}
            ${childTable('Customer Items', it.customer_items, [['customer_name', 'Customer'], ['ref_code', 'Reference Code']])}
        </div>`;

        const binTable = bins.length ? `
        <div class="i3-card"><div class="i3-h">Stock by Warehouse</div><div class="i3-s">Live Bin figures</div>
            <div class="i3-grid2" style="margin-bottom:12px"><div>${binBars()}</div><div>${flowChart()}</div></div>
            <div class="i3-tw" style="max-height:340px"><table class="i3-t" style="min-width:900px"><thead><tr>
                <th>Warehouse</th><th class="n">Actual</th><th class="n">Reserved</th><th class="n">Ordered</th><th class="n">Requested</th>
                <th class="n">Planned</th><th class="n">Projected</th><th class="n">Valuation Rate</th><th class="n">Stock Value</th></tr></thead>
            <tbody>${bins.map(b => `<tr><td>${esc(b.warehouse)}</td><td class="n"><b>${fmt(b.actual_qty)}</b></td><td class="n">${fmt(b.reserved_qty)}</td>
                <td class="n">${fmt(b.ordered_qty)}</td><td class="n">${fmt(b.indented_qty)}</td><td class="n">${fmt(b.planned_qty)}</td>
                <td class="n">${fmt(b.projected_qty)}</td><td class="n">${fmt(b.valuation_rate)}</td><td class="n">${fmt(b.stock_value)}</td></tr>`).join('')}</tbody>
            <tfoot><tr><td>Total</td><td class="n">${fmt(onHand)}</td><td class="n">${fmt(reserved)}</td><td class="n">${fmt(ordered)}</td>
                <td class="n">${fmt(indented)}</td><td class="n">${fmt(sum(bins, 'planned_qty'))}</td><td class="n">${fmt(projected)}</td><td class="n"></td>
                <td class="n">${fmt(stockVal)}</td></tr></tfoot></table></div></div>` : `
        <div class="i3-card"><div class="i3-h">Stock by Warehouse</div><div class="i3-empty">No stock record (Bin) exists for this item${ctlCompany.get_value() ? ' in this company' : ''}.</div></div>
        ${sle.length ? `<div class="i3-card">${flowChart()}</div>` : ''}`;

        const timeline = sle.length ? `
        <div class="i3-card"><div class="i3-h">Stock Balance Over Time</div>
            <div class="i3-s">Running total of every stock ledger movement for this item</div>${timelineChart()}</div>` : '';

        const tabsHtml = `
        <div class="i3-card"><div class="i3-h">All Transactions</div>
            <div class="i3-s">No row limit. Use the search box to filter, click a document to open it, export any list to CSV.</div>
            <div class="i3-tabs" id="i3-tabs">${TX.map(t => {
                const n = T[t.k].rows.length;
                return `<span class="i3-tab ${t.k === activeTab ? 'on' : ''} ${n ? '' : 'zero'}" data-tab="${t.k}">${esc(t.label)}<em>${fmt(n)}</em></span>`;
            }).join('')}</div>
            <div id="i3-table-area"></div></div>`;

        $('#i3-body').html(head + master + binTable + timeline + tabsHtml);
        renderTable();
    }

    function binBars() {
        const list = bins.filter(b => n0(b.actual_qty) !== 0).sort((a, b) => n0(b.actual_qty) - n0(a.actual_qty));
        if (!list.length) return '<div class="i3-empty">No stock on hand.</div>';
        const max = Math.max(1, ...list.map(b => Math.abs(n0(b.actual_qty))));
        return `<div class="i3-s" style="margin-bottom:8px"><b>On hand by warehouse</b></div>` + list.slice(0, 12).map(b => `
            <div style="display:grid;grid-template-columns:minmax(100px,1fr) 2fr 70px;gap:8px;align-items:center;font-size:10px;margin-bottom:7px">
                <div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700" title="${esc(b.warehouse)}">${esc(b.warehouse)}</div>
                <div style="height:10px;border-radius:6px;background:var(--subtle-fg);overflow:hidden"><div style="height:100%;width:${Math.abs(n0(b.actual_qty)) / max * 100}%;background:${n0(b.actual_qty) < 0 ? C.red : C.green};border-radius:6px"></div></div>
                <div style="text-align:right;font-weight:800">${fmt(b.actual_qty)}</div></div>`).join('');
    }

    function monthKey(d) { return String(d).slice(0, 7); }

    function flowChart() {
        const sle = T.sle.rows;
        if (!sle.length) return '';
        const m = {};
        sle.forEach(r => {
            const k = monthKey(r.posting_date);
            if (!m[k]) m[k] = { i: 0, o: 0 };
            const q = n0(r.actual_qty);
            if (q > 0) m[k].i += q; else m[k].o += -q;
        });
        const keys = Object.keys(m).sort();
        const slotW = 34, W = Math.max(520, keys.length * slotW + 60), H = 220, L = 44, T0 = 16, B = 40;
        const ph = H - T0 - B;
        const max = Math.max(1, ...keys.map(k => Math.max(m[k].i, m[k].o)));
        let b = '';
        [0, .5, 1].forEach(p => {
            const y = T0 + ph - p * ph;
            b += `<line x1="${L}" x2="${W - 8}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${fmt(Math.round(max * p))}</text>`;
        });
        keys.forEach((k, i) => {
            const cx = L + i * slotW + slotW / 2;
            const hi = m[k].i / max * ph, ho = m[k].o / max * ph;
            b += `<rect x="${cx - 12}" y="${T0 + ph - hi}" width="11" height="${hi}" rx="3" fill="${C.green}" class="gy"><title>${k} · In ${fmt(m[k].i)}</title></rect>
                  <rect x="${cx + 1}" y="${T0 + ph - ho}" width="11" height="${ho}" rx="3" fill="${C.red}" class="gy"><title>${k} · Out ${fmt(m[k].o)}</title></rect>`;
            if (keys.length <= 18 || i % 2 === 0) b += `<text x="${cx}" y="${H - 20}" text-anchor="middle" style="font-size:9px">${k.slice(2)}</text>`;
        });
        return `<div class="i3-s" style="margin-bottom:8px"><b>Monthly stock in vs out</b> <span style="color:${C.green}">■ in</span> <span style="color:${C.red}">■ out</span></div>
            <div class="i3-scroll"><svg class="i3-svg" viewBox="0 0 ${W} ${H}" style="min-width:${Math.min(W, 520)}px">${b}</svg></div>`;
    }

    function timelineChart() {
        const sle = T.sle.rows.slice().sort((a, b) =>
            String(a.posting_date).localeCompare(String(b.posting_date)) || String(a.posting_time || '').localeCompare(String(b.posting_time || '')));
        const byDay = {};
        let run = 0;
        sle.forEach(r => { run += n0(r.actual_qty); byDay[r.posting_date] = run; });
        const days = Object.keys(byDay).sort();
        if (days.length < 2) return '<div class="i3-empty">Not enough movements to draw a timeline.</div>';
        const W = 900, H = 260, L = 56, R = 14, T0 = 14, B = 34;
        const pw = W - L - R, ph = H - T0 - B;
        const vals = days.map(d => byDay[d]);
        const max = Math.max(1, ...vals), min = Math.min(0, ...vals), rg = (max - min) || 1;
        const t0 = new Date(days[0]).getTime(), t1 = new Date(days[days.length - 1]).getTime(), tr = (t1 - t0) || 1;
        const pts = days.map(d => [L + (new Date(d).getTime() - t0) / tr * pw, T0 + ph - (byDay[d] - min) / rg * ph]);
        let d = 'M' + pts[0][0] + ',' + pts[0][1];
        for (let i = 1; i < pts.length; i++) d += ' L' + pts[i][0] + ',' + pts[i - 1][1] + ' L' + pts[i][0] + ',' + pts[i][1];
        const area = d + ' L' + pts[pts.length - 1][0] + ',' + (T0 + ph) + ' L' + pts[0][0] + ',' + (T0 + ph) + ' Z';
        let g = '';
        [0, .25, .5, .75, 1].forEach(p => {
            const y = T0 + ph - p * ph;
            g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 7}" y="${y + 4}" text-anchor="end">${fmt(Math.round(min + rg * p))}</text>`;
        });
        g += `<text x="${L}" y="${H - 8}" text-anchor="start">${udate(days[0])}</text><text x="${W - R}" y="${H - 8}" text-anchor="end">${udate(days[days.length - 1])}</text>`;
        return `<svg class="i3-svg" viewBox="0 0 ${W} ${H}">
            <defs><linearGradient id="i3g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${C.blue}" stop-opacity=".35"/><stop offset="100%" stop-color="${C.blue}" stop-opacity="0"/></linearGradient></defs>
            ${g}<path d="${area}" fill="url(#i3g)"/>
            <path d="${d}" fill="none" stroke="${C.blue}" stroke-width="2.6" stroke-linejoin="round" pathLength="1" style="stroke-dasharray:1;animation:i3draw 1.4s ease both"/></svg>`;
    }

    function cellHtml(c, r, t) {
        const v = r[c.f];
        if (c.t === 'date') return esc(udate(v));
        if (c.t === 'qty') { const x = n0(v); return `<span class="${x < 0 ? 'i3-bad' : (x > 0 ? 'i3-good' : '')}">${fmt(x)}</span>`; }
        if (c.t === 'num') return fmt(v);
        if (c.t === 'doc') {
            if (!v) return '';
            const dt = c.dt || r[c.dtf];
            return `<span class="i3-link" data-dt="${esc(dt)}" data-name="${esc(v)}">${esc(v)}</span>`;
        }
        if (c.t === 'status') return v ? `<span class="i3-st">${esc(v)}</span>` : '';
        if (c.f === 'is_active' || c.f === 'is_default') return n0(v) ? 'Yes' : 'No';
        return esc(v == null ? '' : v);
    }

    function filteredRows(t) {
        const q = searchText.toLowerCase().trim();
        const rows = T[t.k].rows;
        if (!q) return rows;
        return rows.filter(r => t.cols.some(c => String(r[c.f] == null ? '' : r[c.f]).toLowerCase().includes(q)));
    }

    function renderTable() {
        const t = TX.find(x => x.k === activeTab);
        const rows = filteredRows(t);
        const part = rows.slice(0, shown);
        const isNum = c => c.t === 'num' || c.t === 'qty';

        let html = `<div class="i3-tools">
            <div class="i3-h" style="margin:0">${esc(t.label)} <span style="color:var(--text-muted);font-weight:600;font-size:11px">· ${fmt(rows.length)} lines</span></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><input class="i3-search" id="i3-search" placeholder="Search this list..." value="${esc(searchText)}">
            <button class="btn btn-default btn-sm" id="i3-export"><i class="fa fa-download"></i> Export CSV</button></div></div>`;

        if (T[t.k].err) html += '<div class="i3-err">This list could not be loaded (no permission, or the doctype or a field is missing in your version).</div>';

        if (!rows.length) {
            html += '<div class="i3-empty">No records found.</div>';
        } else {
            html += `<div class="i3-tw"><table class="i3-t"><thead><tr>${t.cols.map(c => `<th class="${isNum(c) ? 'n' : ''}">${esc(c.l)}</th>`).join('')}</tr></thead>
                <tbody>${part.map(r => `<tr>${t.cols.map(c => `<td class="${isNum(c) ? 'n' : ''}">${cellHtml(c, r, t)}</td>`).join('')}</tr>`).join('')}</tbody>
                ${t.cols.some(c => c.s) ? `<tfoot><tr>${t.cols.map((c, i) => `<td class="${isNum(c) ? 'n' : ''}">${c.s ? fmt(sum(rows, c.f)) : (i === 0 ? 'Total (all ' + fmt(rows.length) + ' lines)' : '')}</td>`).join('')}</tr></tfoot>` : ''}</table></div>`;
            html += `<div class="i3-more"><span>Showing <b>${fmt(part.length)}</b> of <b>${fmt(rows.length)}</b></span>
                ${part.length < rows.length ? '<button class="btn btn-default btn-xs" id="i3-more">Show 300 more</button><button class="btn btn-default btn-xs" id="i3-all">Show all</button>' : ''}</div>`;
        }

        $('#i3-table-area').html(html);
        $('#i3-tabs .i3-tab').removeClass('on');
        $(`#i3-tabs .i3-tab[data-tab="${activeTab}"]`).addClass('on');
    }

    function exportCsv() {
        const t = TX.find(x => x.k === activeTab);
        const rows = filteredRows(t);
        if (!rows.length) { frappe.msgprint('No records to export.'); return; }
        const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
        const csv = [t.cols.map(c => q(c.l)).join(',')]
            .concat(rows.map(r => t.cols.map(c => q(r[c.f])).join(','))).join('\r\n');
        const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }));
        const a = document.createElement('a');
        a.href = url; a.download = (loadedFor || 'item') + '_' + t.k + '.csv'; a.click();
        URL.revokeObjectURL(url);
    }

    $(page.main).on('click', '#i3-run', () => { loadedFor = null; load(); });
    $(page.main).on('click', '#i3-tabs .i3-tab', function () {
        activeTab = $(this).attr('data-tab'); searchText = ''; shown = CHUNK; renderTable();
    });
    $(page.main).on('input', '#i3-search', function () {
        searchText = $(this).val(); shown = CHUNK;
        const pos = this.selectionStart; renderTable();
        const el = document.getElementById('i3-search'); if (el) { el.focus(); el.setSelectionRange(pos, pos); }
    });
    $(page.main).on('click', '#i3-more', () => { shown += CHUNK; renderTable(); });
    $(page.main).on('click', '#i3-all', () => { shown = 1e9; renderTable(); });
    $(page.main).on('click', '#i3-export', exportCsv);
    $(page.main).on('click', '.i3-link', function () {
        frappe.set_route('Form', $(this).attr('data-dt'), $(this).attr('data-name'));
    });
    $(page.main).on('click', '#i3-open-item', () => { if (itemDoc) frappe.set_route('Form', 'Item', itemDoc.name); });

    bus.openItem = code => { bus.nav('item'); if (code) { loadedFor = null; ctlItem.set_value(code); } };
}


function initWarehouse360(wrapper, page, bus) {
    const C = { teal: '#168C83', green: '#4D9B70', amber: '#D99A45', coral: '#D96B63', violet: '#8B6BB8', muted: '#87938F' };
    let selected = '', bins = [], ledger = [], salesOrders = [], purchaseOrders = [], materialRequests = [], access = {};
    const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    const n = v => Number.isFinite(Number(v)) ? Number(v) : 0;
    const fmt = v => n(v).toLocaleString('en-IN', { maximumFractionDigits: 3 });
    const sum = (a, f) => a.reduce((s, r) => s + n(r[f]), 0);
    const date = d => d ? frappe.datetime.str_to_user(String(d).slice(0, 10)) : '';
    const call = (method, args) => new Promise((resolve, reject) => {
        frappe.call({ method, args, quiet: true, freeze: false,
            callback: r => resolve(r && r.message),
            error: xhr => reject(xhr)
        });
    });

    $(page.main).html(`
        <style>
            .w360{padding:18px;background:var(--bg-color);color:var(--text-color);min-height:100vh}
            .w360 *{box-sizing:border-box}
            .w360-hero{padding:24px;border-radius:18px;color:#fff;background:linear-gradient(120deg,#263A34,#456457);margin-bottom:15px}
            .w360-hero h2{margin:0;color:#fff;font-size:24px;font-weight:850}
            .w360-hero p{margin:6px 0 0;color:#E0EBE4;font-size:11px}
            .w360-filters{display:grid;grid-template-columns:1fr 1.4fr auto;gap:12px;padding:15px;background:var(--card-bg);border:1px solid var(--border-color);border-radius:14px;margin-bottom:15px}
            .w360-filters .frappe-control{margin:0}
            .w360-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:10px;margin-bottom:15px}
            .w360-kpi,.w360-card{background:var(--card-bg);border:1px solid var(--border-color);border-radius:14px;padding:15px;min-width:0}
            .w360-kpi small{display:block;color:var(--text-muted);font-size:9px;font-weight:750;text-transform:uppercase}
            .w360-kpi b{display:block;font-size:21px;margin-top:6px;font-weight:850}
            .w360-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}
            .w360-card.full{grid-column:1/-1}
            .w360-title{font-size:13px;font-weight:850;margin-bottom:5px}
            .w360-sub{font-size:10px;color:var(--text-muted);margin-bottom:12px}
            .w360-table{overflow:auto;max-height:520px;border:1px solid var(--border-color);border-radius:9px}
            .w360-table table{width:100%;min-width:760px;border-collapse:collapse;font-size:10px}
            .w360-table th,.w360-table td{padding:9px 10px;border-bottom:1px solid var(--border-color);text-align:left;white-space:nowrap}
            .w360-table th{position:sticky;top:0;background:var(--subtle-fg);z-index:1}
            .w360-table td.num,.w360-table th.num{text-align:right;font-variant-numeric:tabular-nums}
            .w360-link{color:#168C83;font-weight:800;cursor:pointer}
            .w360-link:hover{text-decoration:underline}
            .w360-empty{text-align:center;padding:25px;color:var(--text-muted);font-size:11px}
            .w360-access{padding:10px 12px;border-radius:9px;background:rgba(217,154,69,.12);color:var(--text-color);font-size:10px;line-height:1.5;margin:8px 0}
            .w360-kv{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
            .w360-kv div{padding:10px;border-radius:8px;background:var(--subtle-fg);min-width:0}
            .w360-kv small{display:block;color:var(--text-muted);font-size:9px}
            .w360-kv b{display:block;font-size:10px;margin-top:4px;overflow-wrap:anywhere}
            @media(max-width:800px){.w360-grid{grid-template-columns:1fr}.w360-card.full{grid-column:auto}.w360-filters{grid-template-columns:1fr}}
        </style>
        <div class="w360">
            <div class="w360-hero"><h2>Warehouse 360°</h2><p>Warehouse stock, valuation, open demand, supply, requests and stock movement history.</p></div>
            <div class="w360-filters"><div id="w360-company"></div><div id="w360-warehouse"></div><button class="btn btn-primary" id="w360-load" style="align-self:end;background:#277B72;border-color:#277B72"><i class="fa fa-search"></i> Load Warehouse</button></div>
            <div id="w360-msg"></div><div id="w360-body"></div>
        </div>`);
    const companyCtl = frappe.ui.form.make_control({ parent: $('#w360-company')[0], df: { fieldtype: 'Link', options: 'Company', label: 'Company', fieldname: 'company' }, render_input: true });
    const warehouseCtl = frappe.ui.form.make_control({ parent: $('#w360-warehouse')[0], df: { fieldtype: 'Link', options: 'Warehouse', label: 'Warehouse', fieldname: 'warehouse', reqd: 1,
        get_query: () => ({ filters: { company: companyCtl.get_value(), is_group: 0 } })
    }, render_input: true });

    function table(rows, cols) {
        if (!rows.length) return '<div class="w360-empty">No records found for this warehouse.</div>';
        return `<div class="w360-table"><table><thead><tr>${cols.map(c => `<th class="${c.num ? 'num' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>
            ${rows.map(r => `<tr>${cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.doc && r[c.field] ? `<span class="w360-link" data-open-doctype="${esc(c.doc)}" data-open-name="${esc(r[c.field])}">${esc(r[c.field])}</span>` : (c.date ? date(r[c.field]) : (c.num ? fmt(r[c.field]) : esc(r[c.field])))}</td>`).join('')}</tr>`).join('')}
            </tbody></table></div>`;
    }
    async function safeList(key, doctype, fields, filters, order_by) {
        try {
            const data = await call('frappe.client.get_list', { doctype, fields, filters, order_by, limit_page_length: 5000 });
            access[key] = true;
            return Array.isArray(data) ? data : [];
        } catch (e) {
            access[key] = false;
            console.warn('Warehouse 360 access:', doctype, e);
            return [];
        }
    }
    function accessNote(key, doctype) {
        return access[key] === false ? `<div class="w360-access">ERPNext did not return ${esc(doctype)} records for this user. Check Read permission for this DocType and its role permissions. This is shown as unavailable, not as zero transactions.</div>` : '';
    }
    async function load(name) {
        const wh = name || warehouseCtl.get_value();
        if (!wh) { frappe.msgprint('Select a warehouse first.'); return; }
        selected = wh;
        $('#w360-msg').html('<div class="alert alert-info"><i class="fa fa-spinner fa-spin"></i> Loading warehouse information...</div>');
        $('#w360-body').empty();
        access = {};
        try {
            const whDoc = await call('frappe.client.get', { doctype: 'Warehouse', name: wh });
            const base = [['warehouse', '=', wh]];
            const results = await Promise.all([
                safeList('bins','Bin',['item_code','actual_qty','reserved_qty','ordered_qty','indented_qty','planned_qty','projected_qty','valuation_rate','stock_value','stock_uom'],base),
                safeList('ledger','Stock Ledger Entry',['posting_date','posting_time','item_code','voucher_type','voucher_no','actual_qty','qty_after_transaction','valuation_rate','stock_value_difference','batch_no'],base.concat([['is_cancelled','=',0]]),'posting_date desc, posting_time desc'),
                safeList('so','Sales Order Item',['parent','item_code','item_name','qty','delivered_qty','rate','amount','delivery_date'],base.concat([['docstatus','=',1]])),
                safeList('po','Purchase Order Item',['parent','item_code','item_name','qty','received_qty','rate','amount','schedule_date'],base.concat([['docstatus','=',1]])),
                safeList('mr','Material Request Item',['parent','item_code','item_name','qty','ordered_qty','received_qty','schedule_date','material_request_type'],base.concat([['docstatus','=',1]]))
            ]);
            bins=results[0]; ledger=results[1]; salesOrders=results[2]; purchaseOrders=results[3]; materialRequests=results[4];
            render(whDoc);
            const failed = Object.values(access).filter(v=>v===false).length;
            $('#w360-msg').html(failed
                ? `<div class="alert alert-warning">Warehouse ${esc(wh)} loaded with ${fmt(bins.length)} item bins. ${failed} data section(s) could not be read; see the section-level permission notes below.</div>`
                : `<div class="alert alert-success">Loaded ${esc(wh)} · ${fmt(bins.length)} item bins · ${fmt(ledger.length)} stock ledger movements</div>`);
        } catch (e) {
            console.error('Warehouse 360:', e);
            $('#w360-msg').html('<div class="alert alert-danger">Could not read this Warehouse record. Verify Read permission for Warehouse and User Permissions for the selected company.</div>');
        }
    }
    function render(warehouseDoc) {
        const actual=sum(bins,'actual_qty'), reserved=sum(bins,'reserved_qty'), projected=sum(bins,'projected_qty'), stockValue=sum(bins,'stock_value');
        const soPending=salesOrders.reduce((s,r)=>s+Math.max(0,n(r.qty)-n(r.delivered_qty)),0);
        const poPending=purchaseOrders.reduce((s,r)=>s+Math.max(0,n(r.qty)-n(r.received_qty)),0);
        const mrPending=materialRequests.reduce((s,r)=>s+Math.max(0,n(r.qty)-n(r.ordered_qty)-n(r.received_qty)),0);
        const kpis=[['Items',bins.length],['Actual On Hand',actual],['Reserved',reserved],['Projected Stock',projected],['Stock Value',stockValue],['Open SO Demand',access.so===false?'Unavailable':soPending],['Open PO Supply',access.po===false?'Unavailable':poPending],['Open MR Qty',access.mr===false?'Unavailable':mrPending]];
        const soRows=salesOrders.filter(r=>n(r.qty)>n(r.delivered_qty)).map(r=>({...r,pending_qty:Math.max(0,n(r.qty)-n(r.delivered_qty))}));
        const poRows=purchaseOrders.filter(r=>n(r.qty)>n(r.received_qty)).map(r=>({...r,pending_qty:Math.max(0,n(r.qty)-n(r.received_qty))}));
        const mrRows=materialRequests.filter(r=>n(r.qty)>n(r.ordered_qty)+n(r.received_qty)).map(r=>({...r,pending_qty:Math.max(0,n(r.qty)-n(r.ordered_qty)-n(r.received_qty))}));
        const binsHtml=table(bins.slice().sort((a,b)=>n(b.actual_qty)-n(a.actual_qty)),[
            {field:'item_code',label:'Item Code',doc:'Item'},{field:'actual_qty',label:'Actual Qty',num:1},{field:'reserved_qty',label:'Reserved',num:1},
            {field:'ordered_qty',label:'Ordered',num:1},{field:'indented_qty',label:'Requested',num:1},{field:'projected_qty',label:'Projected',num:1},
            {field:'valuation_rate',label:'Valuation Rate',num:1},{field:'stock_value',label:'Stock Value',num:1},{field:'stock_uom',label:'UOM'}
        ]);
        const ledgerHtml=table(ledger.slice(0,1000),[
            {field:'posting_date',label:'Date',date:1},{field:'posting_time',label:'Time'},{field:'item_code',label:'Item',doc:'Item'},
            {field:'voucher_type',label:'Voucher Type'},{field:'voucher_no',label:'Voucher No.'},{field:'actual_qty',label:'Qty In/Out',num:1},
            {field:'qty_after_transaction',label:'Balance',num:1},{field:'valuation_rate',label:'Valuation Rate',num:1},
            {field:'stock_value_difference',label:'Value Change',num:1},{field:'batch_no',label:'Batch'}
        ]);
        $('#w360-body').html(`
            <div class="w360-kpis">${kpis.map(k=>`<div class="w360-kpi"><small>${esc(k[0])}</small><b>${typeof k[1]==='number'?fmt(k[1]):esc(k[1])}</b></div>`).join('')}</div>
            <div class="w360-grid">
                <div class="w360-card full"><div class="w360-title">Warehouse Stock by Item</div><div class="w360-sub">Current Bin balances and valuation.</div>${accessNote('bins','Bin')}${binsHtml}</div>
                <div class="w360-card"><div class="w360-title">Open Sales Orders</div><div class="w360-sub">Pending = ordered less delivered.</div>${accessNote('so','Sales Order Item')}${table(soRows,[{field:'parent',label:'Sales Order',doc:'Sales Order'},{field:'item_code',label:'Item',doc:'Item'},{field:'qty',label:'Ordered',num:1},{field:'delivered_qty',label:'Delivered',num:1},{field:'pending_qty',label:'Pending',num:1},{field:'delivery_date',label:'Delivery Date',date:1}])}</div>
                <div class="w360-card"><div class="w360-title">Open Purchase Orders</div><div class="w360-sub">Pending = ordered less received.</div>${accessNote('po','Purchase Order Item')}${table(poRows,[{field:'parent',label:'Purchase Order',doc:'Purchase Order'},{field:'item_code',label:'Item',doc:'Item'},{field:'qty',label:'Ordered',num:1},{field:'received_qty',label:'Received',num:1},{field:'pending_qty',label:'Pending',num:1},{field:'schedule_date',label:'Required By',date:1}])}</div>
                <div class="w360-card"><div class="w360-title">Open Material Requests</div><div class="w360-sub">Pending = requested less ordered and received.</div>${accessNote('mr','Material Request Item')}${table(mrRows,[{field:'parent',label:'Material Request',doc:'Material Request'},{field:'item_code',label:'Item',doc:'Item'},{field:'material_request_type',label:'Type'},{field:'qty',label:'Requested',num:1},{field:'pending_qty',label:'Pending',num:1},{field:'schedule_date',label:'Required By',date:1}])}</div>
                <div class="w360-card"><div class="w360-title">Warehouse Details</div><div class="w360-sub">Warehouse master configuration.</div>
                    <div class="w360-kv">${[['Warehouse',warehouseDoc.name],['Company',warehouseDoc.company],['Parent Warehouse',warehouseDoc.parent_warehouse],['Account',warehouseDoc.account],['Is Group',warehouseDoc.is_group?'Yes':'No'],['Disabled',warehouseDoc.disabled?'Yes':'No']].map(x=>`<div><small>${esc(x[0])}</small><b>${esc(x[1]||'—')}</b></div>`).join('')}</div>
                </div>
                <div class="w360-card full"><div class="w360-title">Stock Ledger History</div><div class="w360-sub">Latest 1,000 movements. Current balances are shown above.</div>${accessNote('ledger','Stock Ledger Entry')}${table(ledger.slice(0,1000),[
                    {field:'posting_date',label:'Date',date:1},{field:'posting_time',label:'Time'},{field:'item_code',label:'Item',doc:'Item'},
                    {field:'voucher_type',label:'Voucher Type'},{field:'voucher_no',label:'Voucher No.'},{field:'actual_qty',label:'Qty In/Out',num:1},
                    {field:'qty_after_transaction',label:'Balance',num:1},{field:'valuation_rate',label:'Valuation Rate',num:1},
                    {field:'stock_value_difference',label:'Value Change',num:1},{field:'batch_no',label:'Batch'}
                ])}</div>
            </div>`);
    }
    $(page.main).on('click','#w360-load',()=>load());
    $(page.main).on('click','[data-open-doctype]',function(){
        const dt=$(this).attr('data-open-doctype'), name=$(this).attr('data-open-name');
        if(dt&&name) frappe.set_route('Form',dt,name);
    });
    bus.openWarehouse=name=>{bus.nav('warehouse');if(name){warehouseCtl.set_value(name);if(name!==selected)load(name);}};
    const defaultCompany=frappe.defaults.get_user_default('Company');
    if(defaultCompany) companyCtl.set_value(defaultCompany);
}

function initExecutive(wrapper, page, bus) {

    const PAL = {
        blue: '#168C83', green: '#4D9B70', orange: '#D99A45', red: '#D96B63',
        purple: '#8B6BB8', cyan: '#36A89A', yellow: '#C6B45B', muted: '#87938F'
    };

    let CUR = '', SYM = '';
    let D = null;           // loaded data
    let loadErrors = [];

    $(page.main).html(`
    <style>
        .ex-wrap{padding:18px;background:var(--bg-color);color:var(--text-color);min-height:100vh}
        .ex-wrap *{box-sizing:border-box}
        @keyframes exup{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
        @keyframes exgrowy{from{transform:scaleY(0)}to{transform:scaleY(1)}}
        @keyframes exgrow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
        @keyframes expop{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:none}}
        @keyframes exdraw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}

        .ex-hero{position:relative;overflow:hidden;padding:26px 28px;border-radius:20px;margin-bottom:16px;color:#fff;
            background:radial-gradient(circle at 88% 8%,rgba(81,133,255,.5),transparent 32%),
                       radial-gradient(circle at 60% 120%,rgba(133,83,255,.35),transparent 38%),
                       linear-gradient(120deg,#0E1730,#152848 55%,#172A47);
            box-shadow:0 14px 35px rgba(17,35,75,.22)}
        .ex-hero-in{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;position:relative;z-index:1}
        .ex-title{font-size:26px;font-weight:850;letter-spacing:-.7px}
        .ex-sub{font-size:12px;color:#D0DED7;margin-top:6px}
        .ex-links a{display:inline-block;margin-left:8px;padding:7px 12px;border-radius:20px;font-size:11px;font-weight:750;
            color:#E1EEE7;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);text-decoration:none;cursor:pointer}
        .ex-links a:hover{background:rgba(255,255,255,.18)}

        .ex-filters{display:grid;grid-template-columns:1.5fr 1fr 1fr auto;gap:13px;padding:16px;background:var(--card-bg);
            border:1px solid var(--border-color);border-radius:15px;margin-bottom:16px}
        .ex-filters .frappe-control{margin:0}
        .ex-msg{margin-bottom:12px}

        .ex-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:13px;margin-bottom:18px}
        .ex-kpi{position:relative;overflow:hidden;background:var(--card-bg);border:1px solid var(--border-color);border-radius:16px;
            padding:16px;min-height:132px;box-shadow:0 7px 22px rgba(20,35,65,.055);animation:exup .55s ease both;
            animation-delay:calc(var(--i,0)*45ms);cursor:default}
        .ex-kpi.click{cursor:pointer}
        .ex-kpi.click:hover{transform:translateY(-3px);box-shadow:0 13px 28px rgba(20,35,65,.12)}
        .ex-kpi:before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--c)}
        .ex-kpi-l{font-size:10px;font-weight:750;text-transform:uppercase;letter-spacing:.5px;color:var(--text-muted)}
        .ex-kpi-v{font-size:26px;font-weight:850;letter-spacing:-.8px;margin-top:9px;line-height:1.1;font-variant-numeric:tabular-nums}
        .ex-kpi-n{font-size:10px;color:var(--text-muted);margin-top:6px;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
        .ex-chip{display:inline-flex;align-items:center;gap:3px;font-size:10px;font-weight:800;padding:2px 7px;border-radius:12px}
        .ex-up{color:#3E8C68;background:rgba(32,184,137,.13)}
        .ex-down{color:#C85F58;background:rgba(241,109,120,.14)}
        .ex-flat{color:var(--text-muted);background:var(--subtle-fg)}
        .ex-spark{position:absolute;right:10px;bottom:8px;width:90px;height:34px;opacity:.9}

        .ex-sec{display:flex;align-items:center;gap:12px;margin:26px 2px 12px}
        .ex-sec i{width:5px;height:32px;border-radius:5px;background:var(--c)}
        .ex-sec b{display:block;font-size:17px;font-weight:850}
        .ex-sec span{font-size:11px;color:var(--text-muted)}

        .ex-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:15px}
        .ex-card{min-width:0;background:var(--card-bg);border:1px solid var(--border-color);border-radius:17px;padding:18px;
            box-shadow:0 8px 24px rgba(20,35,65,.055);animation:exup .6s ease both}
        .ex-card.full{grid-column:1/-1}
        .ex-card-h{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;margin-bottom:14px;flex-wrap:wrap}
        .ex-card-t{font-size:13px;font-weight:850}
        .ex-card-s{font-size:10px;color:var(--text-muted);margin-top:4px;line-height:1.5}
        .ex-tag{font-size:9px;font-weight:750;color:var(--text-muted);background:var(--subtle-fg);padding:5px 9px;border-radius:20px;white-space:nowrap}

        .ex-svg{display:block;width:100%;height:auto;overflow:visible}
        .ex-svg text{font-family:inherit;fill:var(--text-muted);font-size:11px}
        .ex-svg .v{fill:var(--text-color);font-weight:800}
        .ex-svg .gl{stroke:var(--border-color);stroke-dasharray:3 4}
        .ex-svg .gy{transform-box:fill-box;transform-origin:center bottom;animation:exgrowy .9s cubic-bezier(.2,.8,.2,1) both}

        .ex-bars{display:flex;flex-direction:column;gap:9px}
        .ex-bar{display:grid;grid-template-columns:minmax(110px,1.1fr) minmax(120px,2fr) 92px;gap:10px;align-items:center;font-size:11px;
            padding:2px 0}
        .ex-bar.click{cursor:pointer}
        .ex-bar.click:hover .ex-bn{text-decoration:underline}
        .ex-bn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}
        .ex-track{height:11px;border-radius:7px;background:var(--subtle-fg);overflow:hidden}
        .ex-fill{height:100%;border-radius:7px;transform-origin:left;animation:exgrow .9s cubic-bezier(.2,.8,.2,1) both}
        .ex-bv{text-align:right;font-weight:800;font-variant-numeric:tabular-nums}
        .ex-bv small{display:block;font-weight:500;font-size:9px;color:var(--text-muted)}

        .ex-legend{display:flex;flex-wrap:wrap;gap:14px;margin-top:11px;font-size:10px;color:var(--text-muted)}
        .ex-legend span{display:flex;align-items:center;gap:6px}
        .ex-dot{width:9px;height:9px;border-radius:3px;display:inline-block}

        .ex-donut-l{display:flex;align-items:center;justify-content:center;gap:26px;flex-wrap:wrap;min-height:190px}
        .ex-donut{width:160px;height:160px;border-radius:50%;position:relative;flex-shrink:0;animation:expop .8s ease both;
            filter:drop-shadow(0 8px 13px rgba(20,35,65,.15))}
        .ex-donut:after{content:'';position:absolute;inset:27px;border-radius:50%;background:var(--card-bg)}
        .ex-donut-c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:2}
        .ex-donut-c strong{font-size:20px;font-weight:850}
        .ex-donut-c small{font-size:10px;color:var(--text-muted)}
        .ex-dl{min-width:210px}
        .ex-dr{display:flex;justify-content:space-between;gap:16px;padding:9px 0;border-bottom:1px solid var(--border-color);font-size:11px}
        .ex-dr.click{cursor:pointer}.ex-dr.click:hover{opacity:.7}
        .ex-dr span:first-child{display:flex;gap:8px;align-items:center}

        .ex-ins{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px}
        .ex-in{display:flex;gap:11px;padding:12px;border:1px solid var(--border-color);border-radius:12px;background:var(--control-bg)}
        .ex-in-i{flex:0 0 30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;
            color:var(--c);background:color-mix(in srgb,var(--c) 14%,transparent)}
        .ex-in b{font-size:11px;font-weight:800;display:block}
        .ex-in span{font-size:10px;color:var(--text-muted);line-height:1.5;display:block;margin-top:2px}

        .ex-risk{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
        .ex-risk div{padding:14px;border-radius:12px;background:var(--subtle-fg);font-size:10px;color:var(--text-muted)}
        .ex-risk b{display:block;font-size:24px;font-weight:850;color:var(--text-color);margin-bottom:3px}
        .ex-empty{text-align:center;padding:30px 12px;color:var(--text-muted);font-size:11px}

        @media(max-width:900px){.ex-grid{grid-template-columns:1fr}.ex-filters{grid-template-columns:1fr 1fr}}
        @media(max-width:520px){.ex-filters{grid-template-columns:1fr}.ex-bar{grid-template-columns:90px 1fr 80px}.ex-wrap{padding:10px}}
        @media print{.ex-filters,.ex-links,.page-head{display:none!important}.ex-card,.ex-kpi{break-inside:avoid;box-shadow:none}}
    </style>

    <div class="ex-wrap">
        <div class="ex-hero"><div class="ex-hero-in">
            <div>
                <div class="ex-title">Executive Dashboard</div>
                <div class="ex-sub" id="ex-sub">Select company and period, then press Refresh</div>
            </div>
            <div class="ex-links">
                <a data-nav="inv"><i class="fa fa-cubes"></i> Inventory Planning</a>
                <a data-nav="item"><i class="fa fa-search"></i> Item 360°</a>
            </div>
        </div></div>

        <div class="ex-filters">
            <div id="ex-company"></div><div id="ex-from"></div><div id="ex-to"></div>
            <button class="btn btn-primary" id="ex-run" style="align-self:end"><i class="fa fa-refresh"></i> Refresh</button>
        </div>
        <div class="ex-msg" id="ex-msg"></div>
        <div id="ex-body" style="display:none"></div>
    </div>
    `);

    const company = frappe.ui.form.make_control({
        parent: $('#ex-company')[0],
        df: { fieldtype: 'Link', options: 'Company', label: 'Company', fieldname: 'company', reqd: 1 },
        render_input: true
    });
    const fromDate = frappe.ui.form.make_control({
        parent: $('#ex-from')[0],
        df: { fieldtype: 'Date', label: 'From Date', fieldname: 'from_date', reqd: 1 }, render_input: true
    });
    const toDate = frappe.ui.form.make_control({
        parent: $('#ex-to')[0],
        df: { fieldtype: 'Date', label: 'To Date', fieldname: 'to_date', reqd: 1 }, render_input: true
    });
    fromDate.set_value(frappe.datetime.add_months(frappe.datetime.get_today(), -12));
    toDate.set_value(frappe.datetime.get_today());

    const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
        .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    const n0 = v => { const x = Number(v || 0); return Number.isFinite(x) ? x : 0; };
    const fmt = v => n0(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
    const compact = v => new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 2 }).format(n0(v));
    const money = v => SYM + compact(v);
    const moneyFull = v => SYM + n0(v).toLocaleString('en-IN', { maximumFractionDigits: 0 });
    const trunc = (s, n) => String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s);
    const sum = (a, f) => a.reduce((s, r) => s + n0(typeof f === 'function' ? f(r) : r[f]), 0);

    const call = (method, args) => new Promise((res, rej) => {
        frappe.call({ method: method, args: args, callback: r => res(r.message), error: e => rej(e) });
    });

    function getList(label, doctype, fields, filters) {
        return call('frappe.client.get_list', {
            doctype: doctype, fields: fields, filters: filters, limit_page_length: 0
        }).then(r => r || []).catch(e => {
            console.error(label, e);
            loadErrors.push(label);
            return [];
        });
    }

    function pctDelta(cur, prev) {
        if (!prev) return null;
        return (cur - prev) / Math.abs(prev) * 100;
    }

    function chip(cur, prev, goodWhenUp) {
        const d = pctDelta(cur, prev);
        if (d == null || !Number.isFinite(d)) return '<span class="ex-chip ex-flat">no prior data</span>';
        const up = d >= 0;
        const good = goodWhenUp === false ? !up : up;
        const cls = Math.abs(d) < 0.5 ? 'ex-flat' : (good ? 'ex-up' : 'ex-down');
        return `<span class="ex-chip ${cls}"><i class="fa fa-${up ? 'arrow-up' : 'arrow-down'}"></i>${Math.abs(d).toFixed(1)}%</span>`;
    }

    function monthsBetween(from, to) {
        const out = [];
        let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
        const ey = Number(to.slice(0, 4)), em = Number(to.slice(5, 7));
        while (y < ey || (y === ey && m <= em)) {
            out.push(y + '-' + String(m).padStart(2, '0'));
            m++; if (m > 12) { m = 1; y++; }
        }
        return out;
    }

    const monthLabel = k => {
        const d = new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, 1);
        return d.toLocaleString('en-IN', { month: 'short' }) + " '" + String(d.getFullYear()).slice(2);
    };

    function groupSum(list, keyF, valF, n) {
        const m = {};
        list.forEach(r => {
            const k = keyF(r) || 'Unknown';
            m[k] = (m[k] || 0) + n0(valF(r));
        });
        const arr = Object.keys(m).map(k => ({ name: k, value: m[k] })).sort((a, b) => b.value - a.value);
        return n ? arr.slice(0, n) : arr;
    }

    function countUp(root) {
        root.querySelectorAll('[data-count]').forEach(el => {
            const target = Number(el.getAttribute('data-count')) || 0;
            const kind = el.getAttribute('data-kind') || 'n';
            const t0 = performance.now(), dur = 1200;
            const show = v => { el.textContent = kind === 'm' ? money(v) : fmt(Math.round(v)); };
            const step = t => {
                const p = Math.min(1, (t - t0) / dur);
                show(target * (1 - Math.pow(1 - p, 3)));
                if (p < 1) requestAnimationFrame(step); else show(target);
            };
            requestAnimationFrame(step);
        });
    }

    function sparkline(vals, color) {
        if (!vals || vals.length < 2) return '';
        const W = 90, H = 34, max = Math.max(...vals), min = Math.min(...vals), rg = (max - min) || 1;
        const pts = vals.map((v, i) => [i / (vals.length - 1) * W, H - 3 - (v - min) / rg * (H - 8)]);
        const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
        return `<svg class="ex-spark" viewBox="0 0 ${W} ${H}"><path d="${d}" fill="none" stroke="${color}" stroke-width="2.2"
            stroke-linecap="round" pathLength="1" style="stroke-dasharray:1;animation:exdraw 1.2s ease both"/></svg>`;
    }

    function colChart(cats, series, opts) {
        opts = opts || {};
        if (!cats.length) return '<div class="ex-empty">No data for this period.</div>';
        const W = 900, H = 300, L = 56, R = 14, T = 20, B = 46;
        const pw = W - L - R, ph = H - T - B;
        const slot = pw / cats.length;
        const bw = Math.min(34, slot * 0.7 / series.length);
        const max = Math.max(1, ...series.map(s => Math.max(...s.values)));
        let b = '';
        [0, .25, .5, .75, 1].forEach(p => {
            const y = T + ph - p * ph;
            b += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 7}" y="${y + 4}" text-anchor="end">${SYM}${compact(max * p)}</text>`;
        });
        cats.forEach((c, i) => {
            const cx = L + i * slot + slot / 2;
            const gx = cx - (bw * series.length) / 2;
            series.forEach((s, si) => {
                const v = s.values[i] || 0, h = v / max * ph;
                b += `<rect x="${gx + si * bw}" y="${T + ph - h}" width="${bw - 2}" height="${v > 0 ? Math.max(2, h) : 0}" rx="5"
                    fill="${s.color}" fill-opacity=".92" class="gy"><title>${esc(c + ' · ' + s.name + ': ' + moneyFull(v))}</title></rect>`;
            });
            if (cats.length <= 14 || i % Math.ceil(cats.length / 14) === 0) {
                b += `<text x="${cx}" y="${H - 22}" text-anchor="middle" class="v" style="font-size:10px">${esc(c)}</text>`;
            }
        });
        if (opts.line) {
            const pts = opts.line.values.map((v, i) => [L + i * slot + slot / 2, T + ph - Math.max(0, v) / max * ph]);
            const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' ');
            b += `<path d="${d}" fill="none" stroke="${opts.line.color}" stroke-width="2.5" stroke-linecap="round" pathLength="1"
                style="stroke-dasharray:1;animation:exdraw 1.4s ease both"/>`;
            pts.forEach((p, i) => { b += `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${opts.line.color}"><title>${esc(cats[i] + ' · ' + opts.line.name + ': ' + moneyFull(opts.line.values[i]))}</title></circle>`; });
        }
        const lg = series.map(s => `<span><i class="ex-dot" style="background:${s.color}"></i>${esc(s.name)}</span>`).join('') +
            (opts.line ? `<span><i class="ex-dot" style="background:${opts.line.color}"></i>${esc(opts.line.name)}</span>` : '');
        return `<svg class="ex-svg" viewBox="0 0 ${W} ${H}">${b}</svg><div class="ex-legend">${lg}</div>`;
    }

    function hbars(list, color, attr, totalForShare) {
        if (!list.length) return '<div class="ex-empty">No data for this period.</div>';
        const max = Math.max(1, list[0].value);
        return `<div class="ex-bars">${list.map(r => `
            <div class="ex-bar ${attr ? 'click' : ''}" ${attr ? `data-${attr}="${esc(r.name)}"` : ''} title="${esc(r.name + ': ' + moneyFull(r.value))}">
                <div class="ex-bn">${esc(trunc(r.name, 34))}</div>
                <div class="ex-track"><div class="ex-fill" style="width:${Math.max(2, r.value / max * 100)}%;background:${color}"></div></div>
                <div class="ex-bv">${money(r.value)}${totalForShare ? `<small>${(r.value / totalForShare * 100).toFixed(1)}%</small>` : ''}</div>
            </div>`).join('')}</div>`;
    }

    function donut(parts, centerLabel, attr, fmtV) {
        fmtV = fmtV || fmt;
        const tot = sum(parts, 'value');
        if (!tot) return '<div class="ex-empty">No data.</div>';
        let cur = 0;
        const stops = parts.map(p => { const s = cur; cur += p.value / tot * 100; return `${p.color} ${s}% ${cur}%`; });
        return `<div class="ex-donut-l">
            <div class="ex-donut" style="background:conic-gradient(${stops.join(',')})">
                <div class="ex-donut-c"><strong>${fmtV(tot)}</strong><small>${esc(centerLabel)}</small></div></div>
            <div class="ex-dl">${parts.map(p => `
                <div class="ex-dr ${attr ? 'click' : ''}" ${attr ? `data-${attr}="${esc(p.name)}"` : ''}>
                    <span><i class="ex-dot" style="background:${p.color}"></i>${esc(trunc(p.name, 28))}</span>
                    <b>${fmtV(p.value)} <small style="color:var(--text-muted);font-weight:500">(${Math.round(p.value / tot * 100)}%)</small></b>
                </div>`).join('')}</div></div>`;
    }

    function load() {
        const c = company.get_value(), fd = fromDate.get_value(), td = toDate.get_value();
        if (!c || !fd || !td) { frappe.msgprint('Please select Company, From Date and To Date.'); return; }
        if (fd > td) { frappe.msgprint('From Date cannot be after To Date.'); return; }

        loadErrors = [];
        $('#ex-msg').html('<div class="alert alert-info"><i class="fa fa-spinner fa-spin"></i> Building executive dashboard...</div>');
        $('#ex-body').hide();

        const days = frappe.datetime.get_diff(td, fd) + 1;
        const pTo = frappe.datetime.add_days(fd, -1);
        const pFrom = frappe.datetime.add_days(pTo, -(days - 1));
        const today = frappe.datetime.get_today();

        const base = [['company', '=', c], ['docstatus', '=', 1]];
        const per = (f, a, b) => [f, 'between', [a, b]];

        frappe.db.get_value('Company', c, 'default_currency').then(r => {
            CUR = (r && r.message && r.message.default_currency) || frappe.boot.sysdefaults.currency || '';
            SYM = (typeof get_currency_symbol === 'function' ? get_currency_symbol(CUR) : '') || (CUR + ' ');

            return Promise.all([
                getList('Sales Invoices', 'Sales Invoice',
                    ['name', 'posting_date', 'customer', 'base_grand_total'], base.concat([per('posting_date', fd, td)])),
                getList('Sales Invoices (previous period)', 'Sales Invoice',
                    ['base_grand_total', 'customer'], base.concat([per('posting_date', pFrom, pTo)])),
                getList('Purchase Invoices', 'Purchase Invoice',
                    ['name', 'posting_date', 'supplier', 'base_grand_total'], base.concat([per('posting_date', fd, td)])),
                getList('Purchase Invoices (previous period)', 'Purchase Invoice',
                    ['base_grand_total'], base.concat([per('posting_date', pFrom, pTo)])),
                getList('Receivables', 'Sales Invoice',
                    ['name', 'customer', 'outstanding_amount', 'conversion_rate', 'due_date', 'posting_date'],
                    base.concat([['outstanding_amount', '>', 0]])),
                getList('Payables', 'Purchase Invoice',
                    ['name', 'supplier', 'outstanding_amount', 'conversion_rate', 'due_date', 'posting_date'],
                    base.concat([['outstanding_amount', '>', 0]])),
                getList('Open Sales Orders', 'Sales Order',
                    ['name', 'customer', 'base_grand_total', 'per_delivered', 'delivery_date'],
                    base.concat([['status', 'in', ['To Deliver and Bill', 'To Deliver', 'To Bill']]])),
                getList('Open Purchase Orders', 'Purchase Order',
                    ['name', 'supplier', 'base_grand_total', 'per_received', 'schedule_date'],
                    base.concat([['status', 'in', ['To Receive and Bill', 'To Receive', 'To Bill']]])),
                getList('Work Orders', 'Work Order',
                    ['name', 'status', 'production_item', 'qty', 'produced_qty'],
                    [['company', '=', c], ['docstatus', '=', 1], per('creation', fd + ' 00:00:00', td + ' 23:59:59')]),
                getList('Items sold', 'Sales Invoice',
                    ['`tabSales Invoice Item`.item_code as item_code', '`tabSales Invoice Item`.item_name as item_name',
                        '`tabSales Invoice Item`.base_net_amount as amount', '`tabSales Invoice Item`.qty as qty'],
                    base.concat([per('posting_date', fd, td)])),
                getList('Warehouses', 'Warehouse', ['name'], [['company', '=', c], ['is_group', '=', 0]])
                    .then(w => w.length
                        ? getList('Stock (Bin)', 'Bin', ['warehouse', 'item_code', 'actual_qty', 'stock_value'],
                            [['warehouse', 'in', w.map(x => x.name)], ['actual_qty', '!=', 0]])
                        : []),
                call('frappe.desk.query_report.run', {
                    report_name: 'Inventory Status',
                    filters: { company: c, from_date: fd, to_date: td },
                    ignore_prepared_report: 1
                }).then(r => ((r && r.result) || []).filter(x => x && typeof x === 'object' && !Array.isArray(x)))
                    .catch(() => null)
            ]).then(res => {
                D = {
                    c: c, fd: fd, td: td, pFrom: pFrom, pTo: pTo, today: today,
                    si: res[0], siPrev: res[1], pi: res[2], piPrev: res[3],
                    ar: res[4], ap: res[5], so: res[6], po: res[7], wo: res[8],
                    items: res[9], bin: res[10], inv: res[11]
                };
                render();
            });
        }).catch(e => {
            console.error(e);
            $('#ex-msg').html('<div class="alert alert-danger">Could not build the dashboard. Check the browser console and permissions.</div>');
        });
    }

    function ageing(list) {
        const b = [0, 0, 0, 0, 0];
        list.forEach(r => {
            const amt = n0(r.outstanding_amount) * (n0(r.conversion_rate) || 1);
            const dd = frappe.datetime.get_diff(D.today, r.due_date || r.posting_date);
            const i = dd <= 0 ? 0 : (dd <= 30 ? 1 : (dd <= 60 ? 2 : (dd <= 90 ? 3 : 4)));
            b[i] += amt;
        });
        return b;
    }

    function render() {
        const months = monthsBetween(D.fd, D.td);
        const monthly = (list, dateF, valF) => {
            const m = {}; months.forEach(k => { m[k] = 0; });
            list.forEach(r => { const k = String(r[dateF]).slice(0, 7); if (k in m) m[k] += n0(valF(r)); });
            return months.map(k => m[k]);
        };

        const revM = monthly(D.si, 'posting_date', r => r.base_grand_total);
        const purM = monthly(D.pi, 'posting_date', r => r.base_grand_total);

        const rev = sum(D.si, 'base_grand_total'), revP = sum(D.siPrev, 'base_grand_total');
        const pur = sum(D.pi, 'base_grand_total'), purP = sum(D.piPrev, 'base_grand_total');

        const arAge = ageing(D.ar), apAge = ageing(D.ap);
        const arTot = sum(arAge, v => v), apTot = sum(apAge, v => v);
        const arOver = arTot - arAge[0], apOver = apTot - apAge[0];

        const soVal = sum(D.so, r => n0(r.base_grand_total) * (1 - n0(r.per_delivered) / 100));
        const poVal = sum(D.po, r => n0(r.base_grand_total) * (1 - n0(r.per_received) / 100));

        const stockVal = sum(D.bin, 'stock_value');
        const stockItems = new Set(D.bin.map(r => r.item_code)).size;

        const woOpen = D.wo.filter(w => !/completed|stopped|cancelled/i.test(w.status)).length;
        const woQty = sum(D.wo, 'qty'), woDone = sum(D.wo, 'produced_qty');
        const woPct = woQty ? Math.min(100, woDone / woQty * 100) : 0;

        const custNow = new Set(D.si.map(r => r.customer)).size;
        const custPrev = new Set(D.siPrev.map(r => r.customer)).size;

        const topCust = groupSum(D.si, r => r.customer, r => r.base_grand_total, 10);
        const topSupp = groupSum(D.pi, r => r.supplier, r => r.base_grand_total, 10);
        const topItems = groupSum(D.items, r => (r.item_code || '') + (r.item_name && r.item_name !== r.item_code ? ' · ' + r.item_name : ''), r => r.amount, 10);

        const cm = D.today.slice(0, 7);
        const nextKeys = []; (function () {
            let y = Number(cm.slice(0, 4)), m = Number(cm.slice(5, 7));
            for (let i = 0; i < 6; i++) { nextKeys.push(y + '-' + String(m).padStart(2, '0')); m++; if (m > 12) { m = 1; y++; } }
        })();
        const obCats = ['Overdue'].concat(nextKeys.map(monthLabel), ['Later']);
        const bucket = d => {
            if (!d) return obCats.length - 1;
            const k = String(d).slice(0, 7);
            if (k < cm) return 0;
            const i = nextKeys.indexOf(k);
            return i >= 0 ? i + 1 : obCats.length - 1;
        };
        const soB = obCats.map(() => 0), poB = obCats.map(() => 0);
        D.so.forEach(r => { soB[bucket(r.delivery_date)] += n0(r.base_grand_total) * (1 - n0(r.per_delivered) / 100); });
        D.po.forEach(r => { poB[bucket(r.schedule_date)] += n0(r.base_grand_total) * (1 - n0(r.per_received) / 100); });

        const whAgg = groupSum(D.bin, r => r.warehouse, r => r.stock_value, 0);
        const whColors = [PAL.blue, PAL.green, PAL.purple, PAL.orange, PAL.cyan, PAL.red, PAL.yellow, PAL.muted];
        const whParts = whAgg.slice(0, 7).map((w, i) => ({ name: w.name, value: w.value, color: whColors[i] }));
        if (whAgg.length > 7) whParts.push({ name: 'Other warehouses', value: sum(whAgg.slice(7), 'value'), color: PAL.muted });

        const woStat = {};
        D.wo.forEach(w => { woStat[w.status] = (woStat[w.status] || 0) + 1; });
        const woCol = { 'Completed': PAL.green, 'In Process': PAL.blue, 'Not Started': PAL.orange, 'Stopped': PAL.red, 'Draft': PAL.muted };
        const woParts = Object.keys(woStat).map(k => ({ name: k, value: woStat[k], color: woCol[k] || PAL.purple }));

        let inv = null;
        if (D.inv && D.inv.length) {
            let zero = 0, below = 0, aRisk = 0;
            D.inv.forEach(r => {
                const av = n0(r.available_stock), rop = n0(r.reorder_point);
                if (av <= 0) zero++;
                if (rop > 0 && av < rop) below++;
                if (String(r.abc_class || '').toUpperCase() === 'A' && av < n0(r.safety_stock)) aRisk++;
            });
            inv = { n: D.inv.length, zero: zero, below: below, aRisk: aRisk };
        }

        const ins = [];
        const dRev = pctDelta(rev, revP);
        if (dRev != null) ins.push({ ic: dRev >= 0 ? 'fa-line-chart' : 'fa-arrow-down', c: dRev >= 0 ? PAL.green : PAL.red,
            t: 'Revenue ' + (dRev >= 0 ? 'up ' : 'down ') + Math.abs(dRev).toFixed(1) + '% vs previous period',
            s: money(rev) + ' this period against ' + money(revP) + ' in the preceding ' + (frappe.datetime.get_diff(D.td, D.fd) + 1) + ' days.' });
        if (arTot > 0) ins.push({ ic: 'fa-clock-o', c: arOver / arTot > .4 ? PAL.red : PAL.orange,
            t: Math.round(arOver / arTot * 100) + '% of receivables are overdue',
            s: money(arOver) + ' past due out of ' + money(arTot) + ' outstanding from customers.' });
        if (apTot > 0) ins.push({ ic: 'fa-credit-card', c: apOver / apTot > .4 ? PAL.red : PAL.orange,
            t: Math.round(apOver / apTot * 100) + '% of payables are overdue',
            s: money(apOver) + ' past due out of ' + money(apTot) + ' owed to suppliers.' });
        if (topCust.length && rev > 0) {
            const top3 = sum(topCust.slice(0, 3), 'value') / rev * 100;
            ins.push({ ic: 'fa-users', c: top3 > 60 ? PAL.orange : PAL.blue, t: 'Top 3 customers = ' + top3.toFixed(0) + '% of revenue',
                s: top3 > 60 ? 'High concentration. Losing one account would hit revenue hard.' : 'Revenue is reasonably spread across customers.' });
        }
        if (soVal > 0 || poVal > 0) ins.push({ ic: 'fa-list-alt', c: PAL.purple, t: 'Order book: ' + money(soVal) + ' to deliver, ' + money(poVal) + ' to receive',
            s: 'Open sales orders vs open purchase orders still pending fulfilment.' });
        if (inv && inv.below) ins.push({ ic: 'fa-exclamation-triangle', c: PAL.red, t: fmt(inv.below) + ' inventory records are below reorder point',
            s: fmt(inv.zero) + ' have zero stock and ' + fmt(inv.aRisk) + ' A-class records are below safety stock. Open Inventory Planning.' });
        if (woQty) ins.push({ ic: 'fa-industry', c: PAL.cyan, t: woPct.toFixed(0) + '% of work-order quantity produced',
            s: fmt(woDone) + ' of ' + fmt(woQty) + ' units across ' + fmt(D.wo.length) + ' work orders; ' + fmt(woOpen) + ' still open.' });

        const kpis = [
            { l: 'Revenue', v: rev, kind: 'm', n: chip(rev, revP) + ' vs prior', c: PAL.blue, sp: revM, route: ['List', 'Sales Invoice', { company: D.c }] },
            { l: 'Purchases', v: pur, kind: 'm', n: chip(pur, purP, false) + ' vs prior', c: PAL.purple, sp: purM, route: ['List', 'Purchase Invoice', { company: D.c }] },
            { l: 'Revenue less Purchases', v: rev - pur, kind: 'm', n: 'Cash-flow proxy for the period', c: (rev - pur) >= 0 ? PAL.green : PAL.red },
            { l: 'Invoices Raised', v: D.si.length, n: 'Avg ' + money(D.si.length ? rev / D.si.length : 0) + ' per invoice', c: PAL.cyan },
            { l: 'Active Customers', v: custNow, n: chip(custNow, custPrev) + ' vs prior', c: PAL.blue },
            { l: 'Receivables', v: arTot, kind: 'm', n: money(arOver) + ' overdue', c: PAL.orange, route: ['List', 'Sales Invoice', { company: D.c, status: 'Overdue' }] },
            { l: 'Payables', v: apTot, kind: 'm', n: money(apOver) + ' overdue', c: PAL.red, route: ['List', 'Purchase Invoice', { company: D.c, status: 'Overdue' }] },
            { l: 'Open Sales Orders', v: soVal, kind: 'm', n: D.so.length + ' orders awaiting delivery', c: PAL.green, route: ['List', 'Sales Order', { company: D.c, status: ['in', ['To Deliver and Bill', 'To Deliver', 'To Bill']] }] },
            { l: 'Open Purchase Orders', v: poVal, kind: 'm', n: D.po.length + ' orders awaiting receipt', c: PAL.purple, route: ['List', 'Purchase Order', { company: D.c, status: ['in', ['To Receive and Bill', 'To Receive', 'To Bill']] }] },
            { l: 'Stock Value', v: stockVal, kind: 'm', n: fmt(stockItems) + ' items in stock', c: PAL.cyan },
            { l: 'Work Orders Open', v: woOpen, n: woPct.toFixed(0) + '% qty produced', c: PAL.blue, route: ['List', 'Work Order', { company: D.c }] },
            { l: 'Below Reorder Point', v: inv ? inv.below : 0, n: inv ? fmt(inv.zero) + ' zero-stock records' : 'Inventory Status report unavailable', c: PAL.red, page: 'warehouse-item-trans' }
        ];

        const sec = (c, t, s) => `<div class="ex-sec" style="--c:${c}"><i></i><div><b>${t}</b><span>${s}</span></div></div>`;
        const card = (t, s, tag, body, full) => `<div class="ex-card ${full ? 'full' : ''}"><div class="ex-card-h">
            <div><div class="ex-card-t">${t}</div><div class="ex-card-s">${s}</div></div><span class="ex-tag">${tag}</span></div>${body}</div>`;

        const html = `
            <div class="ex-kpis">${kpis.map((k, i) => `
                <div class="ex-kpi ${(k.route || k.page) ? 'click' : ''}" style="--c:${k.c};--i:${i}" data-kpi="${i}">
                    <div class="ex-kpi-l">${esc(k.l)}</div>
                    <div class="ex-kpi-v"><span data-count="${k.v}" data-kind="${k.kind || 'n'}">${k.kind === 'm' ? money(k.v) : fmt(k.v)}</span></div>
                    <div class="ex-kpi-n">${k.n}</div>
                    ${k.sp ? sparkline(k.sp, k.c) : ''}
                </div>`).join('')}</div>

            ${ins.length ? card('Key Findings', 'Generated automatically from this period\'s data', 'AUTO ANALYSIS',
                `<div class="ex-ins">${ins.map(x => `<div class="ex-in" style="--c:${x.c}"><div class="ex-in-i"><i class="fa ${x.ic}"></i></div>
                    <div><b>${esc(x.t)}</b><span>${esc(x.s)}</span></div></div>`).join('')}</div>`, true) : ''}

            ${sec(PAL.blue, 'Sales & Purchase Trend', 'Month by month, company currency')}
            <div class="ex-grid">
                ${card('Revenue vs Purchases', 'Invoiced value per month. Line shows revenue less purchases.', 'MONTHLY',
                    colChart(months.map(monthLabel), [
                        { name: 'Revenue', color: PAL.blue, values: revM },
                        { name: 'Purchases', color: PAL.purple, values: purM }
                    ], { line: { name: 'Revenue less purchases', color: PAL.green, values: revM.map((v, i) => v - purM[i]) } }), true)}
                ${card('Top Customers', 'By invoiced value. Click to open their invoices.', 'TOP 10',
                    hbars(topCust, PAL.blue, 'cust', rev))}
                ${card('Top Suppliers', 'By purchase invoice value. Click to open their invoices.', 'TOP 10',
                    hbars(topSupp, PAL.purple, 'supp', pur))}
                ${card('Top Selling Items', 'By net sales amount', 'TOP 10',
                    hbars(topItems, PAL.cyan, '', sum(D.items, 'amount')), true)}
            </div>

            ${sec(PAL.orange, 'Cash & Commitments', 'Who owes us, whom we owe, and what is still to ship or receive')}
            <div class="ex-grid">
                ${card('Receivables vs Payables Ageing', 'Outstanding amount by days past due date', 'AGEING',
                    colChart(['Not due', '1–30', '31–60', '61–90', '90+'], [
                        { name: 'Receivables', color: PAL.orange, values: arAge },
                        { name: 'Payables', color: PAL.red, values: apAge }
                    ]))}
                ${card('Order Book', 'Open sales orders (to deliver) and purchase orders (to receive) by due month', 'PENDING',
                    colChart(obCats, [
                        { name: 'Sales to deliver', color: PAL.green, values: soB },
                        { name: 'Purchases to receive', color: PAL.purple, values: poB }
                    ]))}
            </div>

            ${sec(PAL.cyan, 'Stock & Production', 'Where inventory value sits and how manufacturing is progressing')}
            <div class="ex-grid">
                ${card('Stock Value by Warehouse', 'Current valuation. Click a warehouse to open its stock.', 'BIN VALUE',
                    donut(whParts, 'Stock value', 'wh', v => money(v)))}
                ${card('Work Order Status', 'Work orders created in the selected period. Click a status to list them.', 'PRODUCTION',
                    donut(woParts, 'Work orders', 'wos'))}
                ${card('Inventory Risk', 'From the Inventory Status report (all item-warehouse records)', 'RISK',
                    inv ? `<div class="ex-risk">
                        <div><b style="color:${PAL.red}">${fmt(inv.zero)}</b>Zero-stock records</div>
                        <div><b style="color:${PAL.orange}">${fmt(inv.below)}</b>Below reorder point</div>
                        <div><b style="color:${PAL.red}">${fmt(inv.aRisk)}</b>A-class below safety</div></div>
                        <div class="ex-card-s" style="margin-top:12px">${fmt(inv.n)} records analysed. <a data-nav="inv" style="cursor:pointer">Open Inventory Planning →</a></div>`
                        : '<div class="ex-empty">Inventory Status report could not be loaded for this company and period.</div>', true)}
            </div>
        `;

        D.kpis = kpis; D.topCust = topCust;
        $('#ex-body').html(html).show();
        countUp($('#ex-body')[0]);

        $('#ex-sub').text(D.c + ' · ' + frappe.datetime.str_to_user(D.fd) + ' to ' + frappe.datetime.str_to_user(D.td) +
            ' · compared with ' + frappe.datetime.str_to_user(D.pFrom) + ' to ' + frappe.datetime.str_to_user(D.pTo));

        let msg = '<div class="alert alert-success"><i class="fa fa-check-circle"></i> Dashboard refreshed · ' +
            fmt(D.si.length) + ' sales invoices · ' + fmt(D.pi.length) + ' purchase invoices</div>';
        if (loadErrors.length) {
            msg += '<div class="alert alert-warning">Could not load (permission or field issue): <b>' + esc(loadErrors.join(', ')) + '</b>. Those figures show as zero.</div>';
        }
        $('#ex-msg').html(msg);
    }

    $(page.main).on('click', '#ex-run', load);

    $(page.main).on('click', '[data-kpi]', function () {
        const k = D && D.kpis[Number($(this).attr('data-kpi'))];
        if (!k) return;
        if (k.page) bus.nav('inv');
        else if (k.route) frappe.set_route.apply(null, k.route);
    });
    $(page.main).on('click', '[data-cust]', function () {
        frappe.set_route('List', 'Sales Invoice', { company: D.c, customer: $(this).attr('data-cust') });
    });
    $(page.main).on('click', '[data-supp]', function () {
        frappe.set_route('List', 'Purchase Invoice', { company: D.c, supplier: $(this).attr('data-supp') });
    });
    $(page.main).on('click', '[data-wh]', function () {
        const w = $(this).attr('data-wh');
        if (w === 'Other warehouses') return;
        frappe.set_route('List', 'Bin', { warehouse: w });
    });
    $(page.main).on('click', '[data-wos]', function () {
        frappe.set_route('List', 'Work Order', { company: D.c, status: $(this).attr('data-wos') });
    });

    frappe.db.get_list('Company', { fields: ['name'], limit: 1, order_by: 'name asc' }).then(list => {
        if (!list || !list.length) return;
        company.set_value(frappe.defaults.get_user_default('Company') || list[0].name);
    });
}


frappe.pages['supply-chain'].on_page_load = function (wrapper) {

    const page = frappe.ui.make_app_page({
        parent: wrapper,
        title: 'Inventory & Business Intelligence',
        single_column: true
    });

    const bus = {};
    const TABS = [['inv', 'fa-cubes', 'Inventory Planning'], ['item', 'fa-search', 'Item 360°'], ['warehouse', 'fa-building', 'Warehouse 360°'], ['exec', 'fa-tachometer', 'Executive Dashboard']];

    $(page.main).html(`
        <style>
            .nv-bar{display:flex;gap:8px;padding:12px 18px 0;background:var(--bg-color);position:sticky;top:0;z-index:50;flex-wrap:wrap}
            .nv-tab{padding:9px 16px;border-radius:10px 10px 0 0;font-size:12px;font-weight:800;cursor:pointer;color:var(--text-muted);
                background:var(--subtle-fg);border:1px solid var(--border-color);border-bottom:0;user-select:none}
            .nv-tab.on{background:var(--card-bg);color:var(--text-color);box-shadow:0 -3px 0 #168C83 inset}
            .nv-pane{display:none}.nv-pane.on{display:block}
        </style>
        <div class="nv-bar">${TABS.map(t => `<div class="nv-tab" data-nvtab="${t[0]}"><i class="fa ${t[1]}"></i> ${t[2]}</div>`).join('')}</div>
        ${TABS.map(t => `<div class="nv-pane" data-pane="${t[0]}"></div>`).join('')}
    `);

    const pane = k => ({ main: $(page.main).find(`[data-pane="${k}"]`)[0] });

    bus.nav = k => {
        $(page.main).find('.nv-tab').removeClass('on').filter(`[data-nvtab="${k}"]`).addClass('on');
        $(page.main).find('.nv-pane').removeClass('on').filter(`[data-pane="${k}"]`).addClass('on');
        window.scrollTo({ top: 0 });
    };

    $(page.main).on('click', '[data-nvtab]', function () { bus.nav($(this).attr('data-nvtab')); });
    $(page.main).on('click', '[data-nav]', function () { bus.nav($(this).attr('data-nav')); });

    initInventory(wrapper, pane('inv'), bus);
    initItem360(wrapper, pane('item'), bus);
    initWarehouse360(wrapper, pane('warehouse'), bus);
    initExecutive(wrapper, pane('exec'), bus);

    bus.nav('inv');
};
