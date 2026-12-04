# AGENT.md — 开发、构建与部署指南

本文档面向开发者与 AI 编码代理，汇总「小礼工坊」全栈博客的架构约束、常用命令、核心文件地图、验证方式及 Cloudflare 部署运维规范。

> 产品定位与视觉规范参考：
> - 产品说明：[PRODUCT.md](./PRODUCT.md)
> - 设计系统：[DESIGN.md](./DESIGN.md)
> - 像素岛格子世界设计：[design/grid-world.md](./design/grid-world.md)
> - 概念美术参考：`design/concepts/harbor-panorama-v2-cartoon.png`（美术目标，不是网页截图）

---

## 1. 系统架构

单个 Cloudflare Worker 同时托管静态资产与 API：

```text
浏览器
  ├─ /                前台 SPA（启动页 → 3D 像素岛，懒加载）
  ├─ /admin/*         后台 SPA（独立 chunk：Vditor 编辑器 / 栏目 / 评论审核 / 站点设置）
  ├─ /api/public/*    读者 API（Hono，s-maxage=60 边缘缓存）
  ├─ /api/admin/*     管理 API（Cloudflare Access JWT 鉴权）
  └─ /img/*           R2 图片公开读（immutable 缓存）
Cloudflare Worker（单部署单元：静态资产 + API）
  ├─ D1   modules / posts / comments / site_settings（Drizzle ORM，迁移在 drizzle/）
  └─ R2   blog-images（原生 binding，worker/lib/r2.ts）
```

- **可移植性**：Hono 路由 + Drizzle ORM + 单鉴权中间件，平台耦合面收敛在 Worker 入口、D1、R2 与 Access 中间件四处，迁移换 driver 即可。

---

## 2. 常用命令

```bash
npm install

# 数据库（本地 D1）
npm run db:generate         # 根据 worker/db/schema.ts 生成 Drizzle 迁移
npm run db:migrate          # 本地 D1 建表 / 执行迁移（drizzle/）
npm run seed                # 首次：把 src/config/blog.ts 快照灌入本地 D1

# 本地开发
npm run dev                 # 前端开发（Vite，默认 5173，纯静态无 API）
npm run dev:worker          # 全栈本地开发（wrangler dev，默认 8787，API + dist 资产）

# 像素岛格子世界
npm run world:generate      # 修改场景后重新生成格子存档
npm run world:validate      # 校验格子世界存档合法性

# 验证与构建
npm run typecheck           # 全仓 TypeScript 类型检查（前端 + scripts + worker）
npm run test:world          # 单元测试（世界存档、路由、过场轨迹、时间光照、API、TOC）
npm run build               # 生产构建到 dist/（仅构建，不自动部署）

# 远程部署
npm run db:migrate:remote   # 远程 D1 迁移
npm run seed:remote         # 首次：灌入远程 D1 初始快照
npm run deploy              # 构建 + 远程 D1 迁移 + wrangler deploy
```

> **重要**：`npm run build` 只构建，**不会**自动部署。未获明确指令不要执行 `npm run deploy` 或远程数据库写操作。

### 本地开发 Admin API

1. 复制 `.dev.vars.example` 为 `.dev.vars`（已 gitignore），按需修改 `ADMIN_DEV_TOKEN`。
2. 访问 `/admin`，首次 401 时粘贴该令牌。
3. 本地令牌回退**只在显式配置 `ADMIN_AUTH_MODE=dev-token` 时生效**；生产环境**严禁**配置该变量——漏配 Access 变量时会直接 401，而不是退回开发令牌。

---

## 3. 核心文件地图

### 前台 3D 世界与阅读室
- `src/world/WorldApp.tsx`：前台界面、地点内容、时间调试面板与 Hash 路由（`#home`、`#home/<place>`、`#post/<slug>`）
- `src/world/LandingView.tsx`：启动页组合（星空、时钟、月球、入场按钮）
- `src/world/PlacePanel.tsx`：地点摘要侧边/底部面板与静态示例回退
- `src/world/ArticleReader.tsx`：纸页阅读室（书架、正文、目录、相邻文章与留言）
- `src/world/reader-toc.ts`：从 Markdown 提取二、三级标题并生成正文锚点
- `src/world/engine.ts`：单 WebGLRenderer、相机、转场、点击拾取与调试数据集输出
- `src/world/engine-camera.ts` / `src/world/engine-lighting.ts`：镜头位姿与昼夜光照装置（15 秒节流）
- `src/world/entry-flight.ts`：可独立测试的连续入场镜头与界面进度采样（约 4.6s，旋转 2.65s，俯视角 3.2s，末尾 0.45s 渐显 UI，无跳过按钮）
- `src/world/entry-world.ts`：原版地球加载、背侧小岛共用旋转组与轨道姿态
- `src/world/town.ts`：体素像素岛（支持半砖、楼梯、竖半砖、柱子、栅栏、多格门与自定义模型）与动态道具
- `src/world/rail-horizon.ts`：复用原桥段与材质的铁路延伸、跟随星球旋转的距离淡出
- `src/world/places.ts`：五个地点、栏目映射与路由解析
- `src/components/landing/`：星空、时钟及启动页装饰组件
- `src/lib/api.ts`：公开内容 API、SWR 缓存（内存 + localStorage，TTL 5min）与静态示例回退
- `src/lib/local-time.ts`：当地时间天空色轨、光照轨与按亮度切换深浅字色

