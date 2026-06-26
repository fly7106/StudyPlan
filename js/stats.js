/**
 * stats.js - Chart.js 统计图表
 */

const Stats = (() => {
  let charts = {};
  let _focusDate = new Date();
  let _focusRange = 7;
  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function destroyAll() {
    Object.values(charts).forEach(c => { if (c && c.destroy) c.destroy(); });
    charts = {};
  }

  // 仪表盘数据
  function getDashboard() {
    const tasks = TaskManager.getAll();
    const now = new Date();
    const weekStart = DateUtil.getWeekStart(now);
    const monthStart = DateUtil.getMonthStart(now);

    const total = tasks.filter(t => !t.parentId).length;
    const done = tasks.filter(t => t.status === 'done').length;
    const overdue = tasks.filter(t => t.status === 'overdue').length;
    const doing = tasks.filter(t => t.status === 'doing').length;

    // 本周完成
    const weekDone = tasks.filter(t =>
      t.status === 'done' && t.completedAt && new Date(t.completedAt) >= weekStart
    ).length;
    const weekTotal = tasks.filter(t => {
      if (t.parentId) return false;
      if (t.dueDate) {
        const d = new Date(t.dueDate);
        return d >= weekStart && d <= DateUtil.getWeekEnd(now);
      }
      return false;
    }).length;

    // 本月完成
    const monthDone = tasks.filter(t =>
      t.status === 'done' && t.completedAt && new Date(t.completedAt) >= monthStart
    ).length;

    // 番茄钟统计
    const pomodoroStats = PomodoroTimer.getStats(7);
    const todayPomodoro = PomodoroTimer.getStats(1);

    return {
      total, done, overdue, doing,
      weekDone, weekTotal,
      monthDone,
      weekRate: weekTotal > 0 ? Math.round((weekDone / weekTotal) * 100) : 0,
      pomodoroTotal: Math.round(pomodoroStats.totalSeconds / 60),
      pomodoroSessions: pomodoroStats.totalSessions,
      todayFocus: Math.round(todayPomodoro.totalSeconds / 60),
    };
  }

  // 渲染仪表盘
  function renderDashboard(container) {
    destroyAll();
    const data = getDashboard();
    container.innerHTML = `
      <div class="row g-3 mb-4">
        <div class="col-6 col-md-3">
          <div class="card stat-card bg-primary bg-opacity-10 border-primary">
            <div class="card-body text-center">
              <div class="stat-number">${data.total}</div>
              <div class="stat-label">总任务</div>
            </div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="card stat-card bg-success bg-opacity-10 border-success">
            <div class="card-body text-center">
              <div class="stat-number">${data.done}</div>
              <div class="stat-label">已完成</div>
            </div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="card stat-card bg-danger bg-opacity-10 border-danger">
            <div class="card-body text-center">
              <div class="stat-number">${data.overdue}</div>
              <div class="stat-label">已逾期</div>
            </div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="card stat-card bg-info bg-opacity-10 border-info">
            <div class="card-body text-center">
              <div class="stat-number">${data.todayFocus}</div>
              <div class="stat-label">今日专注(分钟)</div>
            </div>
          </div>
        </div>
      </div>
      <div class="row g-3 align-items-stretch">
        <div class="col-md-6">
          <div class="card h-100">
            <div class="card-header d-flex align-items-center justify-content-between">
              <span><i class="bi bi-bar-chart me-2"></i>每日专注时长</span>
              <div class="btn-group btn-group-sm" role="group">
                <button class="btn btn-outline-primary ${_focusRange === 7 ? 'active' : ''}" onclick="Stats.setFocusRange(7)">7天</button>
                <button class="btn btn-outline-primary ${_focusRange === 30 ? 'active' : ''}" onclick="Stats.setFocusRange(30)">30天</button>
              </div>
            </div>
            <div class="card-body"><canvas id="chartDailyFocus"></canvas></div>
          </div>
        </div>
        <div class="col-md-6">
          <div class="card h-100">
            <div class="card-header d-flex align-items-center justify-content-between">
              <span><i class="bi bi-graph-up me-2"></i>任务完成率</span>
              <span class="text-muted small">本周 ${data.weekDone}/${data.weekTotal}</span>
            </div>
            <div class="card-body">
              <div class="progress mb-3" style="height: 24px;">
                <div class="progress-bar bg-success" style="width: ${data.weekRate}%">${data.weekRate}%</div>
              </div>
              <canvas id="chartCompletion"></canvas>
            </div>
          </div>
        </div>
      </div>
      <div class="row g-3 mt-1">
        <div class="col-md-4">
          <div class="card">
            <div class="card-header"><i class="bi bi-pie-chart me-2"></i>任务分类分布</div>
            <div class="card-body d-flex align-items-center justify-content-center" style="min-height:220px;"><canvas id="chartCategory"></canvas></div>
          </div>
        </div>
        <div class="col-md-8">
          <div class="card">
            <div class="card-header d-flex align-items-center justify-content-between">
              <span><i class="bi bi-clock-history me-2"></i>每日专注详情</span>
              <div class="d-flex align-items-center gap-2">
                <button class="btn btn-sm btn-outline-secondary" onclick="Stats.prevFocusDate()"><i class="bi bi-chevron-left"></i></button>
                <input type="date" class="form-control form-control-sm" id="statsFocusDatePicker" value="${DateUtil.format(_focusDate, 'YYYY-MM-DD')}" onchange="Stats.changeFocusDate(this.value)" style="width:auto;">
                <button class="btn btn-sm btn-outline-secondary" onclick="Stats.nextFocusDate()"><i class="bi bi-chevron-right"></i></button>
              </div>
            </div>
            <div class="card-body" id="statsFocusDetail"></div>
          </div>
        </div>
      </div>
    `;

    // 延迟渲染图表和专注详情（DOM 需要先就绪）
    setTimeout(() => {
      renderCharts(data);
      renderFocusDetail($('#statsFocusDetail'));
    }, 50);
  }

  function renderCharts(data) {
    const isDark = document.body.classList.contains('dark-theme');
    const textColor = isDark ? '#dee2e6' : '#333';
    const gridColor = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';

    // 分类饼图
    const tasks = TaskManager.getAll().filter(t => !t.parentId);
    const catCounts = {};
    tasks.forEach(t => {
      const cat = t.category || 'other';
      catCounts[cat] = (catCounts[cat] || 0) + 1;
    });
    const catCtx = document.getElementById('chartCategory');
    if (catCtx) {
      charts.category = new Chart(catCtx, {
        type: 'doughnut',
        data: {
          labels: Object.keys(catCounts).map(k => LABELS.category[k] || k),
          datasets: [{
            data: Object.values(catCounts),
            backgroundColor: ['#4CAF50', '#2196F3', '#FF9800', '#9C27B0', '#607D8B'],
          }],
        },
        options: {
          responsive: true,
          plugins: { legend: { labels: { color: textColor } } },
        },
      });
    }

    // 每日专注时长柱状图
    const pomodoroStats = PomodoroTimer.getStats(_focusRange);
    const days = [];
    const focusData = [];
    for (let i = _focusRange - 1; i >= 0; i--) {
      const d = DateUtil.addDays(new Date(), -i);
      const key = DateUtil.format(d, 'YYYY-MM-DD');
      const m = d.getMonth() + 1;
      const day = d.getDate();
      const wd = WEEKDAYS[d.getDay()];
      days.push(_focusRange <= 7 ? `${m}/${day} ${wd}` : `${m}/${day}`);
      focusData.push(Math.round((pomodoroStats.byDay[key] || 0) / 60));
    }
    const focusCtx = document.getElementById('chartDailyFocus');
    if (focusCtx) {
      charts.dailyFocus = new Chart(focusCtx, {
        type: _focusRange <= 7 ? 'bar' : 'line',
        data: {
          labels: days,
          datasets: [{
            label: '专注(分钟)',
            data: focusData,
            backgroundColor: _focusRange <= 7 ? 'rgba(33, 150, 243, 0.7)' : 'rgba(33, 150, 243, 0.15)',
            borderColor: 'rgba(33, 150, 243, 0.9)',
            borderWidth: _focusRange > 7 ? 2 : 0,
            borderRadius: _focusRange <= 7 ? 4 : 0,
            fill: _focusRange > 7,
            tension: 0.3,
            pointRadius: _focusRange > 7 ? 2 : 0,
          }],
        },
        options: {
          responsive: true,
          scales: {
            y: { beginAtZero: true, ticks: { color: textColor }, grid: { color: gridColor } },
            x: {
              ticks: {
                color: textColor,
                maxRotation: _focusRange > 7 ? 45 : 0,
                autoSkip: _focusRange > 7,
                maxTicksLimit: _focusRange > 7 ? 15 : undefined,
              },
              grid: { color: gridColor },
            },
          },
          plugins: { legend: { labels: { color: textColor } } },
        },
      });
    }

    // 完成率折线图
    const compCtx = document.getElementById('chartCompletion');
    if (compCtx) {
      const compDays = [], compData = [];
      for (let i = 6; i >= 0; i--) {
        const d = DateUtil.addDays(new Date(), -i);
        compDays.push(DateUtil.format(d, 'MM-DD'));
        const dayTasks = TaskManager.getTasksForDate(d);
        const dayDone = dayTasks.filter(t => t.status === 'done').length;
        compData.push(dayTasks.length > 0 ? Math.round((dayDone / dayTasks.length) * 100) : 0);
      }
      charts.completion = new Chart(compCtx, {
        type: 'line',
        data: {
          labels: compDays,
          datasets: [{
            label: '完成率(%)',
            data: compData,
            borderColor: '#4CAF50',
            backgroundColor: 'rgba(76, 175, 80, 0.1)',
            fill: true,
            tension: 0.3,
          }],
        },
        options: {
          responsive: true,
          scales: {
            y: { beginAtZero: true, max: 100, ticks: { color: textColor }, grid: { color: gridColor } },
            x: { ticks: { color: textColor }, grid: { color: gridColor } },
          },
          plugins: { legend: { labels: { color: textColor } } },
        },
      });
    }
  }

  function renderFocusDetail(container) {
    if (!container) return;
    const dateStr = DateUtil.format(_focusDate, 'YYYY-MM-DD');
    const m = _focusDate.getMonth() + 1;
    const d = _focusDate.getDate();
    const wd = WEEKDAYS[_focusDate.getDay()];

    const allRecords = Storage.get(Storage.KEYS.POMODORO) || [];
    const records = allRecords.filter(r => DateUtil.format(r.startedAt, 'YYYY-MM-DD') === dateStr);

    if (records.length === 0) {
      container.innerHTML = `<p class="text-muted text-center py-3">${m}月${d}日 ${wd} 没有专注记录</p>`;
      return;
    }

    const totalMins = Math.round(records.reduce((s, r) => s + r.duration, 0) / 60);
    records.sort((a, b) => new Date(a.startedAt) - new Date(b.startedAt));

    let html = `<div class="d-flex align-items-center gap-3 mb-3">
      <span class="badge bg-primary"><i class="bi bi-clock me-1"></i>累计 ${totalMins} 分钟</span>
      <span class="badge bg-success">${records.length} 次</span>
    </div>`;
    html += '<div style="max-height:300px;overflow-y:auto;">';
    records.forEach(r => {
      const start = new Date(r.startedAt);
      const end = new Date(start.getTime() + r.duration * 1000);
      const mins = Math.round(r.duration / 60);
      const task = r.taskId ? TaskManager.getById(r.taskId) : null;
      const taskName = task ? task.title : '未关联任务';
      const sh = String(start.getHours()).padStart(2, '0');
      const sm = String(start.getMinutes()).padStart(2, '0');
      const eh = String(end.getHours()).padStart(2, '0');
      const em = String(end.getMinutes()).padStart(2, '0');
      html += `
        <div class="d-flex align-items-center py-2 border-bottom" style="font-size:0.85rem;">
          <span class="text-muted me-3" style="min-width:110px;">${sh}:${sm} - ${eh}:${em}</span>
          <span class="flex-grow-1">${taskName}</span>
          <span class="badge bg-secondary">${mins}分钟</span>
          ${r.interrupted ? '<span class="badge bg-warning text-dark ms-1">中断</span>' : ''}
        </div>
      `;
    });
    html += '</div>';
    container.innerHTML = html;
  }

  function prevFocusDate() {
    _focusDate = DateUtil.addDays(_focusDate, -1);
    _updateFocusDetail();
  }

  function nextFocusDate() {
    _focusDate = DateUtil.addDays(_focusDate, 1);
    _updateFocusDetail();
  }

  function changeFocusDate(val) {
    _focusDate = new Date(val + 'T00:00:00');
    _updateFocusDetail();
  }

  function _updateFocusDetail() {
    const container = $('#statsFocusDetail');
    const picker = $('#statsFocusDatePicker');
    if (picker) picker.value = DateUtil.format(_focusDate, 'YYYY-MM-DD');
    renderFocusDetail(container);
  }

  function setFocusRange(days) {
    _focusRange = days;
    renderDashboard($('#viewContent'));
  }

  return { renderDashboard, destroyAll, getDashboard, prevFocusDate, nextFocusDate, changeFocusDate, setFocusRange };
})();
