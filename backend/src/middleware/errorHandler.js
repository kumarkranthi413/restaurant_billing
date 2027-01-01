/**
 * Wraps async Express handlers so rejected promises forward cleanly to error middleware.
 */
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

class HttpError extends Error {
  constructor(status, message, details = undefined) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

function errorHandler(err, req, res, _next) {
  // Postgres error code mapping for clean client messages
  if (err && err.code) {
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'A record with this unique value already exists.',
        detail: process.env.NODE_ENV === 'production' ? undefined : err.detail,
      });
    }
    if (err.code === '23503') {
      return res.status(400).json({
        error: 'Referenced record does not exist or is still in use.',
        detail: process.env.NODE_ENV === 'production' ? undefined : err.detail,
      });
    }
    if (err.code === '23514' || err.code === '22P02') {
      return res.status(400).json({
        error: 'Invalid data format or constraint violation.',
        detail: process.env.NODE_ENV === 'production' ? undefined : err.message,
      });
    }
  }

  const status = err.status || err.statusCode || 500;
  if (status >= 500) {
    console.error('Server error:', err);
  }

  res.status(status).json({
    error: status >= 500 && process.env.NODE_ENV === 'production'
      ? 'Internal server error.'
      : err.message || 'Internal server error.',
    ...(err.details ? { details: err.details } : {}),
  });
}

module.exports = {
  asyncHandler,
  HttpError,
  notFoundHandler,
  errorHandler,
};
