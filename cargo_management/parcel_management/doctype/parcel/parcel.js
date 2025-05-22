const transportationManagement = {
    TRANSPORTATIONS: {
        'Sea': { icon: 'ship', color: 'blue' },
        'Air': { icon: 'plane', color: 'red' },
        // يمكنك إضافة أنواع أخرى هنا
    }
};
function recalculate_shipping_amount(dialog) {
    let qty = 1;
    let weight = dialog.get_value('weight') || 0;
    let shipping_rate = dialog.get_value('rate') || 0;

    let new_shipping_amount = qty * weight * shipping_rate;
    dialog.set_value('shipping_amount', new_shipping_amount || 0);
}

frappe.ui.form.on('Parcel', {
    mode_of_payment: function(frm) {
        if (!frm.doc.company) {
            frappe.msgprint(__('Please enter the Company name.'));
            return;
        }
        if (frm.doc.mode_of_payment && frm.doc.company) {
            frappe.call({
                method: 'cargo_management.warehouse_management.doctype.warehouse_receipt.warehouse_receipt.get_account_for_mode_of_payment',
                args: {
                    agent: frm.doc.mode_of_payment,
                    company: frm.doc.company
                },
                callback: function(r) {
                    if (r.message) {
                        frm.set_value('receiving_account', r.message);
                    }
                }
            });
        }
    },

    not_arrived: function(frm) {
        toggle_fields(frm, frm.doc.not_arrived, ['returned_to_sender', 'is_parcel_received']);
    },

    returned_to_sender: function(frm) {
        toggle_fields(frm, frm.doc.returned_to_sender, ['not_arrived', 'is_parcel_received']);
    },

    is_parcel_received: function(frm) {
        toggle_fields(frm, frm.doc.is_parcel_received, ['returned_to_sender', 'not_arrived']);
    },

    create_invoice: function(frm) {
        if (frm.is_dirty()) {
            frappe.throw(__("Please Save First"));
            return;
        }

        let rows = frm.doc.content.filter(i => !i.invoice);
        if (rows.length) {
            frappe.call({
                method: "cargo_management.parcel_management.doctype.parcel.parcel.create_sales_invoice",
                args: { doc: frm.doc, rows: rows },
                callback: function(data) {
                    frappe.set_route('Form', data.message.doctype, data.message.name);
                }
            });
        } else {
            frappe.msgprint(__("All Rows are Invoiced or No Rows Available!"));
        }
    },

    before_save: function(frm) {
        if (frm.doc.status === "Draft") {
            frm.set_value('status', 'Paid');
        }
    },

    after_save: function(frm) {
        frappe.call({
            method: 'cargo_management.parcel_management.doctype.parcel.parcel.get_create_invoice_setting',
            callback: function(r) {
                let auto_create_invoice = r.message;
                if (auto_create_invoice === "Automatically") {
                    let rows = frm.doc.content.filter(i => !i.invoice);
                    if (rows.length) {
                        frappe.call({
                            method: "cargo_management.parcel_management.doctype.parcel.parcel.create_sales_invoice",
                            args: { doc: frm.doc, rows: rows },
                            callback: function(data) {
                                frappe.set_route('Form', data.message.doctype, data.message.name);
                            }
                        });
                    }
                }
            }
        });
    },

    onload: function(frm) {
        if (frm.doc.company) {
            frappe.call({
                method: 'cargo_management.parcel_management.doctype.parcel.parcel.get_cost_center',
                args: { company: frm.doc.company },
                callback: function(response) {
                    frm.set_value('cost_center', response.message || '');
                }
            });
        }

        frm.set_query("discount_account", function () {
            return {
                filters: {
                    company: frm.doc.company,
                    is_group: 0,
                    report_type: "Profit and Loss",
                },
            };
        });

        frm.page.sidebar.toggle(false);

        const observer = new MutationObserver(() => {
            frm.layout.show_message('');
            frm.page.clear_custom_actions();
            frm.page.indicator.next().remove();
        });

        observer.observe(frm.page.indicator.get(0), { childList: true });

        frm.set_query('item_code', 'content', () => {
            return {
                filters: {
                    'is_sales_item': true,
                    'has_variants': false
                }
            }
        });
    },

    refresh: function(frm) {
        if (!frm.is_new()) {
            // frm.page.indicator.parent().append(cargo_management.transportation_indicator(frm.doc.transportation));

            // frappe.call({
            //     method: 'cargo_management.parcel_management.doctype.parcel.parcel.get_create_invoice_setting',
            //     callback: function(r) {
            //         if (r.message === "Automatically") {
            //             frm.fields_dict['create_invoice'].wrapper.style.display = 'none';
            //         }
            //     }
            // });

            check_commission_section(frm);
        }

        frm.events.show_general_ledger(frm);
        erpnext.accounts.ledger_preview.show_accounting_ledger_preview(frm);
        update_tracking_numbers(frm);

		// frm.events.show_explained_status(frm); // Show 'Explained Status' as Intro Message
		// frm.events.build_custom_actions(frm);  // Adding custom buttons
		
		//frm.trigger('parcel_preview_dialog');
    },

    tracking_number: function(frm) {
        frm.doc.tracking_number = frm.doc.tracking_number.trim().toUpperCase();
        refresh_many(['tracking_number', 'weight_type']);
    },

    show_explained_status: function(frm) {
        frm.doc.explained_status.message.forEach(m => frm.layout.show_message(m, ''));
        frm.layout.message.removeClass().addClass('form-message ' + frm.doc.explained_status.color);
    },

    build_custom_actions: function(frm) {
		// const carriers_settings = cargo_management.load_carrier_settings(frm.doc.carrier);

		// if (carriers_settings.api) {

		// if (frm.doc) { // If is Assisted Purchase will have related Sales Order and Sales Order Item
		// 	frm.add_custom_button(__('Sales Order'), () => frm.events.sales_order_dialog(frm), __('Get Items From'));
		// }

		frm.add_custom_button(__('Previwe'), () => frm.events.parcel_preview_dialog(frm));

		// carriers_settings.urls.forEach(url => frm.add_custom_button(url.title, () => window.open(url.url + frm.doc.tracking_number)));
    },

    parcel_preview_dialog: function(frm) {
        const preview_dialog = new frappe.ui.Dialog({
            title: 'General Overview',
            size: 'extra-large',
            fields: [{ fieldtype: 'HTML', fieldname: 'preview' }]
        });

        preview_dialog.show();

        preview_dialog.fields_dict.preview.$wrapper.html(`
            <div class="container">
                <h3 class="text-center">${frm.doc.tracking_number} -${frm.doc.destination}</h3>
                <div class="row">
                    <div class="col-6">
                        <div class="card">
                            <div class="card-header">General Information</div>
                            <ul class="list-group list-group-flush">
                                <li class="list-group-item">Shipper Name: <strong>${frm.doc.shipper_name}</strong></li>
                                <li class="list-group-item">Receiver Name: <strong>${frm.doc.receiver_name}</strong></li>
                                <li class="list-group-item">Destination: <strong>${frm.doc.destination}</strong></li>
                            </ul>
                        </div>
                    </div>
                    <div class="col-6">
                        <div class="card">
                            <div class="card-header">Description</div>
                            <ul class="list-group list-group-flush">
                                ${frm.doc.content.map((c) => {
                                    return (`<li class="list-group-item">Description: <strong>${c.description}</strong> | Tracking: <strong>${c.tracking_number}</strong></li>`);
                                }).join('')}
                            </ul>
                        </div>
                    </div>
                </div>
            </div>
        `);
    },


    show_general_ledger: function(frm) {
        if (frm.doc.docstatus > 0) {
            frm.add_custom_button(
                __("Ledger"),
                function() {
                    frappe.route_options = {
                        voucher_no: frm.doc.name,
                        from_date: frm.doc.order_date,
                        to_date: moment(frm.doc.modified).format("YYYY-MM-DD"),
                        company: frm.doc.company,
                        group_by: "",
                        show_cancelled_entries: frm.doc.docstatus === 2,
                    };
                    frappe.set_route("query-report", "General Ledger");
                },
                "fa fa-table"
            );
        }
    },

    get_rate_commission: function(frm) {
        frappe.call({
            method: 'cargo_management.warehouse_management.doctype.warehouse_receipt.warehouse_receipt.get_rate_for_agent',
            args: { agent: frm.doc.agent },
            callback: function(r) {
                if (r.message) {
                    frm.set_value('commission_rate', r.message);
                }
            }
        });
    },

    agent: function(frm) {
        if (frm.doc.agent && frm.doc.company) {
            frappe.call({
                method: 'cargo_management.warehouse_management.doctype.warehouse_receipt.warehouse_receipt.get_account_for_company',
                args: {
                    agent: frm.doc.agent,
                    company: frm.doc.company
                },
                callback: function(r) {
                    if (r.message) {
                        frm.set_value('agent_account', r.message);
                    }
                }
            });

            frm.trigger('get_rate_commission');
            // frm.trigger('calculate_shipping_amount');
        }
    },

    commission_rate: function(frm) {
        frm.trigger('calculate_commission');
    },
	shipper_name : function(frm){
		if (frm.doc.shipper_name && frm.doc.company) {
			frappe.call({
				method: 'cargo_management.parcel_management.doctype.parcel.parcel.get_account_for_customer',
				args: {
					shipper: frm.doc.shipper_name,
					company: frm.doc.company,
				},
				callback: function(r) {
					if (r.message) {
						frm.set_value('debit_to', r.message);  
					}
				}
			});
		}
	},
    additional_discount_percentage: function(frm) {
        calculateDiscount(frm);
    },
	parcel_price_rule(frm) {
		if(frm.doc.parcel_price_rule) {
			return frm.call({
				doc: frm.doc,
				method: "apply_parcel_price_rule",
				callback: function(r) {
					calculate_content_amounts_and_total();
				}
			}).fail(() => frm.set_value('parcel_price_rule', ''));
		}
	},

    est_departure: function(frm) {
        let selected_date = frm.doc.est_departure;
        let today = frappe.datetime.get_today();

        if (selected_date < today) {
            frappe.msgprint(__('The departure date cannot be earlier than today.'));
            frappe.validated = false;
            frm.set_value('est_departure', null);
        }
    },

    est_delivery_1: function(frm) {
        validate_delivery_dates(frm, 'est_delivery_1');
    },

    est_delivery_2: function(frm) {
        validate_delivery_dates(frm, 'est_delivery_2');
    },
	so_items_dialog: async function (frm, sales_orders) {
		// Getting all sales order items from Sales Order
		let sale_order_items = await frappe.db.get_list('Sales Order Item', {
			filters: {'parent': ['in', sales_orders]},
			fields: ['name as docname', 'item_code', 'description', 'qty', 'rate']
		});

		const so_items_dialog = new frappe.ui.form.MultiSelectDialog({
			doctype: 'Sales Order Item',
			target: frm,
			setters: {
				// item_code: undefined,
				// qty: undefined,
				// rate: undefined
			},
			data_fields: [
				{
					fieldtype: 'Currency',
					options: "USD",
					fieldname: "rate",
					read_only: 1,
					hidden: 1,
				},
				{
					fieldname: 'item_code',
					fieldtype: 'Data',
					label: __('Item sshhshsh')
				}],
			get_query: () => {
				return {
					filters: {
						parent: ['in', sales_orders]
					}
				}
			},
			add_filters_group: 1,
			action: (jkjk) => {
				console.log(jkjk);
			},
			primary_action_label: __('Select')
		});

	},
	additional_discount_amount: function(frm) {
		if (frm.doc.additional_discount_amount && frm.doc.content && frm.doc.content.length > 0) {
			let total = frm.doc.total || 0; 
			let additional_discount_percentage = frm.doc.additional_discount_percentage || 0; 

			frm.doc.content.forEach(function(row) {
				if (row.rate) {
					let discountPerRow = (row.rate * additional_discount_percentage) / 100;

					let net_rate = row.rate - discountPerRow;

					if (net_rate < 0) {
						net_rate = 0;
					}

					frappe.model.set_value(row.doctype, row.name, 'net_rate', net_rate);
					// calculate_net_amount(row.doctype, row.name); // حساب المبلغ الصافي
				}
			});

			// calculate_net_total(frm);
		

		}
	},

    // calculate_shipping_amount: function(frm) {
    //     let shipping_amount = 0;
    //     frm.doc.content.forEach(function(row) {
    //         shipping_amount += row.rate || 0;
    //     });
    //     frm.set_value('shipping_amount', shipping_amount);
    // },

    calculate_commission: function(frm) {
        let section = frm.fields_dict.commission_section;
        if (section && section.df.hidden) {
            frm.set_value('total_commission', 0);
            return;
        }
        if (!frm.doc.commission_rate) {
            frm.set_value('total_commission', 0);
            return;
        }
        frappe.call({
            method: 'cargo_management.warehouse_management.doctype.warehouse_receipt.warehouse_receipt.calculate_total_commission',
            args: {
                rate: frm.doc.commission_rate,
                total: frm.doc.shipping_amount
            },
            callback: function(response) {
                if (response.message) {
                    frm.set_value('total_commission', response.message);
                }
            }
        });
    },

	calculate_content_amounts_and_total(frm, cdt, cdn) {
		console.log("--------calculate_content_amounts_and_total------")
		let row = locals[cdt][cdn]; // Getting Content Child Row being edited

		// row.amount = row.qty * row.rate;
		row.volumetric_weight = (row.length * row.width * row.height) / 1000000;
		refresh_field('volumetric_weight', cdn, 'content');
	},
	calculate_total(frm) {

		console.log("--------calculate_total------")

		// frm.trigger('calculate_shipping_amount');
		// Sfrm.set_value('total', frm.get_sum('content', 'amount') + frm.doc.shipping_amount);
		frm.set_value('shipping_amount', frm.get_sum('content', 'shipping_amount'));
		frm.set_value('total', frm.get_sum('content', 'amount'));
		frm.set_value('total_actual_weight', frm.get_sum('content', 'actual_weight'));
		frm.set_value('total_volumetric_weight', frm.get_sum('content', 'volumetric_weight'));
		frm.set_value('total_net_length', frm.get_sum('content', 'length'));
		frm.set_value('total_net_width', frm.get_sum('content', 'width'));
		frm.set_value('total_net_height', frm.get_sum('content', 'height'));
		frm.set_value('total_qty', frm.get_sum('content', 'qty'));
		if(frm.doc.total_volumetric_weight > frm.doc.total_actual_weight){
			frm.set_value('weight_type', 'Volumetric Weight');
		}
		else{
			frm.set_value('weight_type', 'Actual Weight');
		}
	},
});

