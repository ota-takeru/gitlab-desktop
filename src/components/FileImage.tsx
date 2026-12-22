import { useState } from 'react'

import { useT } from '../i18n/useT'
import { imageSource, repositoryImageAddress, type LocalImage, type MarkdownRepositoryFile } from '../lib/markdownLinks'
import { Meta, StatusText } from '../ui/Text'
import styles from './FileImage.module.css'
import { useMarkdownLinks } from './markdownLinksContext'
import { useGitLabImage } from './useGitLabImage'

/** An image file on its own, with its size in pixels; why it is not shown is said in its place. */
export function FileImage({ name, sessionId, source }: { name: string; sessionId: string | undefined; source: string | LocalImage | undefined }) {
  const t = useT()
  const { data, error, ready } = useGitLabImage(sessionId, source)
  const [size, setSize] = useState<{ data: string; text: string } | null>(null)
  const [broken, setBroken] = useState<string | null>(null)
  if (!ready) return <StatusText role="status">{t('common.image.loading')}</StatusText>
  if (error) return <StatusText role="status" tone="warning">{t('common.image.failed', { message: error.message })}</StatusText>
  if (!data || broken === data) return <StatusText role="status">{t('common.image.unavailable')}</StatusText>
  return <div className={styles.figure}>
    <img alt={name} className={styles.image} onError={() => setBroken(data)} onLoad={(event) => {
      const { naturalHeight, naturalWidth } = event.currentTarget
      // An SVG can have no size of its own.
      if (naturalHeight && naturalWidth) setSize({ data, text: `${naturalWidth} × ${naturalHeight}` })
    }} src={data} />
    <Meta>{size?.data === data ? size.text : '\u00a0'}</Meta>
  </div>
}

/** An image file of a repository, at the version `file` names. */
export function RepositoryImage({ file }: { file: MarkdownRepositoryFile | undefined }) {
  const { instanceUrl, sessionId } = useMarkdownLinks()
  const address = file && repositoryImageAddress(file, instanceUrl)
  return <FileImage name={file?.path.split('/').at(-1) ?? ''} sessionId={sessionId} source={address === undefined ? undefined : imageSource(address, file)} />
}
