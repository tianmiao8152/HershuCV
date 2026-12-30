<div align="center">

<img src="public/favicon.svg" width="96" height="96" alt="鹤书简历图标：蓝底白色折纸鹤">

# 鹤书简历 HershuCV

**在线简历生成器**

一纸鹤书，以待知音

[在线使用](https://cv.tianmiao.fun) · [自部署](docs/自部署.md) · [反馈问题](https://github.com/tianmiao8152/HershuCV/issues)

[![Test](https://github.com/tianmiao8152/HershuCV/actions/workflows/test.yml/badge.svg)](https://github.com/tianmiao8152/HershuCV/actions/workflows/test.yml)
[![许可证：GPL v3](https://img.shields.io/badge/license-GPL--3.0-0078d4)](LICENSE)

</div>

鹤书简历是免费开源的简历编辑工具。打开网页就能写，不需要登录；一份简历包含中英文两个版本，写完用浏览器打印导出 PDF。可以直接使用公共站点，也可以部署在自己的服务器上。

## 功能

**编辑**

- 免登录使用，内容自动保存在浏览器中，刷新后仍在。
- 中英文分别填写，日期、顺序和联系方式共用；缺少译文时会提示。
- 提供示例模板，模块可以增删、改名和排序。
- 四种版式，颜色、字号、行高和间距可调；“智能一页”自动压缩排版。

**导出与分享**

- 预览与打印使用同一套排版，导出的 PDF 文字可以选中，没有水印。推荐使用桌面版 Chrome 或 Edge。
- 简历可以导出为 JSON 文件，再导入到任意鹤书简历站点。
- 登录后可以保存到云端，并生成随时能关闭的分享链接。分享页不会被搜索引擎收录。

**管理与隐私**

- 管理后台可以管理用户、模板、公告和注册开关，但不能查看用户的简历内容。
- 用户可以导出自己的全部数据，或注销账号。
- 默认不加载任何统计脚本。站点可以自行启用 Microsoft Clarity，它只在首页、模板页和隐私政策页运行，不接触简历内容。公共站点已启用。

## 快速开始

需要 Docker。把 `you@example.com` 换成你的邮箱：

```bash
docker run -d --name hershucv --restart unless-stopped -p 3000:3000 -e ADMIN_EMAIL=you@example.com -v hershucv-data:/data tianmiao8152/hershucv
```

镜像发布在 [Docker Hub](https://hub.docker.com/r/tianmiao8152/hershucv)，支持 x86_64 和 ARM64；也可以[从源码构建](docs/自部署.md#启动)。

打开 <http://localhost:3000> 即可开始写简历。需要账号时，在登录页选择“注册管理员账号”，用上面的邮箱注册。

数据都在 `hershucv-data` 数据卷中，重建容器不会丢失。

## 注册策略

**所有部署默认关闭注册，只有 `ADMIN_EMAIL` 指定的邮箱可以注册，并成为管理员。** 免登录编辑和导出不受影响。

| `AUTH_ALLOW_REGISTRATION` | 效果 |
| --- | --- |
| 留空（默认） | 关闭，管理员可以在后台开启 |
| `true` | 默认开放，管理员可以在后台关闭 |
| `false` | 始终关闭，后台不能开启 |

限制由服务端执行，第三方登录也不能绕过。没有配置邮件服务时不会验证邮箱，请在公开站点前先注册管理员账号。

## 部署方式

| 方式 | 数据保存在 | 说明 |
| --- | --- | --- |
| Docker | 默认 `/data`，也可以用 PostgreSQL 和 S3 兼容存储 | [自部署文档](docs/自部署.md)：配置、备份恢复、存储迁移、升级 |
| 飞牛 fnOS | 飞牛的应用数据目录 | [飞牛部署](docs/飞牛部署.md)：安装包、管理员邮箱、升级和卸载 |
| EdgeOne Serverless | 必须使用外部 PostgreSQL、S3 兼容存储和 SMTP | [公共服务部署](docs/公共服务部署.md)：部署、更新、回滚 |

常用配置有站点地址 `APP_URL`、管理员 `ADMIN_EMAIL`、邮件 `SMTP_*`、数据库 `DATABASE_URL` 和文件存储 `S3_*`，全部变量见 [.env.example](.env.example)。配置有误时程序会报错退出，不会悄悄改用其他存储。

## 开发

使用 Nuxt 4、Nuxt UI 4、Drizzle ORM、Better Auth 和 Zod。需要 Node.js 22.22.3 或更高的 22.x 版本。

```bash
npm ci
cp .env.example .env   # 把 DATA_DIR 改为 ./.data
npm run dev
```

提交前运行：

```bash
npm run typecheck
npm test
npm run build && npm run test:e2e
```

图标源文件是 `public/favicon.svg`，修改后运行 `npm run icons` 重新导出各尺寸。

## 文档

- [自部署](docs/自部署.md)
- [飞牛部署](docs/飞牛部署.md)
- [公共服务部署](docs/公共服务部署.md)
- [工程基础](docs/工程基础.md)：目录、数据库迁移、自动化检查、[镜像发布与签名的配置](docs/工程基础.md#发布配置)
- [接口与认证](docs/接口与认证.md)
- [编辑器与打印](docs/编辑器与打印.md)
- [界面规范](docs/界面规范.md)
- [产品方案](docs/方案.md)与[完成情况](docs/方案对照.md)

## 许可证

[GNU GPL v3](LICENSE)。随附的 Noto Sans SC 字体使用 [OFL 1.1](public/licenses/noto-sans-sc.txt)。
