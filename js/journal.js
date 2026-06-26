/**
 * journal.js - 感想/日记管理
 */

const JournalManager = (() => {
  const MOODS = {
    happy: { label: '开心', icon: '😊', color: '#4CAF50' },
    excited: { label: '兴奋', icon: '🤩', color: '#FF9800' },
    normal: { label: '一般', icon: '😐', color: '#9E9E9E' },
    tired: { label: '疲惫', icon: '😫', color: '#2196F3' },
    sad: { label: '难过', icon: '😢', color: '#9C27B0' },
    angry: { label: '生气', icon: '😠', color: '#F44336' },
  };

  function getAll() {
    return Storage.get('sp_journals') || [];
  }

  function save(journals) {
    Storage.set('sp_journals', journals);
  }

  function add(journal) {
    const journals = getAll();
    journal.id = journal.id || generateId('j');
    journal.mediaIds = journal.mediaIds || [];
    journal.tags = journal.tags || [];
    journal.mood = journal.mood || 'normal';
    journal.createdAt = journal.createdAt || new Date().toISOString();
    journals.unshift(journal);
    save(journals);
    return journal;
  }

  function update(id, changes) {
    const journals = getAll();
    const idx = journals.findIndex(j => j.id === id);
    if (idx === -1) return null;
    Object.assign(journals[idx], changes);
    save(journals);
    return journals[idx];
  }

  function remove(id) {
    const journals = getAll().filter(j => j.id !== id);
    save(journals);
  }

  function getById(id) {
    return getAll().find(j => j.id === id) || null;
  }

  function getByDate(dateStr) {
    return getAll().filter(j => j.date === dateStr);
  }

  function getByDateRange(startDate, endDate) {
    const start = new Date(startDate);
    const end = new Date(endDate);
    return getAll().filter(j => {
      const d = new Date(j.date);
      return d >= start && d <= end;
    });
  }

  function search(query) {
    const q = query.toLowerCase();
    return getAll().filter(j =>
      j.title.toLowerCase().includes(q) ||
      j.content.toLowerCase().includes(q) ||
      (j.tags || []).some(t => t.toLowerCase().includes(q))
    );
  }

  function addMediaId(journalId, mediaId) {
    const journal = getById(journalId);
    if (!journal) return;
    journal.mediaIds.push(mediaId);
    save(getAll());
  }

  function removeMediaId(journalId, mediaId) {
    const journal = getById(journalId);
    if (!journal) return;
    journal.mediaIds = journal.mediaIds.filter(id => id !== mediaId);
    save(getAll());
  }

  // ===== 标签管理 =====
  function getAllTags() {
    const journals = getAll();
    const tagSet = new Set();
    journals.forEach(j => {
      (j.tags || []).forEach(t => tagSet.add(t));
    });
    return Array.from(tagSet).sort();
  }

  function getByTag(tag) {
    return getAll().filter(j => (j.tags || []).includes(tag));
  }

  // ===== 情绪统计 =====
  function getMoodStats(days = 30) {
    const journals = getAll();
    const cutoff = Date.now() - days * 86400000;
    const recent = journals.filter(j => new Date(j.date).getTime() > cutoff);

    const moodCount = {};
    Object.keys(MOODS).forEach(m => moodCount[m] = 0);
    recent.forEach(j => {
      if (j.mood && moodCount[j.mood] !== undefined) {
        moodCount[j.mood]++;
      }
    });

    return moodCount;
  }

  function getMoodTrend(days = 30) {
    const journals = getAll();
    const cutoff = Date.now() - days * 86400000;
    const recent = journals.filter(j => new Date(j.date).getTime() > cutoff);

    const moodValues = { excited: 5, happy: 4, normal: 3, tired: 2, sad: 1, angry: 0 };
    const trend = [];

    for (let i = days - 1; i >= 0; i--) {
      const d = DateUtil.addDays(new Date(), -i);
      const dateStr = DateUtil.format(d, 'YYYY-MM-DD');
      const dayJournals = recent.filter(j => j.date === dateStr);

      if (dayJournals.length > 0) {
        const avgMood = dayJournals.reduce((sum, j) => sum + (moodValues[j.mood] || 3), 0) / dayJournals.length;
        trend.push({ date: dateStr, value: Math.round(avgMood * 10) / 10 });
      } else {
        trend.push({ date: dateStr, value: null });
      }
    }

    return trend;
  }

  return {
    MOODS,
    getAll, add, update, remove, getById,
    getByDate, getByDateRange, search,
    addMediaId, removeMediaId,
    getAllTags, getByTag,
    getMoodStats, getMoodTrend,
  };
})();
