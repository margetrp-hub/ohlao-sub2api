import { createContext, type Context, type ReactNode } from 'react'

export interface WorkspaceHeaderContextValue {
  setHeaderTitle: (title: string) => void
  setHeaderActions: (actions: ReactNode) => void
}

const g = globalThis as {
  __OHLAO_WORKSPACE_HEADER_CTX__?: Context<WorkspaceHeaderContextValue | null>
  __OHLAO_INSIDE_WORKSPACE_SHELL_CTX__?: Context<boolean>
}

export const WorkspaceHeaderContext =
  g.__OHLAO_WORKSPACE_HEADER_CTX__ ??
  (g.__OHLAO_WORKSPACE_HEADER_CTX__ = createContext<WorkspaceHeaderContextValue | null>(null))

export const InsideWorkspaceShellContext =
  g.__OHLAO_INSIDE_WORKSPACE_SHELL_CTX__ ??
  (g.__OHLAO_INSIDE_WORKSPACE_SHELL_CTX__ = createContext(false))
