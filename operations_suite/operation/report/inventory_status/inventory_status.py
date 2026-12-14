import frappe
from frappe import _
from collections import defaultdict
from math import sqrt

# ============================================================
# INVENTORY CONTROL TOWER - ERPNext V15
# ============================================================

LEAD_TIME_DAYS = 45
LEAD_TIME_STD_DEV = 10
REVIEW_DAYS = 14

ABC_A_COVERAGE = 3.0
ABC_B_COVERAGE = 1.5
ABC_C_COVERAGE = 1.0


# ============================================================
# SQL
# ============================================================

SQL_QUERY = """
WITH
warehouses AS (
    SELECT name AS warehouse
    FROM `tabWarehouse`
    WHERE company = %(company)s
      AND is_group = 0
),
items AS (
    SELECT
        name AS item_code,
        item_name,
        brand,
        stock_uom,
        custom_workcenterplace AS workcenter_place,
        COALESCE(include_item_in_manufacturing, 0)
            AS include_item_in_manufacturing
    FROM `tabItem`
    WHERE is_stock_item = 1
      AND disabled = 0
),
period_stats AS (
    SELECT
        GREATEST(
            TIMESTAMPDIFF(
                MONTH,
                DATE_FORMAT(%(from_date)s, '%%Y-%%m-01'),
                DATE_FORMAT(%(to_date)s, '%%Y-%%m-01')
            ) + 1,
            1
        ) AS months
),
consumption AS (
    SELECT
        sle.item_code,
        sle.warehouse,
        YEAR(sle.posting_date) AS sales_year,
        MONTH(sle.posting_date) AS sales_month,
        ABS(SUM(sle.actual_qty)) AS consumption_qty
    FROM `tabStock Ledger Entry` sle
    LEFT JOIN `tabStock Entry` se
        ON se.name = sle.voucher_no
       AND sle.voucher_type = 'Stock Entry'
    INNER JOIN warehouses w
        ON w.warehouse = sle.warehouse
    INNER JOIN items i
        ON i.item_code = sle.item_code
    WHERE sle.company = %(company)s
      AND sle.is_cancelled = 0
      AND sle.posting_date BETWEEN %(from_date)s AND %(to_date)s
      AND sle.actual_qty < 0
      AND (
            sle.voucher_type = 'Delivery Note'
            OR (
                sle.voucher_type = 'Stock Entry'
                AND se.purpose IN (
                    'Material Issue',
                    'Manufacture',
                    'Repack',
                    'Material Consumption for Manufacture',
                    'Send to Subcontractor'
                )
            )
      )
    GROUP BY
        sle.item_code,
        sle.warehouse,
        YEAR(sle.posting_date),
        MONTH(sle.posting_date)
),
warehouse_demand_raw AS (
    SELECT
        item_code,
        warehouse,
        SUM(consumption_qty) AS total_consumption,
        SUM(consumption_qty * consumption_qty) AS sum_of_squares
    FROM consumption
    GROUP BY item_code, warehouse
),
warehouse_demand AS (
    SELECT
        d.item_code,
        d.warehouse,
        d.total_consumption,
        d.total_consumption / ps.months AS ams,
        CASE
            WHEN ps.months <= 1 THEN 0
            ELSE SQRT(
                GREATEST(
                    (
                        d.sum_of_squares
                        - (
                            d.total_consumption
                            * d.total_consumption
                            / ps.months
                        )
                    ) / (ps.months - 1),
                    0
                )
            )
        END AS monthly_std_dev
    FROM warehouse_demand_raw d
    CROSS JOIN period_stats ps
),
company_demand AS (
    SELECT
        item_code,
        SUM(total_consumption) AS company_consumption,
        SUM(ams) AS company_ams
    FROM warehouse_demand
    GROUP BY item_code
),
abc_calc AS (
    SELECT
        d.*,
        SUM(d.company_ams) OVER (
            ORDER BY d.company_ams DESC, d.item_code
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS cumulative_ams,
        SUM(d.company_ams) OVER () AS total_ams
    FROM company_demand d
),
abc_classification AS (
    SELECT
        a.*,
        CASE
            WHEN a.total_ams = 0 THEN 'C'
            WHEN a.cumulative_ams / a.total_ams <= 0.70 THEN 'A'
            WHEN a.cumulative_ams / a.total_ams <= 0.85 THEN 'B'
            ELSE 'C'
        END AS abc_class
    FROM abc_calc a
),
stock_ranked AS (
    SELECT
        sle.item_code,
        sle.warehouse,
        sle.qty_after_transaction,
        ROW_NUMBER() OVER (
            PARTITION BY sle.item_code, sle.warehouse
            ORDER BY
                sle.posting_date DESC,
                sle.posting_time DESC,
                sle.creation DESC,
                sle.name DESC
        ) AS rn
    FROM `tabStock Ledger Entry` sle
    INNER JOIN warehouses w
        ON w.warehouse = sle.warehouse
    INNER JOIN items i
        ON i.item_code = sle.item_code
    WHERE sle.company = %(company)s
      AND sle.is_cancelled = 0
      AND sle.posting_date <= %(to_date)s
      AND sle.warehouse IS NOT NULL
),
stock AS (
    SELECT
        item_code,
        warehouse,
        qty_after_transaction AS actual_qty
    FROM stock_ranked
    WHERE rn = 1
),
current_bin AS (
    SELECT
        b.item_code,
        b.warehouse,
        COALESCE(b.actual_qty, 0) AS bin_actual_qty,
        COALESCE(b.reserved_qty, 0) AS reserved_qty,
        COALESCE(b.projected_qty, 0) AS projected_qty
    FROM `tabBin` b
    INNER JOIN warehouses w
        ON w.warehouse = b.warehouse
    INNER JOIN items i
        ON i.item_code = b.item_code
),
sales_order_demand AS (
    SELECT
        soi.item_code,
        COALESCE(soi.warehouse, so.set_warehouse) AS warehouse,
        SUM(
            GREATEST(
                (
                    COALESCE(soi.qty, 0)
                    - COALESCE(soi.delivered_qty, 0)
                ) * COALESCE(soi.conversion_factor, 1),
                0
            )
        ) AS pending_so_qty
    FROM `tabSales Order Item` soi
    INNER JOIN `tabSales Order` so
        ON so.name = soi.parent
    INNER JOIN warehouses w
        ON w.warehouse = COALESCE(
            soi.warehouse,
            so.set_warehouse
        )
    INNER JOIN items i
        ON i.item_code = soi.item_code
    WHERE so.docstatus = 1
      AND so.company = %(company)s
      AND so.status NOT IN ('Closed', 'Completed')
      AND soi.item_code IS NOT NULL
      AND COALESCE(soi.delivered_qty, 0)
          < COALESCE(soi.qty, 0)
    GROUP BY
        soi.item_code,
        COALESCE(soi.warehouse, so.set_warehouse)
),
nrv AS (
    SELECT
        sii.item_code,
        MAX(sii.rate) AS unit_nrv
    FROM `tabSales Invoice Item` sii
    INNER JOIN `tabSales Invoice` si
        ON si.name = sii.parent
    WHERE si.company = %(company)s
      AND si.docstatus = 1
      AND si.posting_date BETWEEN %(from_date)s AND %(to_date)s
      AND si.is_return = 0
    GROUP BY sii.item_code
),
item_warehouses AS (
    SELECT item_code, warehouse FROM stock
    UNION
    SELECT item_code, warehouse FROM current_bin
    UNION
    SELECT item_code, warehouse FROM consumption
    UNION
    SELECT item_code, warehouse FROM sales_order_demand
)
SELECT
    %(company)s AS company,
    iw.warehouse,
    i.item_code,
    i.item_name,
    i.brand,
    i.workcenter_place,
    i.stock_uom,
    COALESCE(i.include_item_in_manufacturing, 0)
        AS include_item_in_manufacturing,
    COALESCE(wd.total_consumption, 0) AS total_consumption,
    COALESCE(wd.ams, 0) AS ams,
    COALESCE(wd.monthly_std_dev, 0) AS monthly_std_dev,
    COALESCE(cd.company_ams, 0) AS company_ams,
    COALESCE(ac.abc_class, 'C') AS abc_class,
    COALESCE(s.actual_qty, 0) AS ledger_actual_qty,
    COALESCE(cb.bin_actual_qty, 0) AS bin_actual_qty,
    CASE WHEN cb.item_code IS NULL THEN 0 ELSE 1 END AS has_bin,
    COALESCE(cb.reserved_qty, 0) AS reserved_qty,
    COALESCE(cb.projected_qty, 0) AS projected_qty,
    COALESCE(sd.pending_so_qty, 0) AS pending_so_qty,
    COALESCE(n.unit_nrv, 0) AS unit_nrv
FROM item_warehouses iw
INNER JOIN items i
    ON i.item_code = iw.item_code
LEFT JOIN warehouse_demand wd
    ON wd.item_code = iw.item_code
   AND wd.warehouse = iw.warehouse
LEFT JOIN company_demand cd
    ON cd.item_code = iw.item_code
LEFT JOIN abc_classification ac
    ON ac.item_code = iw.item_code
LEFT JOIN stock s
    ON s.item_code = iw.item_code
   AND s.warehouse = iw.warehouse
LEFT JOIN current_bin cb
    ON cb.item_code = iw.item_code
   AND cb.warehouse = iw.warehouse
LEFT JOIN sales_order_demand sd
    ON sd.item_code = iw.item_code
   AND sd.warehouse = iw.warehouse
LEFT JOIN nrv n
    ON n.item_code = iw.item_code
ORDER BY
    i.workcenter_place,
    iw.warehouse,
    i.item_code
"""


