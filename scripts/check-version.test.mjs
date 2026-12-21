import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkVersion } from './check-version.mjs'

function manifests(version) {
  return { pkg: { version }, lock: { version, packages: { '': { version } } } }
}

function validate(previous, next, branch = 'feature/1-example', target = 'main', files = []) {
  const { pkg, lock } = manifests(next)
  checkVersion(pkg, lock, manifests(previous), target, branch, files)
}

test('increment patches numerically and start at one after a milestone', () => {
  validate('4.4.1', '4.4.2')
  validate('4.4.9', '4.4.10')
  validate('4.5.0', '4.5.1')
})

test('ordinary PRs reject stale, lower, skipped and milestone versions', () => {
  for (const next of ['4.4.2', '4.4.1', '4.4.4', '4.5.0', '5.0.0']) {
    assert.throws(() => validate('4.4.2', next), /4\.4\.3/)
  }
})

test('require canonical numeric versions even outside PRs', () => {
  for (const next of ['4.4', '4.4.01', '4.4.1-beta', 'v4.4.1', undefined, 4]) {
    const { pkg, lock } = manifests(next)
    assert.throws(() => checkVersion(pkg, lock), /MAJOR/)
  }
})

test('both lockfile entries must match the root package', () => {
  const { pkg, lock } = manifests('4.4.1')
  checkVersion(pkg, lock)
  assert.throws(() => checkVersion(pkg, { ...lock, version: '4.4' }), /lock/)
  assert.throws(() => checkVersion(pkg, { ...lock, packages: {} }), /lock/)
})

test('only the final epic integration bumps the patch', () => {
  validate('4.4.3', '4.4.3', 'task/1-example', 'epic/2-example')
  assert.throws(() => validate('4.4.3', '4.4.4', 'task/1-example', 'epic/2-example'), /epic/)
  validate('4.4.3', '4.4.4', 'epic/2-example')
})

test('dedicated milestone branches must match the next minor or major with patch zero', () => {
  validate('4.4.17', '4.5.0', 'task/2-v4-5-release')
  validate('4.4.17', '5.0.0', 'task/3-v5-0-release')
  for (const next of ['4.4.18', '4.5.1', '5.0.0']) {
    assert.throws(() => validate('4.4.17', next, 'task/2-v4-5-release'), /Release/)
  }
  assert.throws(() => validate('4.4.17', '4.6.0', 'task/2-v4-6-release'), /Release/)
  assert.throws(() => validate('4.4.17', '5.1.0', 'task/2-v5-1-release'), /Release/)
})

test('release PRs cannot bundle feature or dependency changes', () => {
  const branch = 'task/2-v4-5-release'
  assert.throws(() => validate('4.4.17', '4.5.0', branch, 'main', ['api/src/index.ts']), /Unexpected/)
  const { pkg, lock } = manifests('4.5.0')
  const base = manifests('4.4.17')
  assert.throws(() => checkVersion({ ...pkg, scripts: {} }, lock, base, 'main', branch), /manifests/)
  assert.throws(() => checkVersion(pkg, { ...lock, extra: true }, base, 'main', branch), /manifests/)
})
