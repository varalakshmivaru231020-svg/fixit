/** API errors. Serialised as `{ code, message, details? }` (ApiError in the contract). */
export class ApiFailure extends Error {
  constructor(public status: number, public code: string, message: string, public details?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiFailure';
  }
}

export function fail(status: number, code: string, message: string, details?: Record<string, string[]>): never {
  throw new ApiFailure(status, code, message, details);
}
// Function declarations (not arrow consts) so TypeScript narrows after a call: `if (!x) notFound('X'); x.id`.
export function notFound(what: string): never { return fail(404, 'NOT_FOUND', `${what} not found`); }
export function unauthorized(message = 'Authentication required'): never { return fail(401, 'UNAUTHORIZED', message); }
export function forbidden(message = 'You do not have permission to perform this action'): never { return fail(403, 'FORBIDDEN', message); }
export function validation(message: string, details?: Record<string, string[]>): never { return fail(422, 'VALIDATION_ERROR', message, details); }
export function conflict(code: string, message: string, details?: Record<string, string[]>): never { return fail(409, code, message, details); }
