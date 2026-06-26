/**
 * plan.js - 计划管理：日/周/月/学期/年/寒假/暑假计划
 */

const PlanManager = (() => {
  const PLAN_TYPES = {
    day: '日计划',
    week: '周计划',
    month: '月计划',
    semester: '学期计划',
    year: '年计划',
    break: '假期计划',
  };

  const BREAK_CATEGORIES = {
    travel: { name: '旅行出游', icon: 'bi-geo-alt', color: '#FF6B6B' },
    fitness: { name: '健身运动', icon: 'bi-heart-pulse', color: '#4ECDC4' },
    reading: { name: '看书学习', icon: 'bi-book', color: '#45B7D1' },
    movie: { name: '看电影', icon: 'bi-film', color: '#96CEB4' },
    custom: { name: '自定义', icon: 'bi-star', color: '#FFEAA7' },
  };

  function getAll() {
    return Storage.get('sp_plans') || [];
  }

  function save(plans) {
    Storage.set('sp_plans', plans);
  }

  function add(plan) {
    const plans = getAll();
    plan.id = plan.id || generateId('plan');
    plan.goals = plan.goals || [];
    plan.slots = plan.slots || []; // 时间段插槽（周计划用）
    plan.createdAt = plan.createdAt || new Date().toISOString();
    plans.push(plan);
    save(plans);
    return plan;
  }

  function update(id, changes) {
    const plans = getAll();
    const idx = plans.findIndex(p => p.id === id);
    if (idx === -1) return null;
    Object.assign(plans[idx], changes);
    save(plans);
    return plans[idx];
  }

  function remove(id) {
    const plans = getAll().filter(p => p.id !== id);
    save(plans);
  }

  function getById(id) {
    return getAll().find(p => p.id === id) || null;
  }

  // 获取指定类型的计划
  function getByType(type) {
    return getAll().filter(p => p.type === type);
  }

  // 获取当前有效的计划（根据日期范围）
  function getActivePlans(type) {
    const now = new Date();
    return getAll().filter(p => {
      if (type && p.type !== type) return false;
      if (p.endDate && new Date(p.endDate) < now) return false;
      if (p.startDate && new Date(p.startDate) > now) return false;
      return true;
    });
  }

  // 添加目标
  function addGoal(planId, goalText) {
    const plan = getById(planId);
    if (!plan) return null;
    const goal = {
      id: generateId('g'),
      text: goalText,
      done: false,
    };
    plan.goals.push(goal);
    save(getAll());
    return goal;
  }

  // 更新目标状态
  function toggleGoal(planId, goalId) {
    const plan = getById(planId);
    if (!plan) return null;
    const goal = plan.goals.find(g => g.id === goalId);
    if (!goal) return null;
    goal.done = !goal.done;
    save(getAll());
    return goal;
  }

  // 删除目标
  function removeGoal(planId, goalId) {
    const plan = getById(planId);
    if (!plan) return;
    plan.goals = plan.goals.filter(g => g.id !== goalId);
    save(getAll());
  }

  // 获取计划完成率
  function getProgress(planId) {
    const plan = getById(planId);
    if (!plan) return 0;
    if (plan.type === 'week' && plan.slots) {
      // 周计划：基于时间段完成率
      const total = plan.slots.reduce((sum, slot) => sum + (slot.tasks?.length || 0), 0);
      if (total === 0) return 0;
      const done = plan.slots.reduce((sum, slot) =>
        sum + (slot.tasks?.filter(t => t.done).length || 0), 0);
      return Math.round((done / total) * 100);
    }
    // 其他计划：基于目标完成率
    if (plan.goals.length === 0) return 0;
    const done = plan.goals.filter(g => g.done).length;
    return Math.round((done / plan.goals.length) * 100);
  }

  // 获取指定日期范围内的计划
  function getPlansByDateRange(startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    return getAll().filter(p => {
      if (!p.startDate) return false;
      const planStart = new Date(p.startDate);
      const planEnd = p.endDate ? new Date(p.endDate) : planStart;
      return planStart <= end && planEnd >= start;
    });
  }

  // 获取假期计划（按日期范围和假期名称）
  function getBreakPlans(breakName, startDate, endDate) {
    return getAll().filter(p => {
      if (p.type !== 'break') return false;
      if (p.breakName !== breakName) return false;
      if (startDate && p.endDate && new Date(p.endDate) < new Date(startDate)) return false;
      if (endDate && p.startDate && new Date(p.startDate) > new Date(endDate)) return false;
      return true;
    });
  }

  // ===== 周计划时间段管理 =====
  // 初始化周计划的时间段（按天分组）
  function initWeekSlots(planId, weekStart) {
    const plans = getAll();
    const plan = plans.find(p => p.id === planId);
    if (!plan || plan.type !== 'week') return plan;

    const slots = [];
    for (let i = 0; i < 7; i++) {
      const date = DateUtil.addDays(weekStart, i);
      slots.push({
        id: generateId('slot'),
        date: DateUtil.format(date, 'YYYY-MM-DD'),
        weekday: i,
        tasks: [],
      });
    }
    plan.slots = slots;
    plan.startDate = DateUtil.format(weekStart, 'YYYY-MM-DD');
    plan.endDate = DateUtil.format(DateUtil.addDays(weekStart, 6), 'YYYY-MM-DD');
    save(plans);
    return plan;
  }

  // 添加时间段任务
  function addSlotTask(planId, slotId, taskText, hour) {
    const plans = getAll();
    const plan = plans.find(p => p.id === planId);
    if (!plan || !plan.slots) return null;

    const slot = plan.slots.find(s => s.id === slotId);
    if (!slot) {
      console.error('Slot not found:', slotId, 'Available slots:', plan.slots.map(s => s.id));
      return null;
    }

    const task = {
      id: generateId('st'),
      text: taskText,
      done: false,
      hour: hour || 9,
      createdAt: new Date().toISOString(),
    };
    slot.tasks.push(task);
    save(plans);
    return task;
  }

  // 切换时间段任务状态
  function toggleSlotTask(planId, slotId, taskId) {
    const plan = getById(planId);
    if (!plan) return null;
    const slot = plan.slots.find(s => s.id === slotId);
    if (!slot) return null;
    const task = slot.tasks.find(t => t.id === taskId);
    if (!task) return null;
    task.done = !task.done;
    save(getAll());
    return task;
  }

  // 删除时间段任务
  function removeSlotTask(planId, slotId, taskId) {
    const plan = getById(planId);
    if (!plan) return;
    const slot = plan.slots.find(s => s.id === slotId);
    if (!slot) return;
    slot.tasks = slot.tasks.filter(t => t.id !== taskId);
    save(getAll());
  }

  // 获取某天的槽位
  function getSlotByDate(planId, dateStr) {
    const plan = getById(planId);
    if (!plan || !plan.slots) return null;
    return plan.slots.find(s => s.date === dateStr) || null;
  }

  return {
    PLAN_TYPES, BREAK_CATEGORIES,
    getAll, add, update, remove, getById,
    getByType, getActivePlans,
    addGoal, toggleGoal, removeGoal, getProgress,
    getPlansByDateRange, getBreakPlans,
    initWeekSlots, addSlotTask, toggleSlotTask, removeSlotTask, getSlotByDate,
  };
})();
