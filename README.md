# 小礼工坊 — 个人博客（React / Vite / Cloudflare Workers 全栈）

启动页保留星空、原版方块地球和时钟。像素岛放在原地球的背侧；点击进入后，地球与小岛一起旋转露出背面，同一 Three.js 相机同步拉近，减速落到像素岛全景，没有额外立体云或遮屏换景。像素岛有书店、工坊、河岸小屋、旅行车站和山坡天文台，点击建筑自动聚焦并浏览文章摘要，再进入纸页阅读正文与留言。前台采用用户确认的明亮卡通像素风。`#home` 可直接打开世界，`#home/<地点>` 可直达对应地点，`#post/<slug>` 可直达正文。`prefers-reduced-motion` 会跳过飞行。WebGL 不可用时提供静态概念图与地点目录。`design/concepts/harbor-panorama-v2-cartoon.png` 是概念参考，不是网页截图。`npm run build` 只构建，不自动部署。

内容（栏目/文章/评论）存储在 Cloudflare D1，由 `/admin` 网页后台
（Vditor 编辑器）管理；前台运行时经 `/api/public/*` 拉取。

## 快速开始

```bash
npm install
npm run db:migrate    # 本地 D1 建表（迁移在 drizzle/）
npm run seed          # 首次：把 src/config/blog.ts 快照灌入本地 D1
npm run dev           # 前端开发（Vite，默认 5173，纯静态无 API）
npm run dev:worker    # 全栈本地开发（wrangler dev，API + dist 资产）
npm run build         # 生产构建到 dist/
npm run deploy        # 构建并部署到 Cloudflare Workers
```

本地开发 admin API：复制 `.dev.vars.example` 为 `.dev.vars`，
按需修改 `ADMIN_DEV_TOKEN`；后台页面在 `/admin` 首次 401 时粘贴该令牌。
本地令牌回退只在显式配置 `ADMIN_AUTH_MODE=dev-token` 时生效；
生产环境**不要**配置该变量——漏配 Access 变量时会直接 401，而不是退回开发令牌。

## 架构

像素岛运行时加载独立格子存档，支持半砖、楼梯、竖半砖、柱子、栅栏、多格门与自定义模型。修改场景后运行 `npm run world:generate`，使用 `npm run world:validate` 和 `npm run test:world` 验证。坐标、模型扩展与存档说明见 [像素岛格子世界设计](design/grid-world.md)。

```
浏览器
  ├─ /                前台 SPA（启动页 → 3D 像素岛，懒加载）
  ├─ /admin/*         后台 SPA（独立 chunk：Vditor 编辑器/栏目/评论审核）
  └─ /api/public/*    读者 API（Hono，s-maxage=60 边缘缓存）
  └─ /api/admin/*     管理 API（Cloudflare Access JWT 鉴权）
  └─ /img/*           R2 图片公开读（immutable 缓存）
Cloudflare Worker（单部署单元：静态资产 + API）
  ├─ D1   modules / posts / comments（Drizzle ORM，drizzle/ 迁移）
  └─ R2   blog-images（原生 binding，worker/lib/r2.ts）
```

- **鉴权**：Cloudflare Access（邮箱 OTP）保护 `/admin` 与 `/api/admin/*`；
  Worker 内 `worker/middleware/access.ts` 验 `Cf-Access-Jwt-Assertion`（RS256 JWKS），
  遇到未知 `kid` 会强制刷新公钥；浏览器发起的写请求必须同源（CSRF 防护）
- **安全响应头**：页面的 CSP、`nosniff`、禁止 iframe 嵌套写在 `public/_headers`
  （构建后原样进入 `dist/`；编辑器内联脚本的内容哈希由 `scripts/csp-hashes.ts` 在构建时填入）；
  `worker/lib/headers.ts` 给 `/img/*` 响应加 `nosniff` 与 `sandbox` CSP。
  前端新增外部脚本/字体/接口域名时需同步 CSP
- **可移植性**：Hono 路由 + Drizzle ORM + 单鉴权中间件，
  平台耦合面收敛在上述四点，迁移换 driver 即可