function toggle_fields(frm, condition, fields) {
    fields.forEach(function(field) {
        frm.toggle_enable(field, !condition);
    });
}

function calculateDiscount(frm) {
    let discount_amount = 0;
    let shipping_amount = frm.doc.shipping_amount || 0;
    let discount_percentage = frm.doc.additional_discount_percentage || 0;

    if (discount_percentage) {
        discount_amount = (shipping_amount * discount_percentage) / 100;
        frm.set_value('discount_amount', discount_amount);
        frm.set_value('total_amount', shipping_amount - discount_amount);
    }
}

function validate_delivery_dates(frm, field_name) {
    let selected_date = frm.doc[field_name];
    let departure_date = frm.doc.est_departure;
    let today = frappe.datetime.get_today();

    if (selected_date < today || (departure_date && selected_date < departure_date)) {
        frappe.msgprint(__('The delivery date cannot be earlier than the departure date or today.'));
        frappe.validated = false;
        frm.set_value(field_name, null);
    }
}
function check_commission_section(frm) {
	frappe.call({
		method: 'frappe.client.get_value',
		args: { doctype: 'Shipment Settings', fieldname: 'commission' },
		callback: function(r) {
			let commission_type = r.message?.commission || '';
			frm.set_df_property('commission_section', 'hidden', commission_type !== 'From Warehouse');
		}
	});
	frappe.call({
		method: 'frappe.client.get_value',
		args: {
			doctype: 'Shipment Settings',
			fieldname: 'enable_discount_accounting_for_parcel'
		},
		callback: function(r) {
			if (r.message && r.message.enable_discount_accounting_for_parcel ) {
				let enable_discount_accounting = r.message.enable_discount_accounting_for_parcel;
	
				if (enable_discount_accounting ==="1") {
					frm.set_df_property('additional_discount_section', 'hidden', 0); // إظهار القسم
				} else {
					frm.set_df_property('additional_discount_section', 'hidden', 1); // إخفاء القسم
				}
			}
		}
	});
}
function update_tracking_numbers(frm) {
    // الحصول على الاسم الفريد من جدول Parcel
    let parent_tracking_number = frm.doc.name; // نفترض أن اسم الجدول Parcel هو الفريد

    // حساب عدد الصفوف في جدول content وتحديث tracking_number
    frm.doc.content.forEach(function(row, idx) {
        row.tracking_number1 = `${parent_tracking_number}-${idx + 1}`;
    })}


