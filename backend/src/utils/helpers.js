const { pool } = require('../config/database');

// Supports two calling patterns:
//   generateDocNumber(conn, 'PR')  — uses the caller's existing transaction connection
//   generateDocNumber('PR')        — creates its own connection + transaction
const generateDocNumber = async (connOrDocType, docType) => {
  const ownConn = typeof connOrDocType === 'string';
  const type = ownConn ? connOrDocType : docType;
  let conn;
  if (ownConn) {
    conn = await pool.getConnection();
    await conn.beginTransaction();
  } else {
    conn = connOrDocType;
  }
  try {
    const [rows] = await conn.query(
      'SELECT * FROM document_sequences WHERE doc_type = ? FOR UPDATE',
      [type]
    );
    if (!rows.length) {
      if (ownConn) await conn.rollback();
      return `${type}-00001`;
    }
    const seq = rows[0];
    const newNumber = seq.current_number + 1;
    await conn.query(
      'UPDATE document_sequences SET current_number = ? WHERE doc_type = ?',
      [newNumber, type]
    );
    if (ownConn) await conn.commit();
    const padded = String(newNumber).padStart(seq.padding_length, '0');
    return `${seq.prefix}-${padded}`;
  } catch (err) {
    if (ownConn) await conn.rollback();
    throw err;
  } finally {
    if (ownConn) conn.release();
  }
};

// Supports two calling styles:
//   Style 1 (Phase 1-2 controllers): successResponse(res, data, message, statusCode)
//   Style 2 (Phase 3-10 controllers): res.json(successResponse(dataObj, optionalMessage))
//
// Style 2 response shapes:
//   List:   successResponse({ data: rows, pagination: {...} })
//           → { success:true, data: rows, pagination: {...} }   (spread, so data.data = rows)
//   Create: successResponse({ id:1, doc_no:'PR-001' }, 'created')
//           → { success:true, message:'created', data:{id,doc_no} }  (nested, so data.data = obj)
//   Detail: successResponse({ ...row, contacts, docs })
//           → { success:true, data: { ...row, contacts, docs } }     (nested, so data.data = obj)
const successResponse = (resOrData, data, message = 'Success', statusCode = 200) => {
  if (resOrData && typeof resOrData.status === 'function') {
    // Style 1 — res is Express response object
    return resOrData.status(statusCode).json({ success: true, message, data });
  }
  const msgStr = typeof data === 'string' ? data : 'Success';
  if (resOrData && typeof resOrData === 'object' && !Array.isArray(resOrData)) {
    // If the payload is a list wrapper { data: rows[], pagination:{} } — spread to avoid double-nesting
    if (Array.isArray(resOrData.data)) {
      return { success: true, message: msgStr, ...resOrData };
    }
    // Single record or create result — nest under data key
    return { success: true, message: msgStr, data: resOrData };
  }
  return { success: true, message: msgStr, data: resOrData };
};

const errorResponse = (resOrMessage, message = 'An error occurred', statusCode = 500, errors = null) => {
  if (resOrMessage && typeof resOrMessage.status === 'function') {
    // Style 1 — resOrMessage is Express response object
    const response = { success: false, message };
    if (errors) response.errors = errors;
    return resOrMessage.status(statusCode).json(response);
  }
  // Style 2 — resOrMessage is the error message string
  return { success: false, message: resOrMessage || 'An error occurred' };
};

const paginationMeta = (total, page, limit) => ({
  total,
  page: parseInt(page),
  limit: parseInt(limit),
  totalPages: Math.ceil(total / limit),
});

const buildSearchQuery = (fields, searchTerm) => {
  if (!searchTerm) return '';
  const conditions = fields.map(f => `${f} LIKE ?`).join(' OR ');
  return `(${conditions})`;
};

const buildSearchParams = (fields, searchTerm) => {
  if (!searchTerm) return [];
  return fields.map(() => `%${searchTerm}%`);
};

module.exports = {
  generateDocNumber,
  successResponse,
  errorResponse,
  paginationMeta,
  buildSearchQuery,
  buildSearchParams,
};
