import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema({
  date: {
    type: Date,
    required: true,
    default: Date.now
  },
  category: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ExpenseCategory',
    required: false
  },
  categoryName: {
    type: String,
    required: true
  },
  isPurchase: {
    type: Boolean,
    default: false
  },
  amount: {
    type: Number,
    required: true,
    min: 0
  },
  paymentMode: {
    type: String,
    enum: ['Cash', 'Bank', 'UPI', 'Bank Transfer', 'Cheque', 'Credit/Pay Later'],
    default: 'Cash',
    required: true
  },
  syncSource: {
    module: { type: String, enum: ['Manual', 'Fabrication', 'Academy', 'General', 'EmployeeAdvance'], default: 'Manual' },
    fabricationJobId: { type: String, default: null, index: true },
    fabricationItemId: { type: mongoose.Schema.Types.ObjectId, default: null, index: true },
    isAutoSynced: { type: Boolean, default: false }
  },
  paidTo: {
    type: String,
    required: false,
    default: '',
    trim: true
  },
  description: {
    type: String,
    default: ''
  },
  attachment: {
    type: String,
    default: ''
  },
  addedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  addedByName: {
    type: String,
    default: ''
  },
  type: {
    type: String,
    enum: ['Expense', 'Salary', 'Purchase'],
    default: 'Expense'
  },
  taxOption: {
    type: String,
    default: 'No GST'
  },
  gstCategory: {
    type: String,
    enum: ['CGST_SGST', 'IGST', 'UTGST', 'EXEMPT', 'NONE'],
    default: 'NONE'
  },
  gstRate: {
    type: Number,
    default: 0
  },
  gstAmount: {
    type: Number,
    default: 0
  },
  cgstAmount: {
    type: Number,
    default: 0
  },
  sgstAmount: {
    type: Number,
    default: 0
  },
  igstAmount: {
    type: Number,
    default: 0
  },
  totalAmount: {
    type: Number,
    default: 0
  },
  salaryPaymentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SalaryPayment'
  },
  status: {
    type: String,
    enum: ['APPROVED', 'PENDING', 'REJECTED', 'COMPLETED'],
    default: 'PENDING'
  },
  creditSettledAmount: {
    type: Number,
    default: null
  },
  creditSettlementBreakdown: {
    cashAmount: { type: Number, default: 0 },
    bankAmount: { type: Number, default: 0 }
  },
  creditPayments: [{
    date: { type: Date, default: Date.now },
    amount: { type: Number, required: true, min: 0 },
    paymentMode: { type: String, default: 'Bank Transfer', trim: true },
    referenceNo: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    supplierPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplierPayment', default: null },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now }
  }],
  actionBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  actionByName: {
    type: String,
    default: ''
  },
  actionAt: {
    type: Date
  },
  rejectionReason: {
    type: String,
    default: ''
  }
}, {
  timestamps: true,
  collection: 'expenses'
});

expenseSchema.index({ date: -1 });
expenseSchema.index({ category: 1 });
expenseSchema.index({ type: 1 });

const Expense = mongoose.model('Expense', expenseSchema);
export default Expense;
