import mongoose from 'mongoose';

/**
 * Tracks company-wide employee / site-worker advance payouts and recoveries.
 * Cash-basis P&L integration:
 *  - ADVANCE_GIVEN creates a linked SalaryPayment + Expense immediately (deducting P&L & Cash/UPI).
 *  - ADVANCE_RECOVERED reduces pending balance when deducted from a Daily Wage or Monthly Salary.
 *  - DIRECT_REPAYMENT reduces pending balance when returned in cash/UPI and restores P&L / Cash Book.
 */
const employeeAdvanceSchema = new mongoose.Schema({
  employee: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: false,
    default: null,
    index: true
  },
  employeeName: {
    type: String,
    required: true,
    trim: true,
    index: true
  },
  employeeKey: {
    type: String,
    required: true,
    trim: true,
    index: true
  },
  type: {
    type: String,
    enum: ['ADVANCE_GIVEN', 'ADVANCE_RECOVERED', 'DIRECT_REPAYMENT'],
    required: true,
    default: 'ADVANCE_GIVEN',
    index: true
  },
  amount: {
    type: Number,
    required: true,
    min: 0.01
  },
  date: {
    type: Date,
    required: true,
    default: Date.now,
    index: true
  },
  paymentMode: {
    type: String,
    enum: ['Cash', 'UPI', 'Bank', 'Bank Transfer', 'Cheque', 'Wage Deduction', 'Salary Deduction'],
    default: 'Cash'
  },
  referenceNo: {
    type: String,
    default: '',
    trim: true
  },
  fabricationJobId: {
    type: String,
    default: null,
    index: true
  },
  dailyWageId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null,
    index: true
  },
  linkedSalaryPaymentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SalaryPayment',
    default: null,
    index: true
  },
  linkedExpenseId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Expense',
    default: null,
    index: true
  },
  notes: {
    type: String,
    default: '',
    trim: true
  },
  recordedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  recordedByName: {
    type: String,
    default: ''
  }
}, {
  timestamps: true,
  collection: 'employee_advances'
});

employeeAdvanceSchema.index({ employeeKey: 1, date: -1 });

export default mongoose.model('EmployeeAdvance', employeeAdvanceSchema);
