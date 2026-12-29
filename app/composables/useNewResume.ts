import type { ResumeDocument } from '#shared/schemas/resume'
import { createResume, errorText } from '~/utils/resume-files'

/** 新建后进入编辑器：已登录存入账号，未登录存在本机。 */
export function useNewResume() {
  const { ensure } = useAccount()
  const toast = useToast()
  const creating = ref(false)

  async function create(title: string, document: ResumeDocument) {
    creating.value = true
    try {
      const user = await ensure()
      await navigateTo(`/editor/${await createResume(!!user, title, document)}`)
    } catch (error) {
      toast.add({ title: errorText(error, '新建失败，请稍后再试'), color: 'error' })
    } finally {
      creating.value = false
    }
  }
  return { create, creating }
}
