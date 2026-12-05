# FusionAI 视频 API 实战示例：商品图片生成视频

从一张已确认的商品图出发，使用 [FusionAI 视频创作](https://www.fusionai.tv/zh/studio/video)相关的 Open API 能力，完成模型查询、单次提交、异步轮询与成片下载。客户端使用 Node.js 22+，不依赖 npm 第三方包。

[English](README.md) · [API 文档](https://www.fusionai.tv/zh/openapi/docs) · [服装实测教程](https://www.fusionai.tv/zh/learn/video/image-to-video-api-fashion-tutorial) · [图像创作技能](https://github.com/cjbjjob-sketch/fusionai-skills)

## 已完成的服装实测

![服装首帧：灰色背景中穿绿色连衣裙的成年模特](https://www.fusionai.tv/tutorial-media/seedance-fashion/green-linen-dress-first-frame.webp)

**[查看 5 秒真实返回成片](https://www.fusionai.tv/tutorial-media/seo-20261203/fashion-api-result.mp4)** · [原始请求与实测记录](examples/fashion-image-to-video/evidence.json)

2026 年 12 月 3 日，`video-wan3-video` 的 Open API 实际调用返回一段 5 秒、720 × 1280 的视频。动作要求是小幅重心移动和手部动作，保持绿色连衣裙、腰带和固定机位。参考图与视频均为 AI 生成素材，不是顾客证言或真实服装合身度证明。

请求中的质量选项是 `1K`，实际测得的成片为 **720 × 1280**，不能写成原生 1080p。本次实测早于本仓库客户端编写；不能声称该视频由当前 CLI 生成。本地自动化测试使用模拟响应验证程序行为，不验证当前模型可用性或新生成质量。

## 使用步骤

```bash
git clone https://github.com/cjbjjob-sketch/fusionai-video-examples.git
cd fusionai-video-examples
node scripts/fusionai-video.mjs help
node scripts/fusionai-video.mjs submit --request examples/fashion-image-to-video/request.json --dry-run
```

`--dry-run` 离线预览，不需要 Key，不发网络请求，也不验证当前模型和价格。

### 1. 设置自己的 API Key

在 [开发者控制台](https://www.fusionai.tv/zh/openapi/console) 使用已开通权限的开发者账号创建 Key。通过环境变量 `FUSIONAI_API_KEY` 提供，不要写入源码或命令参数。

```powershell
# PowerShell：输入过程不写入命令历史
$credential = Read-Host 'FusionAI API key' -AsSecureString
$env:FUSIONAI_API_KEY = [System.Net.NetworkCredential]::new('', $credential).Password
Remove-Variable credential
```

```bash
# Bash
read -rsp "FusionAI API key: " FUSIONAI_API_KEY; echo
export FUSIONAI_API_KEY
```

默认网关为 `https://www.fusionai.tv`。如需其他可信网关，设置 `FUSIONAI_API_BASE_URL` 为不带路径、`/v1` 或查询参数的 HTTPS 源地址。客户端不会自动加载 `.env`。

### 2. 先查看模型、限制与价格

```bash
node scripts/fusionai-video.mjs models --output outputs/video-models.json
```

检查当前账号返回的模型 ID、`video-async` 协议、`capabilities.operations.image_to_video`、质量、时长、画幅及 `pricing`。工作台展示名不是 API 模型 ID。历史实测使用的模型不保证始终开放，其他模型必须按实时目录修改请求，不能只替换名字后直接提交。

### 3. 核对费用后，提交一次

```bash
node scripts/fusionai-video.mjs submit --request examples/fashion-image-to-video/request.json --record outputs/fashion-task.json --confirm-paid
```

真实生成可能收费。程序会先读取模型目录并校验参数，再独占创建本地任务记录、保存幂等键，然后只发一次 `POST /v1/videos`。已有记录不会被另一次提交覆盖，POST 不会自动重试。

若发生提交超时，任务可能已被服务端接受。保留原始记录和幂等键，不要换个文件名重新生成。没有收到任务 ID 时，应通过私密支持渠道核查回执。

### 4. 查询或继续轮询

```bash
node scripts/fusionai-video.mjs status --record outputs/fashion-task.json
node scripts/fusionai-video.mjs wait --record outputs/fashion-task.json --timeout 600 --interval 10
```

关闭终端或本地等待到期不会取消服务端任务。再次使用同一文件运行 `wait` 即可。轮询沿用记录里的 API 源地址，尊重 `Retry-After`，只重试部分临时 GET 错误。遇到 `needs_attention` 会停止，便于先核查提交回执。

退出码：`0` 命令成功，`1` 出错、任务失败或需核查，`2` 本地轮询期限已到。`status` 查询成功时，任务仍可能在排队或生成，应查看输出的 `state`。

### 5. 独立下载成片

```bash
node scripts/fusionai-video.mjs download --record outputs/fashion-task.json --output outputs/fashion.mp4
```

下载请求不携带 API 密钥；仅跟随公开 HTTPS 地址，先写临时文件，检查 MP4 容器标识后保存，输出 SHA-256，不覆盖已有文件。默认大小上限 512 MiB。该检查不替代完整播放和画面质检。

下载失败、链接过期不意味着应重新生成。先查询原任务并核查访问权限，必要时联系支持；查询原任务也不保证刷新已过期链接。

任务记录可能包含提示词、参考地址和带签名下载链接，只放在被 Git 忽略的 `outputs/` 中，不要提交或发布。

## 成片检查

完整播放，比较首、中、尾画面：人物、领口、肩带、腰带扣、裙摆、手部、边缘、裁切、镜头连续性，以及是否出现不需要的文字或声音。保留可用结果，也记录失真。接口返回成功不代表图片细节逐像素保留，也不等于商品可以直接上架。

## 开发与相关项目

```bash
npm test
npm run check
```

测试不需要 Key，不产生付费请求，覆盖超时回执、幂等记录、限流退避、轮询恢复、下载安全及文件碰撞。CI 覆盖 Linux、Windows 与 Node.js 22/24。

- [图像生成与商品摄影技能](https://github.com/cjbjjob-sketch/fusionai-skills)：智能体技能和图像 CLI。
- [带货短剧工作台](https://www.fusionai.tv/zh/studio/video/drama-craft)：按剧本与镜头组织商品故事；当前 CLI 不实现短剧项目接口。
- [参数协议与状态说明](docs/API.md) · [异常恢复](docs/TROUBLESHOOTING.md) · [案例解读](examples/fashion-image-to-video/README.md)。补充协议文档目前为英文；本页包含完整中文操作流程。

代码与文档使用 [MIT](LICENSE)。外链素材、品牌和模型名称保留各自权利，见 [素材说明](docs/MEDIA.md)。私密任务问题通过 [FusionAI 联系入口](https://www.fusionai.tv/zh/contact) 提交；公开 Issue 不要带密钥、私人素材或签名地址。
