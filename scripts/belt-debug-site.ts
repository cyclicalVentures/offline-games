/** A private localhost-only fixture with this checkout's actual game, install
 * logic and service worker. No distribution manifest, publisher keys, release
 * lock changes, peer bundles or external game downloads. */
import { build, preview } from 'vite';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeAsset } from './release-manifest';

export async function debugSite(dir: string, endpoint?: string, key?: string) {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version + '-b20000101.0000', built = Date.UTC(2000, 0, 1);
  const logic = (name: string) => readFileSync('src/' + name, 'utf8').replace(/^export /gm, '');
  const script = readFileSync('src/pwa/updates.js', 'utf8').replace('__VERSION_LOGIC__', () => logic('pwa/version.js'));
  const shell = (html: string) => html.replace('</head>', () =>
    '<meta name="last-light-build" content="' + version + '"><meta name="last-light-scope" content="./"><style>' +
    readFileSync('src/pwa/updates.css', 'utf8') + '</style></head>').replace('</body>', () => '<script>' + script + '</script></body>');
  await build({
    configFile: false, base: './', envFile: false, logLevel: 'error',
    define: {
      'import.meta.env.VITE_BELT_DEBUG_URL': JSON.stringify(endpoint ?? ''),
      'import.meta.env.VITE_BELT_DEBUG_PUBLIC': JSON.stringify(key ?? ''),
    },
    plugins: [{ name: 'localhost-test', transformIndexHtml: { order: 'post', handler: shell } }],
    build: { target: 'es2020', assetsInlineLimit: 0, outDir: dir, emptyOutDir: false },
  });
  const page = shell(readFileSync('src/pwa/update-page.html', 'utf8').replace('__BUILD_LABEL__', version));
  writeFileSync(join(dir, 'update.html'), page);
  const plan = readdirSync(dir, { recursive: true, withFileTypes: true }).filter(a => a.isFile()).map(a => {
    const path = join(a.parentPath, a.name);
    return describeAsset(path.slice(dir.length + 1), readFileSync(path));
  });
  const worker = readFileSync('src/sw-template.js', 'utf8')
    .replace('__VERSION__', version).replace('__BUILT__', String(built))
    .replace('__ASSETS__', () => JSON.stringify(plan.map(f => './' + f.path)))
    .replace('__RELEASE_PLAN__', () => JSON.stringify(plan))
    .replace('__PUBLISHER__', () => readFileSync('src/peer-update/publisher.json', 'utf8'))
    .replace('__VERSION_LOGIC__', () => logic('pwa/version.js'))
    .replace('__DELTA_LOGIC__', () => logic('peer-update/delta.js'))
    .replace('__UPDATE_PAGE__', () => JSON.stringify(page));
  writeFileSync(join(dir, 'sw.js'), worker);
  writeFileSync(join(dir, 'version.json'), JSON.stringify({ version, built }));
  return preview({ configFile: false, envFile: false, logLevel: 'error', build: { outDir: dir }, preview: { host: '127.0.0.1', port: 0 } });
}
