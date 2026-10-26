const ARCHIVED_PREFIXES = ["sources/", "docs/consolidation/source-variants/"];
const SOURCE_EXTENSION = /\.(?:[cm]?[jt]sx?|vue|svelte)$/;
const TEST_FILE = /(?:^|\/)(?:__tests__\/|[^/]*(?:test|spec)\.[cm]?[jt]sx?$)/;

function packageRoot(specifier) {
  if (specifier.startsWith("@")) return specifier.split("/").slice(0, 2).join("/");
  return specifier.split("/")[0];
}

function stripComments(content) {
  return content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function importedPackages(content) {
  const packages = new Set();
  const source = stripComments(content);
  const patterns = [
    /\b(?:import|export)\s+(?:[^"']*?\s+from\s+)?["']([^"']+)["']/g,
    /\brequire\(\s*["']([^"']+)["']\s*\)/g,
    /\bimport\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (!specifier.startsWith(".") && !specifier.startsWith("/") && !specifier.startsWith("node:")) {
        packages.add(packageRoot(specifier));
      }
    }
  }
  return packages;
}

function commandMentionsPackage(command, name) {
  const candidates = new Set([name, name.split("/").at(-1)]);
  return [...candidates].some(candidate => {
    const escaped = candidate.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[\\s;&|])(?:pnpm\\s+exec\\s+|npx\\s+)?${escaped}(?=$|[\\s;&|:-])`).test(command);
  });
}

function licensesFor(name, versions, licensesByPackage) {
  const licenses = versions.map(version => licensesByPackage.get(`${name}@${version}`) ?? "NOASSERTION");
  return [...new Set(licenses.length ? licenses : ["NOASSERTION"])].sort();
}

export function buildComponentConsumerIndex({ manifest, pnpmPackages, licensesByPackage, files, readText }) {
  const direct = [
    ...Object.entries(manifest.dependencies ?? {}).map(([name, specifier]) => ({ name, specifier, dependencyKind: "RUNTIME" })),
    ...Object.entries(manifest.devDependencies ?? {}).map(([name, specifier]) => ({ name, specifier, dependencyKind: "DEVELOPMENT" })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const directNames = new Set(direct.map(item => item.name));
  const sourceConsumers = new Map(direct.map(item => [item.name, []]));
  const testConsumers = new Map(direct.map(item => [item.name, []]));

  for (const file of files) {
    if (ARCHIVED_PREFIXES.some(prefix => file.startsWith(prefix)) || !SOURCE_EXTENSION.test(file)) continue;
    const content = readText(file);
    if (typeof content !== "string") continue;
    for (const name of importedPackages(content)) {
      if (!directNames.has(name)) continue;
      (TEST_FILE.test(file) ? testConsumers : sourceConsumers).get(name).push(file);
    }
  }

  const scripts = Object.entries(manifest.scripts ?? {}).sort(([a], [b]) => a.localeCompare(b));
  const components = direct.map(item => {
    const versions = [...new Set(pnpmPackages.filter(pkg => pkg.name === item.name).map(pkg => pkg.version))].sort();
    const source = [...new Set(sourceConsumers.get(item.name))].sort();
    const tests = [...new Set(testConsumers.get(item.name))].sort();
    const scriptConsumers = scripts.filter(([, command]) => commandMentionsPackage(command, item.name)).map(([name]) => `package.json#scripts.${name}`);
    const consumerEvidence = [...source, ...scriptConsumers].sort();
    const licenseClaims = licensesFor(item.name, versions, licensesByPackage);
    const purpose = source.length ? "IMPORTED_BY_ACTIVE_SOURCE" : scriptConsumers.length ? "INVOKED_BY_CANONICAL_SCRIPT" : "DECLARED_PURPOSE_NOT_PROVEN";
    return {
      name: item.name,
      dependencyKind: item.dependencyKind,
      declaredSpecifier: item.specifier,
      resolvedVersions: versions,
      licenseClaims,
      location: "package.json",
      purpose,
      customerImpact: item.dependencyKind === "RUNTIME" ? "May affect customer-facing runtime paths; verify through named consumers and acceptance tests." : "May affect build, test, or operations paths; no runtime claim is made.",
      consumerEvidence,
      testEvidence: tests,
      consumerStatus: consumerEvidence.length ? "PROVEN_IN_REPOSITORY" : "UNPROVEN",
      testStatus: tests.length ? "DIRECT_TEST_IMPORT_FOUND" : "NO_DIRECT_TEST_IMPORT_FOUND",
      licenseStatus: licenseClaims.every(value => value !== "NOASSERTION") ? "ASSERTED_FROM_LOCK_EVIDENCE" : "INCOMPLETE_NOASSERTION",
      installedStatus: "NOT_MEASURED_REPOSITORY_ONLY",
      alternativeDisposition: consumerEvidence.length ? "KEEP_EXISTING_NO_REPLACEMENT_GAP_PROVEN" : "REVIEW_BEFORE_RETENTION_OR_REMOVAL",
    };
  });

  const directResolvedKeys = new Set(components.flatMap(component => component.resolvedVersions.map(version => `${component.name}@${version}`)));
  const coverage = {
    directComponents: components.length,
    directRuntimeComponents: components.filter(item => item.dependencyKind === "RUNTIME").length,
    directDevelopmentComponents: components.filter(item => item.dependencyKind === "DEVELOPMENT").length,
    withProvenConsumer: components.filter(item => item.consumerStatus === "PROVEN_IN_REPOSITORY").length,
    withoutProvenConsumer: components.filter(item => item.consumerStatus === "UNPROVEN").length,
    withDirectTestEvidence: components.filter(item => item.testEvidence.length).length,
    withoutDirectTestEvidence: components.filter(item => !item.testEvidence.length).length,
    withAssertedLicense: components.filter(item => item.licenseStatus === "ASSERTED_FROM_LOCK_EVIDENCE").length,
    withoutAssertedLicense: components.filter(item => item.licenseStatus === "INCOMPLETE_NOASSERTION").length,
    transitiveSbomOnly: pnpmPackages.filter(pkg => !directResolvedKeys.has(`${pkg.name}@${pkg.version}`)).length,
  };
  return {
    evidenceBoundary: "Repository declarations and literal consumers only. This is not proof of installation, runtime execution, production use, security, performance, or customer acceptance.",
    components,
    coverage,
  };
}
