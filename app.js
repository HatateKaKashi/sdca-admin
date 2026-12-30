/* 继续教育管理后台 · 演示版（纯前端 + 假数据） */
const D = window.DATA;
const S = { m: 'overview', orderTab: '全部', kw: '', contentStatus: '全部', projectCat: '全部', caseCat: '全部', accounts: null };

const CATS = ['成人教育', '山艺夜校', '银龄学堂', '美育学堂', '研修培训', '艺术考级', '艺术研学', '语言培训'];
const SITES = ['济南A', '济南B', '济南C'];
const STS = ['待确认', '待审核', '待分班', '已分班', '已关闭'];
const SC = { 待确认: '', 待审核: '', 待分班: 'assign', 已分班: 'done', 已关闭: 'closed' };

const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---- 本地持久化 + 登录门（v0.2，未接后端前的过渡方案） ---- */
const STORE_KEY = 'sdca-admin-v1';
const AUTH_KEY = 'sdca-admin-auth';
const DEMO_PASS = 'sdca2026';
const AUTH_HOURS = 12;

/* 离线演示账号：与后端 5 个账号同名同权限，保证 Pages 和后端两套演示口径一致 */
const SEED_LOCAL_ACCOUNTS = [
  { user: 'admin', name: '李康', role: '超级管理员', perms: ['内容', '项目', '订单', '分班', '权限', '统计'], status: '启用', pass: DEMO_PASS },
  { user: 'jiaowu', name: '王敏', role: '教务专员', perms: ['内容', '订单', '分班', '统计'], status: '启用', pass: DEMO_PASS },
  { user: 'zhaosheng', name: '刘洋', role: '招生专员', perms: ['内容', '项目', '统计'], status: '启用', pass: DEMO_PASS },
  { user: 'caiwu', name: '陈静', role: '财务', perms: ['订单', '统计'], status: '启用', pass: DEMO_PASS },
  { user: 'kefu', name: '赵蕾', role: '客服', perms: ['订单'], status: '停用', pass: DEMO_PASS }
];

const Store = {
  ready: false,
  at: '',
  load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) { this.ready = true; return false; }
      const s = JSON.parse(raw);
      ['projects', 'orders', 'contents', 'cases', 'banners', 'accounts'].forEach(k => { if (Array.isArray(s[k]) && s[k].length) D[k] = s[k]; });
      if (s.settings) D.settings = s.settings;
      this.at = s.at || '';
      this.ready = true;
      return true;
    } catch (e) {
      console.error('[store] 读取失败', e);
      this.ready = true;
      return false;
    }
  },
  save() {
    if (!this.ready) return;
    try {
      const d = new Date();
      const p = n => String(n).padStart(2, '0');
      const at = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
      localStorage.setItem(STORE_KEY, JSON.stringify({
        v: 1, at, projects: D.projects, orders: D.orders, contents: D.contents, cases: D.cases,
        banners: D.banners || [], settings: D.settings || null, accounts: D.accounts || null
      }));
      this.at = at;
      paintStoreTip();
    } catch (e) {
      console.error('[store] 写入失败', e);
      const tip = $('#saveTip');
      if (tip) { tip.textContent = '本地保存失败：' + e.message; tip.style.color = '#B3261E'; }
    }
  },
  reset() { localStorage.removeItem(STORE_KEY); }
};