# ============================================================
# REPORT COLUMNS
# ============================================================

COLUMNS = [
    {"label": "Company", "fieldname": "company", "fieldtype": "Link", "options": "Company", "width": 150},
    {"label": "Warehouse", "fieldname": "warehouse", "fieldtype": "Link", "options": "Warehouse", "width": 175},
    {"label": "Work Center / Line", "fieldname": "workcenter_place", "fieldtype": "Data", "width": 155},
    {"label": "Item Code", "fieldname": "item_code", "fieldtype": "Link", "options": "Item", "width": 135},
    {"label": "Item Name", "fieldname": "item_name", "fieldtype": "Data", "width": 180},
    {"label": "Brand", "fieldname": "brand", "fieldtype": "Data", "width": 100},
    {"label": "Manufacturing Item?", "fieldname": "manufacturing_item", "fieldtype": "Data", "width": 125},
    {"label": "Supply Route", "fieldname": "supply_route", "fieldtype": "Data", "width": 110},
    {"label": "ABC", "fieldname": "abc_class", "fieldtype": "Data", "width": 50},
    {"label": "Historical Consumption", "fieldname": "historical_demand", "fieldtype": "Float", "width": 135},
    {"label": "Company AMS", "fieldname": "company_ams", "fieldtype": "Float", "width": 100},
    {"label": "Warehouse AMS", "fieldname": "ams", "fieldtype": "Float", "width": 105},
    {"label": "Daily Demand", "fieldname": "daily_demand", "fieldtype": "Float", "width": 95},
    {"label": "Pending SO Demand", "fieldname": "pending_so_demand", "fieldtype": "Float", "width": 120},
    {"label": "Safety Stock", "fieldname": "safety_stock", "fieldtype": "Float", "width": 100},
    {"label": "Reorder Point", "fieldname": "reorder_point", "fieldtype": "Float", "width": 105},
    {"label": "Target Opening Stock", "fieldname": "target_opening_stock", "fieldtype": "Float", "width": 135},
    {"label": "On Hand", "fieldname": "on_hand", "fieldtype": "Float", "width": 85},
    {"label": "Reserved Stock", "fieldname": "reserved_stock", "fieldtype": "Float", "width": 100},
    {"label": "Available Stock", "fieldname": "available_stock", "fieldtype": "Float", "width": 105},
    {"label": "Planning Stock", "fieldname": "planning_stock", "fieldtype": "Float", "width": 100},
    {"label": "Days Cover", "fieldname": "days_cover", "fieldtype": "Float", "width": 85},
    {"label": "Cover Months", "fieldname": "cover_months", "fieldtype": "Float", "width": 90},
    {"label": "Reorder Quantity", "fieldname": "reorder_qty", "fieldtype": "Float", "width": 110},
    {"label": "Transfer In Qty", "fieldname": "transfer_in_qty", "fieldtype": "Float", "width": 105},
    {"label": "Transfer Out Qty", "fieldname": "transfer_out_qty", "fieldtype": "Float", "width": 105},
    {"label": "Excess Transferable", "fieldname": "excess_transferable_qty", "fieldtype": "Float", "width": 125},
    {"label": "Purchase Required Qty", "fieldname": "purchase_required_qty", "fieldtype": "Float", "width": 125},
    {"label": "Manufacturing Required Qty", "fieldname": "manufacturing_required_qty", "fieldtype": "Float", "width": 145},
    {"label": "Transfer Recommendation", "fieldname": "transfer_details", "fieldtype": "Data", "width": 240},
    {"label": "Unit NRV", "fieldname": "unit_nrv", "fieldtype": "Currency", "width": 95},
    {"label": "Excess Value INR L", "fieldname": "risk_value_inr_l", "fieldtype": "Float", "width": 115},
    {"label": "Line Item Count", "fieldname": "line_item_count", "fieldtype": "Int", "width": 95},
    {"label": "Line Total On Hand", "fieldname": "line_total_on_hand", "fieldtype": "Float", "width": 115},
    {"label": "Line Available Qty", "fieldname": "line_available_qty", "fieldtype": "Float", "width": 115},
    {"label": "Line Purchase Qty", "fieldname": "line_purchase_qty", "fieldtype": "Float", "width": 110},
    {"label": "Line Manufacturing Qty", "fieldname": "line_manufacturing_qty", "fieldtype": "Float", "width": 135},
    {"label": "Status", "fieldname": "status", "fieldtype": "Data", "width": 155}
]


