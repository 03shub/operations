frappe.query_reports["Inventory Status"] = {
    filters: [
        {
            fieldname: "company",
            label: __("Company"),
            fieldtype: "Link",
            options: "Company",
            reqd: 1,
            default: frappe.defaults.get_user_default("Company")
        },
        {
            fieldname: "from_date",
            label: __("From Date"),
            fieldtype: "Date",
            reqd: 1,
            default: frappe.datetime.add_months(
                frappe.datetime.get_today(), -12
            )
        },
        {
            fieldname: "to_date",
            label: __("To Date"),
            fieldtype: "Date",
            reqd: 1,
            default: frappe.datetime.get_today()
        }
    ],

    onload: function(report) {
        report.page.add_inner_button(
            __("Rebuild Report"),
            function() {
                report.refresh();
            }
        );
    },

    formatter: function(
        value, row, column, data, default_formatter
    ) {
        value = default_formatter(value, row, column, data);

        if (!data) return value;

        if (
            column.fieldname === "transfer_out_qty" &&
            flt(data.transfer_out_qty) > 0
        ) {
            value = `<b style="color:#2563eb">${value}</b>`;
        }

        if (
            column.fieldname === "excess_transferable_qty" &&
            flt(data.excess_transferable_qty) > 0
        ) {
            value = `<b style="color:#b45309">${value}</b>`;
        }

        if (column.fieldname === "status") {
            const colors = {
                "Stock-out": "#dc2626",
                "Reorder Now": "#ea580c",
                "Purchase Required": "#ea580c",
                "Manufacturing Required": "#7c3aed",
                "Transfer + Purchase": "#b45309",
                "Transfer + Manufacture": "#6d28d9",
                "Transfer In": "#0284c7",
                "Transfer Out": "#0891b2",
                "Excess - SMI Risk": "#ca8a04",
                "Dead Stock - SMI": "#9333ea",
                "No Demand": "#64748b",
                "OK": "#16a34a"
            };

            const color = colors[data.status];

            if (color) {
                value = `<span style="color:${color};font-weight:700">${value}</span>`;
            }
        }

        return value;
    }
};
