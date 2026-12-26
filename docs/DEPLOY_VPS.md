# 《星夜回廊》VPS 部署指南（Nginx `/ruhua/` 子路径）

纯静态站点：**0 外部请求、0 后端**。Three.js 已打进 bundle，Long Cang 字体（本地 woff2 子集）、音频、贴图、模型全部随 `dist/` 发布；没有 `proxy_pass`，也不需要 Node 常驻进程。

## 1. 构建并上传

```powershell
# 本地仓库根目录
npm ci
npm run build        # tsc --noEmit && vite build -> dist/
```

`vite.config.ts` 使用 `base: './'`，`index.html`、CSS 字体与 `SampleBank` 的 `./audio/...` 都以页面目录为基准，因此必须挂在**带尾斜杠**的 `/ruhua/` 下。

```bash
# 服务器上准备目录（只需一次）
sudo mkdir -p /var/www/ruhua

# 本地或 CI 上传 dist 内容（结尾斜杠不要漏）
rsync -avz --delete dist/ deploy@YOUR_SERVER:/var/www/ruhua/
```

> 首次部署后 `dist/assets/` 里的 `gallery-walk*.webm/webp`、`*-hero.png` 等来自 `public/` 的媒体文件名不带哈希，替换它们时请同步改文件名或临时调低缓存时间；带哈希的 JS/CSS 可放心长期缓存。

## 2. Nginx 配置

写入 `/etc/nginx/sites-available/ruhua`，把 `server_name` 换成你的域名或 IP：

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name art.example.com;          # ← 改成你的域名 / IP

    # dist/ 的内容上传到 /var/www/ruhua/，所以 root 指向 /var/www
    root /var/www;
    index index.html;

    # 只压缩文本；webm/webp/png/mp3/woff2 本身已压缩，跳过
    gzip on;
    gzip_vary on;
    gzip_comp_level 6;
    gzip_min_length 1024;
    gzip_proxied any;
    gzip_types text/css application/javascript application/json image/svg+xml;

    # /ruhua -> /ruhua/（相对资源路径依赖尾斜杠）
    location = /ruhua { return 301 /ruhua/; }

    # HTML 入口：每次回源校验，发版后立即拿到新的哈希 bundle
    location = /ruhua/ {
        add_header Cache-Control "no-cache";
    }
    location = /ruhua/index.html {
        add_header Cache-Control "no-cache";
    }

    # Vite 带内容哈希的产物（index-xxxx.js / main-xxxx.js / three-xxxx.js …）：一年 immutable
    location ~ ^/ruhua/assets/.+-[A-Za-z0-9_-]{8}\.(?:js|css)$ {
        add_header Cache-Control "public, max-age=31536000, immutable";
        access_log off;
    }

    # 其余静态资源：fonts/、audio/、textures/、models/ 以及 public/ 下的稳定名媒体
    # 注意不要加 ^~，否则会抢先匹配、屏蔽上面的哈希资源正则
    location /ruhua/ {
        add_header Cache-Control "public, max-age=604800";
    }
}
```

启用并重载：

```bash
sudo ln -sf /etc/nginx/sites-available/ruhua /etc/nginx/sites-enabled/ruhua
sudo nginx -t && sudo systemctl reload nginx
```

如需 HTTPS，可在 DNS 解析完成后执行 `sudo certbot --nginx -d art.example.com`（certbot 会自动改写上面的 server 块）。

## 3. 验证清单

```bash
curl -sI http://YOUR_SERVER/ruhua | grep -iE 'HTTP/|location'        # 301 -> /ruhua/
curl -sI http://YOUR_SERVER/ruhua/ | grep -iE 'HTTP/|cache-control'  # 200, no-cache
curl -sI -H 'Accept-Encoding: gzip' http://YOUR_SERVER/ruhua/assets/index-*.js | grep -iE 'cache-control|content-encoding'
```

- 浏览器打开 `http://YOUR_SERVER/ruhua/`，DevTools → Network 勾选 **Third-party** 应为 0 条；Console 无 404。
- 若 `.woff2` 返回 `application/octet-stream`，在 `/etc/nginx/mime.types` 确认有 `font/woff2 woff2;` 后 reload。
- 音频同时存在 `.ogg` 与同名 `.mp3` 兜底：支持 Ogg Vorbis 的浏览器取 `.ogg`，其余浏览器由 `SampleBank` 自动改取 `.mp3`，两份文件都要保留。
- 更新版本：重新 `npm run build` + `rsync --delete` 即可；`index.html` 不缓存，旧哈希资源会被 `--delete` 清掉。

## 4. 为什么不需要后端

- 全部状态（进度、明信片、记忆）都在浏览器本地运行；没有登录、存档上传或统计接口。
- 没有第三方字体 / CDN / 分析脚本；`LongCang-Regular.woff2`、音频与贴图全部在 `dist/` 内。
- 静态服务器只负责按路径返回文件；没有 SPA 路由，不需要 `try_files ... /index.html`。
