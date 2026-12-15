# 梵高地图 · Van Gogh Atlas

**在线访问（Amplify 默认域名，自定义域名待绑定）：** <https://main.d369rzlpfec0h8.amplifyapp.com/>  
**旧站预览：** <https://gaohaojun.cn/Van-Gogh-Letters/> · **源码：** <https://github.com/VincentGaoHJ/Van-Gogh-Atlas>

把文森特·梵高的画作放回世界地图，并沿着 1872—1890 年的时间线重读他的书信。

这是一个纯静态网站：画作馆藏来自 Wikidata，图片来自 Wikimedia Commons，书信来自 Van Gogh Museum 与 Huygens ING 编辑的 *Vincent van Gogh – The Letters*。界面为中文，书信阅读区保留 2009 年英文译文与荷兰语 / 法语 / 英语原文。

![梵高地图首页](docs/home.jpg)

| 馆藏地图 | 书信集 |
| --- | --- |
| ![馆藏地图](docs/map.jpg) | ![书信集](docs/letters.jpg) |

## 现在有什么

- **馆藏地图**：把 966 幅画作的收藏机构汇聚成 137 个可定位地点，覆盖 29 个国家或地区；每个地点都能看到该馆藏中的代表画作，并可跳转到完整列表。点按或搜索博物馆即可在地图上定位。
- **画作浏览**：966 幅画作，支持按收藏机构、国家、年份范围筛选，按标题 / 年代 / 博物馆排序，并提供画作详情弹窗（高清图、馆藏、馆藏编号、Commons 与 Wikidata 外链）。
- **书信集**：903 封书信与 25 件相关手稿，按年份时间线排列；可按通信方向、通信对象、书写地点、年份筛选，并支持加载更多。
- **全文搜索**：在书信页可按标题、人物、地点或英文译文全文搜索；全文索引在第一次搜索时按需加载。
- **书信阅读器**：英文译文与原文切换、编者注释、文本说明、相邻书信导航、同一年画作跳转，以及原始版本页面的存档链接。
- **关于与数据说明**：数据来源、许可、口径与局限都写在 [about.html](about.html) 和 [NOTICE.md](NOTICE.md)。

当前数据快照：**966 幅画作 · 137 个可定位馆藏地点 · 155 家收藏机构 · 903 封书信 · 25 件相关手稿**。其中 719 幅画作有可用坐标，其余 247 幅的收藏地未定或无法定位。

## 本地运行

这是静态网站，但页面通过 `fetch` 异步读取 JSON，因此需要通过 HTTP 服务器访问，不能直接双击 `index.html`：

```bash
python3 -m http.server 8000
# 打开 http://localhost:8000
```

不需要安装 Node、打包工具或数据库。

## 重新生成数据

生成的数据已经提交在 `data/` 下，平时只需直接运行网站。要更新数据时：

```bash
python3 -m pip install -r requirements.txt   # 可选：zhconv，用于把繁体中文标签转为简体
python3 scripts/build_paintings.py
python3 scripts/build_letters.py
```

- 两个脚本会把原始响应缓存到 `.cache/`（已加入 `.gitignore`），重复运行不会反复请求公开 API。
- `scripts/build_paintings.py` 查询 Wikidata SPARQL 服务，再通过 Wikimedia Commons API 补全缩略图、尺寸与图片许可信息；加 `--refresh` 可忽略缓存重新抓取。
- `scripts/build_letters.py` 从 Internet Archive 下载 2018 年保存的 `vangoghxml.zip`，解析其中的 TEI XML，写出 `data/letters/` 下的逐封信 JSON 和全文索引；加 `--refresh` 会重新下载并解析。
- 未安装 `zhconv` 时构建仍可运行，但 Wikidata 中的繁体中文标签会原样保留。

数据脚本只依赖 Python 标准库；`requirements.txt` 里的 `zhconv` 是唯一的可选依赖。

## 目录结构

