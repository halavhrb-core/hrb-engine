import { describe, expect, it } from 'vitest';
import { cycleDateIssue } from './cycleDateIssue';

describe('crop-cycle date validation', () => {
  it('case 1', () => expect(cycleDateIssue(undefined, undefined)).toBe(null));
  it('case 2', () => expect(cycleDateIssue(null, null)).toBe(null));
  it('case 3', () => expect(cycleDateIssue("2026-12-14", undefined)).toBe(null));
  it('case 4', () => expect(cycleDateIssue(undefined, "2026-12-14")).toBe(null));
  it('case 5', () => expect(cycleDateIssue("2026-12-14", "2026-12-14")).toBe(null));
  it('case 6', () => expect(cycleDateIssue("2026-12-14", "2026-12-15")).toBe(null));
  it('case 7', () => expect(cycleDateIssue("2026-12-14", "2026-12-13")).toBe("EXPECTED_HARVEST_BEFORE_PLANTING"));
  it('case 8', () => expect(cycleDateIssue("2026-12-31", "2027-01-01")).toBe(null));
  it('case 9', () => expect(cycleDateIssue("2024-02-29", "2024-03-01")).toBe(null));
  it('case 10', () => expect(cycleDateIssue("2026-02-29", null)).toBe("INVALID_PLANTING_DATE"));
  it('case 11', () => expect(cycleDateIssue(null, "2026-04-31")).toBe("INVALID_HARVEST_DATE"));
  it('case 12', () => expect(cycleDateIssue("2026-1-01", null)).toBe("INVALID_PLANTING_DATE"));
  it('case 13', () => expect(cycleDateIssue(null, "2026-13-01")).toBe("INVALID_HARVEST_DATE"));
  it('case 14', () => expect(cycleDateIssue("0000-01-01", null)).toBe("INVALID_PLANTING_DATE"));
  it('case 15', () => expect(cycleDateIssue("", null)).toBe("INVALID_PLANTING_DATE"));
  it('case 16', () => expect(cycleDateIssue(1, null)).toBe("INVALID_PLANTING_DATE"));
  it('case 17', () => expect(cycleDateIssue("1900-02-29", null)).toBe("INVALID_PLANTING_DATE"));
  it('case 18', () => expect(cycleDateIssue("2000-02-29", null)).toBe(null));
  it('case 19', () => expect(cycleDateIssue("2026-01-00", null)).toBe("INVALID_PLANTING_DATE"));
  it('case 20', () => expect(cycleDateIssue(null, "2026-12-14T00:00:00Z")).toBe("INVALID_HARVEST_DATE"));
});
