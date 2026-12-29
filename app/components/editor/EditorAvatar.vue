<script setup lang="ts">
import { errorText } from '~/utils/resume-files'

/** 选择并裁剪头像，统一输出 3:4 的 JPEG；浏览器会按照片方向信息自动转正。 */
const props = defineProps<{ save: (blob: Blob) => Promise<void> }>()
const open = defineModel<boolean>('open', { required: true })

const WIDTH = 240
const HEIGHT = 320
const OUTPUT = 2

const file = useTemplateRef<HTMLInputElement>('file')
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const image = shallowRef<ImageBitmap>()
const zoom = ref(1)
const offset = reactive({ x: 0, y: 0 })
const error = ref('')
const saving = ref(false)

watch(open, () => {
  image.value?.close()
  image.value = undefined
  error.value = ''
})

async function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const selected = input.files?.[0]
  input.value = ''
  if (!selected) return
  error.value = ''
  try {
    const bitmap = await createImageBitmap(selected)
    image.value?.close()
    image.value = bitmap
    zoom.value = 1
    offset.x = offset.y = 0
  } catch {
    error.value = '无法读取这张图片，请换用 JPG、PNG 或 WebP'
  }
}

const cover = computed(() => image.value ? Math.max(WIDTH / image.value.width, HEIGHT / image.value.height) * zoom.value : 1)

/** 图片必须铺满裁剪框 */
function clampOffset() {
  if (!image.value) return
  const limitX = (image.value.width * cover.value - WIDTH) / 2
  const limitY = (image.value.height * cover.value - HEIGHT) / 2
  offset.x = Math.min(limitX, Math.max(-limitX, offset.x))
  offset.y = Math.min(limitY, Math.max(-limitY, offset.y))
}

watch([image, zoom, () => offset.x, () => offset.y], () => {
  clampOffset()
  const context = canvas.value?.getContext('2d')
  if (!context || !image.value) return
  context.setTransform(OUTPUT, 0, 0, OUTPUT, 0, 0)
  context.fillStyle = '#fff'
  context.fillRect(0, 0, WIDTH, HEIGHT)
  const width = image.value.width * cover.value
  const height = image.value.height * cover.value
  context.imageSmoothingQuality = 'high'
  context.drawImage(image.value, (WIDTH - width) / 2 + offset.x, (HEIGHT - height) / 2 + offset.y, width, height)
}, { flush: 'post' })

function drag(event: PointerEvent) {
  if (!event.buttons) return
  offset.x += event.movementX
  offset.y += event.movementY
}

async function submit() {
  saving.value = true
  error.value = ''
  try {
    const blob = await new Promise<Blob | null>(done => canvas.value!.toBlob(done, 'image/jpeg', 0.92))
    if (!blob) throw new Error('图片处理失败')
    await props.save(blob)
    open.value = false
  } catch (reason) {
    error.value = errorText(reason)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" title="头像" description="拖动图片调整位置">
    <template #body>
      <div class="flex flex-col items-center gap-4">
        <input ref="file" type="file" accept="image/*" class="hidden" data-testid="avatar-file" @change="choose">
        <canvas
          v-show="image"
          ref="canvas"
          :width="WIDTH * OUTPUT"
          :height="HEIGHT * OUTPUT"
          class="h-80 w-60 cursor-move touch-none rounded-[2px] border border-default"
          @pointerdown="($event.target as HTMLElement).setPointerCapture($event.pointerId)"
          @pointermove="drag"
        />
        <USlider v-if="image" v-model="zoom" :min="1" :max="4" :step="0.05" class="w-60" aria-label="缩放" />
        <UButton size="sm" variant="outline" :label="image ? '重新选择' : '选择图片'" @click="file?.click()" />
        <p v-if="error" class="text-sm text-error" role="alert">
          {{ error }}
        </p>
      </div>
    </template>
    <template #footer>
      <UButton label="保存头像" :disabled="!image" :loading="saving" @click="submit" />
      <UButton variant="ghost" color="neutral" label="取消" @click="open = false" />
    </template>
  </UModal>
</template>
