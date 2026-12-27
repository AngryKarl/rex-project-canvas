import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const read = (file) => readFileSync(file, 'utf8')
const json = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
const { version, license = 'UNLICENSED' } = JSON.parse(read('package.json'))
const board = '@rex/project-canvas-board'

for (const dir of ['dist', 'out']) rmSync(dir, { recursive: true, force: true })
for (const dir of ['dist/locale', 'dist/canvas/locale', 'out']) mkdirSync(dir, { recursive: true })

const assets = {
  './package.json': './package.json',
  './icon': './icon.svg',
  './locale/*.json': './locale/*.json',
}
const hostOptions = { platform: 'node', format: 'esm', minify: false }
function hostModule(name, code) {
  const digest = createHash('sha256').update(code).digest('hex').slice(0, 16)
  const file = './' + name + '-' + digest + '.js'
  writeFileSync('dist/' + file, code)
  return file
}
const guard = await bundle('src/guard.ts', hostOptions)
const guardFile = hostModule('guard', guard.code)
const calcPreset = await bundle('src/calculator-preset.ts', {
  ...hostOptions,
  define: { GUARD_FILE: JSON.stringify(guardFile) },
})
const calcPresetFile = hostModule('calc-preset', calcPreset.code)
json('dist/package.json', {
  name: '@rex/project-canvas',
  version,
  type: 'module',
  license,
  engines: { dsh: '>=0.3.0-rc.2 <0.5.0', node: '>=24.16.0' },
  exports: {
    ...assets,
    './guard': guardFile,
    './canvas': './canvas/index.js',
    './canvas/package.json': './canvas/package.json',
    './canvas/icon': './canvas/icon.svg',
    './canvas/locale/*.json': './canvas/locale/*.json',
    './canvas/client': './canvas/client.js',
  },
  dsh: { bundle: { patch: './cordis.patch.yml' } },
})
json('dist/canvas/package.json', {
  name: board,
  version,
  type: 'module',
  license,
  exports: { '.': './index.js', ...assets, './client': './client.js' },
  dsh: {
    client: {
      platform: 'web',
      immediately: true,
      inject: [
        '@deepseek-ai/dsh-client-ui-layout',
        '@deepseek-ai/dsh-client-ui-workspace',
        '@deepseek-ai/dsh-api-session-controller',
        '@deepseek-ai/dsh-api-workspace-controller',
        '@deepseek-ai/dsh-client-ui-conversation',
      ],
    },
  },
})
writeFileSync(
  'dist/cordis.patch.yml',
  `- insert:
    - id: rex-canvas-preset
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: rex-canvas
        name: REX Canvas
        description: Text responses for project cards and reviews
        order: 90
        plugins:
          - id: rex-text-only
            name: '@rex/project-canvas/guard'
    - id: rex-canvas-calc-preset
      name: ${calcPresetFile}
    - id: rex-project-canvas
      name: ./canvas/index.js
`,
)
writeFileSync('dist/canvas/index.js', 'export function apply(){}\n')
copyFileSync('LICENSE', 'dist/LICENSE')

const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="15" fill="#08765b"/>
  <path d="M16 32h6c11 0 5-16 17-16h8M22 32c11 0 5 16 17 16h8" fill="none" stroke="#9ff1c9" stroke-width="4"/>
  <g fill="white">
    <rect x="8" y="24" width="16" height="16" rx="5"/>
    <rect x="39" y="9" width="16" height="14" rx="4"/>
    <rect x="39" y="41" width="16" height="14" rx="4"/>
  </g>
</svg>\n`
for (const dir of ['dist', 'dist/canvas']) {
  writeFileSync(`${dir}/icon.svg`, icon)
  json(`${dir}/locale/en.json`, {
    name: 'REX Project Canvas',
    description: 'Turn a goal into connected tasks and review their results on one canvas.',
  })
  json(`${dir}/locale/zh.json`, {
    name: 'REX 项目画布',
    description: '把目标拆成相互关联的任务，在同一张画布上检查进展和成果。',
  })
}

async function bundle(entry, options = {}) {
  const { outputFiles, metafile } = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    metafile: true,
    platform: 'browser',
    target: 'chrome120',
    format: 'iife',
    jsx: 'transform',
    minify: true,
    legalComments: 'none',
    loader: { '.css': 'text' },
    define: { 'process.env.NODE_ENV': '"production"' },
    ...options,
  })
  return { code: outputFiles[0].text, inputs: Object.keys(metafile.inputs) }
}

const client = await bundle('src/client.tsx', { globalName: 'REXEntry', external: ['react', 'react-dom'] })
const demo = await bundle('src/standalone.tsx')
// Keep host imports inside the factory so the bundle resolves React from the host.
writeFileSync(
  'dist/canvas/client.js',
  `window.__ModuleLoader__.load({id:"${board}",factory:(require)=>{${client.code};return REXEntry}});\n`,
)

// Collect notices from the bundled dependency trees, including nested or scoped packages.
const dependencies = new Set()
for (const input of [...client.inputs, ...demo.inputs]) {
  const match = input.replaceAll('\\', '/').match(/^(?:.*\/)?node_modules\/(?:@[^/]+\/)?[^/]+/)
  if (match) dependencies.add(match[0])
}
const notices =
  read('LICENSE') +
  '\n\n' +
  [...dependencies]
    .sort()
    .map((dir) => {
      const pkg = JSON.parse(read(`${dir}/package.json`))
      const files = readdirSync(dir)
        .filter((name) => /^licen[cs]e(?:[.-].*)?$/i.test(name))
        .sort()
      if (!files.length) throw new Error(`Missing license for ${pkg.name}`)
      return [`${pkg.name}@${pkg.version}`, ...files.map((file) => read(`${dir}/${file}`).trim())].join(
        '\n\n',
      )
    })
    .join('\n\n---\n\n') +
  '\n'
writeFileSync('dist/THIRD_PARTY_NOTICES.txt', notices)

const escapeText = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const inlineScript = demo.code.replace(/<\/script/gi, (tag) => '<\\/' + tag.slice(2))
writeFileSync(
  'out/try.html',
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>REX Project Canvas</title>
<style>html,body,#root{height:100%;margin:0}</style>
</head>
<body>
<div id="root"></div>
<template id="third-party-notices">${escapeText(notices)}</template>
<script>${inlineScript}</script>
</body>
</html>
`,
)

const pack = ['pack', './dist', '--pack-destination', 'out', '--ignore-scripts', '--offline']
if (process.env.npm_execpath)
  execFileSync(process.execPath, [process.env.npm_execpath, ...pack], { stdio: 'inherit' })
else execFileSync('npm', pack, { stdio: 'inherit' })
const files = [`rex-project-canvas-${version}.tgz`, 'try.html']
writeFileSync(
  'out/SHA256SUMS',
  files
    .map((name) => {
      const hash = createHash('sha256')
        .update(readFileSync(`out/${name}`))
        .digest('hex')
      return `${hash}  ${name}\n`
    })
    .join(''),
)
