// ============================================================
// SharePoint list definitions for the ERP (SharePoint mode)
// ============================================================
// Each MySQL table becomes one SharePoint list. The SharePoint item ID is
// the row `id`; every other column keeps its MySQL name as the field's
// internal name, so the ported logic reads like the original SQL code.
//
// Column types
//   t   single line of text (255)      n   multiple lines of text
//   num number (decimal or integer)    b   0/1 flag (stored as number)
//   d   date, stored as 'YYYY-MM-DD'   dt  date+time, stored as ISO text
//
// Dates are kept as text on purpose: SharePoint date fields shift values by
// the site time zone, and the ERP compares and groups dates as plain text.
//
// `index` lists the columns used in lookups. They are indexed in SharePoint
// so lists keep working past the 5,000-item list view threshold.
//
// `access` decides who can open the list:
//   common  – everyone in an ERP group
//   hr      – ERP HR Managers + ERP HR Staff
//   payroll – ERP HR Managers only (salaries, payroll, settlements, costs)
//   supply  – ERP Purchase + ERP Stores (purchase and inventory)
// ============================================================

export const LIST_PREFIX = 'ERP ';

// Column names that clash with SharePoint's own fields get a suffix.
export const RESERVED = new Set([
  'id', 'title', 'author', 'editor', 'created', 'modified', 'name', 'order',
  'attachments', 'version', 'contenttype', 'guid', 'path', 'year',
]);
export const fieldName = (col) => (RESERVED.has(col.toLowerCase()) ? `${col}_x` : col);

