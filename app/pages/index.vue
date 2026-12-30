<script setup lang="ts">
import { BRAND } from '#shared/brand'
import { createEmptyDocument } from '#shared/utils/resume'
import { HOME_SAMPLE } from '#shared/utils/sample-templates'
import homeAvatar from '~/assets/images/home-avatar.webp'

const { create, creating } = useNewResume()
const features = [
  { icon: 'i-lucide-layout-template', title: '四种版式', text: '字号、行高、间距和颜色都可调整' },
  { icon: 'i-lucide-fold-vertical', title: '智能一页', text: '自动压缩排版，中英文分别处理' },
  { icon: 'i-lucide-printer', title: '打印导出 PDF', text: '文字可选中，没有水印' },
  { icon: 'i-lucide-server', title: '自行部署', text: '可以用 Docker 部署在自己的服务器上' }
]
</script>

<template>
  <div class="fluent-glow">
    <UContainer class="grid items-center gap-12 py-12 lg:grid-cols-2 lg:py-24">
      <div class="space-y-6">
        <div class="space-y-3">
          <h1 class="text-heading-lg lg:text-display">
            {{ BRAND.name }}
          </h1>
          <p class="text-xl font-semibold">
            {{ BRAND.tagline }}
          </p>
          <p class="text-xl text-primary">
            {{ BRAND.slogan }}
          </p>
        </div>
        <p class="max-w-xl text-base text-muted">
          免费开源，一份简历包含中英文两版。不用登录就能开始写，内容自动保存在本机；登录后可存入账号、在线分享。
        </p>
        <div class="flex flex-wrap gap-3">
          <UButton label="新建空白简历" :loading="creating" @click="create('未命名简历', createEmptyDocument())" />
          <UButton variant="outline" to="/templates" label="从模板开始" />
        </div>
      </div>
      <div class="mx-auto max-h-[36rem] fluent-card w-full max-w-md overflow-hidden p-6" aria-hidden="true" inert>
        <ResumePreview :document="HOME_SAMPLE" :avatar-url="homeAvatar" locale="zh" :max-pages="1" />
      </div>
    </UContainer>
    <UContainer class="pb-12 lg:pb-24">
      <h2 class="sr-only">
        功能
      </h2>
      <ul class="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <li v-for="item in features" :key="item.title" class="fluent-card fluent-card-hover p-6">
          <span class="fluent-tile"><UIcon :name="item.icon" class="size-6" /></span>
          <h3 class="mt-4 text-xl font-semibold">
            {{ item.title }}
          </h3>
          <p class="mt-2 text-muted">
            {{ item.text }}
          </p>
        </li>
      </ul>
    </UContainer>
  </div>
</template>
