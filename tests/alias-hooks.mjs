import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const EXTENSIONS = ['.ts', '.tsx', '/index.ts', '/index.tsx'];

function isFile(p) {
  return existsSync(p) && statSync(p).isFile();
}

function withExtension(base) {
  if (isFile(base)) return base;
  for (const ext of EXTENSIONS) {
    if (isFile(base + ext)) return base + ext;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  let target = null;
  if (specifier.startsWith('@/')) {
    target = withExtension(path.join(SRC, specifier.slice(2)));
  } else if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
    const parent = fileURLToPath(context.parentURL);
    if (!path.extname(specifier)) target = withExtension(path.resolve(path.dirname(parent), specifier));
  }
  if (target) return { url: pathToFileURL(target).href, shortCircuit: true };
  return nextResolve(specifier, context);
}

// Screens are written in JSX and read build settings, which Node cannot do by itself. The bundler's
// own translator turns them into plain JavaScript; everything else stays with Node.
export async function load(url, context, nextLoad) {
  if (url.startsWith(pathToFileURL(SRC).href)) {
    const file = fileURLToPath(url);
    const code = readFileSync(file, 'utf8');
    if (file.endsWith('.tsx') || code.includes('import.meta.env')) {
      const { transformWithEsbuild } = await import('vite');
      const out = await transformWithEsbuild(code, file, { jsx: 'automatic', define: { 'import.meta.env': '{}' }, sourcemap: false });
      return { format: 'module', source: out.code, shortCircuit: true };
    }
  }
  return nextLoad(url, context);
}