/* ---- 后端接入：有服务就读服务端数据，没有服务回落本机演示数据 ---- */
const TOK_KEY = 'sdca-admin-tok';
const Api = {
  mode: 'local',
  base: (window.SDCA_API_BASE || '').replace(/\/$/, ''),
  tok: '',
  role: '',
  name: '',
  perms: [],
  at: '',
  async call(name, params) {
    const p = Object.assign({ token: this.tok }, params || {});
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
    let res;
    try {
      res = await fetch(this.base + '/' + name, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(p),
        signal: ctrl ? ctrl.signal : undefined
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
    const body = await res.json();
    if (body.code !== 0) { const e = new Error(body.msg || '接口失败'); e.code = body.code; throw e; }
    return body.data;
  },
  async probe() {
    // 隧道/公网访问首次可能慢，连续试 3 次再判定离线，避免误显示“未接后端”
    for (let i = 0; i < 3; i++) {
      try { await this.call('ping', {}); this.mode = 'remote'; return true; }
      catch (e) {
        console.warn('[probe]', i + 1, e && e.message, e && e.code);
        if (i < 2) await new Promise(r => setTimeout(r, 1500));
      }
    }
    this.mode = 'local';
    return false;
  },
  restore() {
    try {
      const d = JSON.parse(localStorage.getItem(TOK_KEY) || 'null');
      if (d && d.exp > Date.now()) { this.tok = d.token; this.perms = d.perms || []; this.role = d.role || ''; this.name = d.name || ''; return true; }
    } catch (e) {}
    return false;
  },
  async login(user, pass) {
    const d = await this.call('adminLogin', { user, pass });
    this.tok = d.token;
    this.perms = d.perms || [];
    this.role = d.role || '';
    this.name = d.name || '';
    localStorage.setItem(TOK_KEY, JSON.stringify({ token: d.token, exp: d.exp, name: d.name, role: d.role, perms: this.perms }));
    return d;
  },
  async logout() {
    try { await this.call('adminLogout', {}); } catch (e) {}
    this.tok = '';
    localStorage.removeItem(TOK_KEY);
  },
  isRemote() { return this.mode === 'remote'; }
};

window.__sdcaApi = Api;

function paintStoreTip() {
  const tip = $('#saveTip');
  if (!tip) return;
  tip.style.color = '';
  if (Api.isRemote()) {
    tip.textContent = Api.at ? '已连接后端 · ' + String(Api.at).replace('T', ' ').slice(0, 16) : '已连接后端';
  } else {
    tip.textContent = (Store.at ? '本地已保存 · ' + Store.at : '演示数据') + ' · 离线';
  }
}

function persist() {
  if (Api.isRemote()) { paintStoreTip(); return; }
  Store.save();
}

const Auth = {
  read() {
    try { return JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch (e) { return null; }
  },
  ok() {
    const a = this.read();
    return !!(a && a.exp > Date.now());
  },
  me() {
    const a = this.read();
    return (a && a.exp > Date.now()) ? a : null;
  },
  // 离线演示也按账号校验：账号不存在 / 已停用 / 口令错都要拦下来，权限才演示得出效果
  login(user, pass) {
    const list = initLocalAccounts();
    const u = String(user || '').trim() || 'admin';
    const a = list.filter(x => x.user === u)[0];
    if (!a) return { ok: false, msg: '账号不存在：' + u };
    if (a.status === '停用') return { ok: false, msg: '账号已停用，请联系超级管理员' };
    if (pass !== String(a.pass || DEMO_PASS)) return { ok: false, msg: '口令不正确' };
    localStorage.setItem(AUTH_KEY, JSON.stringify({ u: a.user, name: a.name, role: a.role, perms: a.perms || [], exp: Date.now() + AUTH_HOURS * 3600 * 1000 }));
    return { ok: true, name: a.name, role: a.role, perms: a.perms || [] };
  },
  logout() { localStorage.removeItem(AUTH_KEY); }
};

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('on'), 1600);
}

function openModal(html) {
  $('#modal').innerHTML = html;
  $('#modal').classList.add('on');
  $('#mask').classList.add('on');
}
function closeModal() {
  $('#modal').classList.remove('on');
  $('#mask').classList.remove('on');
}
$('#mask').addEventListener('click', closeModal);

function badge(st) {
  return '<span class="st ' + (SC[st] || '') + '">' + st + '</span>';
}

/* 金额统一显示：数字与「¥1,980.00」等写法都归成「￥1980.00」——全角￥、无千分位、固定两位小数 */
function moneyText(v) {
  if (v === undefined || v === null || v === '') return '—';
  const n = Number(String(v).replace(/[^\d.]/g, ''));
  if (isNaN(n)) return String(v);
  return '￥' + n.toFixed(2);
}

/* ---------------- 概览 ---------------- */
function viewOverview() {
  const waitAudit = D.orders.filter(o => o.st === '待审核').length;
  const waitAssign = D.orders.filter(o => o.st === '待分班').length;
  const waitPay = D.orders.filter(o => o.st === '待确认').length;
  const amount = D.orders.filter(o => o.st !== '已关闭').reduce((s, o) => s + Number(String(o.amount).replace(/[^\d.]/g, '')), 0);

  const todo = D.orders.filter(o => o.st === '待审核' || o.st === '待分班' || o.st === '待确认').slice(0, 6);

  return `
  <div class="kpis">
    <div class="kpi"><span>待审核截图</span><b>${waitAudit}<em>需今天处理</em></b></div>
    <div class="kpi"><span>待分班</span><b>${waitAssign}</b></div>
    <div class="kpi"><span>待付款确认</span><b>${waitPay}</b></div>
    <div class="kpi"><span>在招项目 / 应收</span><b>${D.projects.length}<em>${moneyText(amount)}</em></b></div>
  </div>

  <div class="card">
    <div class="row-head"><h2>今日待办</h2><button class="btn small" data-jump="orders">去订单核对</button></div>
    <table class="tbl">
      <thead><tr><th>订单号</th><th>学员</th><th>项目</th><th>金额</th><th>状态</th><th>提交</th><th></th></tr></thead>
      <tbody>
      ${todo.map(o => `<tr>
        <td class="muted num">${o.id}</td>
        <td>${esc(o.student ? o.student.name : '李明')}</td>
        <td>${esc(o.name)}</td>
        <td class="num">${moneyText(o.amount)}</td>
        <td>${badge(o.st)}</td>
        <td class="muted">${esc(o.time || '刚刚')}</td>
        <td><span class="link" data-order="${o.id}">处理</span></td>
      </tr>`).join('') || '<tr><td colspan="7" class="muted">暂无待办</td></tr>'}
      </tbody>
    </table>
  </div>`;
}

/* ---------------- 内容管理 ---------------- */
function viewContents() {
  // 老数据没有 status 字段，按「公告」处理，别让筛选把默认内容全滤掉
  const kind = c => (c.status === '新闻' ? '新闻' : '公告');
  const list = D.contents.filter(c => S.contentStatus === '全部' || kind(c) === S.contentStatus);
  return `
  <div class="filters">
    ${['全部', '公告', '新闻'].map(v => `<span class="chip ${S.contentStatus === v ? 'on' : ''}" data-cfilter="${v}">${v}</span>`).join('')}
    <span class="search"><input placeholder="搜标题" data-search="content" value="${esc(S.kw)}"></span>
    <button class="btn primary small" data-newcontent>+ 新建内容</button>
  </div>
  <div class="card" style="padding:0;overflow:hidden">
    <table class="tbl">
      <thead><tr><th>标题</th><th>栏目</th><th>类型</th><th>浏览</th><th>日期</th><th>操作</th></tr></thead>
      <tbody>
      ${list.map(c => `<tr>
        <td>${esc(c.title)}</td>
        <td class="muted">${esc(c.cat)}</td>
        <td>${kind(c) === '新闻' ? '<span class="st done">新闻</span>' : '<span class="st">公告</span>'}</td>
        <td class="muted num">${c.views}</td>
        <td class="muted num">${esc(c.date)}</td>
        <td><span class="link" data-editcontent="${c.id}">编辑</span></td>
      </tr>`).join('') || '<tr><td colspan="6" class="emptystate">没有内容</td></tr>'}
      </tbody>
    </table>
  </div>`;
}

/* ---------------- 项目管理 ---------------- */
function viewProjects() {
  const list = D.projects.filter(p => S.projectCat === '全部' || p.cat === S.projectCat);
  return `
  <div class="filters">
    <span class="chip ${S.projectCat === '全部' ? 'on' : ''}" data-pcat="全部">全部</span>
    ${CATS.map(c => `<span class="chip ${S.projectCat === c ? 'on' : ''}" data-pcat="${c}">${c}</span>`).join('')}
    <button class="btn primary small" data-newproject>+ 新建项目</button>
  </div>
  <div class="card" style="padding:0;overflow:hidden">
    <table class="tbl">
      <thead><tr><th>项目名称</th><th>分类</th><th>教学点</th><th>价格</th><th>报名截止</th><th>课时</th><th>操作</th></tr></thead>
      <tbody>
      ${list.map(p => `<tr>
        <td>${esc(p.name)}</td>
        <td class="muted">${esc(p.cat)}</td>
        <td class="muted">${esc(p.site)}</td>
        <td class="num">${moneyText(p.price)}</td>
        <td class="muted num">${esc(p.deadline)}</td>
        <td class="muted">${esc(p.hours)}</td>
        <td><span class="link" data-editproject="${p.id}">编辑</span></td>
      </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

/* ---------------- 培训案例 ---------------- */
function viewCases() {
  const list = (D.cases || []).filter(c => S.caseCat === '全部' || c.cat === S.caseCat);
  const totalPeople = (D.cases || []).reduce((s, c) => s + Number(c.people || 0), 0);
  return `
  <div class="filters">
    <span class="chip ${S.caseCat === '全部' ? 'on' : ''}" data-ccat="全部">全部</span>
    ${CATS.map(c => `<span class="chip ${S.caseCat === c ? 'on' : ''}" data-ccat="${c}">${c}</span>`).join('')}
    <button class="btn primary small" data-newcase>+ 新建案例</button>
  </div>
  <div class="card" style="padding:0;overflow:hidden">
    <div style="padding:14px 18px" class="muted">共 ${list.length} 个案例，累计参培 ${totalPeople} 人。案例由已结束的项目生成，学员端显示「报名已截止」，报名按钮置灰。</div>
    <table class="tbl">
      <thead><tr><th>案例名称</th><th>板块</th><th>参培人数</th><th>截止</th><th>课时</th><th>价格</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>
      ${list.map(c => `<tr>
        <td>${esc(c.name)}</td>
        <td class="muted">${esc(c.cat)}</td>
        <td class="num">${c.people}</td>
        <td class="muted num">${esc(c.deadline)}</td>
        <td class="muted">${esc(c.hours)}</td>
        <td class="num">${moneyText(c.price)}</td>
        <td><span class="st closed">已结束</span></td>
        <td nowrap><span class="link" data-editcase="${c.id}">编辑</span> · <span class="link" data-delcase="${c.id}">删除</span></td>
      </tr>`).join('') || '<tr><td colspan="8" class="emptystate">没有案例</td></tr>'}
      </tbody>
    </table>
  </div>`;
}

/* ---------------- 订单核对 ---------------- */
function viewOrders() {
  const list = D.orders.filter(o => S.orderTab === '全部' || o.st === S.orderTab);
  return `
  <div class="filters">
    <span class="chip ${S.orderTab === '全部' ? 'on' : ''}" data-otab="全部">全部</span>
    ${STS.map(s => `<span class="chip ${S.orderTab === s ? 'on' : ''}" data-otab="${s}">${s}</span>`).join('')}
    <span class="search"><input placeholder="搜订单号 / 学员" data-search="order" value="${esc(S.kw)}"></span>
  </div>
  <div class="card" style="padding:0;overflow:hidden">
    <table class="tbl">
      <thead><tr><th>订单号</th><th>学员</th><th>项目</th><th>金额</th><th>状态</th><th>付款说明</th><th>提交</th><th>操作</th></tr></thead>
      <tbody>
      ${list.map(o => `<tr>
        <td class="muted num">${o.id}</td>
        <td>${esc(o.student ? o.student.name : '李明')}<br><span class="muted" style="font-size:11px">${esc(o.student ? o.student.phone : '156****6792')}</span></td>
        <td>${esc(o.name)}</td>
        <td class="num">${moneyText(o.amount)}</td>
        <td>${badge(o.st)}</td>
        <td class="muted">${esc(o.pay || '—')}${o.reject ? '<br><span style="color:#8A3A3A;font-size:11px">驳回：' + esc(o.reject) + '</span>' : ''}</td>
        <td class="muted num">${esc(o.time || '刚刚')}</td>
        <td nowrap>
          <span class="link" data-order="${o.id}">详情</span>
          ${o.st === '待审核' ? ' · <span class="link" data-confirm="' + o.id + '">确认收款</span> · <span class="link" data-reject="' + o.id + '">驳回</span>' : ''}
          ${o.st !== '已分班' && o.st !== '已关闭' ? ' · <span class="link" data-closeorder="' + o.id + '">关单</span>' : ''}
        </td>
      </tr>`).join('') || '<tr><td colspan="8" class="emptystate">没有订单</td></tr>'}
      </tbody>
    </table>
  </div>`;
}

/* ---------------- 分班管理 ---------------- */
function viewClasses() {
  const wait = D.orders.filter(o => o.st === '待分班');
  return `
  <div class="card" style="margin-bottom:16px">
    <div class="row-head"><h2>待分班订单（${wait.length}）</h2></div>
    <table class="tbl">
      <thead><tr><th>订单号</th><th>学员</th><th>项目</th><th>提交</th><th>分配到班级</th><th></th></tr></thead>
      <tbody>
      ${wait.map(o => {
        // 只列本项目对应的班级，避免把书法学员分到声乐班
        const fit = D.classes.filter(c => projBase(c.name) === projBase(o.name));
        const opts = (fit.length ? fit : D.classes).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
        return `<tr>
        <td class="muted num">${o.id}</td>
        <td>${esc(o.student ? o.student.name : '李明')}</td>
        <td>${esc(o.name)}${fit.length ? '' : '<div class="muted" style="font-size:11px">暂无本项目班级，先到下方新建</div>'}</td>
        <td class="muted num">${esc(o.time || '刚刚')}</td>
        <td>
          <select data-assignsel="${o.id}" style="border:1px solid var(--line);border-radius:6px;padding:5px 8px;font-size:12px;font-family:inherit">
            <option value="">请选择班级…</option>${opts}
          </select>
        </td>
        <td><button class="btn small primary" data-assign="${o.id}">确认分班</button></td>
      </tr>`; }).join('') || '<tr><td colspan="6" class="emptystate">没有待分班订单</td></tr>'}
      </tbody>
    </table>
  </div>

  <div class="card" style="padding:0;overflow:hidden">
    <div style="padding:16px 18px;display:flex;align-items:center;justify-content:space-between">
      <b>班级列表（${D.classes.length}）</b>
      <button class="btn small primary" data-newclass>新建班级</button>
    </div>
    <table class="tbl">
      <thead><tr><th>班级</th><th>班主任</th><th>人数</th><th>时间</th><th>地点</th><th>进度</th><th>状态</th><th></th></tr></thead>
      <tbody>
      ${D.classes.map(c => `<tr>
        <td>${esc(c.name)}</td>
        <td>${esc(c.teacher)}<br><span class="muted" style="font-size:11px">${esc(c.phone || '')}</span></td>
        <td class="num">${c.people}</td>
        <td class="muted">${esc(c.time)}</td>
        <td class="muted">${esc(c.room)}</td>
        <td class="muted num">${c.prog}/${c.total}</td>
        <td class="muted">${esc(c.st || '招生中')}</td>
        <td><span class="link" data-editclass="${c.id}">编辑</span></td>
      </tr>`).join('') || '<tr><td colspan="8" class="emptystate">还没有班级</td></tr>'}
      </tbody>
    </table>
  </div>`;
}

/* ---------------- 权限管理 ---------------- */
const ALL_PERMS = ['内容', '项目', '订单', '分班', '权限', '统计'];

function roleLabel(perms) {
  if ((perms || []).length === ALL_PERMS.length) return '超级管理员';
  return (perms || []).join(' / ') || '无权限';
}

function viewRoles() {
  if (Api.isRemote() && !S.accounts) {
    loadAccounts();
    return '<div class="card" style="padding:22px" class="muted">正在读取账号…</div>';
  }
  const list = listAccounts();
  // 离线演示模式也给完整操作：账号存在浏览器本地，和订单、项目一致
  const canEdit = !Api.isRemote() || ((Api.perms || []).indexOf('权限') > -1 && (!Api.role || Api.role === '超级管理员'));
  return `
  <div class="filters">
    <span class="muted">共 ${list.length} 个账号</span>
    ${canEdit ? '<button class="btn primary small" data-newacc>+ 新建账号</button>' : ''}
  </div>
  <div class="card" style="padding:0;overflow:hidden">
    <table class="tbl">
      <thead><tr><th>账号</th><th>姓名 / 角色</th><th>可操作模块</th><th>状态</th><th></th></tr></thead>
      <tbody>
      ${list.map(a => `<tr>
        <td><b>${esc(a.user)}</b>${a.pass ? `<div class="muted" style="font-size:12px">口令 ${esc(a.pass)}</div>` : ''}</td>
        <td>${esc(a.name)}<div class="muted" style="font-size:12px">${esc(a.role || roleLabel(a.perms))}</div></td>
        <td class="muted">${(a.perms || []).map(p => `<span class="p">${p}</span>`).join(' ')}</td>
        <td>${a.status === '停用' ? '<span class="st closed">停用</span>' : '<span class="st done">启用</span>'}</td>
        <td>${canEdit ? `<span class="link" data-acc="${esc(a.user)}">编辑</span>${a.user === 'admin' ? '' : ` · <span class="link" data-accst="${esc(a.user)}" data-to="${a.status === '停用' ? '启用' : '停用'}">${a.status === '停用' ? '启用' : '停用'}</span> · <span class="link" data-accdel="${esc(a.user)}">删除</span>`}` : ''}</td>
      </tr>`).join('') || '<tr><td colspan="5" class="muted">还没有账号</td></tr>'}
      </tbody>
    </table>
  </div>
  <div class="rejectbox" style="margin-top:16px;background:var(--fill);border-color:var(--line);color:var(--sub)">
    ${Api.isRemote() ? '账号已写入服务端，重启后台不丢。' : '离线演示模式下账号存在本机浏览器（和订单数据同一份存储），换设备或清缓存会恢复默认 4 个账号。'}
    正式上线前请按甲方书面名单替换，演示账号验收后清空。
  </div>`;
}

/* 离线演示账号：跟随内置演示数据，改动落 localStorage */
function initLocalAccounts() {
  if (Array.isArray(D.accounts) && D.accounts.length) return D.accounts;
  // 登录门先于 enterApp 触发，这里直接读一次本机存储，保证新建的账号刷新后还能登录
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (Array.isArray(s.accounts) && s.accounts.length) { D.accounts = s.accounts; return D.accounts; }
    }
  } catch (e) {}
  D.accounts = SEED_LOCAL_ACCOUNTS.map(a => Object.assign({}, a, { perms: a.perms.slice() }));
  return D.accounts;
}

