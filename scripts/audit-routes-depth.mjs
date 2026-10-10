#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const appPath = path.join(root, "client/src/App.tsx");
const routerPath = path.join(root, "server/routers.ts");
const navRoot = path.join(root, "client/src");

const app = fs.readFileSync(appPath, "utf8");
const routers = fs.readFileSync(routerPath, "utf8");

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", "dist", ".git"].includes(ent.name)) continue;
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, out);
    else if (/\.(ts|tsx)$/.test(ent.name)) out.push(abs);
  }
  return out;
}

const componentToFile = new Map();

for (const match of app.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*lazy\(\(\)\s*=>\s*import\(["']([^"']+)["']\)\)/g)) {
  componentToFile.set(match[1], match[2]);
}
for (const match of app.matchAll(/import\s+([A-Za-z_$][\w$]*)\s+from\s+["']([^"']+)["'];?/g)) {
  if (!componentToFile.has(match[1])) componentToFile.set(match[1], match[2]);
}

function resolveImport(spec) {
  if (!spec) return null;
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(appPath), spec);
  for (const candidate of [base, base + ".tsx", base + ".ts", path.join(base, "index.tsx"), path.join(base, "index.ts")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const routerNamespaces = new Set();
const appRouterStart = routers.indexOf("export const appRouter = router({");
const appRouterText = appRouterStart >= 0 ? routers.slice(appRouterStart) : routers;
for (const line of appRouterText.split("\n")) {
  const match = line.match(/^  ([A-Za-z_$][\w$]*)\s*:/);
  if (match) routerNamespaces.add(match[1]);
}

const clientFiles = walk(navRoot).filter(p => path.resolve(p) !== path.resolve(appPath));
const clientText = clientFiles.map(file => {
  try { return { file, source: fs.readFileSync(file, "utf8") }; }
  catch { return { file, source: "" }; }
});

function normalizeRoutePath(route) {
  const withoutWildcard = route.replace(/\/\*$/, "");
  if (withoutWildcard === "" || withoutWildcard === "/") return "/";
  return withoutWildcard.startsWith("/") ? withoutWildcard : `/${withoutWildcard}`;
}

function navigationReferences(route) {
  const normalized = normalizeRoutePath(route);
  const q1 = JSON.stringify(normalized);
  const q2 = `'${normalized}'`;
  return clientText
    .filter(({ source }) => source.includes(q1) || source.includes(q2))
    .map(({ file }) => path.relative(root, file).replaceAll("\\", "/"));
}

function inspectSource(file) {
  if (!file || !fs.existsSync(file)) return {
    exists: false, lines: 0, marker: false, staticEmpty: false, dataBound: false,
    trpcNamespaces: [], redirect: false, reexport: false,
  };
  const source = fs.readFileSync(file, "utf8");
  const trpcNamespaces = [...new Set([...source.matchAll(/\btrpc\.([A-Za-z_$][\w$]*)\./g)].map(m => m[1]))];
  const dataBound = /\btrpc\.[A-Za-z_$][\w$]*\.[A-Za-z_$][\w$]*\.(?:useQuery|useMutation|useInfiniteQuery|query|mutate)\b/.test(source)
    || /\b(?:fetch|axios)\s*\(/.test(source)
    || /\buseQuery\s*\(|\buseMutation\s*\(/.test(source);
  const marker = /(?:\b(?:TODO|FIXME|NOT_IMPLEMENTED|STUB)\b|In Development|قيد الربط النهائي|قيد التطوير)/i.test(source);
  const hasEmpty = /\b(?:EmptyState|HRBEmptyState)\b/.test(source)
    || /لا توجد بيانات|لا توجد نتائج|لا توجد سجلات/.test(source);
  const staticEmpty = hasEmpty && !dataBound;
  const redirect = /<Navigate\b|\bnavigate\(["']\//.test(source);
  const reexport = /^\s*export\s*\{\s*default\s*\}\s*from\s*["'][^"']+["'];?/m.test(source);
  return {
    exists: true,
    lines: source.split("\n").length,
    marker,
    staticEmpty,
    dataBound,
    trpcNamespaces,
    redirect,
    reexport,
  };
}

function resolveClientImport(fromFile, spec) {
  let base = null;
  if (spec.startsWith("@/")) base = path.join(root, "client/src", spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else return null;
  const clientRoot = path.resolve(navRoot) + path.sep;
  for (const candidate of [base, base + ".tsx", base + ".ts", path.join(base, "index.tsx"), path.join(base, "index.ts")]) {
    const resolved = path.resolve(candidate);
    if (!resolved.startsWith(clientRoot)) continue;
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) return resolved;
  }
  return null;
}

function inspectGraph(entryFile, maxDepth = 4) {
  const visited = new Set();
  const files = [];
  const namespaces = new Set();
  let dataBound = false;

  function visit(file, depth) {
    if (!file || visited.has(file) || depth > maxDepth || !fs.existsSync(file)) return;
    visited.add(file);
    const info = inspectSource(file);
    files.push(path.relative(root, file).replaceAll("\\\\", "/"));
    dataBound ||= info.dataBound;
    for (const ns of info.trpcNamespaces) namespaces.add(ns);
    if (depth === maxDepth) return;
    const source = fs.readFileSync(file, "utf8");
    for (const match of source.matchAll(/(?:import[\s\S]*?from\s*|export\s*\{[^}]*\}\s*from\s*)["']([^"']+)["']/g)) {
      const child = resolveClientImport(file, match[1]);
      if (child) visit(child, depth + 1);
    }
  }

  visit(entryFile, 0);
  return {
    dataBound,
    trpcNamespaces: [...namespaces],
    files,
  };
}

function classify(info, graph) {
  if (!info.exists) return "MISSING_COMPONENT_FILE";
  // A warning label such as "قيد التطوير" is not, by itself, proof that the
  // whole route is a placeholder. Owner/readiness surfaces may deliberately
  // describe incomplete child capabilities while still reading live server data.
  // Only marker-only routes with no reachable data binding are blockers.
  if (info.marker && !graph.dataBound) return "PLACEHOLDER";
  if (info.staticEmpty && !graph.dataBound) return "STATIC_EMPTY_STATE";
  if (info.reexport && graph.dataBound) return "DATA_BOUND_CANONICAL_REUSE";
  if (info.reexport) return "REEXPORT_CANONICAL";
  if (info.redirect && !graph.dataBound) return "REDIRECT";
  if (graph.dataBound) {
    const missing = graph.trpcNamespaces.filter(ns => !routerNamespaces.has(ns));
    return missing.length ? "UI_BACKEND_NAMESPACE_MISSING" : "DATA_BOUND";
  }
  return "STATIC_CONTENT";
}

const routeRe = /<Route\b(?:(?!<Route\b)[\s\S])*?\bpath=["']([^"']+)["'](?:(?!<Route\b)[\s\S])*?\belement=\{([\s\S]*?)\}\s*\/>/g;
const routes = [];
for (const match of app.matchAll(routeRe)) {
  const route = match[1];
  const expression = match[2];
  const tags = [...expression.matchAll(/<([A-Z][A-Za-z0-9_$]*)\b/g)].map(m => m[1]);
  const wrappers = new Set(["RouteGuard", "Suspense", "ErrorBoundary"]);
  let component = tags.filter(t => !wrappers.has(t)).at(-1) || tags.at(-1) || null;
  if (component === "Navigate") component = "Navigate";
  const spec = componentToFile.get(component);
  const file = resolveImport(spec);
  const info = component === "Navigate"
    ? { exists: true, lines: 0, marker: false, staticEmpty: false, dataBound: false, trpcNamespaces: [], redirect: true, reexport: false }
    : inspectSource(file);
  const graph = component === "Navigate"
    ? { dataBound: false, trpcNamespaces: [], files: [] }
    : inspectGraph(file);
  const classification = classify(info, graph);
  const missingNamespaces = graph.trpcNamespaces.filter(ns => !routerNamespaces.has(ns));
  const refs = navigationReferences(route);
  routes.push({
    route,
    component,
    file: file ? path.relative(root, file).replaceAll("\\", "/") : null,
    classification,
    lines: info.lines,
    data_bound: graph.dataBound,
    trpc_namespaces: graph.trpcNamespaces,
    missing_router_namespaces: missingNamespaces,
    call_graph_files: graph.files,
    discoverable_outside_app: refs.length > 0,
    navigation_references: refs.slice(0, 12),
  });
}

const counts = routes.reduce((acc, row) => {
  acc[row.classification] = (acc[row.classification] || 0) + 1;
  return acc;
}, {});

const blockers = routes.filter(row =>
  ["PLACEHOLDER", "STATIC_EMPTY_STATE", "MISSING_COMPONENT_FILE", "UI_BACKEND_NAMESPACE_MISSING"].includes(row.classification)
);

const duplicateComponents = [...routes.reduce((map, row) => {
  if (!row.component) return map;
  const arr = map.get(row.component) || [];
  arr.push(row.route);
  map.set(row.component, arr);
  return map;
}, new Map()).entries()]
  .filter(([, rs]) => rs.length > 1)
  .map(([component, rs]) => ({ component, routes: rs }));

const result = {
  generated_at: new Date().toISOString(),
  source_sha: process.env.SOURCE_SHA || null,
  explicit_route_count: routes.length,
  counts,
  blocker_count: blockers.length,
  router_namespaces: [...routerNamespaces].sort(),
  blockers,
  duplicate_components: duplicateComponents,
  routes,
};

const outputArg = process.argv.find(arg => arg.startsWith("--output="));
if (outputArg) {
  const output = path.resolve(root, outputArg.slice("--output=".length));
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(result, null, 2) + "\n", "utf8");
  console.log(`AUDIT_OUTPUT=${output}`);
}
console.log(`SOURCE_SHA=${result.source_sha ?? "UNSET"}`);
console.log(`EXPLICIT_ROUTES=${result.explicit_route_count}`);
console.log(`BLOCKERS=${result.blocker_count}`);
for (const [name, count] of Object.entries(counts).sort()) console.log(`${name}=${count}`);
