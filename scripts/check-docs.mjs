import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const documents = [];

async function collect(folder) {
  for (const entry of await readdir(resolve(root, folder), { withFileTypes: true })) {
    const path = `${folder}/${entry.name}`;
    if (entry.isDirectory()) await collect(path);
    else if (entry.name.endsWith('.md')) documents.push(path);
  }
}

documents.push('README.md', 'CHANGELOG.md');
await collect('docs');
await collect('assets');
documents.push('supabase/README.md');
const problems = [];
let checked = 0;

for (const file of documents) {
  const text = (await readFile(resolve(root, file), 'utf8')).replace(/```[\s\S]*?```/g, '');
  for (const match of text.matchAll(/!?\[[^\]\n]*\]\((<[^>]+>|[^\s)]+)(?:\s+"[^"]*")?\)/g)) {
    const href = match[1].replace(/^<|>$/g, '');
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(href)) continue;
    const pathname = decodeURIComponent(href.split('#')[0].split('?')[0]);
    if (!pathname) continue;
    const target = resolve(dirname(resolve(root, file)), pathname);
    const pathFromRoot = relative(root, target);
    if (pathFromRoot === '..' || pathFromRoot.startsWith('../') || pathFromRoot.startsWith('..\\')) {
      problems.push(`${file}: caminho fora do projeto: ${href}`);
      continue;
    }
    try { await stat(target); checked++; }
    catch { problems.push(`${file}: arquivo ou pasta ausente: ${href}`); }
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`${documents.length} documentos verificados; ${checked} links locais validos.`);
}
