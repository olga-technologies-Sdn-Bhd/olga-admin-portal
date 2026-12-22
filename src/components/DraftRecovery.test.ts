import { describe, expect, it } from 'vitest';
import { mergeDraft, isVersionConflict } from './DraftRecovery';
import { ApiError } from '../api/client';

describe('recovering unsaved edits', () => {
  it('keeps my edit while adopting a different field changed on the server', () => {
    expect(mergeDraft({ name: 'Old', city: 'KL' }, { name: 'My edit', city: 'KL' }, { name: 'Old', city: 'Penang' }))
      .toEqual({ merged: { name: 'My edit', city: 'Penang' }, conflicts: [] });
  });
  it('requires a choice when both people edited the same field', () => {
    expect(mergeDraft({ name: 'Old' }, { name: 'Mine' }, { name: 'Theirs' }).conflicts).toEqual(['name']);
  });
  it('does not mistake a business-rule rejection for a version conflict', () => {
    expect(isVersionConflict(new ApiError(409, 'VENUE_IN_USE', null))).toBe(false);
    expect(isVersionConflict(new ApiError(409, 'RESOURCE_VERSION_CONFLICT', null))).toBe(true);
  });
});
