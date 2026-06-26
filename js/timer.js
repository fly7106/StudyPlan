/**
 * timer.js - 番茄钟：25min专注 + 5min短休 + 4循环长休
 * 支持绑定任务、暂停/放弃、音效提醒
 */

const PomodoroTimer = (() => {
  const DEFAULT_CONFIG = {
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    cyclesBeforeLong: 4,
    dailyGoalMinutes: 480,      // 今日目标（分钟），默认8小时
    monthlyGoalMinutes: 12000,  // 月目标（分钟），默认200小时
    semesterGoalMinutes: 60000, // 学期目标（分钟），默认1000小时
  };

  let CONFIG = { ...DEFAULT_CONFIG };

  // 从本地存储加载配置
  function loadConfig() {
    const saved = Storage.get(Storage.KEYS.POMODORO_CONFIG);
    if (saved) {
      Object.assign(CONFIG, saved);
    }
  }

  // 更新配置
  function updateConfig(newConfig) {
    Object.assign(CONFIG, newConfig);
    Storage.set(Storage.KEYS.POMODORO_CONFIG, CONFIG);
  }

  // 获取当前配置
  function getConfig() {
    return { ...CONFIG };
  }

  // 初始化时加载配置
  loadConfig();

  let state = {
    status: 'idle',       // idle / focus / shortBreak / longBreak / paused
    secondsLeft: 0,
    totalSeconds: 0,
    cycle: 0,             // 当前循环数
    taskId: null,         // 绑定的任务ID
    startedAt: null,
    pausedAt: null,
    intervalId: null,
    interrupted: false,
  };

  const STATE_KEY = 'sp_pomodoro_state';

  function _persistState() {
    const s = { ...state };
    delete s.intervalId;
    Storage.set(STATE_KEY, s);
  }

  function _clearPersistedState() {
    Storage.set(STATE_KEY, null);
  }

  let onUpdate = null;
  let onComplete = null;

  function setCallbacks(updateCb, completeCb) {
    onUpdate = updateCb;
    onComplete = completeCb;
  }

  function start(taskId = null) {
    stop();
    state.status = 'focus';
    state.secondsLeft = CONFIG.focusMinutes * 60;
    state.totalSeconds = CONFIG.focusMinutes * 60;
    state.taskId = taskId;
    state.startedAt = new Date().toISOString();
    state.interrupted = false;
    _persistState();
    if (onUpdate) onUpdate(getDisplayState());
    state.intervalId = setInterval(tick, 1000);
    notify();
  }

  function pause() {
    if (state.status !== 'focus' && state.status !== 'shortBreak' && state.status !== 'longBreak') return;
    clearInterval(state.intervalId);
    state.pausedAt = new Date().toISOString();
    state.status = 'paused';
    _persistState();
    if (onUpdate) onUpdate(getDisplayState());
  }

  function resume() {
    if (state.status !== 'paused') return;
    clearInterval(state.intervalId);
    state.status = 'focus';
    state.startedAt = new Date().toISOString();
    _persistState();
    state.intervalId = setInterval(tick, 1000);
    if (onUpdate) onUpdate(getDisplayState());
  }

  function stop() {
    clearInterval(state.intervalId);
    if (state.status === 'focus' && state.secondsLeft > 0) {
      state.interrupted = true;
      saveRecord();
    }
    resetState();
    _clearPersistedState();
    if (onUpdate) onUpdate(getDisplayState());
  }

  function skip() {
    clearInterval(state.intervalId);
    advancePhase();
  }

  function tick() {
    state.secondsLeft--;
    if (state.secondsLeft <= 0) {
      clearInterval(state.intervalId);
      // 先更新UI显示00:00，再异步处理重操作
      if (onUpdate) onUpdate(getDisplayState());
      setTimeout(() => {
        if (state.status === 'focus') {
          saveRecord();
          playSound();
          state.cycle++;
          if (state.cycle % CONFIG.cyclesBeforeLong === 0) {
            state.status = 'longBreak';
            state.secondsLeft = CONFIG.longBreakMinutes * 60;
            state.totalSeconds = CONFIG.longBreakMinutes * 60;
          } else {
            state.status = 'shortBreak';
            state.secondsLeft = CONFIG.shortBreakMinutes * 60;
            state.totalSeconds = CONFIG.shortBreakMinutes * 60;
          }
          state.startedAt = new Date().toISOString();
          _persistState();
          state.intervalId = setInterval(tick, 1000);
        } else {
          playSound();
          state.status = 'focus';
          state.secondsLeft = CONFIG.focusMinutes * 60;
          state.totalSeconds = CONFIG.focusMinutes * 60;
          state.startedAt = new Date().toISOString();
          _persistState();
          state.intervalId = setInterval(tick, 1000);
        }
        if (onUpdate) onUpdate(getDisplayState());
      }, 50);
    } else {
      if (onUpdate) onUpdate(getDisplayState());
    }
  }

  function advancePhase() {
    if (state.status === 'focus') {
      saveRecord();
      state.cycle++;
    }
    if (state.cycle > 0 && state.cycle % CONFIG.cyclesBeforeLong === 0) {
      state.status = 'longBreak';
      state.secondsLeft = CONFIG.longBreakMinutes * 60;
      state.totalSeconds = CONFIG.longBreakMinutes * 60;
    } else {
      state.status = 'focus';
      state.secondsLeft = CONFIG.focusMinutes * 60;
      state.totalSeconds = CONFIG.focusMinutes * 60;
    }
    state.startedAt = new Date().toISOString();
    _persistState();
    state.intervalId = setInterval(tick, 1000);
    if (onUpdate) onUpdate(getDisplayState());
  }

  function saveRecord() {
    const duration = state.totalSeconds - state.secondsLeft;
    if (duration < 10) return; // 太短不记录
    const record = {
      id: generateId('p'),
      taskId: state.taskId,
      startedAt: state.startedAt,
      duration: duration,
      type: 'focus',
      interrupted: state.interrupted,
    };
    Storage.update(Storage.KEYS.POMODORO, records => {
      records.push(record);
      return records;
    });
    // 更新任务实际时长
    if (state.taskId) {
      TaskManager.addActualMinutes(state.taskId, Math.round(duration / 60));
    }
    if (onComplete) onComplete(record);
  }

  function playSound() {
    setTimeout(() => {
    try {
      const audio = new Audio('media/alert.mp3');
      audio.play().catch(() => {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.frequency.value = 800; gain.gain.value = 0.3;
        osc.start(); osc.stop(ctx.currentTime + 0.3);
        setTimeout(() => {
          const o2 = ctx.createOscillator(); const g2 = ctx.createGain();
          o2.connect(g2); g2.connect(ctx.destination);
          o2.frequency.value = 1000; g2.gain.value = 0.3;
          o2.start(); o2.stop(ctx.currentTime + 0.3);
        }, 350);
      });
    } catch (e) { /* 静默失败 */ }
    }, 0);
  }

  function notify() {
    if (Notification.permission === 'granted') {
      new Notification('StudyPlan', { body: '番茄钟已开始，专注 ' + CONFIG.focusMinutes + ' 分钟' });
    }
  }

  function resetState() {
    state = {
      status: 'idle', secondsLeft: 0, totalSeconds: 0, cycle: 0,
      taskId: null, startedAt: null, pausedAt: null, intervalId: null, interrupted: false,
    };
  }

  function getDisplayState() {
    const mins = Math.floor(state.secondsLeft / 60);
    const secs = state.secondsLeft % 60;
    return {
      status: state.status,
      display: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
      secondsLeft: state.secondsLeft,
      totalSeconds: state.totalSeconds,
      progress: state.totalSeconds > 0 ? ((state.totalSeconds - state.secondsLeft) / state.totalSeconds) * 100 : 0,
      cycle: state.cycle,
      taskId: state.taskId,
      isActive: state.status !== 'idle',
    };
  }

  // 统计
  function getStats(days = 7) {
    const records = Storage.get(Storage.KEYS.POMODORO) || [];
    const cutoff = Date.now() - days * 86400000;
    const recent = records.filter(r => new Date(r.startedAt).getTime() > cutoff);
    const totalSeconds = recent.reduce((sum, r) => sum + r.duration, 0);
    const totalSessions = recent.length;
    const interrupted = recent.filter(r => r.interrupted).length;

    // 按天分组
    const byDay = {};
    recent.forEach(r => {
      const day = DateUtil.format(r.startedAt, 'YYYY-MM-DD');
      byDay[day] = (byDay[day] || 0) + r.duration;
    });

    // 按任务分组
    const byTask = {};
    recent.forEach(r => {
      if (r.taskId) {
        byTask[r.taskId] = (byTask[r.taskId] || 0) + r.duration;
      }
    });

    return { totalSeconds, totalSessions, interrupted, byDay, byTask, records: recent };
  }

  // 非番茄钟页面：从 localStorage 同步状态（只读，不启动 interval）
  function restoreState() {
    const saved = Storage.get(STATE_KEY);
    if (!saved || saved.status === 'idle') return false;
    if (!saved.startedAt) return false;
    if (saved.status === 'paused') {
      state.status = 'paused';
      state.secondsLeft = saved.secondsLeft || 0;
      state.totalSeconds = saved.totalSeconds || 0;
      state.cycle = saved.cycle || 0;
      state.taskId = saved.taskId || null;
      state.startedAt = saved.startedAt;
      state.pausedAt = saved.pausedAt;
      return true;
    }
    const elapsed = (Date.now() - new Date(saved.startedAt).getTime()) / 1000;
    const remaining = Math.max(0, saved.totalSeconds - elapsed);
    state.status = remaining > 0 ? saved.status : 'idle';
    state.secondsLeft = Math.ceil(remaining);
    state.totalSeconds = saved.totalSeconds;
    state.cycle = saved.cycle || 0;
    state.taskId = saved.taskId || null;
    state.startedAt = saved.startedAt;
    return state.status !== 'idle';
  }

  // 番茄钟页面：恢复计时（启动 interval）
  function restoreTimerPage() {
    if (!restoreState()) return false;
    if (state.status === 'paused') {
      if (onUpdate) onUpdate(getDisplayState());
      return true;
    }
    clearInterval(state.intervalId);
    state.intervalId = setInterval(tick, 1000);
    if (onUpdate) onUpdate(getDisplayState());
    return true;
  }

  // 模块加载时同步一次状态（不启动 interval）
  restoreState();

  return {
    start, pause, resume, stop, skip,
    setCallbacks, getDisplayState, getStats,
    updateConfig, getConfig, DEFAULT_CONFIG,
    restoreState, restoreTimerPage,
  };
})();