# ============================================================
# VALIDATION AND HELPERS
# ============================================================

def validate_filters(filters):
    if not filters.get("company"):
        frappe.throw(_("Company is mandatory."))

    if not filters.get("from_date") or not filters.get("to_date"):
        frappe.throw(_("From Date and To Date are mandatory."))

    if filters.from_date > filters.to_date:
        frappe.throw(_("From Date cannot be greater than To Date."))


def num(value):
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def is_manufacturing_item(value):
    return str(value).strip().lower() in ("1", "true", "yes")


# ============================================================
# PREPARE ITEM + WAREHOUSE ROWS
# ============================================================

def prepare_rows(rows, is_current_report):
    data = []

    for row in rows:

        manufacturing = is_manufacturing_item(
            row.include_item_in_manufacturing
        )

        if is_current_report:
            if row.has_bin:
                on_hand = num(row.bin_actual_qty)
            else:
                on_hand = num(row.ledger_actual_qty)
        else:
            on_hand = num(row.ledger_actual_qty)

        ams = num(row.ams)
        company_ams = num(row.company_ams)
        monthly_std_dev = num(row.monthly_std_dev)
        abc = row.abc_class or "C"

        if abc == "A":
            z_score = 2.0537
            coverage_months = ABC_A_COVERAGE
        elif abc == "B":
            z_score = 0.8416
            coverage_months = ABC_B_COVERAGE
        else:
            z_score = 0.5244
            coverage_months = ABC_C_COVERAGE

        daily_demand = ams / 30
        daily_std_dev = monthly_std_dev / sqrt(30)

        safety_stock = z_score * sqrt(
            (
                daily_std_dev ** 2
                * (LEAD_TIME_DAYS + REVIEW_DAYS)
            )
            + (
                daily_demand ** 2
                * LEAD_TIME_STD_DEV ** 2
            )
        )

        abc_target = ams * coverage_months

        protection_target = (
            daily_demand * (LEAD_TIME_DAYS + REVIEW_DAYS)
        ) + safety_stock

        target_stock = max(abc_target, protection_target)

        reorder_point = (
            daily_demand * LEAD_TIME_DAYS
        ) + safety_stock

        if is_current_report:
            reserved = num(row.reserved_qty)
            available = max(on_hand - reserved, 0)
            planning_stock = num(row.projected_qty)
            pending_so = num(row.pending_so_qty)
        else:
            reserved = 0
            available = max(on_hand, 0)
            planning_stock = on_hand
            pending_so = 0

        reorder_qty = max(target_stock - on_hand, 0)

        days_cover = (
            available / daily_demand
            if daily_demand > 0 else 0
        )

        cover_months = (
            available / ams
            if ams > 0 else 0
        )

        # Manufacturing items belong to a production line.
        # Purchase items belong to the company-wide procurement group.
        if manufacturing:
            planning_group = row.workcenter_place or "Not Assigned"
            display_workcenter = planning_group
        else:
            planning_group = "Company-wide"
            display_workcenter = "Company-wide"

        data.append({
            "company": row.company,
            "warehouse": row.warehouse,

            "workcenter_place": display_workcenter,
            "item_workcenter_place": row.workcenter_place or "Not Assigned",
            "planning_group": planning_group,

            "item_code": row.item_code,
            "item_name": row.item_name,
            "brand": row.brand,
            "stock_uom": row.stock_uom,

            "include_item_in_manufacturing": (
                1 if manufacturing else 0
            ),

            "manufacturing_item": (
                "Yes" if manufacturing else "No"
            ),

            "supply_route": (
                "Manufacture" if manufacturing else "Purchase"
            ),

            "abc_class": abc,

            "historical_demand": round(
                num(row.total_consumption), 2
            ),

            "company_ams": round(company_ams, 2),
            "ams": round(ams, 2),
            "daily_demand": round(daily_demand, 2),
            "pending_so_demand": round(pending_so, 2),

            "safety_stock": round(safety_stock, 2),
            "reorder_point": round(reorder_point, 2),
            "target_opening_stock": round(target_stock, 2),

            "on_hand": round(on_hand, 2),
            "reserved_stock": round(reserved, 2),
            "available_stock": round(available, 2),
            "planning_stock": round(planning_stock, 2),

            "days_cover": round(days_cover, 1),
            "cover_months": round(cover_months, 2),
            "reorder_qty": round(reorder_qty, 2),

            "transfer_in_qty": 0,
            "transfer_out_qty": 0,
            "excess_transferable_qty": 0,

            "purchase_required_qty": 0,
            "manufacturing_required_qty": 0,

            "transfer_details": "",
            "transfer_moves": [],

            "unit_nrv": round(num(row.unit_nrv), 2),
            "risk_value_inr_l": 0,

            "line_item_count": 0,
            "line_total_on_hand": 0,
            "line_available_qty": 0,
            "line_purchase_qty": 0,
            "line_manufacturing_qty": 0,

            "status": "OK"
        })

    return data


