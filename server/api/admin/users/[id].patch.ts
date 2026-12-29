import { updateUserSchema } from '../../../../shared/schemas/admin'
import { updateUser } from '../../../admin-service'
import { requireAdmin } from '../../../auth/session'
import { NotFoundError } from '../../../resume-service'
import { useServices } from '../../../services'
import { readBodyValidated } from '../../../utils/http'

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const id = getRouterParam(event, 'id') ?? ''
  const input = await readBodyValidated(event, updateUserSchema)
  // 防止管理员误操作后无人可以进入后台
  if (id === admin.id) {
    throw createError({ statusCode: 400, statusMessage: 'Bad Request', message: '不能修改自己的角色或状态' })
  }
  try {
    await updateUser((await useServices()).database, admin.id, id, input)
    return { ok: true }
  } catch (error) {
    if (error instanceof NotFoundError) throw createError({ statusCode: 404, statusMessage: 'Not Found', message: error.message })
    throw error
  }
})
