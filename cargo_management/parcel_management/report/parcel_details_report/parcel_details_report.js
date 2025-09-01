// Copyright (c) 2025, Agile Shift and contributors
// For license information, please see license.txt

frappe.query_reports["Parcel Details Report"] = {
	"filters": [
        {
            "fieldname": "tracking_number",
            "label": __("Tracking Number"),
            "fieldtype": "Data",
            "width": "100px"
        },
        {
            "fieldname": "shipper_name",
            "label": __("Shipper"),
            "fieldtype": "Link",
            "options": "Customer",
            "width": "150px"
        },
        {
            "fieldname": "receiver_name",
            "label": __("Receiver"),
            "fieldtype": "Link",
            "options": "Customer",
            "width": "150px"
        },
        {
            "fieldname": "from_date",
            "label": __("From Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.add_months(frappe.datetime.get_today(), -1),
        },
        {
            "fieldname": "to_date",
            "label": __("To Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.get_today(),
        }
    ]
};