# ============================================================
# MANUFACTURING REQUIREMENT
# ============================================================

def set_manufacturing_requirement(row, effective_stock):

    row["manufacturing_required_qty"] = 0
    row["purchase_required_qty"] = 0

    if row["ams"] <= 0:
        return

    if effective_stock > row["reorder_point"]:
        return

    requirement = max(
        row["target_opening_stock"] - effective_stock,
        0
    )

    row["manufacturing_required_qty"] = round(
        requirement, 2
    )


# ============================================================
# PURCHASE REQUIREMENT ALLOCATION
# ============================================================

def allocate_purchase_requirement(rows, total_requirement):
    """
    Allocate one company-wide purchase requirement across
    warehouse rows with deficits.

    The sum of warehouse allocations will equal the
    company-wide purchase requirement.
    """

    for row in rows:
        row["purchase_required_qty"] = 0

    total_requirement = max(num(total_requirement), 0)

    if total_requirement < 0.01:
        return

    deficits = []

    for row in rows:

        if row["ams"] <= 0:
            continue

        deficit = max(
            row["target_opening_stock"] - row["planning_stock"],
            0
        )

        if deficit >= 0.01:
            deficits.append((row, deficit))

    total_deficit = sum(
        deficit for row, deficit in deficits
    )

    if total_deficit <= 0:
        return

    remaining_requirement = min(
        total_requirement,
        total_deficit
    )

    remaining_deficit = total_deficit

    for index, (row, deficit) in enumerate(deficits):

        if remaining_requirement < 0.01:
            break

        if index == len(deficits) - 1:
            allocation = min(
                deficit,
                remaining_requirement
            )
        else:
            allocation = (
                remaining_requirement
                * deficit
                / remaining_deficit
            )

            allocation = min(allocation, deficit)

        allocation = round(allocation, 2)

        row["purchase_required_qty"] = allocation

        remaining_requirement = round(
            remaining_requirement - allocation, 2
        )

        remaining_deficit -= deficit

    # Correct any rounding difference.
    if remaining_requirement >= 0.01 and deficits:
        last_row = deficits[-1][0]

        last_row["purchase_required_qty"] = round(
            last_row["purchase_required_qty"]
            + remaining_requirement,
            2
        )


