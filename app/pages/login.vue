<script setup lang="ts">
interface Options { registration: boolean, adminRegistration: boolean, emailVerification: boolean, passwordReset: boolean, github: boolean, oauth: { providerId: string, name: string } | null }
type Mode = 'signin' | 'signup' | 'forgot' | 'reset' | 'verify'

// 在已打开的登录页中再打开邮件链接时只有 # 部分变化，需要重新创建页面才能读到新令牌
definePageMeta({ key: route => route.fullPath })
const route = useRoute()
const { user, ensure, refresh } = useAccount()
const redirect = safeRedirect(route.query.redirect)
const { data: options } = await useFetch<Options>('/api/auth-options')

/** 邮件链接把令牌放在 # 之后：reset 为重置密码，verify 为验证邮箱，点击按钮后才验证 */
const hash = new URLSearchParams(route.hash.slice(1))
const token = hash.get('reset') ?? ''
const verifyToken = hash.get('verify') ?? ''
const toast = useToast()
const mode = ref<Mode>(token ? 'reset' : verifyToken ? 'verify' : 'signin')
const form = reactive({ name: '', email: '', password: '', confirm: '' })
const confirmField = useTemplateRef('confirmField')
const settingPassword = computed(() => mode.value === 'signup' || mode.value === 'reset')
const error = ref('')
const notice = ref('')
const unverified = ref(false)
const busy = ref(false)

const CALLBACK_ERRORS: Record<string, string> = {
  INVALID_TOKEN: '链接无效或已过期，请重新申请',
  TOKEN_EXPIRED: '链接已过期，请重新申请',
  invalid_token: '链接无效或已过期，请重新申请',
  token_expired: '链接已过期，请重新申请',
  account_not_linked: '该邮箱已用其他方式注册，请用原来的方式登录',
  signup_disabled: '本站暂未开放注册'
}
if (typeof route.query.error === 'string') error.value = CALLBACK_ERRORS[route.query.error] ?? '登录没有完成，请重试；如果本站已关闭注册，新账号无法登录'

useHead({ title: '登录' })
onMounted(async () => {
  if (mode.value !== 'reset' && mode.value !== 'verify' && await ensure()) await navigateTo(redirect, { replace: true })
})

const TITLES: Record<Mode, string> = { signin: '登录', signup: '注册', forgot: '找回密码', reset: '设置新密码', verify: '验证邮箱' }

function change(next: Mode) {
  mode.value = next
  form.confirm = ''
  error.value = notice.value = ''
  unverified.value = false
}

const post = <T>(path: string, body: object) => $fetch<T>(`/api/auth/${path}`, { method: 'POST', body })

async function submit() {
  if (settingPassword.value && !confirmField.value?.validate()) return
  busy.value = true
  error.value = notice.value = ''
  unverified.value = false
  const email = form.email.trim()
  try {
    if (mode.value === 'verify') {
      await post('verify-email', { token: verifyToken })
      if (!await refresh()) {
        change('signin')
        notice.value = '邮箱已验证，请登录。'
        return
      }
      toast.add({ title: '注册成功，已自动登录', color: 'success' })
      await navigateTo(redirect, { replace: true })
      return
    }
    if (mode.value === 'forgot') {
      await post('request-password-reset', { email, redirectTo: '/login' })
      notice.value = '如果该邮箱已注册，重置密码的邮件会在几分钟内送达。'
      return
    }
    if (mode.value === 'reset') {
      await post('reset-password', { newPassword: form.password, token })
      change('signin')
      form.password = ''
      notice.value = '密码已修改，请用新密码登录。'
      return
    }
    if (mode.value === 'signup') {
      await post('sign-up/email', { name: form.name.trim() || email.split('@')[0], email, password: form.password, callbackURL: redirect })
      if (options.value?.emailVerification) {
        change('signin')
        notice.value = `验证邮件已发送到 ${email}，请打开其中的链接完成注册。`
        return
      }
    } else {
      await post('sign-in/email', { email, password: form.password })
    }
    await refresh()
    await navigateTo(redirect, { replace: true })
  } catch (reason) {
    unverified.value = (reason as { data?: { code?: string } }).data?.code === 'EMAIL_NOT_VERIFIED'
    error.value = authErrorText(reason)
  } finally {
    busy.value = false
  }
}

