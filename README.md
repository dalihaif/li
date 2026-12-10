# 李氏家谱

纯前端家族族谱管理系统，**数据存储在 GitHub 仓库**（通过 GitHub API 读写），无需自建服务器。部署到 GitHub Pages 后，家人即可在线访问。

![纯前端](https://img.shields.io/badge/纯前端-HTML%2FCSS%2FJS-green) ![GitHub API](https://img.shields.io/badge/数据存储-GitHub%20API-blue) ![隐私](https://img.shields.io/badge/隐私-仓库私有-orange) ![零依赖](https://img.shields.io/badge/图表-原生Canvas-orange)

---

## ✨ 功能特性

### 🏠 首页 Dashboard
- 家族总人数、男女比例、在世/已故、世代跨度、平均年龄
- **李氏字辈**展示（圆形字辈诗 + 郡望），可直接编辑
- 最近加入成员、**家族公告速览**
- 快捷功能入口（家族树、世系表、祭奠堂、导入导出）

### 👥 成员管理
- 完整成员信息：**姓名、性别、生日、逝世日期、字、号、祖籍/郡望、辈分字、民族、学历、职业、电话、地址、个人简介、安葬地**
- 家族关系：**父亲、母亲、配偶**（配偶支持**多选**，可记录二婚/继配）
- 头像上传（自动压缩至 200px）
- 搜索（姓名/字/号/职业/地址/简介）、按**性别 / 在世状态 / 世代**筛选
- 循环关系校验（不能把自己的后代设为父母、不能选择自己为配偶）
- 删除成员时自动级联清理他人的父/母/配偶引用

### 🌳 家族树
- **HTML + SVG** 树状图渲染，父子严格对齐，连线随缩放实时重算
- 夫妻同框显示（主成员 + 配偶列表，支持继配标注）
- 鼠标拖拽平移、滚轮缩放、**自适应整树居中**
- 展开 / 收起子树，一键展开或收起全部
- **多始祖分支并列展示**，不再只保留一棵

### 📜 世系表（新增）
- 按世代从上至下排列的宗谱表格，**可直接打印装订成册**
- 每代含：姓名、世代、父子关系、配偶、生卒年月、排行/郡望
- 关键词筛选、**导出 CSV**（Excel 可直接打开）
- 打印专用样式（隐藏导航与工具栏）

### 🙏 祭奠堂
- **点蜡烛 / 上香 / 敬酒 / 上贡品**（烛光摇曳、香烟缭绕、花瓣飘落特效）
- 竖版牌位（按世代排序），点击牌位查看成员详情
- 累计供奉次数统计，数据落库持久化

### 📊 统计
- **原生 Canvas 图表，零 CDN 依赖**（国内访问稳定）：世代分布、性别比例、年龄分布、在世/已故
- 世代跨度、平均年龄等扩展指标
- **操作日志**（成员增删改全部落库记录，可清空）
- JSON 导出 / 导入

### 📃 其他
- **留言板**：家族成员留言
- **家训管理**：家族格言、家训条目（支持作者署名）
- **公告栏**：家族公告，支持**置顶**
- **访客计数器**：本地不蒜子替代版（站点 PV/UV + 本页 PV）

---

## 🛠 技术栈

| 类别 | 技术 |
|------|------|
| 前端 | 原生 HTML5 / CSS3 / JavaScript（ES6+），零运行时依赖 |
| 数据存储 | GitHub 仓库 `data/family.json`（GitHub API 读写） |
| 图表 | **原生 Canvas 2D**（自研 `js/chartkit.js`，不依赖 Chart.js CDN） |
| 架构 | MPA（多页面应用），共享 `common.js + db.js + app.js` |
| 部署 | GitHub Pages（静态页面）+ GitHub API（数据读写） |

**零后端、零数据库、零 CDN** — 数据存在你的 GitHub 仓库里，完全由你掌控。

---

## 📁 文件结构

```
li/
├── index.html          # 首页（统计概览 + 字辈 + 公告速览）
├── members.html       # 成员管理
├── tree.html          # 家族树
├── lineage.html       # 世系表（新增，打印 / 导出 CSV）
├── memorial.html      # 祭奠堂
├── messages.html      # 留言板
├── mottos.html        # 家训管理
├── notices.html       # 公告栏
├── stats.html         # 统计分析（原生图表 + 操作日志）
├── settings.html      # ⚙️ GitHub 仓库配置 + 特效开关 + 数据概览
├── test-api.html      # GitHub API 连接测试（调试用）
├── css/
│   ├── common.css     # 通用样式（导航栏、弹窗、表单）
│   ├── style.css      # 主题样式（家谱配色、卡片、家族树、世系表、图表）
│   └── dashboard.css  # 首页快捷功能区
├── api/               # 写入代理（仅 NAS 部署需要）
│   ├── app.py         # Flask 服务：登录 / 保存 / 改密
│   ├── Dockerfile
│   ├── config.example.json  # 配置模板（真配置不入库）
│   └── test_api.py    # 自测脚本（26 用例）
├── js/
│   ├── admin.js       # 管理员模块（登录 / 会话 / 代理通信）
│   ├── common.js      # 通用工具（导航、弹窗、页面名识别）
│   ├── github-api.js  # GitHub API 封装（读写仓库文件）
│   ├── db.js          # 数据层（键值表、树构建、统计、保存队列）
│   ├── app.js         # 核心应用逻辑（CRUD、路由、渲染）
│   ├── detail-modal.js# 成员详情弹窗（共享组件，自动注入）
│   ├── tree.js        # 家族树渲染引擎（像素级布局 + SVG 连线）
│   ├── lineage.js     # 世系表渲染 + CSV 导出
│   ├── chartkit.js    # 原生 Canvas 图表库
│   ├── effects.js     # 动态特效引擎（香火 / 烛光 / 花瓣 / 卷轴）
│   ├── memorial.js    # 祭奠堂交互逻辑
│   └── busuanzi.js    # 访客计数器（本地不蒜子替代版）
├── data/
│   └── family.json    # 族谱数据文件（成员/留言/家训/公告/日志/设置）
├── Dockerfile         # Nginx 容器化部署（不打包 data/）
├── nginx.conf
└── start-server.bat   # 本地静态服务器（Python / Node 自动探测）
```

---

## 🚀 部署与使用

### 第一步：Fork / 克隆仓库

```bash
git clone https://github.com/dalihaif/li.git
cd li
```

### 第二步：启用 GitHub Pages

1. 进入仓库 **Settings → Pages**
2. Source 选择 `main` 分支，目录选 `/ (root)`
3. 保存后等待 1-2 分钟，获得访问地址：
   ```
   https://dalihaif.github.io/li/
   ```

### 第三步：创建 GitHub Token

1. 打开 [https://github.com/settings/tokens/new](https://github.com/settings/tokens/new)
2. 勾选权限：`repo`（完整仓库访问）
3. 生成后**复制 Token**（只显示一次！）

### 第四步：配置仓库信息

1. 打开族谱页面（GitHub Pages 地址）
2. 点击右上角 **⚙️ 设置**
3. 填写：
   - **GitHub 用户名**：你的用户名（如 `dalihaif`）
   - **仓库名称**：`li`
   - **分支**：`main`
   - **Personal Access Token**：刚才复制的 Token
4. 点击 **💾 保存配置** → 点击 **🔍 测试连接**

### 第五步：初始化数据文件

在设置页面点击 **📥 初始化数据文件**，会在仓库中创建 `data/family.json`。

### 本地开发

双击 `start-server.bat`（自动探测 Python / Node.js），或手动：

```bash
python -m http.server 8080
```

---

## 💾 数据说明

- 所有数据存储在 GitHub 仓库的 `data/family.json` 文件中
- 每次保存 = 一次 Git Commit（可在仓库 Commits 记录中查看修改历史）
- 保存采用**去抖 + 串行队列**，连续操作合并为一次提交，避免产生大量碎片 commit
- 建议定期使用设置页面的 **📤 导出备份** 功能下载本地备份
- 世系表可单独 **导出 CSV** 供打印或存档

### 数据结构

```jsonc
{
  "members":  [ { "id": 1, "name": "…", "generation": 1, "father_id": null, "spouse_ids": [] } ],
  "messages": [ { "id": 1, "author": "…", "content": "…", "created_at": "…" } ],
  "mottos":   [ { "id": 1, "title": "…", "content": "…", "author": "…" } ],
  "notices":  [ { "id": 1, "title": "…", "content": "…", "pinned": false } ],
  "logs":     [ { "id": 1, "action": "添加成员", "detail": "…", "timestamp": "…" } ],
  "settings": [ { "key": "memorial_state", "value": { … } } ]   // 键值表，UPSERT 语义
}
```

### 隐私建议

- 仓库建议设为 **Private**（私有），只有你授权的人能访问
- 如果是私有仓库，GitHub Token 需要 `repo` 权限才能读写数据
- 家人访问时，需要他们各自在浏览器中填写自己的 GitHub Token
- Docker 部署**不打包 `data/` 目录**，避免明文数据副本外泄

---

### 🔑 管理员账号与后台写入（NAS）

族谱数据存在 **public 仓库**里，GitHub Token 绝不能写进前端代码。
为此在 NAS 上部署了一个写入代理 `li-family-api`：

```
浏览器 ──POST /api/login (账号+密码)──▶ 签发会话 token
       ──POST /api/save  (token+数据)──▶ 服务端用 Token 提交 GitHub
```

| 项 | 值 |
|----|-----|
| 服务 | 容器 `li-family-api`，端口 **5115** |
| HTTPS 入口 | `https://192.168.1.160:5443/li-api`（经 `dangzheng-https` 的 nginx 反代，供 HTTPS 页面调用） |
| 源码 | `/vol2/docker/li-api`（本仓库 `api/` 目录） |
| 配置 | `/vol2/docker/li-api/config.json`（**含 Token，不进镜像、不进仓库**，权限 600） |
| 接口 | `GET /api/status`、`POST /api/login`、`POST /api/save`、`POST /api/data`、`POST /api/admin` |

**写入服务地址的自动探测**

浏览器端会依次探测以下地址，使用第一个可用的（结果缓存在 localStorage）：

1. 设置页手动填写的地址
2. 当前站点是内网主机 → 同主机 `:5115`
3. `http://192.168.1.160:5115`
4. `https://192.168.1.160:5443/li-api`

> 早期版本直接用 `location.hostname` 拼 `:5115`，在 GitHub Pages 上会指向
> `dalihaif.github.io:5115`（那里没有代理），且 HTTPS 页面请求 HTTP 接口
> 可能被浏览器按「混合内容」拦截 → 登录报 *Failed to fetch*。现已改为探测式。

**管理员使用方式**

1. 点击导航栏右上角 **🔑 管理**（或 ⚙️ 设置页的「管理员账号」卡片）登录
2. 登录后：成员卡片出现 **✏️** 编辑按钮、「添加成员」可用、顶部显示「👤 账号 · 可编辑」
3. 修改保存时自动走代理通道，**GitHub Token 不会下发到浏览器**
4. 设置页可修改账号/密码、查看会话到期时间、测试写入服务连通性

**安全设计**

- 管理员密码用 **PBKDF2-HMAC-SHA256（26 万次迭代）+ 随机盐** 存储，服务端不存明文
- 会话 token 为 **HMAC 签名**，带过期时间（默认 12 小时）
- 登录失败限流：同 IP 连错 8 次锁定 5 分钟
- 代理只读不写数据库，Token 仅存于服务端配置文件
- 前端**永远不需要**填写 Token 即可编辑保存

**部署 / 重置管理员**

```bash
# 部署（在 NAS 上）
cd /vol2/docker/li-api && docker build -t li-family-api .
docker run -d --name li-family-api --restart unless-stopped \
  -p 5115:5115 \
  -v /vol2/docker/li-api/config.json:/app/config.json \
  -e LI_API_CONFIG=/app/config.json li-family-api

# 初始化 / 重置管理员密码（会覆盖 config.json 里的 admin 段）
docker run --rm -v /vol2/docker/li-api/config.json:/app/config.json \
  -e LI_API_CONFIG=/app/config.json li-family-api \
  python /app/app.py --init-admin <用户名> <密码>

# 代理自测（26 个用例，不联网写 GitHub）
cd api && python test_api.py
```

> ⚠️ `api/config.json` 含 GitHub Token，**已在 .gitignore 中排除**。
> 仓库里只有 `api/config.example.json` 模板。

### 📌 关于 GitHub Pages 版本

GitHub Pages 是纯静态托管，**没有后端**，因此管理员写入代理只对
**NAS 版（http://192.168.1.160:5105）** 有效。
Pages 版仍按原有方式：访客只读浏览，编辑需自行填写 GitHub Token。

---

## 🐳 容器化部署（NAS / 服务器）

```bash
docker build -t li-family .
docker run -d --name li-family --restart unless-stopped -p 5105:80 li-family
```

### 线上环境（李海峰 NAS）

| 项 | 值 |
|----|-----|
| 主机 | `192.168.1.160`（haif-nas，Debian 12 / fnOS） |
| 容器 | `li-family`（镜像 `li-family:latest`，nginx:alpine） |
| 端口 | **5105** → 容器 80 |
| 源码目录 | `/vol2/docker/li`（Dockerfile 构建上下文） |
| 访问地址 | http://192.168.1.160:5105/ |

> ⚠️ 同名相近服务注意区分：NAS 上 **5105 = 李氏家谱**（本项目），
> **5103 = 家族树**（另一个独立的「族谱追溯登记系统」项目，源码与镜像均不同，勿混淆）。

### 升级流程

```bash
# 1. 本地打包（排除 .git / .workbuddy）
tar --exclude='.git' --exclude='.workbuddy' -czf /tmp/li-deploy.tar.gz .

# 2. 上传并解压到新目录
python _nas.py put /tmp/li-deploy.tar.gz /tmp/li-deploy.tar.gz
python _nas.py run "mkdir -p /vol2/docker/li_new && tar -xzf /tmp/li-deploy.tar.gz -C /vol2/docker/li_new"

# 3. 构建新镜像
python _nas.py run "cd /vol2/docker/li_new && docker build -t li-family:new ."

# 4. 停旧容器 → 换源码目录 → 换镜像标签 → 起新容器
python _nas.py run "docker stop li-family && docker rm li-family"
python _nas.py run "mv /vol2/docker/li /vol2/docker/li_old && mv /vol2/docker/li_new /vol2/docker/li"
python _nas.py run "docker tag li-family:new li-family:latest"
python _nas.py run "docker run -d --name li-family --restart unless-stopped -p 5105:80 li-family:latest"
```

**升级前务必备份**（本次升级已留存，可随时回滚）：

| 备份项 | 位置 |
|--------|------|
| 旧源码目录 | `/vol2/docker/_backups/li-src-<时间戳>/` |
| 旧数据文件 | `/vol2/docker/_backups/family-data-<时间戳>.json` |
| 旧镜像 | `docker tag li-family li-family:backup-<时间戳>` |
| 上次源码 | `/vol2/docker/li_old/` |

回滚：`docker tag li-family:backup-<时间戳> li-family:latest && docker rm -f li-family && docker run -d --name li-family --restart unless-stopped -p 5105:80 li-family:latest`

### 数据同步（重要：应用会反向写回 GitHub）

本系统通过 GitHub API 读写仓库中的 `data/family.json`，**每次保存都会在 GitHub 上产生一次提交**
（提交信息形如 `更新族谱数据`）。因此：

- **线上使用后，GitHub 远端会领先于本地仓库**
- 本地 `git pull` 会遇到冲突（`data/family.json` 双方都改过）

标准同步流程：

```bash
# 1. 拉取远端（含应用产生的提交）
git fetch origin && git merge origin/main

# 2. 合并 data/family.json：业务数据以本地为准，祭奠堂累计计数取较大值
#    （计数器不可回退；访客日志取并集）
git checkout --ours data/family.json
python tools/merge-remote-data.py origin/main

# 3. 提交并推送
git add data/family.json && git commit -m "merge: 同步线上数据"
git push origin main
```

> ⚠️ 合并时**不要**直接用 `git checkout --theirs data/family.json`：
> 远端可能仍是旧的 21 人版本，会覆盖掉新导入的数据。

### 数据来源与「只读浏览模式」

本系统的数据放在仓库的 `data/family.json`，它会随站点一起分发到
**GitHub Pages** 和 **NAS**。应用加载数据时有两条路径：

| 场景 | 数据来源 | 能力 |
|------|----------|------|
| 已配置 GitHub 仓库（⚙️ 设置） | GitHub API 读写 | 完整浏览 + 编辑保存 |
| **未配置** | 同目录静态副本 `data/family.json` | **只读浏览**（无需任何配置） |

因此**任何访客打开站点即可直接查看族谱**，无需注册 Token：

- 顶部显示「👁️ 只读浏览模式」提示条，并提供「配置并编辑」按钮
- 「添加成员」「删除」等编辑入口自动隐藏
- 祭奠堂的蜡烛/上香/敬酒/上贡品按钮置灰
- 改动仅停留在浏览器内存，**不会写回服务器**（控制台会明确提示）

若已配置 Token 但 API 调用失败（如 Token 失效、401），也会**自动回退**到静态副本，
保证「至少能看」，而不是整页报错。

> 技术细节：静态副本使用**相对路径** `data/family.json`，
> 因此在 GitHub Pages 的子路径部署（`/li/`）下同样可用。

### 把数据同步到 NAS

```bash
# 上传 data/family.json 到 NAS 源码目录
python _nas.py put data/family.json /tmp/_family.json
python _nas.py run "cp /tmp/_family.json /vol2/docker/li/data/family.json && rm /tmp/_family.json"

# 重建镜像与容器，使线上内容与源码一致
cd /vol2/docker/li && docker build -t li-family:sync .
docker stop li-family && docker rm li-family
docker tag li-family:sync li-family:latest && docker image rm li-family:sync
docker run -d --name li-family --restart unless-stopped -p 5105:80 li-family:latest
```

---

## 🌐 浏览器兼容性

| 浏览器 | 版本要求 |
|--------|-----------|
| Chrome / Edge | ≥ 60 |
| Firefox | ≥ 55 |
| Safari | ≥ 12 |
| 移动端 | 支持（响应式布局，含移动端汉堡菜单）|

---

## 📜 版本记录

| 版本 | 日期 | 说明 |
|------|------|------|
| v3.0 | 2026-12 | **大版本重构**：新增世系表页面与原生图表库；修复 settings 键值表、ID 类型、parseInt 崩溃链、头像上传失效、树布局错位、连线不跟随缩放、详情弹窗缺失等 12 项缺陷；统一页面骨架；接入本地访客计数器；数据层增加去抖队列与多根树支持 |
| v2.0 | 2026-06 | 改为 GitHub API 存储，支持 GitHub Pages 部署 |
| v1.0 | 2026-06 | 初始版本（IndexedDB 本地存储）|

---

## 📄 License

MIT License — 自由使用、修改和分发。

---

## 🙏 致谢

> 慎终追远，民德归厚矣。
> ——《论语·学而》

本项目旨在用现代 Web 技术，帮助家族更好地记录和传承族谱文化。

---

*如有问题或建议，欢迎提 Issue。*
