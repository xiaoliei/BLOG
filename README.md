<p align="center"><img src="docs/logo.svg" width="88" height="88" alt="小礼工坊" /></p>

<h3 align="center">小礼工坊 · 3D 像素岛个人博客</h3>

<p align="center"><a href="https://blog.xiaoli.team">blog.xiaoli.team</a></p>

<p align="center"><small>一座建设在方块地球上的 3D 像素岛：从星空启动页一镜到底落入岛屿全景，<br />点击建筑即可浏览文章摘要，推门进入纸页阅读室。</small></p>

---

## 实机效果

<table width="100%">
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/entry.gif" alt="启动页一镜到底进入像素岛" width="400" />
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/explore.gif" alt="点击建筑聚焦并进入三栏阅读室" width="400" />
    </td>
  </tr>
  <tr>
    <td align="center"><b>① 启动页 → 一镜到底入场</b><br /><sub>星空、方块地球与实时时钟；点击后地球与背侧像素岛共同旋转，同一相机对数拉近落到全景，没有遮屏换景。</sub></td>
    <td align="center"><b>② 探索地标 → 纸页阅读室</b><br /><sub>点击建筑或底部目录平滑聚焦，浏览文章摘要，再进入「书架 / 正文 / 本文目录」三栏阅读室。</sub></td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/screenshots/timelapse.gif" alt="像素岛晨昼昏夜光照延时" width="400" />
    </td>
    <td align="center">
      <img src="docs/screenshots/mobile.gif" alt="移动端像素岛与单栏阅读室" width="100" />
    </td>
  </tr>
  <tr>
    <td align="center"><b>③ 昼夜光照与字色自适应</b><br /><sub>天空、太阳与光照跟随设备当地时间；场景文字与海面提示按背景亮度自动切换深浅字色。</sub></td>
    <td align="center"><b>④ 移动端适配</b><br /><sub>窄屏切换为底部摘要面板与单栏阅读室，目录折叠在标题下方，支持触控环视与双指缩放。</sub></td>
  </tr>
</table>

---

## 岛上地标

| 地标 | 对应栏目 | 简介 |
| :--- | :--- | :--- |
| **街角书店** (`#home/bookshop`) | 读书笔记 | 推开绿屋檐下的门，在文字里停留一会儿 |
| **小礼工坊** (`#home/workshop`) | 项目 · 技术 · 实验 | 从一个小想法开始，把代码搭成自己的世界 |
| **河岸小屋** (`#home/cottage`) | 生活杂记 | 猫在晒太阳，风吹过院子，收藏平凡日子的片段 |
| **旅行车站** (`#home/station`) | 游记 · 时间归档 | 带上一点好奇心，去看看街道以外的风景 |
| **山坡天文台** (`#home/observatory`) | 关于小礼 | 在世界的高处，认识这座岛屿的建设者 |

---

## 体验亮点

- **直达路由**：支持 `#home`、`#home/<地点>`、`#post/<slug>` 直达，完整配合浏览器前进/返回与 `Esc` 快捷键
- **无障碍与降级**：开启 `prefers-reduced-motion` 自动跳过入场飞行；WebGL 不可用时自动展示静态预览图与可用地点目录
- **全栈单单元部署**：React + Three.js 前台、Vditor 管理后台与 Hono API 打包在单个 Cloudflare Worker 中，配合 D1 数据库、R2 图床与 Cloudflare Access 鉴权

---

## 技术栈

| 层级 | 技术 |
| :--- | :--- |
| 前台与 3D 场景 | React 19、TypeScript、Vite 8、Three.js |
| 内容与阅读 | react-markdown、remark-gfm、rehype-sanitize、Vditor（`/admin`） |
| 后端与存储 | Cloudflare Workers、Hono、Drizzle ORM、Cloudflare D1、Cloudflare R2 |
| 鉴权与防护 | Cloudflare Access（Email OTP / Service Token）、Rate Limiting、CSP |

---

## 开发与部署

本地开发、像素岛格子世界编辑、测试验证、Cloudflare 首次部署与日常运维，请查看 **[`AGENT.md`](./AGENT.md)**。
