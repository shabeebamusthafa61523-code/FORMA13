import axios from 'axios';

const getBaseUrl = () => {
  let envUrl = import.meta.env?.VITE_API_URL || import.meta.env?.REACT_APP_API_URL || '/api';
  envUrl = envUrl.replace(/\/+$/, '');
  
  if (envUrl.endsWith('/v1')) {
    return `${envUrl}/accounts`;
  }
  return `${envUrl}/v1/accounts`;
};

const getFallbackUrl = () => {
  let envUrl = import.meta.env?.VITE_API_URL || import.meta.env?.REACT_APP_API_URL || '/api';
  envUrl = envUrl.replace(/\/+$/, '');
  return `${envUrl}/accounts`;
};

const getAuthHeaders = (isMultipart = false) => {
  let token = localStorage.getItem('token') || '';
  token = token.replace(/^"(.*)"$/, '$1').trim();
  if (token.startsWith('Bearer ')) {
    token = token.slice(7).trim();
  }
  const headers = {
    'Authorization': `Bearer ${token}`
  };
  if (!isMultipart) {
    headers['Content-Type'] = 'application/json';
  }
  return { headers };
};

// Helper for resilient GET request trying primary then fallback path if 404 occurs
const safeGet = async (endpoint, params = {}) => {
  const headersObj = getAuthHeaders();
  try {
    const primaryUrl = `${getBaseUrl()}${endpoint}`;
    return await axios.get(primaryUrl, { ...headersObj, params });
  } catch (err) {
    if (err.response && err.response.status === 404) {
      const fallbackUrl = `${getFallbackUrl()}${endpoint}`;
      return await axios.get(fallbackUrl, { ...headersObj, params });
    }
    throw err;
  }
};

// Helper for resilient POST request
const safePost = async (endpoint, data, isMultipart = false) => {
  const headersObj = getAuthHeaders(isMultipart);
  try {
    const primaryUrl = `${getBaseUrl()}${endpoint}`;
    return await axios.post(primaryUrl, data, headersObj);
  } catch (err) {
    if (err.response && err.response.status === 404) {
      const fallbackUrl = `${getFallbackUrl()}${endpoint}`;
      return await axios.post(fallbackUrl, data, headersObj);
    }
    throw err;
  }
};

// Helper for resilient PUT request
const safePut = async (endpoint, data, isMultipart = false) => {
  const headersObj = getAuthHeaders(isMultipart);
  try {
    const primaryUrl = `${getBaseUrl()}${endpoint}`;
    return await axios.put(primaryUrl, data, headersObj);
  } catch (err) {
    if (err.response && err.response.status === 404) {
      const fallbackUrl = `${getFallbackUrl()}${endpoint}`;
      return await axios.put(fallbackUrl, data, headersObj);
    }
    throw err;
  }
};

// Helper for resilient DELETE request
const safeDelete = async (endpoint) => {
  const headersObj = getAuthHeaders();
  try {
    const primaryUrl = `${getBaseUrl()}${endpoint}`;
    return await axios.delete(primaryUrl, headersObj);
  } catch (err) {
    if (err.response && err.response.status === 404) {
      const fallbackUrl = `${getFallbackUrl()}${endpoint}`;
      return await axios.delete(fallbackUrl, headersObj);
    }
    throw err;
  }
};

// ── Categories Service ──
export const getExpenseCategories = async () => {
  const response = await safeGet('/categories');
  return response.data;
};

export const createExpenseCategory = async (data) => {
  const response = await safePost('/categories', data);
  return response.data;
};

export const updateExpenseCategory = async (id, data) => {
  const response = await safePut(`/categories/${id}`, data);
  return response.data;
};

export const updateBatchCategoryOpeningBalances = async (balances) => {
  const response = await safePut('/categories/batch/opening-balances', { balances });
  return response.data;
};

export const deleteExpenseCategory = async (id) => {
  const response = await safeDelete(`/categories/${id}`);
  return response.data;
};

// ── Expenses Service ──
export const getExpenses = async (params = {}) => {
  const response = await safeGet('/expenses', params);
  return response.data;
};

export const createExpense = async (formData) => {
  const isMultipart = typeof FormData !== 'undefined' && formData instanceof FormData;
  const response = await safePost('/expenses', formData, isMultipart);
  return response.data;
};

export const updateExpense = async (id, formData) => {
  const isMultipart = typeof FormData !== 'undefined' && formData instanceof FormData;
  const response = await safePut(`/expenses/${id}`, formData, isMultipart);
  return response.data;
};

export const deleteExpense = async (id) => {
  const response = await safeDelete(`/expenses/${id}`);
  return response.data;
};

export const approveOrRejectExpense = async (id, data) => {
  const response = await safePut(`/expenses/${id}/action`, data);
  return response.data;
};

// ── Salary Payments Service ──
export const getSalaryPayments = async (params = {}) => {
  const response = await safeGet('/salary-payments', params);
  return response.data;
};

export const createSalaryPayment = async (data) => {
  const response = await safePost('/salary-payments', data);
  return response.data;
};

export const updateSalaryPayment = async (id, data) => {
  const response = await safePut(`/salary-payments/${id}`, data);
  return response.data;
};

export const approveOrRejectSalaryPayment = async (id, data) => {
  const response = await safePut(`/salary-payments/${id}/action`, data);
  return response.data;
};

export const approveAllSalaryPayments = async () => {
  const response = await safePut('/salary-payments/approve-all', {});
  return response.data;
};

