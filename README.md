# AI Fit Studio · 火山方舟本机版

本版本按 2026-11-23 13:39 发布的 `AI Fit 备用版` 功能恢复，并运行在本机 `http://127.0.0.1:4180/`。

## 使用

1. 双击 `start.cmd`。
2. 打开 `http://127.0.0.1:4180/`。
3. 在自动弹出的连接窗口中输入火山方舟 API Key。
4. 默认模型为 `doubao-seedream-5-0-pro-260628`，也可填写已开通的模型 ID 或推理接入点 ID。

## 功能

- 上传或拍摄人物照片，选择上半身或全身范围。
- 最多上传两张穿搭图，分别选择 Seedream AI 拆分或手动裁剪。
- 按帽子、上衣、外套、裤子、裙子、连体服、鞋子和配饰整理单品。
- 从不同图片或个人衣橱自由组合单品并一次生成换装结果。
- 个人衣橱和试穿记录保存在当前浏览器 IndexedDB。
- 原图与结果对比、放大和下载。

## API 与隐私

- 请求通过本机同域 Node 代理转发到 `https://ark.cn-beijing.volces.com/api/v3/images/generations`。
- API Key 只保存在当前页面 JavaScript 内存中，不写入浏览器存储、源码或服务器数据库。
- 刷新或关闭页面后需要重新输入 API Key。
- 本机服务仅监听 `127.0.0.1`，不会向局域网公开。

## 检查

```text
node scripts/build.mjs
node scripts/validate-artifact.mjs
node scripts/test-worker.mjs
```
