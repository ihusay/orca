// Runs the manual build workflow's own shell steps, with only `gh` replaced: publishing must never
// move a tag, overwrite a full release, or go on when a lookup failed.
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const {
  concurrency: runConcurrency,
  jobs,
  permissions: rootPermissions
} = parse(
  readFileSync(
    fileURLToPath(new URL('../../../../.github/workflows/build-manual.yml', import.meta.url)),
    'utf8'
  )
)
const step = (job, name) => {
  const found = jobs[job].steps.find((candidate) => candidate.name?.startsWith(name))
  if (!found) {
    throw new Error(`${job} has no step "${name}"`)
  }
  return found
}

const SHA = 'a'.repeat(40)
const FAKE_GH = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$GH_LOG"
case "$*" in
  *matching-refs*)
    [[ "$FAKE_LOOKUP" == fails ]] && exit 1
    # GitHub answers with every ref that starts with the tag; --jq keeps the one it names.
    for ref in $FAKE_REFS; do
      if [[ "$*" != *'select(.ref == '* || "$*" == *"\\"$ref\\""* ]]; then echo "$ref"; fi
    done ;;
  "api repos/"*"/commits/"*) printf '%s' "$FAKE_TAG_SHA" ;;
  "release view"*--json*) printf '%s' "$FAKE_PRERELEASE" ;;
  "release view"*) [[ -n "$FAKE_PRERELEASE" ]] ;;
esac
`

let dir
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'orca-build-manual-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function run(script, env) {
  const { status, stdout, stderr } = spawnSync('bash', ['-c', script], {
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: dir, RUNNER_TEMP: dir, ...env }
  })
  return { ok: status === 0, output: stdout + stderr }
}

function publish({ tag = 'v1', files = ['orca.exe'], ...fake } = {}) {
  const bin = join(dir, 'bin')
  const log = join(dir, 'gh.log')
  mkdirSync(bin)
  mkdirSync(join(dir, 'release-assets'))
  files.forEach((name) => writeFileSync(join(dir, 'release-assets', name), ''))
  writeFileSync(join(bin, 'gh'), FAKE_GH)
  chmodSync(join(bin, 'gh'), 0o755)
  writeFileSync(log, '')
  const result = run(step('publish-release', 'Create or update').run, {
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    GH_LOG: log,
    GITHUB_REPOSITORY: 'someone/orca',
    GITHUB_SHA: SHA,
    GITHUB_RUN_NUMBER: '7',
    INPUT_TAG: tag,
    ...fake
  })
  const published = readFileSync(log, 'utf8')
    .split('\n')
    .filter((call) => /^release (create|upload)/.test(call))
  return { ...result, published }
}

const existing = { FAKE_REFS: 'refs/tags/v1 refs/tags/v10', FAKE_TAG_SHA: SHA }

describe.skipIf(process.platform === 'win32')('publishing the built installers', () => {
  it('makes a pre-release of the built commit, naming the tag itself when none is given', () => {
    const { ok, published } = publish({ tag: '' })
    expect(ok).toBe(true)
    expect(published).toHaveLength(1)
    expect(published[0]).toMatch(/^release create manual-aaaaaaa-7 /)
    expect(published[0]).toContain(`--target ${SHA} --prerelease`)
  })

  it('takes a tag as new when only a longer one exists', () => {
    const { ok, published } = publish({ FAKE_REFS: 'refs/tags/v10', FAKE_TAG_SHA: 'b'.repeat(40) })
    expect(ok).toBe(true)
    expect(published[0]).toMatch(/^release create v1 /)
  })

  it('adds files to a pre-release of the same commit', () => {
    const { ok, published } = publish({ ...existing, FAKE_PRERELEASE: 'true' })
    expect(ok).toBe(true)
    expect(published).toEqual([
      'release upload v1 --repo someone/orca release-assets/orca.exe --clobber'
    ])
  })

  it.each([
    ['the tag is on another commit', { ...existing, FAKE_TAG_SHA: 'b'.repeat(40) }],
    ['the release is a full one', { ...existing, FAKE_PRERELEASE: 'false' }],
    ['a release exists whose tag was not found', { FAKE_PRERELEASE: 'true' }],
    ['the tag lookup fails', { FAKE_LOOKUP: 'fails' }],
    ['the tag reads as an option', { tag: '--clobber' }],
    ['nothing was built', { files: [] }]
  ])('publishes nothing when %s', (_reason, args) => {
    expect(publish(args)).toMatchObject({ ok: false, published: [] })
  })
})

describe.skipIf(process.platform === 'win32')('building', () => {
  const signing = {
    ORCA_ANDROID_KEYSTORE_BASE64: Buffer.from('the key').toString('base64'),
    ORCA_ANDROID_KEYSTORE_PASSWORD: 'secret',
    ORCA_ANDROID_KEY_ALIAS: 'orca',
    ORCA_ANDROID_KEY_PASSWORD: 'secret'
  }
  const unset = Object.fromEntries(Object.keys(signing).map((name) => [name, '']))
  const buildApk = (secrets) => {
    mkdirSync(join(dir, 'android'))
    // Tells what Gradle was given: its arguments, the key file's content and the encoded copy.
    writeFileSync(
      join(dir, 'android', 'gradlew'),
      `#!/bin/sh
