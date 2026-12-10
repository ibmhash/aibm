#!/bin/bash
# 找活儿服务启动脚本（供 systemd 调用）
cd /opt/recruit-server || exit 1
export PORT=3000
export NODE_ENV=production
exec /usr/bin/node server.js
