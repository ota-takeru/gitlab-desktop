import { createPreference } from '../../app/preferences/store'
import type { Diff } from '../../types/gitlab'

export interface FileEntry { diff: Diff; path: string }

export interface DirectoryNode<T extends { path: string } = FileEntry> { kind: 'directory'; name: string; path: string; children: TreeNode<T>[] }
export interface FileNode<T extends { path: string } = FileEntry> { kind: 'file'; name: string; entry: T }
export type TreeNode<T extends { path: string } = FileEntry> = DirectoryNode<T> | FileNode<T>

/** The files in the order the tree lists them: folders first, then by name. */
export function fileTreeOrder(entries: FileEntry[]): FileEntry[] {
  const files: FileEntry[] = []
  const visit = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      if (node.kind === 'file') files.push(node.entry)
      else visit(node.children)
    }
  }
  visit(buildFileTree(entries))
  return files
}

export function buildFileTree<T extends { path: string }>(entries: T[]): TreeNode<T>[] {
  const root: DirectoryNode<T> = { children: [], kind: 'directory', name: '', path: '' }
  for (const entry of entries) {
    const parts = entry.path.split('/')
    let directory = root
    for (const part of parts.slice(0, -1)) {
      const path = directory.path ? `${directory.path}/${part}` : part
      let child = directory.children.find((node): node is DirectoryNode<T> => node.kind === 'directory' && node.path === path)
      if (!child) {
        child = { children: [], kind: 'directory', name: part, path }
        directory.children.push(child)
      }
      directory = child
    }
    directory.children.push({ entry, kind: 'file', name: parts[parts.length - 1] })
  }
  return finish(root.children)
}

function finish<T extends { path: string }>(nodes: TreeNode<T>[]): TreeNode<T>[] {
  return nodes.map((node) => {
    if (node.kind === 'file') return node
    let directory = node
    while (directory.children.length === 1 && directory.children[0].kind === 'directory') {
      const only: DirectoryNode<T> = directory.children[0]
      directory = { ...only, name: `${directory.name}/${only.name}` }
    }
    return { ...directory, children: finish(directory.children) }
  }).sort((left, right) => left.kind === right.kind ? left.name.localeCompare(right.name) : left.kind === 'directory' ? -1 : 1)
}

export type FileListMode = 'tree' | 'list'
export const fileListPreference = createPreference<FileListMode>('diff-file-list', raw => raw === 'list' ? 'list' : 'tree', 'tree', { scope: 'device' })

/** The files of a diff page in the order the file list shows them: as the folder tree, or as returned in the list view. */
export function diffFileOrder(diffs: Diff[]): Diff[] {
  const entries = diffs.map((diff) => ({ diff, path: diff.newPath || diff.oldPath }))
  return (fileListPreference.get() === 'list' ? entries : fileTreeOrder(entries)).map(({ diff }) => diff)
}

export function splitPath(path: string): { directory: string; name: string } {
  const index = path.lastIndexOf('/')
  return index < 0 ? { directory: '', name: path } : { directory: path.slice(0, index), name: path.slice(index + 1) }
}
