
frappe.query_reports["Sales Invoice Summ"] = {

    filters: [

        {
            fieldname: "company",
            label: __("Company"),
            fieldtype: "Link",
            options: "Company",
            reqd: 1
        },

        {
            fieldname: "from_date",
            label: __("From Date"),
            fieldtype: "Date",
            default: frappe.datetime.month_start(),
            reqd: 1
        },

        {
            fieldname: "to_date",
            label: __("To Date"),
            fieldtype: "Date",
            default: frappe.datetime.get_today(),
            reqd: 1
        },

        {
            fieldname: "customer",
            label: __("Customer"),
            fieldtype: "Link",
            options: "Customer"
        },

        {
            fieldname: "payment_status",
            label: __("Payment Status"),
            fieldtype: "Select",
            options: [
                "All",
                "Paid",
                "Unpaid",
                "Partly Paid",
                "Overdue",
                "Return",
                "Credit Note Issued"
            ].join("\n"),
            default: "All"
        }

    ],

    formatter: function(
        value,
        row,
        column,
        data,
        default_formatter
    ) {

        value = default_formatter(
            value,
            row,
            column,
            data
        );

        if (!data) {
            return value;
        }

        if (column.fieldname === "status") {

            let status = data.status;

            let color = "#64748b";

            if (status === "Paid") {
                color = "#16a34a";
            }

            else if (status === "Unpaid" ||
                     status === "Overdue") {
                color = "#dc2626";
            }

            else if (status === "Partly Paid") {
                color = "#d97706";
            }

            value = `
                <span style="
                    color: ${color};
                    font-weight: 600;
                ">
                    ${frappe.utils.escape_html(status || "")}
                </span>
            `;
        }

        return value;
    }

};

