<script setup lang="ts">
import type { ResumeLocale } from '#shared/schemas/resume'
import type { ResumeBlock } from '~/utils/resume-blocks'

defineProps<{ block: ResumeBlock, locale: ResumeLocale, avatarUrl?: string }>()
</script>

<template>
  <header v-if="block.kind === 'header'" class="rz-block rz-header">
    <img v-if="avatarUrl" class="rz-avatar" :src="avatarUrl" alt="">
    <div class="rz-identity">
      <h1 v-if="block.info.name[locale]" class="rz-name">
        {{ block.info.name[locale] }}
      </h1>
      <p v-if="block.info.headline[locale]" class="rz-headline">
        {{ block.info.headline[locale] }}
      </p>
      <ul v-for="(row, line) in block.contacts" :key="line" class="rz-contacts">
        <li v-for="(contact, index) in row" :key="index">
          <a v-if="contact.href" :href="contact.href" target="_blank" rel="noopener noreferrer nofollow">{{ contact.text }}</a>
          <template v-else>
            {{ contact.text }}
          </template>
        </li>
      </ul>
    </div>
  </header>
  <div v-else-if="block.kind === 'heading'" class="rz-block rz-heading">
    <h2>{{ block.text }}</h2>
  </div>
  <div v-else-if="block.kind === 'item'" class="rz-block rz-item" :class="{ 'rz-divided': block.divided }">
    <div class="rz-item-row">
      <div class="rz-item-title">
        <!-- 空格与名称在同一段文字里才会写进 PDF，复制和解析时不会与职位连在一起 -->
        <h3 v-if="block.title">{{ `${block.title} ` }}</h3><span v-if="block.subtitle" class="rz-subtitle">{{ block.subtitle }}</span>
      </div>
      <span v-if="block.date" class="rz-date">{{ block.date }}</span>
    </div>
    <p v-if="block.tags.length" class="rz-tags">
      <span v-for="tag in block.tags" :key="tag">{{ tag }}</span>
    </p>
  </div>
  <div v-else-if="block.kind === 'skill'" class="rz-block rz-skill">
    <strong v-if="block.category">{{ `${block.category} ` }}</strong><span>{{ block.keywords.join(locale === 'zh' ? '、' : ', ') }}</span>
  </div>
  <!-- 内容来自禁用了原始 HTML 的 markdown-it -->
  <!-- eslint-disable-next-line vue/no-v-html -->
  <div v-else class="rz-block rz-html" v-html="block.html" />
</template>
