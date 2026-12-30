/**
 * PearlAccountPage — 1:1 mirror of Vue frontend/src/ui/pearl/components/account/PearlAccountPage.vue.
 * Docks title + actions into PearlWorkspaceShell's sticky header bar.
 */
import type { ReactNode } from 'react'
import { useWorkspaceHeader } from '@/app/PearlWorkspaceShell'

export function PearlAccountPage({
  title,
  actions,
  children,
}: {
  title: string
  actions?: ReactNode
  children: ReactNode
}) {
  useWorkspaceHeader(title, actions)
  return <div className="pearl-account-page">{children}</div>
}
