#!/bin/bash
# 找活儿 · 服务器一键部署脚本
# 运行前：先把整个 recruit-server 目录上传到 /opt/recruit-server
# 用法：bash /opt/recruit-server/install.sh
set -e

echo "========== 找活儿 · 一键部署 =========="

if [ "$EUID" -ne 0 ]; then
  echo "请用 root 运行：sudo bash install.sh"
  exit 1
fi

APP_DIR=/opt/recruit-server

# 1. 安装 Node.js 22
if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d 'v')" -lt 22 ]; then
  echo "[1/5] 安装 Node.js 22..."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
else
  echo "[1/5] Node.js 已安装: $(node -v)"
fi

# 2. 创建运行用户
echo "[2/5] 创建运行用户..."
id -u zhaohuo >/dev/null 2>&1 || useradd -r -s /usr/sbin/nologin zhaohuo

# 3. 权限
echo "[3/5] 设置目录权限..."
chown -R zhaohuo:zhaohuo "$APP_DIR"
chmod +x "$APP_DIR/start.sh"

# 4. 安装 systemd 服务
echo "[4/5] 配置开机自启..."
cp "$APP_DIR/zhaohuo.service" /etc/systemd/system/zhaohuo.service
systemctl daemon-reload
systemctl enable zhaohuo
systemctl restart zhaohuo

# 5. 完成
echo "[5/5] 部署完成！"
sleep 2
systemctl status zhaohuo --no-pager || true
echo ""
echo "========== 访问地址 =========="
IP=$(curl -s ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')
echo "  http://$IP:3000"
echo ""
echo "如不能访问，请在云控制台安全组放行 3000 端口。"
echo "日志：journalctl -u zhaohuo -f"
