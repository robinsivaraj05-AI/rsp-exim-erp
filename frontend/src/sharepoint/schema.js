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
//   supply  – ERP Purchase + ERP Stores + ERP Finance (purchase and inventory;
//             Finance works supplier invoices and payments as Accounts Payable)
//   ledger  – ERP Finance + ERP HR Managers (chart of accounts and journals;
//             HR Managers need it so a paid payroll posts its journal entry)
//   finance – ERP Finance only (bank, vouchers, fixed expenses and assets…)
//   sales   – ERP Sales + ERP Finance (Finance works sales invoices and
//             receipts as Accounts Receivable)
//   logistics – ERP Logistics only (shipments and shipping lines)
//   projects  – ERP Projects + ERP Finance (projects, estimations, quotations,
//               manpower, expenses, installation stages, invoices)
//   service   – ERP Service + ERP Finance (lift register, maintenance
//               contracts, visits, breakdown calls, inspections)
//   production – ERP Production + ERP Stores + ERP Finance (bills of
//               materials, production orders and their materials)
// `writers` adds groups that may also change a list of another level (ERP
// Service raises contract and call invoices into the sales invoices; ERP
// Production takes materials out of stock and puts finished goods in).
// `readers` adds groups that may read a list but not change it (Sales reads
// products for quotation and order lines; Logistics reads suppliers,
// customers and products for shipments; Projects reads customers, the staff
// directory and attendance; Service reads customers, products, projects and
// the staff directory; Production reads products and warehouses; Expenses
// reads suppliers, customers, projects, project expenses, the staff directory
// and the expense categories).
// ============================================================

