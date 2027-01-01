const { HttpError } = require('../middleware/errorHandler');

function requireFields(obj, fields) {
  const missing = fields.filter((f) => obj[f] === undefined || obj[f] === null || String(obj[f]).trim() === '');
  if (missing.length) {
    throw new HttpError(400, `Missing required field(s): ${missing.join(', ')}`);
  }
}

function toPositiveInt(value, fieldName = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) {
    throw new HttpError(400, `Invalid ${fieldName}. Must be a positive integer.`);
  }
  return n;
}

function toNonNegativeNumber(value, fieldName = 'value') {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    throw new HttpError(400, `Invalid ${fieldName}. Must be a non-negative number.`);
  }
  return n;
}

function toPositiveNumber(value, fieldName = 'value') {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) {
    throw new HttpError(400, `Invalid ${fieldName}. Must be greater than zero.`);
  }
  return n;
}

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

module.exports = {
  requireFields,
  toPositiveInt,
  toNonNegativeNumber,
  toPositiveNumber,
  isValidEmail,
};
