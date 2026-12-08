import mongoose from 'mongoose';

const vendorSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true
  },
  phone: {
    type: String,
    default: '',
    trim: true
  },
  email: {
    type: String,
    default: '',
    trim: true
  },
  gstin: {
    type: String,
    default: '',
    trim: true
  },
  address: {
    type: String,
    default: '',
    trim: true
  },
  notes: {
    type: String,
    default: '',
    trim: true
  },
  openingBalance: {
    type: Number,
    default: 0
  },
  openingBalancePayments: [{
    date: { type: Date, default: Date.now },
    amount: { type: Number, required: true, min: 0 },
    paymentMode: { type: String, default: 'Bank Transfer', trim: true },
    referenceNo: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    supplierPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplierPayment', default: null },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now }
  }],
  creditLimit: {
    type: Number,
    default: 0
  },
  paymentTermsDays: {
    type: Number,
    default: 30
  },
  isActive: {
    type: Boolean,
    default: true
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  }
}, {
  timestamps: true,
  collection: 'vendors'
});

const Vendor = mongoose.model('Vendor', vendorSchema);
export default Vendor;