function listAccounts() {
  return Api.isRemote() ? (S.accounts || []) : initLocalAccounts();
}

async function loadAccounts() {
  try {
    const r = await Api.call('adminAccounts', {});
    S.accounts = r || [];
  } catch (e) {
    toast('账号读取失败：' + e.message);
    S.accounts = [];
  }
  if (S.m === 'roles') render();
}

function editAccount(user) {
  const a = listAccounts().filter(x => x.user === user)[0] || { user: '', name: '', role: '', perms: [], status: '启用', pass: '' };
  const isNew = !user;
  const isAdmin = a.user === 'admin';
  openModal(`
    <h3>${isNew ? '新建账号' : '编辑账号 · ' + esc(a.user)}</h3>
    <div class="grid2">
      <div class="field"><label>登录账号</label><input id="accUser" value="${esc(a.user)}" ${isNew ? '' : 'disabled'} placeholder="字母开头，3-20 位，如 jiaowu"></div>
      <div class="field"><label>姓名</label><input id="accName" value="${esc(a.name)}" placeholder="真实姓名"></div>
      <div class="field"><label>角色名（按勾选自动填）</label><input id="accRole" value="${esc(a.role)}" placeholder="如 教务专员"></div>
      <div class="field"><label>状态</label><select id="accStatus">
        <option value="启用" ${a.status !== '停用' ? 'selected' : ''}>启用</option>
        <option value="停用" ${a.status === '停用' ? 'selected' : ''}>停用</option>
      </select></div>
      <div class="field"><label>${isNew ? '初始口令（≥6 位）' : '重置口令（留空不改）'}</label><input id="accPass" value="" placeholder="${isNew ? '至少 6 位' : '不修改请留空'}"></div>
    </div>
    <div class="field"><label>可操作模块</label>
      <div style="display:flex;gap:14px;flex-wrap:wrap">
        ${ALL_PERMS.map(p => `<label style="display:flex;align-items:center;gap:6px"><input type="checkbox" class="accPerm" value="${p}" ${(a.perms || []).indexOf(p) > -1 ? 'checked' : ''}>${p}</label>`).join('')}
      </div>
      <div class="muted" id="accPreview" style="margin-top:8px;font-size:12px"></div>
      <div class="muted" style="
        margin-top:4px;font-size:12px">内容 = 首页配置 / 内容管理 / 培训案例；项目 = 项目管理；订单 = 订单核对；分班 = 分班管理；权限 = 本页；统计 = 统计报表。${isAdmin ? '超级管理员必须保留「权限」，且不能停用。' : ''}</div>
    </div>
    <div class="acts">
      <button class="btn" data-close>取消</button>
      <button class="btn primary" id="doAcc">${isNew ? '创建' : '保存'}</button>
    </div>
  `);
  const picked = () => ALL_PERMS.filter(p => {
    const el = document.querySelector('.accPerm[value="' + p + '"]');
    return !!(el && el.checked);
  });
  const autoLabel = ps => (ps.length === ALL_PERMS.length ? '超级管理员' : (ps.join(' / ') || '无权限'));
  const syncPreview = () => {
    const ps = picked();
    const roleEl = $('#accRole');
    $('#accPreview').textContent = '当前勾选：' + autoLabel(ps) + '（' + ps.length + '/' + ALL_PERMS.length + ' 个模块）';
    if (!roleEl.dataset.touched) roleEl.value = autoLabel(ps);
  };
  document.querySelectorAll('.accPerm').forEach(x => x.addEventListener('change', syncPreview));
  $('#accRole').addEventListener('input', e => { e.target.dataset.touched = '1'; });
  if (a.role) $('#accRole').dataset.touched = '1';
  syncPreview();
  $('#doAcc').onclick = async () => {
    const item = {
      user: $('#accUser').value.trim(),
      name: $('#accName').value.trim(),
      role: $('#accRole').value.trim(),
      status: $('#accStatus').value,
      perms: picked()
    };
    const pass = $('#accPass').value.trim();
    if (pass) item.pass = pass;
    if (!item.name) { toast('姓名不能为空'); return; }
    if (!item.user) { toast('登录账号不能为空'); return; }
    if (!/^[a-zA-Z][a-zA-Z0-9_]{2,19}$/.test(item.user)) { toast('账号需字母开头，3-20 位字母数字下划线'); return; }
    if (pass && pass.length < 6) { toast('口令至少 6 位'); return; }
    if (isNew && listAccounts().some(x => x.user === item.user)) { toast('账号 ' + item.user + ' 已存在，请直接编辑它'); return; }
    if (!item.perms.length) { toast('至少勾选一个模块'); return; }
    if (isAdmin && item.perms.indexOf('权限') < 0) { toast('超级管理员必须保留「权限」模块'); return; }
    if (isAdmin && item.status === '停用') { toast('超级管理员账号不能停用'); return; }
    if (!Api.isRemote()) {
      // 离线演示模式：账号存在本机浏览器
      const src = initLocalAccounts();
      if (isNew) {
        if (!pass) { toast('请设置初始口令（至少 6 位）'); return; }
        src.push({ user: item.user, name: item.name, role: item.role, status: item.status, perms: item.perms, pass: pass });
      } else {
        const t = src.filter(x => x.user === item.user)[0];
        if (!t) { toast('账号未找到'); return; }
        Object.assign(t, item);
        if (pass) t.pass = pass;
      }
      closeModal();
      Store.save();
      render();
      toast(isNew ? '账号已创建：' + item.user + '（本机）' : '账号已保存（本机）');
      return;
    }
    try {
      await Api.call('adminAccountSave', { item, isNew });
      closeModal();
      S.accounts = null;
      render();
      toast(isNew ? '账号已创建：' + item.user : '账号已保存');
    } catch (e) { toast('保存失败：' + e.message); }
  };
}

/* 列表里一键启停，不用进编辑弹层 */
async function toggleAccountStatus(user, to) {
  const a = listAccounts().filter(x => x.user === user)[0];
  if (!a) { toast('账号未找到'); return; }
  if (user === 'admin') { toast('超级管理员账号不能停用'); return; }
  if (!Api.isRemote()) {
    a.status = to;
    Store.save();
    render();
    toast(a.user + ' 已' + to + '（本机）');
    return;
  }
  try {
    await Api.call('adminAccountSave', { item: { user: a.user, name: a.name, role: a.role, perms: a.perms, status: to } });
    S.accounts = null;
    render();
    toast(a.user + ' 已' + to);
  } catch (e) { toast('操作失败：' + e.message); }
}

async function deleteAccount(user) {
  const ok = await new Promise(resolve => {
    openModal(`<h3>删除账号</h3><p>确认删除 <b>${esc(user)}</b>？删除后该账号立即无法登录。</p>
      <div class="acts"><button class="btn" data-close>取消</button><button class="btn primary" id="doDel">确认删除</button></div>`);
    $('#doDel').onclick = () => { closeModal(); resolve(true); };
  });
  if (!ok) return;
  if (!Api.isRemote()) {
    D.accounts = initLocalAccounts().filter(x => x.user !== user);
    Store.save();
    render();
    toast('已删除 ' + user + '（本机）');
    return;
  }
  try {
    await Api.call('adminAccountDelete', { user });
    S.accounts = null;
    render();
    toast('已删除 ' + user);
  } catch (e) { toast('删除失败：' + e.message); }
}

/* ---------------- 统计 ---------------- */
function amountNum(a) {
  const n = Number(String(a == null ? '' : a).replace(/[^\d.]/g, ''));
  return isFinite(n) ? n : 0;
}

function orderDate(o) {
  const d = String(o.date || o.time || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '';
}

function projBase(n) {
  return String(n || '')
    .replace(/[（(][^)）]*[)）]/g, '')
    .replace(/\s*20\d{2}\s*.*$/, '')
    .replace(/\s+/g, '')
    .trim();
}

// 订单里的项目名常带年份或括号（书法研修班 2026），项目库里是简称（书法研修班），按名称归一后匹配
function findProject(o) {
  if (!o) return null;
  const list = D.projects || [];
  if (o.projectId) {
    const byId = list.find(p => p.id === o.projectId);
    if (byId) return byId;
  }
  const nm = String(o.projectName || o.name || '').trim();
  if (!nm) return null;
  const exact = list.find(p => p.name === nm);
  if (exact) return exact;
  const base = projBase(nm);
  const byBase = list.find(p => projBase(p.name) === base);
  if (byBase) return byBase;
  return list.find(p => projBase(p.name).indexOf(base) === 0 || base.indexOf(projBase(p.name)) === 0) || null;
}

// 兼容两种订单结构：服务端（name=学员、projectName=项目）/ 内置演示数据（name=项目）
function normOrder(o) {
  const p = findProject(o);
  const serverSide = !!(o.projectId || o.projectName);
  return {
    id: String(o.id || ''),
    st: String(o.st || ''),
    // 项目名以项目表为准，避免「书法研修班 2026」和「书法研修班」在统计里拆成两行
    pid: String(o.projectId || (p && p.id) || ''),
    project: String((p && p.name) || (serverSide ? o.projectName : o.name) || ''),
    cat: (p && p.cat) || '未关联板块',
    site: String(o.site || (p && p.site) || ''),
    student: serverSide ? String(o.name || '') : String((o.student && o.student.name) || ''),
    phone: String(o.phone || (o.student && o.student.phone) || ''),
    amount: amountNum(o.amount),
    date: orderDate(o),
    cls: String(o.cls || ''),
    shots: Array.isArray(o.shots) ? o.shots.length : 0
  };
}

function statsModel() {
  const orders = (D.orders || []).map(normOrder);
  const PAID = ['待分班', '已分班'];
  const total = orders.length;
  const receivable = orders.filter(o => o.st !== '已关闭').reduce((s, o) => s + o.amount, 0);
  const received = orders.filter(o => PAID.indexOf(o.st) >= 0).reduce((s, o) => s + o.amount, 0);
  const avg = total ? receivable / orders.filter(o => o.st !== '已关闭').length : 0;

  const byStatus = STS.map(s => ({ s, n: orders.filter(o => o.st === s).length }));

  const byCat = {};
  CATS.forEach(c => { byCat[c] = { n: 0, amount: 0 }; });
  byCat['未关联板块'] = { n: 0, amount: 0 };
  orders.forEach(o => {
    if (!byCat[o.cat]) byCat[o.cat] = { n: 0, amount: 0 };
    byCat[o.cat].n += 1;
    if (o.st !== '已关闭') byCat[o.cat].amount += o.amount;
  });

  const byMonth = {};
  orders.forEach(o => {
    const k = o.date ? o.date.slice(0, 7) : '未知时间';
    if (!byMonth[k]) byMonth[k] = { n: 0, amount: 0, received: 0 };
    byMonth[k].n += 1;
    if (o.st !== '已关闭') byMonth[k].amount += o.amount;
    if (PAID.indexOf(o.st) >= 0) byMonth[k].received += o.amount;
  });
  const months = Object.keys(byMonth).sort().map(k => ({ m: k, ...byMonth[k] }));

  const projMap = {};
  orders.forEach(o => {
    const k = o.pid || o.project || '未关联项目';
    if (!projMap[k]) projMap[k] = { name: o.project || '未关联项目', cat: o.cat, site: o.site, n: 0, amount: 0, received: 0, pending: 0 };
    const p = projMap[k];
    p.n += 1;
    if (o.st !== '已关闭') p.amount += o.amount;
    if (PAID.indexOf(o.st) >= 0) p.received += o.amount;
    if (['待审核', '待确认'].indexOf(o.st) >= 0) p.pending += 1;
    if (!p.site && o.site) p.site = o.site;
  });
  const projects = Object.keys(projMap).map(k => projMap[k]).sort((a, b) => b.n - a.n);
  const stuMap = {};
  orders.forEach(o => {
    if (!o.student) return;
    if (!stuMap[o.student]) stuMap[o.student] = { name: o.student, phone: o.phone, n: 0, amount: 0, last: '' };
    const s = stuMap[o.student];
    s.n += 1;
    if (o.st !== '已关闭') s.amount += o.amount;
    if (o.date > s.last) s.last = o.date;
    if (!s.phone && o.phone) s.phone = o.phone;
  });
  const students = Object.keys(stuMap).map(k => stuMap[k]).sort((a, b) => b.amount - a.amount);

  return { orders, total, receivable, received, avg, byStatus, byCat, months, projects, students };
}