# ============================================================
# HISTORICAL COMPANY-WIDE PURCHASE REQUIREMENT
# ============================================================

def calculate_historical_purchase_requirement(rows):
    """
    Historical purchase calculation:

    - Group by item across all company warehouses.
    - Do not assign purchase requirements to production lines.
    - Do not recommend current stock transfers for historical dates.
    - Calculate one company-wide requirement.
    """

    total_ams = sum(
        num(row["ams"]) for row in rows
    )

    total_stock = sum(
        num(row["planning_stock"]) for row in rows
    )

    total_reorder_point = sum(
        num(row["reorder_point"]) for row in rows
    )

    total_target = sum(
        num(row["target_opening_stock"]) for row in rows
    )

    if total_ams <= 0:
        return

    if total_stock > total_reorder_point:
        return

    total_requirement = max(
        total_target - total_stock,
        0
    )

    allocate_purchase_requirement(
        rows,
        total_requirement
    )


# ============================================================
# STATUS
# ============================================================

def update_status(row):

    if row["ams"] <= 0 and row["on_hand"] > 0:
        row["status"] = "Dead Stock - SMI"

    elif row["ams"] <= 0:
        row["status"] = "No Demand"

    elif (
        row["purchase_required_qty"] > 0
        and row["transfer_in_qty"] > 0
    ):
        row["status"] = "Transfer + Purchase"

    elif (
        row["manufacturing_required_qty"] > 0
        and row["transfer_in_qty"] > 0
    ):
        row["status"] = "Transfer + Manufacture"

    elif row["purchase_required_qty"] > 0:
        row["status"] = "Purchase Required"

    elif row["manufacturing_required_qty"] > 0:
        row["status"] = "Manufacturing Required"

    elif row["transfer_in_qty"] > 0:
        row["status"] = "Transfer In"

    elif row["transfer_out_qty"] > 0:
        row["status"] = "Transfer Out"

    elif row["available_stock"] <= 0:
        row["status"] = "Stock-out"

    elif row["excess_transferable_qty"] > 0:
        row["status"] = "Excess - SMI Risk"

    else:
        row["status"] = "OK"


