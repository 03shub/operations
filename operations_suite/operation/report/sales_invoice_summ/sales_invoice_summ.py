
import frappe
from frappe import _
from frappe.utils import getdate, flt


def execute(filters=None):
    filters = frappe._dict(filters or {})

    validate_filters(filters)

    columns = get_columns()
    data = get_data(filters)

    report_summary = get_summary(data, filters.company)
    chart = get_monthly_chart(data)

    return columns, data, None, chart, report_summary


def validate_filters(filters):
    if not filters.get("company"):
        frappe.throw(_("Please select Company"))

    if not filters.get("from_date"):
        frappe.throw(_("Please select From Date"))

    if not filters.get("to_date"):
        frappe.throw(_("Please select To Date"))

    from_date = getdate(filters.from_date)
    to_date = getdate(filters.to_date)

    if from_date > to_date:
        frappe.throw(_("From Date cannot be greater than To Date"))


def get_columns():
    return [
        {
            "label": _("Sales Invoice"),
            "fieldname": "name",
            "fieldtype": "Link",
            "options": "Sales Invoice",
            "width": 150
        },
        {
            "label": _("Posting Date"),
            "fieldname": "posting_date",
            "fieldtype": "Date",
            "width": 110
        },
        {
            "label": _("Customer"),
            "fieldname": "customer",
            "fieldtype": "Link",
            "options": "Customer",
            "width": 160
        },
        {
            "label": _("Customer Name"),
            "fieldname": "customer_name",
            "fieldtype": "Data",
            "width": 180
        },
        {
            "label": _("Company"),
            "fieldname": "company",
            "fieldtype": "Link",
            "options": "Company",
            "width": 150
        },
        {
            "label": _("Currency"),
            "fieldname": "currency",
            "fieldtype": "Link",
            "options": "Currency",
            "width": 80
        },
        {
            "label": _("Grand Total"),
            "fieldname": "grand_total",
            "fieldtype": "Currency",
            "options": "currency",
            "width": 130
        },
        {
            "label": _("Paid Amount"),
            "fieldname": "paid_amount",
            "fieldtype": "Currency",
            "options": "currency",
            "width": 130
        },
        {
            "label": _("Outstanding"),
            "fieldname": "outstanding_amount",
            "fieldtype": "Currency",
            "options": "currency",
            "width": 130
        },
        {
            "label": _("Status"),
            "fieldname": "status",
            "fieldtype": "Data",
            "width": 120
        }
    ]


def get_data(filters):
    conditions = {
        "company": filters.company,
        "docstatus": 1,
        "posting_date": [
            "between",
            [filters.from_date, filters.to_date]
        ]
    }

    if filters.get("customer"):
        conditions["customer"] = filters.customer

    if filters.get("payment_status") and filters.payment_status != "All":
        conditions["status"] = filters.payment_status

    fields = [
        "name",
        "posting_date",
        "customer",
        "customer_name",
        "company",
        "currency",
        "grand_total",
        "paid_amount",
        "outstanding_amount",
        "status",
        "base_grand_total",
        "base_paid_amount",
        "base_outstanding_amount"
    ]

    # Use get_list to respect the current user's permissions.
    # Fetch in batches to avoid loading an unlimited result set at once.

    data = []
    start = 0
    page_length = 1000

    while True:
        rows = frappe.get_list(
            "Sales Invoice",
            filters=conditions,
            fields=fields,
            order_by="posting_date desc, name desc",
            start=start,
            page_length=page_length
        )

        if not rows:
            break

        data.extend(rows)

        if len(rows) < page_length:
            break

        start += page_length

    return data


def get_summary(data, company):
    total_invoices = len(data)

    total_sales = sum(
        flt(row.get("base_grand_total"))
        for row in data
    )

    total_paid = sum(
        flt(row.get("base_paid_amount"))
        for row in data
    )

    total_outstanding = sum(
        flt(row.get("base_outstanding_amount"))
        for row in data
    )

    company_currency = frappe.db.get_value(
        "Company",
        company,
        "default_currency"
    ) or "INR"

    return [
        {
            "value": total_invoices,
            "label": _("Total Invoices"),
            "datatype": "Int",
            "indicator": "Blue"
        },
        {
            "value": total_sales,
            "label": _("Total Sales"),
            "datatype": "Currency",
            "currency": company_currency,
            "indicator": "Green"
        },
        {
            "value": total_paid,
            "label": _("Total Paid"),
            "datatype": "Currency",
            "currency": company_currency,
            "indicator": "Green"
        },
        {
            "value": total_outstanding,
            "label": _("Total Outstanding"),
            "datatype": "Currency",
            "currency": company_currency,
            "indicator": "Orange"
        }
    ]


def get_monthly_chart(data):
    monthly_sales = {}

    for row in data:
        month = getdate(row.posting_date).strftime("%b %Y")

        monthly_sales[month] = (
            monthly_sales.get(month, 0)
            + flt(row.get("base_grand_total"))
        )

    labels = list(monthly_sales.keys())
    values = list(monthly_sales.values())

    if not labels:
        return None

    return {
        "data": {
            "labels": labels,
            "datasets": [
                {
                    "name": _("Sales"),
                    "values": values
                }
            ]
        },
        "type": "bar",
        "height": 250,
        "colors": ["#2490EF"]
    }

