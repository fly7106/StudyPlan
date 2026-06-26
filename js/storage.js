/**
 * storage.js - localStorage 封装
 * 分 key 存储，异常捕获，空数组/对象兜底
 */

const Storage = (() => {
  const KEYS = {
    TASKS: 'sp_tasks',
    COURSES: 'sp_courses',
    POMODORO: 'sp_pomodoro',
    POMODORO_CONFIG: 'sp_pomodoro_config',
    SKILLS: 'sp_skills',
    PREFS: 'sp_prefs',
    JOURNALS: 'sp_journals',
    PLANS: 'sp_plans',
  };

  const DEFAULTS = {
    [KEYS.TASKS]: [],
    [KEYS.COURSES]: [],
    [KEYS.POMODORO]: [],
    [KEYS.JOURNALS]: [],
    [KEYS.PLANS]: [],
    [KEYS.SKILLS]: [],
    [KEYS.PREFS]: {
      lastView: 'week',
      theme: 'system',
      lastFilter: { priority: 'all', category: 'all', status: 'all' },
      dataVersion: 1,
      semester: {
        timeline: [
          { id: 's1', type: 'semester', name: '2025-2026学年第二学期', start: '2026-03-02', end: '2026-07-05' },
          { id: 'b1', type: 'break', name: '暑假', start: '2026-07-06', end: '2026-08-31' },
        ],
      },
    },
  };

  function get(key) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return DEFAULTS[key] !== undefined ? JSON.parse(JSON.stringify(DEFAULTS[key])) : null;
      return JSON.parse(raw);
    } catch (e) {
      console.error(`Storage.get(${key}) 失败:`, e);
      return DEFAULTS[key] !== undefined ? JSON.parse(JSON.stringify(DEFAULTS[key])) : null;
    }
  }

  function set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      console.error(`Storage.set(${key}) 失败:`, e);
      if (e.name === 'QuotaExceededError') {
        Toast.show('存储空间已满，请清理旧数据', 'danger');
      }
      return false;
    }
  }

  function update(key, fn) {
    const current = get(key);
    const updated = fn(current);
    return set(key, updated);
  }

  function remove(key) {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      console.error(`Storage.remove(${key}) 失败:`, e);
    }
  }

  function clearAll() {
    Object.values(KEYS).forEach(key => remove(key));
  }

  // 导出所有数据为 JSON
  function exportAll() {
    const data = {};
    Object.entries(KEYS).forEach(([name, key]) => {
      data[name] = get(key);
    });
    data.exportedAt = new Date().toISOString();
    data.dataVersion = get(KEYS.PREFS).dataVersion || 1;
    return data;
  }

  // 导入数据，返回 { ok, message }
  function importAll(json) {
    try {
      const data = typeof json === 'string' ? JSON.parse(json) : json;
      if (!data.dataVersion) return { ok: false, message: '缺少版本号，文件格式不正确' };
      if (!Array.isArray(data.TASKS)) return { ok: false, message: '任务数据格式错误' };
      // 校验任务必需字段
      for (const t of data.TASKS) {
        if (!t.id || !t.title || !t.createdAt) {
          return { ok: false, message: `任务 "${t.title || '未知'}" 缺少必需字段` };
        }
      }
      // 校验课程
      if (data.COURSES) {
        for (const c of data.COURSES) {
          if (!c.id || !c.name) {
            return { ok: false, message: `课程 "${c.name || '未知'}" 缺少必需字段` };
          }
        }
      }
      // 写入
      Object.entries(KEYS).forEach(([name, key]) => {
        if (data[name] !== undefined) set(key, data[name]);
      });
      return { ok: true, message: '导入成功' };
    } catch (e) {
      return { ok: false, message: '文件解析失败: ' + e.message };
    }
  }

  // 清除 N 天前的已完成任务
  function clearOldTasks(days = 30) {
    update(KEYS.TASKS, tasks => {
      const cutoff = Date.now() - days * 86400000;
      return tasks.filter(t => {
        if (t.status === 'done' && t.completedAt) {
          return new Date(t.completedAt).getTime() > cutoff;
        }
        return true;
      });
    });
  }

  // 清除 N 天前的番茄钟记录
  function clearOldPomodoro(days = 90) {
    update(KEYS.POMODORO, records => {
      const cutoff = Date.now() - days * 86400000;
      return records.filter(r => new Date(r.startedAt).getTime() > cutoff);
    });
  }

  return {
    KEYS,
    get,
    set,
    update,
    remove,
    clearAll,
    exportAll,
    importAll,
    clearOldTasks,
    clearOldPomodoro,
  };
})();
