import type { InjectionKey } from 'vue'

export const workspaceShellKey: InjectionKey<{ replayTour: () => void }> = Symbol('pearl-workspace-shell')
