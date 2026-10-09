// Focused rendered smoke checks; does not replace repository CI or live verification.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
let owner = true;
let email = 'ferad@halavhrb.com';
const Empty = () => null;
const router = {
  Link: ({ to, children }) => React.createElement('a', { href: to }, children),
  NavLink: ({ to, children }) => React.createElement('a', { href: to }, children),
  Outlet: Empty, Navigate: Empty,
  useNavigate: () => () => {},
  useLocation: () => ({ pathname: '/admin/platform' }),
};
function load(path) {
  const source = fs.readFileSync(path, 'utf8');
  const compiled = ts.transpileModule(source, {
    fileName: path, reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  assert.equal((compiled.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
  const exports = {};
  const mocks = {
    'react-router-dom': router,
    'lucide-react': new Proxy({}, { get: () => Empty }),
    '@/lib/trpc': { trpc: {
      retailOperationalControls: { closure: { resolveBootstrap: { useQuery: () => ({}) } } },
      modules: { current: { useQuery: () => ({ data: {
        access: { isPlatformOwner: owner, shell: owner ? 'PLATFORM_OWNER' : 'TENANT', role: 'admin', permissions: [] },
        enabledModules: [], tenant: { name: 'مؤسسة اختبار', code: 'TEST' },
      } }) } },
    } },
    '@/\u005fcore/hooks/useAuth': { useAuth: () => ({ user: { email, name: 'Admin' }, logout: async () => {} }) },
    '../navigation/enterpriseNavigation': { buildEnterpriseNavigation: () => [], findNavigationTitle: () => 'مساحة العمل' },
    './WorkspaceSwitcher': { default: Empty }, './VoiceCommand': { default: Empty }, './LanguageSwitcher': { default: Empty },
  };
  vm.runInNewContext(compiled.outputText, { exports, require: name => mocks[name] || require(name), window: { location: { search: '' } }, URLSearchParams });
  return exports.default;
}
const Landing = load('client/src/pages/LandingPage.tsx');
const html = renderToStaticMarkup(React.createElement(Landing));
assert.match(html, /نخفّف عبء الإدارة/);
assert.match(html, /ونضاعف قيمة العمل/);
assert.doesNotMatch(html, /n8n|APIs|ERP|SaaS|ferad@|وكلاء ذكاء اصطناعي|البنية الداخلية|تفشل مغلقة/);
assert.match(html, /\/login\?mode=signup/);
const Layout = load('client/src/components/Layout.tsx');
assert.match(renderToStaticMarkup(React.createElement(Layout)), /ferad@halavhrb.com/);
owner = false; email = 'customer@example.test';
const tenantHtml = renderToStaticMarkup(React.createElement(Layout));
assert.match(tenantHtml, /customer@example.test/);
assert.doesNotMatch(tenantHtml, /ferad@halavhrb.com/);
console.log('PASS: TSX syntax; rendered public copy and signup link; session-derived owner/customer identity isolation. Full CI and live deployment pending.');