# ============================================================
# TRANSFER MATCHING
# ============================================================

def calculate_transfers(data, is_current_report):

    item_groups = defaultdict(list)

    # Separate grouping:
    #
    # Manufacturing: Item + Production Line
    # Purchase:      Item + Company
    #
    for row in data:

        if row["include_item_in_manufacturing"]:

            key = (
                row["item_code"],
                "MANUFACTURING",
                row["workcenter_place"]
            )

        else:

            key = (
                row["item_code"],
                "PURCHASE",
                "COMPANY"
            )

        item_groups[key].append(row)

    # Process each planning group.
    for group_key, item_rows in item_groups.items():

        is_manufacturing = (
            group_key[1] == "MANUFACTURING"
        )

        # ----------------------------------------------------
        # HISTORICAL REPORT
        # ----------------------------------------------------

        if not is_current_report:

            if is_manufacturing:

                # Manufacturing requirement is calculated
                # independently for each production line
                # and warehouse.
                for row in item_rows:

                    set_manufacturing_requirement(
                        row,
                        row["planning_stock"]
                    )

                    update_status(row)

            else:

                # Purchase requirement is calculated once
                # across all company warehouses.
                calculate_historical_purchase_requirement(
                    item_rows
                )

                for row in item_rows:
                    update_status(row)

            continue

        # ----------------------------------------------------
        # CURRENT REPORT
        # ----------------------------------------------------

        donors = []
        receivers = []

        receiver_remaining = {}

        for row in item_rows:

            transferable = max(
                row["available_stock"]
                - row["target_opening_stock"],
                0
            )

            deficit = 0

            if row["planning_stock"] <= row["reorder_point"]:

                deficit = max(
                    row["target_opening_stock"]
                    - row["planning_stock"],
                    0
                )

            row["excess_transferable_qty"] = round(
                transferable, 2
            )

            if transferable >= 0.01:

                donors.append({
                    "row": row,
                    "remaining": round(transferable, 2)
                })

            if deficit >= 0.01:

                receivers.append({
                    "row": row,
                    "remaining": round(deficit, 2)
                })

                receiver_remaining[id(row)] = round(
                    deficit, 2
                )

        donors.sort(
            key=lambda x: x["remaining"],
            reverse=True
        )

        receivers.sort(
            key=lambda x: (
                x["row"]["days_cover"],
                -x["remaining"]
            )
        )

        # ----------------------------------------------------
        # MATCH DONORS AND RECEIVERS
        # ----------------------------------------------------

        for receiver in receivers:

            receiver_row = receiver["row"]

            for donor in donors:

                donor_row = donor["row"]

                if receiver["remaining"] < 0.01:
                    break

                if donor["remaining"] < 0.01:
                    continue

                if (
                    donor_row["warehouse"]
                    == receiver_row["warehouse"]
                ):
                    continue

                transfer_qty = round(
                    min(
                        donor["remaining"],
                        receiver["remaining"]
                    ),
                    2
                )

                if transfer_qty < 0.01:
                    continue

                donor["remaining"] = round(
                    donor["remaining"] - transfer_qty,
                    2
                )

                receiver["remaining"] = round(
                    receiver["remaining"] - transfer_qty,
                    2
                )

                receiver_remaining[id(receiver_row)] = round(
                    receiver["remaining"], 2
                )

                donor_row["transfer_out_qty"] = round(
                    donor_row["transfer_out_qty"]
                    + transfer_qty,
                    2
                )

                receiver_row["transfer_in_qty"] = round(
                    receiver_row["transfer_in_qty"]
                    + transfer_qty,
                    2
                )

                move = {
                    "item_code": group_key[0],
                    "item_name": donor_row["item_name"],
                    "workcenter_place": (
                        donor_row["workcenter_place"]
                    ),
                    "from_warehouse": donor_row["warehouse"],
                    "to_warehouse": receiver_row["warehouse"],
                    "transfer_qty": transfer_qty,
                    "stock_uom": donor_row["stock_uom"]
                }

                donor_row["transfer_moves"].append(move)

                donor_row["transfer_details"] = "; ".join(
                    filter(None, [
                        donor_row["transfer_details"],
                        (
                            f"Send {transfer_qty:.2f} "
                            f"to {receiver_row['warehouse']}"
                        )
                    ])
                )

                receiver_row["transfer_details"] = "; ".join(
                    filter(None, [
                        receiver_row["transfer_details"],
                        (
                            f"Receive {transfer_qty:.2f} "
                            f"from {donor_row['warehouse']}"
                        )
                    ])
                )

        # ----------------------------------------------------
        # FINAL REQUIREMENT AFTER TRANSFERS
        # ----------------------------------------------------

        for row in item_rows:

            row["transfer_in_qty"] = round(
                row["transfer_in_qty"], 2
            )

            row["transfer_out_qty"] = round(
                row["transfer_out_qty"], 2
            )

            original_surplus = max(
                row["available_stock"]
                - row["target_opening_stock"],
                0
            )

            row["excess_transferable_qty"] = round(
                max(
                    original_surplus
                    - row["transfer_out_qty"],
                    0
                ),
                2
            )

            effective_stock = (
                row["planning_stock"]
                + row["transfer_in_qty"]
                - row["transfer_out_qty"]
            )

            if is_manufacturing:

                # Manufacturing requirement remains
                # production-line specific.
                set_manufacturing_requirement(
                    row,
                    effective_stock
                )

            else:

                # Purchase requirement will be assigned
                # after all warehouses in this company-wide
                # item group have completed transfer matching.
                row["purchase_required_qty"] = 0

            row["risk_value_inr_l"] = round(
                row["excess_transferable_qty"]
                * row["unit_nrv"]
                / 100000,
                2
            )

        # ----------------------------------------------------
        # COMPANY-WIDE PURCHASE REQUIREMENT
        # ----------------------------------------------------

        if not is_manufacturing:

            # Remaining receiver deficits are the quantity
            # still required after company-wide transfers.
            total_purchase_requirement = sum(
                max(
                    receiver_remaining.get(id(row), 0),
                    0
                )
                for row in item_rows
            )

            for row in item_rows:

                row["purchase_required_qty"] = round(
                    max(
                        receiver_remaining.get(id(row), 0),
                        0
                    ),
                    2
                )

        # ----------------------------------------------------
        # UPDATE STATUS
        # ----------------------------------------------------

        for row in item_rows:
            update_status(row)


