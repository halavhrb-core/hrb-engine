import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (path) => fs.readFileSync(path, 'utf8');

test('mobile viewport supports safe areas and user zoom', () => {
  const html = read('client/index.html');
  const head = html.match(/<head>[\s\S]*?<\/head>/i)?.[0] ?? '';
  assert.match(head, /name="viewport"[^>]*viewport-fit=cover/i);
  assert.doesNotMatch(head, /maximum-scale\s*=\s*1/i);
  assert.match(head, /rel="manifest"[^>]*href="\/manifest\.json"/i);
  assert.equal(html.trim().endsWith('</html>'), true, 'nothing should be appended after </html>');
});

test('manifest references an icon that exists in the public tree', () => {
  const manifest = JSON.parse(read('client/public/manifest.json'));
  assert.equal(manifest.display, 'standalone');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
  for (const icon of manifest.icons) {
    assert.equal(typeof icon.src, 'string');
    assert.ok(icon.src.startsWith('/'));
    assert.ok(fs.existsSync(`client/public${icon.src}`), `missing manifest icon ${icon.src}`);
  }
});

test('safe-area stylesheet is loaded and protects bottom navigation', () => {
  const main = read('client/src/main.tsx');
  const css = read('client/src/mobile-safe-area.css');
  assert.match(main, /import\s+["']\.\/mobile-safe-area\.css["']/);
  assert.match(css, /100dvh/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /overflow-x:\s*auto/);
});

test('driver and client phone routes remain registered', () => {
  const app = read('client/src/App.tsx');
  assert.match(app, /path="m\/driver"/);
  assert.match(app, /path="m\/client"/);
});