function viewStats() {
  const m = statsModel();
  const maxCat = Math.max(1, ...CATS.map(c => m.byCat[c].n));
  const stuSource = m.students.length ? m.students : (D.users || []).map(u => ({ name: u.name, phone: u.phone, n: u.orders, amount: u.amount, last: u.last }));
  const stuHint = m.students.length ? '按订单实时聚合' : '演示名单：订单里没有学员归属字段，接后端后自动按真实订单聚合';

  return `
  <div class="filters">
    <span class="muted" style="align-self:center">口径：全部订单实时聚合，未关闭订单计应收，「待分班 / 已分班」计实收</span>
    <span style="flex:1"></span>
    <button class="btn small" data-export="orders">导出订单明细 CSV</button>
    <button class="btn small" data-export="projects">导出项目统计 CSV</button>
    <button class="btn small" data-export="months">导出月度汇总 CSV</button>
  </div>

  <div class="kpis" style="grid-template-columns:repeat(4,1fr)">
    <div class="kpi"><span>订单总数</span><b>${m.total}<em>含关闭 ${m.byStatus.find(x => x.s === '已关闭').n}</em></b></div>
    <div class="kpi"><span>应收金额</span><b>${moneyText(m.receivable)}</b></div>
    <div class="kpi"><span>已收金额</span><b>${moneyText(m.received)}<em>待分班 + 已分班</em></b></div>
    <div class="kpi"><span>平均客单价</span><b>${moneyText(m.avg)}</b></div>
  </div>

  <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">
    <div class="card">
      <div class="row-head"><h2>订单状态分布</h2></div>
      <div class="bars">
        ${m.byStatus.map(x => `<div class="bar-row"><span>${x.s}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round(x.n / Math.max(1, m.total) * 100)}%"></div></div><em>${x.n}</em></div>`).join('')}
      </div>
    </div>
    <div class="card">
      <div class="row-head"><h2>板块订单数</h2></div>
      <div class="bars">
        ${CATS.map(c => `<div class="bar-row"><span>${c}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.round(m.byCat[c].n / maxCat * 100)}%"></div></div><em>${m.byCat[c].n}</em></div>`).join('')}
      </div>
    </div>
  </div>

  <div class="card" style="padding:0;overflow:hidden;margin-bottom:16px">
    <div class="row-head" style="padding:14px 18px 0"><h2>按项目</h2><span class="muted">报名数 / 应收 / 已收 / 待处理</span></div>
    <table class="tbl">
      <thead><tr><th>项目</th><th>板块</th><th>教学点</th><th>报名数</th><th>应收</th><th>已收</th><th>待处理</th></tr></thead>
      <tbody>
      ${m.projects.map(p => `<tr>
        <td>${esc(p.name)}</td>
        <td class="muted">${esc(p.cat)}</td>
        <td class="muted">${esc(p.site || '—')}</td>
        <td class="num">${p.n}</td>
        <td class="num">${moneyText(p.amount)}</td>
        <td class="num">${moneyText(p.received)}</td>
        <td class="num">${p.pending}</td>
      </tr>`).join('') || '<tr><td colspan="7" class="muted">暂无订单</td></tr>'}
      </tbody>
    </table>
  </div>

  <div class="card" style="padding:0;overflow:hidden;margin-bottom:16px">
    <div class="row-head" style="padding:14px 18px 0"><h2>按月</h2><span class="muted">按提交日期归集</span></div>
    <table class="tbl">
      <thead><tr><th>月份</th><th>订单数</th><th>应收</th><th>已收</th></tr></thead>
      <tbody>
      ${m.months.map(x => `<tr>
        <td class="num">${esc(x.m)}</td>
        <td class="num">${x.n}</td>
        <td class="num">${moneyText(x.amount)}</td>
        <td class="num">${moneyText(x.received)}</td>
      </tr>`).join('') || '<tr><td colspan="4" class="muted">暂无订单</td></tr>'}
      </tbody>
    </table>
  </div>

  <div class="card" style="padding:0;overflow:hidden">
    <div class="row-head" style="padding:14px 18px 0"><h2>学员订单排行</h2><span class="muted">${esc(stuHint)}</span></div>
    <table class="tbl">
      <thead><tr><th>学员</th><th>手机号</th><th>订单数</th><th>累计金额</th><th>最近提交</th></tr></thead>
      <tbody>
      ${stuSource.map(u => `<tr>
        <td>${esc(u.name)}</td>
        <td class="muted">${esc(u.phone || '—')}</td>
        <td class="num">${u.n}</td>
        <td class="num">${moneyText(amountNum(u.amount))}</td>
        <td class="muted num">${esc(u.last || '—')}</td>
      </tr>`).join('') || '<tr><td colspan="5" class="muted">暂无学员数据</td></tr>'}
      </tbody>
    </table>
  </div>`;
}

/* ---- CSV 导出 ---- */
function csvCell(v) {
  const s = String(v == null ? '' : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function todayStr() {
  const d = new Date();
  const p = n => (n < 10 ? '0' + n : '' + n);
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function downloadCsv(fileName, header, rows) {
  const lines = [header.map(csvCell).join(',')].concat(rows.map(r => r.map(csvCell).join(',')));
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  toast('已导出 ' + fileName);
}

function exportCsv(kind) {
  const m = statsModel();
  const stamp = todayStr().replace(/-/g, '');
  if (kind === 'orders') {
    downloadCsv('订单明细-' + stamp + '.csv',
      ['订单号', '提交日期', '学员', '手机号', '项目', '板块', '教学点', '金额', '状态', '班级', '截图数'],
      m.orders.map(o => [o.id, o.date, o.student || '—', o.phone, o.project, o.cat, o.site, o.amount, o.st, o.cls || '—', o.shots]));
  } else if (kind === 'projects') {
    downloadCsv('项目统计-' + stamp + '.csv',
      ['项目', '板块', '教学点', '报名数', '应收', '已收', '待处理'],
      m.projects.map(p => [p.name, p.cat, p.site, p.n, p.amount, p.received, p.pending]));
  } else {
    downloadCsv('月度汇总-' + stamp + '.csv',
      ['月份', '订单数', '应收', '已收'],
      m.months.map(x => [x.m, x.n, x.amount, x.received]));
  }
}

/* ---------------- 渲染 ---------------- */
/* ---------------- 站点配置：banner / 收款码 / 客服 ---------------- */
const BANNER_SLOTS = 4;

function fileUrl(p) {
  if (!p) return '';
  if (/^(data:|http:|https:|blob:)/.test(p)) return p;
  const rel = p.replace(/^\/+/, '');
  return Api.isRemote() ? '/' + rel : rel;
}
function bsrc(p) { return fileUrl(p); }

function pickProjects() {
  return (D.projects || []).map(p => ({ id: p.id, name: p.name, meta: [p.cat, p.site].filter(Boolean).join(' · ') }));
}
function pickArticles() {
  return (D.contents || []).map(c => ({ id: c.id, name: c.title || c.id, meta: (c.cat || c.status || '') }));
}
function targetName(type, id) {
  if (!id) return '未选择';
  const list = type === 'course' ? pickProjects() : pickArticles();
  const it = list.find(x => x.id === id);
  return it ? it.name : (type === 'course' ? '项目 ' : '文章 ') + id + '（库里已经没有）';
}

function viewSite() {
  const bs = D.banners || [];
  const st = D.settings || { payQr: '', payQrNote: '', service: {} };
  const sv = st.service || {};
  const rows = [];
  for (let i = 0; i < BANNER_SLOTS; i++) {
    const b = bs[i] || {};
    const src = bsrc(b.img);
    const type = b.pid ? 'course' : (b.aid ? 'article' : 'none');
    const target = b.pid || b.aid || '';
    rows.push(`<div class="brow">
      <div class="bimgwrap">
        <img class="bimg" id="bPrev${i}" src="${esc(src)}" ${src ? '' : 'style="display:none"'}>
        <button type="button" class="btn small" data-bup="${i}">换图</button>
        <input type="file" accept="image/*" id="bFile${i}" style="display:none">
        <span class="muted bpath" id="bPath${i}" data-path="${esc(b.img || '')}">${esc(b.img || '未设置')}</span>
      </div>
      <div class="bfields">
        <input id="bTitle${i}" placeholder="主标题，如：继续教育 · 终身学习" value="${esc(b.title || '')}">
        <input id="bSub${i}" placeholder="副标题，如：服务社会 · 2026 春季招生" value="${esc(b.sub || '')}">
        <div class="browline">
          <select id="bType${i}">
            <option value="none" ${type === 'none' ? 'selected' : ''}>不跳转</option>
            <option value="course" ${type === 'course' ? 'selected' : ''}>跳项目</option>
            <option value="article" ${type === 'article' ? 'selected' : ''}>跳文章</option>
          </select>
          <div class="btarget">
            <span class="btname" id="bName${i}" data-id="${esc(target)}" data-kind="${type}">${esc(type === 'none' ? '不需要选择' : targetName(type, target))}</span>
            <button type="button" class="btn small" data-bpick="${i}">更换</button>
            ${target ? '<span class="link" data-bclear="${i}">清除</span>' : ''}
          </div>
        </div>
      </div>
    </div>`);
  }

  const qr = bsrc(st.payQr);
  return `
  <section class="card pad">
    <div class="cardhead">
      <h3>首页 banner</h3>
      <span class="muted">最多 ${BANNER_SLOTS} 张，小程序首页 4 秒轮播；留空或没有标题的不展示</span>
    </div>
    ${rows.join('')}
  </section>

  <section class="card pad">
    <div class="cardhead">
      <h3>付款页收款码</h3>
      <span class="muted">上传后小程序付款页直接显示，学员长按可保存</span>
    </div>
    <div class="qrrow">
      <div class="qrleft">
        <img class="qrprev" id="payQrPrev" src="${esc(qr)}" ${qr ? '' : 'style="display:none"'}>
        <button type="button" class="btn small" id="payQrUp">上传收款码</button>
        <input type="file" accept="image/*" id="payQrFile" style="display:none">
        <span class="muted" id="payQrPath" data-path="${esc(st.payQr || '')}">${esc(st.payQr || '未设置，小程序显示占位图')}</span>
      </div>
      <div class="field">
        <label>收款码下方提示文案</label>
        <input id="payQrNote" value="${esc(st.payQrNote || '收款码待甲方提供，当前为占位图')}">
        <div class="muted" style="margin-top:8px">建议写清付款备注要求，例如「付款时请在备注里填写订单号」。</div>
      </div>
    </div>
  </section>

  <section class="card pad">
    <div class="cardhead">
      <h3>客服信息</h3>
      <span class="muted">小程序「客服」悬浮按钮、「我的」发票入口都读这里</span>
    </div>
    <div class="grid2">
      <div class="field"><label>客服电话（拨号用，纯数字）</label><input id="svPhone" value="${esc(sv.phone || '')}" placeholder="053186520011"></div>
      <div class="field"><label>电话展示文案</label><input id="svPhoneText" value="${esc(sv.phoneText || '')}" placeholder="0531-8652 0011"></div>
      <div class="field"><label>客服微信号</label><input id="svWechat" value="${esc(sv.wechat || '')}" placeholder="sdca-jxjy"></div>
      <div class="field"><label>服务时间</label><input id="svHours" value="${esc(sv.hours || '')}" placeholder="工作日 9:00—17:00"></div>
    </div>
  </section>

  <div class="acts" style="justify-content:flex-end;padding:0 2px 8px">
    <span class="muted" style="margin-right:auto">保存会同时写服务端与小程序数据源</span>
    <button class="btn primary" id="svSave">保存站点配置</button>
  </div>`;
}

function paintBannerTarget(i) {
  const sel = $('#bType' + i);
  const box = $('#bName' + i);
  if (!sel || !box) return;
  const wrap = box.closest('.btarget');
  const type = sel.value;
  if (type === 'none') {
    if (wrap) wrap.classList.add('dim');
    box.textContent = '不需要选择';
    return;
  }
  if (wrap) wrap.classList.remove('dim');
  box.textContent = targetName(type, box.dataset.id || '');
}

let PICK_SLOT = -1;
function openBannerPicker(i) {
  const sel = $('#bType' + i);
  if (!sel) return;
  const type = sel.value;
  if (type === 'none') {
    toast('先把左边切换成「跳项目」或「跳文章」，再来选内容');
    return;
  }
  PICK_SLOT = i;
  const items = type === 'course' ? pickProjects() : pickArticles();
  const head = type === 'course' ? '选择要跳转的项目' : '选择要跳转的文章';
  const rowsHtml = items.map(function (it) {
    return '<button type="button" class="pickitem" data-pickid="' + esc(it.id) + '" data-pickname="' + esc(it.name) + '">'
      + '<span>' + esc(it.name) + '</span>'
      + '<em>' + esc(it.meta || '—') + ' · ' + esc(it.id) + '</em></button>';
  }).join('');
  openModal('<h3>' + head + '（第 ' + (i + 1) + ' 张 banner）</h3>'
    + '<div class="field"><input id="pickQ" placeholder="输入名称搜索，例如「书法」「招生」"></div>'
    + '<div class="picklist" id="pickList">' + (rowsHtml || '<p class="muted">库里还没有内容，先去「项目管理」或「内容管理」新建。</p>') + '</div>'
    + '<div class="acts"><button type="button" class="btn" data-pickcancel>取消</button></div>');
  const q = $('#pickQ');
  if (q) {
    q.addEventListener('input', function () {
      const kw = q.value.trim();
      Array.prototype.slice.call($('#pickList').querySelectorAll('.pickitem')).forEach(function (el) {
        el.style.display = (!kw || el.textContent.indexOf(kw) >= 0) ? '' : 'none';
      });
    });
    q.focus();
  }
}

function bindSite() {
  const upOne = (idx) => {
    const file = $('#bFile' + idx);
    const btn = document.querySelector('[data-bup="' + idx + '"]');
    btn.onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      if (!Api.isRemote()) { toast('离线模式不支持上传，请先启动本机后端'); file.value = ''; return; }
      try {
        const r0 = await shrinkImage(f, 1080, 0.85);
        const r = await Api.call('adminUpload', { name: 'banner', dataUrl: r0.dataUrl });
        $('#bPath' + idx).dataset.path = r.url;
        $('#bPath' + idx).textContent = r.url;
        const prev = $('#bPrev' + idx);
        prev.src = fileUrl(r.url);
        prev.style.display = '';
        toast('banner ' + (idx + 1) + ' 已上传');
      } catch (e) { toast('上传失败：' + e.message); }
      file.value = '';
    };
  };
  for (let i = 0; i < BANNER_SLOTS; i++) upOne(i);
  for (let i = 0; i < BANNER_SLOTS; i++) {
    const sel = $('#bType' + i);
    if (sel) sel.onchange = () => paintBannerTarget(i);
  }

  const qrFile = $('#payQrFile');
  $('#payQrUp').onclick = () => qrFile.click();
  qrFile.onchange = async () => {
    const f = qrFile.files && qrFile.files[0];
    if (!f) return;
    if (!Api.isRemote()) { toast('离线模式不支持上传，请先启动本机后端'); qrFile.value = ''; return; }
    try {
      const r0 = await shrinkImage(f, 900, 0.9);
      const r = await Api.call('adminUpload', { name: 'payqr', dataUrl: r0.dataUrl });
      $('#payQrPath').dataset.path = r.url;
      $('#payQrPath').textContent = r.url;
      const prev = $('#payQrPrev');
      prev.src = fileUrl(r.url);
      prev.style.display = '';
      toast('收款码已上传');
    } catch (e) { toast('上传失败：' + e.message); }
    qrFile.value = '';
  };

  $('#svSave').onclick = saveSite;
}

async function saveSite() {
  const banners = [];
  for (let i = 0; i < BANNER_SLOTS; i++) {
    const img = ($('#bPath' + i).dataset.path || '').trim();
    const title = $('#bTitle' + i).value.trim();
    if (!img && !title) continue;
    const type = $('#bType' + i).value;
    const box = $('#bName' + i);
    const target = String((box && box.dataset.id) || '').trim();
    if (type === 'course' && !target) { toast('第 ' + (i + 1) + ' 张 banner 选了「跳项目」但没选内容，点「选择内容」挑一个'); return; }
    if (type === 'article' && !target) { toast('第 ' + (i + 1) + ' 张 banner 选了「跳文章」但没选内容，点「选择内容」挑一个'); return; }
    banners.push({
      img: img || 'assets/campus.jpg',
      title,
      sub: $('#bSub' + i).value.trim(),
      type,
      pid: type === 'course' ? target : '',
      aid: type === 'article' ? target : ''
    });
  }
  if (!banners.length) { toast('至少保留一张 banner'); return; }

  const settings = {
    payQr: ($('#payQrPath').dataset.path || '').trim(),
    payQrNote: $('#payQrNote').value.trim(),
    service: {
      phone: $('#svPhone').value.trim(),
      phoneText: $('#svPhoneText').value.trim(),
      wechat: $('#svWechat').value.trim(),
      hours: $('#svHours').value.trim()
    }
  };
  if (!settings.service.phone) { toast('客服电话不能为空'); return; }

  if (Api.isRemote()) {
    try {
      const r = await Api.call('adminSaveSettings', {
        banners, payQr: settings.payQr, payQrNote: settings.payQrNote, service: settings.service
      });
      D.banners = r.banners;
      D.settings = r.settings;
      render();
      toast('站点配置已保存（' + r.settings.updatedAt + '）');
    } catch (e) { toast('保存失败：' + e.message); }
    return;
  }

  D.banners = banners;
  D.settings = Object.assign({}, settings, { updatedAt: '（本地）' });
  render();
  toast('已保存在本机（离线模式）');
}

const TITLES = { overview: '概览', contents: '内容管理', projects: '项目管理', cases: '培训案例', site: '站点配置', orders: '订单核对', classes: '分班管理', roles: '权限管理', stats: '统计报表' };

function render() {
  $('#mtitle').textContent = TITLES[S.m];
  const pending = D.orders.filter(o => o.st === '待审核').length;
  $('#pendingBadge').textContent = '待审核 ' + pending;
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.m === S.m));

  let html = '';
  try {
    if (S.m === 'overview') html = viewOverview();
    else if (S.m === 'contents') html = viewContents();
    else if (S.m === 'projects') html = viewProjects();
    else if (S.m === 'cases') html = viewCases();
    else if (S.m === 'site') html = viewSite();
    else if (S.m === 'orders') html = viewOrders();
    else if (S.m === 'classes') html = viewClasses();
    else if (S.m === 'roles') html = viewRoles();
    else html = viewStats();
  } catch (err) {
    html = `<div class="card"><h2>这一页没能渲染出来</h2>
      <p class="muted">${esc(String(err && err.message || err))}</p>
      <p class="muted">可以在浏览器控制台查看完整堆栈；演示数据模式请点左下角「重置演示数据」后再试。</p></div>`;
    if (window.console) console.error(err);
  }
  $('#view').innerHTML = html;
  if (S.m === 'site') bindSite();
  persist();
  paintStoreTip();
}

/* ---------------- 交互 ---------------- */
document.addEventListener('click', e => {
  const delRow = e.target.closest('.delrow');
  if (delRow) { const row = delRow.closest('[data-trow],[data-lrow]'); if (row) row.remove(); return; }

  const t = e.target.closest('[data-m],[data-jump],[data-otab],[data-cfilter],[data-pcat],[data-ccat],[data-order],[data-confirm],[data-reject],[data-assign],[data-closeorder],[data-newclass],[data-editclass],[data-zoom],[data-newproject],[data-editproject],[data-newcontent],[data-editcontent],[data-newcase],[data-editcase],[data-delcase],[data-close],[data-export],[data-bpick],[data-pickid],[data-pickcancel],[data-bclear],[data-newacc],[data-acc],[data-accst],[data-accdel]');
  if (!t) return;

  if (t.dataset.zoom) { zoomShot(t.dataset.zoom); return; }
  if (t.dataset.closeorder) { showClose(t.dataset.closeorder); return; }
  if (t.dataset.newclass !== undefined) { editClass(null); return; }
  if (t.dataset.editclass) { editClass(t.dataset.editclass); return; }
  if (t.dataset.newacc !== undefined) { editAccount(null); return; }
  if (t.dataset.acc) { editAccount(t.dataset.acc); return; }
  if (t.dataset.accst !== undefined) { toggleAccountStatus(t.dataset.accst, t.dataset.to); return; }
  if (t.dataset.accdel) { deleteAccount(t.dataset.accdel); return; }

  if (t.dataset.m) { S.m = t.dataset.m; S.kw = ''; render(); return; }
  if (t.dataset.jump) { S.m = t.dataset.jump; render(); return; }
  if (t.dataset.otab) { S.orderTab = t.dataset.otab; render(); return; }
  if (t.dataset.cfilter) { S.contentStatus = t.dataset.cfilter; render(); return; }
  if (t.dataset.pcat) { S.projectCat = t.dataset.pcat; render(); return; }
  if (t.dataset.ccat) { S.caseCat = t.dataset.ccat; render(); return; }
  if (t.dataset.export) { exportCsv(t.dataset.export); return; }
  if (t.dataset.bpick !== undefined) { openBannerPicker(+t.dataset.bpick); return; }
  if (t.dataset.pickid) {
    if (PICK_SLOT >= 0) {
      const box = $('#bName' + PICK_SLOT);
      const selType = $('#bType' + PICK_SLOT);
      if (box && selType) {
        box.dataset.id = t.dataset.pickid;
        box.dataset.kind = selType.value;
        box.textContent = t.dataset.pickname || t.dataset.pickid;
      }
    }
    closeModal();
    return;
  }
  if (t.dataset.pickcancel !== undefined) { closeModal(); return; }
  if (t.dataset.bclear !== undefined) {
    const bi = +t.dataset.bclear;
    const bbox = $('#bName' + bi);
    if (bbox) { bbox.dataset.id = ''; bbox.textContent = '未选择'; }
    return;
  }

  if (t.dataset.order) { showOrder(t.dataset.order); return; }
  if (t.dataset.confirm) { confirmPay(t.dataset.confirm); return; }
  if (t.dataset.reject) { showReject(t.dataset.reject); return; }
  if (t.dataset.assign) { assignOrder(t.dataset.assign); return; }
  if (t.dataset.newproject !== undefined) { showProject(null); return; }
  if (t.dataset.editproject) { showProject(t.dataset.editproject); return; }
  if (t.dataset.newcontent !== undefined) { showContent(null); return; }
  if (t.dataset.editcontent) { showContent(t.dataset.editcontent); return; }
  if (t.dataset.newcase !== undefined) { showCase(null); return; }
  if (t.dataset.editcase) { showCase(t.dataset.editcase); return; }
  if (t.dataset.delcase) { delCase(t.dataset.delcase); return; }
  if (t.hasAttribute('data-close')) { closeModal(); return; }
});

document.addEventListener('input', e => {
  const s = e.target.dataset.search;
  if (!s) return;
  S.kw = e.target.value;
  filterRows(e.target.value);
});

/* 搜索框就地过滤当前表格行，不整页重渲染，避免输入框失焦 */
function filterRows(kw) {
  const rows = Array.from(document.querySelectorAll('#view .tbl tbody tr'));
  const k = String(kw || '').trim();
  rows.forEach(tr => {
    tr.style.display = !k || tr.textContent.indexOf(k) > -1 ? '' : 'none';
  });
}
function filterOrders(kw) { filterRows(kw); }

/* 订单详情 */
function shotSrc(p) {
  if (!p) return '';
  if (/^(http|https|data|wxfile|cloud):/.test(p)) return p;
  return fileUrl(p);
}


function photoBlock(o) {
  const p = (o.student && o.student.photo) || '';
  if (!p || /^wxfile:/.test(p)) {
    return '<div class="field"><label>证件照</label><div class="muted">' + (p ? '学员传的是手机本地临时路径，服务端没收到' : '未上传') + '</div></div>';
  }
  return '<div class="field"><label>证件照</label><div class="shots"><figure class="shot">' +
    '<img src="' + esc(shotSrc(p)) + '" alt="学员证件照" data-zoom="' + esc(shotSrc(p)) + '">' +
    '<figcaption>学员上传的证件照</figcaption></figure></div></div>';
}

function showOrder(id) {
  const o = D.orders.filter(x => x.id === id)[0];
  if (!o) return;
  const badShots = (o.shots || []).filter(s => !s || /^wxfile:/.test(s));
  const shots = (o.shots || []).filter(s => s && !/^wxfile:/.test(s)).map((s, i) => `<figure class="shot">
      <img src="${esc(shotSrc(s))}" alt="付款截图 ${i + 1}" data-zoom="${esc(shotSrc(s))}">
      <figcaption>付款截图 ${i + 1}</figcaption>
    </figure>`).join('') || '<div class="muted">学员尚未上传截图</div>';
  openModal(`
    <h3>订单 ${o.id}</h3>
    <div class="grid2">
      <div class="field"><label>项目</label><div>${esc(o.projectName || o.name)}</div></div>
      <div class="field"><label>金额</label><div>${moneyText(o.amount)}</div></div>
      <div class="field"><label>学员</label><div>${esc(o.student ? o.student.name : '李明')} · ${esc(o.phone || (o.student ? o.student.phone : '156****6792'))}</div></div>
      <div class="field"><label>状态</label><div>${badge(o.st)}</div></div>
      <div class="field"><label>教学点</label><div>${esc(o.site || '—')}</div></div>
      <div class="field"><label>提交时间</label><div>${esc((o.date || '') + ' ' + (o.time || ''))}</div></div>
    </div>
    ${o.student ? `<div class="field"><label>报名信息</label><div class="muted">${esc(o.student.idType || '居民身份证')} ${esc(o.student.idNo || '')} · ${esc(o.student.edu || '')} · 来源：${esc((o.student.sources || []).join('、')) || '—'}</div></div>` : ''}
    ${o.student ? photoBlock(o) : ''}
    <div class="field"><label>付款截图${o.shots && o.shots.length ? '（点图放大）' : ''}</label><div class="shots">${shots}</div></div>
    ${o.reject ? `<div class="rejectbox">上次驳回原因：${esc(o.reject)}</div>` : ''}
    ${o.closeReason ? `<div class="rejectbox">关单原因：${esc(o.closeReason)} · ${esc(o.closedAt || '')}</div>` : ''}
    <div class="acts">
      <button class="btn" data-close>关闭</button>
      ${o.st !== '已分班' && o.st !== '已关闭' ? `<button class="btn danger" data-closeorder="${o.id}">关单</button>` : ''}
      ${o.st === '待审核' ? `<button class="btn danger" data-reject="${o.id}">驳回</button><button class="btn primary" data-confirm="${o.id}">确认收款</button>` : ''}
    </div>
  `);
}

async function confirmPay(id) {
  const o = D.orders.filter(x => x.id === id)[0];
  if (!o) return;
  if (Api.isRemote()) {
    try {
      const r = await Api.call('adminConfirm', { orderId: id });
      Object.assign(o, r);
      closeModal();
      render();
      toast('已确认收款，订单转入待分班（已写回服务端）');
    } catch (e) {
      closeModal();
      toast('确认失败：' + e.message);
    }
    return;
  }
  o.st = '待分班';
  o.pay = '收款已确认 ' + new Date().toISOString().slice(0, 10);
  o.reject = '';
  closeModal();
  render();
  toast('已确认收款，订单转入待分班');
}

function showReject(id) {
  openModal(`
    <h3>驳回付款截图</h3>
    <div class="field"><label>驳回原因（学员端会看到）</label>
      <textarea id="rejectTxt" placeholder="例如：截图未显示交易单号与付款时间，请重新上传清晰截图"></textarea>
    </div>
    <div class="acts">
      <button class="btn" data-close>取消</button>
      <button class="btn primary" id="doReject">确认驳回</button>
    </div>
  `);
  $('#doReject').onclick = async () => {
    const txt = $('#rejectTxt').value.trim();
    if (!txt) { toast('请填写驳回原因'); return; }
    const o = D.orders.filter(x => x.id === id)[0];
    if (Api.isRemote()) {
      try {
        const r = await Api.call('adminReject', { orderId: id, reason: txt });
        Object.assign(o, r);
        closeModal();
        render();
        toast('已驳回，学员需重新上传截图（已写回服务端）');
      } catch (e) { toast('驳回失败：' + e.message); }
      return;
    }
    o.st = '待确认';
    o.reject = txt;
    o.shots = [];
    o.pay = '待上传付款截图';
    closeModal();
    render();
    toast('已驳回，学员需重新上传截图');
  };
}

async function assignOrder(id) {
  const sel = document.querySelector('[data-assignsel="' + id + '"]');
  const cid = sel ? sel.value : '';
  const cls = D.classes.filter(c => c.id === cid)[0];
  const o = D.orders.filter(x => x.id === id)[0];
  if (!o) { toast('订单未找到'); return; }
  if (!cid) { toast('请先在下拉里选择要分配的班级'); if (sel) sel.focus(); return; }
  if (!cls) { toast('班级不存在，可能已被删除'); return; }
  if (Api.isRemote()) {
    try {
      const r = await Api.call('adminAssign', { orderId: id, classId: cid });
      Object.assign(o, r);
      cls.people = Number(cls.people || 0) + 1;
      render();
      toast('已分入 ' + cls.name + '（已写回服务端）');
    } catch (e) { toast('分班失败：' + e.message); }
    return;
  }
  o.st = '已分班';
  o.cls = cls.name;
  cls.people += 1;
  render();
  toast('已分入 ' + cls.name);
}

/* ---------- 付款截图放大 / 后台关单 ---------- */
function zoomShot(src) {
  openModal(`<div style="text-align:center"><img class="imgzoom" src="${esc(src)}" alt="付款截图"></div>
    <div class="acts"><button class="btn" data-close>关闭</button></div>`);
}

function showClose(id) {
  const o = D.orders.filter(x => x.id === id)[0];
  if (!o) return;
  openModal(`
    <h3>关单 ${o.id}</h3>
    <div class="field"><label>当前状态</label><div>${badge(o.st)}</div></div>
    <div class="field"><label>关单原因（内部留痕，学员端不会看到）</label>
      <textarea id="closeTxt" placeholder="例如：学员来电放弃报名 / 超过 7 天未上传付款截图">超过 7 天未上传付款截图，自动关单</textarea>
    </div>
    <div class="acts">
      <button class="btn" data-close>取消</button>
      <button class="btn danger" id="doClose">确认关单</button>
    </div>
  `);
  $('#doClose').onclick = async () => {
    const txt = $('#closeTxt').value.trim();
    if (Api.isRemote()) {
      try {
        const r = await Api.call('adminClose', { orderId: id, reason: txt });
        Object.assign(o, r);
        closeModal();
        render();
        toast('已关单（已写回服务端）');
      } catch (e) { toast('关单失败：' + e.message); }
      return;
    }
    o.st = '已关闭';
    o.pay = '后台已关单';
    o.closeReason = txt || '后台关单';
    o.closedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
    closeModal();
    render();
    toast('已关单');
  };
}

/* ---------- 班级新建 / 编辑 ---------- */
function editClass(id) {
  const c = id ? D.classes.filter(x => x.id === id)[0] : null;
  const v = c || { name: '', teacher: '', phone: '', time: '', room: '', st: '招生中', people: 0, prog: 0, total: 16 };
  const opts = ['招生中', '进行中', '已结束'];
  openModal(`
    <h3>${c ? '编辑班级 · ' + esc(c.name) : '新建班级'}</h3>
    <div class="grid2">
      <div class="field"><label>班级名称</label><input id="clsName" value="${esc(v.name)}" placeholder="例：书法研修班（2026春季2班）"></div>
      <div class="field"><label>状态</label><select id="clsSt">${opts.map(s => `<option value="${s}" ${v.st === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="field"><label>班主任</label><input id="clsTeacher" value="${esc(v.teacher)}" placeholder="姓名"></div>
      <div class="field"><label>联系电话</label><input id="clsPhone" value="${esc(v.phone || '')}" placeholder="0531-8652 0011"></div>
      <div class="field"><label>上课时间</label><input id="clsTime" value="${esc(v.time)}" placeholder="每周三 19:00-21:00"></div>
      <div class="field"><label>教室</label><input id="clsRoom" value="${esc(v.room)}" placeholder="济南历下校区 A305"></div>
      <div class="field"><label>已报人数</label><input id="clsPeople" value="${v.people || 0}" placeholder="0"></div>
      <div class="field"><label>已上 / 总课时</label><div style="display:flex;gap:8px"><input id="clsProg" value="${v.prog || 0}" placeholder="0"><input id="clsTotal" value="${v.total || 16}" placeholder="16"></div></div>
    </div>
    <div class="acts">
      <button class="btn" data-close>取消</button>
      <button class="btn primary" id="doClass">${c ? '保存' : '创建'}</button>
    </div>
  `);
  $('#doClass').onclick = async () => {
    const item = {
      id: c ? c.id : undefined,
      name: $('#clsName').value.trim(),
      st: $('#clsSt').value,
      teacher: $('#clsTeacher').value.trim(),
      phone: $('#clsPhone').value.trim(),
      time: $('#clsTime').value.trim(),
      room: $('#clsRoom').value.trim(),
      people: Number($('#clsPeople').value) || 0,
      prog: Number($('#clsProg').value) || 0,
      total: Number($('#clsTotal').value) || 16
    };
    if (!item.name) { toast('班级名称不能为空'); return; }
    if (Api.isRemote()) {
      try {
        const r = await Api.call('adminClassSave', { item });
        if (c) Object.assign(c, r); else D.classes.unshift(r);
        closeModal();
        render();
        toast((c ? '班级已保存' : '班级已创建') + '（已写回服务端）');
      } catch (e) { toast('保存失败：' + e.message); }
      return;
    }
    if (c) Object.assign(c, item, { id: c.id });
    else D.classes.unshift(Object.assign({ id: 'c' + (D.classes.length + 1), sched: [], notices: [], prog: 0, total: 16 }, item));
    closeModal();
    render();
    toast(c ? '班级已保存' : '班级已创建');
  };
}

