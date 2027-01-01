// Run only after building the signed web release. Keep dist byte-for-byte
// separate from the Pages download, even when reusing an existing site/.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import app from '../src/library/android-app.json' with { type: 'json' };

if (!/^downloads\/android\/OfflineGames-[\d.-]+\.apk$/.test(app.path))
  throw Error('Invalid Android download path');
if (existsSync('dist/downloads') || readdirSync('dist', { recursive: true }).some(p => /\.apk$/i.test(p)))
  throw Error('Android installers must stay outside the signed web build');
for (const path of ['site', 'site/downloads', 'site/downloads/android']) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isDirectory()) throw Error('Expected a staging directory at ' + path);
}
if (existsSync('site/.git')) throw Error('Use a separate site staging directory');
// Keep older signed launchers' versioned links working on a fresh Pages build.
const installers = [
  app,
  {
    path: 'downloads/android/OfflineGames-1.0.0-2.apk',
    bytes: 6675708,
    sha256: '031b8fc99d799eb1d00b7c551163b14502779b3acb4a2d148e705109f043fd05',
  },
];
function verified(path, pin) {
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (!file?.isFile() || file.size !== pin.bytes) throw Error('Missing or wrong-sized APK at ' + path);
  const bytes = readFileSync(path);
  if (createHash('sha256').update(bytes).digest('hex') !== pin.sha256) throw Error('Wrong APK hash at ' + path);
  return bytes;
}
// Require every pinned file before changing site/, even on an incremental release.
const copies = installers.map(pin => {
  const target = join('site', pin.path);
  const channel = process.argv[2] ?? (existsSync(target) ? 'site' : '../pages');
  const bytes = verified(join(channel, pin.path), pin);
  if (existsSync(target)) verified(target, pin);
  return { target, bytes, pin };
});
for (const { target, bytes } of copies) {
  mkdirSync(dirname(target), { recursive: true });
  if (!existsSync(target)) writeFileSync(target, bytes, { flag: 'wx' });
}
execFileSync('rsync', ['-a', '--delete', '--exclude=/downloads/', '--exclude=/.nojekyll', 'dist/', 'site/'], { stdio: 'inherit' });
if (!existsSync('site/.nojekyll')) writeFileSync('site/.nojekyll', '', { flag: 'wx' });
for (const { target, pin } of copies) {
  verified(target, pin);
  console.log('Pages ready with', pin.path, pin.bytes, pin.sha256);
}