frappe.ui.form.on('Parcel Content', {
    // shipping_rule: function(frm, cdt, cdn) {
    //     fetch_shipping_amount(frm, cdt, cdn);
    // },
    actual_weight: function(frm, cdt, cdn) {
        // fetch_shipping_amount(frm, cdt, cdn);
        handle_calculations(frm, cdt, cdn);

    },
    content_remove(frm) {
        frm.events.calculate_total(frm);
    },
    
    qty(frm, cdt, cdn) {
        handle_calculations(frm, cdt, cdn);
    },
    
    rate(frm, cdt, cdn) {
        handle_calculations(frm, cdt, cdn);
    },
    
    volumetric_weight(frm, cdt, cdn) {
        handle_calculations(frm, cdt, cdn);
    },
    
    length(frm, cdt, cdn) {
        handle_calculations(frm, cdt, cdn);
    },
    
    width(frm, cdt, cdn) {
        handle_calculations(frm, cdt, cdn);
    },
    
    height(frm, cdt, cdn) {
        handle_calculations(frm, cdt, cdn);
    },

});

// دالة موحدة للحسابات
function handle_calculations(frm, cdt, cdn) {
    console.log("----handle_calculations-------")
    let row = locals[cdt][cdn];
    
    // التحقق من وجود القيم الأساسية قبل الحساب
    // if (!row.qty || !row.rate) return;

    // حساب المبلغ
    calculate_amount(cdt, cdn);
    frm.events.calculate_total(frm);
    // حساب المبلغ الصافي والخصومات
    calculate_net_amount(cdt, cdn);
    calculateDiscount(frm);

    // حساب المجموع النهائي
    frm.events.calculate_content_amounts_and_total(frm, cdt, cdn);

    // استدعاء الدالة بعد الحسابات للتأكد من الخصومات
    frm.trigger("additional_discount_amount").then(() => {
        calculate_net_amount(cdt, cdn);
    });
}

