<script setup lang="ts">
import type { BasicInfo, ResumeLocale } from '#shared/schemas/resume'
import { randomId } from '#shared/utils/resume'
import { isLocalId, saveLocalAvatar } from '~/utils/drafts'
import { uploadAvatar } from '~/utils/resume-files'

const props = defineProps<{ resumeId: string, info: BasicInfo, locale: ResumeLocale, avatarUrl?: string }>()
const info = toRef(props, 'info')
const cropping = ref(false)

async function saveAvatar(blob: Blob) {
  info.value.avatarAssetId = await (isLocalId(props.resumeId) ? saveLocalAvatar(blob) : uploadAvatar(blob))
}

const urlError = (value: string) => value && !/^https?:\/\/\S+$/.test(value) ? '请以 http:// 或 https:// 开头' : undefined
const emailError = computed(() => info.value.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(info.value.email) ? '邮箱格式不正确' : undefined)

function addLink() {
  info.value.links.push({ id: randomId('link'), label: { zh: '', en: '' }, url: 'https://' })
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center gap-4">
      <img v-if="avatarUrl" :src="avatarUrl" alt="头像" class="h-24 w-18 rounded-[2px] border border-default object-cover">
      <div v-else class="flex h-24 w-18 items-center justify-center rounded-[2px] border bg-default border-dashed border-accented text-muted">
        <UIcon name="i-lucide-user" class="size-8" />
      </div>
      <div class="flex flex-wrap gap-2">
        <UButton variant="outline" size="sm" :label="avatarUrl ? '更换头像' : '上传头像'" @click="cropping = true" />
        <UButton v-if="info.avatarAssetId" variant="ghost" color="neutral" size="sm" label="移除" @click="info.avatarAssetId = null" />
      </div>
    </div>
    <EditorAvatar v-model:open="cropping" :save="saveAvatar" />

    <div class="grid gap-4 sm:grid-cols-2">
      <EditorText label="姓名" :value="info.name" :locale="locale" :maxlength="100" />
      <EditorText label="所在地" :value="info.location" :locale="locale" :maxlength="100" />
    </div>
    <EditorText label="求职意向或简介" :value="info.headline" :locale="locale" />
    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField label="电话">
        <UInput v-model="info.phone" type="tel" class="w-full" :maxlength="40" />
      </UFormField>
      <UFormField label="邮箱" :error="emailError">
        <UInput v-model.trim="info.email" type="email" class="w-full" :maxlength="200" />
      </UFormField>
    </div>
    <UFormField label="个人网站" :error="urlError(info.website)">
      <UInput v-model.trim="info.website" class="w-full" :maxlength="500" placeholder="https://" />
    </UFormField>

    <div v-for="(link, index) in info.links" :key="link.id" class="flex items-start gap-2">
      <UFormField label="链接名称" class="w-2/5">
        <UInput v-model="link.label[locale]" class="w-full" :maxlength="80" :placeholder="link.label[locale === 'zh' ? 'en' : 'zh'] || 'GitHub'" />
      </UFormField>
      <UFormField label="地址" class="flex-1" :error="urlError(link.url) || (link.url.length < 9 ? '请填写地址' : undefined)">
        <UInput v-model.trim="link.url" class="w-full" :maxlength="500" />
      </UFormField>
      <UButton class="mt-6" variant="ghost" color="neutral" icon="i-lucide-trash-2" aria-label="删除链接" @click="info.links.splice(index, 1)" />
    </div>
    <UButton v-if="info.links.length < 10" variant="outline" size="sm" icon="i-lucide-plus" label="添加链接" @click="addLink" />
  </div>
</template>
