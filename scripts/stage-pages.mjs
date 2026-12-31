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
const target = join('site', app.path);
const channel = process.argv[2] ?? (existsSync(target) ? 'site' : '../pages');
function verified(path) {
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (!file?.isFile() || file.size !== app.bytes) throw Error('Missing or wrong-sized APK at ' + path);
  const bytes = readFileSync(path);
  if (createHash('sha256').update(bytes).digest('hex') !== app.sha256) throw Error('Wrong APK hash at ' + path);
  return bytes;
}
// Verify before syncing so a missing installer cannot silently remove the published link target.
const bytes = verified(join(channel, app.path));
if (existsSync(target)) verified(target);
mkdirSync(dirname(target), { recursive: true });
if (!existsSync(target)) writeFileSync(target, bytes, { flag: 'wx' });
execFileSync('rsync', ['-a', '--delete', '--exclude=/downloads/', '--exclude=/.nojekyll', 'dist/', 'site/'], { stdio: 'inherit' });
if (!existsSync('site/.nojekyll')) writeFileSync('site/.nojekyll', '', { flag: 'wx' });
verified(target);
console.log('Pages ready with', app.path, app.bytes, app.sha256);
