/**
 * utils.js - 工具函数：toast、快捷键、日期处理、ID生成
 */

// ===== Toast 提示 =====
const Toast = (() => {
  let container = null;

  function ensureContainer() {
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container position-fixed top-0 end-0 p-3';
      container.style.zIndex = '9999';
      document.body.appendChild(container);
    }
  }

  function show(message, type = 'success', duration = 2500) {
    ensureContainer();
    const id = 'toast_' + Date.now();
    const iconMap = {
      success: 'bi-check-circle-fill',
      danger: 'bi-exclamation-triangle-fill',
      warning: 'bi-exclamation-circle-fill',
      info: 'bi-info-circle-fill',
    };
    const html = `
      <div id="${id}" class="toast align-items-center text-bg-${type} border-0 show" role="alert">
        <div class="d-flex">
          <div class="toast-body">
            <i class="bi ${iconMap[type] || iconMap.info} me-2"></i>${message}
          </div>
          <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
        </div>
      </div>
    `;
    container.insertAdjacentHTML('beforeend', html);
    const el = document.getElementById(id);
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 300);
    }, duration);
  }

  return { show };
})();

// ===== ID 生成 =====
function generateId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// ===== 日期工具 =====
const DateUtil = (() => {
  function format(date, pattern = 'YYYY-MM-DD') {
    const d = new Date(date);
    const Y = d.getFullYear();
    const M = String(d.getMonth() + 1).padStart(2, '0');
    const D = String(d.getDate()).padStart(2, '0');
    const h = String(d.getHours()).padStart(2, '0');
    const m = String(d.getMinutes()).padStart(2, '0');
    return pattern
      .replace('YYYY', Y)
      .replace('MM', M)
      .replace('DD', D)
      .replace('HH', h)
      .replace('mm', m);
  }

  function isToday(date) {
    const d = new Date(date);
    const now = new Date();
    return d.getFullYear() === now.getFullYear() &&
           d.getMonth() === now.getMonth() &&
           d.getDate() === now.getDate();
  }

  function isSameDay(a, b) {
    const da = new Date(a), db = new Date(b);
    return da.getFullYear() === db.getFullYear() &&
           da.getMonth() === db.getMonth() &&
           da.getDate() === db.getDate();
  }

  function addDays(date, n) {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
  }

  function getWeekStart(date) {
    const d = new Date(date);
    const day = d.getDay();
    const diff = day === 0 ? 6 : day - 1; // 周一为起始
    d.setDate(d.getDate() - diff);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function getWeekEnd(date) {
    const start = getWeekStart(date);
    return addDays(start, 6);
  }

  function getMonthStart(date) {
    const d = new Date(date);
    d.setDate(1);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function getMonthEnd(date) {
    const d = new Date(date);
    d.setMonth(d.getMonth() + 1, 0);
    d.setHours(23, 59, 59, 999);
    return d;
  }

  function getDaysInMonth(date) {
    const d = new Date(date);
    return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  }

  function getWeekday(date) {
    const day = new Date(date).getDay();
    return day === 0 ? 7 : day; // 1=周一 ... 7=周日
  }

  function daysBetween(a, b) {
    const ms = Math.abs(new Date(b) - new Date(a));
    return Math.floor(ms / 86400000);
  }

  function isPast(date) {
    return new Date(date) < new Date();
  }

  function isWeekend(date) {
    const day = new Date(date).getDay();
    return day === 0 || day === 6;
  }

  // 获取某月的周数组（用于月视图渲染）
  function getMonthWeeks(year, month) {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const weeks = [];
    let current = getWeekStart(firstDay);
    while (current <= lastDay || weeks.length < 6) {
      const week = [];
      for (let i = 0; i < 7; i++) {
        week.push(new Date(current));
        current = addDays(current, 1);
      }
      weeks.push(week);
      if (current > lastDay && week.some(d => d.getMonth() === month)) break;
    }
    return weeks;
  }

  return {
    format, isToday, isSameDay, addDays,
    getWeekStart, getWeekEnd, getMonthStart, getMonthEnd,
    getDaysInMonth, getWeekday, daysBetween, isPast, isWeekend,
    getMonthWeeks,
  };
})();

// ===== 快捷键管理 =====
const Shortcuts = (() => {
  const bindings = {};
  let enabled = true;

  function register(key, callback, description) {
    bindings[key] = { callback, description };
  }

  function init() {
    document.addEventListener('keydown', (e) => {
      // 输入框内不触发快捷键
      const tag = document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!enabled) return;

      const key = [];
      if (e.ctrlKey || e.metaKey) key.push('ctrl');
      if (e.shiftKey) key.push('shift');
      if (e.altKey) key.push('alt');
      key.push(e.key.toLowerCase());

      const combo = key.join('+');
      if (bindings[combo]) {
        e.preventDefault();
        bindings[combo].callback();
      }
    });
  }

  function getHelp() {
    return Object.entries(bindings).map(([key, { description }]) => ({
      key: key.replace('ctrl+', 'Ctrl+').replace('shift+', 'Shift+').replace('alt+', 'Alt+'),
      description,
    }));
  }

  function toggle(state) { enabled = state; }

  return { register, init, getHelp, toggle };
})();

// ===== DOM 工具 =====
function $(selector) { return document.querySelector(selector); }
function $$(selector) { return document.querySelectorAll(selector); }

function createElement(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === 'className') el.className = v;
    else if (k === 'innerHTML') el.innerHTML = v;
    else if (k === 'textContent') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v);
  });
  children.forEach(child => {
    if (typeof child === 'string') el.appendChild(document.createTextNode(child));
    else if (child) el.appendChild(child);
  });
  return el;
}

// ===== 优先级/分类/状态 映射 =====
const LABELS = {
  priority: { high: '高', medium: '中', low: '低' },
  category: { homework: '课程作业', exam: '考试复习', project: '项目开发', life: '生活事务', other: '其他' },
  status: { todo: '待办', doing: '进行中', paused: '暂停', done: '已完成', overdue: '已逾期' },
};

const PRIORITY_COLORS = { high: 'danger', medium: 'warning', low: 'info' };
const STATUS_COLORS = { todo: 'secondary', doing: 'primary', paused: 'warning', done: 'success', overdue: 'danger' };
const CATEGORY_ICONS = {
  homework: 'bi-book',
  exam: 'bi-pencil-square',
  project: 'bi-code-slash',
  life: 'bi-house',
  other: 'bi-three-dots',
};