- **评论反垃圾**：蜜罐字段 + IP 30s 限频（ip_hash 截断哈希，条件 INSERT 原子落库）+ 后台人工审核
- **浏览量**：D1 原子 +1，客户端 60s sessionStorage 去重，
  服务端经 Rate Limit 绑定限频（同 IP 同文章每分钟 10 次）
- **前台缓存**：SWR（内存 + localStorage，TTL 5min）+ API 边缘缓存 60s，
  admin 写操作后 Cache API 主动失效

## 首次部署（Cloudflare）

`wrangler.toml` 只声明绑定与部署结构，**不含任何资源 ID 和值**；
Worker 名、自定义域名、D1/R2 资源绑定与全部环境变量都在 Cloudflare 后台维护。

1. `wrangler login`
2. 创建资源：`wrangler d1 create blog-db`、`wrangler r2 bucket create blog-images`
3. Cloudflare 后台 Worker → Settings → **Bindings** 添加绑定：
   - D1：`DB` → `blog-db`
   - R2：`IMAGES` → `blog-images`
   - Rate Limit：`RATE_LIMITER` 已在 `wrangler.toml` 声明，随 `npm run deploy` 一并提交，无需在后台添加
     缺省时该接口不限频但不影响功能）
4. Cloudflare 后台 Worker → Settings → **Variables and Secrets** 配置：
   - **Variables**：`ACCESS_TEAM_DOMAIN`、`ACCESS_AUD`
   （图片存储走 R2 原生绑定，无需 S3 密钥。**不要**添加 `ADMIN_AUTH_MODE`）
5. `npm run db:migrate:remote && npm run seed:remote`
6. Zero Trust 控制台 → Access → Applications，建**一个** Access 应用，
   Include 规则同时覆盖两个路径：
   - `域名/admin/*`（后台页面）
   - `域名/api/admin/*`（后台写接口）
   给该应用配两条策略：
   - **Email OTP**：用户为你的自用邮箱——浏览器访问 `/admin` 登录后，
     `CF_Authorization` cookie 自动随同域 `/api/admin/*` 请求携带，
     Worker 中间件验 cookie（或 `Cf-Access-Jwt-Assertion` 头）放行；
   - **Service Auth**：创建 Service Token——脚本/curl 调写接口时带
     `Cf-Access-Client-Id` 与 `Cf-Access-Client-Secret` 请求头，免交互登录。
   最后把团队域名（`https://<team>.cloudflareaccess.com` 的 `<team>`）
   与应用 AUD 填到第 4 步的 Variables（`ACCESS_TEAM_DOMAIN` / `ACCESS_AUD`）。
   注意：Worker 中间件只校验一个 AUD，两个路径必须在**同一个**应用里；
   不要建两个 Access 应用，否则两套 AUD 互相不认、后台会 401。
7. 部署：CI 由 Workers Builds 项目设置部署到 Worker `blog`：
   后台 Worker → `blog` → **Settings → Build**，把 **Deploy command** 设为
   `npm run deploy`（Build command 可留空；`npm run deploy` 会先构建，
   再自动执行远程迁移，最后 `wrangler deploy`）。
   本地部署直接 `npm run deploy`（wrangler.toml 已声明 `name = "blog"`）。
   自定义域名在后台项目设置中配置，国内不可用 workers.dev。

> **配置约定**：`wrangler.toml` 声明绑定名称（DB / IMAGES / ASSETS）、
> 资源名（`blog-db` / `blog-images`）与 Worker 名（`blog`）；资源 ID、
> 路由与全部运行环境变量都在 Cloudflare 后台；
> 本地开发用 `.dev.vars`（模板 `.dev.vars.example`），值不进 git。

## 备份与恢复

- `bash scripts/backup.sh`：`wrangler d1 export` 远程库到 `backups/`
  （gzip，保留 30 份；建议 crontab 每日执行）
- D1 自带 Time Travel 30 天点恢复
- `src/config/blog.ts` 存有初始内容快照（seed 源），Git 内可恢复

## 内容维护

