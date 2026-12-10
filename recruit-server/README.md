# 找活儿 · 招聘平台（正式后端版）

一个可部署在阿里云 / 腾讯云服务器上的正式网站：Node.js 后端 + SQLite 数据库 + 原生前端。
多人访问数据实时互通，带注册登录、订单发布、报名候补、群通知与到岗确认。

## 特点

- **零第三方依赖**：后端只用 Node.js 内置模块（含内置 SQLite），不需要 `npm install`，不会因为编译原生模块失败卡住。
- **数据落盘**：所有数据在 `data/app.db`，重启不丢，多人共享。
- **账号体系**：注册 / 登录，密码加密存储（scrypt），签名 token 鉴权。
- **合规校验**：发布订单时自动拦截"报名收费""民族限制"等违规内容。
- **一键重置**：顶部"重置数据"按钮恢复初始演示内容。

---

## 一、准备一台服务器

> 注册账号、实名认证、付款必须你本人操作，我无法代替。

**推荐配置**（阿里云 / 腾讯云任选一家）：
- 产品：**轻量应用服务器**（阿里云叫"轻量应用服务器"，腾讯云叫"轻量应用服务器 Lighthouse"）
- 配置：**2 核 2G 内存 / 40G 硬盘 / 3Mbps 带宽** 足够
- 系统：**Ubuntu 22.04 LTS** 或 **Debian 12**
- 价格：新用户活动通常几十到一百多元/年
- 地域：选离你用户近的（国内用户选国内节点；**注意国内节点需要备案才能用域名访问**）

两个选择：
- **A. 用 IP 直接访问**：不用备案，部署完就能用 `http://服务器IP` 打开。适合先测试。
- **B. 用域名访问**：体验正式，但**国内服务器域名必须备案**（约 2-4 周）。想跳过备案可选中国香港 / 新加坡节点。

---

## 二、部署（两种方式）

### 方式 1：一键脚本（推荐）

1. 买好服务器后，用 SSH 登录（Windows 用 PuTTY / Terminal，Mac 用终端）：
   ```bash
   ssh root@你的服务器IP
   ```
2. 在服务器上执行一键安装（安装 Node 22 + 拉取代码 + 配置开机自启）：
   ```bash
   bash <(curl -fsSL https://你的脚本地址/install.sh)
   ```
   > 我把 `install.sh` 放在项目里了。你只需把整个 `recruit-server` 目录上传到服务器（见方式 2 的上传步骤），然后运行里面的脚本即可。
3. 浏览器打开 `http://服务器IP` 就能看到网站。

### 方式 2：手动部署（可控，推荐先走这个）

**第 1 步：安装 Node.js 22**

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs
node -v   # 应显示 v22.x
```

**第 2 步：上传项目文件**

先清空本地测试数据（服务器上会自动生成全新数据库和密钥），然后上传：

```bash
rm -f recruit-server/data/app.db recruit-server/data/secret.key
scp -r recruit-server root@你的服务器IP:/opt/
```

Windows 没有 scp 的话，用 FileZilla 或腾讯云/阿里云网页控制台的"文件上传"功能，把 `recruit-server` 整个文件夹传到 `/opt/` 目录。

**第 3 步：启动服务（systemd 守护 + 开机自启）**

```bash
# 给启动脚本执行权限
chmod +x /opt/recruit-server/start.sh

# 复制服务配置
cp /opt/recruit-server/zhaohuo.service /etc/systemd/system/

# 创建运行用户（不要用 root 跑服务）
useradd -r -s /usr/sbin/nologin zhaohuo 2>/dev/null || true
chown -R zhaohuo:zhaohuo /opt/recruit-server

# 启动并设置开机自启
systemctl daemon-reload
systemctl enable zhaohuo
systemctl start zhaohuo

# 查看状态
systemctl status zhaohuo
```

**第 4 步：配置防火墙**

在阿里云/腾讯云控制台的"安全组 / 防火墙"里，放行 **3000 端口**（或按下面 Nginx 方案放行 80/443）。

然后浏览器打开 `http://服务器IP:3000` —— 网站应该能打开了。

---

## 三、配置 Nginx + 域名 + HTTPS（正式上线推荐）

用 80 端口访问更正规，也方便配 HTTPS。

**第 1 步：安装 Nginx**
```bash
apt-get update && apt-get install -y nginx
```

**第 2 步：配置反向代理**

把项目里的 `nginx.conf.example` 复制到：
```bash
cp /opt/recruit-server/nginx.conf.example /etc/nginx/sites-available/zhaohuo
ln -s /etc/nginx/sites-available/zhaohuo /etc/nginx/sites-enabled/
# 把文件里的 你的域名或IP 替换成实际的
nano /etc/nginx/sites-available/zhaohuo
nginx -t && systemctl reload nginx
```

**第 3 步：配置 HTTPS（有域名后）**
```bash
apt-get install -y certbot python3-certbot-nginx
certbot --nginx -d 你的域名.com
```
certbot 会自动申请免费证书并配置好，证书 90 天自动续期。

---

## 四、日常运维

```bash
# 查看服务状态
systemctl status zhaohuo

# 重启服务（改了代码后）
systemctl restart zhaohuo

# 查看日志
journalctl -u zhaohuo -f

# 备份数据库（重要！）
cp /opt/recruit-server/data/app.db /opt/recruit-server/data/app.db.bak
```

**改了代码后如何更新**：把新的 `public/` 或 `server.js` 上传到服务器覆盖，然后 `systemctl restart zhaohuo`。

---

## 五、测试账号

网站登录页有"快速体验"按钮，一键进入。也可用：

| 角色 | 账号 | 密码 |
|---|---|---|
| 求职者 | demo_worker | 123456 |
| 招聘方 | demo_boss | 123456 |

正式使用时注册自己的账号即可。

---

## 六、常见问题

**Q：打开页面是空白 / 502？**
A：先看 `systemctl status zhaohuo` 是否 active；再看防火墙是否放行端口；最后看 `journalctl -u zhaohuo -f` 的报错。

**Q：`node:sqlite` 报错 ExperimentalWarning？**
A：这是正常提示，不影响使用。需要 Node 22.5+，脚本装的 Node 22 满足。

**Q：数据怎么清空？**
A：网站顶部"重置数据"按钮；或在服务器上删除 `data/app.db` 后重启服务。

**Q：国内服务器域名访问提示要备案？**
A：是的，国内节点强制备案。要么完成备案，要么换中国香港/新加坡节点（免备案）。用 IP 访问不受影响。

**Q：能多人同时用吗？**
A：能。数据都在服务器数据库，所有人看到的是同一份实时数据。报名用事务处理，不会超卖。
