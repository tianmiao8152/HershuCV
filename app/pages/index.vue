<script setup lang="ts">
import { BRAND } from '#shared/brand'
import { createEmptyDocument } from '#shared/utils/resume'
import { SAMPLE_TEMPLATES } from '#shared/utils/sample-templates'

const { create, creating } = useNewResume()
const sample = SAMPLE_TEMPLATES[1]!.document
</script>

<template>
  <UContainer class="grid items-center gap-10 py-12 lg:grid-cols-2 lg:py-20">
    <div class="space-y-6">
      <div class="space-y-3">
        <h1 class="text-3xl font-semibold sm:text-4xl">
          {{ BRAND.name }}
        </h1>
        <p class="text-xl">
          {{ BRAND.tagline }}
        </p>
        <p class="text-lg text-primary">
          {{ BRAND.slogan }}
        </p>
      </div>
      <p class="text-lg text-muted">
        免费开源，一份简历包含中英文两版。不用登录就能开始写，内容自动保存在本机；登录后可存入账号、在线分享。
      </p>
      <div class="flex flex-wrap gap-3">
        <UButton size="lg" label="新建空白简历" :loading="creating" @click="create('未命名简历', createEmptyDocument())" />
        <UButton size="lg" variant="outline" to="/templates" label="从模板开始" />
      </div>
      <ul class="list-disc space-y-2 pl-5 text-muted">
        <li>四种版式，字号、行高、间距和颜色都可调整</li>
        <li>智能一页自动压缩排版，中英文分别处理</li>
        <li>用浏览器打印导出 PDF，文字可选中，没有水印</li>
        <li>可以用 Docker 部署在自己的服务器上</li>
      </ul>
    </div>
    <div class="mx-auto max-h-[36rem] w-full max-w-md overflow-hidden rounded-lg border border-default" aria-hidden="true" inert>
      <ResumePreview :document="sample" locale="zh" :max-pages="1" />
    </div>
  </UContainer>
</template>
