// Visa tracking: the steps of bringing a new employee to the UAE on the
// company's visa, in the order of the HR tracking sheet.
//   key    column prefix in the ERP Visa Tracking list (<key>_status, _date…)
//   done   what "done" is called for this step
//   amount the step has a cost (AED)
//   ref    the step has a reference number (permit no., policy no., …)
// Each step's status is one of STEP_STATUS. "N/A" is for steps that do not
// apply (for example the cancellation document when the person is not
// transferring from another UAE employer).

export const VISA_STEPS = [
  { key: 'cancel_doc', label: 'Cancellation Document', done: 'Received', hint: 'Cancellation from the previous UAE employer (transfers only)' },
  { key: 'jizoku_offer', label: 'JIZOKU Offer', done: 'Signed' },
  { key: 'mohre_offer', label: 'MOHRE Offer', done: 'Signed', ref: 'Transaction no.' },
  { key: 'labour_fee', label: 'Labour Fee', done: 'Paid', amount: true },
  { key: 'entry_permit', label: 'Entry Permit', done: 'Issued', amount: true, ref: 'Permit no.', hint: 'Valid 60 days from issue: the person must enter the UAE before it expires' },
  { key: 'workman_comp', label: 'Workman Compensation', done: 'Insured', amount: true },
  { key: 'air_ticket', label: 'Air Ticket', done: 'Booked', amount: true },
  { key: 'entry', label: 'Entry Date', done: 'Entered UAE', hint: 'The date the person arrived in the UAE' },
  { key: 'welcome_kit', label: 'Welcome Kit', done: 'Given' },
  { key: 'advance', label: 'Advance', done: 'Paid', amount: true },
  { key: 'medical', label: 'Medical', done: 'Fit', amount: true },
  { key: 'mohre_training', label: 'MOHRE Training', done: 'Done' },
  { key: 'iloe', label: 'ILOE', done: 'Subscribed', amount: true, hint: 'Involuntary Loss of Employment insurance' },
  { key: 'eid_biometric', label: 'EID Biometric', done: 'Done' },
  { key: 'contract_sub', label: 'Contract Submission', done: 'Submitted' },
  { key: 'eid_status', label: 'EID Status', done: 'Received', ref: 'EID no.', hint: 'In progress = applied / printing; Received = card collected' },
  { key: 'safety_induction', label: 'Safety Induction-JIZOKU', done: 'Done' },
  { key: 'medical_ins', label: 'Medical Insurance', done: 'Active', amount: true, ref: 'Policy no.' },
];

export const STEP_BY_KEY = new Map(VISA_STEPS.map((s) => [s.key, s]));
export const STEP_STATUS = ['pending', 'in_progress', 'done', 'na'];
export const VISA_STATUS = ['in_progress', 'on_hold', 'completed', 'cancelled'];
export const ENTRY_PERMIT_DAYS = 60;

// Columns of the ERP Visa Tracking list, for schema.js
export function stepColumns() {
  const cols = {};
  for (const s of VISA_STEPS) {
    cols[`${s.key}_status`] = 't';
    cols[`${s.key}_date`] = 'd';
    if (s.amount) cols[`${s.key}_amount`] = 'num';
    if (s.ref) cols[`${s.key}_ref`] = 't';
  }
  return cols;
}
