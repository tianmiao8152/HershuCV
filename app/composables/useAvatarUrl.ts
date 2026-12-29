import type { ResumeDocument } from '#shared/schemas/resume'
import { getLocalAvatar, isLocalId } from '~/utils/drafts'
import { basicInfoOf } from '~/utils/resume-files'

/** 头像地址：本地草稿取自 IndexedDB，云端简历取自接口。 */
export function useAvatarUrl(id: string, document: () => ResumeDocument | undefined) {
  const url = ref<string>()
  /** 头像已确定（包括没有头像），打印前需要等待 */
  const settled = ref(false)
  let objectUrl: string | undefined
  const release = () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    objectUrl = undefined
  }

  watch(() => {
    const current = document()
    return current ? basicInfoOf(current)?.avatarAssetId ?? null : undefined
  }, async (assetId, _previous, onCleanup) => {
    if (assetId === undefined) return
    let stale = false
    onCleanup(() => {
      stale = true
    })
    if (!assetId || !isLocalId(id)) {
      release()
      url.value = assetId ? `/api/assets/${assetId}` : undefined
    } else {
      const blob = await getLocalAvatar(assetId).catch(() => undefined)
      if (stale) return
      release()
      objectUrl = blob && URL.createObjectURL(blob)
      url.value = objectUrl
    }
    settled.value = true
  }, { immediate: true })

  onScopeDispose(release)
  return { url, settled }
}
