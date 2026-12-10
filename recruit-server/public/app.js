'use strict';
/* 找活儿 · 前端（API 驱动，数据全部来自服务端） */

const state = {
  token: localStorage.getItem('zh_token') || '',
  user: null,
  role: 'worker',
  jobs: [],
  myApps: [],
  messages: [],
  current: '',
  screen: 'today',
  big: localStorage.getItem('zh_big') === '1',
  draft: '今晚前湖大道需要10名安保 最少做10天 19:00-次日7:00 140元/天含餐补 日结 要求年龄18-50岁 带身份证',
  reviewed: false,
  confirmed: false
};

/* ---------- 网络 ---------- */
// WorkBuddy 分享链接需要通过 sharecode 鉴权；从页面地址读取并附到每个接口请求
const SHARE_CODE = new URLSearchParams(location.search).get('sharecode') || '';
function withShare(path, includeToken) {
  const params = [];
  if (SHARE_CODE) params.push('sharecode=' + encodeURIComponent(SHARE_CODE));
  // 分享网关会剥离 Authorization 头，token 同时放 URL 参数透传（仅接口请求）
  if (includeToken && state.token) params.push('token=' + encodeURIComponent(state.token));
  if (!params.length) return path;
  return path + (path.indexOf('?') >= 0 ? '&' : '?') + params.join('&');
}
async function api(method, path, data) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  const res = await fetch(withShare(path, true), {
    method,
    headers,
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  let body;
  try { body = await res.json(); } catch (e) { body = { ok: false, error: '服务返回异常' }; }
  if (!res.ok || !body.ok) {
    const err = new Error(body.error || '请求失败');
    err.violations = body.violations;
    err.status = res.status;
    throw err;
  }
  return body.data;
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 图标 ---------- */
const svg = {
  pin: '<svg class="ic sm" viewBox="0 0 24 24"><path d="M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  clock: '<svg class="ic sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  shield: '<svg class="ic sm" viewBox="0 0 24 24"><path d="M12 3l8 3v5c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  check: '<svg class="ic sm" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>',
  search: '<svg class="ic" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.2-4.2"/></svg>',
  chat: '<svg class="ic" viewBox="0 0 24 24"><path d="M5 6h14v9h-8l-4 3v-3H5z"/></svg>',
  user: '<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5"/></svg>',
  list: '<svg class="ic" viewBox="0 0 24 24"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg>',
  arrow: '<svg class="ic sm" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  flag: '<svg class="ic sm" viewBox="0 0 24 24"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>',
  video: '<svg class="ic sm" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M7 4l13 8-13 8z"/></svg>'
};
const navIcons = { feed: svg.search, msg: svg.chat, mine: svg.user, order: svg.list };

/* ---------- 工具 ---------- */
function toast(t) {
  const el = document.getElementById('toast');
  el.textContent = t; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2000);
}
function seats(done, total) {
  let h = '<div class="d">';
  for (let i = 0; i < Math.min(total, 10); i++) h += '<i class="' + (i < done ? 'f' : '') + '"></i>';
  return h + '</div>';
}
const pct = (done, total) => Math.min(100, Math.round(done / total * 100));
const job = id => state.jobs.find(j => j.id === id) || state.jobs[0];
const myApp = id => state.myApps.find(a => a.job_id === id);
function go(s) { state.screen = s; render(); loadScreenData(s); }

async function loadScreenData(s) {
  try {
    if ((s === 'group' || s === 'detail') && state.current) {
      state.messages = await api('GET', '/api/jobs/' + encodeURIComponent(state.current) + '/messages');
    }
    if (['today', 'feed', 'gap', 'mine', 'msg'].includes(s)) {
      state.jobs = await api('GET', '/api/jobs');
    }
    if (s === 'mine' || s === 'today') {
      if (state.user && state.user.role === 'worker') state.myApps = await api('GET', '/api/my/applications');
    }
    render();
  } catch (e) { /* 渲染仍保留旧数据 */ }
}

/* ---------- 登录 / 注册 ---------- */
function showAuth() {
  document.getElementById('auth').style.display = 'flex';
  document.getElementById('main').style.display = 'none';
}
function hideAuth() {
  document.getElementById('auth').style.display = 'none';
  document.getElementById('main').style.display = 'flex';
}
let authMode = 'login';
let authRole = 'worker';
function renderAuth() {
  document.querySelectorAll('#auth .tabs button').forEach(b => b.classList.toggle('on', b.dataset.mode === authMode));
  document.querySelectorAll('#auth .roles button').forEach(b => b.classList.toggle('on', b.dataset.role === authRole));
  document.getElementById('authSubmit').textContent = authMode === 'login' ? '登录' : '注册并进入';
  document.getElementById('authNameWrap').style.display = authMode === 'register' ? '' : 'none';
  document.getElementById('authCompanyWrap').style.display = (authMode === 'register' && authRole === 'boss') ? '' : 'none';
  document.getElementById('authErr').style.display = 'none';
}
async function submitAuth() {
  const phone = document.getElementById('authPhone').value.trim();
  const pass = document.getElementById('authPass').value;
  const name = document.getElementById('authName').value.trim();
  const company = document.getElementById('authCompany').value.trim();
  const errEl = document.getElementById('authErr');
  const showErr = m => { errEl.textContent = m; errEl.style.display = 'block'; };
  if (!phone || !pass) return showErr('请填写账号和密码');
  try {
    let data;
    if (authMode === 'login') {
      data = await api('POST', '/api/login', { phone, pass });
    } else {
      if (!name) return showErr('请填写称呼');
      data = await api('POST', '/api/register', { phone, pass, role: authRole, name, company });
    }
    state.token = data.token; state.user = data.user; state.role = data.user.role;
    localStorage.setItem('zh_token', state.token);
    state.screen = state.role === 'worker' ? 'today' : 'gap';
    hideAuth(); await refreshAll();
  } catch (e) { showErr(e.message); }
}
async function loginDemo(role) {
  try {
    const phone = role === 'boss' ? 'demo_boss' : 'demo_worker';
    const data = await api('POST', '/api/login', { phone, pass: '123456' });
    state.token = data.token; state.user = data.user; state.role = data.user.role;
    localStorage.setItem('zh_token', state.token);
    state.screen = state.role === 'worker' ? 'today' : 'gap';
    hideAuth(); await refreshAll(); toast('已进入演示账号');
  } catch (e) { toast(e.message); }
}
async function logout() {
  state.token = ''; state.user = null;
  localStorage.removeItem('zh_token');
  state.screen = 'today'; showAuth(); renderAuth();
}

/* ---------- 刷新数据 ---------- */
async function refreshAll() {
  try {
    state.jobs = await api('GET', '/api/jobs');
    if (state.user) state.myApps = await api('GET', '/api/my/applications');
    render();
    await loadScreenData(state.screen);
  } catch (e) {
    if (e.status === 401) { logout(); return; }
    toast(e.message);
  }
}

/* ---------- 页面渲染（原稿页面，数据来自服务端） ---------- */
const screens = {};

screens.today = () => {
  const j = state.jobs[0];
  if (!j) return emptyView('今天还没有订单', '招聘方发布后这里会显示最近的活');
  const mine = myApp(j.id);
  return `
  <div class="hero">
    <div class="date">${new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}</div>
    <div class="when">${state.jobs.length} 单正在招人</div>
    <div class="job">
      <div class="row"><span class="h" style="font-size:18px">${esc(j.title)}</span><span class="pill u">${esc(j.tags[0] || '日结')}</span></div>
      <div style="margin-top:6px;font-weight:600">${esc(j.pay)} ${esc(j.unit)}</div>
      <div class="dm s" style="margin-top:2px">${esc(j.when)}</div>
      <div class="dm s">${esc(j.meet)} · ${esc(j.dist)}</div>
      <div class="btns">
        <button class="b" data-act="toast" data-t="已为你规划导航路线">导航</button>
        <button class="b" style="flex:1;background:transparent;color:#fff;border-color:rgba(255,255,255,.45)" data-act="openJob" data-id="${j.id}">查看详情</button>
      </div>
    </div>
  </div>
  <div class="t"><span class="h" style="font-size:18px">附近能马上上岗</span><span class="l s" data-nav="feed">全部 ${state.jobs.length} 单 ›</span></div>
  ${state.jobs.slice(0, 2).map(ticketCard).join('')}
  ${nav('feed')}`;
};

screens.feed = () => `
  <div class="t"><span class="h" style="font-size:24px;line-height:32px">找活</span><span class="l s">附近 ▾</span></div>
  <div style="display:flex;gap:8px;padding:0 16px 12px;overflow:hidden">
    <button class="b m" style="height:36px;border-radius:18px;padding:0 14px;font-size:14px">全部</button>
    <button class="b" style="height:36px;border-radius:18px;padding:0 14px;font-size:14px">日结</button>
    <button class="b" style="height:36px;border-radius:18px;padding:0 14px;font-size:14px">安保</button>
    <button class="b" style="height:36px;border-radius:18px;padding:0 14px;font-size:14px">工厂</button>
  </div>
  ${state.jobs.length ? state.jobs.map(gigCard).join('') : emptyInner('暂时没有附近的活', '招聘方发布后会自动出现在这里')}
  ${nav('feed')}`;

screens.detail = () => {
  const j = job(state.current);
  if (!j) return emptyView('订单不存在', '返回列表重试');
  const left = j.spots - j.applied;
  const mine = myApp(j.id);
  const btn = mine
    ? `<button class="b m" data-go="group">${mine.status === 'confirmed' ? '已进入订单群' : '查看我的报名'}</button>`
    : `<button class="b m" data-act="apply" data-id="${j.id}">${left > 0 ? '报名' : '加入候补'}</button>`;
  return `
  <div class="t"><span class="back" data-nav="feed">‹</span><span class="ttl">订单详情</span><span class="s" data-act="toast" data-t="已提交举报">${svg.flag} 举报</span></div>
  <div class="c dk" style="margin-top:0">
    <div class="h" style="font-size:19px">${esc(j.title)}</div>
    <div style="margin:6px 0 2px"><span class="h g" style="font-size:40px;color:#fff;line-height:46px">${esc(j.pay)}</span><span class="s dm"> ${esc(j.unit)}</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 14px">${j.tags.map(t => '<span class="pill" style="background:rgba(255,255,255,.12);color:#fff">' + esc(t) + '</span>').join('')}</div>
    <div class="r" style="border-color:rgba(255,255,255,.15)"><span>已报名 ${j.applied} / ${j.spots} 人</span><span class="h" style="font-size:18px">${left > 0 ? '还差 ' + left + ' 人' : '已满员'}</span></div>
    <div class="pg" style="background:rgba(255,255,255,.18)"><i style="width:${pct(j.applied, j.spots)}%;background:#8FD3AC"></i></div>
  </div>
  <div class="c">
    <div class="r"><span>用工单位</span><span>${esc(j.company)} ${svg.check}</span></div>
    <div class="r"><span>企业认证</span><span class="g">✓ 企业已认证</span></div>
    <div class="r"><span>工期班次</span><span style="text-align:right">${esc(j.detail)}</span></div>
    <div class="r"><span>上岗时间</span><span style="text-align:right">${esc(j.when)}</span></div>
    <div class="r"><span>集合</span><span style="text-align:right">${esc(j.meet)}</span></div>
  </div>
  <div class="c">
    <div class="h" style="margin-bottom:6px">薪资明细</div>
    <div class="r"><span>基础工价</span><span>${esc(j.pay)} ${esc(j.unit)}</span></div>
    <div class="r"><span>无条件可得</span><span class="g">${esc(j.pay)} ${esc(j.unit)} · 无扣款</span></div>
  </div>
  <div class="c">
    <div class="h" style="margin-bottom:6px">报名条件</div>
    <div class="r"><span>实名认证</span><span class="g">${svg.check} 已满足</span></div>
    <div class="r"><span>年龄</span><span>18–50 岁</span></div>
    <div class="r"><span>平台规则</span><span class="g">报名不收费</span></div>
  </div>
  <div style="height:64px"></div>
  <div class="bar"><button class="b" data-go="group">订单群</button>${btn}</div>`;
};

screens.applyDone = () => {
  const j = job(state.current);
  return `
  <div class="t"><span class="back" data-go="group">×</span><span class="ttl">报名成功</span><span></span></div>
  <div style="text-align:center;padding:24px 20px 8px">
    <div style="width:64px;height:64px;border-radius:50%;background:var(--soft);color:var(--green);display:flex;align-items:center;justify-content:center;margin:0 auto 12px;font-size:34px">✓</div>
    <div class="h" style="font-size:24px">报名成功</div>
    <div class="l s">名额已为你留好</div>
  </div>
  <div class="c">
    <div class="h" style="font-size:18px">${esc(j.title)}</div>
    <div class="r"><span>已报名</span><span class="h">${j.applied} / ${j.spots}</span></div>
    <div class="r"><span>上岗</span><span style="text-align:right">${esc(j.when)}</span></div>
    <div class="r"><span>集合</span><span style="text-align:right">${esc(j.meet)}</span></div>
  </div>
  <div class="c l s">
    <div class="r"><span>1 &nbsp;已进入订单群，所有通知都在群里</span></div>
    <div class="r"><span>2 &nbsp;到岗前我们会提醒你，不需要额外操作</span></div>
    <div class="r"><span>3 &nbsp;有疑问可私聊招聘方，具体事项线下对接</span></div>
  </div>
  <div style="height:64px"></div>
  <div class="bar"><button class="b m" data-go="group">进入订单群</button><button class="b" data-nav="feed">返回找活</button></div>`;
};

screens.wait = () => {
  const j = job(state.current);
  return `
  <div class="t"><span class="back" data-nav="detail">‹</span><span class="ttl">候补中</span><span></span></div>
  <div class="c" style="text-align:center;padding:24px 16px">
    <div class="h" style="font-size:20px">${esc(j.title)}</div>
    <div class="w" style="font-size:16px;margin-top:4px">名额已满 · 已加入候补</div>
    <div class="l s" style="margin-top:12px">有人缺席时按顺序递补并立刻通知你，递补后请在 2 小时内确认，逾期顺延给下一位。</div>
  </div>
  <div class="c">
    <div class="r"><span>上岗时间</span><span>${esc(j.when)}</span></div>
    <div class="r"><span>当前已报名</span><span>${j.applied} / ${j.spots}</span></div>
    <div class="r"><span>集合</span><span>${esc(j.meet)}</span></div>
  </div>
  <div style="height:64px"></div>
  <div class="bar"><button class="b" data-nav="feed">看类似订单</button></div>`;
};

screens.group = () => {
  const j = job(state.current);
  if (!j) return emptyView('订单不存在', '返回列表重试');
  const msgs = state.messages;
  const mine = myApp(j.id);
  const confirmed = mine && mine.status === 'confirmed';
  return `
  <div class="summary">
    <div class="r"><span class="h s" style="font-size:15px">${esc(j.company)} · 订单群</span><span class="g s" data-nav="detail">订单详情 ›</span></div>
    <div class="l tiny" style="margin-top:2px">${esc(j.title)} · ${esc(j.pay)} ${esc(j.unit)}</div>
  </div>
  ${mine && mine.status !== 'confirmed' ? '<div class="todo"><span>有 1 件事待你确认 ›</span>' + svg.arrow + '</div>' : ''}
  ${msgs.length ? msgs.map(m => {
    const lab = m.type === 'confirm' ? '确认' : (m.content.indexOf('集合') >= 0 ? '集合' : '公告');
    const labCls = m.type === 'confirm' ? 'confirm' : (lab === '集合' ? 'meet' : '');
    return `<div class="msg">
      <span class="lab ${labCls}">${lab}</span>
      <div class="who"><span class="av">招</span>${esc(m.name)} · ${esc(m.role === 'boss' ? '招聘方' : '求职者')}</div>
      <div class="body"><div class="s">${esc(m.content)}</div><div class="l tiny" style="margin-top:8px">${new Date(m.created_at).toLocaleString('zh-CN')}</div></div>
    </div>`;
  }).join('') : emptyInner('群里还没有通知', '招聘方发布订单后会自动推送通知卡')}
  ${mine && mine.status !== 'confirmed' ? `<div class="msg">
    <div class="who"><span class="av">你</span>${esc(state.user ? state.user.name : '我')} · 待确认</div>
    <div class="body"><div class="h" style="font-size:17px">到岗确认</div>
      <div class="s" style="margin-top:4px">${esc(j.when)} 上岗，请确认是否到岗</div>
    </div>
    <div class="acts">
      <button class="b" data-act="toast" data-t="已回复无法参加">无法参加</button>
      <button class="b m" data-act="confirm" data-id="${j.id}">确认到岗</button>
    </div>
    <div class="stamp ${confirmed ? 'show' : ''}" id="stamp">已确认</div>
  </div>` : ''}
  <div class="hint">本群仅招聘方可发通知，咨询走私聊</div>
  ${nav('msg')}`;
};

screens.mine = () => `
  <div class="t"><span class="ttl">我的</span><span></span></div>
  <div class="c" style="display:flex;align-items:center;gap:12px">
    <div style="width:52px;height:52px;border-radius:50%;background:var(--soft);color:var(--softink);display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:600">${esc((state.user && state.user.name || '我').slice(0, 1))}</div>
    <div><div class="h" style="font-size:18px">${esc(state.user ? state.user.name : '求职者')}</div><div class="l s">${state.user && state.user.role === 'boss' ? '招聘方' : '求职者'} · ${esc(state.user ? state.user.phone : '')}</div></div>
  </div>
  <div class="c">
    <div class="r"><span>我的报名</span><span class="l">${state.myApps.length} 条 ${svg.arrow}</span></div>
    <div class="r"><span>大字模式</span><span class="switch ${state.big ? 'on' : ''}" data-act="bigToggle"><i></i></span></div>
  </div>
  ${state.myApps.length ? '<div class="c"><div class="h" style="margin-bottom:6px">报名记录</div>' + state.myApps.map(a => `<div class="r"><span>${esc(a.title)}</span><span class="s ${a.status === 'confirmed' ? 'g' : ''}">${({ applied: '已报名', waiting: '候补中', confirmed: '已确认' })[a.status] || a.status}</span></div>`).join('') + '</div>' : ''}
  <div class="c l s">
    <div style="font-weight:600;color:var(--ink);margin-bottom:6px">平台边界</div>
    <div>只做用工对接：不收报名押金、不介入线下工资结算、不做到岗签到与信用评分。群内通知由招聘方发，咨询走私聊。</div>
  </div>
  <button class="b block" style="width:calc(100% - 32px);margin:0 16px 12px" data-act="logout">退出登录</button>
  ${nav('mine')}`;

screens.msg = () => `
  <div class="t"><span class="ttl">消息</span><span></span></div>
  ${state.myApps.length ? state.myApps.map(a => `<div class="c" data-act="openGroup" data-id="${a.job_id}"><div class="r"><span class="h">${esc(a.title)} · 订单群</span><span class="l tiny">${new Date(a.created_at).toLocaleDateString('zh-CN')}</span></div><div class="l s">点击查看群通知与确认卡</div></div>`).join('') : emptyInner('还没有消息', '报名订单后，群通知会出现在这里')}
  ${nav('msg')}`;

/* ===== 招聘方 ===== */
screens.gap = () => {
  const jobs = state.jobs;
  const totalNeed = jobs.reduce((a, j) => a + (j.spots - j.applied), 0);
  const totalApplied = jobs.reduce((a, j) => a + j.applied, 0);
  const totalSpots = jobs.reduce((a, j) => a + j.spots, 0);
  return `
  <div class="t"><span class="h" style="font-size:20px">今天还缺人吗</span><button class="b m" style="height:38px;font-size:14px" data-go="publish">+ 发布订单</button></div>
  <div class="c dk" style="margin-top:0">
    <div class="s dm">${jobs.length} 个订单</div>
    <div style="display:flex;align-items:baseline;gap:8px;margin-top:4px"><span class="h" style="font-size:44px;line-height:52px">${totalNeed}</span><span style="font-size:16px">人还没满员</span></div>
    <div class="r" style="border-color:rgba(255,255,255,.15);margin-top:6px"><span>已报名 ${totalApplied} / 计划 ${totalSpots}</span><span class="h">剩余 ${totalNeed}</span></div>
    <div class="pg" style="background:rgba(255,255,255,.18);margin:10px 0 0"><i style="width:${pct(totalApplied, totalSpots)}%;background:#8FD3AC"></i></div>
  </div>
  <div class="t" style="height:40px"><span class="h s" style="font-size:15px">按紧急程度</span><span class="l s">全部订单</span></div>
  ${jobs.length ? jobs.map(j => {
    const left = j.spots - j.applied;
    return `<div class="c" data-act="openBoard" data-id="${j.id}">
      <div class="r" style="border:0;padding-top:0"><span class="h" style="font-size:17px">${esc(j.title)}</span><span class="pill u">${esc(j.when)}</span></div>
      <div class="s" style="color:var(--amber);font-weight:600;margin:4px 0">${left > 0 ? '还缺 ' + left + ' 人' : '已满员'}</div>
      <div class="pg"><i style="width:${pct(j.applied, j.spots)}%"></i></div>
      <div class="l s" style="margin-top:6px">已报名 ${j.applied} / ${j.spots} · 剩余 ${left}</div>
    </div>`;
  }).join('') : emptyInner('还没有订单', '点击右上角发布第一单')}
  ${nav('order')}`;
};

screens.publish = () => `
  <div class="t"><span class="back" data-nav="gap">‹</span><span class="ttl">发布订单</span><span></span></div>
  <div class="field"><label>粘贴原有招聘文字，自动识别</label>
    <textarea id="paste">${esc(state.draft)}</textarea>
  </div>
  <div class="hint">提交后自动检查报名收费、民族限制等内容</div>
  <div class="bar"><button class="b m block" data-act="submit">提交并发布</button></div>`;

screens.board = () => {
  const j = job(state.current);
  if (!j) return emptyView('订单不存在', '返回列表重试');
  const left = j.spots - j.applied;
  return `
  <div class="t"><span class="back" data-nav="gap">‹</span><span class="ttl">订单看板</span></div>
  <div class="c" style="margin-top:0">
    <div class="h" style="font-size:18px">${esc(j.title)}</div>
    <div class="l s">${esc(j.when)} 开始</div>
    <div style="display:flex;align-items:baseline;gap:8px;margin-top:12px"><span class="h g" style="font-size:42px;line-height:48px">${j.applied}</span><span>已报名 / 计划 ${j.spots} 人</span></div>
    <div class="pg"><i style="width:${pct(j.applied, j.spots)}%"></i></div>
    <div class="r"><span>剩余名额</span><span class="h w" style="font-size:18px">${left}</span></div>
    <div class="seats" style="text-align:left;margin-top:6px">${seats(Math.min(j.applied, 10), 10)}</div>
  </div>
  <div class="c">
    <div class="r"><span class="h" style="color:var(--amber)">${left > 0 ? '还差 ' + left + ' 人就满员' : '已满员'}</span><span class="pill u">${esc(j.status === 'full' ? '满员' : '招募中')}</span></div>
    <div class="r"><span>用工单位</span><span>${esc(j.company)}</span></div>
  </div>
  <div class="c">
    <div class="h" style="margin-bottom:6px">用工说明</div>
    <div class="l s">${esc(j.detail)}</div>
  </div>
  <div class="bar"><button class="b" data-nav="gap">返回</button><button class="b m" data-act="toast" data-t="已提醒未确认的人">一键提醒</button></div>`;
};

screens.qr = () => `
  <div class="t"><span class="back" data-nav="gap">‹</span><span class="ttl">订单已上线</span><span></span></div>
  <div class="c" style="text-align:center">
    <div class="h" style="font-size:20px">订单发布成功</div>
    <div class="l s">求职者现在可以在找活页看到</div>
    <div class="qr">订单群二维码<br><span class="tiny">正式版可接入真实二维码</span></div>
    <div class="l s">把海报转发到招聘群，求职者扫码报名</div>
  </div>
  <div class="bar"><button class="b m block" data-act="toast" data-t="已生成分享海报">分享海报</button></div>`;

function ticketCard(j) {
  const left = j.spots - j.applied;
  return `<div class="tk" data-act="openJob" data-id="${j.id}">
    <div class="st"><div style="font-size:13px;color:var(--sub)">${esc(j.pay)} ${esc(j.unit)}</div><div class="big">${esc(j.pay)}</div><div class="tiny l">${left > 0 ? left + ' 个名额' : '已满'}</div>${seats(Math.min(j.applied, 10), 10)}</div>
    <div class="tkb"><div class="h">${esc(j.title)}</div><div class="meta">距你 ${esc(j.dist)} · ${esc(j.company)} ✓</div>
      <div class="hl" style="margin:6px 0 0">${j.tags.slice(0, 2).map(t => '<span>' + svg.check + esc(t) + '</span>').join('')}</div>
      <div class="r" style="border:0;padding:8px 0 0"><span class="s">${j.urgent ? '<span class="pill u">' + esc(j.urgent) + '</span>' : ''} 新发布<span class="hide-narrow"> · 先到先得</span></span><span class="pill k">报名</span></div>
    </div>
  </div>`;
}
function gigCard(j) {
  const left = j.spots - j.applied;
  const mine = myApp(j.id);
  return `<div class="gig" data-act="openJob" data-id="${j.id}">
    <div class="cover" style="background-image:url('${esc(withShare(j.cover))}')">
      ${j.urgent ? '<span class="pill u urgent">' + esc(j.urgent) + '</span>' : ''}
      <span class="badge">${svg.video} 视频</span>
      <span class="salary">${esc(j.pay)} <small>${esc(j.unit)}</small></span>
    </div>
    <div class="body"><h3>${esc(j.title)}</h3><div class="l s">距你 ${esc(j.dist)} · ${esc(j.company)} ✓</div>
      <div class="hl">${j.tags.map(t => '<span>' + svg.shield + esc(t) + '</span>').join('')}</div>
      <div class="r" style="border:0;padding:0"><div><div style="font-weight:600">${mine ? ({ applied: '已报名', waiting: '候补中', confirmed: '已确认' })[mine.status] : (left > 0 ? '还有 ' + left + ' 个名额' : '名额已满 · 可候补')}</div><div class="l s">${esc(j.when)}</div></div><span class="b m" style="height:40px;padding:0 20px;display:inline-flex;align-items:center">${mine ? '查看' : '报名'}</span></div>
    </div>
  </div>`;
}
function nav(active) {
  const items = state.role === 'worker' ? [['feed', '找活'], ['msg', '消息'], ['mine', '我的']] : [['order', '订单'], ['msg', '消息'], ['mine', '我的']];
  return `<div class="nav">${items.map(([k, label]) => `<button class="${active === k ? 'on' : ''}" data-nav="${k}">${navIcons[k]}<span>${label}</span></button>`).join('')}</div>`;
}
function emptyInner(title, sub) {
  return `<div class="empty"><div class="ticket"></div><div class="h" style="font-size:18px;color:var(--ink)">${title}</div><div class="s" style="margin-top:6px">${sub}</div></div>`;
}
function emptyView(title, sub) {
  return `<div class="t"><span class="ttl">${state.role === 'worker' ? '找活' : '订单'}</span><span></span></div>${emptyInner(title, sub)}${nav(state.role === 'worker' ? 'feed' : 'order')}`;
}

/* ---------- 渲染主控 ---------- */
function render() {
  document.body.classList.toggle('big', state.big);
  const seg = document.getElementById('roleSeg');
  if (seg) seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.role === state.role));
  const dBtn = document.getElementById('dataBtn');
  if (dBtn) dBtn.textContent = '重置数据';
  const wrap = document.getElementById('screens');
  const fn = screens[state.screen] || screens[state.role === 'worker' ? 'today' : 'gap'];
  wrap.innerHTML = `<div class="screen on">${fn()}</div>`;
  wrap.querySelector('.screen').scrollTop = 0;
}

