/**
 * Domain errors for the cleaning pipeline.
 *
 * All errors thrown by the data-foundation layer extend `CleaningError` so the
 * CLI handler can catch one type and exit non-zero. Messages must be specific —
 * always include the offending path or value.
 */

export class CleaningError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CleaningError';
  }
}

/** Thrown when an output path would land inside the raw (source-of-truth) dir. */
export class RawPathViolationError extends CleaningError {
  constructor(message: string) {
    super(message);
    this.name = 'RawPathViolationError';
  }
}

/** Thrown when a required raw source CSV is not present. */
export class MissingSourceFileError extends CleaningError {
  constructor(message: string) {
    super(message);
    this.name = 'MissingSourceFileError';
  }
}