const T = {
  // ── Common ─────────────────────────────────────────────────────────────────
  users: {
    title: 'Users', access: 'common',
    cols: { sp_user_id: 'num', email: 't', first_name: 't', last_name: 't', is_active: 'b', created_at: 'dt' },
    index: ['email'],
    defaults: { is_active: 1 },
  },
  departments: {
    title: 'Departments', access: 'common',
    cols: { dept_code: 't', dept_name: 't', description: 'n', parent_dept_id: 'num', manager_id: 'num', cost_center: 't', is_active: 'b', created_at: 'dt', updated_at: 'dt' },
    index: ['dept_code'],
    defaults: { is_active: 1 },
  },
  document_sequences: {
    title: 'Document Numbers', access: 'common',
    cols: { doc_type: 't', prefix: 't', current_number: 'num', padding_length: 'num' },
    index: ['doc_type'],
    defaults: { current_number: 0, padding_length: 5 },
  },
  audit_logs: {
    title: 'Audit Log', access: 'common',
    cols: { user_id: 'num', username: 't', action: 't', module: 't', record_id: 't', old_values: 'n', new_values: 'n', status: 't', error_message: 'n', created_at: 'dt' },
    index: ['module', 'record_id'],
    defaults: { status: 'success' },
  },
  notifications: {
    title: 'Notifications', access: 'common',
    cols: { user_id: 'num', title: 't', message: 'n', type: 't', link: 't', is_read: 'b', read_at: 'dt', created_at: 'dt' },
    index: ['user_id'],
    defaults: { is_read: 0 },
  },
  leave_types: {
    title: 'Leave Types', access: 'common',
    cols: { code: 't', name: 't', days_per_year: 'num', is_paid: 'b', carry_forward: 'b', attendance_code: 't', is_active: 'b' },
    index: [],
    defaults: { days_per_year: 0, is_paid: 1, carry_forward: 0, is_active: 1 },
  },
  attendance_codes: {
    title: 'Attendance Codes', access: 'common',
    cols: { code: 't', description: 't', color_bg: 't', color_text: 't', is_work_day: 'b', is_leave: 'b', is_holiday: 'b', is_paid: 'b', is_active: 'b', sort_order: 'num' },
    index: [],
    defaults: { color_bg: '#f1f5f9', color_text: '#1e293b', is_work_day: 1, is_leave: 0, is_holiday: 0, is_paid: 1, is_active: 1, sort_order: 0 },
  },

  // ── HR ─────────────────────────────────────────────────────────────────────
  employees: {
    title: 'Employees', access: 'hr',
    cols: {
      employee_code: 't', full_name: 't', arabic_name: 't', email: 't', personal_email: 't', phone: 't', mobile: 't',
      nationality: 't', date_of_birth: 'd', gender: 't', marital_status: 't', department_id: 'num',
      reporting_manager_id: 'num', designation: 't', position: 't', employment_type: 't', hire_date: 'd',
      confirmation_date: 'd', resignation_date: 'd', termination_date: 'd',
      basic_salary: 'num', housing_allowance: 'num', transport_allowance: 'num', other_allowance: 'num', currency_code: 't',
      passport_no: 't', passport_issue_date: 'd', passport_issuing_country: 't', passport_expiry: 'd',
      visa_no: 't', visa_expiry: 'd', emirates_id: 't', emirates_id_expiry: 'd',
      bank_name: 't', bank_account: 't', iban: 't', address: 'n', permanent_address: 'n', city: 't', country_code: 't',
      user_id: 'num', is_active: 'b', employment_status: 't', photo_url: 't', notes: 'n',
      created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['employee_code', 'department_id', 'is_active'],
    defaults: { employment_type: 'full_time', basic_salary: 0, housing_allowance: 0, transport_allowance: 0, other_allowance: 0, currency_code: 'AED', is_active: 1, employment_status: 'active' },
  },
  leave_balances: {
    title: 'Leave Balances', access: 'hr',
    cols: { employee_id: 'num', leave_type_id: 'num', year: 'num', entitled_days: 'num', used_days: 'num' },
    index: ['employee_id'],
    defaults: { entitled_days: 0, used_days: 0 },
  },
  leave_requests: {
    title: 'Leave Requests', access: 'hr',
    cols: { request_number: 't', employee_id: 'num', leave_type_id: 'num', start_date: 'd', end_date: 'd', days_requested: 'num', reason: 'n', status: 't', approved_by: 'num', approved_at: 'dt', rejection_reason: 'n', created_at: 'dt' },
    index: ['employee_id', 'status'],
    defaults: { status: 'pending' },
  },
  attendance: {
    title: 'Attendance', access: 'hr',
    // `month` (YYYY-MM) is extra: it lets the month view load one indexed slice
    cols: { employee_id: 'num', attendance_date: 'd', month: 't', check_in: 't', check_out: 't', status: 't', overtime_hrs: 'num', notes: 't', leave_request_id: 'num' },
    index: ['employee_id', 'month', 'leave_request_id'],
    defaults: { status: 'PR', overtime_hrs: 0 },
  },
  overtime_records: {
    title: 'Overtime', access: 'hr',
    cols: { employee_id: 'num', record_date: 'd', month: 't', normal_hours: 'num', actual_hours: 'num', ot_hours: 'num', ot_rate: 'num', ot_amount: 'num', status: 't', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt' },
    index: ['employee_id', 'month'],
    defaults: { normal_hours: 9, actual_hours: 0, ot_hours: 0, ot_rate: 1.5, ot_amount: 0, status: 'pending' },
  },
  staff_positions: {
    title: 'Staff Positions', access: 'hr',
    cols: { department_id: 'num', position_title: 't', position_grade: 't', employee_id: 'num', budgeted_ctc: 'num', status: 't', sort_order: 'num', notes: 'n', created_at: 'dt', updated_at: 'dt' },
    index: ['employee_id'],
    defaults: { position_grade: 'mid', budgeted_ctc: 0, status: 'vacant', sort_order: 0 },
  },
  org_chart_nodes: {
    title: 'Org Chart', access: 'hr',
    cols: { employee_id: 't', employee_name: 't', designation: 't', department: 't', email: 't', contact_number: 't', hr_employee_id: 'num', employee_photo: 't', reporting_manager_id: 'num', employee_status: 't', sort_order: 'num', created_at: 'dt' },
    index: ['employee_id', 'reporting_manager_id'],
    defaults: { employee_status: 'active', sort_order: 0 },
  },
  employee_emergency_contacts: {
    title: 'Emergency Contacts', access: 'hr',
    cols: { employee_id: 'num', contact_name: 't', relationship: 't', mobile: 't', alt_mobile: 't', email: 't', address: 'n', is_primary: 'b', created_at: 'dt' },
    index: ['employee_id'],
    defaults: { is_primary: 0 },
  },
  employee_family_details: {
    title: 'Family Details', access: 'hr',
    cols: { employee_id: 'num', spouse_name: 't', num_children: 'num', children_details: 'n', dependent_info: 'n', updated_at: 'dt' },
    index: ['employee_id'],
    defaults: { num_children: 0 },
  },
  employee_documents: {
    title: 'Employee Documents', access: 'hr',
    cols: { employee_id: 'num', doc_type: 't', doc_name: 't', file_url: 't', file_name: 't', file_size: 'num', file_mime: 't', expiry_date: 'd', issue_date: 'd', notes: 't', uploaded_by: 'num', uploaded_at: 'dt' },
    index: ['employee_id'],
    defaults: {},
  },
  employee_previous_experience: {
    title: 'Previous Experience', access: 'hr',
    cols: { employee_id: 'num', company_name: 't', country: 't', location: 't', industry: 't', designation: 't', department: 't', start_date: 'd', end_date: 'd', last_salary: 'num', currency_code: 't', job_responsibilities: 'n', reason_for_leaving: 't', supervisor_name: 't', supervisor_contact: 't', sort_order: 'num', created_at: 'dt' },
    index: ['employee_id'],
    defaults: { last_salary: 0, currency_code: 'AED', sort_order: 0 },
  },
  employee_education: {
    title: 'Education', access: 'hr',
    cols: { employee_id: 'num', qualification: 't', specialization: 't', institution: 't', university: 't', country: 't', passing_year: 'num', grade_percentage: 't', sort_order: 'num', created_at: 'dt' },
    index: ['employee_id'],
    defaults: { sort_order: 0 },
  },
  employee_skills: {
    title: 'Skills', access: 'hr',
    cols: { employee_id: 'num', skill_name: 't', proficiency: 't', created_at: 'dt' },
    index: ['employee_id'],
    defaults: { proficiency: 'intermediate' },
  },

  // ── Payroll & costs (HR Managers only) ────────────────────────────────────
  employee_salary_components: {
    title: 'Salary Components', access: 'payroll',
    cols: { employee_id: 'num', component_name: 't', component_type: 't', monthly_amount: 'num', is_active: 'b', sort_order: 'num', created_at: 'dt', updated_at: 'dt' },
    index: ['employee_id'],
    defaults: { component_type: 'allowance', monthly_amount: 0, is_active: 1, sort_order: 0 },
  },
  employee_salary_history: {
    title: 'Salary History', access: 'payroll',
    cols: { employee_id: 'num', previous_basic: 'num', revised_basic: 'num', previous_gross: 'num', revised_gross: 'num', revision_date: 'd', effective_date: 'd', reason: 'n', approved_by: 'num', created_by: 'num', created_at: 'dt' },
    index: ['employee_id'],
    defaults: {},
  },
  employee_compensation_benefits: {
    title: 'Compensation & Benefits', access: 'payroll',
    cols: { employee_id: 'num', annual_bonus: 'num', performance_incentive: 'num', air_ticket_allowance: 'num', other_annual_benefits: 'num', employer_pf_contribution: 'num', gratuity_provision: 'num', working_days_per_month: 'num', working_hours_per_day: 'num', updated_by: 'num', updated_at: 'dt' },
    index: ['employee_id'],
    defaults: { annual_bonus: 0, performance_incentive: 0, air_ticket_allowance: 0, other_annual_benefits: 0, employer_pf_contribution: 0, gratuity_provision: 0, working_days_per_month: 26, working_hours_per_day: 9 },
  },
  employee_expense_transactions: {
    title: 'Employee Expenses', access: 'payroll',
    cols: {
      transaction_ref: 't', employee_id: 'num', expense_category: 't', expense_description: 't', expense_date: 'd',
      amount: 'num', currency_code: 't', exchange_rate: 'num', amount_base: 'num', supplier_name: 't', invoice_number: 't',
      payment_reference: 't', paid_by: 't', status: 't', attachment_url: 't', remarks: 'n', payment_nature: 't',
      recurrence_period: 't', expiry_date: 'd', created_by: 'num', approved_by: 'num', approved_at: 'dt', paid_at: 'dt',
      created_at: 'dt', updated_at: 'dt',
    },
    index: ['employee_id'],
    defaults: { amount: 0, currency_code: 'AED', exchange_rate: 1, amount_base: 0, status: 'draft', payment_nature: 'one_time' },
  },
  payroll_config: {
    title: 'Payroll Settings', access: 'payroll',
    cols: { config_key: 't', config_value: 't', description: 't', updated_by: 'num', updated_at: 'dt' },
    index: ['config_key'],
    defaults: { config_value: '' },
  },
  payroll_periods: {
    title: 'Payroll Periods', access: 'payroll',
    cols: { period_name: 't', start_date: 'd', end_date: 'd', payment_date: 'd', status: 't', total_basic: 'num', total_allowance: 'num', total_deductions: 'num', total_net: 'num', processed_by: 'num', processed_at: 'dt', approved_by: 'num', approved_at: 'dt', created_at: 'dt' },
    index: ['status'],
    defaults: { status: 'draft', total_basic: 0, total_allowance: 0, total_deductions: 0, total_net: 0 },
  },
  payroll_entries: {
    title: 'Payroll Entries', access: 'payroll',
    cols: {
      period_id: 'num', employee_id: 'num', basic_salary: 'num', housing_allowance: 'num', transport_allowance: 'num',
      other_allowance: 'num', overtime_amount: 'num', ot_hours: 'num', present_days: 'num', absent_days: 'num',
      paid_leave_days: 'num', unpaid_days: 'num', additional_earnings: 'num', attendance_pct: 'num', proration_method: 't',
      gross_salary: 'num', absent_deduction: 'num', late_deduction: 'num', advance_deduction: 'num', other_deduction: 'num',
      total_deductions: 'num', net_salary: 'num', paid_at: 'dt', payment_method: 't', notes: 't',
    },
    index: ['period_id', 'employee_id'],
    defaults: {
      basic_salary: 0, housing_allowance: 0, transport_allowance: 0, other_allowance: 0, overtime_amount: 0, ot_hours: 0,
      present_days: 0, absent_days: 0, paid_leave_days: 0, unpaid_days: 0, additional_earnings: 0, attendance_pct: 0,
      proration_method: '30day', gross_salary: 0, absent_deduction: 0, late_deduction: 0, advance_deduction: 0,
      other_deduction: 0, total_deductions: 0, net_salary: 0, payment_method: 'bank_transfer',
    },
  },
  payroll_additional_earnings: {
    title: 'Payroll Earnings', access: 'payroll',
    cols: { period_id: 'num', employee_id: 'num', description: 't', amount: 'num', earning_type: 't', remarks: 'n', status: 't', created_by: 'num', created_at: 'dt' },
    index: ['period_id'],
    defaults: { amount: 0, earning_type: 'other', status: 'approved' },
  },
  payroll_deductions_detail: {
    title: 'Payroll Deductions', access: 'payroll',
    cols: { period_id: 'num', employee_id: 'num', description: 't', amount: 'num', deduction_type: 't', remarks: 'n', status: 't', created_by: 'num', created_at: 'dt' },
    index: ['period_id'],
    defaults: { amount: 0, deduction_type: 'other', status: 'approved' },
  },
  final_settlements: {
    title: 'Final Settlements', access: 'payroll',
    cols: {
      settlement_number: 't', employee_id: 'num', last_working_day: 'd', exit_reason: 't', exit_remarks: 'n', joining_date: 'd',
      basic_salary: 'num', housing_allowance: 'num', transport_allowance: 'num', other_allowance: 'num', monthly_gross: 'num',
      daily_rate: 'num', service_years: 'num', service_months: 'num', service_days_rem: 'num', total_service_days: 'num',
      gratuity_eligible_days: 'num', gratuity_rate_pct: 'num', gratuity_amount: 'num', pending_leave_days: 'num',
      leave_encashment: 'num', notice_period_days: 'num', notice_period_pay: 'num', unpaid_salary_days: 'num',
      unpaid_salary_amount: 'num', other_earnings: 'num', other_earnings_remarks: 'n', total_salary_paid: 'num',
      total_payroll_months: 'num', advance_deduction: 'num', loan_deduction: 'num', other_deduction: 'num',
      deduction_remarks: 'n', total_deductions: 'num', total_earnings: 'num', net_settlement: 'num', status: 't',
      created_by: 'num', approved_by: 'num', paid_at: 'dt', created_at: 'dt', updated_at: 'dt',
    },
    index: ['employee_id', 'status'],
    defaults: { exit_reason: 'resignation', status: 'draft' },
  },
  final_settlement_items: {
    title: 'Final Settlement Items', access: 'payroll',
    cols: { settlement_id: 'num', item_type: 't', description: 't', amount: 'num', created_at: 'dt' },
    index: ['settlement_id'],
    defaults: { amount: 0 },
  },
  // ── Purchase (access: supply = ERP Purchase + ERP Stores) ─────────────────
  suppliers: {
    title: 'Suppliers', access: 'supply',
    cols: {
      supplier_code: 't', company_name: 't', contact_person: 't', email: 't', phone: 't', mobile: 't', website: 't',
      address_line1: 't', address_line2: 't', city: 't', state_province: 't', postal_code: 't', country_code: 't',
      tax_id: 't', currency_code: 't', payment_terms: 'num', credit_limit: 'num',
      bank_name: 't', bank_account: 't', iban: 't', swift_code: 't',
      supplier_type: 't', rating: 'num', is_active: 'b', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['supplier_code', 'is_active'],
    defaults: { currency_code: 'AED', payment_terms: 30, credit_limit: 0, supplier_type: 'trader', rating: 3, is_active: 1 },
  },
  supplier_contacts: {
    title: 'Supplier Contacts', access: 'supply',
    cols: { supplier_id: 'num', full_name: 't', designation: 't', email: 't', phone: 't', mobile: 't', is_primary: 'b', created_at: 'dt' },
    index: ['supplier_id'],
    defaults: { is_primary: 0 },
  },
  supplier_performance: {
    title: 'Supplier Performance', access: 'supply',
    cols: {
      supplier_id: 'num', total_orders: 'num', total_order_value: 'num', on_time_deliveries: 'num', late_deliveries: 'num',
      rejected_items: 'num', avg_lead_time_days: 'num', last_order_date: 'd', last_payment_date: 'd', outstanding_balance: 'num', updated_at: 'dt',
    },
    index: ['supplier_id'],
    defaults: { total_orders: 0, total_order_value: 0, on_time_deliveries: 0, late_deliveries: 0, rejected_items: 0, outstanding_balance: 0 },
  },
  purchase_requests: {
    title: 'Purchase Requests', access: 'supply',
    cols: {
      request_number: 't', request_date: 'd', required_date: 'd', department_id: 'num', requested_by: 'num', purpose: 'n',
      priority: 't', status: 't', total_amount: 'num', currency_code: 't', approved_by: 'num', approved_at: 'dt',
      rejection_reason: 'n', notes: 'n', created_at: 'dt', updated_at: 'dt',
    },
    index: ['request_number', 'status'],
    defaults: { priority: 'normal', status: 'draft', total_amount: 0, currency_code: 'AED' },
  },
  purchase_request_lines: {
    title: 'Purchase Request Lines', access: 'supply',
    cols: { request_id: 'num', line_no: 'num', item_description: 'n', item_code: 't', quantity: 'num', unit_id: 'num', estimated_price: 'num', notes: 'n' },
    index: ['request_id'],
    defaults: { line_no: 1, estimated_price: 0 },
  },
  rfqs: {
    title: 'RFQs', access: 'supply',
    cols: {
      rfq_number: 't', rfq_date: 'd', valid_until: 'd', request_id: 'num', currency_code: 't', status: 't', notes: 'n',
      raised_by: 't', sent_at: 'dt', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['rfq_number', 'status'],
    defaults: { currency_code: 'AED', status: 'draft' },
  },
  rfq_lines: {
    title: 'RFQ Lines', access: 'supply',
    cols: { rfq_id: 'num', line_no: 'num', item_description: 'n', item_code: 't', quantity: 'num', estimated_price: 'num', unit_id: 'num', notes: 'n' },
    index: ['rfq_id'],
    defaults: { line_no: 1 },
  },
  rfq_suppliers: {
    title: 'RFQ Suppliers', access: 'supply',
    cols: { rfq_id: 'num', supplier_id: 'num', sent_at: 'dt', responded_at: 'dt', status: 't' },
    index: ['rfq_id', 'supplier_id'],
    defaults: { status: 'pending' },
  },
  purchase_orders: {
    title: 'Purchase Orders', access: 'supply',
    cols: {
      po_number: 't', po_date: 'd', delivery_date: 'd', supplier_id: 'num', quotation_id: 'num', request_id: 'num',
      ship_to_address: 'n', currency_code: 't', exchange_rate: 'num', subtotal: 'num', discount_amount: 'num', tax_amount: 'num',
      shipping_cost: 'num', other_charges: 'num', total_amount: 'num', amount_received: 'num', amount_billed: 'num', amount_paid: 'num',
      payment_terms: 'num', status: 't', approval_status: 't', approved_by: 'num', approved_at: 'dt',
      notes: 'n', terms_conditions: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['po_number', 'supplier_id', 'status'],
    defaults: {
      currency_code: 'AED', exchange_rate: 1, subtotal: 0, discount_amount: 0, tax_amount: 0, shipping_cost: 0, other_charges: 0,
      total_amount: 0, amount_received: 0, amount_billed: 0, amount_paid: 0, payment_terms: 30, status: 'draft', approval_status: 'pending',
    },
  },
  purchase_order_lines: {
    title: 'Purchase Order Lines', access: 'supply',
    cols: {
      po_id: 'num', quotation_line_id: 'num', line_no: 'num', item_description: 'n', item_code: 't', quantity: 'num',
      quantity_received: 'num', quantity_billed: 'num', unit_id: 'num', unit_price: 'num', discount_pct: 'num', tax_rate_id: 'num',
      tax_amount: 'num', account_id: 'num', cost_center_id: 'num', notes: 'n',
    },
    index: ['po_id'],
    defaults: { line_no: 1, quantity_received: 0, quantity_billed: 0, unit_price: 0, discount_pct: 0, tax_amount: 0 },
  },
  goods_receipts: {
    title: 'Goods Receipts', access: 'supply',
    cols: {
      grn_number: 't', grn_date: 'd', po_id: 'num', supplier_id: 'num', received_by: 'num', warehouse_id: 'num',
      delivery_note: 't', invoice_ref: 't', total_received: 'num', status: 't', notes: 'n', created_at: 'dt', updated_at: 'dt',
    },
    index: ['grn_number', 'po_id'],
    defaults: { total_received: 0, status: 'draft' },
  },
  goods_receipt_lines: {
    title: 'Goods Receipt Lines', access: 'supply',
    cols: {
      grn_id: 'num', product_id: 'num', po_line_id: 'num', line_no: 'num', item_description: 'n', item_code: 't',
      quantity_ordered: 'num', quantity_received: 'num', quantity_rejected: 'num', unit_id: 'num', unit_price: 'num',
      batch_number: 't', expiry_date: 'd', condition_notes: 'n',
    },
    index: ['grn_id', 'po_line_id'],
    defaults: { line_no: 1, quantity_rejected: 0, unit_price: 0 },
  },
  supplier_invoices: {
    title: 'Supplier Invoices', access: 'supply',
    cols: {
      invoice_number: 't', supplier_inv_no: 't', invoice_date: 'd', due_date: 'd', supplier_id: 'num', po_id: 'num', grn_id: 'num',
      currency_code: 't', exchange_rate: 'num', subtotal: 'num', discount_amount: 'num', tax_amount: 'num', total_amount: 'num',
      amount_paid: 'num', status: 't', journal_entry_id: 'num', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['invoice_number', 'supplier_id', 'po_id', 'grn_id', 'status'],
    defaults: { currency_code: 'AED', exchange_rate: 1, subtotal: 0, discount_amount: 0, tax_amount: 0, total_amount: 0, amount_paid: 0, status: 'draft' },
  },
  supplier_invoice_lines: {
    title: 'Supplier Invoice Lines', access: 'supply',
    cols: {
      invoice_id: 'num', po_line_id: 'num', line_no: 'num', item_description: 'n', item_code: 't', quantity: 'num', unit_id: 'num',
      unit_price: 'num', discount_pct: 'num', tax_rate_id: 'num', tax_amount: 'num', account_id: 'num', cost_center_id: 'num',
    },
    index: ['invoice_id'],
    defaults: { line_no: 1, unit_price: 0, discount_pct: 0, tax_amount: 0 },
  },
  supplier_payments: {
    title: 'Supplier Payments', access: 'supply',
    cols: {
      payment_number: 't', payment_date: 'd', supplier_id: 'num', bank_account_id: 'num', currency_code: 't', exchange_rate: 'num',
      amount: 'num', payment_method: 't', reference_no: 't', cheque_no: 't', status: 't', journal_entry_id: 'num', notes: 'n',
      created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['payment_number', 'supplier_id'],
    defaults: { currency_code: 'AED', exchange_rate: 1, payment_method: 'bank_transfer', status: 'draft' },
  },
  supplier_payment_allocations: {
    title: 'Supplier Payment Allocations', access: 'supply',
    cols: { payment_id: 'num', invoice_id: 'num', allocated_amount: 'num', created_at: 'dt' },
    index: ['payment_id', 'invoice_id'],
  },

  // ── Inventory (access: supply) ────────────────────────────────────────────
  product_categories: {
    title: 'Product Categories', access: 'supply',
    cols: { category_code: 't', category_name: 't', parent_id: 'num', description: 'n', is_active: 'b', created_at: 'dt' },
    index: ['category_code'],
    defaults: { is_active: 1 },
  },
  products: {
    title: 'Products', access: 'supply',
    cols: {
      product_code: 't', product_name: 't', description: 'n', category_id: 'num', unit_id: 'num', barcode: 't', hs_code: 't',
      product_type: 't', cost_price: 'num', selling_price: 'num', currency_code: 't', track_inventory: 'b',
      reorder_level: 'num', reorder_qty: 'num', min_stock: 'num', max_stock: 'num',
      weight_kg: 'num', length_cm: 'num', width_cm: 'num', height_cm: 'num',
      is_active: 'b', image_url: 't', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['product_code', 'category_id', 'is_active'],
    defaults: {
      product_type: 'finished_good', cost_price: 0, selling_price: 0, currency_code: 'AED', track_inventory: 1,
      reorder_level: 0, reorder_qty: 0, min_stock: 0, max_stock: 0, is_active: 1,
    },
  },
  warehouses: {
    title: 'Warehouses', access: 'supply',
    cols: {
      warehouse_code: 't', warehouse_name: 't', warehouse_type: 't', address: 'n', city: 't', country_code: 't',
      manager_id: 'num', is_active: 'b', notes: 'n', created_at: 'dt',
    },
    index: ['warehouse_code'],
    defaults: { warehouse_type: 'main', is_active: 1 },
  },
  stock_balances: {
    title: 'Stock Balances', access: 'supply',
    cols: { product_id: 'num', warehouse_id: 'num', location_id: 'num', quantity: 'num', reserved_qty: 'num', avg_cost: 'num', last_movement: 'dt' },
    index: ['product_id', 'warehouse_id'],
    defaults: { quantity: 0, reserved_qty: 0, avg_cost: 0 },
  },
  stock_movements: {
    title: 'Stock Movements', access: 'supply',
    cols: {
      movement_number: 't', movement_date: 'dt', movement_type: 't', product_id: 'num', from_warehouse_id: 'num', to_warehouse_id: 'num',
      from_location_id: 'num', to_location_id: 'num', quantity: 'num', unit_cost: 'num', batch_number: 't', expiry_date: 'd',
      reference_type: 't', reference_id: 'num', reference_number: 't', notes: 'n', created_by: 'num', created_at: 'dt',
    },
    index: ['movement_number', 'product_id', 'from_warehouse_id', 'to_warehouse_id'],
    defaults: { unit_cost: 0 },
  },
  stock_adjustments: {
    title: 'Stock Adjustments', access: 'supply',
    cols: {
      adjustment_number: 't', adjustment_date: 'd', warehouse_id: 'num', reason: 't', status: 't', total_variance: 'num',
      journal_entry_id: 'num', approved_by: 'num', approved_at: 'dt', notes: 'n', created_by: 'num', created_at: 'dt',
    },
    index: ['adjustment_number'],
    defaults: { status: 'draft', total_variance: 0 },
  },
  issue_slips: {
    title: 'Issue Slips', access: 'supply',
    cols: {
      issue_number: 't', issue_date: 'd', issued_to: 't', department: 't', purpose: 'n', warehouse_id: 'num', project_ref: 't',
      authorized_by: 't', notes: 'n', status: 't', total_value: 'num', return_remarks: 'n', returned_at: 'dt', returned_by: 'num',
      created_by: 'num', created_at: 'dt',
    },
    index: ['issue_number', 'status'],
    defaults: { status: 'issued', total_value: 0 },
  },
  issue_slip_lines: {
    title: 'Issue Slip Lines', access: 'supply',
    cols: { slip_id: 'num', line_no: 'num', product_id: 'num', quantity: 'num', unit_cost: 'num', movement_id: 'num' },
    index: ['slip_id'],
    defaults: { line_no: 1, unit_cost: 0 },
  },
};

export const TABLES = T;
export const listTitle = (table) => `${LIST_PREFIX}${T[table].title}`;

// Document library for uploaded employee documents and org chart photos
export const FILES_LIBRARY = 'ERP Files';

// SharePoint groups created by the setup
export const GROUPS = {
  managers: 'ERP HR Managers',
  staff: 'ERP HR Staff',
  purchase: 'ERP Purchase',
  stores: 'ERP Stores',
};

// ── Starting data (same as the MySQL seed scripts) ──────────────────────────
export const SEED = {
  departments: [
    ['MGMT', 'Management', 'Top-level management and administration'],
    ['FIN', 'Finance & Accounts', 'Financial management and accounting'],
    ['HR', 'Human Resources', 'HR, recruitment and payroll'],
    ['SALES', 'Sales & Marketing', 'Sales, CRM and customer management'],
    ['PURCH', 'Purchasing', 'Procurement and supplier management'],
    ['LOG', 'Logistics', 'Shipping, import and export'],
    ['WH', 'Warehouse', 'Inventory and warehouse management'],
    ['PROD', 'Production', 'Manufacturing and production'],
    ['IT', 'Information Technology', 'IT and system administration'],
  ].map(([dept_code, dept_name, description]) => ({ dept_code, dept_name, description })),

  document_sequences: [
    { doc_type: 'EMP', prefix: 'EMP', padding_length: 5 },
    { doc_type: 'LVE', prefix: 'LVE', padding_length: 5 },
    { doc_type: 'EXP', prefix: 'EXP', padding_length: 5 },
    ...[
      ['SUP', 'SUP'], ['PR', 'PR'], ['RFQ', 'RFQ'], ['PO', 'PO'], ['GRN', 'GRN'], ['API', 'API'], ['SPY', 'SPY'],
      ['PROD_CODE', 'PRD'], ['WH', 'WH'], ['MOV', 'MOV'], ['ISS', 'ISS'], ['ADJ', 'ADJ'],
    ].map(([doc_type, prefix]) => ({ doc_type, prefix, padding_length: 5 })),
  ],

  product_categories: [
    ['RAW', 'Raw Materials', 'Input materials used in production'],
    ['FG', 'Finished Goods', 'Ready-to-sell products'],
    ['SEMI', 'Semi-Finished', 'Work-in-progress items'],
    ['CONS', 'Consumables', 'Office and operational consumables'],
    ['SPARE', 'Spare Parts', 'Machine and equipment spare parts'],
    ['PACK', 'Packaging Materials', 'Cartons, boxes, labels'],
  ].map(([category_code, category_name, description]) => ({ category_code, category_name, description })),

  // The first warehouse is the default for goods receipts
  warehouses: [
    ['WH-MAIN', 'Main Warehouse - Dubai', 'main', 'Dubai'],
    ['WH-BOND', 'Bonded Warehouse', 'bonded', 'Jebel Ali'],
    ['WH-TRAN', 'Transit Store', 'transit', 'Dubai'],
  ].map(([warehouse_code, warehouse_name, warehouse_type, city]) => ({ warehouse_code, warehouse_name, warehouse_type, city, country_code: 'UAE' })),

  // attendance_code: which attendance code an approved leave writes
  leave_types: [
    ['AL', 'Annual Leave', 30, 1, 1, 'AL'],
    ['SL', 'Sick Leave', 15, 1, 0, 'SL'],
    ['EL', 'Emergency Leave', 3, 1, 0, 'PL'],
    ['UPL', 'Unpaid Leave', 0, 0, 0, 'RP'],
    ['ML', 'Maternity Leave', 60, 1, 0, 'PL'],
    ['PL', 'Paternity Leave', 5, 1, 0, 'PL'],
    ['PHL', 'Public Holiday', 0, 1, 0, 'NH'],
  ].map(([code, name, days_per_year, is_paid, carry_forward, attendance_code]) => ({ code, name, days_per_year, is_paid, carry_forward, attendance_code })),

  attendance_codes: [
    ['PR', 'Present', '#bbf7d0', '#14532d', 1, 0, 0, 1, 1],
    ['WO', 'Weekly Off', '#fef08a', '#713f12', 0, 0, 0, 1, 2],
    ['WH', 'Work Holiday', '#bae6fd', '#0c4a6e', 1, 0, 1, 1, 3],
    ['SD', 'Special Duty', '#fed7aa', '#7c2d12', 1, 0, 0, 1, 4],
    ['CO', 'Compensate Off', '#fecaca', '#7f1d1d', 0, 0, 0, 1, 5],
    ['PL', 'Planned Leave', '#e9d5ff', '#4c1d95', 0, 1, 0, 1, 6],
    ['AL', 'Annual Leave', '#fce7f3', '#831843', 0, 1, 0, 1, 7],
    ['OD', 'On Duty', '#99f6e4', '#134e4a', 1, 0, 0, 1, 8],
    ['RP', 'Requested Permission', '#fef3c7', '#78350f', 0, 0, 0, 0, 9],
    ['SL', 'Sick Leave', '#bfdbfe', '#1e3a8a', 0, 1, 0, 1, 10],
    ['NH', 'National Holiday', '#ede9fe', '#3b0764', 0, 0, 1, 1, 11],
    ['A', 'First Shift', '#86efac', '#14532d', 1, 0, 0, 1, 12],
    ['B', 'Second Shift', '#fdba74', '#7c2d12', 1, 0, 0, 1, 13],
    ['C', 'Night Shift', '#93c5fd', '#1e3a8a', 1, 0, 0, 1, 14],
  ].map(([code, description, color_bg, color_text, is_work_day, is_leave, is_holiday, is_paid, sort_order]) =>
    ({ code, description, color_bg, color_text, is_work_day, is_leave, is_holiday, is_paid, sort_order })),

  payroll_config: [
    ['proration_method', '30day', 'Salary proration method: 30day | calendar | working_days'],
    ['proration_basis', '30', 'Days denominator for 30-day method'],
    ['working_days_month', '26', 'Standard working days/month for working_days method'],
    ['working_hours_day', '9', 'Standard working hours per day'],
    ['ot_rate_normal', '1.50', 'Normal OT multiplier (1.5 = 150%)'],
    ['ot_rate_weekend', '2.00', 'Weekend OT multiplier'],
    ['ot_rate_holiday', '2.50', 'Public holiday OT multiplier'],
    ['ot_basis', 'basic', 'OT calculation basis: basic | gross'],
    ['weekend_days', '0,6', 'Weekend day numbers (JS: 0=Sun, 6=Sat)'],
    ['company_name', 'RSP EXIM', 'Company name on payslips'],
    ['company_address', '', 'Company address for payslips'],
    ['company_trn', '', 'TRN / Tax registration number'],
  ].map(([config_key, config_value, description]) => ({ config_key, config_value, description })),
};
