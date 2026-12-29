# HershuCV

免费开源的中英双语简历生成器。在线使用：<https://cv.tianmiao.fun>

- 不用登录就能编辑，内容自动保存在浏览器中；登录后可以保存到云端并在线分享。
- 一份简历包含中文和英文两个版本，日期、顺序和联系方式共用。
- 四种版式，可以调整颜色、字号、行高和间距，也可以用“智能一页”自动压缩。
- 用浏览器打印导出 PDF，文字可选中，没有水印。推荐使用桌面版 Chrome 或 Edge。
- 自带管理后台：用户、模板、公告和注册开关。后台不能查看用户的简历内容。

## 部署

```bash
git clone https://github.com/tianmiao8152/HershuCV.git
cd HershuCV
docker build -t hershucv .
docker run -d --name hershucv --restart unless-stopped -p 3000:3000 -e ADMIN_EMAIL=you@example.com -v hershucv-data:/data hershucv
```

把 `you@example.com` 换成你的邮箱，然后打开 `http://localhost:3000` 即可使用。注册默认关闭，只有这个邮箱可以注册并成为管理员，之后可以在后台开放注册。配置域名、邮件、PostgreSQL 或 S3，以及备份、迁移和升级，见[自部署文档](docs/自部署.md)。

## 开发

需要 Node.js 22.22.3 或更高的 22.x 版本。

```bash
npm ci
cp .env.example .env   # 把 DATA_DIR 改为 ./.data
npm run dev
```

检查命令见[工程基础说明](docs/工程基础.md)。

## 文档

- [自部署](docs/自部署.md)：启动、配置、备份恢复、存储迁移、升级
- [公共服务部署](docs/公共服务部署.md)：EdgeOne 上的部署、更新、回滚
- [工程基础](docs/工程基础.md)：目录、数据库迁移、自动化检查
- [接口与认证](docs/接口与认证.md)
- [编辑器与打印](docs/编辑器与打印.md)
- [产品方案](docs/方案.md)与[完成情况](docs/方案对照.md)

## 许可证

[GNU GPL v3](LICENSE)。随附的 Noto Sans SC 字体使用 [OFL 1.1](public/licenses/noto-sans-sc.txt)。
