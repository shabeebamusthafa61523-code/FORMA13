import mongoose from 'mongoose';

const quotationSubItemSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  quantity: { type: Number, default: 1, min: 0 },
  unit: { type: String, default: 'Nos', trim: true },
  unitPrice: { type: Number, default: 0, min: 0 },
  price: { type: Number, required: true, default: 0, min: 0 },
  notes: { type: String, default: '', trim: true }
}, { _id: true, timestamps: true });

const quotationItemSchema = new mongoose.Schema({
  description: { type: String, required: true, trim: true },
  material: { type: String, default: '', trim: true },
  quantity: { type: Number, required: true, default: 1, min: 0 },
  unit: { 
    type: String, 
    default: 'Nos',
    trim: true
  },
  unitPrice: { type: Number, required: true, default: 0, min: 0 },
  discountType: { type: String, enum: ['fixed', 'percentage'], default: 'fixed' },
  discountValue: { type: Number, default: 0, min: 0 },
  discountAmount: { type: Number, default: 0, min: 0 },
  amount: { type: Number, required: true, default: 0, min: 0 },
  notes: { type: String, default: '', trim: true },
  subItems: [quotationSubItemSchema]
}, { _id: true, timestamps: true });

const dailyWageSchema = new mongoose.Schema({
  date: { type: Date, required: true, default: Date.now },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
  employeeName: { type: String, required: true, trim: true },
  workDescription: { type: String, default: '', trim: true },
  shiftType: { 
    type: String, 
    enum: ['Full Day', 'Half Day', 'Overtime', 'Piece Rate'], 
    default: 'Full Day' 
  },
  dailyRate: { type: Number, required: true, default: 0, min: 0 },
  overtimeHours: { type: Number, default: 0, min: 0 },
  overtimeRate: { type: Number, default: 0, min: 0 },
  totalWage: { type: Number, required: true, default: 0, min: 0 },
  advanceDeducted: { type: Number, default: 0, min: 0 },
  netPayable: { type: Number, default: 0, min: 0 },
  paymentMode: {
    type: String,
    enum: ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Credit/Pay Later'],
    default: 'Cash'
  },
  isCreditWage: { type: Boolean, default: false },
  creditSettlement: {
    isSettled: { type: Boolean, default: false },
    settledDate: { type: Date, default: null },
    settledPaymentMode: { type: String, default: '' },
    settledAmount: { type: Number, default: 0 },
    referenceNo: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true }
  },
  payments: [{
    date: { type: Date, default: Date.now },
    amount: { type: Number, required: true },
    paymentMode: { type: String, default: 'Cash' },
    referenceNo: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now }
  }],
  notes: { type: String, default: '', trim: true }
}, { _id: true, timestamps: true });

const wageCreditSchema = new mongoose.Schema({
  date: { type: Date, required: true, default: Date.now },
  employee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: false },
  employeeName: { type: String, default: 'General / Advance', trim: true },
  amount: { type: Number, required: true, min: 0 },
  notes: { type: String, default: '', trim: true }
}, { _id: true, timestamps: true });


const purchaseExpenseSchema = new mongoose.Schema({
  date: { type: Date, required: true, default: Date.now },
  type: { 
    type: String, 
    enum: ['Purchase', 'Expense'], 
    default: 'Purchase',
    required: true 
  },
  category: { 
    type: String, 
    default: 'Raw Material',
    trim: true
  },
  itemDescription: { type: String, default: '', trim: true },
  vendor: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null },
  vendorName: { type: String, default: '', trim: true },
  billNumber: { type: String, default: '', trim: true },
  quantity: { type: Number, default: 1, min: 0 },
  unit: { 
    type: String, 
    default: 'Nos',
    trim: true
  },
  rate: { type: Number, default: 0, min: 0 },
  amount: { type: Number, required: true, min: 0 },
  paymentMode: { 
    type: String, 
    enum: ['Cash', 'UPI', 'Bank Transfer', 'Cheque', 'Credit/Pay Later'], 
    default: 'Cash' 
  },
  receiptUrl: { type: String, default: '' },
  notes: { type: String, default: '', trim: true },
  isCreditPurchase: { type: Boolean, default: false },
  creditSettlement: {
    isSettled: { type: Boolean, default: false },
    settledDate: { type: Date, default: null },
    settledPaymentMode: { type: String, default: '' },
    settledAmount: { type: Number, default: 0 },
    referenceNo: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    supplierPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplierPayment', default: null }
  },
  payments: [{
    date: { type: Date, default: Date.now },
    amount: { type: Number, required: true },
    paymentMode: { type: String, default: 'Bank Transfer' },
    referenceNo: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    supplierPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplierPayment', default: null },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now }
  }]
}, { _id: true, timestamps: true });

