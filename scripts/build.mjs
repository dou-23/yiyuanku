import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const assetPaths = ['/index.html','/styles.css','/app.js','/cloud-config.js','/cloud.js','/vendor/supabase.min.js','/assets/mark.svg','/assets/model.svg','/assets/landing-overview.png','/assets/landing-tryon.png','/assets/landing-decompose.png','/assets/landing-closet.png'];
const embedded = {};
for (const pathname of assetPaths) {
  embedded[pathname] = (await readFile(resolve(root, 'public', pathname.slice(1)))).toString('base64');
}
const template = await readFile(resolve(root, 'worker/index.js'), 'utf8');
const output = template.replace('__EMBEDDED_ASSETS__', JSON.stringify(embedded));
if (output.includes('__EMBEDDED_ASSETS__')) throw new Error('Asset placeholder was not replaced');
await rm(resolve(root, 'dist'), { recursive: true, force: true });
await mkdir(resolve(root, 'dist/server'), { recursive: true });
await writeFile(resolve(root, 'dist/server/index.js'), output);
console.log('Built local AI Fit Ark Worker');
