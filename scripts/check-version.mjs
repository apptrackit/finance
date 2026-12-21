import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'

const releaseFiles = new Set(['package.json', 'package-lock.json', 'README.md', 'CHANGELOG.md'])

function parts(version) {
  if (typeof version !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error(`Expected MAJOR.MINOR.PATCH, got ${version}`)
  }
  return version.split('.').map(BigInt)
}

export function checkVersion(pkg, lock, base, target, branch, files = []) {
  const version = pkg.version
  if (lock.version !== version || lock.packages?.['']?.version !== version) {
    throw new Error(`Both root versions in package-lock.json must match package.json (${version})`)
  }
  if (target?.startsWith('epic/')) {
    if (version !== base.pkg.version) throw new Error('Keep the epic version unchanged until integration into main')
    return
  }
  parts(version)
  if (!base) return // Push, manual run or merge group: check the resulting manifests only.

  const previous = base.pkg.version
  const [major, minor, patch] = parts(previous)
  const release = /^task\/[1-9]\d*-v(\d+)-(\d+)-release$/.exec(branch)
  if (!release) {
    const expected = `${major}.${minor}.${patch + 1n}`
    if (version !== expected) {
      throw new Error(`Base ${previous}, PR ${version}. Set package.json and both root lockfile versions to ${expected}. Only dedicated release PRs may change milestones.`)
    }
    return
  }

  if (version !== `${release[1]}.${release[2]}.0` ||
      (version !== `${major}.${minor + 1n}.0` && version !== `${major + 1n}.0.0`)) {
    throw new Error(`Release must match ${branch} and set ${major}.${minor + 1n}.0 or ${major + 1n}.0.0`)
  }
  const unexpected = files.filter(file => !releaseFiles.has(file))
  if (unexpected.length) throw new Error(`Unexpected release changes: ${unexpected.join(', ')}`)
  const expectedLock = structuredClone(base.lock)
  expectedLock.version = version
  expectedLock.packages[''].version = version
  if (!isDeepStrictEqual(pkg, { ...base.pkg, version }) || !isDeepStrictEqual(lock, expectedLock)) {
    throw new Error('Release PRs may only change versions in the manifests')
  }
}

if (import.meta.main) {
  const [, , ref, target, branch] = process.argv
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'))
  const base = ref && {
    pkg: JSON.parse(git('show', `${ref}:package.json`)),
    lock: JSON.parse(git('show', `${ref}:package-lock.json`)),
  }
  const files = ref ? git('diff', '--name-only', '--no-renames', '-z', ref).split('\0').filter(Boolean) : []
  checkVersion(pkg, lock, base, target, branch, files)
  console.log(`Validated application version ${pkg.version}${base ? ' against ' + base.pkg.version : ''}`)
}
