// Prints every package that the app's code imports but package.json doesn't list.
// Install them all with:  npx expo install $(node scripts/find-missing.js) -- --legacy-peer-deps
const fs = require('fs');
const path = require('path');
const pkg = require('../package.json');

const listed = { ...pkg.dependencies, ...pkg.devDependencies };
const builtins = new Set(require('module').builtinModules);
const missing = new Set();
const IMPORT = /(?:from|import|require\()\s*['"]([^'".][^'"]*)['"]/g;

function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    if (fs.statSync(file).isDirectory()) walk(file);
    else if (/\.[jt]sx?$/.test(name)) {
      for (const m of fs.readFileSync(file, 'utf8').matchAll(IMPORT)) {
        const spec = m[1];
        if (spec.startsWith('@/')) continue; // the app's own files
        const pkgName = spec.split('/').slice(0, spec.startsWith('@') ? 2 : 1).join('/');
        if (!listed[pkgName] && !builtins.has(pkgName)) missing.add(pkgName);
      }
    }
  }
}

const root = path.join(__dirname, '..');
for (const dir of ['app', 'src']) if (fs.existsSync(path.join(root, dir))) walk(path.join(root, dir));
console.log([...missing].join(' '));