### 后台、Worker 与数据层
- `src/admin/`：管理后台 SPA（Vditor 编辑器、栏目、评论审核、站点设置）
- `worker/index.ts`：Worker 与 Hono 入口
- `worker/middleware/access.ts`：Cloudflare Access JWT（RS256 JWKS）鉴权与同源 CSRF 校验
- `worker/routes/public.ts` / `worker/routes/admin/` / `worker/routes/images.ts`：公开接口、管理接口与 `/img/*` 图片代理
- `worker/lib/headers.ts`：`/img/*` 安全响应头（`nosniff` + `sandbox` CSP）
- `worker/lib/r2.ts`：R2 原生 binding 读写封装
- `worker/db/schema.ts` & `drizzle/`：D1 表结构与 SQL 迁移

### 静态资源与构建配置
- `public/_headers`：页面 CSP、`nosniff`、禁止 iframe 嵌套（LF 换行，构建后进入 `dist/`；内联脚本哈希由 `scripts/csp-hashes.ts` 在 `npm run build` 时填入）
- `public/models/mc_head.glb`：启动页与入场过场共用的原版地球模型
- `public/world/harbor-preview.webp`：WebGL 不可用时的静态降级预览图
- `src/config/site.ts`：启动页文案与状态栏初始数据
- `src/config/site-settings.ts`：`DEFAULT_SETTINGS` 静态回退默认值
- `src/config/blog.ts`：初始内容快照（seed 源与静态回退摘要）
- `wrangler.toml`：Worker 名、绑定名与部署结构（不含任何资源 ID 或密钥）

---

## 4. 关键约束与安全红线

1. **鉴权与 CSRF**
   - Cloudflare Access（邮箱 OTP）保护 `/admin` 与 `/api/admin/*`。
   - `worker/middleware/access.ts` 校验 `Cf-Access-Jwt-Assertion`（或 `CF_Authorization` cookie），遇到未知 `kid` 强制刷新 JWKS 公钥。
   - 浏览器发起的写请求必须同源（CSRF 防护）。
   - Worker 只校验一个 `ACCESS_AUD`：`/admin/*` 与 `/api/admin/*` 必须在**同一个** Access 应用下。
2. **CSP 与安全响应头**
   - 页面 CSP 维护在 `public/_headers`（`.gitattributes` 锁定 LF）；**前端新增外部脚本、字体或接口域名时必须同步更新 CSP**。
   - `/img/*` 由 `worker/lib/headers.ts` 附加 `X-Content-Type-Options: nosniff` 与 `sandbox` CSP。
3. **缓存与反垃圾 / 限频**
   - 前台 SWR（内存 + localStorage，TTL 5min，超 30min 不再直接返回旧值；404 自动清除缓存）+ API 边缘缓存 60s；admin 写操作后通过 Cache API 主动失效。
   - 评论反垃圾：蜜罐字段 + IP 30s 原子限频（`ip_hash` 截断哈希，条件 INSERT 落库）+ 后台人工审核。
   - 浏览量：D1 原子 +1，客户端 60s `sessionStorage` 去重，服务端经 `RATE_LIMITER` 绑定限频（同 IP 同文章每 60s 最多 10 次）。
4. **配置约定**
   - `wrangler.toml` 只声明绑定名称（`DB` / `IMAGES` / `ASSETS` / `RATE_LIMITER`）、资源名（`blog-db` / `blog-images`）与 Worker 名（`blog`）。
   - 资源 ID、自定义域名与全部运行环境变量均在 Cloudflare 后台维护；本地用 `.dev.vars`，绝不提交敏感值到 Git。

---

