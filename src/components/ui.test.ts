import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { errorMessage } from './ui';

describe('admin API error messages', () => {
  it.each([
    [401, 'session has expired'],
    [403, 'do not have permission'],
    [409, 'conflicts with the current resource state'],
    [412, 'changed. Refresh'],
  ])('handles HTTP %s distinctly', (status, message) => {
    expect(errorMessage(new ApiError(status, 'ERROR', null))).toContain(message);
  });
});
