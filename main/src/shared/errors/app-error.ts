/**
 * Custom application error classes.
 * All errors extend AppError for consistent error handling and HTTP status code mapping.
 */

/**
 * Base application error class.
 * All custom errors extend this for consistent error handling.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly context?: Record<string, unknown> | undefined;

  constructor(
    message: string,
    statusCode: number = 500,
    isOperational: boolean = true,
    context?: Record<string, unknown>
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.isOperational = isOperational;
    this.context = context;

    // Maintains proper stack trace for where error was thrown (V8 only)
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * 400 Bad Request - Invalid input or malformed request
 */
export class BadRequestError extends AppError {
  constructor(message: string = 'Bad request', context?: Record<string, unknown>) {
    super(message, 400, true, context);
  }
}

/**
 * 401 Unauthorized - Authentication required or failed
 */
export class UnauthorizedError extends AppError {
  constructor(message: string = 'Unauthorized', context?: Record<string, unknown>) {
    super(message, 401, true, context);
  }
}

/**
 * 403 Forbidden - Authenticated but lacking permissions
 */
export class ForbiddenError extends AppError {
  constructor(message: string = 'Forbidden', context?: Record<string, unknown>) {
    super(message, 403, true, context);
  }
}

/**
 * 404 Not Found - Resource does not exist
 */
export class NotFoundError extends AppError {
  constructor(message: string = 'Resource not found', context?: Record<string, unknown>) {
    super(message, 404, true, context);
  }
}

/**
 * 409 Conflict - Resource already exists or state conflict
 */
export class ConflictError extends AppError {
  constructor(message: string = 'Resource conflict', context?: Record<string, unknown>) {
    super(message, 409, true, context);
  }
}

/**
 * 422 Unprocessable Entity - Valid syntax but semantic errors
 */
export class ValidationError extends AppError {
  constructor(message: string = 'Validation failed', context?: Record<string, unknown>) {
    super(message, 422, true, context);
  }
}

/**
 * 423 Locked - Resource is locked (e.g., strategy during market hours)
 */
export class ResourceLockedError extends AppError {
  constructor(message: string = 'Resource is locked', context?: Record<string, unknown>) {
    super(message, 423, true, context);
  }
}

/**
 * 429 Too Many Requests - Rate limit exceeded
 */
export class RateLimitError extends AppError {
  public readonly retryAfter: number;

  constructor(message: string = 'Too many requests', retryAfter: number = 60, context?: Record<string, unknown>) {
    super(message, 429, true, { ...context, retryAfter });
    this.retryAfter = retryAfter;
  }
}

/**
 * 500 Internal Server Error - Unexpected server error
 */
export class InternalServerError extends AppError {
  constructor(message: string = 'Internal server error', context?: Record<string, unknown>) {
    super(message, 500, true, context);
  }
}

/**
 * 503 Service Unavailable - External dependency failure
 */
export class ServiceUnavailableError extends AppError {
  constructor(message: string = 'Service temporarily unavailable', context?: Record<string, unknown>) {
    super(message, 503, true, context);
  }
}

/**
 * Domain-specific error for broker integration failures
 */
export class BrokerError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(`Broker error: ${message}`, 502, true, context);
  }
}

/**
 * Domain-specific error for strategy parsing failures
 */
export class StrategyParseError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(`Strategy parse error: ${message}`, 422, true, context);
  }
}

/**
 * Domain-specific error for guardian check failures (system failure, not rule violation)
 */
export class GuardianSystemError extends AppError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(`Guardian system error: ${message}`, 500, true, context);
  }
}

/**
 * 402 Payment Required - Plan limit exceeded
 */
export class PlanLimitError extends AppError {
  constructor(message: string = 'Plan limit exceeded. Upgrade your plan to continue.', context?: Record<string, unknown>) {
    super(message, 402, true, context);
  }
}

/**
 * Check if an error is operational (expected) vs programmer error.
 * Operational errors are safe to expose to the client.
 */
export const isOperationalError = (error: unknown): boolean => {
  if (error instanceof AppError) {
    return error.isOperational;
  }
  return false;
};
