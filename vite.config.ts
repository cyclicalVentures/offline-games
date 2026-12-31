import { defineConfig, type Plugin } from 'vite';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { checkBeltNotes } from './scripts/check-belt-notes.ts';
import { planBuild, recordBuild } from './scripts/build-version.ts';
import { versionLabel } from './src/pwa/version.js';
import { canSignRelease, finishRelease } from './scripts/release-manifest.ts';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const versionLogic = readFileSync('src/pwa/version.js', 'utf8').replace(/^export /gm, '');
const pages = ['index.html', 'docs/map-study.html'];

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

function updateShell(html: string, version: string, scope: string) {
  const css = readFileSync('src/pwa/updates.css', 'utf8');
  const js = readFileSync('src/pwa/updates.js', 'utf8').replace('__VERSION_LOGIC__', () => versionLogic);
  return html
    .replace(
      '</head>',
      () =>
        `<meta name="last-light-build" content="${version}"><meta name="last-light-scope" content="${scope}"><style>${css}</style></head>`,
    )
    .replace('</body>', () => `<script>${js}</script></body>`);
}

function offlineGame(): Plugin {
  let dev = false,
    outDir = 'dist';
  const peerFiles: string[] = [];
  let release: ReturnType<typeof planBuild>,
    VERSION = 'development';
  return {
    name: 'last-light-offline',
    configResolved(config) {
      dev = config.command === 'serve';
      outDir = config.build.outDir;
      if (dev) return;
      checkBeltNotes(pkg.version);
      const lock = JSON.parse(readFileSync('release-lock.json', 'utf8'));
      release = planBuild(pkg.version, lock, config.mode === 'release', Date.now());
      if (!release.signature && !canSignRelease())
        throw Error('A new release needs the publisher signing key.');
      VERSION = release.version;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        return updateShell(
          html,
          dev ? 'development' : VERSION,
          ctx.filename.endsWith('map-study.html') ? '../' : './',
        );
      },
    },
    generateBundle(_opts, bundle) {
      const files = new Set<string>(pages.map((page) => './' + page));
      for (const fileName of [
        'docs/naval-game-rules.md',
        'docs/naval-charts.md',
        'docs/naval-ship-modules.md',
        'docs/naval-game-screen.md',
        'docs/naval-words.md',
      ]) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(fileName, 'utf8') });
        files.add('./' + fileName);
      }
      for (const name of Object.keys(bundle)) files.add('./' + name);
      for (const path of listFiles('public')) files.add('./' + relative('public', path).replace(/\\/g, '/'));
      const page = updateShell(
        readFileSync('src/pwa/update-page.html', 'utf8').replace('__BUILD_LABEL__', versionLabel(VERSION)),
        VERSION,
        './',
      );
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version: VERSION, built: release.built }),
      });
      this.emitFile({ type: 'asset', fileName: 'update.html', source: page });
      if ([...files].some(path => /\.apk$/i.test(path) || path.startsWith('./downloads/')))
        throw Error('Keep Android downloads outside the web precache and peer release');
      files.add('./peer-release.bin');
      files.add('./update.html');
      peerFiles.push(...files);
      const worker = readFileSync('src/sw-template.js', 'utf8')
        .replace('__VERSION__', VERSION)
        .replace('__ASSETS__', () => JSON.stringify([...files], null, 1))
        .replace('__DELTA_LOGIC__', () =>
          readFileSync('src/peer-update/delta.js', 'utf8').replace(/^export /gm, ''),
        )
        .replace('__VERSION_LOGIC__', () => versionLogic)
        .replace('__BUILT__', String(release.built))
        .replace('__PUBLISHER__', () => readFileSync('src/peer-update/publisher.json', 'utf8').trim())
        .replace('__UPDATE_PAGE__', () => JSON.stringify(page));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker });
    },
    closeBundle() {
      if (dev || !peerFiles.length) return;
      const signature = finishRelease(outDir, peerFiles, VERSION, release.built, release.signature);
      recordBuild(outDir, peerFiles, {
        version: pkg.version,
        built: release.built,
        signature,
        sha256: release.expected,
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [offlineGame()],
  build: { target: 'es2020', assetsInlineLimit: 0, rolldownOptions: { input: pages } },
});
