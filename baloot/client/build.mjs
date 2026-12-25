// node build.mjs ← يحوّل المحرك إلى JavaScript وينسخ الواجهة إلى dist، بلا أي مكتبات.
import { stripTypeScriptTypes } from 'node:module';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
const at = p => new URL(p, import.meta.url), out = {};
for (const f of fs.readdirSync(at('../engine/src'))) out[`engine/${f.replace('.ts', '.js')}`] = stripTypeScriptTypes(fs.readFileSync(at(`../engine/src/${f}`), 'utf8')).replace(/(from '\.\/[a-z]+)\.ts'/g, "$1.js'");
for (const f of fs.readdirSync(at('src'))) out[f] = fs.readFileSync(at(`src/${f}`));
const files = Object.keys(out).filter(f => f !== 'sw.js' && f !== '_headers').sort(), hash = createHash('sha256');
for (const f of files) hash.update(f).update(out[f]);
out['sw.js'] = String(out['sw.js']).replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files.map(f => (f === 'index.html' ? '/' : `/${f}`))));
fs.rmSync(at('dist'), { recursive: true, force: true });
for (const [f, b] of Object.entries(out)) { const p = at(`dist/${f}`); fs.mkdirSync(new URL('.', p), { recursive: true }); fs.writeFileSync(p, b); }
console.log(`${Object.keys(out).length} files`);
