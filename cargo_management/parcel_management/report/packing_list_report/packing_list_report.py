# Copyright (c) 2025, Agile Shift and contributors
# For license information, please see license.txt

# import frappe


import frappe

def execute(filters=None):
	columns = get_columns()
	data = get_data(filters)
	return columns, data


def get_columns():
	return [
		{"label": "Tracking Number", "fieldname": "tracking_number", "fieldtype": "Data",  "width": 100},
		{"label": "QTY.", "fieldname": "qty", "fieldtype": "Data", "width": 100},
		{"label": "Piece Type", "fieldname": "piece_type", "fieldtype": "Link",  "options": "Item","width": 100},
		{"label": "Description", "fieldname": "description", "fieldtype": "Small Text", "width": 160},
		{"label": "Shipper Name", "fieldname": "shipper_name", "fieldtype": "Link", "options": "Customer", "width": 160},
		{"label": "Receiver Name", "fieldname": "receiver_name", "fieldtype": "Link" , "options": "Customer", "width": 160},
		{"label": "Receiver Phone", "fieldname": "receiver_phone", "fieldtype": "Data", "width": 100},
		{"label": "Weight (lbs)", "fieldname": "weight", "fieldtype": "Int", "width": 100},
		{"label": "Comments", "fieldname": "comments", "fieldtype": "Data", "width": 100},
		
	]


def get_data(filters):
	data = []
	parent_filters = {}
	if filters.get("tracking_number"):
		parent_filters["name"] = ["like", f"%{filters.tracking_number}%"]
	if filters.get("shipper_name"):
		parent_filters["shipper_name"] = filters.shipper_name
	if filters.get("receiver_name"):
		parent_filters["receiver_name"] = filters.receiver_name
	if filters.get("from_date") and filters.get("to_date"):
		parent_filters["creation"] = ["between", [filters.from_date, filters.to_date]]
	parents = frappe.get_all("Parcel", filters=parent_filters, fields=["*"])

	for p in parents:
		children = frappe.get_all(
			"Parcel Content",
			filters={"parent": p.name},
			fields=["*"]
		)
		# frappe.msgprint(f"children{children}")

		# if no children, still add parent row (optional)
		if not children:
			continue
			
		# otherwise, add one row for each child
		for c in children:
			data.append({
				"parcel": p.name,
				"sender": p.sender,
				"receiver": p.receiver,
				"posting_date": p.posting_date,
				"item_name": c.item_name,
				"qty": c.qty,
				"weight": c.weight,

				"tracking_number": p.name,
				"qty": c.qty,
				"piece_type": c.item_code,
				"description": c.description,
				"shipper_name": p.shipper_name,
				"receiver_name": p.receiver_name,
				"receiver_phone": p.receiver_number,
				"weight": c.actual_weight,
				"comments":p.notes
			})

	return data

