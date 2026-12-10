'use strict';
/**
 * 找活儿 · 招聘平台 —— 后端服务
 * 零第三方依赖：只用 Node.js 内置 http / crypto / fs 与内置 node:sqlite。
 * 数据落盘在 data/app.db，多人访问实时互通。
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DB_PATH = path.join(DATA_DIR, 'app.db');
const SECRET_PATH = path.join(DATA_DIR, 'secret.key');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

// 签名密钥：持久化，保证重启后 token 不失效
let SECRET;
if (fs.existsSync(SECRET_PATH)) {
  SECRET = fs.readFileSync(SECRET_PATH, 'utf8');
} else {
  SECRET = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(SECRET_PATH, SECRET, { mode: 0o600 });
}

const db = new DatabaseSync(DB_PATH);
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT UNIQUE NOT NULL,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'worker',
  name TEXT NOT NULL,
  company TEXT DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  boss_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  pay TEXT NOT NULL,
  unit TEXT NOT NULL,
  company TEXT NOT NULL,
  dist TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  spots INTEGER NOT NULL,
  applied INTEGER NOT NULL DEFAULT 0,
  "when" TEXT NOT NULL DEFAULT '',
  meet TEXT NOT NULL DEFAULT '',
  cover TEXT NOT NULL DEFAULT '',
  urgent TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'applied',
  created_at TEXT NOT NULL,
  UNIQUE(job_id, user_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL DEFAULT 'notice',
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`);

// ---------- 工具 ----------
const now = () => new Date().toISOString();
function hashPass(pass) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pass, salt, 64).toString('hex');
  return salt + ':' + hash;
}
function verifyPass(pass, stored) {
  try {
    const [salt, hash] = stored.split(':');
    const calc = crypto.scryptSync(pass, salt, 64).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(calc, 'hex'));
  } catch (e) { return false; }
}
function makeToken(user) {
  const payload = Buffer.from(JSON.stringify({ id: user.id, phone: user.phone, role: user.role })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return payload + '.' + sig;
}
function parseToken(token) {
  try {
    const [payload, sig] = String(token).split('.');
    const expect = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
    if (sig.length !== expect.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch (e) { return null; }
}
function currentUser(req) {
  // 分享网关会注入自己的 Authorization: Bearer sit_... 服务令牌（非用户 token），
  // 因此优先信任 URL 参数里的用户 token；仅在无 query token 时才用请求头（本地直连场景）
  let token = req._queryToken || '';
  if (!token) {
    const auth = req.headers['authorization'] || '';
    token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  }
  const claims = parseToken(token);
  if (!claims) return null;
  const row = db.prepare('SELECT id,phone,role,name,company FROM users WHERE id=?').get(claims.id);
  return row || null;
}
function json(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS'
  });
  res.end(body);
}
const ok = (res, data) => json(res, 200, { ok: true, data });
const fail = (res, code, msg) => json(res, code, { ok: false, error: msg });
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', c => {
      raw += c;
      if (raw.length > 1e6) { reject(new Error('请求过大')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch (e) { reject(new Error('JSON 格式错误')); }
    });
    req.on('error', reject);
  });
}
function rowJob(r) {
  if (!r) return null;
  return {
    id: r.id, boss_id: r.boss_id, title: r.title, pay: r.pay, unit: r.unit,
    company: r.company, dist: r.dist, tags: JSON.parse(r.tags || '[]'),
    spots: r.spots, applied: r.applied, when: r.when, meet: r.meet,
    cover: r.cover, urgent: r.urgent, detail: r.detail, status: r.status,
    created_at: r.created_at
  };
}

// ---------- 演示数据 ----------
function seedIfEmpty() {
  const n = db.prepare('SELECT COUNT(*) AS c FROM jobs').get().c;
  if (n > 0) return;

  const demoUsers = [
    { phone: 'demo_worker', pass: '123456', role: 'worker', name: '演示求职者', company: '' },
    { phone: 'demo_boss', pass: '123456', role: 'boss', name: '张老板', company: '××商业管理' },
    { phone: 'demo_boss2', pass: '123456', role: 'boss', name: '李主管', company: '××劳务' }
  ];
  for (const u of demoUsers) {
    const exists = db.prepare('SELECT id FROM users WHERE phone=?').get(u.phone);
    if (!exists) {
      db.prepare('INSERT INTO users(phone,pass_hash,role,name,company,created_at) VALUES(?,?,?,?,?,?)')
        .run(u.phone, hashPass(u.pass), u.role, u.name, u.company, now());
    }
  }
  const boss = db.prepare('SELECT id FROM users WHERE phone=?').get('demo_boss').id;
  const boss2 = db.prepare('SELECT id FROM users WHERE phone=?').get('demo_boss2').id;
  const t = now();
  const jobs = [
    { id: 'sec', boss_id: boss, title: '商场安保（夜班）', pay: '140', unit: '元/天', company: '××商业管理', dist: '2.3 km', tags: ['日结', '含餐补', '报名不收费'], spots: 10, applied: 6, when: '今晚 19:00', meet: '18:10 · 前湖大道××号', cover: '/assets/cover-security.png', urgent: '今晚', detail: '12月15日起 · 19:00 – 次日 7:00' },
    { id: 'factory', boss_id: boss2, title: '电子厂普工（两班倒）', pay: '18', unit: '元/小时', company: '××劳务', dist: '8.1 km', tags: ['含餐补', '包住', '报名不收费'], spots: 10, applied: 10, when: '明天 08:00', meet: '07:20 · 厂区南门', cover: '/assets/cover-factory.png', urgent: '', detail: '长期 · 两班倒 8:00–20:00 / 20:00–8:00' },
    { id: 'hotel', boss_id: boss, title: '酒店传菜（临时）', pay: '120', unit: '元/天', company: '××酒店', dist: '3.6 km', tags: ['日结', '含餐', '报名不收费'], spots: 8, applied: 3, when: '后天 11:00', meet: '10:30 · 酒店后厨', cover: '/assets/cover-restaurant.png', urgent: '', detail: '12月10日 · 11:00 – 20:00' }
  ];
  const ins = db.prepare(`INSERT INTO jobs(id,boss_id,title,pay,unit,company,dist,tags,spots,applied,"when",meet,cover,urgent,detail,status,created_at)
    VALUES(@id,@boss_id,@title,@pay,@unit,@company,@dist,@tags,@spots,@applied,@when,@meet,@cover,@urgent,@detail,@status,@created_at)`);
  for (const j of jobs) ins.run({ ...j, tags: JSON.stringify(j.tags), status: j.applied >= j.spots ? 'full' : 'open', created_at: t });

  const msgIns = db.prepare('INSERT INTO messages(job_id,user_id,type,content,created_at) VALUES(?,?,?,?,?)');
  msgIns.run('sec', boss, 'notice', '【订单卡】商场安保夜班 · 140元/天 · 日结含餐补 · 今晚19:00上岗，18:10前湖大道××号集合', t);
  msgIns.run('sec', boss, 'notice', '【面试通知】请已报名的工友今晚18:00到集合点找张队长，带身份证', t);
  msgIns.run('factory', boss2, 'notice', '【集合通知】明天07:20厂区南门集合，带身份证与银行卡', t);
  db.prepare('INSERT INTO notices(title,body,created_at) VALUES(?,?,?)')
    .run('平台公告', '找活儿只做用工对接：不收报名押金、不做到岗签到与信用评分、不介入线下工资结算。', t);
}
seedIfEmpty();

// ---------- 路由 ----------
const routes = {
  'GET /api/health': async () => ({ body: { ok: true, data: { status: 'up', time: now(), version: 'v2-querytoken' } } }),

  'GET /api/diag': async (req) => ({ body: { ok: true, data: {
    rawUrl: req.url,
    queryTokenSeen: req._queryToken ? req._queryToken.slice(0, 20) + '...' : '(none)',
    authHeader: req.headers['authorization'] ? req.headers['authorization'].slice(0, 20) + '...' : '(none)'
  } } }),

  'POST /api/register': async (req) => {
    const b = await readBody(req);
    const phone = String(b.phone || '').trim();
    const pass = String(b.pass || '');
    const role = b.role === 'boss' ? 'boss' : 'worker';
    const name = String(b.name || '').trim();
    if (!phone || phone.length < 3) return { code: 400, body: { ok: false, error: '请填写手机号/账号' } };
    if (pass.length < 6) return { code: 400, body: { ok: false, error: '密码至少 6 位' } };
    if (!name) return { code: 400, body: { ok: false, error: '请填写称呼' } };
    if (db.prepare('SELECT id FROM users WHERE phone=?').get(phone)) return { code: 409, body: { ok: false, error: '该账号已注册' } };
    const info = db.prepare('INSERT INTO users(phone,pass_hash,role,name,company,created_at) VALUES(?,?,?,?,?,?)')
      .run(phone, hashPass(pass), role, name, String(b.company || ''), now());
    const user = db.prepare('SELECT id,phone,role,name,company FROM users WHERE id=?').get(info.lastInsertRowid);
    return { body: { ok: true, data: { token: makeToken(user), user } } };
  },

  'POST /api/login': async (req) => {
    const b = await readBody(req);
    const phone = String(b.phone || '').trim();
    const pass = String(b.pass || '');
    const row = db.prepare('SELECT * FROM users WHERE phone=?').get(phone);
    if (!row || !verifyPass(pass, row.pass_hash)) return { code: 401, body: { ok: false, error: '账号或密码错误' } };
    const user = { id: row.id, phone: row.phone, role: row.role, name: row.name, company: row.company };
    return { body: { ok: true, data: { token: makeToken(user), user } } };
  },

  'GET /api/me': async (req) => {
    const u = currentUser(req);
    if (!u) return { code: 401, body: { ok: false, error: '未登录' } };
    return { body: { ok: true, data: u } };
  },

  'GET /api/jobs': async (req) => {
    const rows = db.prepare('SELECT * FROM jobs ORDER BY CASE WHEN urgent<>\'\' THEN 0 ELSE 1 END, created_at DESC').all();
    return { body: { ok: true, data: rows.map(rowJob) } };
  },

  'GET /api/jobs/:id': async (req, params) => {
    const job = rowJob(db.prepare('SELECT * FROM jobs WHERE id=?').get(params.id));
    if (!job) return { code: 404, body: { ok: false, error: '订单不存在' } };
    return { body: { ok: true, data: job } };
  },

  'POST /api/jobs': async (req) => {
    const u = currentUser(req);
    if (!u) return { code: 401, body: { ok: false, error: '请先登录' } };
    if (u.role !== 'boss') return { code: 403, body: { ok: false, error: '只有招聘方可以发布订单' } };
    const b = await readBody(req);
    const text = String(b.text || '');
    if (!text.trim()) return { code: 400, body: { ok: false, error: '请粘贴招聘内容' } };
    // 合规校验 —— 平台红线
    const violations = [];
    if (/押金|保证金|报名费/.test(text)) violations.push('报名收费：不得收取任何押金/保证金/报名费');
    if (/只要汉族|不要.*族|限.*族/.test(text)) violations.push('民族限制：不得按民族设置用工条件');
    if (violations.length) return { code: 422, body: { ok: false, error: '内容未通过合规检查', violations } };
    const payM = text.match(/(\d+)\s*元\s*\/?\s*(天|小时)/);
    const spotsM = text.match(/(\d+)\s*(名|人)/);
    const id = 'j' + Date.now().toString(36);
    const job = {
      id, boss_id: u.id,
      title: String(b.title || text.slice(0, 18)),
      pay: payM ? payM[1] : '面议', unit: payM ? (payM[2] === '小时' ? '元/小时' : '元/天') : '',
      company: u.company || u.name, dist: '—', tags: ['新发布', '报名不收费'],
      spots: spotsM ? Math.min(999, parseInt(spotsM[1], 10)) : 10, applied: 0,
      when: String(b.when || '待定'), meet: String(b.meet || '待通知'),
      cover: '/assets/cover-factory.png', urgent: '', detail: text,
      status: 'open', created_at: now()
    };
    db.prepare(`INSERT INTO jobs(id,boss_id,title,pay,unit,company,dist,tags,spots,applied,"when",meet,cover,urgent,detail,status,created_at)
      VALUES(@id,@boss_id,@title,@pay,@unit,@company,@dist,@tags,@spots,@applied,@when,@meet,@cover,@urgent,@detail,@status,@created_at)`)
      .run({ ...job, tags: JSON.stringify(job.tags) });
    db.prepare('INSERT INTO messages(job_id,user_id,type,content,created_at) VALUES(?,?,?,?,?)')
      .run(id, u.id, 'notice', '【订单卡】' + text.slice(0, 120), now());
    return { body: { ok: true, data: job } };
  },

  'POST /api/jobs/:id/apply': async (req, params) => {
    const u = currentUser(req);
    if (!u) return { code: 401, body: { ok: false, error: '请先登录' } };
    if (u.role !== 'worker') return { code: 403, body: { ok: false, error: '只有求职者可以报名' } };
    const job = db.prepare('SELECT * FROM jobs WHERE id=?').get(params.id);
    if (!job) return { code: 404, body: { ok: false, error: '订单不存在' } };
    const dup = db.prepare('SELECT id FROM applications WHERE job_id=? AND user_id=?').get(params.id, u.id);
    if (dup) return { code: 409, body: { ok: false, error: '你已经报名过这个订单' } };
    // 事务内判定名额，避免并发超卖
    db.exec('BEGIN');
    try {
      const fresh = db.prepare('SELECT applied,spots FROM jobs WHERE id=?').get(params.id);
      const status = fresh.applied < fresh.spots ? 'applied' : 'waiting';
      db.prepare('INSERT INTO applications(job_id,user_id,status,created_at) VALUES(?,?,?,?)')
        .run(params.id, u.id, status, now());
      if (status === 'applied') db.prepare('UPDATE jobs SET applied=applied+1 WHERE id=?').run(params.id);
      db.exec('COMMIT');
      return { body: { ok: true, data: { status, applied: fresh.applied + (status === 'applied' ? 1 : 0) } } };
    } catch (e) {
      db.exec('ROLLBACK');
      return { code: 500, body: { ok: false, error: '报名失败：' + e.message } };
    }
  },

  'GET /api/my/applications': async (req) => {
    const u = currentUser(req);
    if (!u) return { code: 401, body: { ok: false, error: '未登录' } };
    const rows = db.prepare(`SELECT a.job_id,a.status,a.created_at,j.title,j.pay,j.unit,j.company,j.meet
      FROM applications a JOIN jobs j ON j.id=a.job_id WHERE a.user_id=? ORDER BY a.created_at DESC`).all(u.id);
    return { body: { ok: true, data: rows } };
  },

  'GET /api/jobs/:id/applications': async (req, params) => {
    const u = currentUser(req);
    if (!u) return { code: 401, body: { ok: false, error: '未登录' } };
    const job = db.prepare('SELECT boss_id FROM jobs WHERE id=?').get(params.id);
    if (!job) return { code: 404, body: { ok: false, error: '订单不存在' } };
    if (job.boss_id !== u.id) return { code: 403, body: { ok: false, error: '只能查看自己订单的报名者' } };
    const rows = db.prepare(`SELECT a.id,a.status,a.created_at,u.name,u.phone FROM applications a
      JOIN users u ON u.id=a.user_id WHERE a.job_id=? ORDER BY a.created_at DESC`).all(params.id);
    return { body: { ok: true, data: rows } };
  },

  'GET /api/jobs/:id/messages': async (req, params) => {
    if (!db.prepare('SELECT id FROM jobs WHERE id=?').get(params.id)) return { code: 404, body: { ok: false, error: '订单不存在' } };
    const rows = db.prepare(`SELECT m.id,m.type,m.content,m.created_at,u.name,u.role FROM messages m
      JOIN users u ON u.id=m.user_id WHERE m.job_id=? ORDER BY m.id ASC`).all(params.id);
    return { body: { ok: true, data: rows } };
  },

  'POST /api/jobs/:id/messages': async (req, params) => {
    const u = currentUser(req);
    if (!u) return { code: 401, body: { ok: false, error: '请先登录' } };
    const b = await readBody(req);
    const content = String(b.content || '').trim();
    if (!content) return { code: 400, body: { ok: false, error: '内容不能为空' } };
    const type = b.type === 'confirm' ? 'confirm' : 'chat';
    db.prepare('INSERT INTO messages(job_id,user_id,type,content,created_at) VALUES(?,?,?,?,?)')
      .run(params.id, u.id, type, content, now());
    if (type === 'confirm') {
      db.prepare("UPDATE applications SET status='confirmed' WHERE job_id=? AND user_id=?").run(params.id, u.id);
    }
    return { body: { ok: true, data: { id: Date.now() } } };
  },

  'GET /api/notices': async () => ({ body: { ok: true, data: db.prepare('SELECT * FROM notices ORDER BY id DESC').all() } }),

  'GET /api/debug/state': async () => ({
    body: { ok: true, data: {
      users: db.prepare('SELECT id,phone,role,name FROM users').all(),
      jobs: db.prepare('SELECT id,title,applied,spots,status FROM jobs').all(),
      applications: db.prepare('SELECT job_id,user_id,status FROM applications').all(),
      messages: db.prepare('SELECT job_id,type,content FROM messages').all()
    } }
  }),

  'POST /api/seed/reset': async (req) => {
    const u = currentUser(req);
    if (!u) return { code: 401, body: { ok: false, error: '请先登录' } };
    db.exec('DELETE FROM applications; DELETE FROM messages; DELETE FROM jobs; DELETE FROM notices;');
    seedIfEmpty();
    return { body: { ok: true, data: { reset: true } } };
  }
};

// ---------- 静态文件 ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8'
};
function serveStatic(res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) {
      // SPA 兜底
      fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (e2, html) => {
        if (e2) { res.writeHead(404); return res.end('Not found'); }
        res.writeHead(200, { 'Content-Type': MIME['.html'] });
        res.end(html);
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  });
}

// ---------- 服务器 ----------
const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return json(res, 204, {});
  const url = new URL(req.url, 'http://localhost');
  req._queryToken = url.searchParams.get('token') || '';
  const key = req.method + ' ' + url.pathname;

  if (routes[key]) {
    try {
      const r = await routes[key](req, {});
      return json(res, r.code || 200, r.body);
    } catch (e) {
      console.error('[route error]', key, e);
      return fail(res, 500, '服务器错误：' + e.message);
    }
  }
  // 带参数的路由
  const m1 = url.pathname.match(/^\/api\/jobs\/([^/]+)\/apply$/);
  if (req.method === 'POST' && m1) {
    try { const r = await routes['POST /api/jobs/:id/apply'](req, { id: m1[1] }); return json(res, r.code || 200, r.body); }
    catch (e) { return fail(res, 500, e.message); }
  }
  const m2 = url.pathname.match(/^\/api\/jobs\/([^/]+)\/applications$/);
  if (req.method === 'GET' && m2) {
    try { const r = await routes['GET /api/jobs/:id/applications'](req, { id: m2[1] }); return json(res, r.code || 200, r.body); }
    catch (e) { return fail(res, 500, e.message); }
  }
  const m3 = url.pathname.match(/^\/api\/jobs\/([^/]+)\/messages$/);
  if (m3) {
    const handler = req.method === 'GET' ? routes['GET /api/jobs/:id/messages'] : req.method === 'POST' ? routes['POST /api/jobs/:id/messages'] : null;
    if (handler) {
      try { const r = await handler(req, { id: m3[1] }); return json(res, r.code || 200, r.body); }
      catch (e) { return fail(res, 500, e.message); }
    }
  }
  const m4 = url.pathname.match(/^\/api\/jobs\/([^/]+)$/);
  if (req.method === 'GET' && m4) {
    try { const r = await routes['GET /api/jobs/:id'](req, { id: m4[1] }); return json(res, r.code || 200, r.body); }
    catch (e) { return fail(res, 500, e.message); }
  }
  if (url.pathname.startsWith('/api/')) return fail(res, 404, '接口不存在');
  serveStatic(res, url.pathname);
});

server.listen(PORT, () => {
  console.log(`找活儿服务已启动: http://localhost:${PORT}`);
  console.log(`数据库: ${DB_PATH}`);
  console.log('演示账号: demo_worker / demo_boss / demo_boss2  密码均为 123456');
});
