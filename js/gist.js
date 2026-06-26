/**
 * gist.js - GitHub Gist 数据同步
 * 利用 GitHub Gist 作为免费云端存储，实现跨设备数据同步
 */

const GistSync = (() => {
  const GIST_DESCRIPTION = 'StudyPlan 数据备份';
  const FILE_NAME = 'studyplan_data.json';
  const STORAGE_KEY_TOKEN = 'sp_gist_token';
  const STORAGE_KEY_ID = 'sp_gist_id';

  // 获取保存的 Token
  function getToken() {
    return localStorage.getItem(STORAGE_KEY_TOKEN) || '';
  }

  // 保存 Token
  function setToken(token) {
    localStorage.setItem(STORAGE_KEY_TOKEN, token);
  }

  // 获取保存的 Gist ID
  function getGistId() {
    return localStorage.getItem(STORAGE_KEY_ID) || '';
  }

  // 保存 Gist ID
  function setGistId(id) {
    localStorage.setItem(STORAGE_KEY_ID, id);
  }

  // 清除保存的凭证
  function clearCredentials() {
    localStorage.removeItem(STORAGE_KEY_TOKEN);
    localStorage.removeItem(STORAGE_KEY_ID);
  }

  // 检查是否已配置
  function isConfigured() {
    return !!getToken();
  }

  // 自动查找已有的 StudyPlan Gist（新设备用）
  async function findExistingGist() {
    const gists = await githubAPI('https://api.github.com/gists?per_page=100');
    const found = gists.find(g => g.description === GIST_DESCRIPTION && g.files[FILE_NAME]);
    if (found) {
      setGistId(found.id);
      return found.id;
    }
    return null;
  }

  // GitHub API 请求封装
  async function githubAPI(url, options = {}) {
    const token = getToken();
    if (!token) throw new Error('请先设置 GitHub Token');

    const headers = {
      'Authorization': `token ${token}`,
      'Accept': 'application/vnd.github.v3+json',
      ...options.headers,
    };

    if (options.body && typeof options.body === 'object') {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(options.body);
    }

    const res = await fetch(url, { ...options, headers });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `请求失败 (${res.status})`);
    }

    return res.json();
  }

  // 上传数据到 Gist
  async function upload() {
    // 没有 Gist ID 时，先尝试查找已有的
    if (!getGistId()) {
      await findExistingGist();
    }

    const data = Storage.exportAll();
    // 把 Gist ID 写入数据里，方便其他设备下载后自动识别
    data._gistId = getGistId();
    const content = JSON.stringify(data, null, 2);
    const gistId = getGistId();

    const body = {
      description: GIST_DESCRIPTION,
      files: {
        [FILE_NAME]: { content },
      },
    };

    let result;
    if (gistId) {
      // 更新现有 Gist
      result = await githubAPI(`https://api.github.com/gists/${gistId}`, {
        method: 'PATCH',
        body,
      });
    } else {
      // 创建新 Gist
      body.public = false;
      result = await githubAPI('https://api.github.com/gists', {
        method: 'POST',
        body,
      });
      setGistId(result.id);
    }

    return {
      ok: true,
      gistId: result.id,
      updatedAt: result.updated_at,
      url: result.html_url,
    };
  }

  // 从 Gist 下载数据
  async function download() {
    let gistId = getGistId();

    // 没有 Gist ID 时，自动查找已有的 StudyPlan Gist
    if (!gistId) {
      gistId = await findExistingGist();
      if (!gistId) throw new Error('没有找到同步记录，请先在其他设备上传一次');
    }

    const gist = await githubAPI(`https://api.github.com/gists/${gistId}`);
    const file = gist.files[FILE_NAME];
    if (!file) throw new Error('Gist 中没有找到备份文件');

    const data = JSON.parse(file.content);
    // 从数据中恢复 Gist ID（新设备第一次下载时用）
    if (data._gistId && !getGistId()) {
      setGistId(data._gistId);
    }
    const result = Storage.importAll(data);

    return {
      ...result,
      updatedAt: gist.updated_at,
    };
  }

  // 获取上次同步时间
  async function getLastSyncTime() {
    const gistId = getGistId();
    if (!gistId) return null;

    try {
      const gist = await githubAPI(`https://api.github.com/gists/${gistId}`);
      return gist.updated_at;
    } catch {
      return null;
    }
  }

  // 生成 Token 设置指引
  function getTokenGuide() {
    return [
      '1. 打开 https://github.com/settings/tokens',
      '2. 点击 "Generate new token (classic)"',
      '3. Note 填 "StudyPlan"',
      '4. 勾选 "gist" 权限',
      '5. 点击 "Generate token"',
      '6. 复制生成的 token 粘贴到下面',
    ].join('\n');
  }

  return {
    getToken,
    setToken,
    getGistId,
    isConfigured,
    clearCredentials,
    upload,
    download,
    getLastSyncTime,
    getTokenGuide,
  };
})();
