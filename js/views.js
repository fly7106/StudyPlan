/**
 * views.js - 四种视图渲染：日/周/月/年
 */

const Views = (() => {
  let currentDate = new Date();
  let currentView = 'week';

  function setView(view) { currentView = view; }
  function setDate(date) { currentDate = new Date(date); }
  function getDate() { return currentDate; }
  function getView() { return currentView; }

  function navigate(dir) {
    const d = currentDate;
    switch (currentView) {
      case 'day': currentDate = DateUtil.addDays(d, dir); break;
      case 'week': currentDate = DateUtil.addDays(d, dir * 7); break;
      case 'month': currentDate = new Date(d.getFullYear(), d.getMonth() + dir, 1); break;
      case 'year': currentDate = new Date(d.getFullYear() + dir, 0, 1); break;
    }
    render();
  }

  function goToday() {
    currentDate = new Date();
    render();
  }

  function render() {
    const container = $('#viewContent');
    if (!container) return;
    Stats.destroyAll();

    switch (currentView) {
      case 'day': renderDay(container); break;
      case 'week': renderWeek(container); break;
      case 'month': renderMonth(container); break;
      case 'year': renderYear(container); break;
      case 'weekPlan':
        if (App.getCurrentPlanId()) {
          renderWeekPlan(container, App.getCurrentPlanId());
        } else {
          container.innerHTML = '<p class="text-muted text-center py-5">请选择一个周计划</p>';
        }
        break;
      case 'planDetail':
        // 由 openPlanView 负责渲染，这里只更新标题
        break;
    }
    updateNavTitle();
  }

  // 共享：假期计划分类卡片渲染
  function renderBreakPlansShared(breakPlans, breakName) {
    const categories = PlanManager.BREAK_CATEGORIES;

    // 按类别分组
    const plansByCategory = {};
    breakPlans.forEach(plan => {
      const cat = plan.category || 'custom';
      if (!plansByCategory[cat]) plansByCategory[cat] = [];
      plansByCategory[cat].push(plan);
    });

    // 生成分类卡片
    const categoryCards = Object.entries(categories).map(([key, cat]) => {
      const plans = plansByCategory[key] || [];
      const totalGoals = plans.reduce((sum, p) => sum + p.goals.length, 0);
      const doneGoals = plans.reduce((sum, p) => sum + p.goals.filter(g => g.done).length, 0);
      const progress = totalGoals > 0 ? Math.round((doneGoals / totalGoals) * 100) : 0;

      return `
        <article class="break-category-card" onclick="App.openBreakCategory('${key}', '${breakName}')">
          <div class="break-category-header">
            <div class="break-category-icon" style="background:${cat.color}20;color:${cat.color}">
              <i class="bi ${cat.icon}"></i>
            </div>
            <div class="break-category-title">${cat.name}</div>
          </div>
          <div class="break-category-body">
            ${plans.length > 0 ? `
              <div class="break-category-count">${plans.length} 个计划 · ${doneGoals}/${totalGoals} 完成</div>
              <div class="progress" style="height:4px;">
                <div class="progress-bar" style="width:${progress}%;background:${cat.color}"></div>
              </div>
              <div class="break-category-preview mt-2">
                ${plans.slice(0, 3).map(p => `
                  <div class="break-category-item">${p.title}</div>
                `).join('')}
                ${plans.length > 3 ? `<div class="break-category-more">还有 ${plans.length - 3} 个...</div>` : ''}
              </div>
            ` : `
              <div class="break-category-empty">点击添加${cat.name}计划</div>
            `}
          </div>
        </article>
      `;
    }).join('');

    return `
      <div class="break-plans-section mb-4">
        <h5 class="mb-3"><i class="bi bi-compass me-2"></i>假期计划</h5>
        <div class="break-categories-grid">
          ${categoryCards}
        </div>
      </div>
    `;
  }

  function updateNavTitle() {
    const el = $('#viewTitle');
    if (!el) return;
    switch (currentView) {
      case 'day':
        el.textContent = DateUtil.format(currentDate, 'YYYY年MM月DD日') + ' ' + ['日','一','二','三','四','五','六'][new Date(currentDate).getDay()];
        break;
      case 'week': {
        const ws = DateUtil.getWeekStart(currentDate);
        const we = DateUtil.getWeekEnd(currentDate);
        el.textContent = `${DateUtil.format(ws, 'MM/DD')} - ${DateUtil.format(we, 'MM/DD')}`;
        break;
      }
      case 'month':
        el.textContent = `${currentDate.getFullYear()}年${currentDate.getMonth() + 1}月`;
        break;
      case 'year':
        el.textContent = `${currentDate.getFullYear()}年`;
        break;
      case 'planDetail':
        // 标题由 openPlanView 设置
        break;
    }
  }

  // ===== 日视图 =====
  function renderDay(container) {
    const tasks = TaskManager.getTasksForDate(currentDate);
    // 获取日期状态
    const dateStatus = ScheduleManager.getDateStatus(currentDate);
    const currentWeek = dateStatus.weekNum || 1;
    const hours = Array.from({ length: 17 }, (_, i) => i + 7);
    const hourHeight = 60;

    // 学期内：获取课程
    const courses = dateStatus.type === 'semester'
      ? ScheduleManager.getCoursesForDate(currentDate, currentWeek)
      : [];

    // 假期内：获取假期计划
    const breakPlans = dateStatus.type === 'break'
      ? PlanManager.getBreakPlans(dateStatus.name, DateUtil.format(currentDate, 'YYYY-MM-DD'), DateUtil.format(currentDate, 'YYYY-MM-DD'))
      : [];

    // 生成课程块（绝对定位）
    const courseBlocks = courses.map(c => {
      const startTime = ScheduleManager.periodToTime(c.startPeriod, 'start');
      const endTime = ScheduleManager.periodToTime(c.endPeriod, 'end');
      const startH = parseInt(startTime.split(':')[0]);
      const startM = parseInt(startTime.split(':')[1]);
      const endH = parseInt(endTime.split(':')[0]);
      const endM = parseInt(endTime.split(':')[1]);
      const topPx = (startH - 7) * hourHeight + (startM / 60) * hourHeight;
      const heightPx = (endH - startH) * hourHeight + ((endM - startM) / 60) * hourHeight - 2;
      return `
        <div class="course-block-day" style="position:absolute;top:${topPx}px;height:${heightPx}px;left:70px;right:8px;border-left:4px solid ${c.color};background:${c.color}12;border-radius:6px;padding:6px 10px;overflow:hidden;z-index:2;"
             onclick="event.stopPropagation(); App.editCourse('${c.id}')">
          <div class="course-name">${c.name}</div>
          <div class="small text-muted">${startTime}-${endTime} ${c.room || ''}</div>
        </div>
      `;
    }).join('');

    // 任务按小时分组
    const tasksByHour = {};
    tasks.forEach(t => {
      if (!t.dueDate) return;
      const h = new Date(t.dueDate).getHours();
      if (!tasksByHour[h]) tasksByHour[h] = [];
      tasksByHour[h].push(t);
    });

    // 根据日期状态生成标题
    let dayTitle = '';
    if (dateStatus.type === 'semester') {
      dayTitle = `第 ${currentWeek} 周 · ${DateUtil.format(currentDate, 'MM月DD日')}`;
    } else if (dateStatus.type === 'break') {
      dayTitle = `${dateStatus.name} · ${DateUtil.format(currentDate, 'MM月DD日')}`;
    } else {
      dayTitle = DateUtil.format(currentDate, 'MM月DD日');
    }

    // 假期模式：显示假期计划卡片
    if (dateStatus.type === 'break') {
      container.innerHTML = `
        <div class="day-view">
          <div class="d-flex justify-content-between align-items-center mb-3">
            <h5 class="mb-0"><i class="bi bi-sun me-2"></i>${dayTitle}</h5>
            <span class="badge bg-warning text-dark">假期中</span>
          </div>
          ${renderBreakPlansShared(breakPlans, dateStatus.name)}
          <div class="text-center py-5 text-muted">
            <i class="bi bi-emoji-smile fs-1 d-block mb-2"></i>
            <p>好好享受假期吧！</p>
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="day-view">
        <div class="d-flex justify-content-between align-items-center mb-2">
          <h5 class="mb-0"><i class="bi bi-calendar-day me-2"></i>${dayTitle}</h5>
          <span class="text-muted">${['周日','周一','周二','周三','周四','周五','周六'][currentDate.getDay()]}</span>
        </div>
        <div class="day-timeline" style="position:relative;">
          ${hours.map(h => `
            <div class="timeline-hour" data-hour="${h}" style="height:${hourHeight}px;display:flex;">
              <div class="timeline-label">${String(h).padStart(2, '0')}:00</div>
              <div class="timeline-content" style="flex:1;border-bottom:1px solid var(--border);padding:2px 8px;position:relative;">
                ${(tasksByHour[h] || []).map(t => renderTaskCard(t, 'compact')).join('')}
                <div class="timeline-add-btn" onclick="App.openTaskModal({dueDate: '${DateUtil.format(currentDate, 'YYYY-MM-DD')}T${String(h).padStart(2,'0')}:00:00'})">
                  <i class="bi bi-plus-lg"></i>
                </div>
              </div>
            </div>
          `).join('')}
          ${courseBlocks}
        </div>
        <div class="day-unassigned mt-3">
          <h6 class="text-muted"><i class="bi bi-inbox me-2"></i>未安排时间的任务</h6>
          ${tasks.filter(t => !t.dueDate || !hours.includes(new Date(t.dueDate).getHours())).map(t => renderTaskCard(t)).join('') || '<p class="text-muted small">无</p>'}
        </div>
      </div>
    `;
  }

  // ===== 周视图 =====
  function renderWeek(container) {
    const weekStart = DateUtil.getWeekStart(currentDate);
    const weekDays = Array.from({ length: 7 }, (_, i) => DateUtil.addDays(weekStart, i));
    const tasksByDay = TaskManager.getTasksForWeek(weekStart);
    // 获取日期状态
    const dateStatus = ScheduleManager.getDateStatus(weekStart);
    const viewWeek = dateStatus.weekNum || 1;
    const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

    // 时间轴：7:00 - 21:00
    const hours = Array.from({ length: 15 }, (_, i) => i + 7);
    const periodHeight = 40;

    // 学期内：获取课程
    const coursesByDay = dateStatus.type === 'semester'
      ? ScheduleManager.getCoursesForWeek(weekStart, viewWeek)
      : {};

    // 假期内：获取假期计划
    const breakPlans = dateStatus.type === 'break'
      ? PlanManager.getBreakPlans(dateStatus.name, DateUtil.format(weekStart, 'YYYY-MM-DD'), DateUtil.format(DateUtil.addDays(weekStart, 6), 'YYYY-MM-DD'))
      : [];

    // 为每天生成课程块 HTML
    function renderDayCourses(dayIndex) {
      const key = DateUtil.format(weekDays[dayIndex], 'YYYY-MM-DD');
      const dayCourses = coursesByDay[key] || [];
      return dayCourses.map(c => {
        const startTime = ScheduleManager.periodToTime(c.startPeriod, 'start');
        const endTime = ScheduleManager.periodToTime(c.endPeriod, 'end');
        const startH = parseInt(startTime.split(':')[0]);
        const startM = parseInt(startTime.split(':')[1]);
        const endH = parseInt(endTime.split(':')[0]);
        const endM = parseInt(endTime.split(':')[1]);
        const topPx = (startH - 7) * periodHeight + (startM / 60) * periodHeight;
        const heightPx = (endH - startH) * periodHeight + ((endM - startM) / 60) * periodHeight - 2;
        return `
          <div class="course-block-week" style="position:absolute;top:${topPx}px;height:${heightPx}px;left:2px;right:2px;border-left:3px solid ${c.color};background:${c.color}18;border-radius:4px;padding:3px 6px;overflow:hidden;z-index:2;cursor:pointer;"
               onclick="event.stopPropagation(); App.editCourse('${c.id}')"
               title="${c.name}&#10;${startTime}-${endTime}&#10;${c.room || ''}">
            <div class="small fw-bold" style="line-height:1.2;">${c.name}</div>
            <div style="font-size:0.65rem;color:var(--text-muted);line-height:1.2;">${c.room || ''}</div>
          </div>
        `;
      }).join('');
    }

    // 根据日期状态生成标题
    let titleHtml = '';
    if (dateStatus.type === 'semester') {
      // 动态计算学期周数
      const config = ScheduleManager.getSemesterConfig();
      const semesterItem = config.timeline.find(t => t.type === 'semester' && t.id === dateStatus.id);
      let totalWeeks = 16;
      if (semesterItem) {
        const semStart = new Date(semesterItem.start);
        const semEnd = new Date(semesterItem.end);
        totalWeeks = Math.ceil((semEnd - semStart) / (7 * 86400000));
      }

      titleHtml = `
        <div class="d-flex align-items-center gap-2">
          <h5 class="mb-0"><i class="bi bi-calendar-week me-2"></i>${dateStatus.name}</h5>
          <div class="dropdown">
            <button class="btn btn-outline-primary btn-sm dropdown-toggle" data-bs-toggle="dropdown">
              第 ${viewWeek} 周
            </button>
            <ul class="dropdown-menu" id="weekSelector">
              ${Array.from({length: totalWeeks}, (_, i) => i + 1).map(w => `
                <li><a class="dropdown-item ${w === viewWeek ? 'active' : ''}" href="#" onclick="App.switchWeek(${w}); return false;">第 ${w} 周</a></li>
              `).join('')}
            </ul>
          </div>
        </div>
      `;
    } else if (dateStatus.type === 'break') {
      titleHtml = `
        <div class="d-flex align-items-center gap-2">
          <h5 class="mb-0"><i class="bi bi-sun me-2"></i>${dateStatus.name}</h5>
          <span class="badge bg-warning text-dark">假期中</span>
        </div>
      `;
    } else {
      titleHtml = `<h5 class="mb-0"><i class="bi bi-calendar-week me-2"></i>未设置学期</h5>`;
    }

    // 假期模式：显示假期计划卡片
    if (dateStatus.type === 'break') {
      container.innerHTML = `
        <div class="week-view">
          <div class="d-flex justify-content-between align-items-center mb-3">
            ${titleHtml}
            <span class="text-muted">${DateUtil.format(weekStart, 'YYYY-MM-DD')} ~ ${DateUtil.format(DateUtil.addDays(weekStart, 6), 'YYYY-MM-DD')}</span>
          </div>
          ${renderBreakPlansShared(breakPlans, dateStatus.name)}
          <div class="text-center py-5 text-muted">
            <i class="bi bi-emoji-smile fs-1 d-block mb-2"></i>
            <p>好好享受假期吧！</p>
          </div>
        </div>
      `;
      return;
    }

    // 今日课程
    const todayCourses = ScheduleManager.getCoursesForDate(new Date());
    const todayCourseHtml = todayCourses.length > 0 ? `
      <div class="card mb-3">
        <div class="card-header d-flex align-items-center justify-content-between">
          <span><i class="bi bi-book me-2"></i>今日课程</span>
          <button class="btn btn-outline-primary btn-sm" onclick="App.showCourseList()"><i class="bi bi-gear me-1"></i>管理课程表</button>
        </div>
        <div class="card-body" style="padding:0.5rem 1rem;">
          <div class="d-flex flex-wrap gap-2">
            ${todayCourses.map(c => `
              <div class="d-flex align-items-center gap-2 py-1 px-2" style="border-left:3px solid ${c.color};background:${c.color}10;border-radius:4px;font-size:0.85rem;">
                <div>
                  <span class="fw-bold">${c.name}</span>
                  <span class="text-muted ms-2" style="font-size:0.75rem;">${ScheduleManager.periodToTime(c.startPeriod)}-${ScheduleManager.periodToTime(c.endPeriod + 1)} ${c.room || ''}</span>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    ` : `
      <div class="card mb-3">
        <div class="card-header d-flex align-items-center justify-content-between">
          <span><i class="bi bi-book me-2"></i>今日课程</span>
          <button class="btn btn-outline-primary btn-sm" onclick="App.showCourseList()"><i class="bi bi-gear me-1"></i>管理课程表</button>
        </div>
        <div class="card-body text-center text-muted py-3">今天没有课</div>
      </div>
    `;

    container.innerHTML = `
      <div class="week-view">
        ${todayCourseHtml}
        <div class="d-flex justify-content-between align-items-center mb-2">
          ${titleHtml}
          <span class="text-muted">${DateUtil.format(weekStart, 'YYYY-MM-DD')} ~ ${DateUtil.format(DateUtil.addDays(weekStart, 6), 'YYYY-MM-DD')}</span>
        </div>
        <div class="week-grid-timeline">
          <div class="week-header">
            <div class="week-time-gutter"></div>
            ${weekDays.map((d, i) => `
              <div class="week-day-header ${DateUtil.isToday(d) ? 'today' : ''} ${DateUtil.isWeekend(d) ? 'weekend' : ''}">
                <div class="day-name">${weekdays[i]}</div>
                <div class="day-date">${DateUtil.format(d, 'MM/DD')}</div>
              </div>
            `).join('')}
          </div>
          <div class="week-body-timeline" style="display:flex;">
            <div class="week-time-col" style="width:60px;min-width:60px;">
              ${hours.map(h => `
                <div style="height:${periodHeight}px;display:flex;align-items:center;justify-content:flex-end;padding-right:8px;">
                  <span class="week-time-label">${String(h).padStart(2, '0')}:00</span>
                </div>
              `).join('')}
            </div>
            ${weekDays.map((d, di) => {
              const key = DateUtil.format(d, 'YYYY-MM-DD');
              return `
                <div class="week-day-col-timeline ${DateUtil.isToday(d) ? 'today' : ''} ${DateUtil.isWeekend(d) ? 'weekend' : ''}" style="flex:1;position:relative;border-left:1px solid var(--border);">
                  ${hours.map(h => `
                    <div style="height:${periodHeight}px;border-bottom:1px solid var(--border);box-sizing:border-box;"></div>
                  `).join('')}
                  ${renderDayCourses(di)}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  // ===== 月视图 =====
  function renderMonth(container) {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const weeks = DateUtil.getMonthWeeks(year, month);
    const tasksByDay = TaskManager.getTasksForMonth(year, month);
    const weekdays = ['一', '二', '三', '四', '五', '六', '日'];

    container.innerHTML = `
      <div class="month-view">
        <div class="month-grid">
          <div class="month-header">
            ${weekdays.map(d => `<div class="month-weekday">${d}</div>`).join('')}
          </div>
          ${weeks.map(week => `
            <div class="month-week">
              ${week.map(d => {
                const key = DateUtil.format(d, 'YYYY-MM-DD');
                const inMonth = d.getMonth() === month;
                const dayTasks = tasksByDay[key] || [];
                const hasDdl = dayTasks.some(t => t.category === 'homework' || t.category === 'exam');
                return `
                  <div class="month-day ${inMonth ? '' : 'other-month'} ${DateUtil.isToday(d) ? 'today' : ''} ${DateUtil.isWeekend(d) ? 'weekend' : ''}"
                       onclick="Views.handleDayClick('${key}')">
                    <div class="month-day-num">${d.getDate()}</div>
                    <div class="month-tasks">
                      ${dayTasks.slice(0, 3).map(t => `
                        <div class="month-task-dot priority-${t.priority}" title="${t.title}">
                          ${t.title.length > 6 ? t.title.slice(0, 6) + '..' : t.title}
                        </div>
                      `).join('')}
                      ${dayTasks.length > 3 ? `<div class="month-more">+${dayTasks.length - 3}</div>` : ''}
                    </div>
                    ${hasDdl ? '<div class="ddl-indicator"><i class="bi bi-fire"></i></div>' : ''}
                  </div>
                `;
              }).join('')}
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // ===== 年视图 =====
  function renderYear(container) {
    const year = currentDate.getFullYear();
    const monthNames = ['一月','二月','三月','四月','五月','六月','七月','八月','九月','十月','十一月','十二月'];

    container.innerHTML = `
      <div class="year-view">
        <div class="year-grid">
          ${Array.from({ length: 12 }, (_, mi) => {
            const daysInMonth = DateUtil.getDaysInMonth(new Date(year, mi));
            const firstDay = DateUtil.getWeekday(new Date(year, mi, 1));
            const tasksByDay = TaskManager.getTasksForMonth(year, mi);

            // 统计
            const monthTasks = Object.values(tasksByDay).flat();
            const doneCount = monthTasks.filter(t => t.status === 'done').length;
            const ddlCount = monthTasks.filter(t => {
              if (!t.dueDate) return false;
              const d = new Date(t.dueDate);
              return d.getDate() >= daysInMonth - 3 && (t.category === 'exam' || t.category === 'homework');
            }).length;

            return `
              <div class="year-month-card ${mi === new Date().getMonth() && year === new Date().getFullYear() ? 'current-month' : ''}"
                   onclick="Views.jumpToMonth(${mi})">
                <div class="year-month-title">${monthNames[mi]}</div>
                <div class="year-month-stats">
                  <span class="text-success">${doneCount}完成</span>
                  ${ddlCount > 0 ? `<span class="text-danger">${ddlCount}DDL</span>` : ''}
                </div>
                <div class="year-mini-cal">
                  ${Array.from({ length: firstDay - 1 }, () => '<div class="mini-day empty"></div>').join('')}
                  ${Array.from({ length: daysInMonth }, (_, di) => {
                    const d = new Date(year, mi, di + 1);
                    const key = DateUtil.format(d, 'YYYY-MM-DD');
                    const dayTasks = tasksByDay[key] || [];
                    const hasTask = dayTasks.length > 0;
                    return `<div class="mini-day ${DateUtil.isToday(d) ? 'today' : ''} ${hasTask ? 'has-task' : ''}">${di + 1}</div>`;
                  }).join('')}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function jumpToMonth(month) {
    currentDate = new Date(currentDate.getFullYear(), month, 1);
    currentView = 'month';
    render();
    // 更新侧边栏视图按钮状态
    $$('.view-btn').forEach(b => b.classList.remove('active'));
    const btn = $(`.view-btn[data-view="month"]`);
    if (btn) btn.classList.add('active');
    Storage.update(Storage.KEYS.PREFS, p => { p.lastView = 'month'; return p; });
  }

  function handleDayClick(dateStr) {
    currentDate = new Date(dateStr);
    currentView = 'day';
    render();
    $$('.view-btn').forEach(b => b.classList.remove('active'));
    const btn = $(`.view-btn[data-view="day"]`);
    if (btn) btn.classList.add('active');
    Storage.update(Storage.KEYS.PREFS, p => { p.lastView = 'day'; return p; });
  }

  // ===== 任务卡片渲染 =====
  function renderTaskCard(task, mode = 'normal') {
    const priorityClass = `priority-${task.priority}`;
    const statusIcon = {
      todo: 'bi-circle',
      doing: 'bi-play-circle',
      paused: 'bi-pause-circle',
      done: 'bi-check-circle-fill',
      overdue: 'bi-exclamation-circle-fill',
    }[task.status] || 'bi-circle';

    const statusColor = STATUS_COLORS[task.status] || 'secondary';
    const progress = TaskManager.getProgress(task.id);
    const isOverdue = task.status === 'overdue';
    const isDone = task.status === 'done';

    if (mode === 'mini') {
      return `
        <div class="task-mini ${priorityClass} ${isDone ? 'task-done' : ''} ${isOverdue ? 'task-overdue' : ''}"
             onclick="event.stopPropagation(); App.openTaskDetail('${task.id}')">
          <i class="bi ${statusIcon} text-${statusColor} me-1"></i>
          <span class="task-mini-title">${task.title}</span>
        </div>
      `;
    }

    if (mode === 'compact') {
      const priorityColors = { high: '#e63946', medium: '#f77f00', low: '#4cc9f0' };
      const course = task.courseId ? ScheduleManager.getById(task.courseId) : null;
      const hasSubtasks = task.subtaskIds && task.subtaskIds.length > 0;
      return `
        <div class="task-compact ${priorityClass} ${isDone ? 'task-done' : ''} ${isOverdue ? 'task-overdue' : ''}"
             style="border-left:3px solid ${priorityColors[task.priority] || '#999'};${isOverdue ? 'background:#fff5f5;' : ''}"
             onclick="App.showTaskDetailInline('${task.id}')">
          <div class="d-flex align-items-center gap-2">
            <button class="btn btn-sm p-0 task-status-btn" onclick="event.stopPropagation(); App.toggleTaskStatus('${task.id}')" title="切换状态">
              <i class="bi ${statusIcon} text-${statusColor}" style="font-size:1.1rem"></i>
            </button>
            <div class="flex-grow-1">
              <span class="${isDone ? 'text-decoration-line-through text-muted' : ''}">${task.title}</span>
              ${course ? `<span class="ms-2" style="font-size:0.7rem;padding:1px 6px;border-radius:10px;background:${course.color}20;color:${course.color};">${course.name}</span>` : ''}
            </div>
            ${task.dueDate ? `<span class="small ${isOverdue ? 'text-danger fw-bold' : 'text-muted'}" style="white-space:nowrap;"><i class="bi bi-clock me-1"></i>${DateUtil.format(task.dueDate, 'MM/DD')}</span>` : ''}
          </div>
          ${hasSubtasks ? `
            <div class="d-flex align-items-center gap-2 mt-1" style="margin-left:30px;">
              <div class="progress flex-grow-1" style="height:3px;">
                <div class="progress-bar bg-success" style="width:${progress}%"></div>
              </div>
              <span class="small text-muted">${progress}%</span>
            </div>
          ` : ''}
        </div>
      `;
    }

    return `
      <article class="task-card card mb-2 ${priorityClass} ${isDone ? 'task-done' : ''} ${isOverdue ? 'task-overdue' : ''}"
           onclick="App.openTaskDetail('${task.id}')">
        <div class="card-body p-2">
          <div class="d-flex align-items-start">
            <button class="btn btn-sm p-0 me-2 task-status-btn" onclick="event.stopPropagation(); App.toggleTaskStatus('${task.id}')">
              <i class="bi ${statusIcon} text-${statusColor}" style="font-size:1.2rem"></i>
            </button>
            <div class="flex-grow-1">
              <div class="task-title ${isDone ? 'text-decoration-line-through text-muted' : ''}">${task.title}</div>
              <div class="task-meta">
                ${task.dueDate ? `<span class="badge bg-${isOverdue ? 'danger' : 'secondary'} me-1"><i class="bi bi-clock me-1"></i>${DateUtil.format(task.dueDate, 'MM/DD HH:mm')}</span>` : ''}
                <span class="badge bg-${PRIORITY_COLORS[task.priority]} me-1">${LABELS.priority[task.priority]}</span>
                <span class="badge bg-${STATUS_COLORS[task.status]}">${LABELS.status[task.status]}</span>
                ${task.courseId ? `<span class="badge bg-info ms-1">${(ScheduleManager.getById(task.courseId) || {}).name || ''}</span>` : ''}
              </div>
              ${task.subtaskIds.length > 0 ? `
                <div class="progress mt-1" style="height: 4px;">
                  <div class="progress-bar bg-success" style="width: ${progress}%"></div>
                </div>
                <div class="small text-muted">${progress}% 完成</div>
              ` : ''}
            </div>
          </div>
        </div>
      </article>
    `;
  }

  // ===== 周计划视图 =====
  function renderWeekPlan(container, planId) {
    const plan = PlanManager.getById(planId);
    if (!plan) {
      container.innerHTML = '<p class="text-muted text-center py-5">计划不存在</p>';
      return;
    }

    const weekStart = DateUtil.getWeekStart(new Date(plan.startDate || new Date()));
    const weekDays = Array.from({ length: 7 }, (_, i) => DateUtil.addDays(weekStart, i));
    const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const periodHeight = 60; // 每小时高度
    const hours = Array.from({ length: 14 }, (_, i) => i + 7); // 7:00 - 20:00

    // 如果没有 slots，初始化
    if (!plan.slots || plan.slots.length === 0) {
      PlanManager.initWeekSlots(planId, weekStart);
    }

    const progress = PlanManager.getProgress(planId);
    const totalTasks = plan.slots?.reduce((sum, s) => sum + (s.tasks?.length || 0), 0) || 0;
    const doneTasks = plan.slots?.reduce((sum, s) => sum + (s.tasks?.filter(t => t.done).length || 0), 0) || 0;

    container.innerHTML = `
      ${typeof App !== 'undefined' ? App.getPlanToolbarHTML(planId) : ''}
      <div class="week-plan-view">
        <div class="week-plan-header mb-3">
          <div class="d-flex justify-content-between align-items-center">
            <h5 class="mb-0">
              <i class="bi bi-calendar-week me-2"></i>${plan.title}
            </h5>
            <div class="d-flex align-items-center gap-3">
              <span class="text-muted">${plan.startDate || ''} ~ ${plan.endDate || ''}</span>
              <span class="badge bg-success">${doneTasks}/${totalTasks} 完成</span>
            </div>
          </div>
          <div class="progress mt-2" style="height: 8px;">
            <div class="progress-bar bg-success" style="width: ${progress}%"></div>
          </div>
        </div>

        <div class="week-plan-timeline">
          <div class="week-plan-header-row">
            <div class="week-plan-time-gutter"></div>
            ${weekDays.map((d, i) => `
              <div class="week-plan-day-header ${DateUtil.isToday(d) ? 'today' : ''} ${DateUtil.isWeekend(d) ? 'weekend' : ''}">
                <div class="day-name">${weekdays[i]}</div>
                <div class="day-date">${DateUtil.format(d, 'MM/DD')}</div>
              </div>
            `).join('')}
          </div>
          <div class="week-plan-body">
            <div class="week-plan-time-col">
              ${hours.map(h => `
                <div class="week-plan-time-slot" style="height:${periodHeight}px;">
                  <span class="week-plan-time-label">${String(h).padStart(2, '0')}:00</span>
                </div>
              `).join('')}
            </div>
            ${weekDays.map((d, di) => {
              const dateStr = DateUtil.format(d, 'YYYY-MM-DD');
              const slot = plan.slots?.find(s => s.date === dateStr);
              const slotId = slot?.id || '';
              const tasks = slot?.tasks || [];
              const doneCount = tasks.filter(t => t.done).length;
              const totalCount = tasks.length;
              const allDone = totalCount > 0 && doneCount === totalCount;

              return `
                <div class="week-plan-day-col ${DateUtil.isToday(d) ? 'today' : ''} ${DateUtil.isWeekend(d) ? 'weekend' : ''} ${allDone ? 'completed' : ''}"
                     data-date="${dateStr}" data-slot-id="${slotId}">
                  ${hours.map(h => {
                    // 找到这个小时的任务
                    const hourTasks = tasks.filter(t => {
                      const taskHour = t.hour || 9; // 默认 9 点
                      return taskHour === h;
                    });
                    return `
                      <div class="week-plan-hour-slot" style="height:${periodHeight}px;border-bottom:1px solid var(--border);position:relative;">
                        ${hourTasks.map(t => `
                          <div class="week-plan-task-positioned ${t.done ? 'done' : ''}">
                            <button class="btn btn-sm p-0 me-1" onclick="App.toggleWeekPlanTask('${planId}', '${slotId}', '${t.id}')">
                              <i class="bi ${t.done ? 'bi-check-circle-fill text-success' : 'bi-circle'}"></i>
                            </button>
                            <span class="task-text ${t.done ? 'text-decoration-line-through text-muted' : ''}">${t.text}</span>
                            <div class="task-actions">
                              <button class="btn btn-sm p-0 text-danger" onclick="App.removeWeekPlanTask('${planId}', '${slotId}', '${t.id}')">
                                <i class="bi bi-x"></i>
                              </button>
                            </div>
                          </div>
                        `).join('')}
                        <button class="week-plan-hour-add-btn" onclick="App.addWeekPlanTask('${planId}', '${slotId}', ${h})">
                          <i class="bi bi-plus"></i>
                        </button>
                      </div>
                    `;
                  }).join('')}
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    // 保存当前编辑的计划 ID
    App.setCurrentPlanId(planId);
  }

  // ===== 日计划视图 =====
  function renderDayPlan(container, planId) {
    const plan = PlanManager.getById(planId);
    if (!plan) {
      container.innerHTML = '<p class="text-muted text-center py-5">计划不存在</p>';
      return;
    }

    const hours = Array.from({ length: 16 }, (_, i) => i + 7); // 7:00 - 22:00
    const periodHeight = 60;
    const dateStr = plan.startDate || DateUtil.format(new Date(), 'YYYY-MM-DD');

    const progress = PlanManager.getProgress(planId);
    const totalTasks = plan.slots?.reduce((sum, s) => sum + (s.tasks?.length || 0), 0) || 0;
    const doneTasks = plan.slots?.reduce((sum, s) => sum + (s.tasks?.filter(t => t.done).length || 0), 0) || 0;

    container.innerHTML = `
      ${typeof App !== 'undefined' ? App.getPlanToolbarHTML(planId) : ''}
      <div class="day-plan-view">
        <div class="plan-view-header mb-3">
          <div class="d-flex justify-content-between align-items-center">
            <h5 class="mb-0">
              <i class="bi bi-calendar-day me-2"></i>${plan.title}
            </h5>
            <div class="d-flex align-items-center gap-3">
              <span class="text-muted">${dateStr}</span>
              <span class="badge bg-success">${doneTasks}/${totalTasks} 完成</span>
            </div>
          </div>
          <div class="progress mt-2" style="height: 8px;">
            <div class="progress-bar bg-success" style="width: ${progress}%"></div>
          </div>
        </div>

        <div class="day-plan-timeline">
          ${hours.map(h => {
            const slot = plan.slots?.find(s => s.hour === h) || { tasks: [] };
            const tasks = slot.tasks || [];
            const doneCount = tasks.filter(t => t.done).length;
            const allDone = tasks.length > 0 && doneCount === tasks.length;

            return `
              <div class="day-plan-hour ${allDone ? 'completed' : ''}">
                <div class="day-plan-hour-label">${String(h).padStart(2, '0')}:00</div>
                <div class="day-plan-hour-content">
                  ${tasks.map(t => `
                    <div class="day-plan-task ${t.done ? 'done' : ''}">
                      <button class="btn btn-sm p-0 me-1" onclick="App.toggleDayPlanTask('${planId}', ${h}, '${t.id}')">
                        <i class="bi ${t.done ? 'bi-check-circle-fill text-success' : 'bi-circle'}"></i>
                      </button>
                      <span class="${t.done ? 'text-decoration-line-through text-muted' : ''}">${t.text}</span>
                      <button class="btn btn-sm p-0 ms-auto text-danger" onclick="App.removeDayPlanTask('${planId}', ${h}, '${t.id}')">
                        <i class="bi bi-x"></i>
                      </button>
                    </div>
                  `).join('')}
                  <button class="day-plan-add-btn" onclick="App.addDayPlanTask('${planId}', ${h})">
                    <i class="bi bi-plus"></i>
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    App.setCurrentPlanId(planId);
  }

  // ===== 月计划视图 =====
  function renderMonthPlan(container, planId) {
    const plan = PlanManager.getById(planId);
    if (!plan) {
      container.innerHTML = '<p class="text-muted text-center py-5">计划不存在</p>';
      return;
    }

    const planDate = new Date(plan.startDate || new Date());
    const year = planDate.getFullYear();
    const month = planDate.getMonth();
    const weeks = DateUtil.getMonthWeeks(year, month);
    const weekdays = ['一', '二', '三', '四', '五', '六', '日'];

    const progress = PlanManager.getProgress(planId);
    const totalTasks = plan.slots?.reduce((sum, s) => sum + (s.tasks?.length || 0), 0) || 0;
    const doneTasks = plan.slots?.reduce((sum, s) => sum + (s.tasks?.filter(t => t.done).length || 0), 0) || 0;

    container.innerHTML = `
      ${typeof App !== 'undefined' ? App.getPlanToolbarHTML(planId) : ''}
      <div class="month-plan-view">
        <div class="plan-view-header mb-3">
          <div class="d-flex justify-content-between align-items-center">
            <h5 class="mb-0">
              <i class="bi bi-calendar-month me-2"></i>${plan.title}
            </h5>
            <div class="d-flex align-items-center gap-3">
              <span class="text-muted">${year}年${month + 1}月</span>
              <span class="badge bg-success">${doneTasks}/${totalTasks} 完成</span>
            </div>
          </div>
          <div class="progress mt-2" style="height: 8px;">
            <div class="progress-bar bg-success" style="width: ${progress}%"></div>
          </div>
        </div>

        <div class="month-plan-grid">
          <div class="month-plan-header">
            ${weekdays.map(d => `<div class="month-plan-weekday">${d}</div>`).join('')}
          </div>
          ${weeks.map(week => `
            <div class="month-plan-week">
              ${week.map(d => {
                const dateStr = DateUtil.format(d, 'YYYY-MM-DD');
                const inMonth = d.getMonth() === month;
                const slot = plan.slots?.find(s => s.date === dateStr) || { tasks: [] };
                const tasks = slot.tasks || [];
                const doneCount = tasks.filter(t => t.done).length;

                return `
                  <div class="month-plan-day ${inMonth ? '' : 'other-month'} ${DateUtil.isToday(d) ? 'today' : ''}"
                       onclick="App.addMonthPlanTask('${planId}', '${dateStr}')">
                    <div class="month-plan-day-num">${d.getDate()}</div>
                    <div class="month-plan-day-tasks">
                      ${tasks.slice(0, 3).map(t => `
                        <div class="month-plan-task ${t.done ? 'done' : ''}" onclick="event.stopPropagation(); App.toggleMonthPlanTask('${planId}', '${dateStr}', '${t.id}')">
                          <i class="bi ${t.done ? 'bi-check-circle-fill text-success' : 'bi-circle'}" style="font-size:0.6rem;"></i>
                          <span>${t.text.length > 8 ? t.text.slice(0, 8) + '..' : t.text}</span>
                        </div>
                      `).join('')}
                      ${tasks.length > 3 ? `<div class="month-plan-more">+${tasks.length - 3}</div>` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `).join('')}
        </div>
      </div>
    `;

    App.setCurrentPlanId(planId);
  }

  // ===== 看板计划视图 =====
  function renderKanbanPlan(container, planId) {
    const plan = PlanManager.getById(planId);
    if (!plan) {
      container.innerHTML = '<p class="text-muted text-center py-5">计划不存在</p>';
      return;
    }

    const goals = plan.goals || [];
    const todo = goals.filter(t => !t.status || t.status === 'todo');
    const doing = goals.filter(t => t.status === 'doing');
    const done = goals.filter(t => t.status === 'done');

    const progress = goals.length > 0 ? Math.round((done.length / goals.length) * 100) : 0;

    container.innerHTML = `
      ${typeof App !== 'undefined' ? App.getPlanToolbarHTML(planId) : ''}
      <div class="kanban-plan-view">
        <div class="plan-view-header mb-3">
          <div class="d-flex justify-content-between align-items-center">
            <h5 class="mb-0">
              <i class="bi bi-kanban me-2"></i>${plan.title}
            </h5>
            <div class="d-flex align-items-center gap-3">
              <span class="text-muted">${PlanManager.PLAN_TYPES[plan.type] || plan.type}</span>
              <span class="badge bg-success">${done.length}/${goals.length} 完成</span>
            </div>
          </div>
          <div class="progress mt-2" style="height: 8px;">
            <div class="progress-bar bg-success" style="width: ${progress}%"></div>
          </div>
        </div>

        <div class="kanban-board">
          <div class="kanban-column" data-status="todo">
            <div class="kanban-column-header">
              <span class="kanban-column-title">待办</span>
              <span class="kanban-column-count">${todo.length}</span>
            </div>
            <div class="kanban-column-body">
              ${todo.map(t => `
                <article class="kanban-card">
                  <div class="kanban-card-text">${t.text}</div>
                  <div class="kanban-card-actions">
                    <button class="btn btn-sm" onclick="App.moveKanbanTask('${planId}', '${t.id}', 'doing')" title="开始">
                      <i class="bi bi-play-circle text-primary"></i>
                    </button>
                    <button class="btn btn-sm" onclick="App.moveKanbanTask('${planId}', '${t.id}', 'done')" title="完成">
                      <i class="bi bi-check-circle text-success"></i>
                    </button>
                    <button class="btn btn-sm" onclick="App.removeKanbanTask('${planId}', '${t.id}')" title="删除">
                      <i class="bi bi-trash text-danger"></i>
                    </button>
                  </div>
                </article>
              `).join('')}
              <button class="kanban-add-btn" onclick="App.addKanbanTask('${planId}', 'todo')">
                <i class="bi bi-plus me-1"></i>添加任务
              </button>
            </div>
          </div>

          <div class="kanban-column" data-status="doing">
            <div class="kanban-column-header">
              <span class="kanban-column-title">进行中</span>
              <span class="kanban-column-count">${doing.length}</span>
            </div>
            <div class="kanban-column-body">
              ${doing.map(t => `
                <article class="kanban-card">
                  <div class="kanban-card-text">${t.text}</div>
                  <div class="kanban-card-actions">
                    <button class="btn btn-sm" onclick="App.moveKanbanTask('${planId}', '${t.id}', 'todo')" title="退回">
                      <i class="bi bi-arrow-left text-warning"></i>
                    </button>
                    <button class="btn btn-sm" onclick="App.moveKanbanTask('${planId}', '${t.id}', 'done')" title="完成">
                      <i class="bi bi-check-circle text-success"></i>
                    </button>
                    <button class="btn btn-sm" onclick="App.removeKanbanTask('${planId}', '${t.id}')" title="删除">
                      <i class="bi bi-trash text-danger"></i>
                    </button>
                  </div>
                </article>
              `).join('')}
              <button class="kanban-add-btn" onclick="App.addKanbanTask('${planId}', 'doing')">
                <i class="bi bi-plus me-1"></i>添加任务
              </button>
            </div>
          </div>

          <div class="kanban-column" data-status="done">
            <div class="kanban-column-header">
              <span class="kanban-column-title">已完成</span>
              <span class="kanban-column-count">${done.length}</span>
            </div>
            <div class="kanban-column-body">
              ${done.map(t => `
                <article class="kanban-card completed">
                  <div class="kanban-card-text">${t.text}</div>
                  <div class="kanban-card-actions">
                    <button class="btn btn-sm" onclick="App.moveKanbanTask('${planId}', '${t.id}', 'doing')" title="恢复">
                      <i class="bi bi-arrow-left text-warning"></i>
                    </button>
                    <button class="btn btn-sm" onclick="App.removeKanbanTask('${planId}', '${t.id}')" title="删除">
                      <i class="bi bi-trash text-danger"></i>
                    </button>
                  </div>
                </article>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    App.setCurrentPlanId(planId);
  }

  return {
    setView, setDate, getDate, getView,
    navigate, goToday, render,
    jumpToMonth, handleDayClick, renderTaskCard,
    renderWeekPlan, renderDayPlan, renderMonthPlan, renderKanbanPlan,
  };
})();