import { CATEGORY_SEED } from './expenseClasses';
import { stepColumns } from './visaSteps';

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
  // Names, designations and daily cost rates of employees, without the
  // salary breakdown. The ERP keeps it in step with the employee list; it is
  // what Projects uses for manpower costing.
  // Visa tracking for new hires (new in 2.10). The contract salary is kept in
  // a separate list that only payroll users can open.
  visa_trackers: {
    title: 'Visa Tracking', access: 'hr',
    cols: {
      file_no: 't', record_date: 'd', visa_year: 'num', sl_no: 'num', employee_id: 'num',
      full_name: 't', passport_no: 't', nationality: 't', job_title: 't', visa_type: 't', status: 't',
      ...stepColumns(), step_notes: 'n', remarks: 'n', completed_at: 'dt', status_reason: 't',
      created_by: 'num', created_by_name: 't', created_at: 'dt', updated_by: 'num', updated_by_name: 't', updated_at: 'dt',
    },
    index: ['visa_year', 'status', 'passport_no', 'employee_id'],
    defaults: { status: 'in_progress' },
  },
  visa_tracker_salaries: {
    title: 'Visa Tracking Contract Salary', access: 'payroll',
    cols: { tracker_id: 'num', basic_contract: 'num', allowance_contract: 'num', updated_by: 'num', updated_at: 'dt' },
    index: ['tracker_id'],
    defaults: {},
  },
  staff_directory: {
    title: 'Staff Directory', access: 'hr', readers: ['projects', 'service', 'expenses'],
    cols: {
      employee_id: 'num', employee_code: 't', full_name: 't', designation: 't', department_id: 'num',
      is_active: 'b', employment_status: 't', daily_cost_rate: 'num', updated_at: 'dt',
    },
    index: ['employee_id', 'is_active'],
    defaults: { is_active: 1, daily_cost_rate: 0 },
  },
  attendance: {
    title: 'Attendance', access: 'hr', readers: ['projects'],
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
    title: 'Suppliers', access: 'supply', readers: ['logistics', 'assets', 'expenses'],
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
    title: 'Products', access: 'supply', readers: ['sales', 'logistics', 'service', 'production'],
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
    title: 'Warehouses', access: 'supply', readers: ['production'],
    cols: {
      warehouse_code: 't', warehouse_name: 't', warehouse_type: 't', address: 'n', city: 't', country_code: 't',
      manager_id: 'num', is_active: 'b', notes: 'n', created_at: 'dt',
    },
    index: ['warehouse_code'],
    defaults: { warehouse_type: 'main', is_active: 1 },
  },
  stock_balances: {
    title: 'Stock Balances', access: 'supply', writers: ['production'],
    cols: { product_id: 'num', warehouse_id: 'num', location_id: 'num', quantity: 'num', reserved_qty: 'num', avg_cost: 'num', last_movement: 'dt' },
    index: ['product_id', 'warehouse_id'],
    defaults: { quantity: 0, reserved_qty: 0, avg_cost: 0 },
  },
  stock_movements: {
    title: 'Stock Movements', access: 'supply', writers: ['production'],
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

  // ── Finance (access: ledger / finance) ───────────────────────────────────
  // parent_code links an account to its parent by account code, so the
  // starting chart of accounts needs no list IDs.
  chart_of_accounts: {
    title: 'Chart of Accounts', access: 'ledger',
    cols: {
      account_code: 't', account_name: 't', account_name_arabic: 't', account_type: 't', account_subtype: 't',
      parent_account_id: 'num', parent_code: 't', level: 'num', is_header: 'b', is_control_account: 'b', currency_code: 't',
      opening_balance: 'num', current_balance: 'num', normal_balance: 't', allow_direct_posting: 'b',
      is_bank_account: 'b', is_cash_account: 'b', is_active: 'b', description: 'n', created_at: 'dt', updated_at: 'dt',
    },
    index: ['account_code', 'account_type'],
    defaults: { level: 1, is_header: 0, is_control_account: 0, currency_code: 'AED', opening_balance: 0, current_balance: 0, allow_direct_posting: 1, is_bank_account: 0, is_cash_account: 0, is_active: 1 },
  },
  journal_entries: {
    title: 'Journal Entries', access: 'ledger',
    cols: {
      entry_no: 't', entry_date: 'd', fiscal_year: 't', fiscal_period: 'num', entry_type: 't', reference_type: 't', reference_id: 'num',
      reference_no: 't', description: 'n', currency_code: 't', exchange_rate: 'num', total_debit: 'num', total_credit: 'num', status: 't',
      posted_at: 'dt', posted_by: 'num', reversed_entry_id: 'num', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['entry_no', 'status', 'entry_date', 'reference_id'],
    defaults: { entry_type: 'manual', currency_code: 'AED', exchange_rate: 1, total_debit: 0, total_credit: 0, status: 'draft' },
  },
  journal_entry_lines: {
    title: 'Journal Entry Lines', access: 'ledger',
    cols: {
      entry_id: 'num', line_no: 'num', account_id: 'num', cost_center_id: 'num', description: 'n', debit_amount: 'num', credit_amount: 'num',
      currency_code: 't', exchange_rate: 'num', debit_base: 'num', credit_base: 'num',
    },
    index: ['entry_id', 'account_id'],
    defaults: { debit_amount: 0, credit_amount: 0, currency_code: 'AED', exchange_rate: 1, debit_base: 0, credit_base: 0 },
  },
  cost_centers: {
    title: 'Cost Centers', access: 'finance',
    cols: { cc_code: 't', cc_name: 't', department_id: 'num', parent_cc_id: 'num', is_active: 'b', created_at: 'dt' },
    index: ['cc_code'],
    defaults: { is_active: 1 },
  },
  bank_accounts: {
    title: 'Bank Accounts', access: 'finance',
    cols: {
      account_code: 't', account_name: 't', bank_name: 't', branch_name: 't', account_number: 't', iban: 't', swift_code: 't',
      currency_code: 't', coa_account_id: 'num', opening_balance: 'num', current_balance: 'num', last_reconciled_date: 'd',
      last_reconciled_balance: 'num', is_active: 'b', created_at: 'dt',
    },
    index: ['account_code'],
    defaults: { currency_code: 'AED', opening_balance: 0, current_balance: 0, last_reconciled_balance: 0, is_active: 1 },
  },
  bank_transactions: {
    title: 'Bank Transactions', access: 'finance',
    cols: {
      transaction_no: 't', bank_account_id: 'num', transaction_date: 'd', value_date: 'd', transaction_type: 't', description: 'n',
      reference_no: 't', reference_type: 't', reference_id: 'num', debit_amount: 'num', credit_amount: 'num', running_balance: 'num',
      is_reconciled: 'b', reconciled_date: 'd', journal_entry_id: 'num', created_by: 'num', created_at: 'dt',
    },
    index: ['transaction_no', 'bank_account_id', 'transaction_date'],
    defaults: { debit_amount: 0, credit_amount: 0, running_balance: 0, is_reconciled: 0 },
  },
  payment_vouchers: {
    title: 'Payment Vouchers', access: 'finance',
    cols: {
      voucher_no: 't', voucher_date: 'd', payment_type: 't', paid_to: 't', party_type: 't', party_id: 'num', bank_account_id: 'num',
      account_id: 'num', amount: 'num', currency_code: 't', exchange_rate: 'num', base_amount: 'num', reference_no: 't', description: 'n',
      cheque_no: 't', cheque_date: 'd', status: 't', journal_entry_id: 'num', approved_by: 'num', approved_at: 'dt',
      created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['voucher_no', 'status'],
    defaults: { party_type: 'supplier', currency_code: 'AED', exchange_rate: 1, status: 'draft' },
  },
  receipt_vouchers: {
    title: 'Receipt Vouchers', access: 'finance',
    cols: {
      voucher_no: 't', voucher_date: 'd', receipt_type: 't', received_from: 't', party_type: 't', party_id: 'num', bank_account_id: 'num',
      account_id: 'num', amount: 'num', currency_code: 't', exchange_rate: 'num', base_amount: 'num', reference_no: 't', description: 'n',
      cheque_no: 't', cheque_date: 'd', status: 't', journal_entry_id: 'num', approved_by: 'num', approved_at: 'dt',
      created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['voucher_no', 'status'],
    defaults: { party_type: 'customer', currency_code: 'AED', exchange_rate: 1, status: 'draft' },
  },
  // ── Asset Management (access: assets) ──────────────────────────────────
  fixed_assets: {
    title: 'Fixed Assets', access: 'assets',
    cols: {
      asset_code: 't', asset_name: 't', asset_category: 't', asset_type: 't', purchase_date: 'd', purchase_cost: 'num', salvage_value: 'num',
      useful_life_years: 'num', depreciation_method: 't', depreciation_rate: 'num', accumulated_depreciation: 'num', net_book_value: 'num',
      location: 't', serial_no: 't', coa_asset_account_id: 'num', coa_depreciation_account_id: 'num', coa_accumulated_account_id: 'num',
      status: 't', disposal_date: 'd', disposal_amount: 'num', notes: 'n', created_at: 'dt', updated_at: 'dt',
      department: 't', assigned_to: 't', warranty_expiry: 'd', purchase_ref: 't', supplier_id: 'num', created_by: 'num',
      disposal_reason: 't', disposal_gain_loss: 'num', disposal_journal_id: 'num',
    },
    index: ['asset_code', 'status'],
    defaults: { asset_type: 'tangible', purchase_cost: 0, salvage_value: 0, depreciation_method: 'straight_line', accumulated_depreciation: 0, net_book_value: 0, status: 'active' },
  },
  asset_depreciation_schedule: {
    title: 'Asset Depreciation Schedule', access: 'assets',
    cols: {
      asset_id: 'num', period_date: 'd', depreciation_amount: 'num', accumulated_depreciation: 'num', net_book_value: 'num',
      is_posted: 'b', journal_entry_id: 'num', posted_by: 'num', posted_at: 'dt',
    },
    index: ['asset_id', 'is_posted'],
    defaults: { is_posted: 0 },
  },
  asset_maintenance: {
    title: 'Asset Maintenance', access: 'assets',
    cols: {
      asset_id: 'num', maintenance_date: 'd', maintenance_type: 't', description: 'n', cost: 'num', performed_by: 't', vendor: 't',
      next_due_date: 'd', status: 't', notes: 'n', created_by: 'num', created_at: 'dt',
    },
    index: ['asset_id'],
    defaults: { maintenance_type: 'preventive', cost: 0, status: 'completed' },
  },
  // ── Expense classification (access: expenses) ───────────────────────────
  expense_categories: {
    title: 'Expense Categories', access: 'finance', readers: ['expenses'],
    cols: {
      code: 't', class_code: 't', name: 't', description: 'n', account_code: 't', cost_type: 't', requires_project: 'b',
      requires_employee: 'b', requires_supplier: 'b', requires_customer: 'b', vat_applicable: 'b', asset_category: 't',
      sort_order: 'num', is_active: 'b', updated_by: 'num', updated_at: 'dt',
    },
    index: ['code', 'class_code'],
    defaults: { requires_project: 0, requires_employee: 0, requires_supplier: 0, requires_customer: 0, vat_applicable: 1, sort_order: 0, is_active: 1 },
  },
  expense_entries: {
    title: 'Expense Entries', access: 'expenses',
    cols: {
      expense_no: 't', expense_date: 'd', period: 't', category_id: 'num', category_code: 't', class_code: 't', cost_type: 't',
      description: 'n', supplier_id: 'num', payee_name: 't', customer_id: 'num', invoice_no: 't', duplicate_key: 't',
      amount: 'num', vat_amount: 'num', total_amount: 'num', currency_code: 't', employee_id: 'num', employee_name: 't', project_id: 'num',
      payment_mode: 't', bank_account_id: 'num', due_date: 'd', paid_amount: 'num', payment_status: 't', status: 't',
      debit_account_id: 'num', credit_account_id: 'num', journal_entry_id: 'num', reversal_entry_id: 'num',
      register_asset: 'b', useful_life_years: 'num', fixed_asset_id: 'num', duplicate_reason: 'n',
      created_by: 'num', created_by_name: 't', created_at: 'dt', submitted_by: 'num', submitted_at: 'dt', posted_by: 'num', posted_at: 'dt',
      rejected_by: 'num', rejected_at: 'dt', reject_reason: 'n', voided_by: 'num', voided_at: 'dt', void_date: 'd', void_reason: 'n', updated_at: 'dt',
    },
    index: ['expense_no', 'status', 'period', 'project_id', 'employee_id', 'duplicate_key'],
    defaults: { vat_amount: 0, currency_code: 'AED', paid_amount: 0, payment_status: 'unpaid', status: 'draft', register_asset: 0 },
  },
  expense_payments: {
    title: 'Expense Payments', access: 'expenses',
    cols: {
      payment_no: 't', expense_id: 'num', payment_date: 'd', amount: 'num', payment_mode: 't', bank_account_id: 'num', reference: 't',
      journal_entry_id: 'num', notes: 'n', created_by: 'num', created_at: 'dt',
    },
    index: ['expense_id'],
    defaults: {},
  },
  expense_events: {
    title: 'Expense Audit Trail', access: 'expenses',
    cols: { expense_id: 'num', action: 't', from_status: 't', to_status: 't', note: 'n', user_id: 'num', user_name: 't', created_at: 'dt' },
    index: ['expense_id'],
    defaults: {},
  },
  tax_rates: {
    title: 'Tax Rates', access: 'finance',
    cols: { tax_code: 't', tax_name: 't', tax_type: 't', rate: 'num', coa_tax_account_id: 'num', coa_tax_account_code: 't', is_active: 'b', created_at: 'dt' },
    index: ['tax_code'],
    defaults: { tax_type: 'vat', is_active: 1 },
  },
  fiscal_periods: {
    title: 'Fiscal Periods', access: 'finance',
    cols: { fiscal_year: 't', period_no: 'num', period_name: 't', start_date: 'd', end_date: 'd', status: 't', closed_by: 'num', closed_at: 'dt' },
    index: ['fiscal_year'],
    defaults: { status: 'open' },
  },
  fixed_expenses: {
    title: 'Fixed Expenses', access: 'finance',
    cols: {
      expense_name: 't', category: 't', description: 'n', amount: 'num', currency_code: 't', frequency: 't', due_day: 'num',
      vendor_name: 't', account_id: 'num', start_date: 'd', end_date: 'd', notes: 'n', is_active: 'b', created_by: 'num',
      created_at: 'dt', updated_at: 'dt',
    },
    index: ['is_active'],
    defaults: { category: 'General', currency_code: 'AED', frequency: 'monthly', due_day: 1, is_active: 1 },
  },
  fixed_expense_payments: {
    title: 'Fixed Expense Payments', access: 'finance',
    cols: {
      expense_id: 'num', period_month: 'num', period_year: 'num', due_date: 'd', amount: 'num', actual_amount: 'num', paid_date: 'd',
      status: 't', payment_ref: 't', notes: 'n', paid_by: 'num', created_at: 'dt',
    },
    index: ['expense_id', 'period_year', 'status'],
    defaults: { status: 'pending' },
  },

  // ── Sales (access: sales) ────────────────────────────────────────────────
  customers: {
    title: 'Customers', access: 'sales', readers: ['logistics', 'projects', 'service', 'expenses'],
    cols: {
      customer_code: 't', company_name: 't', contact_person: 't', email: 't', phone: 't', mobile: 't', website: 't',
      address_line1: 't', address_line2: 't', city: 't', state_province: 't', postal_code: 't', country_code: 't', tax_id: 't',
      currency_code: 't', payment_terms: 'num', credit_limit: 'num', customer_type: 't', rating: 'num', bank_name: 't',
      bank_account: 't', iban: 't', is_active: 'b', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['customer_code', 'is_active'],
    defaults: { currency_code: 'AED', payment_terms: 30, credit_limit: 0, customer_type: 'retail', rating: 3, is_active: 1 },
  },
  crm_leads: {
    title: 'CRM Leads', access: 'sales',
    cols: {
      lead_number: 't', company_name: 't', contact_name: 't', email: 't', phone: 't', country_code: 't', source: 't', industry: 't',
      estimated_value: 'num', currency_code: 't', status: 't', assigned_to: 'num', expected_close: 'd', probability: 'num',
      lost_reason: 'n', converted_to_customer_id: 'num', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['lead_number', 'status'],
    defaults: { source: 'other', currency_code: 'AED', status: 'new', probability: 50 },
  },
  sales_quotations: {
    title: 'Sales Quotations', access: 'sales',
    cols: {
      quotation_number: 't', quotation_date: 'd', valid_until: 'd', customer_id: 'num', currency_code: 't', exchange_rate: 'num',
      subtotal: 'num', discount_amount: 'num', tax_amount: 'num', shipping_cost: 'num', total_amount: 'num', payment_terms: 'num',
      delivery_terms: 't', status: 't', notes: 'n', terms_conditions: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['quotation_number', 'customer_id', 'status'],
    defaults: { currency_code: 'AED', exchange_rate: 1, subtotal: 0, discount_amount: 0, tax_amount: 0, shipping_cost: 0, total_amount: 0, payment_terms: 30, status: 'draft' },
  },
  sales_quotation_lines: {
    title: 'Sales Quotation Lines', access: 'sales',
    cols: {
      quotation_id: 'num', line_no: 'num', product_id: 'num', description: 'n', quantity: 'num', unit_id: 'num', unit_price: 'num',
      discount_pct: 'num', tax_rate_id: 'num', tax_pct: 'num', tax_amount: 'num', line_subtotal: 'num', notes: 'n',
    },
    index: ['quotation_id'],
    defaults: { line_no: 1, unit_price: 0, discount_pct: 0, tax_amount: 0 },
  },
  sales_orders: {
    title: 'Sales Orders', access: 'sales',
    cols: {
      order_number: 't', order_date: 'd', delivery_date: 'd', customer_id: 'num', quotation_id: 'num', ship_to_address: 'n',
      currency_code: 't', exchange_rate: 'num', subtotal: 'num', discount_amount: 'num', tax_amount: 'num', shipping_cost: 'num',
      total_amount: 'num', amount_invoiced: 'num', amount_paid: 'num', payment_terms: 'num', delivery_terms: 't', warehouse_id: 'num',
      status: 't', notes: 'n', terms_conditions: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['order_number', 'customer_id', 'status'],
    defaults: { currency_code: 'AED', exchange_rate: 1, subtotal: 0, discount_amount: 0, tax_amount: 0, shipping_cost: 0, total_amount: 0, amount_invoiced: 0, amount_paid: 0, payment_terms: 30, status: 'draft' },
  },
  sales_order_lines: {
    title: 'Sales Order Lines', access: 'sales',
    cols: {
      order_id: 'num', quotation_line_id: 'num', line_no: 'num', product_id: 'num', description: 'n', quantity: 'num',
      quantity_shipped: 'num', unit_id: 'num', unit_price: 'num', discount_pct: 'num', tax_rate_id: 'num', tax_pct: 'num',
      tax_amount: 'num', line_subtotal: 'num', notes: 'n',
    },
    index: ['order_id'],
    defaults: { line_no: 1, quantity_shipped: 0, unit_price: 0, discount_pct: 0, tax_amount: 0 },
  },
  sales_invoices: {
    title: 'Sales Invoices', access: 'sales', writers: ['service'],
    cols: {
      invoice_number: 't', invoice_date: 'd', due_date: 'd', customer_id: 'num', order_id: 'num', currency_code: 't',
      exchange_rate: 'num', subtotal: 'num', discount_amount: 'num', tax_amount: 'num', total_amount: 'num', amount_paid: 'num',
      status: 't', journal_entry_id: 'num', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['invoice_number', 'customer_id', 'order_id', 'status'],
    defaults: { currency_code: 'AED', exchange_rate: 1, subtotal: 0, discount_amount: 0, tax_amount: 0, total_amount: 0, amount_paid: 0, status: 'draft' },
  },
  sales_invoice_lines: {
    title: 'Sales Invoice Lines', access: 'sales', writers: ['service'],
    cols: {
      invoice_id: 'num', order_line_id: 'num', line_no: 'num', product_id: 'num', description: 'n', quantity: 'num', unit_id: 'num',
      unit_price: 'num', discount_pct: 'num', tax_rate_id: 'num', tax_pct: 'num', tax_amount: 'num', line_subtotal: 'num', account_id: 'num',
    },
    index: ['invoice_id'],
    defaults: { line_no: 1, unit_price: 0, discount_pct: 0, tax_amount: 0 },
  },
  customer_payments: {
    title: 'Customer Payments', access: 'sales',
    cols: {
      payment_number: 't', payment_date: 'd', customer_id: 'num', bank_account_id: 'num', currency_code: 't', amount: 'num',
      payment_method: 't', reference_no: 't', cheque_no: 't', status: 't', journal_entry_id: 'num', notes: 'n', created_by: 'num', created_at: 'dt',
    },
    index: ['payment_number', 'customer_id'],
    defaults: { currency_code: 'AED', payment_method: 'bank_transfer', status: 'posted' },
  },
  customer_payment_allocations: {
    title: 'Customer Payment Allocations', access: 'sales',
    cols: { payment_id: 'num', invoice_id: 'num', allocated_amount: 'num', created_at: 'dt' },
    index: ['payment_id', 'invoice_id'],
  },

  // ── Company settings (one row) ───────────────────────────────────────────
  company_settings: {
    title: 'Company Settings', access: 'common',
    cols: {
      company_name: 't', company_name_arabic: 't', trade_license_no: 't', vat_registration_no: 't', address_line1: 't',
      address_line2: 't', city: 't', state: 't', country: 't', postal_code: 't', phone: 't', fax: 't', email: 't', website: 't',
      logo_path: 't', default_currency: 't', vat_rate: 'num', vat_enabled: 'b', food_rate_per_person_per_day: 'num',
      accommodation_monthly_total: 'num', accommodation_total_headcount: 'num', updated_at: 'dt',
    },
    defaults: { default_currency: 'AED', vat_rate: 5, vat_enabled: 1, food_rate_per_person_per_day: 0, accommodation_monthly_total: 0, accommodation_total_headcount: 0 },
  },

  // ── Logistics (access: logistics) ────────────────────────────────────────
  shipping_lines: {
    title: 'Shipping Lines', access: 'logistics',
    cols: { code: 't', name: 't', contact_email: 't', contact_phone: 't', website: 't', is_active: 'b', created_at: 'dt' },
    index: ['code', 'is_active'],
    defaults: { is_active: 1 },
  },
  shipments: {
    title: 'Shipments', access: 'logistics',
    cols: {
      shipment_number: 't', shipment_type: 't', shipment_date: 'd', eta_date: 'd', atd_date: 'd', ata_date: 'd',
      supplier_id: 'num', customer_id: 'num', shipping_line_id: 'num', freight_forwarder: 't', customs_broker: 't',
      transport_mode: 't', vessel_name: 't', voyage_number: 't', flight_number: 't', container_number: 't', container_type: 't',
      bl_number: 't', port_of_loading: 't', port_of_discharge: 't', country_of_origin: 't', country_of_dest: 't',
      currency_code: 't', exchange_rate: 'num', cargo_value: 'num', freight_cost: 'num', insurance_cost: 'num', customs_duty: 'num',
      other_charges: 'num', total_landed_cost: 'num', incoterms: 't', po_id: 'num', so_id: 'num', invoice_ref: 't',
      status: 't', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['shipment_number', 'shipment_type', 'status'],
    defaults: {
      transport_mode: 'sea', currency_code: 'AED', exchange_rate: 1, cargo_value: 0, freight_cost: 0, insurance_cost: 0,
      customs_duty: 0, other_charges: 0, total_landed_cost: 0, status: 'draft',
    },
  },
  shipment_items: {
    title: 'Shipment Items', access: 'logistics',
    cols: {
      shipment_id: 'num', product_id: 'num', description: 'n', hs_code: 't', quantity: 'num', unit_id: 'num', unit: 't',
      unit_weight_kg: 'num', total_weight_kg: 'num', volume_cbm: 'num', packages: 'num', declared_value: 'num',
    },
    index: ['shipment_id'],
  },
  shipment_documents: {
    title: 'Shipment Documents', access: 'logistics',
    cols: {
      shipment_id: 'num', document_type: 't', document_name: 't', document_number: 't', issue_date: 'd', expiry_date: 'd',
      file_path: 't', notes: 'n', uploaded_by: 'num', created_at: 'dt',
    },
    index: ['shipment_id'],
  },

  // ── Projects (access: projects) ──────────────────────────────────────────
  project_categories: {
    title: 'Project Categories', access: 'projects',
    cols: { category_name: 't', category_code: 't', description: 'n', is_active: 'b', sort_order: 'num', created_at: 'dt' },
    index: ['category_code', 'is_active'],
    defaults: { is_active: 1, sort_order: 0 },
  },
  projects: {
    title: 'Projects', access: 'projects', readers: ['service', 'expenses'],
    cols: {
      project_number: 't', project_name: 't', customer_id: 'num', site_location: 't', project_category_id: 'num', scope_of_work: 'n',
      project_manager_id: 'num', planned_start_date: 'd', estimated_end_date: 'd', total_working_days: 'num',
      working_hours_per_day: 'num', holidays_non_working: 'num', project_description: 'n', project_exclusions: 'n', status: 't',
      accepted_quotation_id: 'num', approved_budget: 'num', quotation_value: 'num', actual_start_date: 'd', actual_end_date: 'd',
      completion_percentage: 'num', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['project_number', 'status', 'customer_id'],
    defaults: { total_working_days: 0, working_hours_per_day: 8, holidays_non_working: 0, status: 'estimation', approved_budget: 0, quotation_value: 0, completion_percentage: 0 },
  },
  project_estimations: {
    title: 'Project Estimations', access: 'projects',
    cols: {
      project_id: 'num', estimation_number: 't', markup_type: 't', markup_percentage: 'num', contingency_percentage: 'num',
      overhead_percentage: 'num', vat_percentage: 'num', apply_vat: 'b', total_manpower_cost: 'num', total_transportation_cost: 'num',
      total_food_cost: 'num', total_accommodation_cost: 'num', total_material_cost: 'num', total_equipment_cost: 'num',
      total_other_cost: 'num', direct_cost: 'num', contingency_amount: 'num', overhead_amount: 'num', total_estimated_cost: 'num',
      profit_amount: 'num', selling_price: 'num', vat_amount: 'num', final_quotation_amount: 'num', status: 't', reviewed_by: 'num',
      approved_by: 'num', review_notes: 'n', version: 'num', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['project_id', 'status'],
    defaults: {
      markup_type: 'markup_on_cost', markup_percentage: 0, contingency_percentage: 0, overhead_percentage: 0, vat_percentage: 5, apply_vat: 0,
      total_manpower_cost: 0, total_transportation_cost: 0, total_food_cost: 0, total_accommodation_cost: 0, total_material_cost: 0,
      total_equipment_cost: 0, total_other_cost: 0, direct_cost: 0, contingency_amount: 0, overhead_amount: 0, total_estimated_cost: 0,
      profit_amount: 0, selling_price: 0, vat_amount: 0, final_quotation_amount: 0, status: 'draft', version: 1,
    },
  },
  estimation_manpower_items: {
    title: 'Estimation Manpower', access: 'projects',
    cols: {
      estimation_id: 'num', designation: 't', employee_id: 'num', quantity: 'num', working_days: 'num', hours_per_day: 'num',
      daily_rate: 'num', hourly_rate: 'num', total_cost: 'num', notes: 'n', sort_order: 'num', created_at: 'dt',
    },
    index: ['estimation_id'],
    defaults: { quantity: 1, working_days: 0, hours_per_day: 8, daily_rate: 0, hourly_rate: 0, total_cost: 0, sort_order: 0 },
  },
  estimation_line_items: {
    title: 'Estimation Items', access: 'projects',
    cols: {
      estimation_id: 'num', category_code: 't', sub_category: 't', description: 'n', quantity: 'num', unit: 't', unit_rate: 'num',
      is_per_day: 'b', total_cost: 'num', notes: 'n', sort_order: 'num', created_at: 'dt',
    },
    index: ['estimation_id'],
    defaults: { quantity: 1, unit_rate: 0, is_per_day: 0, total_cost: 0, sort_order: 0 },
  },
  project_quotations: {
    title: 'Project Quotations', access: 'projects',
    cols: {
      project_id: 'num', estimation_id: 'num', quotation_number: 't', quotation_date: 'd', validity_date: 'd', payment_terms: 'n',
      customer_id: 'num', subtotal: 'num', discount_amount: 'num', discount_percentage: 'num', taxable_amount: 'num', vat_amount: 'num',
      total_amount: 'num', scope_of_work: 'n', exclusions: 'n', terms_conditions: 'n', authorized_by: 't', notes: 'n', status: 't',
      reviewed_by: 'num', approved_by: 'num', submitted_at: 'dt', customer_response_at: 'dt', rejection_reason: 'n',
      revision_number: 'num', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['project_id', 'status'],
    defaults: { subtotal: 0, discount_amount: 0, discount_percentage: 0, taxable_amount: 0, vat_amount: 0, total_amount: 0, status: 'draft', revision_number: 1 },
  },
  project_quotation_items: {
    title: 'Project Quotation Items', access: 'projects',
    cols: { quotation_id: 'num', category: 't', description: 'n', quantity: 'num', unit: 't', unit_rate: 'num', amount: 'num', sort_order: 'num', created_at: 'dt' },
    index: ['quotation_id'],
    defaults: { quantity: 1, unit_rate: 0, amount: 0, sort_order: 0 },
  },
  employee_project_allocations: {
    title: 'Project Manpower Allocations', access: 'projects',
    cols: {
      allocation_date: 'd', employee_id: 'num', project_id: 'num', working_hours: 'num', overtime_hours: 'num', hourly_rate: 'num',
      calculated_cost: 'num', supervisor_remarks: 'n', verification_status: 't', verified_by: 'num', verified_at: 'dt',
      created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['allocation_date', 'employee_id', 'project_id'],
    defaults: { working_hours: 8, overtime_hours: 0, hourly_rate: 0, calculated_cost: 0, verification_status: 'pending' },
  },
  project_expenses: {
    title: 'Project Expenses', access: 'projects', readers: ['expenses'],
    cols: {
      expense_date: 'd', project_id: 'num', expense_category: 't', description: 'n', quantity: 'num', unit_rate: 'num',
      total_amount: 'num', supplier_name: 't', invoice_number: 't', payment_method: 't', payment_status: 't', receipt_path: 't',
      submitted_by: 'num', verified_by: 'num', verification_status: 't', notes: 'n', created_at: 'dt', updated_at: 'dt',
    },
    index: ['project_id', 'expense_date', 'invoice_number'],
    defaults: { quantity: 1, unit_rate: 0, total_amount: 0, payment_method: 'cash', payment_status: 'unpaid', verification_status: 'pending' },
  },
  project_progress_logs: {
    title: 'Project Progress Logs', access: 'projects',
    cols: {
      log_date: 'd', project_id: 'num', planned_activities: 'n', completed_activities: 'n', completion_percentage: 'num',
      manpower_deployed: 'num', deployed_employees_json: 'n', daily_labour_cost: 'num', delays: 'n', delay_reasons: 'n',
      material_shortages: 'n', site_issues: 'n', safety_observations: 'n', tomorrows_plan: 'n', supervisor_comments: 'n',
      verification_status: 't', verified_by: 'num', submitted_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['project_id', 'log_date'],
    defaults: { completion_percentage: 0, manpower_deployed: 0, daily_labour_cost: 0, verification_status: 'pending' },
  },
  project_closures: {
    title: 'Project Closures', access: 'projects',
    cols: {
      project_id: 'num', closure_date: 'd', actual_start_date: 'd', actual_end_date: 'd', planned_duration_days: 'num',
      actual_duration_days: 'num', total_manpower_cost: 'num', total_expenses: 'num', total_project_cost: 'num', revenue: 'num',
      actual_profit: 'num', profit_percentage: 'num', original_estimated_cost: 'num', approved_quotation_value: 'num',
      cost_variance: 'num', lessons_learned: 'n', additional_notes: 'n', status: 't', prepared_by: 'num', approved_by: 'num',
      created_at: 'dt', updated_at: 'dt',
    },
    index: ['project_id'],
    defaults: { status: 'draft' },
  },
  project_invoices: {
    title: 'Project Invoices', access: 'projects',
    cols: {
      project_id: 'num', invoice_number: 't', phase_number: 'num', claim_percentage: 'num', cumulative_percentage: 'num',
      base_amount: 'num', invoice_amount: 'num', invoice_date: 'd', due_date: 'd', status: 't', payment_date: 'd',
      payment_reference: 't', milestone_id: 'num', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['project_id', 'status'],
    defaults: { status: 'draft' },
  },
  // Installation stages (lift and escalator standard), with progress weight
  // and the share of the contract billed when the stage is complete
  project_milestones: {
    title: 'Project Installation Stages', access: 'projects',
    cols: {
      project_id: 'num', seq_no: 'num', stage_code: 't', stage_name: 't', weight_pct: 'num', billing_pct: 'num',
      planned_date: 'd', start_date: 'd', actual_date: 'd', status: 't', invoice_id: 'num', notes: 'n',
      completed_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['project_id', 'status'],
    defaults: { weight_pct: 0, billing_pct: 0, status: 'pending' },
  },

  // ── Service: lift register, maintenance contracts, visits, calls ─────────
  // ── Production (workshop) ────────────────────────────────────────────────
  bill_of_materials: {
    title: 'Bills of Materials', access: 'production',
    cols: {
      bom_number: 't', product_id: 'num', bom_version: 't', quantity: 'num', unit_id: 'num', status: 't', notes: 'n',
      created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['bom_number', 'product_id', 'status'],
    defaults: { bom_version: '1.0', quantity: 1, status: 'active' },
  },
  bom_lines: {
    title: 'BOM Lines', access: 'production',
    cols: { bom_id: 'num', line_no: 'num', component_id: 'num', quantity: 'num', unit_id: 'num', scrap_pct: 'num', notes: 'n' },
    index: ['bom_id'],
    defaults: { line_no: 1, scrap_pct: 0 },
  },
  production_orders: {
    title: 'Production Orders', access: 'production',
    cols: {
      order_number: 't', order_date: 'd', planned_start: 'd', planned_end: 'd', actual_start: 'd', actual_end: 'd', product_id: 'num',
      bom_id: 'num', planned_qty: 'num', produced_qty: 'num', rejected_qty: 'num', warehouse_id: 'num', status: 't',
      total_material_cost: 'num', total_labour_cost: 'num', total_overhead_cost: 'num', total_cost: 'num', unit_cost: 'num',
      sales_order_id: 'num', project_ref: 't', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['order_number', 'product_id', 'status'],
    defaults: { produced_qty: 0, rejected_qty: 0, status: 'draft', total_material_cost: 0, total_labour_cost: 0, total_overhead_cost: 0, total_cost: 0 },
  },
  production_material_issues: {
    title: 'Production Materials', access: 'production',
    cols: { production_id: 'num', product_id: 'num', bom_line_id: 'num', planned_qty: 'num', issued_qty: 'num', returned_qty: 'num', unit_cost: 'num', issue_date: 'd' },
    index: ['production_id'],
    defaults: { issued_qty: 0, returned_qty: 0, unit_cost: 0 },
  },
  lifts: {
    title: 'Lift Register', access: 'service',
    cols: {
      unit_code: 't', customer_id: 'num', building_name: 't', site_address: 'n', city: 't', unit_type: 't', brand: 't', model: 't',
      serial_number: 't', controller_type: 't', drive_type: 't', capacity_kg: 'num', persons: 'num', speed_mps: 'num', stops: 'num',
      floors_served: 't', installed_date: 'd', handover_date: 'd', warranty_end: 'd', project_id: 'num', status: 't',
      last_service_date: 'd', notes: 'n', created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['unit_code', 'customer_id', 'status'],
    defaults: { unit_type: 'passenger', status: 'active' },
  },
  service_contracts: {
    title: 'Maintenance Contracts', access: 'service',
    cols: {
      contract_number: 't', customer_id: 'num', contract_type: 't', start_date: 'd', end_date: 'd', visits_per_year: 'num',
      billing_frequency: 't', contract_value: 'num', vat_pct: 'num', response_emergency_min: 'num', response_normal_hours: 'num',
      status: 't', renewed_from_id: 'num', renewed_to_id: 'num', activated_at: 'dt', cancelled_reason: 'n', notes: 'n',
      created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['contract_number', 'customer_id', 'status'],
    defaults: { contract_type: 'comprehensive', visits_per_year: 12, billing_frequency: 'quarterly', contract_value: 0, vat_pct: 5, response_emergency_min: 60, response_normal_hours: 4, status: 'draft' },
  },
  service_contract_lifts: {
    title: 'Maintenance Contract Lifts', access: 'service',
    cols: { contract_id: 'num', lift_id: 'num', created_at: 'dt' },
    index: ['contract_id', 'lift_id'],
  },
  service_billings: {
    title: 'Maintenance Billing Schedule', access: 'service',
    cols: {
      contract_id: 'num', period_no: 'num', period_start: 'd', period_end: 'd', due_date: 'd', amount: 'num', vat_amount: 'num',
      total_amount: 'num', status: 't', sales_invoice_id: 'num', invoice_number: 't', invoiced_at: 'dt',
    },
    index: ['contract_id', 'status'],
    defaults: { status: 'scheduled' },
  },
  service_visits: {
    title: 'Maintenance Visits', access: 'service',
    cols: {
      visit_number: 't', contract_id: 'num', lift_id: 'num', scheduled_date: 'd', month: 't', technician_id: 'num', status: 't',
      completed_date: 'd', time_in: 't', time_out: 't', checklist_json: 'n', findings: 'n', recommendations: 'n', customer_rep: 't',
      notes: 'n', completed_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['lift_id', 'contract_id', 'month', 'status'],
    defaults: { status: 'scheduled' },
  },
  service_calls: {
    title: 'Breakdown Calls', access: 'service',
    cols: {
      call_number: 't', lift_id: 'num', customer_id: 'num', contract_id: 'num', reported_at: 'dt', caller_name: 't', caller_phone: 't',
      priority: 't', category: 't', description: 'n', passengers_trapped: 'b', lift_stopped: 'b', assigned_to: 'num', assigned_at: 'dt',
      attended_at: 'dt', resolved_at: 'dt', closed_at: 'dt', status: 't', sla_response_min: 'num', response_min: 'num',
      resolution_min: 'num', sla_met: 'b', root_cause: 'n', action_taken: 'n', lift_status_after: 't', coverage: 't',
      labour_charge: 'num', parts_charge: 'num', sales_invoice_id: 'num', invoice_number: 't', customer_rep: 't', notes: 'n',
      created_by: 'num', created_at: 'dt', updated_at: 'dt',
    },
    index: ['call_number', 'lift_id', 'status', 'priority'],
    defaults: { priority: 'normal', category: 'breakdown', passengers_trapped: 0, lift_stopped: 0, status: 'open', labour_charge: 0, parts_charge: 0 },
  },
  service_parts: {
    title: 'Service Parts Used', access: 'service',
    cols: { ref_type: 't', ref_id: 'num', product_id: 'num', description: 't', quantity: 'num', unit_price: 'num', chargeable: 'b', created_at: 'dt' },
    index: ['ref_id', 'ref_type'],
    defaults: { quantity: 1, unit_price: 0, chargeable: 0 },
  },
  lift_inspections: {
    title: 'Lift Inspections', access: 'service',
    cols: {
      lift_id: 'num', inspection_date: 'd', agency: 't', inspector_name: 't', certificate_no: 't', result: 't', valid_until: 'd',
      remarks: 'n', created_by: 'num', created_at: 'dt',
    },
    index: ['lift_id'],
    defaults: { result: 'passed' },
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
  finance: 'ERP Finance',
  sales: 'ERP Sales',
  logistics: 'ERP Logistics',
  projects: 'ERP Projects',
  service: 'ERP Service',
  production: 'ERP Production',
  assets: 'ERP Assets',
  expenses: 'ERP Expenses',
};

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function fiscalYear(y) {
  return MONTH_NAMES.map((m, i) => {
    const last = new Date(Date.UTC(y, i + 1, 0)).getUTCDate();
    const mm = String(i + 1).padStart(2, '0');
    return { fiscal_year: String(y), period_no: i + 1, period_name: `${m} ${y}`, start_date: `${y}-${mm}-01`, end_date: `${y}-${mm}-${last}`, status: 'open' };
  });
}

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
      ['JOURNAL_ENTRY', 'JV'], ['PAYMENT_VOUCHER', 'PV'], ['RECEIPT_VOUCHER', 'RV'], ['BANK_TXN', 'BT'], ['FIXED_ASSET', 'FA'],
      ['CUST', 'CST'], ['LEAD', 'LEAD'], ['SQ', 'SQ'], ['SO', 'SO'], ['SINV', 'INV'], ['RCPT', 'RCP'],
      ['SHP', 'SHP'], ['LIFT', 'LFT'], ['AMC', 'AMC'], ['CALL', 'CALL'], ['PMV', 'PM'], ['BOM', 'BOM'], ['MFG', 'MFG'], ['EXPENSE', 'EXV'], ['EXPENSE_PAY', 'EPY'], ['VISA', 'VT'],
    ].map(([doc_type, prefix]) => ({ doc_type, prefix, padding_length: 5 })),
    // Projects use 4 digits, as in the server version (PROJ-0001)
    ...[['PROJ', 'PROJ'], ['PEST', 'EST'], ['PQUOT', 'PQ']].map(([doc_type, prefix]) => ({ doc_type, prefix, padding_length: 4 })),
  ],

  company_settings: [{
    company_name: 'Jizoku Lifts & Escalators LLC', country: 'UAE', default_currency: 'AED', vat_rate: 5, vat_enabled: 1,
    food_rate_per_person_per_day: 0, accommodation_monthly_total: 0, accommodation_total_headcount: 0,
  }],

  project_categories: [
    ['LIFT_NEW', 'New Lift Installation'], ['LIFT_GOODS', 'Goods / Freight Lift'], ['ESC', 'Escalator / Travelator'],
    ['MOD', 'Modernisation'], ['DUMB', 'Dumbwaiter / Service Lift'], ['PLAT', 'Platform / Home Lift'],
    ['REPAIR', 'Major Repair'], ['MAINT', 'Maintenance Services'], ['OTHER', 'Other Services'],
  ].map(([category_code, category_name], i) => ({ category_code, category_name, is_active: 1, sort_order: i + 1 })),

  shipping_lines: [
    ['MSC', 'MSC Mediterranean Shipping'], ['MAERSK', 'Maersk Line'], ['CMA', 'CMA CGM Group'],
    ['EVERGRN', 'Evergreen Marine'], ['EMI', 'Emirates SkyCargo'],
  ].map(([code, name]) => ({ code, name, is_active: 1 })),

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

  // Standard chart of accounts for a trading company (004_finance_seed.sql)
  // [code, name, type, subtype, level, is_header, normal balance, direct posting, parent code]
  chart_of_accounts: [
    ['1000', 'Assets', 'asset', null, 1, 1, 'debit', 0, null],
    ['1100', 'Current Assets', 'asset', 'current', 2, 1, 'debit', 0, '1000'],
    ['1110', 'Cash & Cash Equivalents', 'asset', 'cash', 3, 1, 'debit', 0, '1100'],
    ['1111', 'Petty Cash', 'asset', 'cash', 4, 0, 'debit', 1, '1110'],
    ['1112', 'Cash in Hand', 'asset', 'cash', 4, 0, 'debit', 1, '1110'],
    ['1120', 'Bank Accounts', 'asset', 'bank', 3, 1, 'debit', 0, '1100'],
    ['1121', 'Main Bank Account - AED', 'asset', 'bank', 4, 0, 'debit', 1, '1120'],
    ['1122', 'USD Bank Account', 'asset', 'bank', 4, 0, 'debit', 1, '1120'],
    ['1123', 'EUR Bank Account', 'asset', 'bank', 4, 0, 'debit', 1, '1120'],
    ['1130', 'Accounts Receivable', 'asset', 'receivable', 3, 0, 'debit', 1, '1100'],
    ['1140', 'Advances & Prepayments', 'asset', 'prepaid', 3, 1, 'debit', 0, '1100'],
    ['1141', 'Advances to Suppliers', 'asset', 'prepaid', 4, 0, 'debit', 1, '1140'],
    ['1142', 'Prepaid Expenses', 'asset', 'prepaid', 4, 0, 'debit', 1, '1140'],
    ['1143', 'Employee Advances', 'asset', 'prepaid', 4, 0, 'debit', 1, '1140'],
    ['1150', 'Inventory Assets', 'asset', 'inventory', 3, 1, 'debit', 0, '1100'],
    ['1151', 'Raw Materials', 'asset', 'inventory', 4, 0, 'debit', 1, '1150'],
    ['1152', 'Work in Progress', 'asset', 'inventory', 4, 0, 'debit', 1, '1150'],
    ['1153', 'Finished Goods', 'asset', 'inventory', 4, 0, 'debit', 1, '1150'],
    ['1154', 'Trading Goods', 'asset', 'inventory', 4, 0, 'debit', 1, '1150'],
    ['1160', 'Other Current Assets', 'asset', 'other_current', 3, 1, 'debit', 0, '1100'],
    ['1161', 'VAT Recoverable', 'asset', 'other_current', 4, 0, 'debit', 1, '1160'],
    ['1162', 'Customs Deposits', 'asset', 'other_current', 4, 0, 'debit', 1, '1160'],
    ['1200', 'Non-Current Assets', 'asset', 'non_current', 2, 1, 'debit', 0, '1000'],
    ['1210', 'Fixed Assets - Cost', 'asset', 'fixed_asset', 3, 1, 'debit', 0, '1200'],
    ['1211', 'Buildings', 'asset', 'fixed_asset', 4, 0, 'debit', 1, '1210'],
    ['1212', 'Furniture & Fixtures', 'asset', 'fixed_asset', 4, 0, 'debit', 1, '1210'],
    ['1213', 'Computers & Equipment', 'asset', 'fixed_asset', 4, 0, 'debit', 1, '1210'],
    ['1214', 'Motor Vehicles', 'asset', 'fixed_asset', 4, 0, 'debit', 1, '1210'],
    ['1215', 'Plant & Machinery', 'asset', 'fixed_asset', 4, 0, 'debit', 1, '1210'],
    ['1220', 'Accumulated Depreciation', 'asset', 'accumulated_dep', 3, 1, 'credit', 0, '1200'],
    ['1221', 'Acc. Dep - Buildings', 'asset', 'accumulated_dep', 4, 0, 'credit', 1, '1220'],
    ['1222', 'Acc. Dep - Furniture', 'asset', 'accumulated_dep', 4, 0, 'credit', 1, '1220'],
    ['1223', 'Acc. Dep - Computers', 'asset', 'accumulated_dep', 4, 0, 'credit', 1, '1220'],
    ['1224', 'Acc. Dep - Vehicles', 'asset', 'accumulated_dep', 4, 0, 'credit', 1, '1220'],
    ['1225', 'Acc. Dep - Machinery', 'asset', 'accumulated_dep', 4, 0, 'credit', 1, '1220'],
    ['2000', 'Liabilities', 'liability', null, 1, 1, 'credit', 0, null],
    ['2100', 'Current Liabilities', 'liability', 'current', 2, 1, 'credit', 0, '2000'],
    ['2110', 'Accounts Payable', 'liability', 'payable', 3, 0, 'credit', 1, '2100'],
    ['2120', 'Short-Term Loans', 'liability', 'loan', 3, 0, 'credit', 1, '2100'],
    ['2130', 'Accrued Expenses', 'liability', 'accrued', 3, 1, 'credit', 0, '2100'],
    ['2131', 'Accrued Salaries', 'liability', 'accrued', 4, 0, 'credit', 1, '2130'],
    ['2132', 'Accrued Leave Pay', 'liability', 'accrued', 4, 0, 'credit', 1, '2130'],
    ['2133', 'Accrued End of Service', 'liability', 'accrued', 4, 0, 'credit', 1, '2130'],
    ['2140', 'Tax Payable', 'liability', 'tax', 3, 1, 'credit', 0, '2100'],
    ['2141', 'VAT Payable', 'liability', 'tax', 4, 0, 'credit', 1, '2140'],
    ['2142', 'VAT Recoverable Control', 'liability', 'tax', 4, 0, 'debit', 1, '2140'],
    ['2134', 'Employee Reimbursements Payable', 'liability', 'accrued', 4, 0, 'credit', 1, '2130'],
    ['2143', 'Corporate Tax Payable', 'liability', 'tax', 4, 0, 'credit', 1, '2140'],
    ['2150', 'Customer Deposits & Advances', 'liability', 'advance', 3, 0, 'credit', 1, '2100'],
    ['2160', 'Other Current Liabilities', 'liability', 'other_current', 3, 0, 'credit', 1, '2100'],
    ['2170', 'Credit Card Payable', 'liability', 'other_current', 3, 0, 'credit', 1, '2100'],
    ['2200', 'Non-Current Liabilities', 'liability', 'non_current', 2, 1, 'credit', 0, '2000'],
    ['2210', 'Long-Term Loans', 'liability', 'loan', 3, 0, 'credit', 1, '2200'],
    ['2220', 'End of Service Benefits Provision', 'liability', 'provision', 3, 0, 'credit', 1, '2200'],
    ['3000', 'Equity', 'equity', null, 1, 1, 'credit', 0, null],
    ['3100', 'Share Capital', 'equity', 'capital', 2, 0, 'credit', 1, '3000'],
    ['3200', 'Retained Earnings', 'equity', 'retained', 2, 0, 'credit', 1, '3000'],
    ['3300', 'Current Year Profit/Loss', 'equity', 'current_profit', 2, 0, 'credit', 1, '3000'],
    ['3400', 'Owner Drawings', 'equity', 'drawings', 2, 0, 'debit', 1, '3000'],
    ['4000', 'Revenue', 'revenue', null, 1, 1, 'credit', 0, null],
    ['4100', 'Sales Revenue', 'revenue', 'sales', 2, 1, 'credit', 0, '4000'],
    ['4110', 'Product Sales - Local', 'revenue', 'sales', 3, 0, 'credit', 1, '4100'],
    ['4120', 'Product Sales - Export', 'revenue', 'sales', 3, 0, 'credit', 1, '4100'],
    ['4130', 'Service Revenue', 'revenue', 'sales', 3, 0, 'credit', 1, '4100'],
    ['4200', 'Other Income', 'revenue', 'other_income', 2, 1, 'credit', 0, '4000'],
    ['4210', 'Commission Income', 'revenue', 'other_income', 3, 0, 'credit', 1, '4200'],
    ['4220', 'Interest Income', 'revenue', 'other_income', 3, 0, 'credit', 1, '4200'],
    ['4230', 'Gain on Foreign Exchange', 'revenue', 'other_income', 3, 0, 'credit', 1, '4200'],
    ['4240', 'Miscellaneous Income', 'revenue', 'other_income', 3, 0, 'credit', 1, '4200'],
    ['4900', 'Sales Returns & Allowances', 'revenue', 'contra_sales', 2, 0, 'debit', 1, '4000'],
    ['5000', 'Cost of Goods Sold', 'expense', 'cogs', 1, 1, 'debit', 0, null],
    ['5100', 'Cost of Products Sold', 'expense', 'cogs', 2, 0, 'debit', 1, '5000'],
    ['5200', 'Freight & Logistics Cost', 'expense', 'cogs', 2, 0, 'debit', 1, '5000'],
    ['5300', 'Customs & Import Duties', 'expense', 'cogs', 2, 0, 'debit', 1, '5000'],
    ['5400', 'Direct Production Cost', 'expense', 'cogs', 2, 0, 'debit', 1, '5000'],
    ['5500', 'Direct Project Costs', 'expense', 'direct_project', 2, 1, 'debit', 0, '5000'],
    ['5510', 'Outsourced Manpower', 'expense', 'direct_project', 3, 0, 'debit', 1, '5500'],
    ['5520', 'Project-Specific Tools', 'expense', 'direct_project', 3, 0, 'debit', 1, '5500'],
    ['5530', 'Project Transportation', 'expense', 'direct_project', 3, 0, 'debit', 1, '5500'],
    ['5540', 'Project Consumables', 'expense', 'direct_project', 3, 0, 'debit', 1, '5500'],
    ['5900', 'Purchase Returns', 'expense', 'contra_cogs', 2, 0, 'credit', 1, '5000'],
    ['6000', 'Operating Expenses', 'expense', 'opex', 1, 1, 'debit', 0, null],
    ['6100', 'Payroll Expenses', 'expense', 'payroll', 2, 1, 'debit', 0, '6000'],
    ['6110', 'Basic Salaries', 'expense', 'payroll', 3, 0, 'debit', 1, '6100'],
    ['6120', 'Housing Allowance', 'expense', 'payroll', 3, 0, 'debit', 1, '6100'],
    ['6130', 'Transport Allowance', 'expense', 'payroll', 3, 0, 'debit', 1, '6100'],
    ['6140', 'Other Allowances', 'expense', 'payroll', 3, 0, 'debit', 1, '6100'],
    ['6150', 'Overtime Pay', 'expense', 'payroll', 3, 0, 'debit', 1, '6100'],
    ['6160', 'End of Service Provision', 'expense', 'payroll', 3, 0, 'debit', 1, '6100'],
    ['6200', 'General & Administrative', 'expense', 'g_and_a', 2, 1, 'debit', 0, '6000'],
    ['6210', 'Office Rent', 'expense', 'g_and_a', 3, 0, 'debit', 1, '6200'],
    ['6220', 'Utilities (Electricity/Water)', 'expense', 'g_and_a', 3, 0, 'debit', 1, '6200'],
    ['6230', 'Telephone & Internet', 'expense', 'g_and_a', 3, 0, 'debit', 1, '6200'],
    ['6240', 'Office Supplies & Stationery', 'expense', 'g_and_a', 3, 0, 'debit', 1, '6200'],
    ['6250', 'Printing & Photocopying', 'expense', 'g_and_a', 3, 0, 'debit', 1, '6200'],
    ['6260', 'Postage & Courier', 'expense', 'g_and_a', 3, 0, 'debit', 1, '6200'],
    ['6270', 'Repairs & Maintenance', 'expense', 'g_and_a', 3, 0, 'debit', 1, '6200'],
    ['6280', 'Software & Subscriptions', 'expense', 'g_and_a', 3, 0, 'debit', 1, '6200'],
    ['6300', 'Selling & Distribution', 'expense', 'selling', 2, 1, 'debit', 0, '6000'],
    ['6310', 'Advertising & Marketing', 'expense', 'selling', 3, 0, 'debit', 1, '6300'],
    ['6320', 'Sales Commissions', 'expense', 'selling', 3, 0, 'debit', 1, '6300'],
    ['6330', 'Delivery & Distribution', 'expense', 'selling', 3, 0, 'debit', 1, '6300'],
    ['6340', 'Trade Shows & Events', 'expense', 'selling', 3, 0, 'debit', 1, '6300'],
    ['6400', 'Financial Expenses', 'expense', 'financial', 2, 1, 'debit', 0, '6000'],
    ['6410', 'Bank Charges & Fees', 'expense', 'financial', 3, 0, 'debit', 1, '6400'],
    ['6420', 'Interest on Loans', 'expense', 'financial', 3, 0, 'debit', 1, '6400'],
    ['6430', 'Foreign Exchange Loss', 'expense', 'financial', 3, 0, 'debit', 1, '6400'],
    ['6500', 'Depreciation Expense', 'expense', 'depreciation', 2, 1, 'debit', 0, '6000'],
    ['6510', 'Dep - Buildings', 'expense', 'depreciation', 3, 0, 'debit', 1, '6500'],
    ['6520', 'Dep - Furniture', 'expense', 'depreciation', 3, 0, 'debit', 1, '6500'],
    ['6530', 'Dep - Computers', 'expense', 'depreciation', 3, 0, 'debit', 1, '6500'],
    ['6540', 'Dep - Vehicles', 'expense', 'depreciation', 3, 0, 'debit', 1, '6500'],
    ['6550', 'Dep - Machinery', 'expense', 'depreciation', 3, 0, 'debit', 1, '6500'],
    ['6600', 'Other Expenses', 'expense', 'other', 2, 1, 'debit', 0, '6000'],
    ['6610', 'Professional Fees (Legal/Audit)', 'expense', 'other', 3, 0, 'debit', 1, '6600'],
    ['6620', 'Insurance Expense', 'expense', 'other', 3, 0, 'debit', 1, '6600'],
    ['6630', 'Government Fees & Licenses', 'expense', 'other', 3, 0, 'debit', 1, '6600'],
    ['6640', 'Travel & Accommodation', 'expense', 'other', 3, 0, 'debit', 1, '6600'],
    ['6650', 'Entertainment & Hospitality', 'expense', 'other', 3, 0, 'debit', 1, '6600'],
    ['6660', 'Miscellaneous Expenses', 'expense', 'other', 3, 0, 'debit', 1, '6600'],
    ['6700', 'Employee Expenses', 'expense', 'employee', 2, 1, 'debit', 0, '6000'],
    ['6710', 'Visa & Immigration', 'expense', 'employee', 3, 0, 'debit', 1, '6700'],
    ['6720', 'Employee Insurance', 'expense', 'employee', 3, 0, 'debit', 1, '6700'],
    ['6730', 'Uniforms', 'expense', 'employee', 3, 0, 'debit', 1, '6700'],
    ['6740', 'Staff Food', 'expense', 'employee', 3, 0, 'debit', 1, '6700'],
    ['6750', 'Staff Accommodation', 'expense', 'employee', 3, 0, 'debit', 1, '6700'],
    ['6800', 'HSE & Safety', 'expense', 'hse', 2, 1, 'debit', 0, '6000'],
    ['6810', 'PPE', 'expense', 'hse', 3, 0, 'debit', 1, '6800'],
    ['6820', 'Safety Shoes', 'expense', 'hse', 3, 0, 'debit', 1, '6800'],
    ['6830', 'Safety Helmets', 'expense', 'hse', 3, 0, 'debit', 1, '6800'],
    ['6840', 'Safety Harnesses', 'expense', 'hse', 3, 0, 'debit', 1, '6800'],
    ['6850', 'Safety Training', 'expense', 'hse', 3, 0, 'debit', 1, '6800'],
    ['6860', 'Safety Certifications', 'expense', 'hse', 3, 0, 'debit', 1, '6800'],
    ['6900', 'Technical Training', 'expense', 'training', 2, 1, 'debit', 0, '6000'],
    ['6910', 'Product Training', 'expense', 'training', 3, 0, 'debit', 1, '6900'],
    ['6920', 'Manufacturer Training', 'expense', 'training', 3, 0, 'debit', 1, '6900'],
    ['6930', 'Technical Certifications', 'expense', 'training', 3, 0, 'debit', 1, '6900'],
    ['6950', 'Vehicle Expenses', 'expense', 'vehicle', 2, 1, 'debit', 0, '6000'],
    ['6951', 'Fuel', 'expense', 'vehicle', 3, 0, 'debit', 1, '6950'],
    ['6952', 'Vehicle Repairs', 'expense', 'vehicle', 3, 0, 'debit', 1, '6950'],
    ['6953', 'Vehicle Maintenance', 'expense', 'vehicle', 3, 0, 'debit', 1, '6950'],
    ['6954', 'Salik (Road Tolls)', 'expense', 'vehicle', 3, 0, 'debit', 1, '6950'],
    ['6955', 'Parking', 'expense', 'vehicle', 3, 0, 'debit', 1, '6950'],
    ['6990', 'Corporate Tax Expense', 'expense', 'tax', 2, 0, 'debit', 1, '6000'],
  ].map(([account_code, account_name, account_type, account_subtype, level, is_header, normal_balance, allow_direct_posting, parent_code]) => ({
    account_code, account_name, account_type, account_subtype, level, is_header, normal_balance, allow_direct_posting, parent_code,
    is_bank_account: ['1121', '1122', '1123'].includes(account_code) ? 1 : 0,
    is_cash_account: ['1111', '1112'].includes(account_code) ? 1 : 0,
  })),

  expense_categories: CATEGORY_SEED,

  tax_rates: [
    { tax_code: 'VAT5', tax_name: 'UAE VAT 5%', tax_type: 'vat', rate: 5, coa_tax_account_code: '2141' },
    { tax_code: 'EXEMPT', tax_name: 'VAT Exempt', tax_type: 'vat', rate: 0 },
    { tax_code: 'ZERO', tax_name: 'Zero Rated', tax_type: 'vat', rate: 0 },
  ],

  // One cost center per starting department (matched on the code)
  cost_centers: [
    ['MGMT', 'Management'], ['FIN', 'Finance & Accounts'], ['HR', 'Human Resources'], ['SALES', 'Sales & Marketing'],
    ['PURCH', 'Purchasing'], ['LOG', 'Logistics'], ['WH', 'Warehouse'], ['PROD', 'Production'], ['IT', 'Information Technology'],
  ].map(([cc_code, cc_name]) => ({ cc_code, cc_name })),

  // The twelve months of the year the ERP is set up in
  fiscal_periods: fiscalYear(new Date().getFullYear()),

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
