import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as esbuild from 'esbuild';
import * as sass from 'sass';
import { readEditorVersionFromRepo } from './resolveEditorVersion.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const editorRoot = path.join(root, 'src/pages/editor');
const commonRoot = path.join(root, 'src/pages/common');
const configRoot = path.join(root, 'src/config');
const assetsRoot = path.join(root, 'src/assets');

/**
 * Resolve a manifest-relative path:
 * - common/… → src/pages/common/
 * - lib/… or fonts/… → src/assets/
 * - else → src/pages/editor/
 */
export function resolveEditorSource(relPosix) {
  const rel = String(relPosix).replace(/\\/g, '/');
  if (rel.startsWith('common/')) {
    return path.join(commonRoot, ...rel.slice('common/'.length).split('/'));
  }
  if (rel.startsWith('lib/') || rel.startsWith('fonts/')) {
    return path.join(assetsRoot, ...rel.split('/'));
  }
  return path.join(editorRoot, ...rel.split('/'));
}

function toPosix(p) {
  return String(p).replace(/\\/g, '/');
}

/** Convert a simple glob (*, **, ?) to a RegExp matched against posix paths. */
function globToRegExp(globPosix) {
  const g = toPosix(globPosix);
  let re = '^';
  for (let i = 0; i < g.length; i += 1) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') {
      re += '.*';
      i += 1;
      if (g[i + 1] === '/') i += 1;
    } else if (c === '*') {
      re += '[^/]*';
    } else if (c === '?') {
      re += '[^/]';
    } else if (/[.+^${}()|[\]\\]/.test(c)) {
      re += `\\${c}`;
    } else {
      re += c;
    }
  }
  re += '$';
  return new RegExp(re);
}

function walkFiles(absDir, out = []) {
  if (!fs.existsSync(absDir)) return out;
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const abs = path.join(absDir, entry.name);
    if (entry.isDirectory()) walkFiles(abs, out);
    else out.push(abs);
  }
  return out;
}

/**
 * Expand manifest globs relative to editor root into sorted posix rel paths
 * (still under src/pages/editor/, e.g. modules/shared/foo/context.js).
 */
export function expandEditorGlobs(patterns, { baseAbs = editorRoot } = {}) {
  const include = [];
  const excludeRes = [];
  for (const raw of patterns || []) {
    const p = toPosix(raw);
    if (p.startsWith('!')) {
      excludeRes.push(globToRegExp(p.slice(1)));
      continue;
    }
    include.push(p);
  }

  const allFiles = walkFiles(baseAbs).map((abs) =>
    toPosix(path.relative(baseAbs, abs))
  );

  const matched = new Set();
  for (const pattern of include) {
    if (!/[*?]/.test(pattern)) {
      matched.add(pattern);
      continue;
    }
    const re = globToRegExp(pattern);
    for (const rel of allFiles) {
      if (re.test(rel)) matched.add(rel);
    }
  }

  return [...matched]
    .filter((rel) => !excludeRes.some((re) => re.test(rel)))
    .filter((rel) => {
      const abs = path.join(baseAbs, ...rel.split('/'));
      return fs.existsSync(abs) && fs.statSync(abs).isFile();
    })
    .sort((a, b) => a.localeCompare(b));
}