- 日常发文/栏目/评论审核：访问 `域名/admin`（Access 验证后进入）
- 站点名/标语/开始时间/描述/邮箱/GitHub/首页区块文案/关于我/页脚：
  后台「站点设置」页（D1 `site_settings` 表）；前台显示站名与关于作者内容，本期不展示旧首页区块
- 静态回退默认值：`src/config/site-settings.ts` 的 `DEFAULT_SETTINGS`（与 seed 一致）
- 启动页文案：`src/config/site.ts`
- API 故障应急：浏览器控制台执行
  `localStorage.setItem('blog:data-source','static')` 切回静态数据源，
  删除该键恢复 API 模式

## 前台体验

- **启动页**：原版 GLB 方块地球、星空、时钟与扫描线；小岛位于背侧。点击、滚轮或键盘进入。加载场景时显示等待提示。
- **入场**：同一场景、相机与动画时钟，约 4.6 秒完整播放；从点击时姿态开始，地球和小岛共同平滑旋转到背面，镜头同步以对数距离拉近，视线跟随旋转中的实际小岛。旋转在 2.65 秒完成，镜头俯视角在 3.2 秒稳定，随后继续减速到全景；天空与光照衔接当地时间。末尾 0.45 秒渐显主页界面。无跳过按钮，Esc 不跳过；直接链接与减少动态效果绕过飞行。播放中调整窗口会平滑重定向，必要时延长最多 0.7 秒完成落定。
- **像素岛与阅读**：五个可点击地点、地点目录、返回全景和返回星球。桌面地点摘要在侧边面板，手机在底部面板；正文在整页纸色的阅读室里显示——宽屏是「同地点书架 / 正文 / 本文目录」三栏，窄屏收为单栏、目录折叠在标题下方。文末包含相邻文章、已审核留言及投稿表单。API 不可用时明确标注静态示例摘要并允许重试，示例摘要不提供正文入口。
- **兼容性**：直接链接 `#home` / `#home/bookshop` / `#home/workshop` / `#home/cottage` / `#home/station` / `#home/observatory` / `#post/<slug>`；浏览器返回、键盘 Esc、减少动态效果。WebGL 失败展示静态像素岛与可用目录。
- **管理**：`/admin` 独立加载，文章、栏目、评论与站点设置以及 Worker 路由、D1 和 R2 结构继续保留。

## 主要文件

- `src/world/WorldApp.tsx`：前台界面、地点内容与路由
- `src/world/ArticleReader.tsx`：正文、书架、目录、相邻文章与留言
- `src/world/reader-toc.ts`：从 Markdown 提取二、三级标题并生成正文锚点
- `src/world/engine.ts`：单渲染器、相机、转场与点击
- `src/world/entry-flight.ts`：可独立测试的连续镜头与界面进度采样
- `src/world/entry-world.ts`：原版地球加载、背侧小岛共用旋转组与轨道姿态
- `src/world/town.ts`：体素像素岛与动态道具
- `src/world/rail-horizon.ts`：复用原桥段与材质的铁路延伸、跟随星球旋转的距离淡出
- `src/world/places.ts`：地点、栏目和聚焦镜头配置
- `src/components/landing/`：星空、时钟及启动页装饰组件
- `src/lib/api.ts`：公开内容 API 与静态示例回退
- `src/admin/`、`worker/`、`drizzle/`：保留的后台和数据服务
- `public/models/mc_head.glb`：启动页与进入过场共用的原版地球资源
- `public/world/harbor-preview.webp`：WebGL 降级预览

## 验证

运行 `npm run test:world` 验证世界存档、地点路由、轨迹起终点、分镜边界的位置/速度/加速度连续性、25°/秒相机转向上限，以及地球原始姿态和背侧小岛坐标；运行 `npm run build` 验证前台构建。开发环境 `?worldDebug&entryFrame=0.5` 可冻结过场中点，连同地球旋转、世界动画与界面淡入进度一起预览；`entryFrame` 范围为 0–1，1 对应完整落定。调试画布记录地球旋转、相机位置、目标、四元数、渲染时间与进入秒数，便于按实际帧间隔核查运动。完整浏览器验收的页面录像、关键帧与报告保存在 `.shots/rail-original-model/`。构建与本地预览不会触发部署。
