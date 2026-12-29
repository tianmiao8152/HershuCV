<script setup lang="ts">
import { zh_cn } from '@nuxt/ui/locale'
import { BRAND } from '#shared/brand'

// 分享图必须是完整网址；反向代理后的请求地址可能是内部域名，因此优先使用 APP_URL
const origin = useState('site-origin', () => (import.meta.server && process.env.APP_URL?.trim()) || useRequestURL().origin)
useHead({
  titleTemplate: title => title && title !== BRAND.title ? `${title} · ${BRAND.shortName}` : BRAND.title,
  meta: [
    { property: 'og:image', content: () => new URL('/og.png', origin.value).href },
    { property: 'og:image:width', content: '1200' },
    { property: 'og:image:height', content: '630' },
    { property: 'og:image:alt', content: BRAND.title }
  ]
})
</script>

<template>
  <UApp :locale="zh_cn">
    <NuxtRouteAnnouncer />
    <NuxtLoadingIndicator color="var(--ui-primary)" />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