async function resend() {
  busy.value = true
  try {
    await post('send-verification-email', { email: form.email.trim(), callbackURL: redirect })
    error.value = ''
    unverified.value = false
    notice.value = '验证邮件已重新发送。'
  } catch (reason) {
    error.value = authErrorText(reason)
  } finally {
    busy.value = false
  }
}

async function social(provider: string) {
  busy.value = true
  try {
    const { url } = await post<{ url: string }>('sign-in/social', { provider, callbackURL: redirect, errorCallbackURL: '/login' })
    await navigateTo(url, { external: true })
  } catch (reason) {
    error.value = authErrorText(reason)
    busy.value = false
  }
}
</script>

<template>
  <div class="fluent-glow min-h-full px-4 py-12 lg:py-24">
    <div class="fluent-card mx-auto w-full max-w-md p-6">
      <h1 class="text-heading">
        {{ mode === 'signup' && !options?.registration ? '注册管理员账号' : TITLES[mode] }}
      </h1>
      <UAlert v-if="notice" class="mt-4" color="success" variant="subtle" :title="notice" role="status" />
      <UAlert v-if="error" class="mt-4" color="error" variant="subtle" :title="error" role="alert">
        <template v-if="unverified" #actions>
          <UButton size="xs" variant="outline" label="重新发送验证邮件" :loading="busy" @click="resend" />
        </template>
      </UAlert>

      <form v-if="!user || mode === 'reset' || mode === 'verify'" class="mt-6 space-y-4" @submit.prevent="submit">
        <p v-if="mode === 'verify'">
          点击下面的按钮完成注册并登录。如果你没有注册过鹤书简历，请关闭此页。
        </p>
        <p v-if="mode === 'signup' && !options?.registration">
          本站暂未开放注册，只有站点配置的管理员邮箱可以注册。
        </p>
        <UFormField v-if="mode === 'signup'" label="昵称">
          <UInput v-model="form.name" class="w-full" autocomplete="nickname" :maxlength="50" />
        </UFormField>
        <UFormField v-if="mode !== 'reset' && mode !== 'verify'" label="邮箱">
          <UInput v-model="form.email" class="w-full" type="email" autocomplete="email" required />
        </UFormField>
        <UFormField v-if="mode !== 'forgot' && mode !== 'verify'" :label="mode === 'reset' ? '新密码' : '密码'" :help="mode === 'signin' ? undefined : '至少 8 位'">
          <UInput v-model="form.password" class="w-full" type="password" :autocomplete="mode === 'signin' ? 'current-password' : 'new-password'" :minlength="mode === 'signin' ? undefined : 8" :maxlength="128" required />
        </UFormField>
        <PasswordConfirmField v-if="settingPassword" ref="confirmField" v-model="form.confirm" :password="form.password" :label="mode === 'reset' ? '重复新密码' : '重复密码'" />
        <UButton block type="submit" :label="{ signin: '登录', signup: '注册', forgot: '发送重置邮件', reset: '保存新密码', verify: '完成验证' }[mode]" :loading="busy" />
      </form>

      <div class="mt-4 flex justify-between">
        <UButton v-if="mode !== 'signin'" variant="link" class="px-0" label="返回登录" @click="change('signin')" />
        <template v-else>
          <UButton v-if="options?.registration" variant="link" class="px-0" label="注册账号" @click="change('signup')" />
          <UButton v-else-if="options?.adminRegistration" variant="link" class="px-0" label="注册管理员账号" @click="change('signup')" />
          <span v-else class="text-muted">本站暂未开放注册</span>
          <UButton v-if="options?.passwordReset" variant="link" class="px-0" label="忘记密码" @click="change('forgot')" />
        </template>
      </div>

      <div v-if="mode !== 'reset' && mode !== 'verify' && (options?.github || options?.oauth)" class="mt-6 space-y-2">
        <USeparator label="或" />
        <UButton v-if="options.github" block variant="outline" color="neutral" label="使用 GitHub 登录" :disabled="busy" @click="social('github')" />
        <UButton v-if="options.oauth" block variant="outline" color="neutral" :label="`使用 ${options.oauth.name} 登录`" :disabled="busy" @click="social(options.oauth.providerId)" />
      </div>
      <p class="mt-6 border-t border-default pt-4 text-sm text-muted">
        不登录也可以<NuxtLink to="/resumes" class="underline">直接制作简历</NuxtLink>，内容保存在本机。
      </p>
    </div>
  </div>
</template>