# ============================================================
# WORK CENTER TOTALS
# ============================================================

def calculate_workcenter_totals(data):

    workcenters = defaultdict(lambda: {
        "items": set(),
        "on_hand": 0,
        "available": 0,
        "manufacturing": 0
    })

    # Only manufacturing items contribute to production-line
    # totals. Purchase items are company-wide.
    for row in data:

        if not row["include_item_in_manufacturing"]:
            continue

        wc = row["workcenter_place"] or "Not Assigned"

        summary = workcenters[wc]

        summary["items"].add(row["item_code"])

        summary["on_hand"] += row["on_hand"]

        summary["available"] += row["available_stock"]

        summary["manufacturing"] += (
            row["manufacturing_required_qty"]
        )

    for row in data:

        if not row["include_item_in_manufacturing"]:

            row["line_item_count"] = 0
            row["line_total_on_hand"] = 0
            row["line_available_qty"] = 0
            row["line_purchase_qty"] = 0
            row["line_manufacturing_qty"] = 0

            continue

        summary = workcenters[
            row["workcenter_place"] or "Not Assigned"
        ]

        row["line_item_count"] = len(summary["items"])

        row["line_total_on_hand"] = round(
            summary["on_hand"], 2
        )

        row["line_available_qty"] = round(
            summary["available"], 2
        )

        # Purchase requirement is never allocated to a line.
        row["line_purchase_qty"] = 0

        row["line_manufacturing_qty"] = round(
            summary["manufacturing"], 2
        )


