/**
 * schedule.js - 课程表管理、冲突检测、单双周
 */

const ScheduleManager = (() => {
  function getAll() {
    return Storage.get(Storage.KEYS.COURSES) || [];
  }

  function save(courses) {
    Storage.set(Storage.KEYS.COURSES, courses);
  }

  function add(course) {
    const courses = getAll();
    course.id = course.id || generateId('c');
    course.color = course.color || randomColor();
    courses.push(course);
    save(courses);
    return course;
  }

  function update(id, changes) {
    const courses = getAll();
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) return null;
    Object.assign(courses[idx], changes);
    save(courses);
    return courses[idx];
  }

  function remove(id) {
    const courses = getAll().filter(c => c.id !== id);
    save(courses);
  }

  function getById(id) {
    return getAll().find(c => c.id === id) || null;
  }

  // 冲突检测：返回与新课程时间重叠的课程列表
  function detectConflict(newCourse, excludeId = null) {
    const courses = getAll();
    return courses.filter(c => {
      if (c.id === excludeId) return false;
      if (c.weekday !== newCourse.weekday) return false;
      // 检查节次重叠
      if (c.startPeriod > newCourse.endPeriod || c.endPeriod < newCourse.startPeriod) return false;
      // 检查周次重叠
      const overlapWeeks = (c.weeks || []).filter(w => (newCourse.weeks || []).includes(w));
      return overlapWeeks.length > 0;
    });
  }

  // 获取某天的课程（根据当前周次）
  function getCoursesForDate(date, currentWeek = null) {
    const courses = getAll();
    const weekday = DateUtil.getWeekday(date);
    const week = currentWeek || getCurrentWeek();
    const isOddWeek = week % 2 === 1; // 单周

    return courses.filter(c => {
      if (c.weekday !== weekday) return false;
      // 检查周类型（单双周）
      if (c.weekType === 'odd' && !isOddWeek) return false;
      if (c.weekType === 'even' && isOddWeek) return false;
      // 检查具体周次
      if (!c.weeks || c.weeks.length === 0) return true;
      return c.weeks.includes(week);
    });
  }

  // 获取某周的课程
  function getCoursesForWeek(weekStart, currentWeek = null) {
  const result = {};
  for (let i = 0; i < 7; i++) {
    const date = DateUtil.addDays(weekStart, i);
    const key = DateUtil.format(date, 'YYYY-MM-DD');
    // 把 currentWeek 传进去
    result[key] = getCoursesForDate(date, currentWeek);
  }
  return result;
  }

  // 将日期字符串解析为本地时间零点（避免 UTC 偏移）
  function parseLocalDate(dateStr) {
    const parts = dateStr.split('-');
    return new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
  }

  // 获取日期状态：学期第几周 或 假期名称
  function getDateStatus(targetDate = null) {
    const config = getSemesterConfig();
    const timeline = config.timeline || [];
    const d = targetDate ? new Date(targetDate) : new Date();
    const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());

    for (const item of timeline) {
      const start = parseLocalDate(item.start);
      const end = parseLocalDate(item.end);
      if (date >= start && date <= end) {
        if (item.type === 'semester') {
          const diff = date - start;
          const days = Math.round(diff / (1000 * 60 * 60 * 24));
          const weekNum = Math.floor(days / 7) + 1;
          return { type: 'semester', name: item.name, weekNum: Math.max(1, weekNum), id: item.id };
        } else {
          return { type: 'break', name: item.name, id: item.id };
        }
      }
    }
    return { type: 'none', name: '未设置', weekNum: 1 };
  }

  // 获取当前周次（向后兼容）
  function getCurrentWeek(targetDate = null) {
    const status = getDateStatus(targetDate);
    return status.weekNum || 1;
  }

  // 获取学期配置（兼容旧格式）
  function getSemesterConfig() {
    const prefs = Storage.get(Storage.KEYS.PREFS);
    const sem = prefs.semester || {};

    // 如果是旧格式（有 startDate 但没有 timeline），转换为新格式
    if (sem.startDate && !sem.timeline) {
      const timeline = [
        { id: generateId('t'), type: 'semester', name: '当前学期', start: sem.startDate, end: '2026-07-05' },
      ];
      if (sem.winterBreak?.start && sem.winterBreak?.end) {
        timeline.push({ id: generateId('t'), type: 'break', name: '寒假', start: sem.winterBreak.start, end: sem.winterBreak.end });
      }
      if (sem.summerBreak?.start && sem.summerBreak?.end) {
        timeline.push({ id: generateId('t'), type: 'break', name: '暑假', start: sem.summerBreak.start, end: sem.summerBreak.end });
      }
      // 补充默认暑假
      if (!timeline.some(t => t.type === 'break' && t.name === '暑假')) {
        timeline.push({ id: generateId('t'), type: 'break', name: '暑假', start: '2026-07-06', end: '2026-08-31' });
      }
      return { timeline };
    }

    // 新格式但 timeline 为空，补充默认值
    if (!sem.timeline || sem.timeline.length === 0) {
      return {
        timeline: [
          { id: generateId('t'), type: 'semester', name: '2025-2026学年第二学期', start: '2026-03-02', end: '2026-07-05' },
          { id: generateId('t'), type: 'break', name: '暑假', start: '2026-07-06', end: '2026-08-31' },
        ],
      };
    }

    return sem;
  }

  // 保存学期配置
  function saveSemesterConfig(config) {
    Storage.update(Storage.KEYS.PREFS, p => {
      p.semester = config;
      return p;
    });
  }

  function randomColor() {
    const colors = ['#4CAF50', '#2196F3', '#FF9800', '#9C27B0', '#F44336', '#00BCD4', '#795548', '#607D8B'];
    return colors[Math.floor(Math.random() * colors.length)];
  }

  // 节次转时间字符串（支持开始/结束）
function periodToTime(period, type = "start") {
  const times = {
    1: { start: "08:00", end: "08:50" },
    2: { start: "09:00", end: "09:50" },
    3: { start: "10:10", end: "11:00" },
    4: { start: "11:10", end: "12:00" },
    5: { start: "14:30", end: "15:20" },
    6: { start: "15:30", end: "16:20" },
    7: { start: "16:30", end: "17:20" },
    8: { start: "17:30", end: "18:20" },
    9: { start: "19:00", end: "19:50" },
    10: { start: "20:00", end: "20:50" },
    11: { start: "21:00", end: "21:50" },
  };
  return times[period]?.[type] || "";
}

  return {
    getAll, add, update, remove, getById,
    detectConflict, getCoursesForDate, getCoursesForWeek,
    getDateStatus, getCurrentWeek, periodToTime,
    getSemesterConfig, saveSemesterConfig,
  };
})();
