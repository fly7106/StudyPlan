/**
 * task.js - 任务 CRUD、子任务、重复任务展开、筛选排序
 */

const TaskManager = (() => {
  function getAll() {
    return Storage.get(Storage.KEYS.TASKS) || [];
  }

  function save(tasks) {
    Storage.set(Storage.KEYS.TASKS, tasks);
  }

  function add(task) {
    const tasks = getAll();
    task.id = task.id || generateId('t');
    task.createdAt = task.createdAt || new Date().toISOString();
    task.status = task.status || 'todo';
    task.subtaskIds = task.subtaskIds || [];
    task.parentId = task.parentId || null;
    task.actualMinutes = task.actualMinutes || 0;
    task.repeat = task.repeat || null;
    task.courseId = task.courseId || null;
    task.estimatedMinutes = task.estimatedMinutes || 0;
    task.note = task.note || '';
    task.completedAt = null;
    tasks.push(task);
    save(tasks);
    return task;
  }

  function update(id, changes) {
    const tasks = getAll();
    const idx = tasks.findIndex(t => t.id === id);
    if (idx === -1) return null;
    Object.assign(tasks[idx], changes);
    if (changes.status === 'done' && !tasks[idx].completedAt) {
      tasks[idx].completedAt = new Date().toISOString();
    }
    if (changes.status && changes.status !== 'done') {
      tasks[idx].completedAt = null;
    }
    save(tasks);
    return tasks[idx];
  }

  function remove(id) {
    let tasks = getAll();
    // 同时删除子任务
    const children = tasks.filter(t => t.parentId === id);
    children.forEach(c => remove(c.id));
    // 从父任务中移除引用
    tasks = getAll();
    tasks.forEach(t => {
      t.subtaskIds = t.subtaskIds.filter(sid => sid !== id);
    });
    tasks = tasks.filter(t => t.id !== id);
    save(tasks);
  }

  function getById(id) {
    return getAll().find(t => t.id === id) || null;
  }

  // 子任务
  function addSubtask(parentId, subtask) {
    const tasks = getAll();
    const parent = tasks.find(t => t.id === parentId);
    if (!parent) return null;
    subtask.id = subtask.id || generateId('st');
    subtask.parentId = parentId;
    subtask.status = 'todo';
    subtask.subtaskIds = [];
    subtask.createdAt = new Date().toISOString();
    subtask.completedAt = null;
    subtask.repeat = null;
    subtask.courseId = parent.courseId;
    tasks.push(subtask);
    parent.subtaskIds.push(subtask.id);
    save(tasks);
    return subtask;
  }

  function getSubtasks(parentId) {
    return getAll().filter(t => t.parentId === parentId);
  }

  // 计算父任务进度（子任务完成率）
  function getProgress(id) {
    const task = getById(id);
    if (!task || task.subtaskIds.length === 0) return task.status === 'done' ? 100 : 0;
    const subs = getSubtasks(id);
    if (subs.length === 0) return 0;
    const done = subs.filter(s => s.status === 'done').length;
    return Math.round((done / subs.length) * 100);
  }

  // 添加实际专注时长
  function addActualMinutes(id, minutes) {
    const tasks = getAll();
    const task = tasks.find(t => t.id === id);
    if (!task) return;
    task.actualMinutes = (task.actualMinutes || 0) + minutes;
    save(tasks);
  }

  // ===== 重复任务展开 =====
  // 获取某天的所有任务（含重复任务的实例）
  function getTasksForDate(date) {
    const tasks = getAll();
    const result = [];
    const dateStr = DateUtil.format(date, 'YYYY-MM-DD');

    tasks.forEach(task => {
      if (task.parentId) return; // 子任务不单独显示

      if (!task.repeat) {
        // 普通任务：看截止日期是否匹配
        if (task.dueDate && DateUtil.isSameDay(task.dueDate, date)) {
          result.push(task);
        }
        return;
      }

      // 重复任务：按规则展开
      if (matchRepeat(task, date)) {
        result.push({ ...task, _isRepeatInstance: true, _instanceDate: dateStr });
      }
    });

    return result;
  }

  function matchRepeat(task, date) {
    const d = new Date(date);
    const due = task.dueDate ? new Date(task.dueDate) : new Date(task.createdAt);
    if (d < due) return false; // 不在截止日期之前展开

    const repeat = task.repeat;
    if (!repeat) return false;

    switch (repeat.type) {
      case 'daily':
        return true;
      case 'weekly':
        return (repeat.days || []).includes(DateUtil.getWeekday(d));
      case 'monthly':
        return d.getDate() === (repeat.day || due.getDate());
      case 'weekday': {
        const wd = DateUtil.getWeekday(d);
        return wd >= 1 && wd <= 5;
      }
      default:
        return false;
    }
  }

  // 获取某周的任务
  function getTasksForWeek(weekStart) {
    const result = {};
    for (let i = 0; i < 7; i++) {
      const date = DateUtil.addDays(weekStart, i);
      const key = DateUtil.format(date, 'YYYY-MM-DD');
      result[key] = getTasksForDate(date);
    }
    return result;
  }

  // 获取某月的任务
  function getTasksForMonth(year, month) {
    const result = {};
    const daysInMonth = DateUtil.getDaysInMonth(new Date(year, month));
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      const key = DateUtil.format(date, 'YYYY-MM-DD');
      result[key] = getTasksForDate(date);
    }
    return result;
  }

  // ===== 筛选排序 =====
  function filter(tasks, { priority, category, status, search }) {
    return tasks.filter(t => {
      if (priority && priority !== 'all' && t.priority !== priority) return false;
      if (category && category !== 'all' && t.category !== category) return false;
      if (status && status !== 'all' && t.status !== status) return false;
      if (search) {
        const q = search.toLowerCase();
        if (!t.title.toLowerCase().includes(q) && !(t.note || '').toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }

  function sort(tasks, field = 'dueDate', asc = true) {
    return [...tasks].sort((a, b) => {
      let va = a[field], vb = b[field];
      if (field === 'priority') {
        const order = { high: 0, medium: 1, low: 2 };
        va = order[va] ?? 3; vb = order[vb] ?? 3;
      }
      if (va < vb) return asc ? -1 : 1;
      if (va > vb) return asc ? 1 : -1;
      return 0;
    });
  }

  // 自动检测逾期
  function checkOverdue() {
    const tasks = getAll();
    let changed = false;
    tasks.forEach(t => {
      if (t.status === 'todo' || t.status === 'doing') {
        if (t.dueDate && DateUtil.isPast(t.dueDate)) {
          t.status = 'overdue';
          changed = true;
        }
      }
    });
    if (changed) save(tasks);
  }

  // 批量操作
  function batchUpdate(ids, changes) {
    const tasks = getAll();
    ids.forEach(id => {
      const t = tasks.find(x => x.id === id);
      if (t) Object.assign(t, changes);
    });
    save(tasks);
  }

  function batchRemove(ids) {
    ids.forEach(id => remove(id));
  }

  return {
    getAll, add, update, remove, getById,
    addSubtask, getSubtasks, getProgress, addActualMinutes,
    getTasksForDate, getTasksForWeek, getTasksForMonth,
    filter, sort, checkOverdue, batchUpdate, batchRemove,
  };
})();
