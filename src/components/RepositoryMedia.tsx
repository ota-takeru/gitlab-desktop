import { useT } from '../i18n/useT'
import { imageSource, repositoryImageAddress, type LocalImage, type MarkdownRepositoryFile } from '../lib/markdownLinks'
import { renderedFileKind } from '../lib/renderedFiles'
import { videoAddress } from '../lib/videos'
import { StatusText } from '../ui/Text'
import { FileImage } from './FileImage'
import { useMarkdownLinks } from './markdownLinksContext'
import { VideoPlayer } from './VideoPlayer'

/** A video file on its own. */
export function FileVideo({ instanceUrl, name, sessionId, source }: { instanceUrl: string | undefined; name: string; sessionId: string | undefined; source: string | LocalImage | undefined }) {
  const t = useT()
  const address = sessionId && source ? videoAddress(sessionId, source, instanceUrl) : null
  return address ? <VideoPlayer name={name} size="file" src={address} /> : <StatusText role="status">{t('common.video.unavailable', { name })}</StatusText>
}

/** An image or a video file of a repository, at the version `file` names. */
export function RepositoryMedia({ file }: { file: MarkdownRepositoryFile | undefined }) {
  const { instanceUrl, sessionId } = useMarkdownLinks()
  const address = file && repositoryImageAddress(file, instanceUrl)
  const name = file?.path.split('/').at(-1) ?? ''
  const source = address === undefined ? undefined : imageSource(address, file)
  return renderedFileKind(file?.path) === 'video'
    ? <FileVideo instanceUrl={instanceUrl} name={name} sessionId={sessionId} source={source} />
    : <FileImage name={name} sessionId={sessionId} source={source} />
}
