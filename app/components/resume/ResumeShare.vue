<script setup lang="ts">
import type { ShareLocale } from '#shared/schemas/resume'
import { errorText } from '~/utils/resume-files'

interface Share { token: string, locale: ShareLocale, hideContact: boolean, enabled: boolean, expiresAt: string | null }

const props = defineProps<{ resumeId: string }>()
const emit = defineEmits<{ changed: [enabled: boolean] }>()
const open = defineModel<boolean>('open', { required: true })
const toast = useToast()

const share = ref<Share>({ token: '', locale: 'both', hideContact: true, enabled: false, expiresAt: null })
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const link = computed(() => share.value.token ? `${location.origin}/s/${share.value.token}` : '')
/** 只到日期；当天结束时失效 */
const expiry = computed({
  get: () => share.value.expiresAt ? new Date(share.value.expiresAt).toLocaleDateString('sv-SE') : '',
  set: (value: string) => {
    share.value.expiresAt = value ? new Date(`${value}T23:59:59`).toISOString() : null
  }
})

watch(open, async (value) => {
  if (!value) return
  loading.value = true
  error.value = ''
  try {
    const result = await $fetch<{ share: Share | null }>(`/api/resumes/${props.resumeId}/share`)
    share.value = result.share ?? { token: '', locale: 'both', hideContact: true, enabled: false, expiresAt: null }
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    loading.value = false
  }
}, { immediate: true })

async function save() {
  saving.value = true
  error.value = ''
  try {
    const { locale, hideContact, enabled, expiresAt } = share.value
    const result = await $fetch<{ share: Share }>(`/api/resumes/${props.resumeId}/share`, { method: 'PUT', body: { locale, hideContact, enabled, expiresAt } })
    share.value = result.share
    emit('changed', enabled)
    toast.add({ title: enabled ? '分享已开启' : '分享已关闭', color: 'success' })
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    saving.value = false
  }
}

const input = useTemplateRef<{ inputRef: HTMLInputElement }>('input')
async function copy() {
  try {
    await navigator.clipboard.writeText(link.value)
    toast.add({ title: '链接已复制', color: 'success' })
  } catch {
    // 局域网 HTTP 下没有剪贴板接口，选中后由用户复制
    input.value?.inputRef.select()
    toast.add({ title: '请按 Ctrl+C 复制已选中的链接' })
  }
}
</script>

<template>
  <UModal v-model:open="open" title="分享简历" description="任何拿到链接的人都能查看，搜索引擎不会收录。">
    <template #body>
      <p v-if="loading" class="text-muted">
        正在读取…
      </p>
      <div v-else class="space-y-6">
        <USwitch v-model="share.enabled" label="开启分享" />
        <UFormField label="分享的语言">
          <USelect v-model="share.locale" class="w-full" :items="[{ label: '中文和英文', value: 'both' }, { label: '仅中文', value: 'zh' }, { label: '仅英文', value: 'en' }]" />
        </UFormField>
        <USwitch v-model="share.hideContact" label="隐藏联系方式" description="不公开电话、邮箱、所在地和链接。正文里自己写的联系方式不会被隐藏。" />
        <UFormField label="有效期至" hint="不填则长期有效">
          <UInput v-model="expiry" type="date" class="w-full" />
        </UFormField>
        <div v-if="link && share.enabled" class="flex gap-2">
          <UInput ref="input" :model-value="link" readonly class="flex-1" aria-label="分享链接" />
          <UButton size="sm" variant="outline" label="复制" @click="copy" />
        </div>
        <p v-if="error" class="text-sm text-error" role="alert">
          {{ error }}
        </p>
      </div>
    </template>
    <template #footer>
      <UButton label="保存分享设置" :loading="saving" :disabled="loading" @click="save" />
    </template>
  </UModal>
</template>
