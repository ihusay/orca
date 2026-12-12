import { useMemo } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useUserManagedRepos } from '@/store/repos/user-managed-repos'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { withoutHiddenLocalRepos } from './visible-workspace-host-ids'

/** The repos Settings lists: the user's own, without this computer's while it is hidden. */
export function useSettingsVisibleRepos(): readonly Repo[] {
  const repos = useUserManagedRepos()
  const settings = useAppStoreKey('settings')
  return useMemo(() => withoutHiddenLocalRepos(repos, settings), [repos, settings])
}
