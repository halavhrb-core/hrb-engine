const LICENSE_FILE_REFERENCE = /(?:^|\s)(?:SEE\s+LICENSE|REFER\s+TO\s+LICENSE)(?:\s|$)/i;

export function normalizeLicenseClaim(rawLicense) {
  if (typeof rawLicense !== "string" || !rawLicense.trim()) {
    return {
      declared: "NOASSERTION",
      sourceValue: null,
      status: "MISSING_ALTERNATE_LOCK_METADATA",
    };
  }
  const sourceValue = rawLicense.trim();
  if (LICENSE_FILE_REFERENCE.test(sourceValue)) {
    return {
      declared: "NOASSERTION",
      sourceValue,
      status: "LICENSE_FILE_REVIEW_REQUIRED",
    };
  }
  return {
    declared: sourceValue,
    sourceValue,
    status: "LOCK_DECLARATION_PRESENT_UNVERIFIED",
  };
}

export function buildSbomLicenseEvidence(pnpmPackages, licensesByPackage) {
  const exceptions = [];
  let declaredFromAlternateLock = 0;
  for (const item of pnpmPackages) {
    const key = `${item.name}@${item.version}`;
    const claim = normalizeLicenseClaim(licensesByPackage.get(key));
    if (claim.declared === "NOASSERTION") {
      exceptions.push({
        name: item.name,
        version: item.version,
        purl: `pkg:npm/${encodeURIComponent(item.name)}@${item.version}`,
        sourceValue: claim.sourceValue,
        reason: claim.status,
        spdxLicenseDeclared: "NOASSERTION",
      });
    } else {
      declaredFromAlternateLock += 1;
    }
  }
  exceptions.sort((a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`));
  const missingMetadata = exceptions.filter(item => item.reason === "MISSING_ALTERNATE_LOCK_METADATA").length;
  const licenseFileReferences = exceptions.filter(item => item.reason === "LICENSE_FILE_REVIEW_REQUIRED").length;
  return {
    status: exceptions.length === 0 ? "COMPLETE_LOCK_DECLARATIONS_UNVERIFIED" : "INCOMPLETE_REVIEW_REQUIRED",
    source: "Canonical pnpm component set joined to the alternate package-lock license metadata by exact name and version.",
    limitations: [
      "A lock declaration is not legal approval and is not proof that an installed license file matches it.",
      "NOASSERTION is preserved for every missing or file-reference declaration; it is never converted to an approved license.",
      "The alternate package-lock is stale when directDependencyDrift is non-zero, so unmatched exact versions require installed-artifact or upstream verification.",
    ],
    componentCount: pnpmPackages.length,
    declaredFromAlternateLock,
    noAssertionCount: exceptions.length,
    missingAlternateLockMetadataCount: missingMetadata,
    licenseFileReferenceCount: licenseFileReferences,
    exceptions,
  };
}