## 5. 验证与调试

### 自动化验证
- `npm run test:world`：验证世界存档、地点路由、入场轨迹起终点、分镜边界的位置/速度/加速度连续性、25°/秒相机转向上限、地球原始姿态与背侧小岛坐标、时间光照与 TOC 提取。
- `npm run world:validate`：校验像素岛格子存档。
- `npm run build`：执行 `typecheck` → 拷贝 Vditor → `vite build` → 注入 CSP 哈希。

### 开发环境调试参数（仅 `import.meta.env.DEV` 生效）
- `?worldDebug`：显示 FPS / drawCalls / triangles 统计，并在 `.world-canvas` 的 `data-*` 上输出地球旋转、相机位置、目标、四元数、渲染时间与进入秒数。
- `?worldDebug&entryFrame=0.5`：冻结过场帧（范围 `0–1`，`1` 对应完整落定），连同地球旋转、世界动画与界面淡入进度一起预览。
- `?worldDebug&renderer=off`：模拟 WebGL 失败，验证静态预览与目录降级路径。
- `?worldDebug&motion=reduce`：模拟 `prefers-reduced-motion`。
- `?debug=true`：开启时间预览滑块（清晨 / 正午 / 傍晚 / 夜晚）。

---

## 6. 首次部署（Cloudflare）

1. `wrangler login`
2. 创建资源：
   ```bash
   wrangler d1 create blog-db
   wrangler r2 bucket create blog-images
   ```
3. Cloudflare 后台 Worker → Settings → **Bindings** 添加绑定：
   - D1：`DB` → `blog-db`
   - R2：`IMAGES` → `blog-images`
   - Rate Limit：`RATE_LIMITER` 已在 `wrangler.toml` 声明，随 `npm run deploy` 一并提交，无需在后台手动添加（缺省时该接口不限频但不影响功能）
4. Cloudflare 后台 Worker → Settings → **Variables and Secrets** 配置：
   - **Variables**：`ACCESS_TEAM_DOMAIN`、`ACCESS_AUD`
   - 图片存储走 R2 原生绑定，无需 S3 密钥；**不要**添加 `ADMIN_AUTH_MODE`。
5. 初始化远程数据库：
   ```bash
   npm run db:migrate:remote && npm run seed:remote
   ```
6. 配置 Zero Trust Access：
   - Zero Trust 控制台 → Access → Applications，新建**一个** Access 应用，Include 规则同时覆盖两个路径：
     - `域名/admin/*`（后台页面）
     - `域名/api/admin/*`（后台写接口）
   - 为该应用配置两条策略：
     - **Email OTP**：自用邮箱；浏览器登录 `/admin` 后，`CF_Authorization` cookie 自动随同域 `/api/admin/*` 携带，Worker 验 cookie 或 `Cf-Access-Jwt-Assertion` 放行。
     - **Service Auth**：创建 Service Token，供脚本/curl 携带 `Cf-Access-Client-Id` 与 `Cf-Access-Client-Secret` 免交互调用。
   - 将团队域名（`https://<team>.cloudflareaccess.com` 的 `<team>`）与应用 AUD 填入第 4 步的 `ACCESS_TEAM_DOMAIN` / `ACCESS_AUD`。
   - **切勿建两个 Access 应用**，否则两套 AUD 互相不认、后台会 401。
7. 部署与 CI：
   - Cloudflare 后台 Worker → `blog` → **Settings → Build**：将 **Deploy command** 设为 `npm run deploy`（Build command 可留空；`npm run deploy` 会依次执行构建、远程迁移和 `wrangler deploy`）。
   - 本地部署直接运行 `npm run deploy`。
   - 自定义域名在后台项目设置中绑定（国内不可用 `workers.dev`）。

---

## 7. 备份、恢复与日常维护

- **定期备份**：`bash scripts/backup.sh` 导出远程 D1 到 `backups/`（gzip 压缩，自动保留最近 30 份；建议 crontab 每日执行）。
- **点恢复**：Cloudflare D1 自带 Time Travel（30 天点恢复）。
- **初始内容快照**：`src/config/blog.ts` 随 Git 管理，可随时作为 seed 源恢复。
- **内容与站点设置**：日常发文、栏目、评论审核与站点设置（站名、岛名、标语、关于我等）均在 `域名/admin` 完成（D1 `site_settings` 表）。
- **API 故障应急**：在浏览器控制台执行 `localStorage.setItem('blog:data-source','static')` 切回内置静态示例摘要；删除该键即可恢复 API 模式。