echo "built $* key=$(cat "\${ORCA_ANDROID_KEYSTORE_PATH:-/dev/null}") left=$ORCA_ANDROID_KEYSTORE_BASE64."
`,
      { mode: 0o755 }
    )
    return run(step('build-android', 'Build Android release APK').run, {
      ...secrets,
      ANDROID_ABI: 'arm64-v8a',
      ANDROID_VARIANT: 'preview'
    })
  }

  it('signs with the release key, hides its encoded copy from Gradle and deletes the file', () => {
    const { ok, output } = buildApk(signing)
    expect(ok).toBe(true)
    expect(output).toContain('-PreactNativeArchitectures=arm64-v8a key=the key left=.')
    const keystore = join(dir, 'orca-release.keystore')
    expect(existsSync(keystore)).toBe(true)
    const cleanup = step('build-android', 'Remove decoded keystore')
    expect(cleanup.if).toBe('always()')
    expect(run(cleanup.run, {}).ok).toBe(true)
    expect(existsSync(keystore)).toBe(false)
  })

  it('still builds, without a release key, when no signing secret is set', () => {
    const { ok, output } = buildApk(unset)
    expect(ok).toBe(true)
    expect(output).toContain('-PreactNativeArchitectures=arm64-v8a key= left=.')
  })

  it('refuses a half-configured signing key instead of signing with the debug one', () => {
    const { ok, output } = buildApk({ ...unset, ORCA_ANDROID_KEY_ALIAS: 'orca' })
    expect(ok).toBe(false)
    expect(output).not.toContain('built')
  })

  it.each(['build-win', 'build-mac'])('takes only a real version number in %s', (job) => {
    const { run: script } = step(job, 'Override desktop app version')
    const manifest = join(dir, 'package.json')
    const version = () => JSON.parse(readFileSync(manifest, 'utf8')).version
    writeFileSync(manifest, '{"version":"1.0.0"}')
    expect(run(script, { APP_VERSION: 'latest' }).ok).toBe(false)
    expect(version()).toBe('1.0.0')
    expect(run(script, { APP_VERSION: '1.4.328-dev.2' }).ok).toBe(true)
    expect(version()).toBe('1.4.328-dev.2')
  })
})

describe('when the publishing job runs', () => {
  const { concurrency, if: when, needs, permissions } = jobs['publish-release']
  const runs = (inputs, ...results) =>
    runInNewContext(when.replace(/^\$\{\{|\}\}$/g, '').replaceAll('needs.*.result', 'results'), {
      always: () => true,
      contains: (list, item) => list.includes(item),
      inputs,
      results
    })

  it('publishes only when asked to, and only if no chosen build failed', () => {
    const win = { create_release: true, build_win: true }
    expect(runs(win, 'success', 'skipped', 'skipped')).toBe(true)
    expect(runs({ ...win, create_release: false }, 'success', 'success', 'success')).toBe(false)
    expect(runs(win, 'success', 'failure', 'skipped')).toBe(false)
    expect(runs(win, 'success', 'cancelled', 'skipped')).toBe(false)
    expect(runs({ create_release: true }, 'skipped', 'skipped', 'skipped')).toBeFalsy()
    expect(needs).toEqual(['build-win', 'build-mac', 'build-android'])
  })

  it('cancels no waiting run, and publishes in turn whatever tag each names', () => {
    expect(runConcurrency).toMatchObject({ 'cancel-in-progress': false, queue: 'max' })
    expect(concurrency).toEqual({
      group: 'build-manual-release',
      'cancel-in-progress': false,
      queue: 'max'
    })
  })

  it('gives write access to no other job', () => {
    expect(rootPermissions).toEqual({ contents: 'read' })
    expect(permissions).toEqual({ contents: 'write' })
    for (const job of needs) {
      expect(jobs[job].permissions).toBeUndefined()
    }
  })
})