/** Strip standalone/|shared/|_wip/ prefix for gulp-compatible module dest paths. */
function stripModuleSourceRoot(relPosix) {
  return toPosix(relPosix)
    .replace(/^(?:standalone|shared|_wip)\//, '');
}

/** template.html → ./figures/template.html style path used by template-store. */
function normalizeTemplatePath(absOrRel) {
  let s = toPosix(absOrRel);
  s = s.replace(/^.*?\/modules\//, '');
  s = s.replace(/^(?:standalone|shared|_wip)\//, '');
  return `./${s.replace(/^\.\//, '')}`;
}

// Skip gulp-excluded clientconfig paths: temp/ and any extra/ segment
function shouldSkipConfigRel(relPosix) {
  const parts = relPosix.split('/');
  if (parts.includes('temp')) return true;
  if (parts.includes('extra')) return true;
  return false;
}

/**
 * Collapse insignificant XML whitespace (pretty-data-style).
 * Only strip comments and whitespace *between* tags — never glue multiline
 * text/attribute values by deleting interior newlines.
 */
function minifyXml(text) {
  const cdata = [];
  let out = String(text).replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, (block) => {
    cdata.push(block);
    return `\0CDATA${cdata.length - 1}\0`;
  });
  out = out
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .trim();
  out = out.replace(/\0CDATA(\d+)\0/g, (_, i) => cdata[Number(i)]);
  return out;
}

function minifyJsonText(text, label) {
  try {
    return JSON.stringify(JSON.parse(text));
  } catch (err) {
    console.error(`[pack-editor-assets] invalid JSON in ${label}: ${err.message}`);
    process.exit(1);
  }
}

function copyClientconfigTree(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) {
    console.error(`[pack-editor-assets] missing config ${srcDir}`);
    process.exit(1);
  }
  let copied = 0;
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const abs = path.join(current, entry.name);
      const rel = path.relative(srcDir, abs).split(path.sep).join('/');
      if (shouldSkipConfigRel(rel)) continue;
      if (entry.isDirectory()) {
        walk(abs);
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (ext !== '.xml' && ext !== '.json') continue;
      const out = path.join(destDir, ...rel.split('/'));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const raw = fs.readFileSync(abs, 'utf8');
      const body = ext === '.json' ? minifyJsonText(raw, abs) : minifyXml(raw);
      fs.writeFileSync(out, body, 'utf8');
      copied += 1;
    }
  }
  walk(srcDir);
  return copied;
}

/** Copy all files under srcDir into destDir (replace dest if present). */
function copyDirAllFiles(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) {
    console.error(`[pack-editor-assets] missing ${srcDir}`);
    process.exit(1);
  }
  if (fs.existsSync(destDir)) fs.rmSync(destDir, { recursive: true, force: true });
  let copied = 0;
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const abs = path.join(current, entry.name);
      const rel = path.relative(srcDir, abs).split(path.sep).join('/');
      if (entry.isDirectory()) {
        walk(abs);
        continue;
      }
      const out = path.join(destDir, ...rel.split('/'));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.copyFileSync(abs, out);
      copied += 1;
    }
  }
  walk(srcDir);
  return copied;
}

/** Merge-copy without deleting unrelated siblings in destDir. */
function copyDirMerge(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) {
    console.error(`[pack-editor-assets] missing ${srcDir}`);
    process.exit(1);
  }
  fs.mkdirSync(destDir, { recursive: true });
  let copied = 0;
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const abs = path.join(current, entry.name);
      const rel = path.relative(srcDir, abs).split(path.sep).join('/');
      const out = path.join(destDir, ...rel.split('/'));
      if (entry.isDirectory()) {
        fs.mkdirSync(out, { recursive: true });
        walk(abs);
        continue;
      }
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.copyFileSync(abs, out);
      copied += 1;
    }
  }
  walk(srcDir);
  return copied;
}

