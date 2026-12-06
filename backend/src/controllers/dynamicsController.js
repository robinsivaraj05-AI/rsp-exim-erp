const { runFullSync, testConnection, pullCustomers, pullVendors, pullItems, pullPurchaseOrders, pullInvoices } = require('../services/dynamicsService');
const { successResponse, errorResponse } = require('../utils/helpers');

const getStatus = async (req, res) => {
  try {
    const result = await testConnection();
    return successResponse(res, result, result.connected ? 'Connected to Dynamics 365' : 'Not connected');
  } catch (err) {
    return errorResponse(res, err.message, 500);
  }
};

const syncAll = async (req, res) => {
  try {
    const results = await runFullSync();
    return successResponse(res, results, 'Full sync completed');
  } catch (err) {
    return errorResponse(res, err.message, 500);
  }
};

const syncEntity = async (req, res) => {
  const { entity } = req.params;
  try {
    let result;
    if (entity === 'customers')      result = await pullCustomers();
    else if (entity === 'vendors')   result = await pullVendors();
    else if (entity === 'items')     result = await pullItems();
    else if (entity === 'purchase-orders') result = await pullPurchaseOrders();
    else if (entity === 'invoices')  result = await pullInvoices();
    else return errorResponse(res, `Unknown entity: ${entity}`, 400);
    return successResponse(res, result, `${entity} synced successfully`);
  } catch (err) {
    return errorResponse(res, err.message, 500);
  }
};

module.exports = { getStatus, syncAll, syncEntity };
