<script setup lang="ts">
useHead({ title: '隐私政策' })
const clarity = !!useRuntimeConfig().public.clarityProjectId

const sections = [
  {
    title: '适用范围',
    items: [
      '本页说明鹤书简历 HershuCV 软件如何处理数据。它是开源项目，任何人都可以自行部署；你正在使用的站点由其运营者负责，数据保存在运营者选择的服务器、数据库和文件存储中。',
      '站点运营者如有其他说明，以其公布的内容为准。'
    ]
  },
  {
    title: '不登录时',
    items: [
      '简历和头像只保存在你的浏览器中，不会上传。清除浏览器数据后无法恢复，可以先导出 JSON 文件备份。',
      '在共用电脑上使用后，请删除本地草稿。'
    ]
  },
  {
    title: '登录后保存的内容',
    items: [
      '账号资料：昵称、邮箱、加密后的密码。使用 GitHub 或其他第三方登录时，还会保存对方返回的账号标识、头像地址和授权凭证。',
      '你保存到云端的简历、上传的图片和分享设置。图片会重新编码，去掉拍摄位置等信息。',
      '登录记录：登录时的 IP 地址和浏览器标识，用于维持登录状态。',
      '访问频率计数：包含 IP 地址或邮箱，用于防止滥用，过期后会被清理。'
    ]
  },
  {
    title: 'Cookie',
    items: [clarity
      ? '使用维持登录和完成第三方登录所必需的 Cookie。访问统计还会使用 Microsoft Clarity 的 Cookie，见下一节。'
      : '只使用维持登录和完成第三方登录所必需的 Cookie，不使用广告或统计 Cookie，也不加载第三方统计脚本。']
  },
  ...clarity
    ? [{
        title: '访问统计',
        items: [
          '本站使用 Microsoft Clarity 了解公开页面的使用情况，以改进网站。它会通过 Cookie 等技术收集访问的网址、来源、点击、滚动、鼠标移动、设备和浏览器信息，以及 IP 地址推断的大致位置，并生成热图和会话回放。这些数据由微软处理，可能存储在其他国家或地区。',
          '只有首页、模板页和隐私政策页会加载 Clarity。登录、我的简历、编辑、预览打印、分享、账号设置和管理后台都不加载，因此简历内容不会发送给 Clarity。',
          '公开页面上，账号名称和邮箱会先在浏览器中遮盖，不会发送给 Clarity。',
          '你可以用浏览器或扩展阻止 clarity.ms，不影响使用本站。微软如何处理数据，见《Microsoft 隐私声明》：https://privacy.microsoft.com/privacystatement'
        ]
      }]
    : [],
  {
    title: '谁能看到你的简历',
    items: [
      '只有你自己，以及拿到你所开启的分享链接的人。分享可以随时关闭，也可以隐藏联系方式；写在正文里的联系方式不会自动隐藏。',
      '管理后台不提供查看用户简历标题和正文的功能，只显示数量。能直接访问服务器和数据库的运营者在技术上仍可以读取数据。',
      '软件不会把你的数据出售或提供给广告商。发送验证和重置密码邮件时，邮箱地址会交给运营者配置的邮件服务。'
    ]
  },
  {
    title: '导出与删除',
    items: [
      '在“账号设置”中可以下载个人数据，也可以注销账号。',
      '注销会立即删除账号、简历、分享和图片。运营者的备份中可能仍有副本，保留时间由运营者决定；管理员的操作记录会保留，其中只有账号编号。',
      '浏览器中的本地草稿不会随账号删除，需要另外删除。'
    ]
  }
]
</script>

<template>
  <UContainer class="max-w-3xl py-8 lg:py-12">
    <h1 class="text-heading">
      隐私政策
    </h1>
    <p class="mt-2 text-sm text-muted">
      更新日期：2026 年 12 月 30 日
    </p>
    <div class="fluent-card mt-6 space-y-8 p-6">
      <section v-for="section in sections" :key="section.title">
        <h2 class="text-xl font-semibold">
          {{ section.title }}
        </h2>
        <ul class="mt-3 list-disc space-y-2 pl-5">
          <li v-for="item in section.items" :key="item">
            {{ item }}
          </li>
        </ul>
      </section>
    </div>
  </UContainer>
</template>
