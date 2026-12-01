import ClientError from './ClientError.js';

/**
 * Error konflik state bisnis (HTTP 409), misalnya shift belum dimulai atau PC tidak aktif.
 */
class ConflictError extends ClientError {
  constructor(message, code = 'CONFLICT', details = {}) {
    super(message, 409, code, details);
    this.name = 'ConflictError';
  }
}

export default ConflictError;