// حساب المبلغ الأساسي
function calculate_amount(cdt, cdn) {
    console.log("---- calculate_amount-------")

    let row = locals[cdt][cdn];
    let amount = (row.rate && row.qty) ? row.rate * row.qty : 0;
    frappe.model.set_value(cdt, cdn, 'amount', amount);
}

// حساب المبلغ الصافي
function calculate_net_amount(cdt, cdn) {
    let row = locals[cdt][cdn];
    let net_amount = (row.net_rate && row.qty) ? row.net_rate * row.qty : 0;
    frappe.model.set_value(cdt, cdn, 'net_amount', net_amount);
}

// حساب المجموع الكلي الصافي
function calculate_net_total(frm) {
    let net_total = frm.doc.content.reduce((total, row) => total + (row.net_amount || 0), 0);
    frm.set_value('net_total', net_total);
}

// function fetch_shipping_amount(frm, cdt, cdn) {
//     var row = locals[cdt][cdn];

//     if (!row.shipping_rule || !frm.doc.parcel_price_rule) {
//         return;
//     }

//     var item_code = row.item_code;
//     var actual_weight = row.actual_weight; 
//     var length = row.length || 0;
//     var width = row.width || 0;
//     var height = row.height || 0;
//     var volumetric_weight = row.volumetric_weight || 0;