export const deleteSalaryPayment = async (id) => {
  const response = await safeDelete(`/salary-payments/${id}`);
  return response.data;
};

export const sendSalaryPayslipEmail = async (id, data = {}) => {
  const response = await safePost(`/salary-payments/${id}/send-email`, data);
  return response.data;
};

// ── Cash Book Service ──
export const getCashBook = async (params = {}) => {
  const response = await safeGet('/cash-book', params);
  return response.data;
};

// ── Reports Service ──
export const getDailyReport = async (params = {}) => {
  const response = await safeGet('/reports/daily', params);
  return response.data;
};

export const getMonthlyReport = async (params = {}) => {
  const response = await safeGet('/reports/monthly', params);
  return response.data;
};

export const getCategoryWiseReport = async (params = {}) => {
  const response = await safeGet('/reports/category-wise', params);
  return response.data;
};

export const getSalaryReport = async (params = {}) => {
  const response = await safeGet('/reports/salary', params);
  return response.data;
};

export const getTotalReport = async (params = {}) => {
  const response = await safeGet('/reports/total', params);
  return response.data;
};

// ── Opening Balance Service ──
export const getOpeningBalance = async () => {
  const response = await safeGet('/opening-balance');
  return response.data;
};

export const setOpeningBalance = async (data) => {
  const response = await safePost('/opening-balance', data);
  return response.data;
};

// ── Operation Service ──
export const getOperations = async (params = {}) => {
  const response = await safeGet('/operations', params);
  return response.data;
};

export const createOperation = async (data) => {
  const response = await safePost('/operations', data);
  return response.data;
};

export const updateOperation = async (id, data) => {
  const response = await safePut(`/operations/${id}`, data);
  return response.data;
};

export const deleteOperation = async (id) => {
  const response = await safeDelete(`/operations/${id}`);
  return response.data;
};

// ── Payment Settlement Logs Service ──
export const updatePaymentSettlement = async (incomeId, paymentId, data) => {
  const response = await safePut(`/income/${incomeId}/payments/${paymentId}`, data);
  return response.data;
};

export const deletePaymentSettlement = async (incomeId, paymentId) => {
  const response = await safeDelete(`/income/${incomeId}/payments/${paymentId}`);
  return response.data;
};

// ── Vendor Service ──
export const getVendors = async () => {
  const response = await safeGet('/vendors');
  return response.data;
};

export const createVendor = async (data) => {
  const response = await safePost('/vendors', data);
  return response.data;
};

export const updateVendor = async (id, data) => {
  const response = await safePut(`/vendors/${id}`, data);
  return response.data;
};

export const getVendorPurchases = async (id) => {
  const response = await safeGet(`/vendors/${id}/purchases`);
  return response.data;
};

export const deleteVendor = async (id) => {
  const response = await safeDelete(`/vendors/${id}`);
  return response.data;
};


// ── Partner Profit Share & Drawings Service ──
export const getPartnerShareSummary = async () => {
  const response = await safeGet('/partner-share');
  return response.data;
};

export const createPartnerDrawing = async (data) => {
  const response = await safePost('/partner-share/drawings', data);
  return response.data;
};

export const deletePartnerDrawing = async (id) => {
  const response = await safeDelete(`/partner-share/drawings/${id}`);
  return response.data;
};


export const recordSupplierPayment = async (vendorId, data) => {
  const response = await safePost(`/vendors/${vendorId}/payments`, data);
  return response.data;
};

export const getSupplierPayments = async (vendorId) => {
  const response = await safeGet(`/vendors/${vendorId}/payments`);
  return response.data;
};

export const deleteSupplierPayment = async (vendorId, paymentId) => {
  const response = await safeDelete(`/vendors/${vendorId}/payments/${paymentId}`);
  return response.data;
};

export const getSupplierLedger = async (vendorId) => {
  const response = await safeGet(`/vendors/${vendorId}/ledger`);
  return response.data;
};


export const recordSupplierCredit = async (vendorId, data) => {
  const response = await safePost(`/vendors/${vendorId}/credits`, data);
  return response.data;
};

export const deleteSupplierCredit = async (vendorId, creditId) => {
  const response = await safeDelete(`/vendors/${vendorId}/credits/${creditId}`);
  return response.data;
};

export const getMonthlyPnLSummary = async (year) => {
  const params = year ? { year } : {};
  const response = await safeGet('/reports/monthly-pnl-summary', params);
  return response.data;
};

export const getCurrentPnLSummary = async () => {
  const response = await safeGet('/reports/current-pnl');
  return response.data;
};

export const settleSupplierCredit = async (vendorId, data) => {
  const response = await safePost(`/vendors/${vendorId}/settle-credit`, data);
  return response.data;
};

export const revertSupplierCredit = async (vendorId, data) => {
  const response = await safePost(`/vendors/${vendorId}/revert-credit`, data);
  return response.data;
};

export const getAdditionalIncomes = async (params = {}) => {
  const response = await safeGet('/additional-income', params);
  return response.data;
};

export const createAdditionalIncome = async (data) => {
  const response = await safePost('/additional-income', data);
  return response.data;
};

export const updateAdditionalIncome = async (id, data) => {
  const response = await safePut(`/additional-income/${id}`, data);
  return response.data;
};

export const deleteAdditionalIncome = async (id) => {
  const response = await safeDelete(`/additional-income/${id}`);
  return response.data;
};
