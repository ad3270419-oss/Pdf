import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const failures = [];
const warnings = [];

function check(condition, message) {
  if (!condition) {
    failures.push(message);
  }
}

// 1. Check capacitor.config.ts
const capConfigPath = path.join(root, 'capacitor.config.ts');
if (!fs.existsSync(capConfigPath)) {
  failures.push('Missing capacitor.config.ts at project root.');
} else {
  const capContent = fs.readFileSync(capConfigPath, 'utf8');
  check(
    /webDir\s*:\s*['"]dist['"]/.test(capContent),
    'capacitor.config.ts must contain webDir: "dist".'
  );
  check(
    /appId\s*:\s*['"]com\.pocketforge\.app['"]/.test(capContent),
    'capacitor.config.ts must contain appId: "com.pocketforge.app".'
  );
  check(
    /appName\s*:\s*['"]PocketForge['"]/.test(capContent),
    'capacitor.config.ts must contain appName: "PocketForge".'
  );
  check(
    !/url\s*:\s*['"]https?:\/\//i.test(capContent),
    'capacitor.config.ts must not point to any remote server URL.'
  );
}

// 2. Check package.json Capacitor versions and retained core deps
const pkgPath = path.join(root, 'package.json');
if (!fs.existsSync(pkgPath)) {
  failures.push('Missing package.json.');
} else {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const deps = pkg.dependencies || {};
  const devDeps = pkg.devDependencies || {};

  const coreVer = deps['@capacitor/core'];
  const androidVer = deps['@capacitor/android'];
  const cliVer = devDeps['@capacitor/cli'];

  const exactSemver = /^\d+\.\d+\.\d+$/;
  check(Boolean(coreVer), 'package.json dependencies must include @capacitor/core.');
  check(Boolean(androidVer), 'package.json dependencies must include @capacitor/android.');
  check(Boolean(cliVer), 'package.json devDependencies must include @capacitor/cli.');

  if (coreVer && androidVer && cliVer) {
    check(
      exactSemver.test(coreVer) && exactSemver.test(androidVer) && exactSemver.test(cliVer),
      `Capacitor packages must use exact pinned versions (no ^ or ~). Found core=${coreVer}, android=${androidVer}, cli=${cliVer}.`
    );
    check(
      coreVer === androidVer && coreVer === cliVer,
      `All Capacitor packages must share the exact same version. Found core=${coreVer}, android=${androidVer}, cli=${cliVer}.`
    );
  }

  const fsVer = deps['@capacitor/filesystem'];
  const shareVer = deps['@capacitor/share'];
  check(Boolean(fsVer), 'package.json dependencies must include @capacitor/filesystem.');
  check(Boolean(shareVer), 'package.json dependencies must include @capacitor/share.');
  if (coreVer && fsVer && shareVer) {
    check(
      exactSemver.test(fsVer) && exactSemver.test(shareVer),
      `Capacitor plugins must use exact pinned versions (no ^ or ~). Found filesystem=${fsVer}, share=${shareVer}.`
    );
    const coreMajor = coreVer.split('.')[0];
    check(
      fsVer.split('.')[0] === coreMajor && shareVer.split('.')[0] === coreMajor,
      `Capacitor plugins must match @capacitor/core major version (${coreMajor}.x). Found core=${coreVer}, filesystem=${fsVer}, share=${shareVer}.`
    );
  }

  for (const requiredDep of ['react', 'pdf-lib', 'jszip']) {
    check(
      Boolean(deps[requiredDep]),
      `package.json dependencies must still include "${requiredDep}".`
    );
  }

  const esbuildRange = devDeps['esbuild'];
  check(
    typeof esbuildRange === 'string' &&
      (esbuildRange.startsWith('^0.27') || esbuildRange.startsWith('^0.28')),
    `package.json devDependencies.esbuild must start with "^0.27" or "^0.28" to satisfy vite's peer range. Found: ${esbuildRange}`
  );
}

// 3 & 4. Check .github/workflows/build-apk.yml
const workflowPath = path.join(root, '.github', 'workflows', 'build-apk.yml');
if (!fs.existsSync(workflowPath)) {
  failures.push('Missing .github/workflows/build-apk.yml.');
} else {
  const wf = fs.readFileSync(workflowPath, 'utf8');
  const idxAdd = wf.indexOf('npx cap add android');
  const idxSync = wf.indexOf('npx cap sync android');
  const idxChmod = wf.indexOf('chmod +x android/gradlew');
  const idxAssemble = wf.indexOf('assembleDebug');

  check(idxAdd !== -1, 'Workflow must contain "npx cap add android".');
  check(idxSync !== -1, 'Workflow must contain "npx cap sync android".');
  check(idxChmod !== -1, 'Workflow must contain "chmod +x android/gradlew".');
  check(idxAssemble !== -1, 'Workflow must contain "assembleDebug".');

  if (idxAdd !== -1 && idxSync !== -1 && idxChmod !== -1 && idxAssemble !== -1) {
    check(
      idxAdd < idxSync && idxSync < idxChmod && idxChmod < idxAssemble,
      'Workflow step order must be: "npx cap add android" -> "npx cap sync android" -> "chmod +x android/gradlew" -> "assembleDebug".'
    );
  }

  check(!/\bnpm\s+ci\b/.test(wf), 'Workflow must not contain "npm ci".');
}

// 5. Check git-tracked files under src/ and public/ are unchanged
const gitCheck = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], {
  cwd: root,
  encoding: 'utf8',
});

if (gitCheck.error || gitCheck.status !== 0 || gitCheck.stdout.trim() !== 'true') {
  warnings.push(
    'WARN: Git repository not detected (or git unavailable); skipping tracked-file diff check for src/ and public/.'
  );
} else {
  const diffCheck = spawnSync('git', ['diff', '--name-only', '--', 'src', 'public'], {
    cwd: root,
    encoding: 'utf8',
  });
  const stagedCheck = spawnSync('git', ['diff', '--cached', '--name-only', '--', 'src', 'public'], {
    cwd: root,
    encoding: 'utf8',
  });
  const changed = [
    ...(diffCheck.stdout || '').split('\n'),
    ...(stagedCheck.stdout || '').split('\n'),
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  check(
    changed.length === 0,
    `Git-tracked files under src/ or public/ were modified: ${changed.join(', ')}`
  );
}

for (const w of warnings) {
  console.warn(w);
}

if (failures.length > 0) {
  console.error('CONFIG CHECK FAILED:');
  for (const f of failures) {
    console.error(`  - ${f}`);
  }
  process.exit(1);
}

console.log('ALL CONFIG CHECKS PASSED.');