//     var parcel_price_rule = frm.doc.parcel_price_rule;
//     var shipping_rule = row.shipping_rule || parcel_price_rule;
	
// 	if(frm.doc.parcel_price_rule) {
// 		return frm.call({
// 			doc: row,
// 			method: "apply_parcel_price_rules",
// 			callback: function(r) {
// 				calculate_content_amounts_and_total();
// 			}
// 		}).fail(() => frm.set_value('parcel_price_rule', ''));
// 	}
//    // if (!row.shipping_rule && parcel_price_rule) {
//     //     frappe.model.set_value(cdt, cdn, 'shipping_rule', parcel_price_rule);
//     // }

//     // var amount = row.amount;

//     // // استدعاء دالة جلب سعر الشحن
//     // frappe.call({
//     //     method: 'cargo_management.parcel_management.doctype.parcel.parcel.calculate_shipping_amount_by_rule',
//     //     args: {
//     //         item_code: item_code,
//     //         actual_weight: actual_weight,
//     //         length: length,
//     //         width: width,
//     //         height: height,
//     //         shipping_rule: shipping_rule,
//     //         amount: amount,
//     //         volumetric_weight: volumetric_weight,
//     //     },
//     //     callback: function(response) {
//     //         if (response.message) {
//     //             frappe.model.set_value(cdt, cdn, 'rate', response.message);
//     //             frm.trigger("additional_discount_amount").then(() => {
//     //                 calculate_net_amount(cdt, cdn);
//     //                 calculateDiscount(frm);
//     //             });
//     //         } else {
//     //             frappe.msgprint(__('No shipping amount found.'));
//     //         }
//     //     }
//     // });
// }


// حساب الخصم الإضافي
function calculateDiscount(frm) {
    let total = frm.doc.total || 0;
    let additional_discount_percentage = frm.doc.additional_discount_percentage || 0;
    
    let additional_discount_amount = (total * additional_discount_percentage) / 100;
    frm.set_value('additional_discount_amount', additional_discount_amount);
}

// حساب نسبة الخصم
function calculateDiscountPercentage(frm) {
    let total = frm.doc.total || 0;
    let additional_discount_amount = frm.doc.additional_discount_amount || 0;

    if (total > 0) {
        let additional_discount_percentage = (additional_discount_amount / total) * 100;
        frm.set_value('additional_discount_percentage', additional_discount_percentage);
    } else {
        frm.set_value('additional_discount_percentage', 0);
    }
}









