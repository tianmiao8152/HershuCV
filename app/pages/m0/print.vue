<script setup lang="ts">
// M0 样例：验证测量、分页与打印。正式简历组件在编辑器阶段实现。
const blocks = Array.from({ length: 12 }, (_, section) => [
  { heading: true, text: `项目经历 ${section + 1} / Project ${section + 1}` },
  ...Array.from({ length: 5 }, (_, line) => ({
    heading: false,
    text: `第 ${section + 1}.${line + 1} 条：负责核心模块的设计与实现，梳理接口约定并补充自动化测试，`
      + 'improved reliability and kept the documentation up to date. '.repeat((line % 3) + 1)
  }))
]).flat()

const measure = ref<HTMLElement>()
const pages = ref<number[][]>([])

onMounted(async () => {
  await document.fonts.ready
  const container = measure.value!
  const heights = [...container.children].map(child => child.getBoundingClientRect().height)
  // clientHeight 含内边距，减去后才是可排版高度
  const style = getComputedStyle(container)
  const available = container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
  pages.value = paginate(
    blocks.map((block, index) => ({ height: heights[index]!, keepWithNext: block.heading })),
    available
  )
})
</script>

<template>
  <div>
    <div ref="measure" class="sheet measure" aria-hidden="true">
      <div v-for="(block, index) in blocks" :key="index" class="block" :class="{ heading: block.heading }">
        {{ block.text }}
      </div>
    </div>
    <section v-for="(page, number) in pages" :key="number" class="sheet" data-testid="page">
      <div v-for="index in page" :key="index" class="block" :class="{ heading: blocks[index]!.heading }">
        {{ blocks[index]!.text }}
      </div>
    </section>
  </div>
</template>

<style>
@page { size: A4; margin: 0; }
body { margin: 0; }
.sheet {
  box-sizing: border-box;
  width: 210mm;
  height: 297mm;
  padding: 12mm;
  overflow: hidden;
  break-after: page;
  font: 14px/1.5 "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
}
.sheet:last-child { break-after: auto; }
/* 用内边距而非外边距，保证测得的高度完整 */
.block { padding-bottom: 6px; }
.heading { padding-top: 10px; font-size: 16px; font-weight: 700; }
.measure { position: absolute; left: -10000px; visibility: hidden; }
@media print { .measure { display: none; } }
</style>
