/**
 * app.js - 主入口：初始化、事件绑定、模态框、全局交互
 */

const App = (() => {
  let editingTaskId = null;
  let editingCourseId = null;
  let _blobUrls = [];
  let _tempBreakName = null;
  let _currentPlanId = null;
  let _planFilter = 'all';
  let _pickTaskCallback = null;
  // 任务筛选状态
  let _taskFilters = { status: 'all', priority: 'all', category: 'all' };
  let _showAllTasks = true; // false=今日任务, true=全部任务
  // 专注记录日期
  let _focusDate = new Date();

  function showConfirm(message) {
    return new Promise(resolve => {
      const modal = new bootstrap.Modal($('#confirmModal'));
      $('#confirmMessage').textContent = message;
      modal.show();
      $('#confirmOk').onclick = () => { modal.hide(); resolve(true); };
      $('#confirmCancel').onclick = () => { modal.hide(); resolve(false); };
    });
  }

  function _releaseBlobUrls() {
    _blobUrls.forEach(url => MediaDB.revokeFileUrl(url));
    _blobUrls = [];
  }

  function _trackBlobUrl(url) {
    _blobUrls.push(url);
  }

  function init() {
    TaskManager.checkOverdue();
    initTheme();
    initShortcuts();
    bindGlobalEvents();
    if ($('#sidebar')) initSidebar();
    const page = document.body.dataset.page;
    // 按页面类型分别初始化
    switch (page) {
      case 'dashboard':
        break; // 仪表盘不需要 Views.render
      case 'tasks':
        initView(); bindViewEvents(); Views.render();
        break;
      case 'schedule':
        Views.setView('week');
        $$('.view-btn').forEach(b => b.classList.toggle('active', b.dataset.view === 'week'));
        bindViewEvents(); Views.render();
        break;
      case 'timer':
        break;
      case 'plans':
        initView(); bindViewEvents();
        setTimeout(() => openPlanView(), 0);
        break;
      case 'journal':
        initView(); bindViewEvents();
        setTimeout(() => openJournalView('timeline'), 0);
        break;
      case 'stats':
        initView(); bindViewEvents();
        setTimeout(() => { if (typeof Stats !== 'undefined') Stats.renderDashboard($('#viewContent')); }, 0);
        break;
      case 'settings':
        break;
      default:
        // 兼容旧模式：无 data-page 时按元素检测
        if ($('#viewContent')) { initView(); bindViewEvents(); Views.render(); }
    }
    if ($('#pomodoroDisplay')) { initPomodoro(); bindPomodoroEvents(); }
    if ($('#taskForm')) bindTaskEvents();
    if ($('#courseForm')) bindCourseEvents();
    if ($('#planForm')) bindPlanEvents();
    if ($('#journalForm')) bindJournalEvents();
    if ($('#exportBtn')) bindSettingsEvents();
    updateSidebarInfo();
  }

  // ===== 主题 =====
  function initTheme() {
    const prefs = Storage.get(Storage.KEYS.PREFS);
    const theme = prefs.theme || 'system';
    const colorStyle = prefs.colorStyle || 'default';
    applyTheme(theme);
    applyColorStyle(colorStyle);
  }

  function applyTheme(theme) {
    const body = document.body;
    body.classList.remove('dark-theme', 'light-theme');
    if (theme === 'dark') {
      body.classList.add('dark-theme');
    } else if (theme === 'light') {
      body.classList.add('light-theme');
    } else {
      if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
        body.classList.add('dark-theme');
      } else {
        body.classList.add('light-theme');
      }
    }
    Storage.update(Storage.KEYS.PREFS, p => { p.theme = theme; return p; });
    $$('.theme-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.theme === theme);
    });
  }

  function applyColorStyle(style) {
    document.body.classList.toggle('morandi-theme', style === 'morandi');
    Storage.update(Storage.KEYS.PREFS, p => { p.colorStyle = style; return p; });
    $$('.theme-style-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.style === style);
    });
  }

  // ===== 视图切换 =====
  function initView() {
    const prefs = Storage.get(Storage.KEYS.PREFS);
    const view = prefs.lastView || 'week';
    Views.setView(view);
    $$('.view-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.view === view);
    });
  }

  // ===== 侧边栏 =====
  function initSidebar() {
    updateSidebarInfo();
    // 移动端自动折叠
    if (window.innerWidth < 768) {
      $('#sidebar').classList.add('collapsed');
    }
    // 初始化侧边栏折叠状态
    initSidebarCollapse();
  }

  function initSidebarCollapse() {
    const savedState = Storage.get('sp_sidebar_collapse') || {};
    $$('.sidebar-section[data-section]').forEach(section => {
      const key = section.dataset.section;
      if (savedState[key] === true) {
        section.classList.add('collapsed');
      }
    });
  }

  function toggleSidebarSection(sectionKey) {
    const section = $(`.sidebar-section[data-section="${sectionKey}"]`);
    if (!section) return;

    section.classList.toggle('collapsed');

    // 保存状态
    const savedState = Storage.get('sp_sidebar_collapse') || {};
    savedState[sectionKey] = section.classList.contains('collapsed');
    Storage.set('sp_sidebar_collapse', savedState);
  }

  function toggleDdlShowDone() {
    const val = !Storage.get('sp_ddl_show_done');
    Storage.set('sp_ddl_show_done', val);
    const label = $('#ddlDoneLabel');
    if (label) label.textContent = val ? '隐藏已完成' : '显示已完成';
    updateSidebarInfo();
  }

  // 切换任务视图（今日/全部）
  function toggleTaskView() {
    _showAllTasks = !_showAllTasks;
    const label = $('#taskViewLabel');
    if (label) label.textContent = _showAllTasks ? '全部任务' : '今日任务';
    updateTaskList();
  }

  // 渲染专注记录（仪表盘用）
  function renderFocusRecords(dateStr) {
    const records = (Storage.get(Storage.KEYS.POMODORO) || []).filter(r => {
      return DateUtil.format(r.startedAt, 'YYYY-MM-DD') === dateStr;
    });
    const container = $('#focusRecordList');
    if (!container) return;

    if (records.length === 0) {
      container.innerHTML = '<p class="text-muted small text-center py-2">当天暂无专注记录</p>';
      return;
    }

    const totalMins = Math.round(records.reduce((s, r) => s + r.duration, 0) / 60);
    const totalHours = Math.round(totalMins / 60 * 10) / 10;

    let html = `<div class="d-flex align-items-center gap-3 mb-2"><span class="badge bg-warning text-dark"><i class="bi bi-clock me-1"></i>${totalHours}小时${totalMins % 60}分钟</span><span class="badge bg-success">${records.length}次专注</span></div>`;
    html += '<div style="max-height:200px;overflow-y:auto;">';
    records.sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt));
    records.forEach(r => {
      const start = new Date(r.startedAt);
      const end = new Date(start.getTime() + r.duration * 1000);
      const mins = Math.round(r.duration / 60);
      const task = r.taskId ? TaskManager.getById(r.taskId) : null;
      const taskName = task ? task.title : '未关联任务';
      const timeStr = `${String(start.getHours()).padStart(2,'0')}:${String(start.getMinutes()).padStart(2,'0')}-${String(end.getHours()).padStart(2,'0')}:${String(end.getMinutes()).padStart(2,'0')}`;
      html += `
        <div class="d-flex align-items-center py-1 border-bottom" style="font-size:0.8rem;">
          <span class="text-muted me-2" style="min-width:100px;">${timeStr}</span>
          <span class="flex-grow-1">${taskName}</span>
          <span class="badge bg-secondary">${mins}分钟</span>
          ${r.interrupted ? '<span class="badge bg-warning text-dark ms-1">中断</span>' : ''}
        </div>
      `;
    });
    html += '</div>';
    container.innerHTML = html;
  }

  // 更新任务列表（带筛选）
  function updateTaskList() {
    const todayMain = $('#todayTaskListMain');
    if (!todayMain) return;

    let tasks;
    if (_showAllTasks) {
      // 全部任务（非子任务）
      tasks = TaskManager.getAll().filter(t => !t.parentId);
    } else {
      // 今日任务
      tasks = TaskManager.getTasksForDate(new Date()).filter(t => !t.parentId);
    }

    // 应用筛选
    tasks = TaskManager.filter(tasks, _taskFilters);

    // 排序：按优先级 > 截止日期
    tasks = TaskManager.sort(tasks, 'priority', true);

    const viewContent = $('#viewContent');
    if (viewContent) viewContent.innerHTML = '';

    if (tasks.length === 0) {
      todayMain.innerHTML = '<p class="text-muted text-center py-4"><i class="bi bi-inbox fs-1 d-block mb-2"></i>没有匹配的任务</p>';
    } else {
      todayMain.innerHTML = tasks.map(t => Views.renderTaskCard(t, 'compact')).join('');
    }
  }

  function updateSidebarInfo() {
    // 今日待办（侧边栏）
    const todayTasks = TaskManager.getTasksForDate(new Date()).filter(t => !t.parentId);
    const todayList = $('#todayTaskList');
    if (todayList) {
      if (todayTasks.length === 0) {
        todayList.innerHTML = '<p class="text-muted small text-center py-2">今天没有任务 <i class="bi bi-emoji-smile"></i></p>';
      } else {
        todayList.innerHTML = todayTasks.slice(0, 5).map(t => Views.renderTaskCard(t, 'mini')).join('');
      }
    }
    // 任务管理页 - 更新任务列表（支持筛选）
    updateTaskList();
    // 任务管理页 - 本周课程（按天分组）
    const weekSchedule = $('#weekScheduleList');
    if (weekSchedule) {
      const today = new Date();
      const weekday = today.getDay() || 7;
      const courses = ScheduleManager.getAll().filter(c => {
        const curWeek = ScheduleManager.getCurrentWeek();
        const isOdd = curWeek % 2 === 1;
        if (c.weekType === 'odd' && !isOdd) return false;
        if (c.weekType === 'even' && isOdd) return false;
        const weeks = Array.isArray(c.weeks) ? c.weeks : (c.weeks ? c.weeks.split(',').map(Number) : []);
        if (weeks.length > 0 && !weeks.includes(curWeek)) return false;
        return true;
      });
      const dayNames = ['','周一','周二','周三','周四','周五','周六','周日'];
      if (courses.length === 0) {
        weekSchedule.innerHTML = '<p class="text-muted text-center py-4">暂无课程</p>';
      } else {
        // 按星期分组
        const grouped = {};
        courses.forEach(c => {
          const wd = parseInt(c.weekday);
          if (!grouped[wd]) grouped[wd] = [];
          grouped[wd].push(c);
        });
        // 每天内按节次排序
        Object.values(grouped).forEach(arr => arr.sort((a, b) => a.startPeriod - b.startPeriod));
        // 渲染：今天/明天在前，其余按顺序
        const order = [];
        for (let i = 0; i < 7; i++) {
          const d = (weekday + i) % 7 || 7;
          if (grouped[d]) order.push(d);
        }
        const todayStr = DateUtil.format(today, 'MM/DD');
        const tomorrow = DateUtil.addDays(today, 1);
        const tomorrowStr = DateUtil.format(tomorrow, 'MM/DD');
        weekSchedule.innerHTML = order.map(wd => {
          const isToday = wd === weekday;
          const isTomorrow = wd === ((weekday % 7) + 1);
          const expandable = !isToday && !isTomorrow;
          const dayCourses = grouped[wd];
          const dayDate = DateUtil.format(DateUtil.addDays(today, ((wd - weekday + 7) % 7)), 'MM/DD');
          let label = dayNames[wd];
          if (isToday) label = `今天 · ${dayNames[wd]} ${todayStr}`;
          else if (isTomorrow) label = `明天 · ${dayNames[wd]} ${tomorrowStr}`;
          else label = `${dayNames[wd]} ${dayDate}`;
          const bodyId = `schedule-day-${wd}`;
          return `
            <div class="mb-2" style="${isToday ? 'background:rgba(var(--bs-primary-rgb),0.06);border-radius:6px;padding:6px;' : 'padding:4px 0;'}">
              <div class="small fw-bold ${expandable ? 'cursor-pointer' : ''}" style="color:${isToday ? 'var(--primary)' : 'var(--text-muted)'};font-size:0.75rem;${expandable ? 'display:flex;align-items:center;justify-content:space-between;' : ''}" ${expandable ? `onclick="document.getElementById('${bodyId}').classList.toggle('d-none');this.querySelector('.schedule-arrow').classList.toggle('bi-chevron-down');this.querySelector('.schedule-arrow').classList.toggle('bi-chevron-right')"` : ''}>
                <span>${label}</span>
                ${expandable ? `<i class="bi bi-chevron-down schedule-arrow" style="font-size:0.65rem;"></i>` : ''}
              </div>
              <div id="${bodyId}" class="${expandable ? 'd-none' : ''}">
              ${dayCourses.map(c => `
                <div class="d-flex align-items-center py-1" style="padding-left:6px;border-left:2px solid ${c.color};margin-bottom:2px;">
                  <div class="flex-grow-1">
                    <span class="small fw-bold">${c.name}</span>
                    <span class="text-muted ms-1" style="font-size:0.7rem;">${c.startPeriod}-${c.endPeriod}节</span>
                  </div>
                  <span class="text-muted" style="font-size:0.7rem;">${c.room || ''}</span>
                </div>
              `).join('')}
              </div>
            </div>
          `;
        }).join('<hr class="my-1" style="border-color:var(--border);opacity:0.5;">');
      }
    }

    // DDL 倒计时
    const ddlShowDone = Storage.get('sp_ddl_show_done') || false;
    const ddlLabel = $('#ddlDoneLabel');
    if (ddlLabel) ddlLabel.textContent = ddlShowDone ? '隐藏已完成' : '显示已完成';
    const allTasks = TaskManager.getAll().filter(t => !t.parentId && t.dueDate);
    const upcoming = allTasks
      .filter(t => {
        if (t.status === 'done') return false; // 已完成的永远不显示
        if (ddlShowDone) return !DateUtil.isPast(t.dueDate) || t.status === 'overdue';
        return t.status !== 'overdue' && !DateUtil.isPast(t.dueDate);
      })
      .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
      .slice(0, 5);
    const ddlList = $('#ddlList');
    if (ddlList) {
      if (upcoming.length === 0) {
        ddlList.innerHTML = '<p class="text-muted small text-center py-2">没有即将到期的任务</p>';
      } else {
        const ddlClick = $('#todayTaskListMain') ? 'showTaskDetailInline' : 'showTaskInView';
        ddlList.innerHTML = upcoming.map(t => {
          const days = DateUtil.daysBetween(new Date(), t.dueDate);
          const urgency = days <= 1 ? 'danger' : days <= 3 ? 'warning' : 'success';
          const label = days === 0 ? '今天截止' : `${days}天后`;
          return `
            <div class="ddl-item d-flex align-items-center justify-content-between py-1 border-bottom" onclick="App.${ddlClick}('${t.id}')">
              <span class="small text-truncate me-2">${t.title}</span>
              <span class="badge bg-${urgency} flex-shrink-0">${label}</span>
            </div>
          `;
        }).join('');
      }
    }

    // 番茄钟状态
    const pomState = PomodoroTimer.getDisplayState();
    const pomDisplay = $('#pomodoroDisplay');
    if (pomDisplay) {
      pomDisplay.textContent = pomState.display;
      $('#pomodoroStatus').textContent = {
        idle: '未开始', focus: '专注中', shortBreak: '短休', longBreak: '长休', paused: '已暂停',
      }[pomState.status] || '';
    }

    // 课程表（今日课程已移至课程表页面主内容区渲染）

    // 感想列表
    updateJournalList();
  }

  // ===== 番茄钟 =====
  function initPomodoro() {
    PomodoroTimer.setCallbacks(
      (state) => {
        $('#pomodoroDisplay').textContent = state.display;
        $('#pomodoroStatus').textContent = {
          idle: '未开始', focus: '专注中', shortBreak: '短休', longBreak: '长休', paused: '已暂停',
        }[state.status] || '';
        // 显示当前关联任务
        const taskDisplay = $('#currentTaskDisplay');
        const taskNameEl = $('#currentTaskName');
        if (taskDisplay && taskNameEl) {
          if (state.taskId && state.status !== 'idle') {
            const task = TaskManager.getById(state.taskId);
            if (task) {
              taskNameEl.textContent = task.title;
              taskDisplay.classList.remove('d-none');
            } else {
              taskDisplay.classList.add('d-none');
            }
          } else {
            taskDisplay.classList.add('d-none');
          }
        }
        const progress = $('#pomodoroProgress');
        if (progress) progress.style.width = state.progress + '%';
        // 按钮状态
        const isPaused = state.status === 'paused';
        $('#pomStartBtn').classList.toggle('d-none', state.isActive && !isPaused);
        $('#pomPauseBtn').classList.toggle('d-none', !state.isActive || isPaused);
        $('#pomResumeBtn').classList.toggle('d-none', !isPaused);
        $('#pomStopBtn').classList.toggle('d-none', state.status === 'idle');
        // 专注轮次指示器
        const config = PomodoroTimer.getConfig();
        const cycle = state.cycle;
        const cbl = config.cyclesBeforeLong;
        const current = (cycle % cbl) + 1;
        const nextLong = cbl - (cycle % cbl);
        const elCurrent = $('#sessionCurrent');
        const elShort = $('#sessionNextShort');
        const elLong = $('#sessionNextLong');
        if (elCurrent) elCurrent.textContent = current + ' / ' + cbl;
        if (elShort) elShort.textContent = '1 个番茄后';
        if (elLong) elLong.textContent = nextLong + ' 个番茄后';
      },
      (record) => {
        showCelebration(record);
        updateSidebarInfo();
        // 刷新番茄钟页面的今日专注列表
        if (typeof renderTodayFocus === 'function') renderTodayFocus();
      }
    );
  }

  // ===== 快捷键 =====
  function initShortcuts() {
    Shortcuts.register('n', () => openTaskModal(), '新建任务');
    Shortcuts.register('t', () => togglePomodoro(), '番茄钟');
    Shortcuts.register('escape', () => closeAllModals(), '关闭弹窗');
    Shortcuts.register('arrowleft', () => { Views.navigate(-1); Views.render(); }, '上一页');
    Shortcuts.register('arrowright', () => { Views.navigate(1); Views.render(); }, '下一页');
    Shortcuts.register('shift+1', () => switchView('day'), '日视图');
    Shortcuts.register('shift+2', () => switchView('week'), '周视图');
    Shortcuts.register('shift+3', () => switchView('month'), '月视图');
    Shortcuts.register('shift+4', () => switchView('year'), '年视图');
    Shortcuts.register('shift+?', () => showShortcutHelp(), '快捷键帮助');
    Shortcuts.init();
  }

  function switchView(view) {
    Views.setView(view);
    Views.render();
    $$('.view-btn').forEach(b => b.classList.remove('active'));
    const btn = $(`.view-btn[data-view="${view}"]`);
    if (btn) btn.classList.add('active');
    Storage.update(Storage.KEYS.PREFS, p => { p.lastView = view; return p; });
  }

  function switchWeek(weekNum) {
    const dateStatus = ScheduleManager.getDateStatus();
    if (dateStatus.type !== 'semester') return;

    const config = ScheduleManager.getSemesterConfig();
    const currentSemester = config.timeline.find(item =>
      item.type === 'semester' && dateStatus.id === item.id
    );

    if (currentSemester) {
      const parts = currentSemester.start.split('-');
      const startDate = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
      const targetDate = DateUtil.addDays(startDate, (weekNum - 1) * 7);
      Views.setDate(targetDate);
      Views.render();
    }
  }

  function showShortcutHelp() {
    const helps = Shortcuts.getHelp();
    const html = helps.map(h => `<tr><td><kbd>${h.key}</kbd></td><td>${h.description}</td></tr>`).join('');
    showModal('快捷键', `
      <table class="table table-sm">
        <thead><tr><th>快捷键</th><th>功能</th></tr></thead>
        <tbody>${html}</tbody>
      </table>
    `);
  }

  // ===== 公共事件（所有页面） =====
  function bindGlobalEvents() {
    // 事件委托：视图切换 + 主题切换 + 筛选
    document.addEventListener('click', (e) => {
      const viewBtn = e.target.closest('.view-btn');
      if (viewBtn) switchView(viewBtn.dataset.view);
      const themeBtn = e.target.closest('.theme-btn');
      if (themeBtn) applyTheme(themeBtn.dataset.theme);
      const styleBtn = e.target.closest('.theme-style-btn');
      if (styleBtn) applyColorStyle(styleBtn.dataset.style);
      // 任务筛选按钮
      const filterBtn = e.target.closest('.filter-btn');
      if (filterBtn && filterBtn.dataset.filter) {
        const filterType = filterBtn.dataset.filter;
        const filterValue = filterBtn.dataset.value;
        _taskFilters[filterType] = filterValue;
        // 更新按钮状态
        filterBtn.closest('.filter-group').querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        filterBtn.classList.add('active');
        updateTaskList();
      }
    });
    // 侧边栏切换（移动端）
    $('#sidebarToggle')?.addEventListener('click', () => {
      $('#sidebar')?.classList.toggle('show');
    });
    // 移动端点击侧边栏链接后自动关闭
    $('#sidebar')?.addEventListener('click', (e) => {
      if (e.target.closest('a[href]') && window.innerWidth < 768) {
        $('#sidebar')?.classList.remove('show');
      }
    });
    // 搜索（桌面端）
    $('#searchInput')?.addEventListener('input', (e) => {
      const q = e.target.value.trim();
      if (q) {
        const results = TaskManager.filter(TaskManager.getAll(), { search: q });
        showSearchResults(results);
      } else {
        $('#searchResults')?.classList.add('d-none');
      }
    });
    // 搜索（移动端）
    $('#searchInputMobile')?.addEventListener('input', (e) => {
      const q = e.target.value.trim();
      if (q) {
        const results = TaskManager.filter(TaskManager.getAll(), { search: q });
        if (results.length > 0) openTaskDetail(results[0].id);
      }
    });
    // 请求通知权限
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }

  // ===== 视图页面事件（有日/周/月/年切换的页面） =====
  function bindViewEvents() {
    $('#prevBtn')?.addEventListener('click', () => Views.navigate(-1));
    $('#nextBtn')?.addEventListener('click', () => Views.navigate(1));
    $('#todayBtn')?.addEventListener('click', () => { Views.goToday(); Views.render(); });
  }

  // ===== 任务事件 =====
  function bindTaskEvents() {
    $('#addTaskBtn')?.addEventListener('click', () => openTaskModal());
    $('#quickAddBtn')?.addEventListener('click', () => {
      const input = $('#quickAddInput');
      if (input?.value.trim()) {
        TaskManager.add({ title: input.value.trim(), dueDate: DateUtil.format(new Date(), 'YYYY-MM-DD') + 'T23:59:00' });
        input.value = '';
        Toast.show('任务已添加');
        Views.render?.();
        updateSidebarInfo();
      }
    });
    $('#quickAddInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $('#quickAddBtn')?.click();
    });
    $('#taskForm')?.addEventListener('submit', (e) => { e.preventDefault(); saveTask(); });
    bindFormValidation($('#taskForm'));
  }

  // ===== 番茄钟事件 =====
  function bindPomodoroEvents() {
    $('#pomStartBtn')?.addEventListener('click', () => togglePomodoro());
    $('#pomPauseBtn')?.addEventListener('click', () => PomodoroTimer.pause());
    $('#pomResumeBtn')?.addEventListener('click', () => PomodoroTimer.resume());
    $('#pomStopBtn')?.addEventListener('click', () => PomodoroTimer.stop());
  }

  // ===== 课程事件 =====
  function bindCourseEvents() {
    $('#courseForm')?.addEventListener('submit', (e) => { e.preventDefault(); saveCourse(); });
    $('#addCourseBtn')?.addEventListener('click', () => showCourseList());
    $('#semesterSettingsBtn')?.addEventListener('click', () => openSemesterSettings());
    $('#saveTimelineBtn')?.addEventListener('click', () => saveSemesterSettings());
    bindFormValidation($('#courseForm'));
  }

  // ===== 设置/数据管理事件 =====
  function bindSettingsEvents() {
    $('#exportBtn')?.addEventListener('click', exportData);
    $('#importFile')?.addEventListener('change', importData);
    initGistSync();
    $('#gistTokenSaveBtn')?.addEventListener('click', () => {
      const token = $('#gistTokenInput')?.value.trim();
      if (!token) { Toast.show('请输入 Token', 'warning'); return; }
      GistSync.setToken(token);
      Toast.show('Token 已保存');
      initGistSync();
    });
    $('#gistUploadBtn')?.addEventListener('click', async () => {
      const btn = $('#gistUploadBtn');
      btn.disabled = true;
      btn.innerHTML = '<i class="bi bi-hourglass-split me-1"></i>同步中...';
      try {
        const result = await GistSync.upload();
        Toast.show('上传成功！');
        updateGistSyncInfo(result.updatedAt);
      } catch (err) {
        Toast.show('上传失败: ' + err.message, 'danger');
      } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="bi bi-cloud-upload me-1"></i>上传到云端';
      }
    });
    $('#gistDownloadBtn')?.addEventListener('click', async () => {
      if (!await showConfirm('下载会覆盖当前本地数据，确定继续？')) return;
      const btn = $('#gistDownloadBtn');
      btn.disabled = true;
      btn.innerHTML = '<i class="bi bi-hourglass-split me-1"></i>同步中...';
      try {
        const result = await GistSync.download();
        if (result.ok) { Toast.show('下载成功！页面将刷新'); setTimeout(() => location.reload(), 1000); }
        else { Toast.show('下载失败: ' + result.message, 'danger'); }
      } catch (err) {
        Toast.show('下载失败: ' + err.message, 'danger');
      } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="bi bi-cloud-download me-1"></i>从云端下载';
      }
    });
    $('#clearOldBtn')?.addEventListener('click', async () => {
      if (await showConfirm('确定清除30天前的已完成任务和90天前的番茄钟记录？')) {
        Storage.clearOldTasks(30); Storage.clearOldPomodoro(90);
        Toast.show('旧数据已清理'); Views.render?.(); updateSidebarInfo();
      }
    });
    $('#resetBtn')?.addEventListener('click', async () => {
      if (await showConfirm('确定重置所有数据？此操作不可恢复！')) { Storage.clearAll(); location.reload(); }
    });
  }

  function initGistSync() {
    const configured = GistSync.isConfigured();
    const tokenInput = $('#gistTokenInput');
    const statusBadge = $('#syncStatus');
    const uploadBtn = $('#gistUploadBtn');
    const downloadBtn = $('#gistDownloadBtn');
    const infoDiv = $('#gistSyncInfo');
    if (!tokenInput) return;
    if (configured) {
      tokenInput.value = GistSync.getToken();
      tokenInput.type = 'password';
      statusBadge.className = 'badge bg-success small';
      statusBadge.textContent = '已配置';
      uploadBtn.disabled = false;
      downloadBtn.disabled = false;
      GistSync.getLastSyncTime().then(time => updateGistSyncInfo(time));
    } else {
      statusBadge.className = 'badge bg-secondary small';
      statusBadge.textContent = '未配置';
      uploadBtn.disabled = true;
      downloadBtn.disabled = true;
      if (infoDiv) infoDiv.style.display = 'none';
    }
  }

  function updateGistSyncInfo(time) {
    const infoDiv = $('#gistSyncInfo');
    if (!infoDiv) return;
    if (time) {
      infoDiv.textContent = `上次同步: ${new Date(time).toLocaleString('zh-CN')}`;
      infoDiv.style.display = 'block';
    } else {
      infoDiv.style.display = 'none';
    }
  }

  // ===== 计划事件 =====
  function bindPlanEvents() {
    $('#addPlanBtn')?.addEventListener('click', () => openPlanModal());
    $('#planForm')?.addEventListener('submit', (e) => { e.preventDefault(); savePlan(); });
    $('#planDeleteBtn')?.addEventListener('click', () => deletePlan());
    $('#addGoalBtn')?.addEventListener('click', () => addGoalToPlan());
    $('#planTypeSelect')?.addEventListener('change', () => togglePlanCategorySection());
    bindFormValidation($('#planForm'));
  }

  // ===== 感想事件 =====
  function bindJournalEvents() {
    $('#addJournalBtn')?.addEventListener('click', () => openJournalModal());
    $('#journalForm')?.addEventListener('submit', (e) => { e.preventDefault(); saveJournal(); });
    $('#mediaFileInput')?.addEventListener('change', handleMediaUpload);
    $('#tagInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addTag(); }
    });
    bindFormValidation($('#journalForm'));
  }

  // ===== 任务模态框 =====
  function openTaskModal(defaults = {}) {
    editingTaskId = null;
    const form = $('#taskForm');
    form.reset();
    $('#taskModalTitle').textContent = '新建任务';
    $('#taskDeleteBtn').classList.add('d-none');

    // 课程下拉
    populateCourseSelect();

    // 默认值
    if (defaults.dueDate) form.elements.dueDate.value = defaults.dueDate.slice(0, 16);
    if (defaults.category) form.elements.category.value = defaults.category;
    if (defaults.courseId) form.elements.courseId.value = defaults.courseId;

    // 子任务区域
    $('#subtaskSection').classList.add('d-none');

    const modal = new bootstrap.Modal($('#taskModal'));
    modal.show();
    setTimeout(() => form.elements.title.focus(), 300);
  }

  function showTaskInView(id) {
    const task = TaskManager.getById(id);
    if (!task) return;
    const vc = $('#viewContent');
    const dc = $('#dashboardContent');
    const course = task.courseId ? ScheduleManager.getById(task.courseId) : null;
    const progress = TaskManager.getProgress(id);
    const isDone = task.status === 'done';
    const isOverdue = task.status === 'overdue';
    const statusLabel = { todo:'待办', doing:'进行中', done:'已完成', overdue:'已逾期', paused:'已暂停' };
    const priorityLabel = { high:'高', medium:'中', low:'低' };
    const categoryLabel = { homework:'课程作业', exam:'考试复习', project:'项目开发', life:'生活事务', other:'其他' };
    vc.innerHTML = `
      <div class="d-flex align-items-center mb-3">
        <button class="btn btn-sm btn-outline-secondary me-2" onclick="App.hideTaskView()"><i class="bi bi-arrow-left"></i></button>
        <h5 class="fw-bold mb-0">任务详情</h5>
      </div>
      <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius);padding:1.5rem;">
        <div class="d-flex align-items-start justify-content-between mb-3">
          <h5 class="fw-bold ${isDone ? 'text-decoration-line-through text-muted' : ''}">${task.title}</h5>
          <span class="badge bg-${isOverdue ? 'danger' : isDone ? 'success' : 'secondary'}">${statusLabel[task.status] || task.status}</span>
        </div>
        ${task.note ? `<p class="text-muted mb-3">${task.note}</p>` : ''}
        <div class="row g-2 mb-3">
          ${task.dueDate ? `<div class="col-auto"><span class="badge bg-${isOverdue ? 'danger' : 'secondary'}"><i class="bi bi-clock me-1"></i>${DateUtil.format(task.dueDate, 'YYYY/MM/DD HH:mm')}</span></div>` : ''}
          <div class="col-auto"><span class="badge bg-${task.priority === 'high' ? 'danger' : task.priority === 'medium' ? 'warning' : 'success'}">${priorityLabel[task.priority] || ''}</span></div>
          <div class="col-auto"><span class="badge bg-secondary">${categoryLabel[task.category] || ''}</span></div>
          ${course ? `<div class="col-auto"><span class="badge bg-info">${course.name}</span></div>` : ''}
          ${task.estimatedMinutes ? `<div class="col-auto"><span class="badge bg-light text-dark"><i class="bi bi-stopwatch me-1"></i>${task.estimatedMinutes}分钟</span></div>` : ''}
        </div>
        ${task.subtaskIds.length > 0 ? `
          <hr>
          <h6 class="fw-bold"><i class="bi bi-list-check me-1"></i>子任务 (${progress}%)</h6>
          <div class="progress mb-2" style="height:6px"><div class="progress-bar bg-success" style="width:${progress}%"></div></div>
          ${TaskManager.getSubtasks(id).map(s => `
            <div class="d-flex align-items-center py-1">
              <i class="bi ${s.status === 'done' ? 'bi-check-circle-fill text-success' : 'bi-circle text-muted'} me-2" style="cursor:pointer" onclick="App.toggleSubtask('${s.id}');App.showTaskInView('${id}')"></i>
              <span class="${s.status === 'done' ? 'text-decoration-line-through text-muted' : ''}">${s.title}</span>
            </div>
          `).join('')}
        ` : ''}
        ${task.completedAt ? `<hr><small class="text-muted"><i class="bi bi-check2 me-1"></i>完成于 ${DateUtil.format(task.completedAt, 'MM/DD HH:mm')}</small>` : ''}
        <hr>
        <div class="d-flex gap-2">
          <button class="btn btn-outline-primary btn-sm" onclick="App.openTaskDetail('${id}')"><i class="bi bi-pencil me-1"></i>编辑</button>
          <button class="btn btn-outline-${isDone ? 'secondary' : 'success'} btn-sm" onclick="App.toggleTaskStatus('${id}');App.showTaskInView('${id}')"><i class="bi bi-${isDone ? 'arrow-counterclockwise' : 'check-lg'} me-1"></i>${isDone ? '恢复' : '完成'}</button>
        </div>
      </div>
    `;
    dc.classList.add('d-none');
    vc.classList.remove('d-none');
  }

  function hideTaskView() {
    $('#viewContent').classList.add('d-none');
    $('#dashboardContent').classList.remove('d-none');
  }

  function showTaskDetailInline(id) {
    const task = TaskManager.getById(id);
    if (!task) return;
    const detail = $('#taskDetailInline');
    const listSection = $('#taskListSection');
    const course = task.courseId ? ScheduleManager.getById(task.courseId) : null;
    const progress = TaskManager.getProgress(id);
    const isDone = task.status === 'done';
    const isOverdue = task.status === 'overdue';
    const statusLabel = { todo:'待办', doing:'进行中', done:'已完成', overdue:'已逾期', paused:'已暂停' };
    const priorityLabel = { high:'高', medium:'中', low:'低' };
    const categoryLabel = { homework:'课程作业', exam:'考试复习', project:'项目开发', life:'生活事务', other:'其他' };
    detail.innerHTML = `
      <div class="d-flex align-items-center mb-3">
        <button class="btn btn-sm btn-outline-secondary me-2" onclick="App.hideTaskDetailInline()"><i class="bi bi-arrow-left"></i></button>
        <h5 class="fw-bold mb-0">任务详情</h5>
      </div>
      <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius);padding:1.5rem;">
        <div class="d-flex align-items-start justify-content-between mb-3">
          <h5 class="fw-bold ${isDone ? 'text-decoration-line-through text-muted' : ''}">${task.title}</h5>
          <span class="badge bg-${isOverdue ? 'danger' : isDone ? 'success' : 'secondary'}">${statusLabel[task.status] || task.status}</span>
        </div>
        ${task.note ? `<p class="text-muted mb-3">${task.note}</p>` : ''}
        <div class="row g-2 mb-3">
          ${task.dueDate ? `<div class="col-auto"><span class="badge bg-${isOverdue ? 'danger' : 'secondary'}"><i class="bi bi-clock me-1"></i>${DateUtil.format(task.dueDate, 'YYYY/MM/DD HH:mm')}</span></div>` : ''}
          <div class="col-auto"><span class="badge bg-${task.priority === 'high' ? 'danger' : task.priority === 'medium' ? 'warning' : 'success'}">${priorityLabel[task.priority] || ''}</span></div>
          <div class="col-auto"><span class="badge bg-secondary">${categoryLabel[task.category] || ''}</span></div>
          ${course ? `<div class="col-auto"><span class="badge bg-info">${course.name}</span></div>` : ''}
          ${task.estimatedMinutes ? `<div class="col-auto"><span class="badge bg-light text-dark"><i class="bi bi-stopwatch me-1"></i>${task.estimatedMinutes}分钟</span></div>` : ''}
        </div>
        ${task.subtaskIds.length > 0 ? `
          <hr>
          <h6 class="fw-bold"><i class="bi bi-list-check me-1"></i>子任务 (${progress}%)</h6>
          <div class="progress mb-2" style="height:6px"><div class="progress-bar bg-success" style="width:${progress}%"></div></div>
          ${TaskManager.getSubtasks(id).map(s => `
            <div class="d-flex align-items-center py-1">
              <i class="bi ${s.status === 'done' ? 'bi-check-circle-fill text-success' : 'bi-circle text-muted'} me-2" style="cursor:pointer" onclick="App.toggleSubtask('${s.id}');App.showTaskDetailInline('${id}')"></i>
              <span class="${s.status === 'done' ? 'text-decoration-line-through text-muted' : ''}">${s.title}</span>
            </div>
          `).join('')}
        ` : ''}
        ${task.completedAt ? `<hr><small class="text-muted"><i class="bi bi-check2 me-1"></i>完成于 ${DateUtil.format(task.completedAt, 'MM/DD HH:mm')}</small>` : ''}
        <hr>
        <div class="d-flex gap-2">
          <button class="btn btn-outline-primary btn-sm" onclick="App.openTaskDetail('${id}')"><i class="bi bi-pencil me-1"></i>编辑</button>
          <button class="btn btn-outline-${isDone ? 'secondary' : 'success'} btn-sm" onclick="App.toggleTaskStatus('${id}');App.showTaskDetailInline('${id}')"><i class="bi bi-${isDone ? 'arrow-counterclockwise' : 'check-lg'} me-1"></i>${isDone ? '恢复' : '完成'}</button>
        </div>
      </div>
    `;
    listSection.classList.add('d-none');
    detail.classList.remove('d-none');
  }

  function hideTaskDetailInline() {
    $('#taskDetailInline').classList.add('d-none');
    $('#taskListSection').classList.remove('d-none');
  }

  function openTaskDetail(id) {
    const task = TaskManager.getById(id);
    if (!task) return;
    editingTaskId = id;
    const form = $('#taskForm');
    form.elements.title.value = task.title || '';
    form.elements.note.value = task.note || '';
    form.elements.dueDate.value = task.dueDate ? task.dueDate.slice(0, 16) : '';
    form.elements.priority.value = task.priority || 'medium';
    form.elements.category.value = task.category || 'homework';
    form.elements.estimatedMinutes.value = task.estimatedMinutes || '';
    form.elements.courseId.value = task.courseId || '';
    form.elements.repeatType.value = task.repeat ? task.repeat.type : 'none';

    populateCourseSelect();

    $('#taskModalTitle').textContent = '编辑任务';
    $('#taskDeleteBtn').classList.remove('d-none');

    // 子任务
    const subtaskSection = $('#subtaskSection');
    subtaskSection.classList.remove('d-none');
    renderSubtasks(id);

    const modal = new bootstrap.Modal($('#taskModal'));
    modal.show();
  }

  function populateCourseSelect() {
    const select = $('#taskCourseSelect');
    if (!select) return;
    const courses = ScheduleManager.getAll();
    select.innerHTML = '<option value="">不关联课程</option>' +
      courses.map(c => `<option value="${c.id}">${c.name}</option>`).join('');
  }

  function renderSubtasks(parentId) {
    const subs = TaskManager.getSubtasks(parentId);
    const container = $('#subtaskList');
    if (!container) return;
    if (subs.length === 0) {
      container.innerHTML = '<p class="text-muted small">暂无子任务</p>';
      return;
    }
    container.innerHTML = subs.map(s => `
      <div class="d-flex align-items-center mb-1">
        <button class="btn btn-sm p-0 me-2" onclick="App.toggleSubtask('${s.id}')">
          <i class="bi ${s.status === 'done' ? 'bi-check-circle-fill text-success' : 'bi-circle'}"></i>
        </button>
        <span class="flex-grow-1 ${s.status === 'done' ? 'text-decoration-line-through text-muted' : ''}">${s.title}</span>
        <button class="btn btn-sm text-danger p-0" onclick="App.deleteSubtask('${s.id}', '${parentId}')">
          <i class="bi bi-x"></i>
        </button>
      </div>
    `).join('');
  }

  function saveTask() {
    const form = $('#taskForm');
    const title = form.elements.title.value.trim();
    if (!title) {
      form.elements.title.classList.add('is-invalid');
      return;
    }
    form.elements.title.classList.remove('is-invalid');

    const repeatType = form.elements.repeatType.value;
    const taskData = {
      title,
      note: form.elements.note.value.trim(),
      dueDate: form.elements.dueDate.value ? new Date(form.elements.dueDate.value).toISOString() : null,
      priority: form.elements.priority.value,
      category: form.elements.category.value,
      estimatedMinutes: parseInt(form.elements.estimatedMinutes.value) || 0,
      courseId: form.elements.courseId.value || null,
      repeat: repeatType !== 'none' ? { type: repeatType } : null,
    };

    if (editingTaskId) {
      const oldTask = TaskManager.getById(editingTaskId);
      // 截止日期改为未来时，重置逾期状态
      if (oldTask && oldTask.status === 'overdue' && taskData.dueDate && !DateUtil.isPast(taskData.dueDate)) {
        taskData.status = 'todo';
      }
      TaskManager.update(editingTaskId, taskData);
      Toast.show('任务已更新');
    } else {
      TaskManager.add(taskData);
      Toast.show('任务已创建');
    }

    bootstrap.Modal.getInstance($('#taskModal')).hide();
    Views.render();
    updateSidebarInfo();
  }

  async function deleteTask() {
    if (!editingTaskId) return;
    if (!await showConfirm('确定删除此任务？子任务也会被删除。')) return;
    TaskManager.remove(editingTaskId);
    Toast.show('任务已删除', 'warning');
    bootstrap.Modal.getInstance($('#taskModal')).hide();
    Views.render();
    updateSidebarInfo();
  }

  function toggleTaskStatus(id) {
    const task = TaskManager.getById(id);
    if (!task) return;
    const next = { todo: 'doing', doing: 'done', done: 'todo', paused: 'doing', overdue: 'doing' };
    TaskManager.update(id, { status: next[task.status] || 'todo' });
    Views.render();
    updateSidebarInfo();
  }

  // 子任务操作
  function addSubtask() {
    const input = $('#subtaskInput');
    const title = input.value.trim();
    if (!title || !editingTaskId) return;
    TaskManager.addSubtask(editingTaskId, { title });
    input.value = '';
    renderSubtasks(editingTaskId);
  }

  function toggleSubtask(id) {
    const task = TaskManager.getById(id);
    if (!task) return;
    TaskManager.update(id, { status: task.status === 'done' ? 'todo' : 'done' });
    renderSubtasks(task.parentId);
  }

  function deleteSubtask(id, parentId) {
    TaskManager.remove(id);
    renderSubtasks(parentId);
  }

  // ===== 课程管理 =====
  function showCourseList() {
    const courses = ScheduleManager.getAll();
    const weekdays = ['', '周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    let html = '';
    if (courses.length === 0) {
      html = '<p class="text-muted text-center py-3">暂无课程，点击下方添加</p>';
    } else {
      html = '<div class="list-group">' + courses.map(c => `
        <a href="#" class="list-group-item list-group-item-action d-flex align-items-center"
           onclick="event.preventDefault(); App.editCourse('${c.id}')">
          <div style="width:4px;height:32px;background:${c.color};border-radius:2px;margin-right:12px"></div>
          <div class="flex-grow-1">
            <div class="fw-bold">${c.name}</div>
            <div class="small text-muted">${weekdays[c.weekday]} ${ScheduleManager.periodToTime(c.startPeriod)}-${ScheduleManager.periodToTime(c.endPeriod + 1)} ${c.room || ''}</div>
          </div>
          <i class="bi bi-chevron-right text-muted"></i>
        </a>
      `).join('') + '</div>';
    }
    html += `
      <div class="mt-3 text-center">
        <button class="btn btn-primary btn-sm" onclick="App.closeAllModals(); App.openCourseModal()">
          <i class="bi bi-plus me-1"></i>添加课程
        </button>
      </div>
    `;
    showModal('课程表管理', html);
  }

  // ===== 课程模态框 =====
  function openCourseModal(defaults = {}) {
    editingCourseId = null;
    const form = $('#courseForm');
    form.reset();
    $('#courseModalTitle').textContent = '添加课程';
    $('#courseDeleteBtn').classList.add('d-none');
    if (defaults.weekday) form.elements.weekday.value = defaults.weekday;
    const modal = new bootstrap.Modal($('#courseModal'));
    modal.show();
    setTimeout(() => form.elements.name.focus(), 300);
  }

  function editCourse(id) {
    const course = ScheduleManager.getById(id);
    if (!course) return;
    closeAllModals();
    setTimeout(() => {
      editingCourseId = id;
      const form = $('#courseForm');
      form.elements.name.value = course.name || '';
      form.elements.teacher.value = course.teacher || '';
      form.elements.room.value = course.room || '';
      form.elements.weekday.value = course.weekday || 1;
      form.elements.startPeriod.value = course.startPeriod || 1;
      form.elements.endPeriod.value = course.endPeriod || 2;
      form.elements.weekType.value = course.weekType || 'all';
      form.elements.weeks.value = (course.weeks || []).join(',');
      $('#courseModalTitle').textContent = '编辑课程';
      $('#courseDeleteBtn').classList.remove('d-none');
      const modal = new bootstrap.Modal($('#courseModal'));
      modal.show();
    }, 300);
  }

  async function saveCourse() {
    const form = $('#courseForm');
    const name = form.elements.name.value.trim();
    if (!name) {
      form.elements.name.classList.add('is-invalid');
      return;
    }
    form.elements.name.classList.remove('is-invalid');

    const weeksStr = form.elements.weeks.value.trim();
    let weeks = [];
    if (weeksStr) {
      // 支持格式: 1,2,3,5-8,10
      weeksStr.split(',').forEach(part => {
        part = part.trim();
        if (part.includes('-')) {
          const [a, b] = part.split('-').map(Number);
          for (let i = a; i <= b; i++) weeks.push(i);
        } else {
          weeks.push(parseInt(part));
        }
      });
    }

    const courseData = {
      name,
      teacher: form.elements.teacher.value.trim(),
      room: form.elements.room.value.trim(),
      weekday: parseInt(form.elements.weekday.value),
      startPeriod: parseInt(form.elements.startPeriod.value),
      endPeriod: parseInt(form.elements.endPeriod.value),
      weeks: weeks.sort((a, b) => a - b),
      weekType: form.elements.weekType.value,
    };

    // 冲突检测
    const conflicts = ScheduleManager.detectConflict(courseData, editingCourseId);
    if (conflicts.length > 0) {
      const names = conflicts.map(c => c.name).join('、');
      if (!await showConfirm(`与以下课程时间冲突：${names}\n是否仍要保存？`)) return;
    }

    if (editingCourseId) {
      ScheduleManager.update(editingCourseId, courseData);
      Toast.show('课程已更新');
    } else {
      ScheduleManager.add(courseData);
      Toast.show('课程已添加');
    }

    bootstrap.Modal.getInstance($('#courseModal')).hide();
    Views.render();
    updateSidebarInfo();
  }

  async function deleteCourse() {
    if (!editingCourseId) return;
    if (!await showConfirm('确定删除此课程？')) return;
    ScheduleManager.remove(editingCourseId);
    Toast.show('课程已删除', 'warning');
    bootstrap.Modal.getInstance($('#courseModal')).hide();
    Views.render();
    updateSidebarInfo();
  }

  // ===== 学期设置 =====
  let _tempTimeline = [];

  function openSemesterSettings() {
    const config = ScheduleManager.getSemesterConfig();
    _tempTimeline = JSON.parse(JSON.stringify(config.timeline || []));

    // 如果 timeline 为空，加载默认配置
    if (_tempTimeline.length === 0) {
      _tempTimeline = [
        { id: generateId('t'), type: 'semester', name: '2025-2026学年第二学期', start: '2026-03-02', end: '2026-07-05' },
        { id: generateId('t'), type: 'break', name: '暑假', start: '2026-07-06', end: '2026-08-31' },
      ];
    }

    renderTimelineList();
    const modal = new bootstrap.Modal($('#semesterModal'));
    modal.show();
  }

  function renderTimelineList() {
    const container = $('#timelineList');
    if (!container) return;

    // 按开始日期排序
    _tempTimeline.sort((a, b) => new Date(a.start) - new Date(b.start));

    if (_tempTimeline.length === 0) {
      container.innerHTML = '<p class="text-muted text-center py-3">暂无时间段，请点击"添加"按钮</p>';
      return;
    }

    container.innerHTML = _tempTimeline.map((item, index) => {
      const icon = item.type === 'semester' ? 'bi-calendar-event' : 'bi-sun';
      const color = item.type === 'semester' ? 'primary' : 'warning';
      return `
        <div class="card mb-2" data-index="${index}">
          <div class="card-body py-2 px-3">
            <div class="d-flex align-items-center gap-2">
              <i class="bi ${icon} text-${color}"></i>
              <span class="fw-bold">${item.name}</span>
              <span class="text-muted small ms-auto">${item.start} ~ ${item.end}</span>
              <button class="btn btn-sm btn-outline-primary" onclick="App.editTimelineItem(${index})">
                <i class="bi bi-pencil"></i>
              </button>
              <button class="btn btn-sm btn-outline-danger" onclick="App.removeTimelineItem(${index})">
                <i class="bi bi-trash"></i>
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function addTimelineItem(type) {
    const name = type === 'semester' ? prompt('学期名称：', '2026-2027学年第一学期') : prompt('假期名称：', '寒假');
    if (!name) return;

    const start = prompt('开始日期（YYYY-MM-DD）：');
    if (!start) return;

    const end = prompt('结束日期（YYYY-MM-DD）：');
    if (!end) return;

    // 验证日期格式
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
      Toast.show('日期格式不正确，请使用 YYYY-MM-DD 格式', 'danger');
      return;
    }

    _tempTimeline.push({
      id: generateId('t'),
      type,
      name,
      start,
      end,
    });

    renderTimelineList();
  }

  function editTimelineItem(index) {
    const item = _tempTimeline[index];
    if (!item) return;

    const name = prompt('名称：', item.name);
    if (!name) return;

    const start = prompt('开始日期（YYYY-MM-DD）：', item.start);
    if (!start) return;

    const end = prompt('结束日期（YYYY-MM-DD）：', item.end);
    if (!end) return;

    // 验证日期格式
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end)) {
      Toast.show('日期格式不正确，请使用 YYYY-MM-DD 格式', 'danger');
      return;
    }

    _tempTimeline[index] = { ...item, name, start, end };
    renderTimelineList();
  }

  async function removeTimelineItem(index) {
    if (!await showConfirm('确定删除这个时间段吗？')) return;
    _tempTimeline.splice(index, 1);
    renderTimelineList();
  }

  function saveSemesterSettings() {
    // 按开始日期排序
    _tempTimeline.sort((a, b) => new Date(a.start) - new Date(b.start));

    // 检查是否有重叠
    for (let i = 0; i < _tempTimeline.length - 1; i++) {
      const current = _tempTimeline[i];
      const next = _tempTimeline[i + 1];
      if (current.end >= next.start) {
        Toast.show(`时间段"${current.name}"和"${next.name}"存在重叠`, 'danger');
        return;
      }
    }

    const config = { timeline: _tempTimeline };
    ScheduleManager.saveSemesterConfig(config);
    bootstrap.Modal.getInstance($('#semesterModal')).hide();
    Toast.show('学期设置已保存');
    Views.render();
    updateSidebarInfo();
  }

  // ===== 计划管理 =====
  let editingPlanId = null;
  let tempGoals = [];

  function openPlanModal(defaults = {}) {
    editingPlanId = null;
    tempGoals = [];
    const form = $('#planForm');
    form.reset();
    $('#planModalTitle').textContent = '新建计划';
    $('#planDeleteBtn').classList.add('d-none');

    if (defaults.type) form.elements.type.value = defaults.type;
    if (defaults.startDate) form.elements.startDate.value = defaults.startDate;
    if (defaults.endDate) form.elements.endDate.value = defaults.endDate;

    // 假期计划：设置 breakName、类别和日期范围
    if (defaults.type === 'break' && defaults.breakName) {
      _tempBreakName = defaults.breakName;
      if (defaults.category) form.elements.category.value = defaults.category;
      // 获取假期日期范围
      const config = ScheduleManager.getSemesterConfig();
      const breakItem = config.timeline.find(t => t.type === 'break' && t.name === defaults.breakName);
      if (breakItem) {
        form.elements.startDate.value = breakItem.start;
        form.elements.endDate.value = breakItem.end;
      }
    } else {
      _tempBreakName = null;
    }

    togglePlanCategorySection();
    renderGoalList();
    const modal = new bootstrap.Modal($('#planModal'));
    modal.show();
  }

  function togglePlanCategorySection() {
    const type = $('#planTypeSelect')?.value;
    const section = $('#planCategorySection');
    if (section) {
      section.style.display = type === 'break' ? '' : 'none';
    }
  }

  function openPlanDetail(id) {
    const plan = PlanManager.getById(id);
    if (!plan) return;
    editingPlanId = id;
    tempGoals = [...plan.goals];

    const form = $('#planForm');
    form.elements.title.value = plan.title || '';
    form.elements.type.value = plan.type || 'week';
    form.elements.startDate.value = plan.startDate || '';
    form.elements.endDate.value = plan.endDate || '';

    // 假期计划：设置类别
    if (plan.type === 'break') {
      form.elements.category.value = plan.category || 'custom';
      _tempBreakName = plan.breakName || null;
    } else {
      _tempBreakName = null;
    }

    $('#planModalTitle').textContent = '编辑计划';
    $('#planDeleteBtn').classList.remove('d-none');

    // 周计划显示预览按钮
    const previewBtn = $('#planPreviewBtn');
    if (plan.type === 'week') {
      previewBtn.classList.remove('d-none');
    } else {
      previewBtn.classList.add('d-none');
    }

    togglePlanCategorySection();
    renderGoalList();
    const modal = new bootstrap.Modal($('#planModal'));
    modal.show();
  }

  function savePlan() {
    const form = $('#planForm');
    const title = form.elements.title.value.trim();
    if (!title) {
      form.elements.title.classList.add('is-invalid');
      return;
    }
    form.elements.title.classList.remove('is-invalid');

    const planType = form.elements.type.value;
    const planData = {
      title,
      type: planType,
      startDate: form.elements.startDate.value || null,
      endDate: form.elements.endDate.value || null,
      goals: tempGoals,
    };

    // 假期计划：添加类别和假期名称
    if (planType === 'break') {
      planData.category = form.elements.category.value;
      planData.breakName = _tempBreakName || null;
    }

    if (editingPlanId) {
      PlanManager.update(editingPlanId, planData);
      Toast.show('计划已更新');
      const modal = bootstrap.Modal.getInstance($('#planModal'));
      if (modal) modal.hide();
      // 如果正在查看该计划的视图，刷新
      if (_currentPlanId === editingPlanId) {
        setTimeout(() => openPlanView(editingPlanId), 300);
      } else {
        setTimeout(() => Views.render(), 300);
      }
    } else {
      const newPlan = PlanManager.add(planData);
      // 周计划自动初始化时间段
      if (planType === 'week') {
        const weekStart = newPlan.startDate
          ? DateUtil.getWeekStart(new Date(newPlan.startDate))
          : DateUtil.getWeekStart(new Date());
        PlanManager.initWeekSlots(newPlan.id, weekStart);
      }
      Toast.show('计划已创建');
      const modal = bootstrap.Modal.getInstance($('#planModal'));
      if (modal) modal.hide();
      // 自动打开新创建的计划视图
      setTimeout(() => openPlanView(newPlan.id), 300);
    }

    updateSidebarInfo();
  }

  async function deletePlan() {
    if (!editingPlanId) return;
    if (!await showConfirm('确定删除此计划？')) return;
    PlanManager.remove(editingPlanId);
    Toast.show('计划已删除', 'warning');
    bootstrap.Modal.getInstance($('#planModal')).hide();
    Views.render();
    updateSidebarInfo();
  }

  async function deletePlanFromView(planId) {
    if (!await showConfirm('确定删除此计划？')) return;
    PlanManager.remove(planId);
    Toast.show('计划已删除', 'warning');
    Views.setView('week');
    Views.render();
    updateSidebarInfo();
  }

  function getPlanToolbarHTML(planId) {
    return `
      <div class="d-flex justify-content-between align-items-center mb-3">
        <button class="btn btn-outline-secondary btn-sm" onclick="App.openPlanView()">
          <i class="bi bi-arrow-left me-1"></i>返回列表
        </button>
        <div class="d-flex gap-2">
          <button class="btn btn-outline-primary btn-sm" onclick="App.openPlanDetail('${planId}')">
            <i class="bi bi-pencil me-1"></i>编辑
          </button>
          <button class="btn btn-outline-danger btn-sm" onclick="App.deletePlanFromView('${planId}')">
            <i class="bi bi-trash me-1"></i>删除
          </button>
        </div>
      </div>
    `;
  }

  function addGoalToPlan() {
    const input = $('#goalInput');
    const text = input.value.trim();
    if (!text) return;
    tempGoals.push({
      id: generateId('g'),
      text,
      done: false,
    });
    input.value = '';
    renderGoalList();
  }

  function toggleGoal(goalId) {
    const goal = tempGoals.find(g => g.id === goalId);
    if (goal) {
      goal.done = !goal.done;
      renderGoalList();
    }
  }

  function removeGoal(goalId) {
    tempGoals = tempGoals.filter(g => g.id !== goalId);
    renderGoalList();
  }

  function renderGoalList() {
    const container = $('#goalList');
    if (!container) return;
    if (tempGoals.length === 0) {
      container.innerHTML = '<p class="text-muted small">暂无目标</p>';
      return;
    }
    container.innerHTML = tempGoals.map(g => `
      <div class="d-flex align-items-center mb-1">
        <button class="btn btn-sm p-0 me-2" onclick="App.toggleGoal('${g.id}')">
          <i class="bi ${g.done ? 'bi-check-circle-fill text-success' : 'bi-circle'}"></i>
        </button>
        <span class="flex-grow-1 ${g.done ? 'text-decoration-line-through text-muted' : ''}">${g.text}</span>
        <button class="btn btn-sm text-danger p-0" onclick="App.removeGoal('${g.id}')">
          <i class="bi bi-x"></i>
        </button>
      </div>
    `).join('');
  }

  function renderPlanListPage() {
    const container = $('#viewContent');
    if (!container) return;

    const typeConfig = {
      day:     { icon: 'bi-calendar-day',   color: '#4CAF50', label: '日计划' },
      week:    { icon: 'bi-calendar-week',  color: '#2196F3', label: '周计划' },
      month:   { icon: 'bi-calendar-month', color: '#FF9800', label: '月计划' },
      semester:{ icon: 'bi-calendar3',      color: '#9C27B0', label: '学期计划' },
      year:    { icon: 'bi-calendar-event', color: '#607D8B', label: '年计划' },
      break:   { icon: 'bi-cup-hot',        color: '#E91E63', label: '假期计划' },
    };
    const filterTypes = [
      { key: 'all', label: '全部' },
      { key: 'day', icon: 'bi-calendar-day', label: '日计划' },
      { key: 'week', icon: 'bi-calendar-week', label: '周计划' },
      { key: 'month', icon: 'bi-calendar-month', label: '月计划' },
      { key: 'semester', icon: 'bi-calendar3', label: '学期' },
      { key: 'break', icon: 'bi-cup-hot', label: '假期' },
    ];

    let plans = PlanManager.getAll();
    if (_planFilter !== 'all') {
      plans = plans.filter(p => p.type === _planFilter);
    }

    let listHtml = '';
    if (plans.length === 0) {
      const emptyMsg = _planFilter === 'all' ? '暂无计划' : '该类型暂无计划';
      listHtml = `<div class="plan-empty-state"><i class="bi bi-journal-plus"></i><h5>${emptyMsg}</h5><p>点击上方按钮创建你的第一个计划</p></div>`;
    } else {
      listHtml = '<div class="plan-grid">';
      listHtml += plans.map(p => {
        const progress = PlanManager.getProgress(p.id);
        const tc = typeConfig[p.type] || { icon: 'bi-calendar', color: '#999', label: '?' };

        let dateRange = '';
        if (p.startDate) {
          const s = DateUtil.format(p.startDate, 'MM/DD');
          const e = p.endDate ? DateUtil.format(p.endDate, 'MM/DD') : '';
          dateRange = e ? `${s} ~ ${e}` : s;
        }

        let goalInfo = '';
        if (p.goals && p.goals.length > 0) {
          const done = p.goals.filter(g => g.done).length;
          goalInfo = `<i class="bi bi-check2-square me-1"></i>${done}/${p.goals.length} 目标`;
        } else if (p.slots && p.slots.length > 0) {
          const total = p.slots.reduce((s, sl) => s + (sl.tasks?.length || 0), 0);
          const done = p.slots.reduce((s, sl) => s + (sl.tasks?.filter(t => t.done).length || 0), 0);
          if (total > 0) goalInfo = `<i class="bi bi-check2-square me-1"></i>${done}/${total} 任务`;
        }

        return `
          <article class="plan-card" onclick="App.openPlanView('${p.id}')">
            <div class="plan-card-header">
              <div class="plan-card-icon" style="background:${tc.color};"><i class="bi ${tc.icon}"></i></div>
              <span class="plan-card-title">${p.title}</span>
              <span class="plan-card-type">${tc.label}</span>
            </div>
            <div class="plan-card-meta">
              <span class="plan-card-date">${dateRange || '未设置日期'}</span>
            </div>
            <div class="plan-card-progress" style="margin-top:8px;">
              <div class="plan-card-progress-bar"><div class="plan-card-progress-fill" style="width:${progress}%;background:${tc.color};"></div></div>
              <span class="plan-card-progress-text">${progress}%</span>
            </div>
            ${goalInfo ? `<div class="plan-card-goals">${goalInfo}</div>` : ''}
          </article>
        `;
      }).join('');
      listHtml += '</div>';
    }

    container.innerHTML = `
      <div class="p-4">
        <div class="d-flex align-items-center justify-content-between mb-3">
          <h5 class="fw-bold mb-0"><i class="bi bi-journal-text me-2"></i>我的计划</h5>
          <button class="btn btn-primary btn-sm rounded-pill" onclick="App.openPlanModal()"><i class="bi bi-plus-lg me-1"></i>新建计划</button>
        </div>
        <div class="plan-filter-tabs">
          ${filterTypes.map(f => `
            <button class="plan-filter-btn ${_planFilter === f.key ? 'active' : ''}" data-type="${f.key}" onclick="App.filterPlans('${f.key}')">
              ${f.icon ? `<i class="bi ${f.icon} me-1"></i>${f.label}` : f.label}
            </button>
          `).join('')}
        </div>
        ${listHtml}
      </div>
    `;
  }

  function filterPlans(type) {
    _planFilter = type;
    renderPlanListPage();
  }

  // ===== 周计划管理 =====
  function openWeekPlan(planId) {
    // 切换到周计划视图
    Views.setView('weekPlan');
    Views.renderWeekPlan($('#viewContent'), planId);
    // 更新导航标题
    const plan = PlanManager.getById(planId);
    if (plan) {
      $('#viewTitle').textContent = plan.title;
    }
    // 更新视图按钮状态
    $$('.view-btn').forEach(b => b.classList.remove('active'));
  }

  function previewWeekPlan() {
    if (!editingPlanId) return;
    // 先保存当前编辑
    const form = $('#planForm');
    const title = form.elements.title.value.trim();
    if (title) {
      const planData = {
        title,
        type: form.elements.type.value,
        startDate: form.elements.startDate.value || null,
        endDate: form.elements.endDate.value || null,
        goals: tempGoals,
      };
      PlanManager.update(editingPlanId, planData);
    }
    bootstrap.Modal.getInstance($('#planModal')).hide();
    openWeekPlan(editingPlanId);
  }

  function addWeekPlanTask(planId, slotId, hour) {
    const text = prompt('输入任务内容：');
    if (!text || !text.trim()) return;
    PlanManager.addSlotTask(planId, slotId, text.trim(), hour);
    Views.renderWeekPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  function toggleWeekPlanTask(planId, slotId, taskId) {
    PlanManager.toggleSlotTask(planId, slotId, taskId);
    Views.renderWeekPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  function removeWeekPlanTask(planId, slotId, taskId) {
    PlanManager.removeSlotTask(planId, slotId, taskId);
    Views.renderWeekPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  // ===== 假期分类 =====
  function openBreakCategory(category, breakName) {
    // 打开新建计划模态框，预设类别和假期名称
    openPlanModal({
      type: 'break',
      category: category,
      breakName: breakName,
    });
  }

  // ===== 计划视图路由 =====
  function openPlanView(planId) {
    const plan = planId ? PlanManager.getById(planId) : null;
    if (!plan) {
      _currentPlanId = null;
      Views.setView('planDetail');
      renderPlanListPage();
      return;
    }

    _currentPlanId = planId;
    Views.setView('planDetail');

    // 更新导航标题
    const viewTitle = $('#viewTitle');
    if (viewTitle) viewTitle.textContent = plan.title;

    // 清除视图按钮选中状态
    $$('.view-btn').forEach(b => b.classList.remove('active'));

    // 获取容器
    const container = $('#viewContent');
    if (!container) return;

    // 根据计划类型渲染不同视图
    switch (plan.type) {
      case 'day':
        Views.renderDayPlan(container, planId);
        break;
      case 'week':
        Views.renderWeekPlan(container, planId);
        break;
      case 'month':
        Views.renderMonthPlan(container, planId);
        break;
      case 'semester':
      case 'year':
      case 'winter':
      case 'summer':
        Views.renderKanbanPlan(container, planId);
        break;
      default:
        Views.renderKanbanPlan(container, planId);
    }
  }

  // ===== 日计划管理 =====
  function addDayPlanTask(planId, hour) {
    const text = prompt('输入任务内容：');
    if (!text || !text.trim()) return;
    const task = {
      id: generateId('dt'),
      text: text.trim(),
      hour,
      done: false,
    };
    const plan = PlanManager.getById(planId);
    if (!plan) return;
    if (!plan.slots) plan.slots = [];
    let slot = plan.slots.find(s => s.hour === hour);
    if (!slot) {
      slot = { id: generateId('slot'), hour, tasks: [] };
      plan.slots.push(slot);
    }
    slot.tasks.push(task);
    PlanManager.update(planId, { slots: plan.slots });
    Views.renderDayPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  function toggleDayPlanTask(planId, hour, taskId) {
    const plan = PlanManager.getById(planId);
    if (!plan || !plan.slots) return;
    const slot = plan.slots.find(s => s.hour === hour);
    if (!slot) return;
    const task = slot.tasks.find(t => t.id === taskId);
    if (!task) return;
    task.done = !task.done;
    PlanManager.update(planId, { slots: plan.slots });
    Views.renderDayPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  function removeDayPlanTask(planId, hour, taskId) {
    const plan = PlanManager.getById(planId);
    if (!plan || !plan.slots) return;
    const slot = plan.slots.find(s => s.hour === hour);
    if (!slot) return;
    slot.tasks = slot.tasks.filter(t => t.id !== taskId);
    PlanManager.update(planId, { slots: plan.slots });
    Views.renderDayPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  // ===== 月计划管理 =====
  function addMonthPlanTask(planId, dateStr) {
    const text = prompt('输入任务内容：');
    if (!text || !text.trim()) return;
    const task = {
      id: generateId('mt'),
      text: text.trim(),
      date: dateStr,
      done: false,
    };
    const plan = PlanManager.getById(planId);
    if (!plan) return;
    if (!plan.slots) plan.slots = [];
    let slot = plan.slots.find(s => s.date === dateStr);
    if (!slot) {
      slot = { id: generateId('slot'), date: dateStr, tasks: [] };
      plan.slots.push(slot);
    }
    slot.tasks.push(task);
    PlanManager.update(planId, { slots: plan.slots });
    Views.renderMonthPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  function toggleMonthPlanTask(planId, dateStr, taskId) {
    const plan = PlanManager.getById(planId);
    if (!plan || !plan.slots) return;
    const slot = plan.slots.find(s => s.date === dateStr);
    if (!slot) return;
    const task = slot.tasks.find(t => t.id === taskId);
    if (!task) return;
    task.done = !task.done;
    PlanManager.update(planId, { slots: plan.slots });
    Views.renderMonthPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  function removeMonthPlanTask(planId, dateStr, taskId) {
    const plan = PlanManager.getById(planId);
    if (!plan || !plan.slots) return;
    const slot = plan.slots.find(s => s.date === dateStr);
    if (!slot) return;
    slot.tasks = slot.tasks.filter(t => t.id !== taskId);
    PlanManager.update(planId, { slots: plan.slots });
    Views.renderMonthPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  // ===== 看板计划管理 =====
  function addKanbanTask(planId, status) {
    const text = prompt('输入任务内容：');
    if (!text || !text.trim()) return;
    const task = {
      id: generateId('kt'),
      text: text.trim(),
      status,
      createdAt: new Date().toISOString(),
    };
    const plan = PlanManager.getById(planId);
    if (!plan) return;
    if (!plan.goals) plan.goals = [];
    plan.goals.push(task);
    PlanManager.update(planId, { goals: plan.goals });
    Views.renderKanbanPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  function moveKanbanTask(planId, taskId, newStatus) {
    const plan = PlanManager.getById(planId);
    if (!plan || !plan.goals) return;
    const task = plan.goals.find(t => t.id === taskId);
    if (!task) return;
    task.status = newStatus;
    PlanManager.update(planId, { goals: plan.goals });
    Views.renderKanbanPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  function removeKanbanTask(planId, taskId) {
    const plan = PlanManager.getById(planId);
    if (!plan || !plan.goals) return;
    plan.goals = plan.goals.filter(t => t.id !== taskId);
    PlanManager.update(planId, { goals: plan.goals });
    Views.renderKanbanPlan($('#viewContent'), planId);
    updateSidebarInfo();
  }

  // ===== 感想管理 =====
  let editingJournalId = null;
  let tempMediaIds = [];
  let tempTags = [];

  function openJournalModal(defaults = {}) {
    editingJournalId = null;
    tempMediaIds = [];
    tempTags = [];
    const form = $('#journalForm');
    form.reset();
    $('#journalModalTitle').textContent = '写感想';
    $('#journalDeleteBtn').classList.add('d-none');
    $('#mediaPreviewList').innerHTML = '';
    $('#tagList').innerHTML = '';

    form.elements.date.value = defaults.date || DateUtil.format(new Date(), 'YYYY-MM-DD');
    if (defaults.mood) form.elements.mood.value = defaults.mood;

    const modal = new bootstrap.Modal($('#journalModal'));
    modal.show();
  }

  function openJournalDetail(id) {
    const journal = JournalManager.getById(id);
    if (!journal) return;
    editingJournalId = id;
    tempMediaIds = [...(journal.mediaIds || [])];
    tempTags = [...(journal.tags || [])];

    const form = $('#journalForm');
    form.elements.date.value = journal.date || '';
    form.elements.mood.value = journal.mood || 'normal';
    form.elements.title.value = journal.title || '';
    form.elements.content.value = journal.content || '';

    $('#journalModalTitle').textContent = '编辑感想';
    $('#journalDeleteBtn').classList.remove('d-none');

    renderMediaPreview();
    renderTagList();
    const modal = new bootstrap.Modal($('#journalModal'));
    modal.show();
  }

  async function saveJournal() {
    const form = $('#journalForm');
    const date = form.elements.date.value;
    if (!date) {
      form.elements.date.classList.add('is-invalid');
      return;
    }
    form.elements.date.classList.remove('is-invalid');

    const journalData = {
      date,
      mood: form.elements.mood.value,
      title: form.elements.title.value.trim(),
      content: form.elements.content.value.trim(),
      mediaIds: tempMediaIds,
      tags: tempTags,
    };

    if (editingJournalId) {
      JournalManager.update(editingJournalId, journalData);
      Toast.show('感想已更新');
    } else {
      JournalManager.add(journalData);
      Toast.show('感想已保存');
    }

    bootstrap.Modal.getInstance($('#journalModal')).hide();
    Views.render();
    updateSidebarInfo();
  }

  async function deleteJournal() {
    if (!editingJournalId) return;
    if (!await showConfirm('确定删除此感想？')) return;

    // 删除关联的媒体文件
    await MediaDB.removeByJournalId(editingJournalId);
    JournalManager.remove(editingJournalId);

    Toast.show('感想已删除', 'warning');
    bootstrap.Modal.getInstance($('#journalModal')).hide();
    Views.render();
    updateSidebarInfo();
  }

  async function handleMediaUpload(e) {
    const files = Array.from(e.target.files);
    for (const file of files) {
      if (file.size > 50 * 1024 * 1024) {
        Toast.show('文件大小不能超过 50MB', 'danger');
        continue;
      }
      try {
        const mediaId = await MediaDB.addFile(file, editingJournalId || 'temp');
        tempMediaIds.push(mediaId);
      } catch (err) {
        Toast.show('文件上传失败', 'danger');
      }
    }
    renderMediaPreview();
    e.target.value = '';
  }

  async function renderMediaPreview() {
    const container = $('#mediaPreviewList');
    if (!container) return;

    if (tempMediaIds.length === 0) {
      _releaseBlobUrls();
      container.innerHTML = '';
      return;
    }

    _releaseBlobUrls();
    let html = '<div class="media-preview-grid">';
    for (const mediaId of tempMediaIds) {
      try {
        const file = await MediaDB.get(mediaId);
        if (!file) continue;
        const url = URL.createObjectURL(file.blob);
        _trackBlobUrl(url);
        if (file.type === 'image') {
          html += `
            <div class="media-preview-item">
              <img src="${url}" alt="${file.name}">
              <button type="button" class="media-remove-btn" onclick="App.removeMedia('${mediaId}')">
                <i class="bi bi-x"></i>
              </button>
            </div>
          `;
        } else {
          html += `
            <div class="media-preview-item">
              <video src="${url}" controls></video>
              <button type="button" class="media-remove-btn" onclick="App.removeMedia('${mediaId}')">
                <i class="bi bi-x"></i>
              </button>
            </div>
          `;
        }
      } catch (err) {
        console.error('加载媒体文件失败:', err);
      }
    }
    html += '</div>';
    container.innerHTML = html;
  }

  async function removeMedia(mediaId) {
    tempMediaIds = tempMediaIds.filter(id => id !== mediaId);
    await MediaDB.remove(mediaId);
    renderMediaPreview();
  }

  // ===== 标签管理 =====
  function addTag() {
    const input = $('#tagInput');
    const tag = input.value.trim();
    if (!tag) return;
    if (tempTags.includes(tag)) {
      Toast.show('标签已存在', 'warning');
      return;
    }
    tempTags.push(tag);
    input.value = '';
    renderTagList();
  }

  function removeTag(tag) {
    tempTags = tempTags.filter(t => t !== tag);
    renderTagList();
  }

  function renderTagList() {
    const container = $('#tagList');
    if (!container) return;
    if (tempTags.length === 0) {
      container.innerHTML = '';
      return;
    }
    container.innerHTML = tempTags.map(t => `
      <span class="tag-badge">
        #${t}
        <button type="button" class="tag-remove" onclick="App.removeTag('${t}')">
          <i class="bi bi-x"></i>
        </button>
      </span>
    `).join('');
  }

  async function updateJournalList() {
    const journals = JournalManager.getAll().slice(0, 3);
    const container = $('#journalList');
    if (!container) return;
    if (journals.length === 0) {
      container.innerHTML = '<p class="text-muted small text-center py-2">暂无感想</p>';
      return;
    }

    const moodIcons = {
      happy: '😊', normal: '😐', tired: '😫', excited: '🤩', sad: '😢', angry: '😠',
    };

    container.innerHTML = journals.map(j => `
      <div class="journal-mini-card" onclick="App.openJournalDetail('${j.id}')">
        <div class="journal-mini-header">
          <span class="journal-mini-date">${j.date}</span>
          <span class="journal-mini-mood">${moodIcons[j.mood] || '😐'}</span>
        </div>
        <div class="journal-mini-title">${j.title || '无标题'}</div>
        ${(j.tags && j.tags.length > 0) ? `
          <div class="journal-mini-tags">
            ${j.tags.slice(0, 2).map(t => `<span class="journal-mini-tag">#${t}</span>`).join('')}
            ${j.tags.length > 2 ? `<span class="journal-mini-tag">+${j.tags.length - 2}</span>` : ''}
          </div>
        ` : ''}
      </div>
    `).join('');
  }

  // ===== 感想时间线视图 =====
  function renderJournalTimeline(container) {
    const journals = JournalManager.getAll();
    if (journals.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <i class="bi bi-journal-text"></i>
          <p>还没有感想，开始记录吧</p>
          <button class="btn btn-primary" onclick="App.openJournalModal()">
            <i class="bi bi-plus me-2"></i>写感想
          </button>
        </div>
      `;
      return;
    }

    // 按日期分组
    const grouped = {};
    journals.forEach(j => {
      if (!grouped[j.date]) grouped[j.date] = [];
      grouped[j.date].push(j);
    });

    const moodIcons = {
      happy: '😊', normal: '😐', tired: '😫', excited: '🤩', sad: '😢', angry: '😠',
    };

    let html = '<div class="journal-timeline">';
    Object.entries(grouped).forEach(([date, items]) => {
      const d = new Date(date);
      const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];

      html += `
        <div class="timeline-day">
          <div class="timeline-date">
            <div class="timeline-date-main">${d.getDate()}</div>
            <div class="timeline-date-sub">${weekday}</div>
          </div>
          <div class="timeline-line"></div>
          <div class="timeline-items">
            ${items.map(j => `
              <article class="timeline-card" onclick="App.openJournalDetail('${j.id}')">
                <div class="timeline-card-header">
                  <span class="timeline-card-mood">${moodIcons[j.mood] || '😐'}</span>
                  <span class="timeline-card-title">${j.title || '无标题'}</span>
                  <span class="timeline-card-time">${j.date}</span>
                </div>
                <div class="timeline-card-content">${j.content ? j.content.slice(0, 100) + (j.content.length > 100 ? '...' : '') : ''}</div>
                ${(j.tags && j.tags.length > 0) ? `
                  <div class="timeline-card-tags">
                    ${j.tags.map(t => `<span class="timeline-tag">#${t}</span>`).join('')}
                  </div>
                ` : ''}
                ${(j.mediaIds && j.mediaIds.length > 0) ? `
                  <div class="timeline-card-media">
                    <i class="bi bi-image me-1"></i>${j.mediaIds.length} 个文件
                  </div>
                ` : ''}
              </article>
            `).join('')}
          </div>
        </div>
      `;
    });
    html += '</div>';

    container.innerHTML = html;
  }

  // ===== 情绪统计视图 =====
  function renderMoodStats(container) {
    const stats = JournalManager.getMoodStats(30);
    const trend = JournalManager.getMoodTrend(30);
    const moods = JournalManager.MOODS;

    // 计算总天数
    const totalDays = Object.values(stats).reduce((a, b) => a + b, 0);

    let html = `
      <div class="mood-stats-view">
        <div class="mood-stats-header mb-4">
          <h5><i class="bi bi-emoji-smile me-2"></i>情绪追踪</h5>
          <p class="text-muted">最近 30 天的心情记录</p>
        </div>

        <div class="row g-3 mb-4">
          <div class="col-md-6">
            <div class="card">
              <div class="card-header">心情分布</div>
              <div class="card-body">
                ${Object.entries(stats).map(([mood, count]) => {
                  const info = moods[mood];
                  const pct = totalDays > 0 ? Math.round((count / totalDays) * 100) : 0;
                  return `
                    <div class="mood-bar-item mb-2">
                      <div class="d-flex justify-content-between mb-1">
                        <span>${info.icon} ${info.label}</span>
                        <span class="text-muted">${count} 天 (${pct}%)</span>
                      </div>
                      <div class="progress" style="height: 8px;">
                        <div class="progress-bar" style="width: ${pct}%; background-color: ${info.color}"></div>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </div>
          <div class="col-md-6">
            <div class="card">
              <div class="card-header">心情趋势</div>
              <div class="card-body">
                <canvas id="moodTrendChart"></canvas>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    container.innerHTML = html;

    // 渲染趋势图
    setTimeout(() => {
      const ctx = document.getElementById('moodTrendChart');
      if (!ctx) return;

      const labels = trend.map(t => t.date.slice(5));
      const data = trend.map(t => t.value);

      new Chart(ctx, {
        type: 'line',
        data: {
          labels,
          datasets: [{
            label: '心情指数',
            data,
            borderColor: '#4CAF50',
            backgroundColor: 'rgba(76, 175, 80, 0.1)',
            fill: true,
            tension: 0.4,
            spanGaps: true,
          }],
        },
        options: {
          responsive: true,
          scales: {
            y: {
              min: 0,
              max: 5,
              ticks: {
                callback: v => ['', '😢', '😫', '😐', '😊', '🤩'][v] || '',
              },
            },
          },
          plugins: {
            legend: { display: false },
          },
        },
      });
    }, 50);
  }

  // ===== 照片墙视图 =====
  async function renderMediaWall(container) {
    const journals = JournalManager.getAll().filter(j => j.mediaIds && j.mediaIds.length > 0);

    if (journals.length === 0) {
      _releaseBlobUrls();
      container.innerHTML = `
        <div class="empty-state">
          <i class="bi bi-images"></i>
          <p>还没有照片/视频</p>
        </div>
      `;
      return;
    }

    _releaseBlobUrls();
    let html = '<div class="media-wall-header mb-3"><h5><i class="bi bi-images me-2"></i>照片墙</h5></div>';
    html += '<div class="media-wall-grid">';

    for (const journal of journals) {
      for (const mediaId of journal.mediaIds) {
        try {
          const file = await MediaDB.get(mediaId);
          if (!file) continue;
          const url = URL.createObjectURL(file.blob);
          _trackBlobUrl(url);
          if (file.type === 'image') {
            html += `
              <div class="media-wall-item" onclick="App.openJournalDetail('${journal.id}')">
                <img src="${url}" alt="${file.name}" loading="lazy">
                <div class="media-wall-overlay">
                  <span>${journal.date}</span>
                </div>
              </div>
            `;
          } else {
            html += `
              <div class="media-wall-item" onclick="App.openJournalDetail('${journal.id}')">
                <video src="${url}" muted></video>
                <div class="media-wall-overlay">
                  <span>${journal.date}</span>
                </div>
              </div>
            `;
          }
        } catch (err) {
          console.error('加载媒体失败:', err);
        }
      }
    }

    html += '</div>';
    container.innerHTML = html;
  }

  // ===== 感想视图路由 =====
  function openJournalView(viewType) {
    _releaseBlobUrls();
    const container = $('#viewContent');
    if (!container) return;

    // 设置视图标题
    const titles = {
      timeline: '感想时间线',
      mood: '情绪统计',
      media: '照片墙',
    };
    $('#viewTitle').textContent = titles[viewType] || '感想';

    // 清除视图按钮选中状态
    $$('.view-btn').forEach(b => b.classList.remove('active'));

    // 渲染对应视图
    switch (viewType) {
      case 'timeline':
        renderJournalTimeline(container);
        break;
      case 'mood':
        renderMoodStats(container);
        break;
      case 'media':
        renderMediaWall(container);
        break;
    }
  }

  // ===== 番茄钟 =====
  function togglePomodoro(taskId = null) {
    const state = PomodoroTimer.getDisplayState();
    if (state.status === 'paused') {
      PomodoroTimer.resume();
    } else if (state.isActive) {
      PomodoroTimer.pause();
    } else {
      // 选择绑定任务
      if (!taskId) {
        const tasks = TaskManager.getAll().filter(t => t.status === 'todo' || t.status === 'doing' || t.status === 'overdue');
        if (tasks.length > 0) {
          showTaskPicker(tasks, (picked) => {
            PomodoroTimer.start(picked);
          });
          return;
        }
      }
      PomodoroTimer.start(taskId);
    }
  }

  function showTaskPicker(tasks, callback) {
    const html = `
      <div class="list-group">
        <button class="list-group-item list-group-item-action" onclick="App._pickTask(null)">
          <i class="bi bi-x-circle me-2"></i>不绑定任务
        </button>
        ${tasks.map(t => `
          <button class="list-group-item list-group-item-action" onclick="App._pickTask('${t.id}')">
            <i class="bi bi-bookmark me-2"></i>${t.title}
          </button>
        `).join('')}
      </div>
    `;
    showModal('选择关联任务', html);
    _pickTaskCallback = callback;
  }

  function _pickTask(taskId) {
    closeAllModals();
    if (_pickTaskCallback) {
      _pickTaskCallback(taskId);
      _pickTaskCallback = null;
    }
  }

  function openPomodoroSettings() {
    const config = PomodoroTimer.getConfig();
    const formatHours = (mins) => (mins / 60).toFixed(mins % 60 === 0 ? 0 : 1);

    // 读取自定义鼓励语
    const saved = Storage.get(Storage.KEYS.POMODORO_CONFIG);
    const cq = saved?.customQuotes || {};
    const renderQuoteList = (tier, arr) => {
      const list = (arr && arr.length > 0) ? arr : celebrationQuotes[tier];
      return list.map((q, i) => `
        <div class="quote-item">
          <input type="text" class="form-control form-control-sm quote-input" data-tier="${tier}" value="${q.replace(/"/g, '&quot;')}">
          <button type="button" class="btn btn-sm btn-outline-danger quote-remove" onclick="App.removeQuote(this)">
            <i class="bi bi-x"></i>
          </button>
        </div>
      `).join('');
    };

    const html = `
      <form id="pomodoroSettingsForm" onsubmit="App.savePomodoroSettings(event)">
        <h6 class="text-muted mb-2"><i class="bi bi-clock me-1"></i>时间设置</h6>
        <div class="mb-3">
          <label class="form-label">专注时长（分钟）</label>
          <input type="number" class="form-control" name="focusMinutes" value="${config.focusMinutes}" min="1" max="120" required>
        </div>
        <div class="mb-3">
          <label class="form-label">短休息时长（分钟）</label>
          <input type="number" class="form-control" name="shortBreakMinutes" value="${config.shortBreakMinutes}" min="1" max="30" required>
        </div>
        <div class="mb-3">
          <label class="form-label">长休息时长（分钟）</label>
          <input type="number" class="form-control" name="longBreakMinutes" value="${config.longBreakMinutes}" min="1" max="60" required>
        </div>
        <div class="mb-3">
          <label class="form-label">循环几次后长休息</label>
          <input type="number" class="form-control" name="cyclesBeforeLong" value="${config.cyclesBeforeLong}" min="1" max="10" required>
        </div>
        <hr>
        <h6 class="text-muted mb-2"><i class="bi bi-bullseye me-1"></i>目标时长设置</h6>
        <div class="mb-3">
          <label class="form-label">今日专注目标（小时）</label>
          <input type="number" class="form-control" name="dailyGoalHours" value="${formatHours(config.dailyGoalMinutes)}" min="0.5" max="24" step="0.5" required>
        </div>
        <div class="mb-3">
          <label class="form-label">本月专注目标（小时）</label>
          <input type="number" class="form-control" name="monthlyGoalHours" value="${formatHours(config.monthlyGoalMinutes)}" min="1" max="1000" step="1" required>
        </div>
        <div class="mb-3">
          <label class="form-label">本学期专注目标（小时）</label>
          <input type="number" class="form-control" name="semesterGoalHours" value="${formatHours(config.semesterGoalMinutes)}" min="1" max="10000" step="1" required>
        </div>
        <hr>
        <div class="quotes-editor-toggle" onclick="this.nextElementSibling.classList.toggle('show');this.classList.toggle('open')">
          <h6 class="mb-0"><i class="bi bi-chat-quote me-1"></i>自定义鼓励语 <i class="bi bi-chevron-down quotes-arrow"></i></h6>
          <small class="text-muted">番茄钟完成后显示的鼓励文字</small>
        </div>
        <div class="quotes-editor-body">
          <div class="mb-3">
            <label class="form-label fw-bold"><span class="badge bg-secondary">低进度</span> 专注不足30%</label>
            <div class="quotes-list" id="quotesLow">${renderQuoteList('low', cq.low)}</div>
            <button type="button" class="btn btn-sm btn-outline-primary mt-1" onclick="App.addQuote('low')">
              <i class="bi bi-plus me-1"></i>添加一句
            </button>
          </div>
          <div class="mb-3">
            <label class="form-label fw-bold"><span class="badge bg-primary">中进度</span> 专注30%-70%</label>
            <div class="quotes-list" id="quotesMid">${renderQuoteList('mid', cq.mid)}</div>
            <button type="button" class="btn btn-sm btn-outline-primary mt-1" onclick="App.addQuote('mid')">
              <i class="bi bi-plus me-1"></i>添加一句
            </button>
          </div>
          <div class="mb-3">
            <label class="form-label fw-bold"><span class="badge bg-warning text-dark">高进度</span> 专注超过70%</label>
            <div class="quotes-list" id="quotesHigh">${renderQuoteList('high', cq.high)}</div>
            <button type="button" class="btn btn-sm btn-outline-primary mt-1" onclick="App.addQuote('high')">
              <i class="bi bi-plus me-1"></i>添加一句
            </button>
          </div>
          <button type="button" class="btn btn-sm btn-outline-secondary" onclick="App.resetQuotes()">
            <i class="bi bi-arrow-counterclockwise me-1"></i>恢复默认鼓励语
          </button>
        </div>
        <hr>
        <div class="text-end">
          <button type="button" class="btn btn-secondary btn-sm me-2" onclick="App.resetPomodoroSettings()">恢复全部默认</button>
          <button type="submit" class="btn btn-primary btn-sm">保存</button>
        </div>
      </form>
    `;
    showModal('番茄钟设置', html);
  }

  function savePomodoroSettings(e) {
    e.preventDefault();
    const form = $('#pomodoroSettingsForm');
    const newConfig = {
      focusMinutes: parseInt(form.elements.focusMinutes.value),
      shortBreakMinutes: parseInt(form.elements.shortBreakMinutes.value),
      longBreakMinutes: parseInt(form.elements.longBreakMinutes.value),
      cyclesBeforeLong: parseInt(form.elements.cyclesBeforeLong.value),
      dailyGoalMinutes: Math.round(parseFloat(form.elements.dailyGoalHours.value) * 60),
      monthlyGoalMinutes: Math.round(parseFloat(form.elements.monthlyGoalHours.value) * 60),
      semesterGoalMinutes: Math.round(parseFloat(form.elements.semesterGoalHours.value) * 60),
    };
    PomodoroTimer.updateConfig(newConfig);

    // 保存自定义鼓励语
    const collectQuotes = (tier) => {
      const inputs = form.querySelectorAll(`.quote-input[data-tier="${tier}"]`);
      const arr = [];
      inputs.forEach(inp => {
        const v = inp.value.trim();
        if (v) arr.push(v);
      });
      return arr;
    };
    const customQuotes = {
      low: collectQuotes('low'),
      mid: collectQuotes('mid'),
      high: collectQuotes('high'),
    };
    Storage.update(Storage.KEYS.POMODORO_CONFIG, cfg => {
      cfg.customQuotes = customQuotes;
      return cfg;
    });

    closeAllModals();
    Toast.show('番茄钟设置已保存');
  }

  function resetPomodoroSettings() {
    PomodoroTimer.updateConfig(PomodoroTimer.DEFAULT_CONFIG);
    Storage.update(Storage.KEYS.POMODORO_CONFIG, cfg => {
      cfg.customQuotes = { low: [], mid: [], high: [] };
      return cfg;
    });
    closeAllModals();
    Toast.show('已恢复默认设置');
  }

  // ===== 搜索 =====
  function showSearchResults(results) {
    const container = $('#searchResults');
    if (!container) return;
    if (results.length === 0) {
      container.innerHTML = '<div class="p-3 text-muted small">未找到匹配任务</div>';
    } else {
      container.innerHTML = results.slice(0, 10).map(t =>
        `<a class="dropdown-item" href="#" onclick="event.preventDefault(); App.openTaskDetail('${t.id}')">
          <i class="bi ${STATUS_COLORS[t.status] ? 'bi-circle-fill text-' + STATUS_COLORS[t.status] : 'bi-circle'} me-2"></i>${t.title}
        </a>`
      ).join('');
    }
    container.classList.remove('d-none');
  }

  // ===== 数据导入导出 =====
  function exportData() {
    const data = Storage.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `studyplan_backup_${DateUtil.format(new Date(), 'YYYYMMDD_HHmm')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    Toast.show('数据已导出');
  }

  function importData(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = Storage.importAll(ev.target.result);
      if (result.ok) {
        Toast.show('数据导入成功');
        Views.render();
        updateSidebarInfo();
      } else {
        Toast.show('导入失败: ' + result.message, 'danger');
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // 重置 input
  }

  // ===== 通用模态框 =====
  function showModal(title, bodyHtml) {
    const modal = $('#genericModal');
    $('#genericModalTitle').textContent = title;
    $('#genericModalBody').innerHTML = bodyHtml;
    const bsModal = new bootstrap.Modal(modal);
    bsModal.show();
  }

  function closeAllModals() {
    $$('.modal.show').forEach(m => {
      const inst = bootstrap.Modal.getInstance(m);
      if (inst) inst.hide();
    });
  }

  // ===== 番茄钟庆祝 · 全屏烟花版 =====
  const celebrationQuotes = {
    low: [
      '"好的开始是成功的一半，继续加油！"',
      '"刚热身呢，你的潜力远不止于此 💪"',
      '"每一分钟都是在为未来铺路"',
      '"起步就是胜利，保持节奏 🌱"',
    ],
    mid: [
      '"状态不错，你正在变得更强！"',
      '"稳扎稳打，你比想象中更优秀 ⚡"',
      '"专注的你，闪闪发光 ✨"',
      '"坚持就是胜利，你已经很棒了！"',
    ],
    high: [
      '"今天的王者就是你！🔥"',
      '"学霸模式已启动，无人能挡！"',
      '"这个效率，未来的你会感谢现在 🚀"',
      '"今天的努力，未来的收获 💎"',
      '"极致专注，你就是传说！🌟"',
    ],
  };

  function getDynamicQuote(progress) {
    const saved = Storage.get(Storage.KEYS.POMODORO_CONFIG);
    const custom = saved?.customQuotes;
    const tier = progress >= 70 ? 'high' : progress >= 30 ? 'mid' : 'low';
    const pool = (custom?.[tier]?.length > 0) ? custom[tier] : celebrationQuotes[tier];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // ===== Canvas 烟花系统 =====
  let _fireworksCanvas = null;
  let _fireworksCtx = null;
  let _fwParticles = [];
  let _fwStars = [];
  let _fwAnimId = null;
  let _ringTimer = null;
  let _fwLaunched = false;

  const FW_COLORS = ['#ff6b6b','#feca57','#48dbfb','#ff9ff3','#54a0ff','#5f27cd','#01a3a4','#ffd700','#ff9800','#e91e63','#00e676','#ff5722'];

  class FWParticle {
    constructor(x, y, color, isRocket) {
      this.x = x;
      this.y = y;
      this.color = color;
      this.isRocket = isRocket;
      if (isRocket) {
        this.vx = (Math.random() - 0.5) * 2;
        this.vy = -(8 + Math.random() * 6);
        this.gravity = 0.05;
        this.friction = 0.99;
        this.alpha = 1;
        this.decay = 0.015 + Math.random() * 0.005;
        this.size = 2.5;
        this.trail = [];
      } else {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1 + Math.random() * 6;
        this.vx = Math.cos(angle) * speed;
        this.vy = Math.sin(angle) * speed;
        this.gravity = 0.04;
        this.friction = 0.97;
        this.alpha = 1;
        this.decay = 0.008 + Math.random() * 0.012;
        this.size = 1 + Math.random() * 2.5;
        this.trail = [];
      }
    }

    update() {
      if (this.isRocket) {
        this.trail.push({ x: this.x, y: this.y, alpha: this.alpha });
        if (this.trail.length > 8) this.trail.shift();
      }
      this.vx *= this.friction;
      this.vy *= this.friction;
      this.vy += this.gravity;
      this.x += this.vx;
      this.y += this.vy;
      this.alpha -= this.decay;
    }

    draw(ctx) {
      // 拖尾
      if (this.isRocket && this.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(this.trail[0].x, this.trail[0].y);
        for (let i = 1; i < this.trail.length; i++) {
          ctx.lineTo(this.trail[i].x, this.trail[i].y);
        }
        ctx.strokeStyle = this.color;
        ctx.lineWidth = 1.5;
        ctx.globalAlpha = this.alpha * 0.4;
        ctx.stroke();
      }
      // 粒子本体
      ctx.globalAlpha = Math.max(0, this.alpha);
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fill();
      // 发光效果
      if (!this.isRocket && this.alpha > 0.3) {
        ctx.globalAlpha = this.alpha * 0.3;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    get dead() { return this.alpha <= 0; }
  }

  class FWStar {
    constructor(w, h) {
      this.x = Math.random() * w;
      this.y = Math.random() * h * 0.6;
      this.size = Math.random() * 2 + 1;
      this.alpha = Math.random() * 0.5 + 0.2;
      this.twinkleSpeed = 0.008 + Math.random() * 0.02;
      this.twinkleDir = 1;
    }

    update() {
      this.alpha += this.twinkleSpeed * this.twinkleDir;
      if (this.alpha >= 0.8) this.twinkleDir = -1;
      if (this.alpha <= 0.1) this.twinkleDir = 1;
    }

    draw(ctx) {
      ctx.globalAlpha = this.alpha;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function fwInitCanvas() {
    _fireworksCanvas = $('#celebrationCanvas');
    _fireworksCtx = _fireworksCanvas.getContext('2d');
    _fwParticles = [];
    _fwStars = [];
    _fwLaunched = false;
    fwResize();
    const w = _fireworksCanvas.width;
    const h = _fireworksCanvas.height;
    for (let i = 0; i < 80; i++) _fwStars.push(new FWStar(w, h));
  }

  function fwResize() {
    if (!_fireworksCanvas) return;
    _fireworksCanvas.width = window.innerWidth;
    _fireworksCanvas.height = window.innerHeight;
  }

  function fwShoot() {
    if (!_fireworksCanvas) return;
    const x = _fireworksCanvas.width * (0.2 + Math.random() * 0.6);
    const y = _fireworksCanvas.height;
    const color = FW_COLORS[Math.floor(Math.random() * FW_COLORS.length)];
    _fwParticles.push(new FWParticle(x, y, color, true));
  }

  function fwExplode(x, y) {
    const color = FW_COLORS[Math.floor(Math.random() * FW_COLORS.length)];
    const count = 80 + Math.floor(Math.random() * 60);
    for (let i = 0; i < count; i++) {
      _fwParticles.push(new FWParticle(x, y, color, false));
    }
  }

  function fwLoop() {
    if (!_fireworksCtx) return;
    const ctx = _fireworksCtx;
    const w = _fireworksCanvas.width;
    const h = _fireworksCanvas.height;

    // 清空 canvas（透明底，背景图在 CSS 层）
    ctx.clearRect(0, 0, w, h);

    // 星星
    _fwStars.forEach(s => { s.update(); s.draw(ctx); });

    // 粒子
    for (let i = _fwParticles.length - 1; i >= 0; i--) {
      const p = _fwParticles[i];
      p.update();
      p.draw(ctx);
      // 火箭到达顶点爆炸
      if (p.isRocket && p.vy >= -1 && p.alpha > 0.5) {
        fwExplode(p.x, p.y);
        p.alpha = 0;
      }
      if (p.dead) _fwParticles.splice(i, 1);
    }

    _fwAnimId = requestAnimationFrame(fwLoop);
  }

  function fwStart() {
    fwInitCanvas();
    fwLoop();

    // 发射序列：共8发，间隔递减
    const delays = [300, 700, 1000, 1400, 1700, 2000, 2400, 2800];
    delays.forEach(d => setTimeout(fwShoot, d));

    // 3.5秒后发射余烬（金色小粒子缓缓飘落）
    setTimeout(() => fwSpawnEmbers(), 3500);
  }

  function fwSpawnEmbers() {
    if (!_fireworksCanvas) return;
    const w = _fireworksCanvas.width;
    const h = _fireworksCanvas.height;
    for (let i = 0; i < 240; i++) {
      const p = new FWParticle(
        Math.random() * w,
        -10 - Math.random() * 100,
        '#ffd700',
        false
      );
      p.vx = (Math.random() - 0.5) * 0.5;
      p.vy = 0.5 + Math.random() * 1;
      p.gravity = 0.005;
      p.friction = 1;
      p.decay = 0.003 + Math.random() * 0.004;
      p.size = 1 + Math.random() * 1.5;
      _fwParticles.push(p);
    }
  }

  function fwStop() {
    if (_fwAnimId) cancelAnimationFrame(_fwAnimId);
    _fwAnimId = null;
    _fwParticles = [];
    _fwStars = [];
    _fireworksCanvas = null;
    _fireworksCtx = null;
  }

  // ===== 庆祝主流程 =====
  function showCelebration(record) {
    const overlay = $('#celebrationOverlay');
    const content = $('#celebrationContent');
    const mask = $('#celebrationMask');
    const flashRing = $('#celebrationFlashRing');

    // 数据计算
    const sessionMinutes = Math.round(record.duration / 60);
    const todayStats = PomodoroTimer.getStats(1);
    const todayMinutes = Math.round(todayStats.totalSeconds / 60);
    const config = PomodoroTimer.getConfig();
    const dailyGoalMinutes = config.dailyGoalMinutes || 480;
    const progress = Math.min(100, Math.round((todayMinutes / dailyGoalMinutes) * 100));
    const goalHours = (dailyGoalMinutes / 60).toFixed(dailyGoalMinutes % 60 === 0 ? 0 : 1);
    const todayHours = Math.floor(todayMinutes / 60);
    const todayMins = todayMinutes % 60;

    // 连击
    const todaySessions = todayStats.totalSessions;
    const comboEl = $('#celebrationCombo');
    if (todaySessions >= 5) {
      comboEl.innerHTML = `<span class="combo-badge fire">🔥 连击 x${todaySessions} · 学霸模式</span>`;
    } else if (todaySessions >= 3) {
      comboEl.innerHTML = `<span class="combo-badge fire">🔥 连击 x${todaySessions}</span>`;
    } else if (todaySessions >= 2) {
      comboEl.innerHTML = `<span class="combo-badge normal">连击 x${todaySessions} · 继续保持</span>`;
    } else {
      comboEl.innerHTML = '';
    }

    // 初始化数值
    const sessionEl = $('#celebrationSessionTime');
    const todayEl = $('#celebrationTodayTotal');
    sessionEl.textContent = '0';
    todayEl.textContent = '0';

    const progressBar = $('#celebrationProgressBar');
    progressBar.style.width = '0%';
    $('#celebrationProgressText').textContent = `0 / ${goalHours} 小时`;
    $('#celebrationQuote').innerHTML = '';

    // 隐藏内容，显示 overlay
    content.classList.remove('visible');
    mask.classList.remove('active');
    flashRing.classList.remove('active');
    overlay.style.display = 'block';
    // 圆环：显示6秒后隐藏
    const rings = $$('.trophy-pulse-ring');
    rings.forEach(el => el.style.display = '');
    clearTimeout(_ringTimer);
    _ringTimer = setTimeout(() => rings.forEach(el => el.style.display = 'none'), 6000);

    // 启动 Canvas 烟花
    fwStart();

    // 时间线编排
    // 0.0s: 暗色遮罩淡入
    setTimeout(() => mask.classList.add('active'), 50);

    // 0.3s: 冲击波环 + 屏幕微震
    setTimeout(() => {
      flashRing.classList.add('active');
      overlay.classList.add('celebration-shake');
      setTimeout(() => overlay.classList.remove('celebration-shake'), 600);
    }, 300);

    // 1.0s: 内容飞入
    setTimeout(() => {
      content.classList.add('visible');
    }, 1000);

    // 1.5s: 数字滚动
    setTimeout(() => {
      animateCounter(sessionEl, sessionMinutes, 1200);
      animateCounter(todayEl, todayMinutes, 1500);
    }, 1500);

    // 2.0s: 进度条展开
    setTimeout(() => {
      progressBar.style.width = `${progress}%`;
      $('#celebrationProgressText').textContent = `${todayHours}小时${todayMins}分钟 / ${goalHours}小时`;
    }, 2000);

    // 2.5s: 打字机鼓励语
    setTimeout(() => {
      typewriterEffect($('#celebrationQuote'), getDynamicQuote(progress), 50);
    }, 2500);

    // 页面标题闪烁
    startTitleBlink();
    // 音效
    playCelebrationSound();
  }

  function closeCelebration() {
    const overlay = $('#celebrationOverlay');
    const content = $('#celebrationContent');
    const mask = $('#celebrationMask');
    const flashRing = $('#celebrationFlashRing');

    content.classList.remove('visible');
    mask.classList.remove('active');
    flashRing.classList.remove('active');
    clearTimeout(_ringTimer);
    $$('.trophy-pulse-ring').forEach(el => el.style.display = 'none');
    overlay.style.display = 'none';

    fwStop();
  }

  // 数字滚动计数器
  function animateCounter(el, target, duration) {
    if (!target || target <= 0) {
      el.textContent = formatMinutes(target);
      return;
    }
    const start = performance.now();
    const step = (now) => {
      const elapsed = now - start;
      const p = Math.min(elapsed / duration, 1);
      const eased = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
      el.textContent = formatMinutes(Math.round(eased * target));
      if (p < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = formatMinutes(target);
        el.classList.add('counting');
        setTimeout(() => el.classList.remove('counting'), 300);
      }
    };
    requestAnimationFrame(step);
  }

  function formatMinutes(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h > 0) return `${h}小时${m}分钟`;
    return `${m}分钟`;
  }

  // 打字机效果
  function typewriterEffect(el, text, speed) {
    el.innerHTML = '<span class="typewriter"></span>';
    const span = el.querySelector('.typewriter');
    let i = 0;
    const timer = setInterval(() => {
      if (i < text.length) {
        span.textContent += text.charAt(i);
        i++;
      } else {
        clearInterval(timer);
        setTimeout(() => { span.style.borderRight = 'none'; }, 1500);
      }
    }, speed);
  }

  function startTitleBlink() {
    const originalTitle = document.title;
    let count = 0;
    const interval = setInterval(() => {
      document.title = count % 2 === 0 ? '🎉 太棒了！专注完成！' : originalTitle;
      count++;
      if (count >= 20) {
        clearInterval(interval);
        document.title = originalTitle;
      }
    }, 500);
  }

  function playCelebrationSound() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      // 胜利旋律
      const melody = [
        { freq: 523.25, time: 0,    dur: 0.15 },
        { freq: 659.25, time: 0.12, dur: 0.15 },
        { freq: 783.99, time: 0.24, dur: 0.15 },
        { freq: 1046.50, time: 0.36, dur: 0.2 },
        { freq: 1318.51, time: 0.52, dur: 0.2 },
        { freq: 1567.98, time: 0.68, dur: 0.25 },
        { freq: 2093.00, time: 0.88, dur: 0.5 },
      ];
      melody.forEach(note => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = note.freq;
        gain.gain.setValueAtTime(0.15, ctx.currentTime + note.time);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + note.time + note.dur);
        osc.start(ctx.currentTime + note.time);
        osc.stop(ctx.currentTime + note.time + note.dur + 0.05);
      });
    } catch (e) { /* 静默失败 */ }
  }

  // ===== 鼓励语管理 =====
  function addQuote(tier) {
    const list = $(`#quotes${tier.charAt(0).toUpperCase() + tier.slice(1)}`);
    if (!list) return;
    const div = document.createElement('div');
    div.className = 'quote-item';
    div.innerHTML = `
      <input type="text" class="form-control form-control-sm quote-input" data-tier="${tier}" placeholder="输入鼓励语...">
      <button type="button" class="btn btn-sm btn-outline-danger quote-remove" onclick="App.removeQuote(this)">
        <i class="bi bi-x"></i>
      </button>
    `;
    list.appendChild(div);
    div.querySelector('input').focus();
  }

  function removeQuote(btn) {
    const item = btn.closest('.quote-item');
    if (item) item.remove();
  }

  function resetQuotes() {
    const tiers = ['Low', 'Mid', 'High'];
    tiers.forEach(tier => {
      const list = $(`#quotes${tier}`);
      if (!list) return;
      const tierKey = tier.toLowerCase();
      const defaults = celebrationQuotes[tierKey];
      list.innerHTML = defaults.map(q => `
        <div class="quote-item">
          <input type="text" class="form-control form-control-sm quote-input" data-tier="${tierKey}" value="${q.replace(/"/g, '&quot;')}">
          <button type="button" class="btn btn-sm btn-outline-danger quote-remove" onclick="App.removeQuote(this)">
            <i class="bi bi-x"></i>
          </button>
        </div>
      `).join('');
    });
    Toast.show('鼓励语已恢复默认');
  }

  // ===== 表单实时验证 =====
  function bindFormValidation(form) {
    if (!form) return;
    // 必填字段：blur 检查空值，input 实时清除错误
    form.querySelectorAll('[required]').forEach(field => {
      field.addEventListener('blur', () => {
        if (!field.value.trim()) field.classList.add('is-invalid');
        else field.classList.remove('is-invalid');
      });
      field.addEventListener('input', () => {
        if (field.classList.contains('is-invalid') && field.value.trim()) {
          field.classList.remove('is-invalid');
        }
      });
    });
    // 数字范围校验
    const minutesField = form.querySelector('[name="estimatedMinutes"]');
    if (minutesField) {
      minutesField.addEventListener('blur', () => {
        const v = parseInt(minutesField.value);
        if (minutesField.value && (isNaN(v) || v < 0 || v > 1440)) {
          minutesField.classList.add('is-invalid');
          let fb = minutesField.nextElementSibling;
          if (!fb || !fb.classList.contains('invalid-feedback')) {
            fb = document.createElement('div');
            fb.className = 'invalid-feedback';
            minutesField.parentNode.appendChild(fb);
          }
          fb.textContent = '请输入 0-1440 之间的数字';
        } else {
          minutesField.classList.remove('is-invalid');
        }
      });
    }
    // 课程周次格式校验
    const weeksField = form.querySelector('[name="weeks"]');
    if (weeksField) {
      weeksField.addEventListener('blur', () => {
        const v = weeksField.value.trim();
        if (v && !/^[\d,\-\s]+$/.test(v)) {
          weeksField.classList.add('is-invalid');
        } else {
          weeksField.classList.remove('is-invalid');
        }
      });
    }
    // 日期合法性：结束日期 >= 开始日期
    const startDate = form.querySelector('[name="startDate"]');
    const endDate = form.querySelector('[name="endDate"]');
    if (startDate && endDate) {
      const checkDates = () => {
        if (startDate.value && endDate.value && endDate.value < startDate.value) {
          endDate.classList.add('is-invalid');
        } else {
          endDate.classList.remove('is-invalid');
        }
      };
      startDate.addEventListener('change', checkDates);
      endDate.addEventListener('change', checkDates);
    }
  }

  // 暴露给 HTML onclick
  return {
    init, openTaskModal, openTaskDetail, showTaskInView, hideTaskView, showTaskDetailInline, hideTaskDetailInline, deleteTask, toggleTaskStatus, toggleTaskView, renderFocusRecords,
    addSubtask, toggleSubtask, deleteSubtask,
    showCourseList, openCourseModal, editCourse, deleteCourse,
    togglePomodoro, _pickTask, openPomodoroSettings, savePomodoroSettings, resetPomodoroSettings,
    switchView, switchWeek, applyTheme,
    showModal, closeAllModals,
    showCelebration, closeCelebration,
    openSemesterSettings, addTimelineItem, editTimelineItem, removeTimelineItem, saveSemesterSettings,
    openPlanModal, openPlanDetail, deletePlan, deletePlanFromView, getPlanToolbarHTML, savePlan,
    addGoalToPlan, toggleGoal, removeGoal,
    openPlanView, openBreakCategory, openWeekPlan, previewWeekPlan, filterPlans,
    addWeekPlanTask, toggleWeekPlanTask, removeWeekPlanTask,
    addDayPlanTask, toggleDayPlanTask, removeDayPlanTask,
    addMonthPlanTask, toggleMonthPlanTask, removeMonthPlanTask,
    addKanbanTask, moveKanbanTask, removeKanbanTask,
    openJournalModal, openJournalDetail, deleteJournal, saveJournal,
    openJournalView, removeMedia, addTag, removeTag,
    toggleSidebarSection,
    toggleDdlShowDone,
    addQuote, removeQuote, resetQuotes,
    prevFocusDate: () => { _focusDate = DateUtil.addDays(_focusDate, -1); document.getElementById('focusDatePicker').value = DateUtil.format(_focusDate, 'YYYY-MM-DD'); renderFocusRecords(DateUtil.format(_focusDate, 'YYYY-MM-DD')); },
    nextFocusDate: () => { _focusDate = DateUtil.addDays(_focusDate, 1); document.getElementById('focusDatePicker').value = DateUtil.format(_focusDate, 'YYYY-MM-DD'); renderFocusRecords(DateUtil.format(_focusDate, 'YYYY-MM-DD')); },
    changeFocusDate: (dateStr) => { _focusDate = new Date(dateStr); renderFocusRecords(dateStr); },
    getCurrentPlanId: () => _currentPlanId,
    setCurrentPlanId: (id) => { _currentPlanId = id; },
    setPickTaskCallback: (cb) => { _pickTaskCallback = cb; },
    pickTask: (taskId) => { if (_pickTaskCallback) { _pickTaskCallback(taskId); _pickTaskCallback = null; } },
  };
})();

// 页面加载后初始化
// App.init() 已在各页面 HTML 中通过 <script>App.init()</script> 调用
