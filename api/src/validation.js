const MAX_REQUEST_BYTES = 64 * 1024;

const DANGEROUS_TEXT =
  /(<\s*script\b|<\/?\s*(iframe|object|embed)\b|javascript\s*:|data\s*:\s*text\/html|on\w+\s*=|(?:<\?php)|(?:\beval\s*\(|new\s+Function\s*\(|<%)/i;

const SQL_INJECTION =
  /(?:\bunion\s+(?:all\s+)?select\b|(?:;\s*)(?:drop|alter|truncate|delete|insert|update)\b|--(?:\s|$)|\/\*|\b(?:or|and)\s+\d+\s*=\s*\d+)/i;

function text(value, field, maxLength, { required = false } = {}) {
  const fail = (message) => {
    const err = new Error(message);
    err.statusCode = 400;
    throw err;
  };
  const cleaned = String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (required && !cleaned) fail(`${field} is required.`);
  if (cleaned.length > maxLength) fail(`${field} must be ${maxLength} characters or fewer.`);
  if (DANGEROUS_TEXT.test(cleaned) || SQL_INJECTION.test(cleaned)) {
    fail(`${field} contains content that is not allowed.`);
  }
  return cleaned;
}

function optionalText(value, field, maxLength) {
  return text(value, field, maxLength);
}

function array(value, field, maxItems) {
  if (!Array.isArray(value)) return [];
  if (value.length > maxItems) {
    const err = new Error(`${field} contains too many items.`);
    err.statusCode = 400;
    throw err;
  }
  return value;
}

function finiteNumber(value, field, { min = 0, max = 10000, integer = false } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max || (integer && !Number.isInteger(number))) {
    const err = new Error(`${field} must be ${integer ? "a whole number" : "a number"} between ${min} and ${max}.`);
    err.statusCode = 400;
    throw err;
  }
  return number;
}

module.exports = { MAX_REQUEST_BYTES, text, optionalText, array, finiteNumber };