```text
.
├── index.html                 首页：主视觉 + 馆藏地图 + 书信预览
├── paintings.html             画作筛选与浏览
├── letters.html               书信时间线与筛选
├── letter.html                单封书信阅读器（?id=706）
├── about.html                 项目说明、来源与许可
├── amplify.yml                Amplify Hosting 构建配置
├── .github/workflows/ci.yml   GitHub Actions 校验
├── assets/
│   ├── css/style.css          全站样式与响应式布局
│   ├── js/common.js           通用工具、中文名映射、页头导航
│   ├── js/home.js             地图、馆藏面板、首页年份柱状图
│   ├── js/paintings.js        画作筛选、加载更多、详情弹窗
│   ├── js/letters.js          书信筛选、时间线、全文搜索
│   ├── js/letter.js           书信阅读器、注释与相邻导航
│   ├── img/                   背景图与站点图标
│   └── vendor/                Leaflet 1.9.4 + Leaflet.markercluster 1.5.3
├── data/
│   ├── paintings.json         966 幅画作（含收藏机构、坐标、图片元数据）
│   ├── museums.json           收藏机构与画作数量
│   ├── paintings-meta.json    画作聚合统计
│   ├── letters-index.json     928 条书信 / 手稿元数据
│   ├── letters-meta.json      书信聚合统计
│   ├── letters-search.json    英文译文的全文搜索索引
│   └── letters/<id>.json      每封信的原文、译文、注释与来源
├── scripts/
│   ├── build_paintings.py     抓取并归一化画作数据
│   ├── build_letters.py       解析 TEI XML 并写出书信数据
│   └── validate-site.mjs      站点数据与本地链接校验
├── docs/                      README 使用的界面截图
├── NOTICE.md                  数据与第三方资源许可说明
└── requirements.txt
```

## 数据来源

| 内容 | 来源 | 许可 |
| --- | --- | --- |
| 画作元数据、馆藏与坐标 | [Wikidata](https://www.wikidata.org/) SPARQL | CC0 |
| 画作图片与许可元数据 | [Wikimedia Commons](https://commons.wikimedia.org/) | 各文件页标注（公有领域或 CC 许可） |
| 书信原文、英文译文与注释 | Leo Jansen, Hans Luijten, Nienke Bakker (eds.), *Vincent van Gogh – The Letters* (2009), Van Gogh Museum & Huygens ING | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| 地图底图 | [OpenStreetMap](https://www.openstreetmap.org/) contributors | ODbL |

构建细节与数据口径（包括多收藏机构记录的取舍、1890 年之后年份的过滤规则、文本转换方式）见 [about.html](about.html)。完整的许可和必要的署名见 [NOTICE.md](NOTICE.md)。

## 需要注意

- **书信文本不得商用**：书信及其衍生 JSON 为 CC BY-NC-SA 4.0；若将来要在商业网站上使用书信部分，需要另行取得授权，或移除 / 替换该部分。
- **书信正文没有中文翻译**：中文只用于界面、筛选器和站内说明。原文与英文译文来自 2009 年版，注释也是英文。
- **图片不随仓库分发**（除了首页局部使用的《星夜》背景）：其余图片从 Commons 动态加载，可能被网络、限流或原始文件大小影响。
- **地图瓦片与图片外链**：地图底图使用 OpenStreetMap 官方瓦片，适合低流量项目；公开部署后如果访问量较大，建议改用自托管或商业瓦片服务，并把常用缩略图缓存到自己的存储中。
- **收藏机构不等于今日展出地点**：Wikidata 中部分“收藏机构”记录的是历史来源，且没有可用坐标；这类作品会出现在画作列表中，但不落在地图上。
- **版权与归属**：本项目是独立数字人文项目，与 Van Gogh Museum、Huygens ING 或 Wikimedia 没有隶属或合作关系。

## 部署

生产站点使用独立的 private 仓库 `Van-Gogh-Atlas`，通过 AWS Amplify Hosting 的原生 GitHub 集成自动部署：

- **Amplify 应用**：`Van-Gogh-Atlas`（app ID `d369rzlpfec0h8`），区域 `ap-southeast-1`，分支 `main`。
- **默认访问地址**：<https://main.d369rzlpfec0h8.amplifyapp.com/>（格式为 `<branch>.<app-id>.amplifyapp.com`；`<app-id>.amplifyapp.com` 本身不是该分支的站点地址）。
- **触发方式**：push 到 `main` 后，Amplify 自动读取仓库根目录的 `amplify.yml` 并构建、发布；已通过一次 push 验证自动触发。
- **构建**：`amplify.yml` 的 preBuild 阶段先运行 JavaScript 语法检查和 `scripts/validate-site.mjs` 的数据 / 链接校验；不执行前端打包步骤。
- **发布内容**：仅五个页面（`index.html`、`paintings.html`、`letters.html`、`letter.html`、`about.html`）以及 `assets/`、`data/`。
- **CI**：`.github/workflows/ci.yml` 会在 push / pull request 时执行同样校验；部署由 Amplify 的 GitHub push 集成负责。
- **域名**：自定义域名待绑定。在 AWS Amplify Console → Van-Gogh-Atlas → Domain management 中添加域名，并按提示配置 DNS 记录；域名由站点所有者申请和绑定。

旧的 GitHub Pages 站点仍是独立预览，不参与新仓库的发布链路。

## License

代码与页面模板：MIT（见 [LICENSE](LICENSE)）。书信文本及其衍生数据：CC BY-NC-SA 4.0。画作元数据：CC0。图像、地图和第三方库按照 [NOTICE.md](NOTICE.md) 中列出的各自许可使用。
