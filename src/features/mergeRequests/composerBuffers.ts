import { clearGitLabMutationStates } from '../shared/useGitLabMutation'
import { clearComposerBufferStore } from '../../components/useComposerBuffer'

/** Clear in-memory composer text when a workspace/session is disposed. */
export function clearComposerBuffers(): void {
  clearComposerBufferStore()
  clearGitLabMutationStates()
}