const clientPaymentSchema = new mongoose.Schema({
  date: { type: Date, required: true, default: Date.now },
  amount: { type: Number, required: true, min: 0 },
  paymentMode: { 
    type: String, 
    enum: ['Cash', 'UPI', 'Bank Transfer', 'Cheque'], 
    default: 'Cash' 
  },
  transactionReference: { type: String, default: '', trim: true },
  receivedBy: { type: String, default: '', trim: true },
  notes: { type: String, default: '', trim: true }
}, { _id: true, timestamps: true });

const fabricationJobSchema = new mongoose.Schema({
  jobId: { 
    type: String, 
    unique: true, 
    required: true,
    uppercase: true, 
    trim: true 
  },
  jobTitle: { type: String, default: '', trim: true },
  client: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'Client',
    required: false 
  },
  clientName: { type: String, required: true, trim: true },
  clientPhone: { type: String, required: true, trim: true },
  clientEmail: { type: String, default: '', trim: true },
  siteAddress: { type: String, default: '', trim: true },
  status: { 
    type: String, 
    enum: ['Quotation Stage', 'Confirmed / In Progress', 'On Hold', 'Completed', 'Cancelled'],
    default: 'Quotation Stage'
  },
  startDate: { type: Date, default: Date.now },
  deliveryDate: { type: Date },
  completedAt: { type: Date, default: null },
  isReadOnly: { type: Boolean, default: false },
  readOnlyAt: { type: Date, default: null },
  autoLockExempt: { type: Boolean, default: false },

  // Line items
  quotationItems: [quotationItemSchema],
  dailyWages: [dailyWageSchema],
  wageCredits: [wageCreditSchema],
  purchasesAndExpenses: [purchaseExpenseSchema],
  clientPayments: [clientPaymentSchema],

  // Quotation overall discount
  quotationDiscount: {
    type: { type: String, enum: ['fixed', 'percentage'], default: 'fixed' },
    value: { type: Number, default: 0, min: 0 },
    amount: { type: Number, default: 0, min: 0 }
  },

  // Auto-calculated Financial Totals
  financials: {
    grossQuotation: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    totalQuotation: { type: Number, default: 0 },
    grossPurchases: { type: Number, default: 0 },
    totalPurchaseCredit: { type: Number, default: 0 },
    totalSettledCredit: { type: Number, default: 0 },
    totalPurchases: { type: Number, default: 0 },
    grossWages: { type: Number, default: 0 },
    totalWageCredit: { type: Number, default: 0 },
    totalWagePendingCredit: { type: Number, default: 0 },
    totalWages: { type: Number, default: 0 },
    totalExpenses: { type: Number, default: 0 },
    totalDirectCost: { type: Number, default: 0 },
    totalAmountReceived: { type: Number, default: 0 },
    balanceDue: { type: Number, default: 0 },
    netProfit: { type: Number, default: 0 }
  },

  notes: { type: String, default: '', trim: true },
  // Custom or selected terms & conditions snapshot for this specific job invoice
  terms: [{
    text: { type: String, trim: true },
    enabled: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    isDefault: { type: Boolean, default: false }
  }],
  // Master fabrication materials catalog
  materials: [{
    name: { type: String, trim: true },
    description: { type: String, default: '' },
    density: { type: Number, default: 0 },
    order: { type: Number, default: 0 },
    isDefault: { type: Boolean, default: false }
  }],
  // Master fabrication work scope templates
  workScopes: [{
    title: { type: String, trim: true },
    defaultUnit: { type: String, default: 'Nos' },
    category: { type: String, default: 'General' },
    order: { type: Number, default: 0 },
    isDefault: { type: Boolean, default: false }
  }],
  // Master fabrication item presets
  itemPresets: [{
    description: { type: String, trim: true },
    category: { type: String, default: 'Raw Material' },
    defaultUnit: { type: String, default: 'Nos' },
    order: { type: Number, default: 0 },
    isDefault: { type: Boolean, default: false }
  }],
  // Master fabrication quotation units catalog
  units: [{
    name: { type: String, trim: true },
    order: { type: Number, default: 0 },
    isDefault: { type: Boolean, default: false }
  }],
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

// Helper function to recalculate financial totals
fabricationJobSchema.methods.recalculateFinancials = function () {
  // Parent item amount automatically updates by adding the sum of its sub-items to the base item price
  (this.quotationItems || []).forEach(item => {
    const qty = Number(item.quantity) || 1;
    const price = Number(item.unitPrice) || 0;
    const gross = qty * price;
    const dType = item.discountType || 'fixed';
    const dVal = Number(item.discountValue) || 0;
    const dAmt = dType === 'percentage' ? (gross * dVal) / 100 : dVal;
    const baseAmount = Math.max(0, gross - dAmt);

    const subTotal = (item.subItems || []).reduce((acc, s) => acc + (Number(s.price) || 0), 0);
    item.amount = Math.round((baseAmount + subTotal) * 100) / 100;
  });

  const grossQuotation = (this.quotationItems || []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  
  let overallDiscountAmount = 0;
  if (this.quotationDiscount) {
    const discType = this.quotationDiscount.type || 'fixed';
    const discVal = Number(this.quotationDiscount.value) || 0;
    if (discType === 'percentage') {
      overallDiscountAmount = (grossQuotation * discVal) / 100;
    } else {
      overallDiscountAmount = discVal;
    }
    overallDiscountAmount = Math.min(grossQuotation, Math.max(0, overallDiscountAmount));
    this.quotationDiscount.amount = Math.round(overallDiscountAmount * 100) / 100;
  }

  const totalQuotation = Math.max(0, grossQuotation - overallDiscountAmount);

  let grossWages = 0;
  let totalWagePendingCredit = 0;
  (this.dailyWages || []).forEach(item => {
    const wGross = Number(item.totalWage) || 0;
    const wAdv = Math.min(wGross, Math.max(0, Number(item.advanceDeducted) || 0));
    const wNet = Math.max(0, Math.round((wGross - wAdv) * 100) / 100);
    grossWages += wGross;

    const isWageCredit = /credit/i.test(item.paymentMode || '') || Boolean(item.isCreditWage);
    if (isWageCredit) {
      const wPaid = (item.payments && item.payments.length > 0)
        ? item.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
        : Number(item.creditSettlement?.settledAmount || 0);
      const isSettled = Boolean(item.creditSettlement && item.creditSettlement.isSettled);
      const remDue = isSettled ? 0 : Math.max(0, Math.round((wNet - wPaid) * 100) / 100);
      totalWagePendingCredit += remDue;
    }
  });
  const totalWageCredit = (this.wageCredits || []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const totalWages = Math.max(0, grossWages - totalWageCredit - totalWagePendingCredit);

    let grossPurchases = 0;
  let totalPurchaseCredit = 0;
  let totalSettledCredit = 0;
  let totalExpenses = 0;
  (this.purchasesAndExpenses || []).forEach(item => {
    const amt = Number(item.amount) || 0;
    if (item.type === 'Purchase') {
      grossPurchases += amt;
      const isCredit = /credit/i.test(item.paymentMode || '') || item.isCreditPurchase;
      const totalPaid = (item.payments && item.payments.length > 0)
        ? item.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0)
        : Number(item.creditSettlement?.settledAmount || 0);
      const isSettled = Boolean(item.creditSettlement && item.creditSettlement.isSettled);

      if (isCredit) {
        const remainingDue = isSettled ? 0 : Math.max(0, amt - totalPaid);
        totalPurchaseCredit += remainingDue;
        totalSettledCredit += (amt - remainingDue);
      } else {
        totalSettledCredit += amt;
      }
    } else {
      totalExpenses += amt;
    }
  });

  const totalPurchases = Math.max(0, grossPurchases - totalPurchaseCredit);

  const totalDirectCost = totalPurchases + totalWages + totalExpenses;
  const totalAmountReceived = (this.clientPayments || []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const balanceDue = Math.max(0, totalQuotation - totalAmountReceived);
  const netProfit = totalAmountReceived - totalDirectCost;

  this.financials = {
    grossQuotation: Math.round(grossQuotation * 100) / 100,
    discountAmount: Math.round(overallDiscountAmount * 100) / 100,
    totalQuotation: Math.round(totalQuotation * 100) / 100,
    grossPurchases: Math.round(grossPurchases * 100) / 100,
    totalPurchaseCredit: Math.round(totalPurchaseCredit * 100) / 100,
    totalSettledCredit: Math.round(totalSettledCredit * 100) / 100,
    totalPurchases: Math.round(totalPurchases * 100) / 100,
    grossWages: Math.round(grossWages * 100) / 100,
    totalWageCredit: Math.round(totalWageCredit * 100) / 100,
    totalWagePendingCredit: Math.round(totalWagePendingCredit * 100) / 100,
    totalWages: Math.round(totalWages * 100) / 100,
    totalExpenses: Math.round(totalExpenses * 100) / 100,
    totalDirectCost: Math.round(totalDirectCost * 100) / 100,
    totalAmountReceived: Math.round(totalAmountReceived * 100) / 100,
    balanceDue: Math.round(balanceDue * 100) / 100,
    netProfit: Math.round(netProfit * 100) / 100
  };

  return this.financials;
};

// Pre-save hook to ensure financials are always up-to-date
fabricationJobSchema.pre('save', function () {
  this.recalculateFinancials();
  if (this.status === 'Completed' && !this.completedAt) {
    this.completedAt = this.deliveryDate || new Date();
  }
});

fabricationJobSchema.index({ startDate: -1 });
fabricationJobSchema.index({ createdAt: -1 });
fabricationJobSchema.index({ startDate: -1, createdAt: -1 });
fabricationJobSchema.index({ status: 1, startDate: -1, createdAt: -1 });
fabricationJobSchema.index({ isReadOnly: 1, startDate: -1, createdAt: -1 });
const FabricationJob = mongoose.model('FabricationJob', fabricationJobSchema);

export default FabricationJob;
