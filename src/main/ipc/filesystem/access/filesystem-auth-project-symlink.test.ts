import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as AutomaticLoadPathText from './automatic-load-path-text'

import type { Store } from '../../../persistence/loading-store/store'
import type { Repo } from '../../../../shared/repository/repo-types'

/** Paths containing these markers stand in for Windows-only refused targets on any host. */
const refused = vi.hoisted(() => ({ device: '__device__', share: '__share__' }))

vi.mock('./automatic-load-path-text', async (importOriginal) => {
  const actual = await importOriginal<typeof AutomaticLoadPathText>()
  return {
    ...actual,
    isDeviceNamespacePath: (path: string) =>
      path.includes(refused.device) || actual.isDeviceNamespacePath(path),
    isNetworkSharePath: (path: string) =>
      path.includes(refused.share) || actual.isNetworkSharePath(path)
  }
})

const { PATH_ACCESS_DENIED_MESSAGE, resolveAuthorizedPath } = await import('./filesystem-auth')

const scratchDirs: string[] = []

type Fixture = { repo: string; outside: string; link: string }

/** <scratch>/repo/skills/linked -> <scratch>/outside, holding SKILL.md. */
async function makeFixture(outsideName = 'outside'): Promise<Fixture> {
  const scratch = await mkdtemp(join(await realpath(tmpdir()), 'orca-project-symlink-'))
  scratchDirs.push(scratch)
  const repo = join(scratch, 'repo')
  const outside = join(scratch, outsideName)
  await mkdir(join(repo, 'skills'), { recursive: true })
  await mkdir(outside)
  await writeFile(join(outside, 'SKILL.md'), '# skill\n')
  const link = join(repo, 'skills', 'linked')
  await symlink(outside, link)
  return { repo, outside, link }
}

function makeStore(repoPaths: string[]): Store {
  const repos: Repo[] = repoPaths.map((path, index) => ({
    id: `symlink-repo-${index}-${path}`,
    path,
    displayName: 'workspace',
    badgeColor: '#000000',
    addedAt: 1,
    kind: 'folder'
  }))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the guard reads only these five accessors; Store is a class, so a structural double cannot satisfy it without the cast.
  return {
    getRepos: () => repos,
    getProjects: () => [],
    getProjectGroups: () => [],
    getFolderWorkspaces: () => [],
    getSettings: () => ({})
  } as unknown as Store
}

afterEach(async () => {
  await Promise.all(scratchDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('resolveAuthorizedPath through a project link that leads outside', () => {
  let fixture: Fixture
  beforeEach(async () => {
    fixture = await makeFixture()
  })

  it('resolves an existing file and the folder to their real targets', async () => {
    const store = makeStore([fixture.repo])
    await expect(resolveAuthorizedPath(join(fixture.link, 'SKILL.md'), store)).resolves.toBe(
      join(fixture.outside, 'SKILL.md')
    )
    await expect(resolveAuthorizedPath(fixture.link, store)).resolves.toBe(fixture.outside)
  })

  it('resolves a new file and a new nested folder inside the link', async () => {
    const store = makeStore([fixture.repo])
    await expect(resolveAuthorizedPath(join(fixture.link, 'new.md'), store)).resolves.toBe(
      join(fixture.outside, 'new.md')
    )
    await expect(resolveAuthorizedPath(join(fixture.link, 'a', 'b.md'), store)).resolves.toBe(
      join(fixture.outside, 'a', 'b.md')
    )
  })

  it('a rename keeps the leaf but resolves its linked parent', async () => {
    const store = makeStore([fixture.repo])
    await expect(
      resolveAuthorizedPath(join(fixture.link, 'SKILL.md'), store, { preserveSymlink: true })
    ).resolves.toBe(join(fixture.outside, 'SKILL.md'))
  })

  it('still refuses the outside path named directly', async () => {
    const store = makeStore([fixture.repo])
    await expect(resolveAuthorizedPath(join(fixture.outside, 'SKILL.md'), store)).rejects.toThrow(
      PATH_ACCESS_DENIED_MESSAGE
    )
  })

  it('still refuses a dangling link, as a read and as a write through it', async () => {
    const store = makeStore([fixture.repo])
    const dangling = join(fixture.repo, 'skills', 'dangling')
    await symlink(join(fixture.outside, 'missing-dir'), dangling)
    await expect(resolveAuthorizedPath(dangling, store)).rejects.toThrow(PATH_ACCESS_DENIED_MESSAGE)
    await expect(resolveAuthorizedPath(join(dangling, 'new.md'), store)).rejects.toThrow(
      PATH_ACCESS_DENIED_MESSAGE
    )
  })

  it('does not follow links under a caller-only root such as chat scratch', async () => {
    await expect(
      resolveAuthorizedPath(join(fixture.link, 'SKILL.md'), makeStore([]), {
        extraRoots: [fixture.repo]
      })
    ).rejects.toThrow(PATH_ACCESS_DENIED_MESSAGE)
  })

  it('does not follow links under an exact root', async () => {
    const store = makeStore([])
    const exactRoot = join(fixture.repo, 'skills')
    await expect(
      resolveAuthorizedPath(join(fixture.link, 'SKILL.md'), store, { exactRoots: [exactRoot] })
    ).rejects.toThrow(PATH_ACCESS_DENIED_MESSAGE)
  })
})

describe('refused link targets', () => {
  for (const marker of [refused.device, refused.share]) {
    it(`refuses a link to a ${marker} target`, async () => {
      const fixture = await makeFixture(marker)
      await expect(
        resolveAuthorizedPath(join(fixture.link, 'SKILL.md'), makeStore([fixture.repo]))
      ).rejects.toThrow(PATH_ACCESS_DENIED_MESSAGE)
    })
  }
})