/* ---------- 详情字段编辑：封面 / 简介 / 师资 / 课程安排 ---------- */
const ASSETS = ['assets/opera.jpg', 'assets/orchestra.jpg', 'assets/campus.jpg', 'assets/lake.jpg'];

function coverField(prefix, val) {
  const v = val || '';
  const src = fileUrl(v);
  return `<div class="field" style="grid-column:1/-1">
    <label>封面图</label>
    <div class="coverfield">
      <img id="${prefix}CoverPrev" class="coverprev" src="${src}" ${src ? '' : 'style="display:none"'}>
      <div class="coveracts">
        <button type="button" class="btn small" id="${prefix}CoverUp">上传图片</button>
        <select id="${prefix}CoverPick">
          <option value="">或用现有素材…</option>
          ${ASSETS.map(a => `<option value="${a}" ${v === a ? 'selected' : ''}>${a.split('/').pop()}</option>`).join('')}
        </select>
        <span class="muted" id="${prefix}CoverSize">${v ? '' : '未设置封面，默认用 opera.jpg'}</span>
      </div>
      <input type="hidden" id="${prefix}Cover" value="${esc(v)}">
      <input type="file" accept="image/*" id="${prefix}CoverFile" style="display:none">
    </div>
  </div>`;
}

function shrinkImage(file, maxW, quality) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('读取图片失败'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片解析失败'));
      img.onload = () => {
        const scale = Math.min(1, maxW / img.naturalWidth);
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve({ dataUrl: cv.toDataURL('image/jpeg', quality || 0.82), w, h });
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

function bindCover(prefix, name) {
  const fileEl = $('#' + prefix + 'CoverFile');
  const upBtn = $('#' + prefix + 'CoverUp');
  const pick = $('#' + prefix + 'CoverPick');
  const hid = $('#' + prefix + 'Cover');
  const prev = $('#' + prefix + 'CoverPrev');
  const sizeEl = $('#' + prefix + 'CoverSize');
  const show = src => { prev.src = src; prev.style.display = ''; };

  upBtn.onclick = () => fileEl.click();
  pick.onchange = () => {
    if (!pick.value) return;
    hid.value = pick.value;
    show(fileUrl(pick.value));
    if (sizeEl) sizeEl.textContent = '已选现有素材';
  };
  fileEl.onchange = async () => {
    const f = fileEl.files && fileEl.files[0];
    if (!f) return;
    if (!Api.isRemote()) {
      toast('离线模式不支持上传，请先启动本机后端');
      fileEl.value = '';
      return;
    }
    if (sizeEl) sizeEl.textContent = '上传中…';
    try {
      const r0 = await shrinkImage(f, 900, 0.82);
      const r = await Api.call('adminUpload', { name: name || 'img', dataUrl: r0.dataUrl });
      hid.value = r.url;
      show(fileUrl(r.url));
      if (sizeEl) sizeEl.textContent = Math.round(r.size / 1024) + ' KB · ' + r0.w + '×' + r0.h;
      toast('封面已上传');
    } catch (e) {
      if (sizeEl) sizeEl.textContent = '上传失败';
      toast('上传失败：' + e.message);
    }
    fileEl.value = '';
  };
}

function teacherRow(t) {
  t = t || {};
  return `<div class="rowline" data-trow>
    <input class="t-n" placeholder="姓名" value="${esc(t.n || '')}">
    <input class="t-t" placeholder="职称 / 教研室" value="${esc(t.t || '')}">
    <input class="t-d" placeholder="一句话介绍" value="${esc(t.d || '')}">
    <span class="link delrow">删除</span>
  </div>`;
}
function lessonRow(l) {
  l = l || {};
  return `<div class="rowline" data-lrow>
    <input class="l-w" placeholder="周次，如 第 1-2 周" value="${esc(l.w || '')}">
    <input class="l-t" placeholder="课程内容" value="${esc(l.t || '')}">
    <input class="l-n" placeholder="形式 · 课时" value="${esc(l.n || '')}">
    <span class="link delrow">删除</span>
  </div>`;
}
function collectTeachers(cover) {
  return Array.from(document.querySelectorAll('[data-trow]')).map(r => ({
    n: r.querySelector('.t-n').value.trim(),
    t: r.querySelector('.t-t').value.trim(),
    d: r.querySelector('.t-d').value.trim(),
    img: cover || 'assets/opera.jpg'
  })).filter(x => x.n);
}
function collectLessons() {
  return Array.from(document.querySelectorAll('[data-lrow]')).map(r => ({
    w: r.querySelector('.l-w').value.trim(),
    t: r.querySelector('.l-t').value.trim(),
    n: r.querySelector('.l-n').value.trim()
  })).filter(x => x.w || x.t);
}
function detailFields(prefix, item) {
  const it = item || {};
  return `
    ${coverField(prefix, it.cover)}
    <div class="field" style="grid-column:1/-1"><label>项目/案例简介（每段一行）</label>
      <textarea id="${prefix}Brief" style="min-height:110px">${esc((it.brief || []).join('\n'))}</textarea>
    </div>
    <div class="field" style="grid-column:1/-1">
      <label>师资（不填则小程序师资页为空）</label>
      <div id="${prefix}Teachers">${(it.teachers || []).map(teacherRow).join('')}</div>
      <button type="button" class="btn small" id="${prefix}AddT">+ 添加师资</button>
    </div>
    <div class="field" style="grid-column:1/-1">
      <label>课程安排（周次 / 内容 / 形式课时）</label>
      <div id="${prefix}Lessons">${(it.lessons || []).map(lessonRow).join('')}</div>
      <button type="button" class="btn small" id="${prefix}AddL">+ 添加一节</button>
    </div>`;
}
function bindDetailFields(prefix) {
  bindCover(prefix, prefix === 'p' ? 'project' : 'case');
  $('#' + prefix + 'AddT').onclick = () => {
    $('#' + prefix + 'Teachers').insertAdjacentHTML('beforeend', teacherRow(null));
  };
  $('#' + prefix + 'AddL').onclick = () => {
    $('#' + prefix + 'Lessons').insertAdjacentHTML('beforeend', lessonRow(null));
  };
}

/* 项目表单 */
function showProject(id) {
  const p = id ? D.projects.filter(x => x.id === id)[0] : null;
  openModal(`
    <h3>${p ? '编辑项目' : '新建项目'}</h3>
    <div class="grid2">
      <div class="field"><label>项目名称</label><input id="pName" value="${p ? esc(p.name) : ''}"></div>
      <div class="field"><label>分类</label><select id="pCat">${CATS.map(c => `<option ${p && p.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      <div class="field"><label>教学点</label><select id="pSite">${SITES.map(s => `<option ${p && p.site === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="field"><label>价格（元）</label><input id="pPrice" type="number" value="${p ? p.price : ''}"></div>
      <div class="field"><label>报名截止</label><input id="pDl" type="date" value="${p ? p.deadline : ''}"></div>
      <div class="field"><label>课时</label><input id="pHours" value="${p ? esc(p.hours) : '32 课时 · 16 周'}"></div>
      ${detailFields('p', p)}
    </div>
    <div class="acts"><button class="btn" data-close>取消</button><button class="btn primary" id="pSave">保存</button></div>
  `);
  bindDetailFields('p');
  $('#pSave').onclick = async () => {
    const name = $('#pName').value.trim();
    if (!name) { toast('请填写项目名称'); return; }
    const cover = $('#pCover').value || 'assets/opera.jpg';
    const payload = {
      name, cat: $('#pCat').value, site: $('#pSite').value,
      price: Number($('#pPrice').value || 0), deadline: $('#pDl').value || '2027-01-01',
      hours: $('#pHours').value,
      cover,
      brief: $('#pBrief').value.split('\n').map(s => s.trim()).filter(Boolean),
      teachers: collectTeachers(cover),
      lessons: collectLessons()
    };
    if (Api.isRemote()) {
      try {
        const r = await Api.call('adminProjectSave', { item: Object.assign(p ? { id: p.id } : {}, payload) });
        if (p) Object.assign(p, r); else D.projects.unshift(r);
        closeModal();
        render();
        toast(p ? '已保存到服务端' : '已新建项目（服务端）');
      } catch (e) { toast('保存失败：' + e.message); }
      return;
    }
    if (p) Object.assign(p, payload);
    else {
      D.projects.unshift(Object.assign({
        id: 'p' + (D.projects.length + 1), year: '2026',
        room: '济南历下校区 A305', minOpen: 15, pub: new Date().toISOString().slice(0, 10)
      }, payload));
    }
    closeModal();
    render();
    toast(p ? '已保存' : '已新建项目');
  };
}

/* 案例表单 */
function showCase(id) {
  const c = id ? (D.cases || []).filter(x => x.id === id)[0] : null;
  openModal(`
    <h3>${c ? '编辑案例' : '新建案例'}</h3>
    <div class="grid2">
      <div class="field"><label>案例名称</label><input id="csName" value="${c ? esc(c.name) : ''}" placeholder="例：齐鲁非遗写生营（2026 春季）"></div>
      <div class="field"><label>板块</label><select id="csCat">${CATS.map(x => `<option ${c && c.cat === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="field"><label>参培人数</label><input id="csPeople" type="number" value="${c ? c.people : ''}"></div>
      <div class="field"><label>价格（元）</label><input id="csPrice" type="number" value="${c ? c.price : ''}"></div>
      <div class="field"><label>原报名截止</label><input id="csDl" type="date" value="${c ? c.deadline : ''}"></div>
      <div class="field"><label>课时</label><input id="csHours" value="${c ? esc(c.hours) : '32 课时 · 16 周'}"></div>
      <div class="field" style="grid-column:1/-1"><label>培训地点</label><input id="csSite" value="${c ? esc(c.site) : '济南A · 历下校区 A305'}"></div>
      ${detailFields('cs', c)}
    </div>
    <div class="rejectbox" style="background:var(--fill);border-color:var(--line);color:var(--sub)">案例在学员端只读展示：显示「报名已截止」，报名按钮置灰，不接支付与订单。</div>
    <div class="acts"><button class="btn" data-close>取消</button><button class="btn primary" id="csSave">保存</button></div>
  `);
  bindDetailFields('cs');
  $('#csSave').onclick = async () => {
    const name = $('#csName').value.trim();
    const people = Number($('#csPeople').value || 0);
    if (!name) { toast('请填写案例名称'); return; }
    if (!people) { toast('请填写参培人数'); return; }
    const cover = $('#csCover').value || 'assets/opera.jpg';
    const payload = {
      name, cat: $('#csCat').value, people,
      price: Number($('#csPrice').value || 0),
      deadline: $('#csDl').value || '2026-06-30',
      hours: $('#csHours').value, site: $('#csSite').value,
      cover,
      brief: $('#csBrief').value.split('\n').map(s => s.trim()).filter(Boolean),
      teachers: collectTeachers(cover),
      lessons: collectLessons(),
      status: '已结束'
    };
    if (Api.isRemote()) {
      try {
        const r = await Api.call('adminCaseSave', { item: Object.assign(c ? { id: c.id } : {}, payload) });
        if (c) Object.assign(c, r); else { D.cases = D.cases || []; D.cases.unshift(r); }
        closeModal();
        render();
        toast(c ? '已保存到服务端' : '已新建案例（服务端）');
      } catch (e) { toast('保存失败：' + e.message); }
      return;
    }
    if (c) Object.assign(c, payload);
    else {
      D.cases = D.cases || [];
      D.cases.unshift(Object.assign({
        id: 'cs' + (D.cases.length + 1), minOpen: 10
      }, payload));
    }
    closeModal();
    render();
    toast(c ? '已保存' : '已新建案例');
  };
}

async function delCase(id) {
  const c = (D.cases || []).filter(x => x.id === id)[0];
  if (!c) return;
  const ok = await new Promise(resolve => {
    openModal(`<h3>删除案例</h3><p>确认删除「<b>${esc(c.name)}</b>」？学员端首页与案例列表会同步消失。</p>
      <div class="acts"><button class="btn" data-close>取消</button><button class="btn danger" id="doDelCase">确认删除</button></div>`);
    $('#doDelCase').onclick = () => { closeModal(); resolve(true); };
  });
  if (!ok) return;
  if (Api.isRemote()) {
    try {
      await Api.call('adminCaseDelete', { id });
      D.cases = D.cases.filter(x => x.id !== id);
      render();
      toast('已删除案例（服务端）');
    } catch (e) { toast('删除失败：' + e.message); }
    return;
  }
  D.cases = D.cases.filter(x => x.id !== id);
  render();
  toast('已删除案例');
}

/* 内容表单 */
function showContent(id) {
  const c = id ? D.contents.filter(x => x.id === id)[0] : null;
  openModal(`
    <h3>${c ? '编辑内容' : '新建内容'}</h3>
    <div class="grid2">
      <div class="field"><label>标题</label><input id="cTitle" value="${c ? esc(c.title) : ''}"></div>
      <div class="field"><label>栏目</label><input id="cCat" value="${c ? esc(c.cat) : '招生通知'}"></div>
      <div class="field"><label>类型</label><select id="cStatus"><option ${c && c.status === '公告' ? 'selected' : ''}>公告</option><option ${c && c.status === '新闻' ? 'selected' : ''}>新闻</option></select></div>
      <div class="field"><label>日期</label><input id="cDate" type="date" value="${c ? c.date : new Date().toISOString().slice(0, 10)}"></div>
    </div>
    <div class="field"><label>正文（每段一行，后台发布后小程序原生渲染）</label>
      <textarea id="cBody" style="min-height:200px">${c ? esc(c.body.join('\n')) : ''}</textarea>
    </div>
    <div class="acts"><button class="btn" data-close>取消</button><button class="btn primary" id="cSave">保存</button></div>
  `);
  $('#cSave').onclick = async () => {
    const title = $('#cTitle').value.trim();
    if (!title) { toast('请填写标题'); return; }
    const payload = {
      title, cat: $('#cCat').value || '招生通知', status: $('#cStatus').value,
      date: $('#cDate').value, body: $('#cBody').value.split('\n').filter(Boolean)
    };
    if (Api.isRemote()) {
      try {
        const r = await Api.call('adminContentSave', { item: Object.assign(c ? { id: c.id } : {}, payload) });
        if (c) Object.assign(c, r); else D.contents.unshift(r);
        closeModal();
        render();
        toast(c ? '已保存到服务端' : '已发布到服务端');
      } catch (e) { toast('保存失败：' + e.message); }
      return;
    }
    if (c) Object.assign(c, payload);
    else {
      D.contents.unshift(Object.assign({
        id: 'n' + (D.contents.length + 1), views: 0, list: true,
        news: payload.status === '新闻'
      }, payload));
    }
    closeModal();
    render();
    toast(c ? '已保存' : '已发布');
  };
}

/* ---------------- 启动：探测后端 → 登录门 → 读数据 → 渲染 ---------------- */
function bindSideLinks() {
  const out = document.querySelector('#logoutLink');
  const rst = document.querySelector('#resetLink');
  if (out) out.onclick = async () => {
    if (Api.isRemote()) await Api.logout(); else Auth.logout();
    toast('已退出登录');
    setTimeout(() => location.reload(), 700);
  };
  if (rst) rst.onclick = async () => {
    const msg = Api.isRemote()
      ? '把服务端演示数据重置回初始状态（订单 5 笔、项目 10 条），确定吗？'
      : '清空本机保存的演示数据并恢复初始数据，确定吗？';
    if (!confirm(msg)) return;
    if (Api.isRemote()) {
      try { await Api.call('adminReset', {}); toast('服务端数据已重置'); } catch (e) { toast('重置失败：' + e.message); }
    } else {
      Store.reset();
    }
    setTimeout(() => location.reload(), 900);
  };
}

/* 菜单按账号权限显示：没有的模块直接不出现，避免点进去看报错 */
const MODULE_PERM = { contents: '内容', cases: '内容', site: '内容', projects: '项目', orders: '订单', classes: '分班', roles: '权限', stats: '统计' };
function applyPerms() {
  // 离线演示模式按当前登录账号的权限显示；没登录信息时给全量，避免只剩「概览」
  const perms = (Api.perms && Api.perms.length) ? Api.perms : ALL_PERMS;
  document.querySelectorAll('#nav a').forEach(a => {
    const need = MODULE_PERM[a.dataset.m];
    a.style.display = (!need || perms.indexOf(need) > -1) ? '' : 'none';
  });
  const cur = document.querySelector('#nav a[data-m="' + S.m + '"]');
  if (cur && cur.style.display === 'none') S.m = 'overview';
  // 重置演示数据会清空全部订单，只有超级管理员看得到
  const rst = document.querySelector('#resetLink');
  if (rst) rst.style.display = (Api.role && Api.role !== '超级管理员') ? 'none' : '';
}

function paintWho() {
  const el = document.querySelector('#whoName');
  if (!el) return;
  const me = Api.isRemote()
    ? { name: Api.name || '管理员', role: Api.role || '' }
    : (Auth.me() || { name: '李康', role: '超级管理员' });
  el.textContent = me.name + (me.role ? ' · ' + me.role : '');
}

async function enterApp() {  const gate = document.querySelector('#gate');
  if (gate) gate.classList.remove('on');

  if (Api.isRemote()) {
    try {
      const snap = await Api.call('adminSnapshot', {});
      ['projects', 'orders', 'contents', 'cases', 'classes'].forEach(k => { if (Array.isArray(snap[k])) D[k] = snap[k]; });
      if (Array.isArray(snap.banners)) D.banners = snap.banners;
      if (snap.settings) D.settings = snap.settings;
      Api.at = snap.at || '';
    } catch (e) {
      if (e.code === 40102) {
        Api.tok = '';
        localStorage.removeItem(TOK_KEY);
        toast('登录已过期，请重新登录');
        bindGate();
        return;
      }
      Api.mode = 'local';
      toast('后端连接失败，已切回本机演示数据');
    }
  }

  if (Api.isRemote() && (!Api.perms || !Api.perms.length)) {
    try { const me = await Api.call('adminMe', {}); Api.perms = me.perms || []; Api.role = me.role || ''; Api.name = me.name || ''; } catch (e) {}
  }
  if (!Api.isRemote()) {
    const restored = Store.load();
    if (restored) setTimeout(() => toast('已恢复本机保存的数据'), 300);
    initLocalAccounts();
    const me = Auth.me();
    if (me) { Api.perms = me.perms || []; Api.role = me.role || ''; Api.name = me.name || ''; }
  }
  applyPerms();
  paintWho();

  paintStoreTip();
  render();
  bindSideLinks();
}

function bindGate() {
  const gate = document.querySelector('#gate');
  const pwd = document.querySelector('#gatePwd');
  const tipEl = document.querySelector('#gateTip');
  const submit = async () => {
    const user = (document.querySelector('#gateUser').value || '').trim() || 'admin';
    if (Api.isRemote()) {
      try {
        const d = await Api.login(user, pwd.value);
        tipEl.classList.remove('err');
        tipEl.textContent = '登录成功：' + d.name + '（' + d.role + '）';
        enterApp();
      } catch (e) {
        tipEl.classList.add('err');
        tipEl.textContent = e.code === 40101 ? '账号或口令不正确（服务端校验）' : '登录失败：' + e.message;
        pwd.value = '';
        pwd.focus();
      }
      return;
    }
    const r = Auth.login(user, pwd.value);
    if (r.ok) {
      Api.perms = r.perms; Api.role = r.role; Api.name = r.name;
      tipEl.classList.remove('err');
      tipEl.textContent = '登录成功：' + r.name + '（' + (r.role || '演示账号') + '）';
      enterApp();
    } else {
      tipEl.classList.add('err');
      tipEl.textContent = r.msg + '（演示口令统一 sdca2026）';
      pwd.value = '';
      pwd.focus();
    }
  };
  gate.classList.add('on');
  document.querySelector('#gateBtn').onclick = submit;
  pwd.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
  bindSideLinks();
  setTimeout(() => pwd.focus(), 50);
}

(async () => {
  const online = await Api.probe();
  if (online) {
    tipText();
    if (Api.restore()) enterApp(); else bindGate();
  } else if (Auth.ok()) {
    enterApp();
  } else {
    bindGate();
  }
})();

function tipText() {
  const tipEl = document.querySelector('#gateTip');
  if (tipEl) tipEl.textContent = '已连接后端，使用账号口令登录';
}