# ============================================================
# REPORT SUMMARY
# ============================================================

def build_report_summary(data):

    def total(field):
        return round(
            sum(num(row.get(field)) for row in data),
            2
        )

    def count_status(status):
        return sum(
            1 for row in data
            if row["status"] == status
        )

    manufacturing_rows = [
        row for row in data
        if row["include_item_in_manufacturing"]
    ]

    production_lines = set(
        row["workcenter_place"]
        for row in manufacturing_rows
    )

    transfer_out = total("transfer_out_qty")
    transfer_in = total("transfer_in_qty")

    purchase_records = sum(
        1 for row in data
        if row["purchase_required_qty"] > 0
    )

    manufacturing_records = sum(
        1 for row in data
        if row["manufacturing_required_qty"] > 0
    )

    return [
        {
            "value": len(set(
                row["item_code"] for row in data
            )),
            "label": _("Unique Items"),
            "datatype": "Int"
        },
        {
            "value": len(set(
                row["warehouse"] for row in data
            )),
            "label": _("Warehouses"),
            "datatype": "Int"
        },
        {
            "value": len(production_lines),
            "label": _("Production Lines"),
            "datatype": "Int"
        },
        {
            "value": total("on_hand"),
            "label": _("Total On Hand"),
            "datatype": "Float"
        },
        {
            "value": total("available_stock"),
            "label": _("Available Stock"),
            "datatype": "Float"
        },
        {
            "value": total("purchase_required_qty"),
            "label": _("Total Company-wide Purchase Requirement"),
            "datatype": "Float"
        },
        {
            "value": total("manufacturing_required_qty"),
            "label": _("Total Manufacturing Requirement"),
            "datatype": "Float"
        },
        {
            "value": transfer_out,
            "label": _("Recommended Transfer Qty (Out)"),
            "datatype": "Float"
        },
        {
            "value": transfer_in,
            "label": _("Recommended Transfer Qty (In)"),
            "datatype": "Float"
        },
        {
            "value": count_status("Stock-out"),
            "label": _("Stock-out Records"),
            "datatype": "Int"
        },
        {
            "value": purchase_records,
            "label": _("Purchase Required Records"),
            "datatype": "Int"
        },
        {
            "value": manufacturing_records,
            "label": _("Manufacturing Required Records"),
            "datatype": "Int"
        },
        {
            "value": total("risk_value_inr_l"),
            "label": _("Remaining Excess Value INR L"),
            "datatype": "Float"
        }
    ]


# ============================================================
# CHART
# ============================================================

def build_status_chart(data):

    labels = [
        "Stock-out",
        "Purchase Required",
        "Manufacturing Required",
        "Transfer + Purchase",
        "Transfer + Manufacture",
        "Transfer In",
        "Transfer Out",
        "Excess - SMI Risk",
        "Dead Stock - SMI",
        "No Demand",
        "OK"
    ]

    values = [
        sum(
            1 for row in data
            if row["status"] == label
        )
        for label in labels
    ]

    return {
        "data": {
            "labels": labels,
            "datasets": [{
                "name": _("Warehouse Item Records"),
                "values": values
            }]
        },
        "type": "bar",
        "height": 340,
        "colors": [
            "#DC2626",
            "#EA580C",
            "#7C3AED",
            "#B45309",
            "#6D28D9",
            "#0284C7",
            "#0891B2",
            "#CA8A04",
            "#9333EA",
            "#64748B",
            "#16A34A"
        ],
        "axisOptions": {
            "xAxisMode": "tick",
            "yAxisMode": "tick"
        },
        "barOptions": {
            "spaceRatio": 0.35
        }
    }


# ============================================================
# EXECUTE
# ============================================================

def execute(filters=None):

    filters = frappe._dict(filters or {})

    validate_filters(filters)

    rows = frappe.db.sql(
        SQL_QUERY,
        filters,
        as_dict=True
    )

    report_date = frappe.utils.getdate(
        filters.to_date
    )

    today = frappe.utils.getdate(
        frappe.utils.nowdate()
    )

    is_current_report = (
        report_date == today
    )

    data = prepare_rows(
        rows,
        is_current_report
    )

    calculate_transfers(
        data,
        is_current_report
    )

    calculate_workcenter_totals(data)

    chart = build_status_chart(data)

    summary = build_report_summary(data)

    return COLUMNS, data, None, chart, summary