/** Make @font-face urls work from /assets/{VERSION}/css/*.css */
function rewriteCssAssetUrls(cssText) {
  return cssText
    .replace(/url\(\s*(['"]?)(?:\.\.\/)+assets\/images\//g, 'url($1/assets/images/')
    .replace(/url\(\s*(['"]?)\.\.\/\.\.\/assets\/images\//g, 'url($1/assets/images/');
}

async function minifyCssText(cssText, label) {
  const result = await esbuild.transform(cssText, {
    loader: 'css',
    minify: true,
    legalComments: 'none',
  });
  if (typeof result.code !== 'string') {
    console.error(`[pack-editor-assets] FAIL minify CSS ${label}`);
    process.exit(1);
  }
  return result.code;
}

/** Build one legacy-compatible global stylesheet for all editor dialogs. */
export async function packDialogModuleCss(outFile) {
  const dialogRoot = path.join(editorRoot, '_CSS_UI', 'dialogs');
  const sources = walkFiles(dialogRoot)
    .filter((abs) => ['.css', '.scss'].includes(path.extname(abs).toLowerCase()))
    .sort((a, b) =>
      toPosix(path.relative(dialogRoot, a)).localeCompare(
        toPosix(path.relative(dialogRoot, b))
      )
    );

  if (!sources.length) {
    console.error(`[pack-editor-assets] no dialog CSS/SCSS sources under ${dialogRoot}`);
    process.exit(1);
  }

  const css = sources
    .map((source) => {
      const sourceCss =
        path.extname(source).toLowerCase() === '.scss'
          ? sass.compile(source, { style: 'expanded' }).css
          : fs.readFileSync(source, 'utf8');
      return `/* ${toPosix(path.relative(dialogRoot, source))} */\n${sourceCss}`;
    })
    .join('\n');

  fs.writeFileSync(
    outFile,
    await minifyCssText(rewriteCssAssetUrls(css), dialogRoot),
    'utf8'
  );
  console.log(
    `[pack-editor-assets] wrote ${path.relative(root, outFile)} (dialog sources=${sources.length})`
  );
}

/** Build CKEditor iframe CSS at Vite's unversioned public asset paths. */
async function packCkeditorContentCss() {
  const sourceRoot = path.join(editorRoot, '_CSS_CKE');
  const outRoot = path.join(root, 'public', 'assets', 'css');
  const commonOut = path.join(outRoot, 'common');
  const clientsOut = path.join(outRoot, 'clients');
  const commonFiles = [
    'editor_common.css',
    'editor_track_color.css',
    'editor_ref_color.css',
  ];

  // Merge into the tracked legacy asset tree. This pack owns only the three
  // common files, generated uppercase client files, and manifest below.
  // Do not delete other legacy client styles that do not yet have SCSS sources.
  fs.mkdirSync(outRoot, { recursive: true });
  fs.mkdirSync(commonOut, { recursive: true });
  fs.mkdirSync(clientsOut, { recursive: true });

  for (const name of commonFiles) {
    const source = path.join(sourceRoot, name);
    if (!fs.existsSync(source)) {
      console.error(`[pack-editor-assets] missing CKEditor common CSS ${source}`);
      process.exit(1);
    }
    const css = await minifyCssText(fs.readFileSync(source, 'utf8'), source);
    fs.writeFileSync(path.join(commonOut, name), css, 'utf8');
  }

  const clientSource = path.join(sourceRoot, 'JATS');
  if (!fs.existsSync(clientSource)) {
    console.error(`[pack-editor-assets] missing CKEditor client CSS ${clientSource}`);
    process.exit(1);
  }
  const clientEntries = fs.readdirSync(clientSource, { withFileTypes: true })
    .filter((entry) => entry.isFile() && path.extname(entry.name).toLowerCase() === '.scss')
    .map((entry) => ({
      sourceName: entry.name,
      client: path.basename(entry.name, '.scss').toUpperCase(),
      outputName: path.basename(entry.name, '.scss'),
    }))
    .sort((a, b) => a.client.localeCompare(b.client));
  const clients = clientEntries.map((entry) => entry.client);

  for (const { outputName, sourceName } of clientEntries) {
    const source = path.join(clientSource, sourceName);
    const compiled = sass.compile(source, { style: 'expanded' });
    const css = await minifyCssText(compiled.css, source);
    fs.writeFileSync(path.join(clientsOut, `${outputName}.css`), css, 'utf8');
  }

  const clientManifest = Object.fromEntries(
    clientEntries.map(({ client, outputName }) => [client, outputName])
  );

  const manifest = [
    '/* Generated by pack-editor-assets.js — do not edit by hand */',
    `window.CKEDITOR_CLIENT_CSS = Object.freeze(${JSON.stringify(clientManifest)});`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(clientsOut, 'manifest.js'), manifest, 'utf8');
  console.log(
    `[pack-editor-assets] CKEditor content CSS common=${commonFiles.length} clients=${clients.length} → ${path.relative(root, outRoot)}`
  );
}

async function minifyJsText(jsText, label) {
  const result = await esbuild.transform(jsText, {
    loader: 'js',
    minify: true,
    target: 'esnext',
    legalComments: 'none',
  });
  if (typeof result.code !== 'string') {
    console.error(`[pack-editor-assets] FAIL minify JS ${label}`);
    process.exit(1);
  }
  return result.code;
}

/** Copy lang dir: .js → esbuild minify, .json → compact, other → copy. */
async function copyLangDir(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) {
    console.error(`[pack-editor-assets] missing ${srcDir}`);
    process.exit(1);
  }
  if (fs.existsSync(destDir)) fs.rmSync(destDir, { recursive: true, force: true });
  let copied = 0;
  async function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const abs = path.join(current, entry.name);
      const rel = path.relative(srcDir, abs).split(path.sep).join('/');
      if (entry.isDirectory()) {
        await walk(abs);
        continue;
      }
      const out = path.join(destDir, ...rel.split('/'));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const ext = path.extname(entry.name).toLowerCase();
      const raw = fs.readFileSync(abs, 'utf8');
      let body = raw;
      if (ext === '.js') {
        body = await minifyJsText(raw, abs);
      } else if (ext === '.json') {
        body = minifyJsonText(raw, abs);
      }
      fs.writeFileSync(out, body, 'utf8');
      copied += 1;
    }
  }
  await walk(srcDir);
  return copied;
}

async function main() {
  const {
    E6_COMMON_PATHS,
    E6_MAIN_PATHS,
    EDITOR_CSS_PATHS,
    EDITOR_DIALOG_CSS_PATHS = [],
    EDITOR_VENDOR_JS_PATHS = [],
    EDITOR_VENDOR_CSS_PATHS = [],
    MODULE_MAIN_PATHS = [],
    GLOBAL_CONTEXT_COMMON_PATHS = [],
    GLOBAL_CONTEXT_EDITOR_PATHS = [],
    COMPONENT_ESM_FILES = [],
    SINGLE_MODULE_INCLUDE_GLOBS = [],
    SINGLE_MODULE_EXCLUDE_GLOBS = [],
    SINGLE_MODULE_TEMPLATE_GLOBS = [],
  } = await import(pathToFileURL(path.join(editorRoot, 'manifest.js')).href);

  const version = readEditorVersionFromRepo(root);
  await packCkeditorContentCss();
  const outBase = path.join(root, 'public', 'assets', version);
  const jsDir = path.join(outBase, 'js');
  const cssDir = path.join(outBase, 'css');
  const vendorDir = path.join(outBase, 'vendor');
  const configDir = path.join(outBase, 'config');
  const modulesDir = path.join(outBase, 'modules');
  fs.mkdirSync(jsDir, { recursive: true });
  fs.mkdirSync(cssDir, { recursive: true });
  fs.mkdirSync(vendorDir, { recursive: true });
  fs.mkdirSync(configDir, { recursive: true });
  if (fs.existsSync(modulesDir)) {
    fs.rmSync(modulesDir, { recursive: true, force: true });
  }
  fs.mkdirSync(modulesDir, { recursive: true });

  for (const name of EDITOR_DIALOG_CSS_PATHS) {
    await packDialogModuleCss(path.join(cssDir, path.basename(name)));
  }

  function assertNoGulpPlaceholders(text, outFile) {
    if (/\$\{\{/.test(text)) {
      console.error(
        `[pack-editor-assets] leftover \${{…}}$ placeholders in ${path.relative(root, outFile)}`
      );
      process.exit(1);
    }
  }

  /** Expand globs; keep non-glob entries in list order, then sorted glob hits. */
  function resolvePathList(relPaths) {
    const out = [];
    const seen = new Set();
    for (const raw of relPaths) {
      const p = toPosix(raw);
      if (!/[*?]/.test(p)) {
        if (seen.has(p)) continue;
        seen.add(p);
        out.push(p);
        continue;
      }
      for (const hit of expandEditorGlobs([p])) {
        if (seen.has(hit)) continue;
        seen.add(hit);
        out.push(hit);
      }
    }
    return out;
  }

  /**
   * Concat sources (globs allowed), then esbuild-minify with an external .map.
   * Vendors stay as separate pre-minified copies (not passed through here).
   */
  async function concatMinify(relPaths, outFile) {
    const resolved = resolvePathList(relPaths);
    if (resolved.length === 0) {
      console.error(
        `[pack-editor-assets] FAIL: empty concat list for ${path.relative(root, outFile)}`
      );
      process.exit(1);
    }
    const parts = [];
    for (const rel of resolved) {
      const abs = resolveEditorSource(rel);
      if (!fs.existsSync(abs)) {
        console.error(`[pack-editor-assets] missing ${abs}`);
        process.exit(1);
      }
      parts.push(`\n;/* === ${rel} === */\n` + fs.readFileSync(abs, 'utf8'));
    }
    const text = parts.join('\n');
    assertNoGulpPlaceholders(text, outFile);

    const outBaseName = path.basename(outFile);
    // Minify only — do not downlevel. Slice A / modules use modern syntax that
    // older esbuild targets cannot rewrite; browsers already run this as-is.
    const result = await esbuild.transform(text, {
      loader: 'js',
      minify: true,
      sourcemap: 'external',
      sourcesContent: true,
      sourcefile: outBaseName.replace(/\.min\.js$/i, '.js'),
      target: 'esnext',
      legalComments: 'none',
    });

    const mapFile = `${outFile}.map`;
    const mapBaseName = path.basename(mapFile);
    let code = result.code || '';
    if (!code.includes('sourceMappingURL')) {
      code = `${code.replace(/\s*$/, '')}\n//# sourceMappingURL=${mapBaseName}\n`;
    }
    fs.writeFileSync(outFile, code, 'utf8');
    fs.writeFileSync(mapFile, result.map || '{}', 'utf8');
    console.log(
      `[pack-editor-assets] wrote ${path.relative(root, outFile)} (+ ${path.basename(mapFile)}) sources=${resolved.length}`
    );
  }

  /**
   * Rewrite Vite @editor/modules/… and relative middleware/redux imports
   * so packed ESM can native-import from /assets/{VERSION}/….
   */
  function rewriteEsmEditorImports(jsText) {
    const modulesBase = `/assets/${version}/modules/`;
    const reduxBase = `/assets/${version}/middleware/redux/`;
    const linkSessionCorePacked = `${modulesBase}link_session/LinkSessionCore.js`;
    let text = String(jsText).replace(
      /(['"])@editor\/modules\//g,
      `$1${modulesBase}`
    );
    // ../../../../middleware/redux/foo.js → /assets/{V}/middleware/redux/foo.js
    text = text.replace(
      /(['"])(?:\.\.\/)+middleware\/redux\//g,
      `$1${reduxBase}`
    );
    // ../../../../landing/js/session/LinkSessionCore.js → packed link_session core
    text = text.replace(
      /(['"])(?:\.\.\/)+landing\/js\/session\/LinkSessionCore\.js(['"])/g,
      `$1${linkSessionCorePacked}$2`
    );
    return text;
  }

  /**
   * Pack landing LinkSessionCore next to packed link_session/index.js
   * so UMS native-import can resolve the ESM island without Vite aliases.
   */
  function packLinkSessionCoreEsm() {
    const src = path.join(
      root,
      'src',
      'pages',
      'landing',
      'js',
      'session',
      'LinkSessionCore.js'
    );
    if (!fs.existsSync(src)) {
      console.error(`[pack-editor-assets] missing LinkSessionCore ${src}`);
      process.exit(1);
    }
    const outDir = path.join(modulesDir, 'link_session');
    fs.mkdirSync(outDir, { recursive: true });
    let text = fs.readFileSync(src, 'utf8');
    text = rewriteEsmEditorImports(text);
    const out = path.join(outDir, 'LinkSessionCore.js');
    fs.writeFileSync(out, text, 'utf8');
    console.log(
      `[pack-editor-assets] link_session LinkSessionCore → ${path.relative(root, out)}`
    );
  }

  /**
   * Pack shared RTK store + modules bridge for classic editor ESM.
   * Bundle @reduxjs/toolkit into the output — native import() cannot resolve bare package names.
   */
  async function packReduxMiddlewareEsm() {
    const srcDir = path.join(root, 'src', 'middleware', 'redux');
    const outDir = path.join(outBase, 'middleware', 'redux');
    if (fs.existsSync(outDir)) {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
    fs.mkdirSync(outDir, { recursive: true });

    const bundleEntries = [
      'moduleRuntimeBridge.js',
      'store.js',
      'modulesSlice.js',
      'pageMetaSlice.js',
      'capabilityCatalogSlice.js',
    ];
    const entryPoints = {};
    for (const name of bundleEntries) {
      const abs = path.join(srcDir, name);
      if (!fs.existsSync(abs)) {
        console.error(`[pack-editor-assets] missing redux ${abs}`);
        process.exit(1);
      }
      entryPoints[name.replace(/\.js$/, '')] = abs;
    }

    await esbuild.build({
      entryPoints,
      bundle: true,
      format: 'esm',
      platform: 'browser',
      splitting: true,
      minify: true,
      legalComments: 'none',
      outdir: outDir,
      entryNames: '[name]',
      chunkNames: 'chunks/[name]-[hash]',
      // React app loads hooks via Vite; keep react external if ever pulled in.
      external: ['react', 'react-dom', 'react-redux'],
    });

    // Thin re-exports / hooks that do not embed toolkit themselves.
    const copyOnly = ['index.js', 'useModuleLifecycle.js'];
    for (const name of copyOnly) {
      const abs = path.join(srcDir, name);
      if (!fs.existsSync(abs)) {
        console.error(`[pack-editor-assets] missing redux ${abs}`);
        process.exit(1);
      }
      let text = fs.readFileSync(abs, 'utf8');
      text = rewriteEsmEditorImports(text);
      fs.writeFileSync(path.join(outDir, name), text, 'utf8');
    }

    console.log(
      `[pack-editor-assets] redux ESM bundled=${bundleEntries.length} copy=${copyOnly.length} → ${path.relative(root, outDir)}`
    );
  }

  /** Copy BaseModule + UnifiedModuleSystem as ESM under modules/_runtime/. */
  function packRuntimeEsm() {
    const runtimeSrc = path.join(editorRoot, 'modules', '_runtime');
    const runtimeOut = path.join(modulesDir, '_runtime');
    fs.mkdirSync(runtimeOut, { recursive: true });
    let n = 0;
    for (const name of ['BaseModule.js', 'UnifiedModuleSystem.js']) {
      const abs = path.join(runtimeSrc, name);
      if (!fs.existsSync(abs)) {
        console.error(`[pack-editor-assets] missing runtime ${abs}`);
        process.exit(1);
      }
      let text = fs.readFileSync(abs, 'utf8');
      text = rewriteEsmEditorImports(text);
      fs.writeFileSync(path.join(runtimeOut, name), text, 'utf8');
      n += 1;
    }
    console.log(
      `[pack-editor-assets] runtime ESM=${n} → ${path.relative(root, runtimeOut)}`
    );
  }

  /** Copy components ESM barrel + files under modules/components/. */
  function packComponentsEsm() {
    const srcDir = path.join(editorRoot, 'modules', 'components');
    const outDir = path.join(modulesDir, 'components');
    fs.mkdirSync(outDir, { recursive: true });
    let n = 0;
    for (const name of COMPONENT_ESM_FILES) {
      const abs = path.join(srcDir, name);
      if (!fs.existsSync(abs)) {
        console.error(`[pack-editor-assets] missing component ${abs}`);
        process.exit(1);
      }
      let text = fs.readFileSync(abs, 'utf8');
      text = rewriteEsmEditorImports(text);
      fs.writeFileSync(path.join(outDir, name), text, 'utf8');
      n += 1;
    }
    console.log(
      `[pack-editor-assets] components ESM=${n} → ${path.relative(root, outDir)}`
    );
  }

  /** Copy context helpers + stores under modules/context/. */
  function packContextEsm() {
    const pairs = [
      ['helpers/context-helpers.js', 'helpers/context-helpers.js'],
      ['store/module-runtime-store.js', 'store/module-runtime-store.js'],
      ['store/template-store.js', 'store/template-store.js'],
      ['index.js', 'index.js'],
    ];
    const srcRoot = path.join(editorRoot, 'modules', 'context');
    const outRoot = path.join(modulesDir, 'context');
    let n = 0;
    for (const [rel] of pairs) {
      const abs = path.join(srcRoot, ...rel.split('/'));
      if (!fs.existsSync(abs)) {
        console.error(`[pack-editor-assets] missing context ${abs}`);
        process.exit(1);
      }
      const out = path.join(outRoot, ...rel.split('/'));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      let text = fs.readFileSync(abs, 'utf8');
      text = rewriteEsmEditorImports(text);
      fs.writeFileSync(out, text, 'utf8');
      n += 1;
    }
    console.log(
      `[pack-editor-assets] context ESM=${n} → ${path.relative(root, outRoot)}`
    );
  }

  function packSingleModuleTree() {
    const modulesRoot = path.join(editorRoot, 'modules');
    const include = SINGLE_MODULE_INCLUDE_GLOBS.map((g) => toPosix(g));
    const exclude = SINGLE_MODULE_EXCLUDE_GLOBS.map((g) => `!${toPosix(g)}`);
    const files = expandEditorGlobs([...include, ...exclude], {
      baseAbs: modulesRoot,
    });
    let copied = 0;
    const contextDestPaths = [];
    for (const rel of files) {
      const abs = path.join(modulesRoot, ...rel.split('/'));
      const destRel = stripModuleSourceRoot(rel);
      if (!destRel) continue;
      const out = path.join(modulesDir, ...destRel.split('/'));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      if (path.extname(abs).toLowerCase() === '.js') {
        let text = fs.readFileSync(abs, 'utf8');
        text = rewriteEsmEditorImports(text);
        fs.writeFileSync(out, text, 'utf8');
      } else {
        fs.copyFileSync(abs, out);
      }
      if (/(?:^|\/)context\.js$/i.test(destRel)) {
        contextDestPaths.push(destRel);
      }
      copied += 1;
    }
    // Boot prod path: native-import these after ContextHelpers.
    const ctxIndexOut = path.join(modulesDir, 'context', '_context_index.json');
    fs.mkdirSync(path.dirname(ctxIndexOut), { recursive: true });
    fs.writeFileSync(
      ctxIndexOut,
      JSON.stringify(contextDestPaths.sort((a, b) => a.localeCompare(b)), null, 2),
      'utf8'
    );
    console.log(
      `[pack-editor-assets] single_module files=${copied} context.js=${contextDestPaths.length} → ${path.relative(root, modulesDir)}`
    );
    return copied;
  }

  function packTemplates() {
    const modulesRoot = path.join(editorRoot, 'modules');
    // Template packaging must remain complete even when the optional single-module
    // copy list is intentionally disabled during a staged migration.
    const templateGlobs = SINGLE_MODULE_TEMPLATE_GLOBS.length > 0 ?
      SINGLE_MODULE_TEMPLATE_GLOBS :
      ['**/template.html'];
    const files = expandEditorGlobs(templateGlobs, {
      baseAbs: modulesRoot,
    });
    let bundle = `<!-- Module Template Bundle - Auto-generated -->\n`;
    bundle += `<!-- Templates: ${files.length} -->\n\n`;
    const templates = {};
    for (const rel of files) {
      const abs = path.join(modulesRoot, ...rel.split('/'));
      const tplPath = normalizeTemplatePath(abs);
      const content = fs.readFileSync(abs, 'utf8');
      templates[tplPath] = content;
      bundle += `<template data-template-path="${tplPath}">\n`;
      bundle += content;
      bundle += `\n</template>\n\n`;
    }
    const out = path.join(modulesDir, 'templates.html');
    fs.writeFileSync(out, bundle, 'utf8');
    console.log(
      `[pack-editor-assets] wrote ${path.relative(root, out)} templates=${files.length}`
    );
    const moduleOut = path.join(modulesDir, 'templates.js');
    const source = [
      '// Module template map - auto-generated by pack-editor-assets.js',
      `export const templates = Object.freeze(${JSON.stringify(templates, null, 2)});`,
      'export default templates;',
      ''
    ].join('\n');
    fs.writeFileSync(moduleOut, source, 'utf8');
    console.log(
      `[pack-editor-assets] wrote ${path.relative(root, moduleOut)} templates=${files.length}`
    );
  }

  await concatMinify(E6_COMMON_PATHS, path.join(jsDir, 'e6_common.min.js'));
  await concatMinify(E6_MAIN_PATHS, path.join(jsDir, 'e6_main.min.js'));

  await concatMinify(
    MODULE_MAIN_PATHS,
    path.join(modulesDir, 'module_main.min.js')
  );
  // Classic global_context_*.min.js retired — contexts load via ensureContextEsm.
  if (GLOBAL_CONTEXT_COMMON_PATHS.length > 0) {
    await concatMinify(
      GLOBAL_CONTEXT_COMMON_PATHS,
      path.join(modulesDir, 'global_context_common.min.js')
    );
  }
  if (GLOBAL_CONTEXT_EDITOR_PATHS.length > 0) {
    await concatMinify(
      GLOBAL_CONTEXT_EDITOR_PATHS,
      path.join(modulesDir, 'global_context_editor.min.js')
    );
  }
  await packReduxMiddlewareEsm();
  packRuntimeEsm();
  packComponentsEsm();
  packContextEsm();
  packLinkSessionCoreEsm();
  packSingleModuleTree();
  packTemplates();

  for (const rel of EDITOR_VENDOR_JS_PATHS) {
    const abs = resolveEditorSource(rel);
    if (!fs.existsSync(abs)) {
      console.error(`[pack-editor-assets] missing vendor ${abs}`);
      process.exit(1);
    }
    const name = path.basename(rel);
    fs.copyFileSync(abs, path.join(vendorDir, name));
    console.log(
      `[pack-editor-assets] wrote ${path.relative(root, path.join(vendorDir, name))}`
    );
  }

  for (const rel of EDITOR_VENDOR_CSS_PATHS) {
    const abs = resolveEditorSource(rel);
    if (!fs.existsSync(abs)) {
      console.error(`[pack-editor-assets] missing vendor css ${abs}`);
      process.exit(1);
    }
    const name = path.basename(rel);
    fs.copyFileSync(abs, path.join(vendorDir, name));
    console.log(
      `[pack-editor-assets] wrote ${path.relative(root, path.join(vendorDir, name))}`
    );
  }

  for (const rel of EDITOR_CSS_PATHS) {
    if (EDITOR_VENDOR_CSS_PATHS.includes(rel)) continue;
    const abs = resolveEditorSource(rel);
    if (!fs.existsSync(abs)) {
      console.error(`[pack-editor-assets] missing ${abs}`);
      process.exit(1);
    }
    const name = path.basename(rel);
    const outFile = path.join(cssDir, name);
    let text = fs.readFileSync(abs, 'utf8');
    text = rewriteCssAssetUrls(text);
    text = await minifyCssText(text, abs);
    fs.writeFileSync(outFile, text, 'utf8');
    console.log(`[pack-editor-assets] wrote ${path.relative(root, outFile)}`);
  }

  const booksSrc = path.join(configRoot, 'books');
  const journalsSrc = path.join(configRoot, 'journals');
  const booksOut = path.join(configDir, 'books');
  const journalsOut = path.join(configDir, 'journals');
  if (fs.existsSync(booksOut)) fs.rmSync(booksOut, { recursive: true, force: true });
  if (fs.existsSync(journalsOut)) {
    fs.rmSync(journalsOut, { recursive: true, force: true });
  }
  const booksCount = copyClientconfigTree(booksSrc, booksOut);
  const journalsCount = copyClientconfigTree(journalsSrc, journalsOut);
  console.log(
    `[pack-editor-assets] config books=${booksCount} journals=${journalsCount} → ${path.relative(root, configDir)}`
  );

  const langSrc = path.join(editorRoot, 'js', 'lang');
  const langOut = path.join(configDir, 'lang');
  const langCount = await copyLangDir(langSrc, langOut);
  console.log(
    `[pack-editor-assets] lang=${langCount} → ${path.relative(root, langOut)}`
  );

  const imagesSrc = path.join(assetsRoot, 'images');
  const imagesOut = path.join(root, 'public', 'assets', 'images');
  const imagesCount = copyDirMerge(imagesSrc, imagesOut);
  console.log(
    `[pack-editor-assets] images=${imagesCount} → ${path.relative(root, imagesOut)}`
  );
  const mainPageSrc = path.join(imagesSrc, 'svg', 'mainPage');
  const mainPageFiles = fs.existsSync(mainPageSrc)
    ? fs.readdirSync(mainPageSrc).filter((name) =>
        fs.statSync(path.join(mainPageSrc, name)).isFile()
      ).length
    : 0;
  if (imagesCount === 0 || mainPageFiles === 0) {
    console.error(
      `[pack-editor-assets] FAIL: src/assets/images empty or missing svg/mainPage (images=${imagesCount}, mainPage=${mainPageFiles}) — restore binaries before packing`
    );
    process.exit(1);
  }

  const fontsSrc = path.join(assetsRoot, 'fonts');
  const fontsOut = path.join(root, 'public', 'assets', 'images', 'fonts');
  const fontsCount = copyDirAllFiles(fontsSrc, fontsOut);
  console.log(
    `[pack-editor-assets] fonts=${fontsCount} → ${path.relative(root, fontsOut)}`
  );

  // Required by src/pages/editor/_CSS_UI/main.css @font-face URLs.
  const requiredFonts = [
    'fonts-open/OpenSans-Regular.ttf',
    'fonts-open/OpenSans-Bold.ttf',
    'fonts-open/OpenSans-Italic.ttf',
    'fonts-open/OpenSans-BoldItalic.ttf',
    'fonts-open/OpenSans-SemiBold.ttf',
    'Inter/Inter-VariableFont_slnt,wght.ttf',
  ];
  const missingRequired = requiredFonts.filter(
    (rel) => !fs.existsSync(path.join(fontsOut, ...rel.split('/')))
  );
  if (missingRequired.length > 0) {
    console.error(
      `[pack-editor-assets] FAIL: required editor fonts missing under ${path.relative(root, fontsOut)}:\n  - ${missingRequired.join('\n  - ')}`
    );
    process.exit(1);
  }

  for (const optionalDir of ['font-lato', 'fontawesome', 'font-awesome']) {
    const abs = path.join(fontsOut, optionalDir);
    const hasFiles =
      fs.existsSync(abs) &&
      walkFiles(abs).length > 0;
    if (!hasFiles) {
      console.warn(
        `[pack-editor-assets] WARNING: optional fonts/${optionalDir} empty — unused by packed main.css today`
      );
    }
  }

  console.log(`[pack-editor-assets] VERSION=${version}`);
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