/* ---------- 事件 ---------- */
document.addEventListener('click', async e => {
  // 登录页
  const tab = e.target.closest('#auth .tabs button');
  if (tab) { authMode = tab.dataset.mode; renderAuth(); return; }
  const roleBtnA = e.target.closest('#auth .roles button');
  if (roleBtnA) { authRole = roleBtnA.dataset.role; renderAuth(); return; }
  if (e.target.closest('#authSubmit')) { await submitAuth(); return; }
  if (e.target.closest('#demoWorker')) { await loginDemo('worker'); return; }
  if (e.target.closest('#demoBoss')) { await loginDemo('boss'); return; }

  const navBtn = e.target.closest('[data-nav]');
  if (navBtn) {
    const k = navBtn.dataset.nav;
    go(k === 'order' ? 'gap' : k === 'feed' ? 'feed' : k);
    return;
  }
  const roleBtn = e.target.closest('#roleSeg [data-role]');
  if (roleBtn) {
    state.role = roleBtn.dataset.role;
    state.screen = state.role === 'worker' ? 'today' : 'gap';
    render(); loadScreenData(state.screen);
    return;
  }
  const g = e.target.closest('[data-go]');
  if (g) { go(g.dataset.go); if (g.dataset.go === 'group') loadScreenData('group'); return; }

  const a = e.target.closest('[data-act]');
  if (!a) return;
  const act = a.dataset.act;
  if (act === 'toast') { toast(a.dataset.t); return; }
  if (act === 'openJob') {
    state.current = a.dataset.id;
    state.confirmed = false;
    go(state.role === 'boss' ? 'board' : 'detail');
    if (state.role === 'boss') loadScreenData('board');
    return;
  }
  if (act === 'openBoard') {
    state.current = a.dataset.id; go('board'); loadScreenData('board'); return;
  }
  if (act === 'openGroup') {
    state.current = a.dataset.id; state.confirmed = false;
    go('group'); loadScreenData('group'); return;
  }
  if (act === 'apply') {
    const id = a.dataset.id;
    if (!state.user) { toast('请先登录'); showAuth(); return; }
    a.disabled = true;
    try {
      const r = await api('POST', '/api/jobs/' + encodeURIComponent(id) + '/apply', {});
      state.current = id;
      await refreshAll();
      go(r.status === 'waiting' ? 'wait' : 'applyDone');
      toast(r.status === 'waiting' ? '名额已满，已加入候补' : '报名成功，名额已留好');
    } catch (err) { toast(err.message); a.disabled = false; }
    return;
  }
  if (act === 'confirm') {
    const id = a.dataset.id;
    try {
      await api('POST', '/api/jobs/' + encodeURIComponent(id) + '/messages', {
        type: 'confirm', content: state.user.name + ' 确认到岗'
      });
      await refreshAll();
      const st = document.getElementById('stamp');
      if (st) st.classList.add('show');
      toast('已确认到岗');
    } catch (err) { toast(err.message); }
    return;
  }
  if (act === 'bigToggle') {
    state.big = !state.big;
    localStorage.setItem('zh_big', state.big ? '1' : '0');
    render(); return;
  }
  if (act === 'logout') { await logout(); return; }
  if (act === 'submit') {
    const text = document.getElementById('paste').value.trim();
    if (!text) { toast('请填写招聘内容'); return; }
    if (state.user && state.user.role !== 'boss') {
      document.getElementById('authErr') && (document.getElementById('authErr').textContent = '');
      toast('请用招聘方账号发布订单');
      return;
    }
    a.disabled = true;
    try {
      const j = await api('POST', '/api/jobs', { text });
      state.current = j.id;
      await refreshAll();
      go('qr');
      toast('发布成功，订单已上线');
    } catch (err) {
      toast(err.message);
      if (err.violations && err.violations.length) {
        const box = document.getElementById('submitErr') || (() => {
          const d = document.createElement('div');
          d.id = 'submitErr'; d.className = 'flag';
          document.querySelector('.bar').before(d);
          return d;
        })();
        box.innerHTML = err.violations.map(v => '• ' + esc(v)).join('<br>');
      }
    }
    a.disabled = false;
    return;
  }
});

/* 顶部按钮 */
document.getElementById('bigBtn').onclick = () => {
  state.big = !state.big;
  localStorage.setItem('zh_big', state.big ? '1' : '0');
  render();
};
document.getElementById('dataBtn').onclick = async () => {
  if (!confirm('确定重置所有演示数据吗？这会清除所有订单、报名和消息，并恢复初始演示内容。')) return;
  try {
    await api('POST', '/api/seed/reset', {});
    await refreshAll();
    toast('演示数据已重置');
  } catch (e) { toast(e.message); }
};
document.getElementById('logoutBtn').onclick = async () => { await logout(); };

document.addEventListener('input', e => { if (e.target.id === 'paste') state.draft = e.target.value; });

function tick() {
  const d = new Date();
  const el = document.getElementById('clock');
  if (el) el.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
tick(); setInterval(tick, 30000);

/* ---------- 启动 ---------- */
(async function init() {
  renderAuth();
  if (state.token) {
    try {
      state.user = await api('GET', '/api/me');
      state.role = state.user.role;
      state.screen = state.role === 'worker' ? 'today' : 'gap';
      hideAuth();
      await refreshAll();
    } catch (e) { logout(); }
  } else {
    showAuth();
  }
})();
