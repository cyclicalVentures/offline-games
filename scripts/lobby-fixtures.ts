import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { cp, readFile, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
// Both test releases share a disposable trust root. Never issue a release
// with the publisher's credentials just to exercise version skew.
export async function fixtures(temp: string, older: string, newer: string, versionPrefix = '0.7.') {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  for (const path of ['src', 'scripts', 'docs', 'public', 'index.html', 'vite.config.ts', 'tsconfig.json'])
    await cp(path, join(temp, path), { recursive: true });
  await symlink(resolve('node_modules'), join(temp, 'node_modules'), 'dir');
  await writeFile(
    join(temp, 'src/peer-update/publisher.json'),
    JSON.stringify(publicKey.export({ format: 'jwk' })),
  );
  await writeFile(join(temp, 'release-lock.json'), JSON.stringify({ version: '0.0.0', built: 1 }));
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  for (const [i, dir] of [older, newer].entries()) {
    await writeFile(join(temp, 'package.json'), JSON.stringify({ ...pkg, version: versionPrefix + i }));
    execFileSync(
      resolve('node_modules/.bin/vite'),
      ['build', '--mode', 'release', '--outDir', dir, '--logLevel', 'error'],
      {
        cwd: temp,
        env: {
          ...process.env,
          LAST_LIGHT_SIGNING_KEY_FILE: join(temp, 'unused'),
          LAST_LIGHT_SIGNING_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
        },
      },
    );
  }
}
