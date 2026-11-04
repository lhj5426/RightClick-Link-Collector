/**
 * 多链接收集器 - 管理页面脚本
 */

let allLinks = [];
  let allGroups = [];
  let themeMode = "auto";
  let currentView = localStorage.getItem('currentView') || "all";
  let currentDisplayMode = localStorage.getItem('currentDisplayMode') || "card";
  let groupsCollapsed = localStorage.getItem('groupsCollapsed') === 'true';
  let globalAutoCloseGroupEnabled = false;
  let sortOrder = "oldest"; // "oldest" 旧→新（默认），"newest" 新→旧
const GLOBAL_AUTO_CLOSE_GROUP_ID = '__global__';
let pageSortOrder = "off"; // "off" 不按页数排序, "asc" 少→多, "desc" 多→少
let unvisitedMode = "aggregate"; // "aggregate" 聚合模式, "inGroup" 组内模式
let currentSearchKeywords = []; // 当前搜索的多关键字
let selectedLinkIds = new Set();
// Snapshot cache avoids repeated IndexedDB reads during preview and export.
// 单张快照约 325KB，必须限制缓存条数，否则滚动浏览缩略图会把标签页撑到 GB 级内存。
const snapshotDataCache = new Map();
const SNAPSHOT_CACHE_LIMIT = 128;

function cacheSnapshot(key, data) {
  if (!data) return;
  if (snapshotDataCache.has(key)) snapshotDataCache.delete(key);
  snapshotDataCache.set(key, data);
  while (snapshotDataCache.size > SNAPSHOT_CACHE_LIMIT) {
    snapshotDataCache.delete(snapshotDataCache.keys().next().value);
  }
}

async function getCachedSnapshot(id) {
  const key = String(id);
  if (snapshotDataCache.has(key)) {
    const cached = snapshotDataCache.get(key);
    snapshotDataCache.delete(key);
    snapshotDataCache.set(key, cached);
    return cached;
  }
  const data = await DB.getSnapshot(id);
  cacheSnapshot(key, data);
  return data;
}

async function getCachedSnapshots(ids, onProgress) {
  const normalizedIds = Array.from(new Set((ids || []).map(id => String(id))));
  const result = {};
  const missingIds = [];

  normalizedIds.forEach(id => {
    if (snapshotDataCache.has(id)) result[id] = snapshotDataCache.get(id);
    else missingIds.push(id);
  });

  let completed = normalizedIds.length - missingIds.length;

  const report = () => {
    if (typeof onProgress === 'function') {
      onProgress(Math.min(completed, normalizedIds.length), normalizedIds.length);
    }
  };

  report();
  if (missingIds.length > 0) {
    const loaded = typeof DB.getSnapshots === 'function'
      ? await DB.getSnapshots(missingIds, (loadedCompleted) => {
          completed = normalizedIds.length - missingIds.length + loadedCompleted;
          report();
        })
      : {};
    Object.entries(loaded || {}).forEach(([id, data]) => {
      if (!data) return;
      result[id] = data;
      cacheSnapshot(String(id), data);
    });
  }

  report();
  return result;
}
let favoriteLinkIds = [];
let favoriteSearchTags = [];
let utagsBookmarks = {};
let pendingImportType = 'collector';
const STORAGE_KEY = 'tabSaverVisitedLinks';
const GROUP_COLLAPSE_STATE_KEY = 'tabSaverGroupCollapseStates';
const DEFAULT_GROUPS = [];
const EXPORT_PREFIX_STORAGE_KEY = 'exportFilePrefix';
const FAVORITE_LINK_IDS_STORAGE_KEY = 'managerFavoriteLinkIds';
const FAVORITE_SEARCH_TAGS_STORAGE_KEY = 'managerFavoriteSearchTags';
const FAVORITE_SIDEBAR_OPEN_KEY = 'managerFavoriteSidebarOpen';
const FAVORITE_LINK_ORDER_MIGRATED_KEY = 'managerFavoriteLinkOrderMigrated';
const UTAGS_BOOKMARKS_STORAGE_KEY = 'managerUtagsBookmarks';
const UTAGS_FULL_JSON_STORAGE_KEY = 'managerUtagsFullJson';
const UTAGS_IMPORTED_AT_STORAGE_KEY = 'managerUtagsImportedAt';
const UTAGS_DIRTY_STORAGE_KEY = 'managerUtagsDirty';

if (currentView === "thumbGrid") {
  currentView = "all";
  currentDisplayMode = "thumb";
  localStorage.setItem('currentView', currentView);
  localStorage.setItem('currentDisplayMode', currentDisplayMode);
}

document.addEventListener("DOMContentLoaded", () => {
  // 元素
  const linksList = document.getElementById("linksList");
  const emptyState = document.getElementById("emptyState");
  const totalCount = document.getElementById("totalCount");
  const searchInput = document.getElementById("searchInput");
  const clearVisitBtn = document.getElementById("clearVisitBtn");
  const saveHtmlBtn = document.getElementById("saveHtmlBtn");
  const saveTxtBtn = document.getElementById("saveTxtBtn");
  const setExportPrefixBtn = document.getElementById("setExportPrefixBtn");
  const clearAllBtn = document.getElementById("clearAllBtn");
  const themeBtn = document.getElementById("themeBtn");
  const viewTabs = document.querySelectorAll(".view-tab");
  const thumbModeBtn = document.querySelector('.view-tab[data-view="thumbGrid"]');
  const toggleGroupsBtn = document.getElementById("toggleGroupsBtn");
  const manageGroupsBtn = document.getElementById("manageGroupsBtn");
  const groupModal = document.getElementById("groupModal");
  const closeGroupModal = document.getElementById("closeGroupModal");
  const groupList = document.getElementById("groupList");
  const newGroupName = document.getElementById("newGroupName");
  const newGroupColor = document.getElementById("newGroupColor");
  const newGroupTextColor = document.getElementById("newGroupTextColor");
  const addGroupBtn = document.getElementById("addGroupBtn");
  const toastDurationSelect = document.getElementById("toastDurationSelect");
  const autoCloseTabBtn = document.getElementById("autoCloseTabBtn");
  const autoCloseMenuBtn = document.getElementById("autoCloseMenuBtn");
  const autoCloseMenuSummary = document.getElementById("autoCloseMenuSummary");
  const autoCloseModal = document.getElementById("autoCloseModal");
  const closeAutoCloseModal = document.getElementById("closeAutoCloseModal");
  const autoCloseModeBadge = document.getElementById("autoCloseModeBadge");
  const autoCloseGlobalSection = document.getElementById("autoCloseGlobalSection");
  const autoCloseGroupSection = document.getElementById("autoCloseGroupSection");
  const autoCloseGroupSearch = document.getElementById("autoCloseGroupSearch");
  const autoCloseGroupList = document.getElementById("autoCloseGroupList");
  const groupJumpBtn = document.getElementById("groupJumpBtn");
  const groupJumpCount = document.getElementById("groupJumpCount");
  const groupJumpDropdown = document.getElementById("groupJumpDropdown");
  const groupJumpFloating = document.getElementById("groupJumpFloating");
  const headerExportDataBtn = document.getElementById("exportDataBtn");
  const headerImportDataBtn = document.getElementById("importDataBtn");
  const openUtagsManagerBtn = document.getElementById("openUtagsManagerBtn");
  const headerImportFileInput = document.getElementById("importFileInput");
  const favoriteSidebar = document.getElementById("favoriteSidebar");
  const favoriteSidebarToggle = document.getElementById("favoriteSidebarToggle");
  const favoriteSidebarClose = document.getElementById("favoriteSidebarClose");
  const favoriteLinksList = document.getElementById("favoriteLinksList");
  const favoriteTagsList = document.getElementById("favoriteTagsList");
  const favoriteSidebarTitles = favoriteSidebar ? favoriteSidebar.querySelectorAll('.favorite-sidebar-title') : [];
  const favoriteTagManageBtn = document.getElementById("favoriteTagManageBtn");

  const headerLeft = document.querySelector(".header-left");
  const toolbarActions = document.querySelector(".toolbar-actions");
  const saveHtmlDropdown = saveHtmlBtn ? saveHtmlBtn.closest(".dropdown") : null;
  const exportDataDropdownWrap = headerExportDataBtn ? headerExportDataBtn.closest(".dropdown") : null;
  const importDataDropdownWrap = headerImportDataBtn ? headerImportDataBtn.closest(".dropdown") : null;
  let exportFilePrefix = '';

  if (headerLeft && clearVisitBtn && clearAllBtn && saveHtmlDropdown && saveTxtBtn && exportDataDropdownWrap && importDataDropdownWrap && openUtagsManagerBtn) {
    let titleGroup = headerLeft.querySelector(".header-title-group");
    if (!titleGroup) {
      titleGroup = document.createElement("div");
      titleGroup.className = "header-title-group";
      const titleEl = headerLeft.querySelector("h1");
      const statsEl = headerLeft.querySelector(".stats");
      if (titleEl) titleGroup.appendChild(titleEl);
      if (statsEl) titleGroup.appendChild(statsEl);
      headerLeft.prepend(titleGroup);
    }

    let buttonGrid = headerLeft.querySelector(".header-button-grid");
    if (!buttonGrid) {
      buttonGrid = document.createElement("div");
      buttonGrid.className = "header-button-grid";
      headerLeft.appendChild(buttonGrid);
    }

    buttonGrid.appendChild(clearVisitBtn);
    buttonGrid.appendChild(exportDataDropdownWrap);
    buttonGrid.appendChild(importDataDropdownWrap);
    buttonGrid.appendChild(openUtagsManagerBtn);
    buttonGrid.appendChild(clearAllBtn);
    buttonGrid.appendChild(saveHtmlDropdown);
    buttonGrid.appendChild(saveTxtBtn);
    if (headerImportFileInput) {
      buttonGrid.appendChild(headerImportFileInput);
    }

    if (toolbarActions) {
      toolbarActions.querySelectorAll('.dropdown, #saveTxtBtn, #exportDataBtn, #importDataBtn, #openUtagsManagerBtn, #importFileInput')
        .forEach(el => {
          if (el && el.parentElement === toolbarActions) {
            el.remove();
          }
        });
    }
  }

  if (saveHtmlBtn) {
    saveHtmlBtn.innerHTML = `保存HTML <span class="caret">▼</span>`;
  }

  clearVisitBtn?.classList.add("header-top-action");
  clearAllBtn?.classList.add("header-top-action");
  
  // 工具函数
  function escapeHtml(s) {
    if (!s) return "";
    const div = document.createElement('div');
    div.textContent = s;
    return div.innerHTML;
  }

  function normalizeUtagsUrl(url) {
    const text = String(url || '').trim();
    if (!text) return '';
    try {
      const parsed = new URL(text);
      parsed.hash = '';
      return parsed.href;
    } catch {
      return text.replace(/#.*$/, '');
    }
  }

  function getUtagsUrlCandidates(url) {
    const normalized = normalizeUtagsUrl(url);
    if (!normalized) return [];
    const candidates = new Set([normalized]);
    if (normalized.endsWith('/')) {
      candidates.add(normalized.slice(0, -1));
    } else {
      candidates.add(`${normalized}/`);
    }
    try {
      const parsed = new URL(normalized);
      if (parsed.hostname === 'e-hentai.org') {
        parsed.hostname = 'exhentai.org';
        candidates.add(parsed.href);
      } else if (parsed.hostname === 'exhentai.org') {
        parsed.hostname = 'e-hentai.org';
        candidates.add(parsed.href);
      }
    } catch {}
    return [...candidates];
  }

  function getUtagsForUrl(url) {
    for (const key of getUtagsUrlCandidates(url)) {
      const item = utagsBookmarks[key];
      if (item && Array.isArray(item.tags) && item.tags.length > 0) {
        return item.tags.map(tag => String(tag || '').trim()).filter(Boolean);
      }
    }
    return [];
  }

  function getUtagsTagsHtml(link, mode = 'card') {
    const tags = getUtagsForUrl(link?.url);
    if (tags.length === 0) return '';
    const tagHtml = tags.map(tag =>
      `<span class="utags-tag" data-tag-text="${escapeHtml(tag)}" data-utags-tag="${escapeHtml(tag)}" title="${escapeHtml(tag)}">${escapeHtml(tag)}</span>`
    ).join('');
    return `<div class="utags-tags utags-tags-${mode}">${tagHtml}</div>`;
  }

  function sanitizeExportPrefix(prefix) {
    return String(prefix || '')
      .trim()
      .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function normalizeFavoriteId(id) {
    const numberId = Number(id);
    return Number.isFinite(numberId) ? numberId : id;
  }

  function normalizeFavoriteSearchTag(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  // 快捷标签：{ text, color, textColor }。兼容旧版本只存纯文字的情况
  const FAVORITE_TAG_DEFAULT_COLOR = '#0B74FF';
  const FAVORITE_TAG_DEFAULT_TEXT_COLOR = '#ffffff';

  function normalizeFavoriteSearchTagEntry(entry) {
    const source = entry && typeof entry === 'object' ? entry : { text: entry };
    const text = normalizeFavoriteSearchTag(source.text);
    if (!text) return null;
    return {
      text,
      color: source.color || FAVORITE_TAG_DEFAULT_COLOR,
      textColor: source.textColor || FAVORITE_TAG_DEFAULT_TEXT_COLOR
    };
  }

  function normalizeFavoriteSearchTagList(list) {
    const result = [];
    (Array.isArray(list) ? list : []).forEach((entry) => {
      const normalized = normalizeFavoriteSearchTagEntry(entry);
      if (!normalized) return;
      const exists = result.some(tag => tag.text.toLowerCase() === normalized.text.toLowerCase());
      if (!exists) result.push(normalized);
    });
    return result;
  }

  function normalizeGroupId(id) {
    const text = String(id ?? '').trim();
    return text && text !== 'undefined' && text !== 'null' ? text : '';
  }

  function ensureValidGroups(groups, links = allLinks) {
    const usedIds = new Set();
    const groupByName = new Map();
    const idMap = {};
    let nextId = Math.max(0, ...groups.map(group => Number(group?.id) || 0)) + 1;

    const normalizedGroups = [];

    (Array.isArray(groups) ? groups : [])
      .filter(group => group && typeof group === 'object')
      .forEach((group) => {
        const originalId = group.id;
        let groupId = normalizeGroupId(group.id);
        if (!groupId || usedIds.has(groupId)) {
          groupId = String(nextId++);
        }

        const groupName = String(group.name || '未命名分组').trim() || '未命名分组';
        const nameKey = groupName.toLowerCase();
        const existingGroup = groupByName.get(nameKey);
        if (existingGroup) {
          idMap[String(originalId)] = existingGroup.id;
          idMap[groupId] = existingGroup.id;
          return;
        }

        usedIds.add(groupId);
        if (String(originalId ?? '') !== groupId) {
          idMap[String(originalId)] = groupId;
        }
        const normalizedGroup = {
          ...group,
          id: groupId,
          name: groupName,
          color: group.color || '#2196F3',
          textColor: group.textColor || '#FFFFFF'
        };
        normalizedGroups.push(normalizedGroup);
        groupByName.set(nameKey, normalizedGroup);
      });

    if (links && Object.keys(idMap).length > 0) {
      links.forEach(link => {
        const mappedId = idMap[String(link.groupId)];
        if (mappedId) link.groupId = mappedId;
      });
    }

    return normalizedGroups;
  }

  function isFavoriteLink(linkId) {
    const normalizedId = normalizeFavoriteId(linkId);
    return favoriteLinkIds.some(id => normalizeFavoriteId(id) === normalizedId);
  }

  function saveFavoriteSidebarData() {
    chrome.storage.local.set({
      [FAVORITE_LINK_IDS_STORAGE_KEY]: favoriteLinkIds,
      [FAVORITE_SEARCH_TAGS_STORAGE_KEY]: favoriteSearchTags
    });
  }

  function setFavoriteSidebarOpen(open) {
    if (!favoriteSidebar) return;
    if (!open && favoriteSidebar.contains(document.activeElement)) {
      favoriteSidebarToggle?.focus();
      if (favoriteSidebar.contains(document.activeElement)) {
        document.activeElement?.blur?.();
      }
    }
    favoriteSidebar.classList.toggle('open', !!open);
    favoriteSidebar.setAttribute('aria-hidden', open ? 'false' : 'true');
    document.body.classList.toggle('favorite-sidebar-open', !!open);
    localStorage.setItem(FAVORITE_SIDEBAR_OPEN_KEY, open ? 'true' : 'false');
  }

  function syncFavoriteButtons(scope = document) {
    scope.querySelectorAll('.link-btn-favorite, .thumb-favorite-btn').forEach((button) => {
      const isFav = isFavoriteLink(button.dataset.id);
      button.classList.toggle('is-favorite', isFav);
      button.textContent = button.classList.contains('thumb-favorite-btn')
        ? (isFav ? '♥' : '♡')
        : (isFav ? '♥ 已收藏' : '♡ 收藏');
      button.title = isFav ? '取消收藏' : '收藏到侧栏';
    });
  }

  function getFavoriteLinkTitle(link) {
    return String(link?.title || link?.page || link?.url || '未命名链接').replace(/\s+/g, ' ').trim();
  }

  function scrollToLinkCard(linkId) {
    const normalizedId = String(linkId);
    let card = document.querySelector(`.link-card[data-link-id="${normalizedId}"], .thumb-card[data-link-id="${normalizedId}"]`);

    if (!card && searchInput.value.trim()) {
      searchInput.value = '';
      renderLinks();
      card = document.querySelector(`.link-card[data-link-id="${normalizedId}"], .thumb-card[data-link-id="${normalizedId}"]`);
    }

    if (!card && currentView !== 'all') {
      currentView = 'all';
      localStorage.setItem('currentView', currentView);
      syncViewTabState();
      renderLinks();
      card = document.querySelector(`.link-card[data-link-id="${normalizedId}"], .thumb-card[data-link-id="${normalizedId}"]`);
    }

    if (!card) return;
    card.scrollIntoView({ behavior: 'auto', block: 'center' });
    card.classList.add('favorite-jump-highlight');
    setTimeout(() => card.classList.remove('favorite-jump-highlight'), 900);
  }

  function applyFavoriteSearchTag(tag) {
    const text = normalizeFavoriteSearchTag(tag && typeof tag === 'object' ? tag.text : tag);
    if (!text) return;
    filterByKeyword(text);
  }

  function addFavoriteSearchTag(value) {
    const entry = normalizeFavoriteSearchTagEntry(value);
    if (!entry) return;
    const existsIndex = favoriteSearchTags.findIndex(tag => tag.text.toLowerCase() === entry.text.toLowerCase());
    if (existsIndex >= 0) {
      favoriteSearchTags[existsIndex] = entry;
    } else {
      favoriteSearchTags.push(entry);
    }
    saveFavoriteSidebarData();
    renderFavoriteSidebar();
  }

  function removeFavoriteSearchTag(tag) {
    const text = normalizeFavoriteSearchTag(tag && typeof tag === 'object' ? tag.text : tag);
    if (!text) return;
    favoriteSearchTags = favoriteSearchTags.filter(item => item.text !== text);
    saveFavoriteSidebarData();
    renderFavoriteSidebar();
  }

  function toggleFavoriteLink(linkId) {
    const normalizedId = normalizeFavoriteId(linkId);
    if (isFavoriteLink(normalizedId)) {
      favoriteLinkIds = favoriteLinkIds.filter(id => normalizeFavoriteId(id) !== normalizedId);
    } else {
      favoriteLinkIds.push(normalizedId);
    }
    saveFavoriteSidebarData();
    renderFavoriteSidebar();
    syncFavoriteButtons();
  }

  function removeFavoriteLink(linkId) {
    const normalizedId = normalizeFavoriteId(linkId);
    favoriteLinkIds = favoriteLinkIds.filter(id => normalizeFavoriteId(id) !== normalizedId);
    saveFavoriteSidebarData();
    renderFavoriteSidebar();
    syncFavoriteButtons();
  }

  function cleanupFavoriteLinks() {
    const validIds = new Set(allLinks.map(link => String(link.id)));
    const nextIds = favoriteLinkIds.filter(id => validIds.has(String(id)));
    if (nextIds.length !== favoriteLinkIds.length) {
      favoriteLinkIds = nextIds;
      saveFavoriteSidebarData();
    }
  }

  function renderFavoriteSidebar() {
    if (!favoriteLinksList || !favoriteTagsList) return;

    cleanupFavoriteLinks();
    favoriteLinksList.innerHTML = '';
    const favoriteLinks = favoriteLinkIds
      .map(id => allLinks.find(link => String(link.id) === String(id)))
      .filter(Boolean);

    if (favoriteSidebarTitles[0]) favoriteSidebarTitles[0].textContent = `❤ 收藏夹 (${favoriteLinks.length})`;
    if (favoriteSidebarTitles[1]) favoriteSidebarTitles[1].textContent = `🏷 标签 (${favoriteSearchTags.length})`;

    if (favoriteLinks.length === 0) {
      favoriteLinksList.innerHTML = '<div class="favorite-sidebar-empty">暂无收藏条目</div>';
    } else {
      favoriteLinks.forEach((link, index) => {
        const item = document.createElement('div');
        item.className = 'favorite-sidebar-item';
        item.dataset.id = link.id;
        item.title = getFavoriteLinkTitle(link);
        item.innerHTML = `
          <span class="favorite-sidebar-index">${index + 1}.</span>
          <span class="favorite-sidebar-item-text">${escapeHtml(getFavoriteLinkTitle(link))}</span>
          <button type="button" class="favorite-sidebar-remove" data-id="${link.id}" title="取消收藏">✕</button>
        `;
        item.addEventListener('click', (e) => {
          if (e.target.closest('.favorite-sidebar-remove')) return;
          scrollToLinkCard(link.id);
        });
        favoriteLinksList.appendChild(item);
      });
    }

    favoriteTagsList.innerHTML = '';
    if (favoriteSearchTags.length === 0) {
      favoriteTagsList.innerHTML = '<div class="favorite-sidebar-empty">暂无快捷标签</div>';
    } else {
      favoriteSearchTags.forEach((tag) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'favorite-tag-pill';
        item.style.background = tag.color;
        item.style.color = tag.textColor;
        item.title = `搜索：${tag.text}`;
        item.innerHTML = `
          <span class="favorite-tag-pill-text">${escapeHtml(tag.text)}</span>
          <span class="favorite-tag-pill-remove" data-tag="${escapeHtml(tag.text)}" title="删除快捷标签" style="color: inherit; opacity: 0.75;">✕</span>
        `;
        item.addEventListener('click', (e) => {
          if (e.target.closest('.favorite-tag-pill-remove')) return;
          applyFavoriteSearchTag(tag);
        });
        favoriteTagsList.appendChild(item);
      });
    }

    favoriteLinksList.querySelectorAll('.favorite-sidebar-remove[data-id]').forEach((button) => {
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        removeFavoriteLink(e.currentTarget.dataset.id);
      });
    });

    favoriteTagsList.querySelectorAll('.favorite-tag-pill-remove[data-tag]').forEach((button) => {
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        removeFavoriteSearchTag(e.currentTarget.dataset.tag);
      });
    });
  }

  // 编辑侧栏快捷标签：界面与条目的“编辑标签”一致，操作对象是侧栏的快捷标签
  function showFavoriteTagDialog() {
    if (!favoriteTagsList) return;
    let currentFavoriteTags = favoriteSearchTags.map(tag => ({ text: tag.text, color: tag.color, textColor: tag.textColor }));
    const toHex = (value, fallback) => (/^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? value : fallback);

    const dialog = document.createElement('div');
    dialog.className = 'modal show';
    dialog.style.zIndex = '10000';
    dialog.innerHTML = `
      <div class="modal-content" style="width: min(860px, 92vw); max-width: min(860px, 92vw); max-height: 88vh; z-index: 10001;">
        <div class="modal-header">
          <h2>编辑标签</h2>
          <button class="modal-close" id="favTagDialogClose">✕</button>
        </div>
        <div class="modal-body" style="max-height: calc(88vh - 90px); overflow-y: auto;">
          <p style="margin-bottom: 15px; color: var(--text-muted); font-size: 14px;">
            侧栏快捷标签（点击标签即在上方搜索框过滤）。点击胶囊可改颜色和文字，也可以在下方标签列表里直接挑选已有标签。
          </p>

          <div id="favTagsContainer" style="min-height: 88px; padding: 10px; border: 2px solid var(--border); border-radius: 6px; background: var(--bg); display: flex; flex-direction: column; gap: 8px;"></div>

          <div class="tag-input-group" style="align-items: center; gap: 12px; flex-wrap: wrap;">
            <input type="text" id="favTagTextInput" placeholder="输入新标签..." maxlength="80" style="flex: 1; min-width: 150px;">
            <div style="display:flex; gap:12px; align-items:center; flex-shrink: 0;">
              <label style="font-size:13px; font-weight:bold; color:var(--text-muted); display:flex; align-items:center; gap:6px; cursor:pointer;" title="自定义胶囊背景色">
                背景<input type="color" id="favTagColorInput" value="#0B74FF" style="width:40px;height:40px;padding:2px;cursor:pointer;border:2px solid var(--border);border-radius:6px;">
              </label>
              <label style="font-size:13px; font-weight:bold; color:var(--text-muted); display:flex; align-items:center; gap:6px; cursor:pointer;" title="自定义胶囊内文字的颜色">
                文字<input type="color" id="favTagTextColorInput" value="#ffffff" style="width:40px;height:40px;padding:2px;cursor:pointer;border:2px solid var(--border);border-radius:6px;">
              </label>
            </div>
            <button class="btn btn-primary" id="favAddTagBtn" style="padding: 8px 20px; white-space: nowrap; height: 40px;">添加</button>
          </div>

          <div style="margin-top: 15px; border-top: 1px solid var(--border); padding-top: 10px;">
            <div style="font-size: 13px; color: var(--text-muted); margin-bottom: 8px;">标签列表 (点击直接添加)：</div>
            <div style="position: relative; margin-bottom: 10px;">
              <input
                type="text"
                id="favHistoricalTagSearchInput"
                placeholder="搜索标签：空格分隔，匹配任意一个"
                style="width: 100%; padding: 10px 42px 10px 12px; border: 2px solid var(--border); border-radius: 6px; font-size: 14px; box-sizing: border-box;"
              >
              <button
                type="button"
                id="favHistoricalTagSearchClear"
                title="清空搜索"
                style="display: none; position: absolute; right: 10px; top: 50%; transform: translateY(-50%); width: 24px; height: 24px; border: none; background: transparent; color: #5f6368; font-size: 22px; line-height: 24px; cursor: pointer; padding: 0;"
              >×</button>
            </div>
            <div id="favHistoricalTagsContainer" style="display: flex; flex-direction: column; gap: 8px; max-height: 180px; overflow-y: auto;"></div>
          </div>

          <div style="display: flex; gap: 10px; justify-content: flex-end; align-items: center; margin-top: 25px; flex-wrap: wrap;">
            <button class="btn btn-secondary" id="favTagDialogCancel">取消</button>
            <button class="btn btn-danger" id="favClearTags">清空全标签</button>
            <button class="btn btn-success" id="favConfirmTags">保存</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(dialog);

    const container = dialog.querySelector('#favTagsContainer');
    const textInput = dialog.querySelector('#favTagTextInput');
    const colorInput = dialog.querySelector('#favTagColorInput');
    const textColorInput = dialog.querySelector('#favTagTextColorInput');
    const historicalContainer = dialog.querySelector('#favHistoricalTagsContainer');
    const historicalTagSearchInput = dialog.querySelector('#favHistoricalTagSearchInput');
    const historicalTagSearchClear = dialog.querySelector('#favHistoricalTagSearchClear');

    // 收集所有条目上已存在的标签，供直接挑选
    const allExistingTags = [];
    const tagMap = new Map();
    allLinks.forEach(link => {
      if (!Array.isArray(link.tags)) return;
      link.tags.forEach(tag => {
        if (!tag || !tag.text || tagMap.has(tag.text)) return;
        tagMap.set(tag.text, true);
        allExistingTags.push({
          text: tag.text,
          color: toHex(tag.color, FAVORITE_TAG_DEFAULT_COLOR),
          textColor: toHex(tag.textColor, FAVORITE_TAG_DEFAULT_TEXT_COLOR)
        });
      });
    });

    function createCapsule(tag, options = {}) {
      const { editable = false, historical = false, index = -1 } = options;
      const span = document.createElement('span');
      const textC = toHex(tag.textColor, FAVORITE_TAG_DEFAULT_TEXT_COLOR);
      const isUrl = isTagUrl(tag.text);

      span.className = `edit-tag-capsule ${isUrl ? 'edit-tag-capsule-url' : 'edit-tag-capsule-text'}`;
      span.style.background = toHex(tag.color, FAVORITE_TAG_DEFAULT_COLOR);
      span.style.color = textC;
      span.style.cursor = 'pointer';
      span.title = editable ? '点击重新编辑标签' : '点击直接添加此标签';

      if (historical) {
        span.style.opacity = '0.7';
        span.onmouseenter = () => span.style.opacity = '1';
        span.onmouseleave = () => span.style.opacity = '0.7';
      }

      span.innerHTML = `
        <span class="edit-tag-main">${escapeHtml(tag.text)}</span>
        ${editable ? `<span class="edit-tag-delete" data-index="${index}">✕</span>` : ''}
      `;

      span.addEventListener('click', (e) => {
        if (editable) {
          if (e.target.classList.contains('edit-tag-delete')) return;
          textInput.value = tag.text;
          colorInput.value = toHex(tag.color, FAVORITE_TAG_DEFAULT_COLOR);
          textColorInput.value = textC;
          textInput.focus();
          return;
        }

        const existingIndex = currentFavoriteTags.findIndex(t => t.text === tag.text);
        if (existingIndex >= 0) {
          currentFavoriteTags[existingIndex].color = toHex(tag.color, FAVORITE_TAG_DEFAULT_COLOR);
          currentFavoriteTags[existingIndex].textColor = textC;
        } else {
          currentFavoriteTags.push({ text: tag.text, color: toHex(tag.color, FAVORITE_TAG_DEFAULT_COLOR), textColor: textC });
        }
        renderCurrentTags();
      });

      return span;
    }

    function renderTagSection(containerEl, title, tags, options = {}) {
      if (!tags.length) return;

      const section = document.createElement('div');
      section.className = 'edit-tag-section';

      const titleEl = document.createElement('div');
      titleEl.className = 'edit-tag-section-title';
      titleEl.textContent = `${title} (${tags.length})`;

      const body = document.createElement('div');
      body.className = 'edit-tag-section-body';

      tags.forEach(tag => {
        const capsule = createCapsule(tag, {
          ...options,
          index: options.editable ? currentFavoriteTags.indexOf(tag) : -1
        });
        body.appendChild(capsule);
      });

      section.appendChild(titleEl);
      section.appendChild(body);
      containerEl.appendChild(section);
    }

    function renderHistoricalTags(searchText = '') {
      const keyword = searchText.trim().toLowerCase();
      const filteredTags = keyword
        ? allExistingTags.filter(tag => {
            const text = (tag.text || '').toLowerCase();
            const keywords = keyword.split(/\s+/).map(part => part.trim()).filter(Boolean);
            return keywords.length > 0 && keywords.some(part => text.includes(part));
          })
        : allExistingTags;

      if (filteredTags.length === 0) {
        historicalContainer.innerHTML = keyword
          ? '<span style="font-size: 12px; color: var(--text-muted); font-style: italic;">没有找到匹配的标签</span>'
          : '<span style="font-size: 12px; color: var(--text-muted); font-style: italic;">暂无可用标签</span>';
        return;
      }

      historicalContainer.innerHTML = '';
      renderTagSection(historicalContainer, '文字标签', filteredTags.filter(tag => !isTagUrl(tag.text)), { historical: true });
      renderTagSection(historicalContainer, '网址标签', filteredTags.filter(tag => isTagUrl(tag.text)), { historical: true });
    }

    function updateHistoricalSearchClearButton() {
      historicalTagSearchClear.style.display = historicalTagSearchInput.value.trim() ? 'block' : 'none';
    }

    function renderCurrentTags() {
      container.innerHTML = '';
      if (currentFavoriteTags.length === 0) {
        container.innerHTML = '<span style="color:var(--text-muted); font-size:13px; font-style:italic;">暂无标签</span>';
        return;
      }

      renderTagSection(container, '文字标签', currentFavoriteTags.filter(tag => !isTagUrl(tag.text)), { editable: true });
      renderTagSection(container, '网址标签', currentFavoriteTags.filter(tag => isTagUrl(tag.text)), { editable: true });

      container.querySelectorAll('.edit-tag-delete').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parseInt(e.currentTarget.dataset.index, 10);
          currentFavoriteTags.splice(idx, 1);
          renderCurrentTags();
        });
      });
    }

    function addNewTag() {
      const text = textInput.value.trim();
      const color = colorInput.value;
      const textColor = textColorInput.value;
      if (text) {
        const existingIndex = currentFavoriteTags.findIndex(t => t.text === text);
        if (existingIndex >= 0) {
          currentFavoriteTags[existingIndex].color = color;
          currentFavoriteTags[existingIndex].textColor = textColor;
        } else {
          currentFavoriteTags.push({ text, color, textColor });
        }
        textInput.value = '';
        renderCurrentTags();
      }
      textInput.focus();
    }

    renderCurrentTags();
    renderHistoricalTags();
    textInput.focus();

    dialog.querySelector('#favAddTagBtn').addEventListener('click', addNewTag);
    textInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addNewTag();
      }
    });
    historicalTagSearchInput.addEventListener('input', (e) => {
      updateHistoricalSearchClearButton();
      renderHistoricalTags(e.target.value);
    });
    historicalTagSearchClear.addEventListener('click', () => {
      historicalTagSearchInput.value = '';
      updateHistoricalSearchClearButton();
      renderHistoricalTags('');
      historicalTagSearchInput.focus();
    });
    updateHistoricalSearchClearButton();

    dialog.querySelector('#favTagDialogClose').addEventListener('click', () => dialog.remove());
    dialog.querySelector('#favTagDialogCancel').addEventListener('click', () => dialog.remove());

    dialog.querySelector('#favClearTags').addEventListener('click', () => {
      currentFavoriteTags = [];
      renderCurrentTags();
    });

    dialog.querySelector('#favConfirmTags').addEventListener('click', () => {
      favoriteSearchTags = normalizeFavoriteSearchTagList(currentFavoriteTags);
      saveFavoriteSidebarData();
      renderFavoriteSidebar();
      dialog.remove();
    });

    // 点击背景关闭
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.remove();
    });
  }

  let autoCloseMode = 'global';

  function getAutoCloseMode() {
    return autoCloseMode === 'group' ? 'group' : 'global';
  }

  function setAutoCloseMode(mode) {
    autoCloseMode = mode === 'group' ? 'group' : 'global';
    chrome.storage.local.set({ autoCloseTabMode: autoCloseMode });
  }

  function isGroupAutoCloseEnabled(group) {
    return !!group?.autoCloseTab;
  }

  function getAutoCloseGroupItems() {
    return [
      {
        id: GLOBAL_AUTO_CLOSE_GROUP_ID,
        name: '全局（无分组）',
        autoCloseTab: !!globalAutoCloseGroupEnabled
      },
      ...allGroups
    ];
  }

  function updateAutoCloseSummary() {
    if (!autoCloseMenuSummary) return;
    const mode = getAutoCloseMode();
    if (mode === 'group') {
      const groupItems = getAutoCloseGroupItems();
      const enabledCount = groupItems.filter(isGroupAutoCloseEnabled).length;
      autoCloseMenuSummary.textContent = `分组: ${enabledCount}/${groupItems.length}`;
    } else {
      autoCloseMenuSummary.textContent = `全局: ${autoCloseTabBtn?.checked ? '关闭' : '开启'}`;
    }
  }

  function renderAutoCloseGroupList() {
    if (!autoCloseGroupList) return;
    autoCloseGroupList.innerHTML = '';
    const keyword = String(autoCloseGroupSearch?.value || '').trim().toLowerCase();
    const visibleGroups = getAutoCloseGroupItems().filter(group => !keyword || String(group.name || '').toLowerCase().includes(keyword));
    visibleGroups.forEach(group => {
      const row = document.createElement('label');
      row.className = 'auto-close-group-item';
      row.innerHTML = `
        <span>${escapeHtml(group.name)}</span>
        <div class="toggle-switch">
          <input type="checkbox" data-group-id="${group.id}" ${isGroupAutoCloseEnabled(group) ? 'checked' : ''} />
          <span class="slider round"></span>
        </div>
      `;
      const checkbox = row.querySelector('input[type="checkbox"]');
      checkbox?.addEventListener('change', (e) => {
        updateGroupAutoCloseTab(group.id, e.target.checked);
      });
      autoCloseGroupList.appendChild(row);
    });
    if (visibleGroups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'auto-close-group-item';
      empty.innerHTML = `<span>没有匹配的分组</span>`;
      autoCloseGroupList.appendChild(empty);
    }
  }

  function syncAutoCloseUI() {
    const mode = getAutoCloseMode();
    const isGroupMode = mode === 'group';
    const globalChecked = !!(autoCloseTabBtn && autoCloseTabBtn.checked);
    autoCloseGlobalSection && (autoCloseGlobalSection.style.display = isGroupMode ? 'none' : '');
    autoCloseGroupSection && (autoCloseGroupSection.style.display = isGroupMode ? '' : 'none');
    document.querySelectorAll('input[name="autoCloseMode"]').forEach(radio => {
      radio.checked = radio.value === mode;
    });
    if (autoCloseModeBadge) {
      autoCloseModeBadge.textContent = isGroupMode ? '按分组' : '全局';
    }
    if (autoCloseMenuSummary) {
      const groupItems = getAutoCloseGroupItems();
      autoCloseMenuSummary.textContent = isGroupMode
        ? `分组: ${groupItems.filter(isGroupAutoCloseEnabled).length}/${groupItems.length}`
        : `全局: ${globalChecked ? '关闭' : '开启'}`;
    }
    if (isGroupMode) {
      renderAutoCloseGroupList();
    }
  }

  function getExportFilenamePrefix() {
    const prefix = sanitizeExportPrefix(exportFilePrefix);
    return prefix ? `${prefix}_` : '';
  }

  function updateExportPrefixButtonText() {
    if (!setExportPrefixBtn) return;
    const prefix = sanitizeExportPrefix(exportFilePrefix);
    setExportPrefixBtn.textContent = prefix ? `修改保存前缀（当前：${prefix}）` : '修改保存前缀';
  }

  function isThumbnailMode() {
    return currentDisplayMode === "thumb";
  }

  function getDisplayModeLinks(links) {
    return isThumbnailMode()
      ? links.filter(link => link.hasSnapshot)
      : links;
  }

  function renderLinkCollection(container, links, visited) {
    const displayLinks = getDisplayModeLinks(links);
    if (displayLinks.length === 0) return 0;

    if (isThumbnailMode()) {
      container.classList.add("thumb-grid-host");
    } else {
      container.classList.remove("thumb-grid-host");
    }

    displayLinks.forEach((link, index) => {
      const item = isThumbnailMode()
        ? createThumbnailCard(link, index + 1, visited)
        : createLinkCard(link, index + 1, visited);
      container.appendChild(item);
    });

    return displayLinks.length;
  }

  function getRenderedLinkIds(scope = document) {
    return Array.from(scope.querySelectorAll('.link-card[data-link-id], .thumb-card[data-link-id]'))
      .map(el => Number(el.dataset.linkId))
      .filter(id => Number.isInteger(id));
  }

  function isLinkSelected(linkId) {
    return selectedLinkIds.has(Number(linkId));
  }

  function setLinkSelected(linkId, selected) {
    const id = Number(linkId);
    if (!Number.isInteger(id)) return;
    if (selected) {
      selectedLinkIds.add(id);
    } else {
      selectedLinkIds.delete(id);
    }
  }

  function toggleLinkSelected(linkId) {
    setLinkSelected(linkId, !isLinkSelected(linkId));
  }

  function syncSelectionUI() {
    document.querySelectorAll('.link-card[data-link-id]').forEach(card => {
      const linkId = Number(card.dataset.linkId);
      const checkbox = card.querySelector('.link-checkbox');
      if (checkbox) checkbox.checked = isLinkSelected(linkId);
    });

    document.querySelectorAll('.thumb-card[data-link-id]').forEach(card => {
      const linkId = Number(card.dataset.linkId);
      card.classList.toggle('thumb-card-selected', isLinkSelected(linkId));
      const checkbox = card.querySelector('.thumb-select-checkbox');
      if (checkbox) checkbox.checked = isLinkSelected(linkId);
    });

    document.querySelectorAll('.group-content').forEach(content => {
      updateGroupHeaderCheckbox(content);
    });
  }

  function syncViewTabState() {
    viewTabs.forEach(t => t.classList.remove("active"));

    if (currentView === "byDate") {
      byDateBtn?.classList.add("active");
    } else {
      viewTabs.forEach(t => {
        if (t.dataset.view === currentView) {
          t.classList.add("active");
        }
      });
    }

    if (thumbModeBtn) {
      thumbModeBtn.classList.toggle("active", isThumbnailMode());
      thumbModeBtn.textContent = isThumbnailMode() ? "卡片模式" : "缩略图模式";
      thumbModeBtn.title = isThumbnailMode() ? "点击切换为卡片模式" : "点击切换为缩略图模式";
    }
  }

  function normalizeTagUrl(text) {
    const value = String(text || '').trim();
    if (!value || /\s/.test(value)) return null;

    try {
      const parsed = new URL(value);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch {}

    const bareUrlPattern = /^(?:(?:www\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}|localhost|(?:\d{1,3}\.){3}\d{1,3})(?::\d{2,5})?(?:[/?#][^\s]*)?$/i;
    if (!bareUrlPattern.test(value)) return null;

    const hostPart = value.split(/[/?#]/, 1)[0].split(':', 1)[0].toLowerCase();
    const hostLabels = hostPart.split('.').filter(Boolean);
    const lastLabel = hostLabels.length ? hostLabels[hostLabels.length - 1] : '';
    const allowedBareUrlTlds = new Set([
      'com', 'net', 'org', 'cn', 'com.cn', 'net.cn', 'org.cn',
      'cc', 'tv', 'me', 'top', 'vip', 'xyz', 'club', 'site',
      'online', 'shop', 'store', 'app', 'dev', 'io', 'ai', 'co',
      'info', 'pro', 'wiki', 'mobi', 'name', 'biz', 'moe'
    ]);

    if (hostPart !== 'localhost' && !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostPart)) {
      if (hostLabels.length < 2) return null;
      const lastTwoLabels = hostLabels.slice(-2).join('.');
      if (!allowedBareUrlTlds.has(lastLabel) && !allowedBareUrlTlds.has(lastTwoLabels)) {
        return null;
      }
    }

    try {
      return new URL(`https://${value}`).href;
    } catch {
      return null;
    }
  }

  function isTagUrl(text) {
    return !!normalizeTagUrl(text);
  }

  function getTagActionTitle(tagText) {
    return isTagUrl(tagText)
      ? '点击直接打开此网址'
      : '点击过滤带有此标签的条目';
  }

  function handleTagAction(tagText) {
    const value = String(tagText || '').trim();
    if (!value) return;
    const normalizedUrl = normalizeTagUrl(value);
    if (normalizedUrl) {
      window.open(normalizedUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    filterByKeyword(value);
  }

  function bindTagAction(tagEl) {
    if (!tagEl) return;
    const tagText = tagEl.dataset.tagText || tagEl.textContent;
    tagEl.title = getTagActionTitle(tagText);
    tagEl.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      handleTagAction(e.currentTarget.dataset.tagText || e.currentTarget.textContent);
    });
  }
  
  // 搜索关键字高亮
  function highlightText(text, keywords) {
    if (!text) return "";
    if (!keywords || keywords.length === 0) return escapeHtml(String(text));
    
    // 过滤掉空关键词并逃逸正则字符
    const escapedKeywords = keywords
      .filter(k => k.trim().length > 0)
      .map(kw => kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      
    if (escapedKeywords.length === 0) return escapeHtml(String(text));
    
    const regex = new RegExp(`(${escapedKeywords.join('|')})`, 'gi');
    const parts = String(text).split(regex);
    let result = '';
    
    const lowerKeywords = keywords.map(k => k.toLowerCase());
    
    parts.forEach((part, i) => {
      if (i % 2 === 0) { // 非匹配部分
        result += escapeHtml(part);
      } else { // 匹配部分（通过正则的 group 捕获）
        const lowerPart = part.toLowerCase();
        // 找出它匹配的是第几个关键词，用来分配颜色
        const kwIndex = lowerKeywords.findIndex(k => lowerPart === k);
        const colorClass = `hl-${Math.max(0, kwIndex) % 7}`;
        result += `<mark class="search-highlight ${colorClass}">${escapeHtml(part)}</mark>`;
      }
    });
    
    return result;
  }
  
  // 获取域名
  function getBaseDomain(url) {
    try {
      const hostname = new URL(url).hostname.replace('www.', '');
      const parts = hostname.split('.');
      return parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
    } catch { return 'unknown'; }
  }
  
  // 辅助函数: 为分组添加全选逻辑
  function setupGroupSelectAll(header, content) {
    const selectAllCheckbox = header.querySelector('.group-select-all');
    if (!selectAllCheckbox) return;
    
    selectAllCheckbox.addEventListener('click', (e) => {
      e.stopPropagation(); // 防止折叠
      const isChecked = e.target.checked;
      getRenderedLinkIds(content).forEach(linkId => {
        setLinkSelected(linkId, isChecked);
      });
      updateBatchToolbar();
    });
  }

  // 辅助函数: 根据组内复选框状态更新页眉全选框状态
  function updateGroupHeaderCheckbox(content) {
    const section = content.closest('.group-section');
    if (!section) return;
    const header = section.querySelector('.group-header');
    if (!header) return;
    const selectAllCheckbox = header.querySelector('.group-select-all');
    if (!selectAllCheckbox) return;
    
    const linkIds = getRenderedLinkIds(content);
    const checkedCount = linkIds.filter(linkId => isLinkSelected(linkId)).length;
    
    selectAllCheckbox.checked = checkedCount === linkIds.length && linkIds.length > 0;
    selectAllCheckbox.indeterminate = checkedCount > 0 && checkedCount < linkIds.length;
  }
  
  // 获取访问记录
  function getVisitedLinks() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch {
      return {};
    }
  }
  
  // 访问历史最多显示 7 条，超出的把最早那条挤掉
  const VISIT_HISTORY_MAX = 7;

  // 把访问历史渲染成若干行「访问 N 次 / 上次访问: 时间」
  function buildVisitMetaHtml(data) {
    if (!data) return '';
    const history = Array.isArray(data.history) && data.history.length > 0
      ? data.history
      : (data.count > 0 ? [{ count: data.count, time: data.lastVisited }] : []);
    return history.map(item => {
      const count = Number(item.count) || 0;
      const timeText = item.time ? new Date(item.time).toLocaleString('zh-CN') : '';
      const cls = count > 0 ? `visited-${((count - 1) % 7) + 1}` : '';
      return `<div class="link-meta"><span class="link-visits ${cls}">访问 ${count} 次</span><span class="link-date">上次访问: ${timeText}</span></div>`;
    }).join('');
  }

  // 记录访问
  function recordVisit(url) {
    const visited = getVisitedLinks();
    const data = visited[url] || { count: 0 };

    // 老数据没有 history，先用上一次的状态补一条，保证记录连续
    let history = Array.isArray(data.history) ? data.history.slice() : [];
    if (history.length === 0 && data.count > 0 && data.lastVisited) {
      history.push({ count: data.count, time: data.lastVisited });
    }

    data.count++;
    data.lastVisited = new Date().toISOString();
    history.push({ count: data.count, time: data.lastVisited });
    while (history.length > VISIT_HISTORY_MAX) history.shift();
    data.history = history;

    visited[url] = data;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(visited));
    
    // 不管在哪个视图,都只更新访问信息显示,不重新渲染列表
    updateVisitDisplay(url, data);
  }
  
  // 更新单个链接的访问信息显示
  function updateVisitDisplay(url, data) {
    const linkCards = document.querySelectorAll('.link-card');
    linkCards.forEach(card => {
      const linkEl = card.querySelector('.link-url');
      if (!linkEl || linkEl.dataset.url !== url) return;
      const content = card.querySelector('.link-content');
      if (!content) return;

      // 清掉这张卡上所有旧的访问行，再按历史整体重画
      content.querySelectorAll('.link-meta').forEach(el => {
        if (el.querySelector('.link-visits')) el.remove();
      });

      const actions = content.querySelector('.link-actions');
      const holder = document.createElement('div');
      holder.innerHTML = buildVisitMetaHtml(data);
      while (holder.firstChild) {
        content.insertBefore(holder.firstChild, actions);
      }
    });
  }
  
  // 加载链接和分组
  // v3 起链接本体存放在 IndexedDB（见 db.js），chrome.storage.local 只剩设置项；
  // 读取前先确保旧版 storage.links 完成一次性迁移，再做全量读取。
  async function loadLinks() {
    const res = await chromeStorageGet({
      groups: DEFAULT_GROUPS,
      autoCloseTab: false,
      globalAutoCloseTab: false,
      autoCloseTabMode: 'global',
      toastDurationSeconds: 3,
      exportFilePrefix: '',
      [FAVORITE_LINK_IDS_STORAGE_KEY]: [],
      [FAVORITE_SEARCH_TAGS_STORAGE_KEY]: [],
      [UTAGS_BOOKMARKS_STORAGE_KEY]: {}
    });
    allLinks = await DB.getAllLinksWithLegacyFallback();
      utagsBookmarks = res[UTAGS_BOOKMARKS_STORAGE_KEY] && typeof res[UTAGS_BOOKMARKS_STORAGE_KEY] === 'object'
        ? res[UTAGS_BOOKMARKS_STORAGE_KEY]
        : {};
      favoriteLinkIds = Array.isArray(res[FAVORITE_LINK_IDS_STORAGE_KEY])
        ? res[FAVORITE_LINK_IDS_STORAGE_KEY].map(normalizeFavoriteId)
        : [];
      favoriteSearchTags = normalizeFavoriteSearchTagList(res[FAVORITE_SEARCH_TAGS_STORAGE_KEY]);
      
      // 迁移旧版 note 到 tags
      if (localStorage.getItem(FAVORITE_LINK_ORDER_MIGRATED_KEY) !== 'true') {
        favoriteLinkIds = [...favoriteLinkIds].reverse();
        chrome.storage.local.set({ [FAVORITE_LINK_IDS_STORAGE_KEY]: favoriteLinkIds });
        localStorage.setItem(FAVORITE_LINK_ORDER_MIGRATED_KEY, 'true');
      }

      let needsSave = false;
      allLinks.forEach(link => {
        if (link.note !== undefined && !link.tags) {
          if (link.note.trim()) {
            link.tags = [{ text: link.note.trim(), color: '#FF9800' }];
          } else {
            link.tags = [];
          }
          delete link.note;
          needsSave = true;
        } else if (!link.tags) {
          link.tags = [];
        }
      });
      if (needsSave) {
        DB.saveLinks(allLinks);
      }
      
      const rawGroups = Array.isArray(res.groups) ? res.groups : DEFAULT_GROUPS;
      allGroups = ensureValidGroups(rawGroups, allLinks);
      let groupsNeedSave = JSON.stringify(rawGroups) !== JSON.stringify(allGroups);
      allGroups = allGroups.map(group => {
        if (!group || typeof group !== "object") return group;
        if (typeof group.autoCloseTab === "boolean") return group;
        groupsNeedSave = true;
        return {
          ...group,
          autoCloseTab: !!res.autoCloseTab
        };
      });
      if (groupsNeedSave) {
        chrome.storage.local.set({ groups: allGroups });
      }
      exportFilePrefix = sanitizeExportPrefix(res.exportFilePrefix || '');
      updateExportPrefixButtonText();
      if (toastDurationSelect) {
        const duration = Math.min(5, Math.max(1, Number(res.toastDurationSeconds) || 3));
        toastDurationSelect.value = String(duration);
      }
      if (autoCloseTabBtn) {
        autoCloseTabBtn.checked = res.autoCloseTab;
      }
      globalAutoCloseGroupEnabled = typeof res.globalAutoCloseTab === 'boolean'
        ? res.globalAutoCloseTab
        : !!res.autoCloseTab;
      autoCloseMode = res.autoCloseTabMode === 'group' ? 'group' : 'global';
      syncAutoCloseUI();
      renderLinks();
      renderFavoriteSidebar();
      applyCollapsedState();
      updateCount();
      updateGroupCount();
      // 数据加载完后按内存中的条数自愈式补设角标：
      // 旧版靠 background 监听 storage.links 变化来设角标，v3 起 links 迁入
      // IndexedDB 后该监听已移除；若升级瞬间角标被竞态清空，打开管理页即恢复。
      updateBadge();
    // 在数据加载完成后，检查是否有由背景脚本传递的分组操作请求
    checkUrlParams();
  }

  // 检查URL参数，处理特定动作（如右键菜单“新建分组”）
  function checkUrlParams() {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('action') === 'newGroup') {
      groupModal.classList.add("show");
      renderGroupList();
      setTimeout(() => {
        newGroupName.focus();
      }, 200); // 稍微延迟以确保DOM完全渲染后的聚焦稳定
      
      // 清理 URL 参数，防止刷新页面时重复触发弹窗
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }

  function getStoredGroupCollapseStates() {
    try {
      const states = JSON.parse(localStorage.getItem(GROUP_COLLAPSE_STATE_KEY) || "{}");
      return states && typeof states === "object" ? states : {};
    } catch (error) {
      return {};
    }
  }

  function saveStoredGroupCollapseStates(states) {
    localStorage.setItem(GROUP_COLLAPSE_STATE_KEY, JSON.stringify(states));
  }

  function getActiveGroupedView() {
    if (currentView === "unvisited") {
      const previousView = localStorage.getItem('previousView') || 'byDomain';
      return ["byDomain", "byGroup", "byDate", "byNote", "byFavorite"].includes(previousView) ? previousView : "byDomain";
    }
    return ["byDomain", "byGroup", "byDate", "byNote", "byFavorite"].includes(currentView) ? currentView : "";
  }

  function buildGroupCollapseStateKey(viewName, groupKey) {
    return viewName ? `${viewName}:${groupKey}` : "";
  }

  function getGroupCollapsedState(stateKey) {
    if (!stateKey) return groupsCollapsed;
    const states = getStoredGroupCollapseStates();
    return Object.prototype.hasOwnProperty.call(states, stateKey) ? !!states[stateKey] : groupsCollapsed;
  }

  function setGroupCollapsedStateValue(stateKey, collapsed) {
    if (!stateKey) return;
    const states = getStoredGroupCollapseStates();
    states[stateKey] = !!collapsed;
    saveStoredGroupCollapseStates(states);
  }

  function setGroupCollapsedClasses(header, content, collapsed) {
    header.classList.toggle("collapsed", collapsed);
    if (content) {
      content.classList.toggle("collapsed", collapsed);
    }
  }

  function bindGroupCollapseState(header, content, stateKey) {
    if (stateKey) {
      header.dataset.groupStateKey = stateKey;
    }

    setGroupCollapsedClasses(header, content, getGroupCollapsedState(stateKey));

    header.onclick = (e) => {
      if (e.target instanceof Element && e.target.closest('.group-select-all')) return;
      const nextCollapsed = !header.classList.contains("collapsed");
      setGroupCollapsedClasses(header, content, nextCollapsed);
      setGroupCollapsedStateValue(stateKey, nextCollapsed);
    };
  }
  
  // 应用折叠状态到所有分组
  function applyCollapsedState() {
    const allGroupHeaders = document.querySelectorAll(".group-header");
    allGroupHeaders.forEach(header => {
      const content = header.nextElementSibling;
      setGroupCollapsedClasses(header, content, getGroupCollapsedState(header.dataset.groupStateKey || ""));
    });
    // 更新按钮文字
    toggleGroupsBtn.textContent = groupsCollapsed ? "📂 展开分组" : "📂 折叠分组";
  }
  
  // 更新计数
  function updateCount() {
    totalCount.textContent = allLinks.length;
    updateGroupCount();
  }
  
  // 更新分组数量显示
  function updateGroupCount() {
    const groupCountDisplay = document.getElementById("groupCountDisplay");
    if (groupCountDisplay) {
      groupCountDisplay.textContent = `当前有${allGroups.length}个分组`;
    }
  }

  let groupJumpTargets = [];

  function updateFloatingToolPositions() {
    if (!groupJumpFloating) return;
    if (window.innerWidth <= 768) {
      groupJumpFloating.style.left = "12px";
      groupJumpFloating.style.top = "";
      groupJumpFloating.style.bottom = "20px";
      return;
    }

    groupJumpFloating.style.left = "20px";
    groupJumpFloating.style.top = "";
    groupJumpFloating.style.bottom = "24px";
  }
  
  function refreshGroupJumpOptions() {
    if (!groupJumpBtn || !groupJumpDropdown) return;
    
    const sections = Array.from(document.querySelectorAll("#linksList .group-section"));
    groupJumpTargets = [];
    groupJumpDropdown.innerHTML = "";
    if (groupJumpCount) {
      groupJumpCount.textContent = `(${sections.length})`;
    }
    
    sections.forEach((section, index) => {
      const header = section.querySelector(".group-header");
      if (!header) return;
      
      const labelEl = header.querySelector(".group-header-left span");
      const rawText = labelEl ? labelEl.textContent : header.textContent;
      const cleanText = (rawText || `分组 ${index + 1}`).replace(/\s+/g, " ").trim();
      
      const item = document.createElement("a");
      item.href = "#";
      item.dataset.index = String(index);
      item.textContent = `${index + 1}. ${cleanText}`;
      groupJumpDropdown.appendChild(item);
      
      groupJumpTargets.push(section);
    });
    
    if (groupJumpTargets.length === 0) {
      const emptyItem = document.createElement("a");
      emptyItem.href = "#";
      emptyItem.textContent = "暂无可跳转分组";
      emptyItem.style.pointerEvents = "none";
      emptyItem.style.opacity = "0.6";
      groupJumpDropdown.appendChild(emptyItem);
    }
    
    groupJumpBtn.disabled = groupJumpTargets.length === 0;
    updateFloatingToolPositions();
  }

  function getLinkGroupInfo(link) {
    if (link.groupId) {
      const group = allGroups.find(g => g.id === link.groupId);
      if (group) {
        return {
          id: group.id,
          name: group.name,
          color: group.color,
          textColor: group.textColor || '#FFFFFF'
        };
      }
    }

    return {
      id: null,
      name: '无分组',
      color: '#9E9E9E',
      textColor: '#FFFFFF'
    };
  }

  function getLinkVisitInfo(link, visitedMap = null) {
    const visited = visitedMap || getVisitedLinks();
    const visitData = visited[link.url];
    const visitCount = visitData ? visitData.count : 0;
    return {
      visitCount,
      lastVisited: visitData ? new Date(visitData.lastVisited).toLocaleString('zh-CN') : '',
      visitClass: visitCount > 0 ? `visited-${((visitCount - 1) % 7) + 1}` : ''
    };
  }

  function getPageCountText(link) {
    const pageCount = Number(link?.pageCount);
    return Number.isInteger(pageCount) && pageCount > 0 ? `${pageCount} 页` : '';
  }

  function getPageCountValue(link) {
    const pageCount = Number(link?.pageCount);
    return Number.isInteger(pageCount) && pageCount > 0 ? pageCount : 0;
  }

  function compareLinks(a, b) {
    if (pageSortOrder !== "off") {
      const pageDiff = getPageCountValue(a) - getPageCountValue(b);
      if (pageDiff !== 0) {
        return pageSortOrder === "asc" ? pageDiff : -pageDiff;
      }
    }

    const timeA = new Date(a.date || 0).getTime();
    const timeB = new Date(b.date || 0).getTime();
    return sortOrder === "oldest" ? timeA - timeB : timeB - timeA;
  }

  function createSnapshotMarker(clickPoint) {
    if (!clickPoint) return null;
    const { x, y, viewportW, viewportH, source } = clickPoint;
    if (!viewportW || !viewportH) return null;

    const marker = document.createElement('div');
    marker.className = 'snapshot-marker';
    marker.style.left = `${(x / viewportW) * 100}%`;
    marker.style.top = `${(y / viewportH) * 100}%`;
    marker.title = `x:${x}, y:${y}`;

    const label = document.createElement('div');
    label.className = 'snapshot-marker-label';
    label.textContent = `${Math.round(x)},${Math.round(y)}`;
    marker.appendChild(label);
    return marker;
  }

  function positionMarkerOnRenderedImage(marker, clickPoint, imageEl, containerEl) {
    if (!marker || !clickPoint || !imageEl || !containerEl) return;
    const { x, y, viewportW, viewportH } = clickPoint;
    if (!viewportW || !viewportH) return;

    const updatePosition = () => {
      const imageRect = imageEl.getBoundingClientRect();
      const containerRect = containerEl.getBoundingClientRect();
      if (!imageRect.width || !imageRect.height || !containerRect.width || !containerRect.height) return;

      const left = (imageRect.left - containerRect.left) + ((x / viewportW) * imageRect.width);
      const top = (imageRect.top - containerRect.top) + ((y / viewportH) * imageRect.height);
      marker.style.left = `${left}px`;
      marker.style.top = `${top}px`;
    };

    if (imageEl.complete) {
      updatePosition();
    } else {
      imageEl.addEventListener('load', updatePosition, { once: true });
    }

    requestAnimationFrame(updatePosition);
  }

  function getPreviewTagsHtml(tags) {
    if (!Array.isArray(tags) || tags.length === 0) {
      return '<span class="preview-empty-text">暂无标签</span>';
    }

    return tags.map(tag =>
      `<span class="link-tag" style="background: ${tag.color}; color: ${tag.textColor || '#ffffff'};" data-tag-text="${escapeHtml(tag.text)}" title="${getTagActionTitle(tag.text)}">${escapeHtml(tag.text)}</span>`
    ).join('');
  }

  function buildPreviewInfoHtml(link, index, visitedMap) {
    const groupInfo = getLinkGroupInfo(link);
    const visitInfo = getLinkVisitInfo(link, visitedMap);
    const source = link.page || '未知';
    const pageCountText = getPageCountText(link);
    const duplicateCount = duplicateUrlMap && duplicateUrlMap[link.url] ? duplicateUrlMap[link.url].length : 1;
    const duplicateText = duplicateCount > 1 ? `重复 ${duplicateCount} 条` : '无重复';
    const descHtml = link.desc
      ? `<div class="preview-desc">${escapeHtml(link.desc)}</div>`
      : '';

    return `
      <div class="preview-info-panel">
        <div class="preview-headline">
          <span class="preview-order">#${index || ''}</span>
          <span class="group-badge" style="background: ${groupInfo.color}; color: ${groupInfo.textColor};">${escapeHtml(groupInfo.name)}</span>
          <span class="preview-meta-pill">${escapeHtml(link.date || '未记录时间')}</span>
          <span class="preview-meta-pill">${duplicateText}</span>
        </div>
        <div class="preview-title">${escapeHtml(title)}</div>
        <a href="${escapeHtml(link.url)}" class="preview-url" target="_blank" rel="noopener noreferrer" data-url="${escapeHtml(link.url)}">${escapeHtml(link.url)}</a>
        <div class="preview-info-grid">
          <div class="preview-info-item">
            <span class="preview-info-label">分组</span>
            <span>${escapeHtml(groupInfo.name)}</span>
          </div>
          <div class="preview-info-item">
            <span class="preview-info-label">来源</span>
            <span>${escapeHtml(source)}</span>
          </div>
          ${pageCountText ? `
          <div class="preview-info-item">
            <span class="preview-info-label">页数</span>
            <span class="preview-page-count">${escapeHtml(pageCountText)}</span>
          </div>` : ''}
          <div class="preview-info-item">
            <span class="preview-info-label">访问次数</span>
            <span class="${visitInfo.visitClass ? `link-visits ${visitInfo.visitClass}` : ''}">${visitInfo.visitCount > 0 ? `已访问 ${visitInfo.visitCount} 次` : '未访问'}</span>
          </div>
          <div class="preview-info-item">
            <span class="preview-info-label">上次访问</span>
            <span>${escapeHtml(visitInfo.lastVisited || '暂无记录')}</span>
          </div>
        </div>
        <div class="preview-tags-row">${getPreviewTagsHtml(link.tags)}</div>
        ${descHtml}
        <div class="preview-actions">
          <a href="${escapeHtml(link.url)}" class="preview-action-btn preview-action-primary" target="_blank" rel="noopener noreferrer" data-url="${escapeHtml(link.url)}">打开网址</a>
          <button type="button" class="preview-action-btn" data-action="copy-url">复制网址</button>
          <button type="button" class="preview-action-btn" data-action="edit-tags">标签</button>
          <button type="button" class="preview-action-btn" data-action="move-group">移动</button>
        </div>
      </div>
    `;
  }

  function buildPreviewCardDetailHtml(link, index, visitedMap) {
    const groupInfo = getLinkGroupInfo(link);
    const visitInfo = getLinkVisitInfo(link, visitedMap);
    const pageCountText = getPageCountText(link);

    const visitHtml = visitInfo.visitCount > 0
      ? `<div class="link-meta">
          <span class="link-visits ${visitInfo.visitClass}">访问 ${visitInfo.visitCount} 次</span>
          <span class="link-date">上次访问: ${escapeHtml(visitInfo.lastVisited)}</span>
        </div>`
      : '';

    const groupBadge = `<span class="group-badge" style="background: ${groupInfo.color}; color: ${groupInfo.textColor}; cursor: pointer;" data-group-name="${escapeHtml(groupInfo.name)}" title="点击过滤此分组">${escapeHtml(groupInfo.name)}</span>`;

    let duplicateBadge = '';
    if (duplicateUrlMap && duplicateUrlMap[link.url] && duplicateUrlMap[link.url].length > 1) {
      const duplicateIds = duplicateUrlMap[link.url];
      const currentPos = duplicateIds.indexOf(link.id);
      const otherIndices = [];
      duplicateIds.forEach((id, pos) => {
        if (pos !== currentPos) {
          const linkIndex = allLinks.findIndex(l => l.id === id);
          otherIndices.push(linkIndex + 1);
        }
      });
      const otherStr = otherIndices.sort((a, b) => a - b).join('、');
      duplicateBadge = `<span class="duplicate-badge" data-duplicate-url="${escapeHtml(link.url)}" title="点击过滤显示所有重复条目">🔗 与${otherStr}重复</span>`;
    }

    const tagsHtml = Array.isArray(link.tags) && link.tags.length > 0
      ? `<div class="link-tags">${link.tags.map(tag =>
          `<span class="link-tag" style="background: ${tag.color}; color: ${tag.textColor || '#ffffff'};" data-tag-text="${escapeHtml(tag.text)}" title="${getTagActionTitle(tag.text)}">${escapeHtml(tag.text)}</span>`
        ).join('')}</div>`
      : '';
    const utagsHtml = getUtagsTagsHtml(link, 'preview');

    const descHtml = link.desc
      ? `<div class="link-description" title="${escapeHtml(link.desc)}">${escapeHtml(link.desc)}</div>`
      : '';

    return `
      <div class="preview-card-wrap">
        <div class="link-card preview-detail-card" data-link-id="${link.id}">
          <div class="link-index">${index || ''}</div>
          <div class="link-content">
            <a href="${escapeHtml(link.url)}" class="link-url preview-detail-link" target="_blank" rel="noopener noreferrer" data-url="${escapeHtml(link.url)}">${escapeHtml(link.url)}</a>
            ${utagsHtml}
            <div class="link-source">来源: ${escapeHtml(link.title || link.page || '未知')} ${groupBadge} ${duplicateBadge}</div>
            <div class="link-date">保存时间: ${escapeHtml(link.date || '')}</div>
            ${pageCountText ? `<div class="link-page-count">页数: <span class="page-count-pill">${escapeHtml(pageCountText)}</span></div>` : ''}
            ${descHtml}
            ${tagsHtml}
            ${visitHtml}
            <div class="link-actions">
              <button class="link-btn link-btn-note" data-id="${link.id}" data-action="edit-card-tags">🏷️ 标签</button>
              <button class="link-btn link-btn-move" data-id="${link.id}" data-action="move-card-group">📁 移动</button>
              <button class="link-btn link-btn-copy" data-url="${escapeHtml(link.url)}" data-action="copy-card-url">📋 复制</button>
              <button class="link-btn link-btn-delete" data-id="${link.id}" data-action="delete-card-link">🗑️ 删除</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  let previewGalleryState = {
    items: [],
    currentIndex: -1
  };

  function buildPreviewGalleryItems(currentLink, currentIndexHint = null, currentVisited = null) {
    const renderedIds = getRenderedLinkIds(linksList);
    const allLinksById = new Map(allLinks.map(link => [Number(link.id), link]));
    const items = [];

    renderedIds.forEach((id, renderIndex) => {
      const link = allLinksById.get(Number(id));
      if (!link || !link.hasSnapshot) return;
      items.push({
        link,
        index: renderIndex + 1,
        visited: currentVisited
      });
    });

    if (items.length === 0 && currentLink?.hasSnapshot) {
      items.push({
        link: currentLink,
        index: currentIndexHint || 1,
        visited: currentVisited
      });
    }

    let currentGalleryIndex = items.findIndex(item => Number(item.link.id) === Number(currentLink?.id));
    if (currentGalleryIndex === -1 && items.length > 0) {
      currentGalleryIndex = 0;
    }

    return {
      items,
      currentIndex: currentGalleryIndex
    };
  }

  async function loadPreviewSnapshotData(linkId, fallbackDataUrl = '') {
    if (fallbackDataUrl && fallbackDataUrl.startsWith('data:image')) {
      return fallbackDataUrl;
    }

    const dataUrl = await getCachedSnapshot(linkId);
    return dataUrl && dataUrl.startsWith('data:image') ? dataUrl : '';
  }

  async function navigatePreviewGallery(direction) {
    const modal = document.getElementById('previewModalV2');
    if (!modal || !modal.classList.contains('show')) return;

    const { items, currentIndex } = previewGalleryState;
    if (!Array.isArray(items) || items.length <= 1 || currentIndex < 0) return;

    const nextIndex = currentIndex + direction;
    if (nextIndex < 0 || nextIndex >= items.length) return;

    const target = items[nextIndex];

    // 先卸掉当前大图再加载下一张：全页快照解码后的位图可达数十 MB，不立即释放则
    // 连续翻页时旧位图堆积，渲染进程被压到 OOM（表现为页面卡死随后崩溃）。
    const currentPreviewImg = modal.querySelector('.preview-container img');
    if (currentPreviewImg) currentPreviewImg.remove();
    const dataUrl = await loadPreviewSnapshotData(target.link.id);
    if (!dataUrl) return;

    const scrollLayer = modal.querySelector('.preview-scroll-layer');
    const preservedScrollTop = scrollLayer ? scrollLayer.scrollTop : 0;

    previewGalleryState.currentIndex = nextIndex;
    showPreviewModalV2({
      mode: 'detail',
      dataUrl,
      clickPoint: target.link.clickPoint,
      link: target.link,
      index: target.index,
      visited: target.visited,
      preserveGallery: true,
      preserveScrollTop: preservedScrollTop
    });
  }

  function isPreviewInteractiveTarget(target) {
    if (!(target instanceof Element)) return false;
    return !!target.closest('a, button, input, textarea, select, label, .link-tag, .group-badge, .duplicate-badge, .preview-url, .preview-action-btn, .link-btn');
  }
  
  // 渲染链接
  function renderLinks() {
    const query = searchInput.value.toLowerCase().trim();
    const visited = getVisitedLinks();
    
    let visible = allLinks;
    const tokens = query.match(/"[^"]+"|\S+/g) || [];
    currentSearchKeywords = tokens.map(k => k.replace(/^"|"$/g, '').trim()).filter(k => k.length > 0);
    
    if (currentSearchKeywords.length > 0) {
      visible = allLinks.filter(link => 
        currentSearchKeywords.some(kw => {
          const groupName = link.groupId ? (allGroups.find(g => g.id === link.groupId)?.name || "") : "无分组";
          const utagsText = getUtagsForUrl(link.url).join(' ');
          return (link.url || "").toLowerCase().includes(kw) ||
          (link.title || "").toLowerCase().includes(kw) ||
          (link.tags ? link.tags.map(t=>t.text).join(' ') : "").toLowerCase().includes(kw) ||
          utagsText.toLowerCase().includes(kw) ||
          (link.desc || "").toLowerCase().includes(kw) ||
          getPageCountText(link).toLowerCase().includes(kw) ||
          (link.page || "").toLowerCase().includes(kw) ||
          groupName.toLowerCase().includes(kw);
        })
      );
    }
    
    // 按当前排序规则排序
    visible = visible.sort(compareLinks);
    
    // 构建重复链接映射缓存
    duplicateUrlMap = {};
    allLinks.forEach(link => {
      if (!duplicateUrlMap[link.url]) {
        duplicateUrlMap[link.url] = [];
      }
      duplicateUrlMap[link.url].push(link.id);
    });
    
    // 更新搜索结果计数显示与清空按钮
    const countBadge = document.getElementById('searchResultCount');
    const clearBtn = document.getElementById('clearSearchBtn');
    
    if (clearBtn) {
      clearBtn.style.display = currentSearchKeywords.length > 0 ? 'inline-block' : 'none';
    }
    
    if (countBadge) {
      if (currentSearchKeywords.length > 0) {
        countBadge.textContent = `找到 ${visible.length} 个`;
        countBadge.style.display = 'inline';
      } else {
        countBadge.style.display = 'none';
      }
    }
    
    // 更新多关键字跳转导航栏
    const navToolbar = document.getElementById('searchNavToolbar');
    if (navToolbar) {
      if (currentSearchKeywords.length > 1) { // 甚至只有1个也可以显示，但多数多词时更有用。为了满足需求，> 0 就显示
        navToolbar.innerHTML = '<span class="search-nav-toolbar-label">快速跳转</span>';
        navToolbar.style.display = 'flex';
        
        const lowerKeywords = currentSearchKeywords.map(k => k.toLowerCase());
        lowerKeywords.forEach((kw, kwIndex) => {
          // 找出当前搜索结果中，包含这个子关键字的 linkId
          const matchingIds = visible.filter(link => {
          const groupName = link.groupId ? (allGroups.find(g => g.id === link.groupId)?.name || "") : "无分组";
          const utagsText = getUtagsForUrl(link.url).join(' ');
          return (link.url || "").toLowerCase().includes(kw) ||
          (link.title || "").toLowerCase().includes(kw) ||
          (link.tags ? link.tags.map(t=>t.text).join(' ') : "").toLowerCase().includes(kw) ||
          utagsText.toLowerCase().includes(kw) ||
          (link.desc || "").toLowerCase().includes(kw) ||
            getPageCountText(link).toLowerCase().includes(kw) ||
            (link.page || "").toLowerCase().includes(kw) ||
            groupName.toLowerCase().includes(kw);
          }).map(l => l.id);
          
          if (matchingIds.length > 0) {
            const btn = document.createElement('button');
            // 原样显示输入的关键字
            const displayKw = currentSearchKeywords[kwIndex];
            btn.className = `nav-tag hl-${kwIndex % 7}`;
            btn.innerHTML = `${escapeHtml(displayKw)} <span class="nav-count" style="opacity:0.7; font-size:11px;">(0/${matchingIds.length})</span>`;
            
            let currentJumpIndex = -1;
            btn.onclick = () => {
              currentJumpIndex = (currentJumpIndex + 1) % matchingIds.length;
              const targetId = matchingIds[currentJumpIndex];
              
              const countSpan = btn.querySelector('.nav-count');
              if (countSpan) countSpan.textContent = `(${currentJumpIndex + 1}/${matchingIds.length})`;
              
              const card = document.querySelector(`.link-card[data-link-id="${targetId}"]`);
              if (card) {
                card.scrollIntoView({ behavior: "smooth", block: "center" });
                // 添加一个一闪而过的选中特效
                card.style.transition = "transform 0.2s, box-shadow 0.2s";
                card.style.transform = "scale(1.02)";
                card.style.boxShadow = "0 0 0 3px var(--accent)";
                setTimeout(() => {
                  card.style.transform = "";
                  card.style.boxShadow = "";
                }, 400);
              }
            };
            navToolbar.appendChild(btn);
          }
        });
      } else {
        navToolbar.style.display = 'none';
        navToolbar.innerHTML = '';
      }
    }

    if (visible.length === 0) {
      resetLazySnapshotObserver();
      linksList.innerHTML = "";
      emptyState.classList.remove("hidden");
      renderFavoriteSidebar();
      refreshGroupJumpOptions();
      updateFloatingToolPositions();
      return;
    }

    if (isThumbnailMode() && getDisplayModeLinks(visible).length === 0) {
      emptyState.classList.add("hidden");
      resetLazySnapshotObserver();
      linksList.innerHTML = '<div class="empty-state"><p>当前筛选结果里没有可用快照</p></div>';
      renderFavoriteSidebar();
      refreshGroupJumpOptions();
      updateFloatingToolPositions();
      return;
    }
    
    emptyState.classList.add("hidden");
    resetLazySnapshotObserver();
    linksList.innerHTML = "";
    linksList.classList.remove("thumb-grid-host");
    
    if (currentView === "all") {
      renderAllView(visible, visited);
    } else if (currentView === "byGroup") {
      renderByGroupView(visible, visited);
    } else if (currentView === "byDomain") {
      renderByDomainView(visible, visited);
    } else if (currentView === "byDate") {
      renderByDateView(visible, visited);
    } else if (currentView === "byNote") {
      renderByTagsView(visible, visited);
    } else if (currentView === "byFavorite") {
      renderByFavoriteView(visible, visited);
    } else if (currentView === "unvisited") {
      renderByVisitStateView(visible, visited);
    }
    
    applyCollapsedState();
    syncFavoriteButtons(linksList);
    renderFavoriteSidebar();
    refreshGroupJumpOptions();
    updateFloatingToolPositions();
  }
  
  // 渲染全部视图
  function renderAllView(links, visited) {
    if (isThumbnailMode()) {
      linksList.classList.add("thumb-grid-host");
    } else {
      linksList.classList.remove("thumb-grid-host");
    }
    renderLinkCollection(linksList, links, visited);
  }
  
  // 渲染按域名分组视图
  function renderByDomainView(links, visited) {
    const collapseView = getActiveGroupedView() || "byDomain";
    const groups = {};
    links.forEach(link => {
      const domain = getBaseDomain(link.url);
      if (!groups[domain]) groups[domain] = [];
      groups[domain].push(link);
    });
    
    Object.keys(groups).sort().forEach(domain => {
      const sortedLinks = groups[domain].sort(compareLinks);

      const section = document.createElement("div");
      section.className = "group-section";
      
      const displayLinks = getDisplayModeLinks(sortedLinks);
      if (displayLinks.length === 0) return;

      const header = document.createElement("div");
      header.className = "group-header";
      header.innerHTML = `
        <div class="group-header-left">
          <input type="checkbox" class="group-select-all" title="全选/取消全选">
          <span>${domain} (${displayLinks.length})</span>
        </div>
        <span class="group-toggle">▾</span>
      `;
      const content = document.createElement("div");
      content.className = "group-content";
      if (isThumbnailMode()) content.classList.add("thumb-grid-host");
      bindGroupCollapseState(header, content, buildGroupCollapseStateKey(collapseView, `domain:${domain}`));
      
      renderLinkCollection(content, sortedLinks, visited);
      
      section.appendChild(header);
      section.appendChild(content);
      linksList.appendChild(section);
      
      // 设置全选逻辑
      setupGroupSelectAll(header, content);
    });
  }
  
  // 渲染按分组视图
  function renderByGroupView(links, visited) {
    const collapseView = getActiveGroupedView() || "byGroup";
    // 先显示无分组的链接
    const globalLinks = links.filter(link => !link.groupId);
    
    if (globalLinks.length > 0) {
      const sortedLinks = globalLinks.sort(compareLinks);

      const section = document.createElement("div");
      section.className = "group-section";
      
      const displayLinks = getDisplayModeLinks(sortedLinks);
      if (displayLinks.length > 0) {
        const header = document.createElement("div");
        header.className = "group-header";
        header.innerHTML = `
          <div class="group-header-left">
            <input type="checkbox" class="group-select-all" title="全选/取消全选">
            <span>
              <span class="group-color" style="background: #9E9E9E; display: inline-block; width: 16px; height: 16px; border-radius: 3px; margin-right: 8px; vertical-align: middle;"></span>
              全局（无分组） (${displayLinks.length})
            </span>
          </div>
          <span class="group-toggle">▾</span>
        `;
        const content = document.createElement("div");
        content.className = "group-content";
        if (isThumbnailMode()) content.classList.add("thumb-grid-host");
        bindGroupCollapseState(header, content, buildGroupCollapseStateKey(collapseView, "group:global"));
        
        renderLinkCollection(content, sortedLinks, visited);
        
        section.appendChild(header);
        section.appendChild(content);
        linksList.appendChild(section);
        
        // 设置全选逻辑
        setupGroupSelectAll(header, content);
      }
    }
    
    // 显示各个分组
    allGroups.forEach(group => {
      const groupLinks = links.filter(link => link.groupId === group.id);
      const sortedLinks = groupLinks.sort(compareLinks);
      
      const section = document.createElement("div");
      section.className = "group-section";
      
      const displayLinks = getDisplayModeLinks(sortedLinks);
      if (displayLinks.length === 0) return;

      const header = document.createElement("div");
      header.className = "group-header";
      header.innerHTML = `
        <div class="group-header-left">
          <input type="checkbox" class="group-select-all" title="全选/取消全选">
          <span>
            <span class="group-color" style="background: ${group.color}; display: inline-block; width: 16px; height: 16px; border-radius: 3px; margin-right: 8px; vertical-align: middle;"></span>
            ${group.name} (${displayLinks.length})
          </span>
        </div>
        <span class="group-toggle">▾</span>
      `;
      const content = document.createElement("div");
      content.className = "group-content";
      if (isThumbnailMode()) content.classList.add("thumb-grid-host");
      bindGroupCollapseState(header, content, buildGroupCollapseStateKey(collapseView, `group:${group.id}`));
      
      renderLinkCollection(content, sortedLinks, visited);
      
      section.appendChild(header);
      section.appendChild(content);
      linksList.appendChild(section);
      
      // 设置全选逻辑
      setupGroupSelectAll(header, content);
    });
  }
  
  // 渲染未访问视图
  function renderByFavoriteView(links, visited) {
    const collapseView = getActiveGroupedView() || "byFavorite";
    const favoriteLinks = links.filter(link => isFavoriteLink(link.id)).sort(compareLinks);
    const normalLinks = links.filter(link => !isFavoriteLink(link.id)).sort(compareLinks);

    [
      { key: "favorite", label: "❤ 已收藏", links: favoriteLinks },
      { key: "normal", label: "♡ 未收藏", links: normalLinks }
    ].forEach(group => {
      const displayLinks = getDisplayModeLinks(group.links);
      if (displayLinks.length === 0) return;

      const section = document.createElement("div");
      section.className = "group-section";

      const header = document.createElement("div");
      header.className = "group-header";
      header.innerHTML = `
        <div class="group-header-left">
          <input type="checkbox" class="group-select-all" title="全选 / 取消全选">
          <span>${group.label} (${displayLinks.length})</span>
        </div>
        <span class="group-toggle">▼</span>
      `;

      const content = document.createElement("div");
      content.className = "group-content";
      if (isThumbnailMode()) content.classList.add("thumb-grid-host");
      bindGroupCollapseState(header, content, buildGroupCollapseStateKey(collapseView, `favorite:${group.key}`));

      renderLinkCollection(content, group.links, visited);

      section.appendChild(header);
      section.appendChild(content);
      linksList.appendChild(section);

      setupGroupSelectAll(header, content);
    });
  }

  function renderByVisitStateView(links, visited) {
    const collapseView = "unvisited";
    const unvisitedLinks = links.filter(link => !visited[link.url]).sort(compareLinks);
    const visitedLinks = links.filter(link => visited[link.url]).sort(compareLinks);

    [
      { key: "unvisited", label: "未访问", links: unvisitedLinks },
      { key: "visited", label: "已访问", links: visitedLinks }
    ].forEach(group => {
      const displayLinks = getDisplayModeLinks(group.links);
      if (displayLinks.length === 0) return;

      const section = document.createElement("div");
      section.className = "group-section";

      const header = document.createElement("div");
      header.className = "group-header";
      header.innerHTML = `
        <div class="group-header-left">
          <input type="checkbox" class="group-select-all" title="全选 / 取消全选">
          <span>${group.label} (${displayLinks.length})</span>
        </div>
        <span class="group-toggle">▼</span>
      `;

      const content = document.createElement("div");
      content.className = "group-content";
      if (isThumbnailMode()) content.classList.add("thumb-grid-host");
      bindGroupCollapseState(header, content, buildGroupCollapseStateKey(collapseView, group.key));

      renderLinkCollection(content, group.links, visited);

      section.appendChild(header);
      section.appendChild(content);
      linksList.appendChild(section);

      setupGroupSelectAll(header, content);
    });

    if (unvisitedLinks.length === 0 && visitedLinks.length === 0) {
      resetLazySnapshotObserver();
      linksList.innerHTML = '<div class="empty-state"><p>没有链接</p></div>';
    }
  }

  function renderUnvisitedView(links, visited) {
    if (unvisitedMode === "aggregate") {
      // 聚合模式：所有未访问的链接归纳到一起
      const unvisited = links.filter(link => !visited[link.url]);
      
      if (unvisited.length === 0) {
        resetLazySnapshotObserver();
        linksList.innerHTML = '<div class="empty-state"><p>所有链接都已访问过</p></div>';
        return;
      }
      
      renderAllView(unvisited, visited);
    } else {
      // 组内模式：根据当前视图类型，在分组内只显示未访问的链接
      renderUnvisitedInGroupView(links, visited);
    }
  }
  
  // 组内未访问视图
  function renderUnvisitedInGroupView(links, visited) {
    const unvisitedLinks = links.filter(link => !visited[link.url]);
    
    if (unvisitedLinks.length === 0) {
      resetLazySnapshotObserver();
      linksList.innerHTML = '<div class="empty-state"><p>所有链接都已访问过</p></div>';
      return;
    }
    
    // 根据之前的视图类型来决定如何分组显示未访问的链接
    const previousView = localStorage.getItem('previousView') || 'byDomain';
    
    if (previousView === 'byDomain') {
      renderByDomainView(unvisitedLinks, visited);
    } else if (previousView === 'byGroup') {
      renderByGroupView(unvisitedLinks, visited);
    } else if (previousView === 'byDate') {
      renderByDateView(unvisitedLinks, visited);
    } else if (previousView === 'byFavorite') {
      renderByFavoriteView(unvisitedLinks, visited);
    } else {
      // 默认按域名分组
      renderByDomainView(unvisitedLinks, visited);
    }
  }
  
  // 按日期分组渲染
  function renderByDateView(links, visited) {
    const collapseView = getActiveGroupedView() || "byDate";
    const dateGroups = {};
    
    // 按日期分组
    links.forEach(link => {
      const dateStr = link.date || '';
      // 提取日期部分 YYYY/MM/DD
      const dateMatch = dateStr.match(/(\d{4})\/(\d{2})\/(\d{2})/);
      if (dateMatch) {
        const [, year, month, day] = dateMatch;
        const dateKey = `${year}/${month}/${day}`;
        const dateDisplay = `${month}月${day}日`;
        
        if (!dateGroups[dateKey]) {
          dateGroups[dateKey] = { display: dateDisplay, links: [] };
        }
        dateGroups[dateKey].links.push(link);
      }
    });
    
    // 按日期排序（从新到旧）
    const sortedDates = Object.keys(dateGroups).sort().reverse();
    
    sortedDates.forEach(dateKey => {
      const group = dateGroups[dateKey];
      const sortedLinks = group.links.sort(compareLinks);

      const section = document.createElement("div");
      section.className = "group-section";
      
      const displayLinks = getDisplayModeLinks(sortedLinks);
      if (displayLinks.length === 0) return;

      const header = document.createElement("div");
      header.className = "group-header";
      header.innerHTML = `
        <div class="group-header-left">
          <input type="checkbox" class="group-select-all" title="全选/取消全选">
          <span>📅 ${group.display} (${displayLinks.length})</span>
        </div>
        <span class="group-toggle">▾</span>
      `;
      const content = document.createElement("div");
      content.className = "group-content";
      if (isThumbnailMode()) content.classList.add("thumb-grid-host");
      bindGroupCollapseState(header, content, buildGroupCollapseStateKey(collapseView, `date:${dateKey}`));
      
      renderLinkCollection(content, sortedLinks, visited);
      
      section.appendChild(header);
      section.appendChild(content);
      linksList.appendChild(section);
      
      // 设置全选逻辑
      setupGroupSelectAll(header, content);
    });
  }
  
  // 按标签分组渲染
  function renderByTagsView(links, visited) {
    const collapseView = getActiveGroupedView() || "byNote";
    // 收集所有出现过的标签
    const tagMap = new Map();
    const withoutTags = [];
    
    links.forEach(link => {
      if (!link.tags || link.tags.length === 0) {
        withoutTags.push(link);
      } else {
        link.tags.forEach(tag => {
          if (!tagMap.has(tag.text)) {
            tagMap.set(tag.text, { color: tag.color, textColor: tag.textColor || '#ffffff', links: [] });
          }
          tagMap.get(tag.text).links.push(link);
        });
      }
    });

    const sortedTags = Array.from(tagMap.keys()).sort();
    
    if (sortedTags.length > 0) {
      sortedTags.forEach(tagText => {
        const tagInfo = tagMap.get(tagText);
        const groupLinks = tagInfo.links;
        const sortedGroupLinks = groupLinks.sort(compareLinks);
        
        const section = document.createElement("div");
        section.className = "group-section";
        
        const displayLinks = getDisplayModeLinks(sortedGroupLinks);
        if (displayLinks.length === 0) return;

        const header = document.createElement("div");
        header.className = "group-header";
        header.innerHTML = `
          <div class="group-header-left">
            <input type="checkbox" class="group-select-all" title="全选/取消全选">
            <span style="display:inline-flex; align-items:center;">🏷️ <span class="link-tag" style="background:${tagInfo.color}; color:${tagInfo.textColor}; margin-left:8px;">${escapeHtml(tagText)}</span> (${displayLinks.length})</span>
          </div>
          <span class="group-toggle">▾</span>
        `;
        const content = document.createElement("div");
        content.className = "group-content";
        if (isThumbnailMode()) content.classList.add("thumb-grid-host");
        bindGroupCollapseState(header, content, buildGroupCollapseStateKey(collapseView, `tag:${tagText}`));
        
        renderLinkCollection(content, sortedGroupLinks, visited);
        
        section.appendChild(header);
        section.appendChild(content);
        linksList.appendChild(section);
        
        setupGroupSelectAll(header, content);
        bindTagAction(header.querySelector('.link-tag'));
      });
    }
    
    if (withoutTags.length > 0) {
      const sortedWithoutLinks = withoutTags.sort(compareLinks);

      const section = document.createElement("div");
      section.className = "group-section";
      
      const displayLinks = getDisplayModeLinks(sortedWithoutLinks);
      if (displayLinks.length > 0) {
        const header = document.createElement("div");
        header.className = "group-header";
        header.innerHTML = `
          <div class="group-header-left">
            <input type="checkbox" class="group-select-all" title="全选/取消全选">
            <span>⚪ 无标签 (${displayLinks.length})</span>
          </div>
          <span class="group-toggle">▾</span>
        `;
        const content = document.createElement("div");
        content.className = "group-content";
        if (isThumbnailMode()) content.classList.add("thumb-grid-host");
        bindGroupCollapseState(header, content, buildGroupCollapseStateKey(collapseView, "tag:__untagged__"));
        
        renderLinkCollection(content, sortedWithoutLinks, visited);
        
        section.appendChild(header);
        section.appendChild(content);
        linksList.appendChild(section);
        
        setupGroupSelectAll(header, content);
      }
    }
    
    if (sortedTags.length === 0 && withoutTags.length === 0) {
      resetLazySnapshotObserver();
      linksList.innerHTML = '<div class="empty-state">没有链接</div>';
    }
  }
  
  // ===== 快照懒加载（内存关键路径）=====
  // renderLinkCollection 对全部链接一次性建卡（无分页/虚拟化）。旧实现每张卡建卡即加载
  // 全尺寸快照：325KB 级 dataUrl + 等量解码位图 × 数千张同时驻留 → 标签页 GB 级内存，
  // 此时翻页再多加载一张全尺寸快照就会把渲染进程压垮（先卡死后崩溃）。
  // 改为 IntersectionObserver 只保持「视口内 ±200px」的快照，滚出视口立即释放位图。
  let lazySnapshotObserver = null;
  function getLazySnapshotObserver() {
    if (lazySnapshotObserver) return lazySnapshotObserver;
    lazySnapshotObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const el = entry.target;
        if (entry.isIntersecting) {
          if (el.dataset.lazyKind === 'card') {
            loadCardSnapshot(el);
          } else {
            loadThumbSnapshot(el);
          }
        } else {
          releaseLazySnapshot(el);
        }
      });
    }, { rootMargin: '200px 0px', threshold: 0.01 });
    return lazySnapshotObserver;
  }

  // 重新渲染列表前调用：断开旧观察目标，避免已被移除的卡片被观察器强引用而无法回收
  function resetLazySnapshotObserver() {
    if (lazySnapshotObserver) {
      lazySnapshotObserver.disconnect();
      lazySnapshotObserver = null;
    }
  }
  function bindThumbnailOverlayInteractions(container) {
    container.querySelectorAll('.thumb-tag, .utags-tag').forEach(tagEl => {
      bindTagAction(tagEl);
    });

    container.querySelectorAll('.thumb-group-badge[data-group-name]').forEach(badgeEl => {
      badgeEl.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const groupName = e.currentTarget.dataset.groupName;
        if (groupName) {
          filterByKeyword(groupName);
        }
      });
    });

    container.querySelectorAll('.thumb-duplicate-badge[data-duplicate-url]').forEach(badgeEl => {
      badgeEl.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const dupUrl = e.currentTarget.dataset.duplicateUrl;
        if (dupUrl) {
          filterByKeyword(dupUrl);
        }
      });
    });
  }

  // 滚出视口：移除 img 与标记，立即释放解码位图和对 dataUrl 字符串的引用（否则要等 GC）
  function releaseLazySnapshot(el) {
    if (!el || el.dataset.lazyLoaded !== '1') return;
    const img = el.querySelector('img');
    if (img) img.remove();
    const marker = el.querySelector('.snapshot-marker');
    if (marker) marker.remove();
    el.dataset.lazyLoaded = '0';
  }

  function loadThumbSnapshot(media) {
    if (!media || media.dataset.lazyLoaded === '1' || media.dataset.lazyLoaded === 'missing') return;
    media.dataset.lazyLoaded = '1';
    const overlayHtml = media.dataset.thumbOverlay || '';
    getCachedSnapshot(media.dataset.linkId).then(dataUrl => {
      if (!media.isConnected) return; // 加载期间卡片已被重渲染替换
      if (!dataUrl || !dataUrl.startsWith('data:image')) {
        media.dataset.lazyLoaded = 'missing';
        media.innerHTML = `${overlayHtml}<div class="thumb-empty thumb-empty-missing">快照缺失</div>`;
        bindThumbnailOverlayInteractions(media);
        return;
      }
      media.innerHTML = `${overlayHtml}<img src="${dataUrl}" alt="快照缩略图" decoding="async">`;
      bindThumbnailOverlayInteractions(media);
      const clickPoint = media._thumbClickPoint || null;
      const marker = createSnapshotMarker(clickPoint);
      if (marker) {
        media.appendChild(marker);
        const imgEl = media.querySelector('img');
        positionMarkerOnRenderedImage(marker, clickPoint, imgEl, media);
      }
    }).catch(err => {
      media.dataset.lazyLoaded = '0';
      console.error('加载缩略图快照失败:', err);
    });
  }

  function loadCardSnapshot(el) {
    if (!el || el.dataset.lazyLoaded === '1' || el.dataset.lazyLoaded === 'missing') return;
    el.dataset.lazyLoaded = '1';
    getCachedSnapshot(el.dataset.linkId).then(dataUrl => {
      if (!el.isConnected) return;
      if (!dataUrl || !dataUrl.startsWith('data:image')) {
        el.dataset.lazyLoaded = 'missing';
        return;
      }
      const link = el._lazyLink || null;
      el.innerHTML = '';
      const img = document.createElement('img');
      img.src = dataUrl;
      img.alt = '快照预览';
      img.decoding = 'async';
      img.onclick = (e) => {
        e.stopPropagation();
        if (link) {
          showPreviewModalV2({
            mode: 'detail',
            dataUrl,
            clickPoint: link.clickPoint || null,
            link,
            index: el._lazyIndex,
            visited: el._lazyVisited
          });
        }
      };
      el.appendChild(img);
      const clickPoint = link ? (link.clickPoint || null) : null;
      const marker = createSnapshotMarker(clickPoint);
      if (marker) {
        el.appendChild(marker);
        positionMarkerOnRenderedImage(marker, clickPoint, img, el);
      }
    }).catch(err => {
      el.dataset.lazyLoaded = '0';
      console.error('加载快照失败:', err);
    });
  }

  // 点击缩略图打开大图：按需读取（懒加载后多数卡片未预载，LRU 缓存或 IDB 命中）
  async function openThumbPreview(link, index, visited) {
    let dataUrl = '';
    try {
      dataUrl = await getCachedSnapshot(link.id);
    } catch (err) {
      console.error('打开大图读取快照失败:', err);
    }
    if (!dataUrl || !dataUrl.startsWith('data:image')) {
      console.warn('缩略图快照缺失或无效:', link.id, link.url);
      return;
    }
    showPreviewModalV2({
      mode: 'detail',
      dataUrl,
      clickPoint: link.clickPoint,
      link,
      index,
      visited
    });
  }

  // 创建链接卡片
  function createThumbnailCard(link, index, visited) {
    const card = document.createElement("article");
    card.className = "thumb-card";
    card.dataset.linkId = link.id;

    const groupInfo = getLinkGroupInfo(link);
    const title = link.title || link.page || link.url || '未命名链接';
    const tagList = Array.isArray(link.tags) ? link.tags : [];
    let duplicateBadge = '';
    if (duplicateUrlMap && duplicateUrlMap[link.url] && duplicateUrlMap[link.url].length > 1) {
      const duplicateIds = duplicateUrlMap[link.url];
      const currentPos = duplicateIds.indexOf(link.id);
      const otherIndices = [];
      duplicateIds.forEach((id, pos) => {
        if (pos !== currentPos) {
          const linkIndex = allLinks.findIndex(l => l.id === id);
          otherIndices.push(linkIndex + 1);
        }
      });
      const duplicateText = otherIndices.length > 0
        ? `重复 ${otherIndices.sort((a, b) => a - b).join('、')}`
        : `重复 ${duplicateIds.length - 1}`;
      duplicateBadge = `<span class="thumb-duplicate-badge" data-duplicate-url="${escapeHtml(link.url)}" title="点击过滤显示所有重复条目">${duplicateText}</span>`;
    }
    const visibleTags = tagList.map(tag =>
      `<span class="thumb-tag" style="background: ${tag.color}; color: ${tag.textColor || '#ffffff'};" data-tag-text="${escapeHtml(tag.text)}" title="${isTagUrl(tag.text) ? '点击直接打开此网址' : '点击过滤带有此标签的条目'}">${escapeHtml(tag.text)}</span>`
    ).join('');
    const utagsOverlayHtml = getUtagsTagsHtml(link, 'thumb');
    const mediaBorderColor = groupInfo.color || '#9E9E9E';
    const overlayHtml = `
      <div class="thumb-overlay-top">
        <div class="thumb-top-row">
          <span class="thumb-index-badge">#${index}</span>
          <span class="thumb-group-badge" style="background: ${groupInfo.color}; color: ${groupInfo.textColor};" data-group-name="${escapeHtml(groupInfo.name)}" title="点击过滤此分组">${escapeHtml(groupInfo.name)}</span>
          ${utagsOverlayHtml}
          ${duplicateBadge}
        </div>
        ${tagList.length > 0 ? `<div class="thumb-tags">${visibleTags}</div>` : ''}
      </div>
    `;

    card.innerHTML = `
      <label class="thumb-select-toggle" title="选择此缩略图">
        <input type="checkbox" class="link-checkbox thumb-select-checkbox" data-id="${link.id}" ${isLinkSelected(link.id) ? 'checked' : ''}>
      </label>
      <button type="button" class="thumb-favorite-btn" data-id="${link.id}" title="收藏到侧栏">♡</button>
      <button type="button" class="thumb-media" id="thumb-${link.id}" style="--thumb-border-color: ${mediaBorderColor};" title="查看大图和详细信息">
        ${overlayHtml}
        <div class="thumb-empty">🖼️</div>
      </button>
    `;

    const media = card.querySelector(`#thumb-${link.id}`);
    const checkbox = card.querySelector('.thumb-select-checkbox');

    bindThumbnailOverlayInteractions(media);

    if (checkbox) {
      checkbox.addEventListener('click', (e) => {
        e.stopPropagation();
      });
      checkbox.addEventListener('change', () => {
        setLinkSelected(link.id, checkbox.checked);
        updateBatchToolbar();
      });
    }

    const favoriteBtn = card.querySelector('.thumb-favorite-btn');
    if (favoriteBtn) {
      favoriteBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFavoriteLink(link.id);
      });
    }

    // 懒加载：进入视口再由观察器按需加载快照；点击大图时按需读取。
    // 不把全尺寸 dataUrl 捕获进闭包——数千张卡同时驻留会把标签页撑到 GB 级内存。
    media.dataset.lazySnapshot = '';
    media.dataset.lazyKind = 'thumb';
    media.dataset.lazyLoaded = '0';
    media.dataset.linkId = link.id;
    media.dataset.thumbOverlay = overlayHtml;
    media._thumbClickPoint = link.clickPoint || null;
    media.addEventListener('click', (e) => {
      e.stopPropagation();
      openThumbPreview(link, index, visited);
    });
    getLazySnapshotObserver().observe(media);

    return card;
  }

  function createLinkCard(link, index, visited) {
    const card = document.createElement("div");
    card.className = "link-card";
    card.dataset.linkId = link.id;
    
    const visitData = visited[link.url];
    const visitInfo = buildVisitMetaHtml(visitData);
    
    // 获取分组信息
    const groupId = link.groupId;
    let groupBadge = '';
    let groupColor = '#9E9E9E'; // 默认无分组颜色
    
    if (groupId) {
      const group = allGroups.find(g => g.id === groupId);
      if (group) {
        groupBadge = `<span class="group-badge" style="background: ${group.color}; color: ${group.textColor || '#FFFFFF'}; cursor: pointer;" data-group-name="${escapeHtml(group.name)}" title="点击过滤此分组">${group.name}</span>`;
        groupColor = group.color;
      }
    } else {
      groupBadge = `<span class="group-badge" style="background: #9E9E9E; cursor: pointer;" data-group-name="无分组" title="点击过滤无分组">无分组</span>`;
    }
    
    // 设置分组颜色边框
    card.style.borderLeftColor = groupColor;
    
    // 检查是否是重复链接 - 优化：使用缓存的重复链接映射
    let duplicateBadge = '';
    if (duplicateUrlMap && duplicateUrlMap[link.url] && duplicateUrlMap[link.url].length > 1) {
      const duplicateIds = duplicateUrlMap[link.url];
      const currentPos = duplicateIds.indexOf(link.id);
      
      // 获取其他重复链接的序号
      const otherIndices = [];
      duplicateIds.forEach((id, pos) => {
        if (pos !== currentPos) {
          const linkIndex = allLinks.findIndex(l => l.id === id);
          otherIndices.push(linkIndex + 1);
        }
      });
      
      const otherStr = otherIndices.sort((a, b) => a - b).join('、');
      duplicateBadge = `<span class="duplicate-badge" data-duplicate-url="${escapeHtml(link.url)}" title="点击过滤显示所有重复条目">🔗 与${otherStr}重复</span>`;
    }
    
    // 标签显示
    let tagsDisplay = '';
    if (link.tags && link.tags.length > 0) {
      const tagsHrml = link.tags.map(tag => 
        `<span class="link-tag" style="background: ${tag.color}; color: ${tag.textColor || '#ffffff'};" data-tag-text="${escapeHtml(tag.text)}" title="点击过滤带有此标签的条目">${highlightText(tag.text, currentSearchKeywords)}</span>`
      ).join('');
      tagsDisplay = `<div class="link-tags">${tagsHrml}</div>`;
    }
    const utagsDisplay = getUtagsTagsHtml(link, 'card');
      
    // 描述显示
    const descDisplay = link.desc
      ? `<div class="link-description" title="${escapeHtml(link.desc)}">${highlightText(link.desc, currentSearchKeywords)}</div>`
      : '';
    const pageCountText = getPageCountText(link);
    const pageCountDisplay = pageCountText
      ? `<div class="link-page-count">页数: <span class="page-count-pill">${escapeHtml(pageCountText)}</span></div>`
      : '';
    
    card.innerHTML = `
      <input type="checkbox" class="link-checkbox" data-id="${link.id}" style="margin-right: 10px; cursor: pointer;" ${isLinkSelected(link.id) ? 'checked' : ''}>
      <div class="link-index">${index}</div>
      <div class="link-content">
        <a href="${escapeHtml(link.url)}" class="link-url" target="_blank" data-url="${escapeHtml(link.url)}">${highlightText(link.url, currentSearchKeywords)}</a>
        ${utagsDisplay}
        <div class="link-source">来源: ${highlightText(link.title || link.page || '未知', currentSearchKeywords)} ${groupBadge} ${duplicateBadge}</div>
        <div class="link-date">保存时间: ${escapeHtml(link.date || '')}</div>
        ${pageCountDisplay}
        ${descDisplay}
        ${tagsDisplay}
        ${visitInfo}
        <div class="link-actions">
          <button class="link-btn link-btn-favorite" data-id="${link.id}" title="收藏到侧栏">♡ 收藏</button>
          <button class="link-btn link-btn-note" data-id="${link.id}">🏷️ 标签</button>
          <button class="link-btn link-btn-move" data-id="${link.id}">📁 移动</button>
          <button class="link-btn link-btn-copy" data-url="${escapeHtml(link.url)}">📋 复制</button>
          <button class="link-btn link-btn-clear-visit" data-url="${escapeHtml(link.url)}" title="只清除这一条链接的访问次数与上次访问时间">🧹 清理访问</button>
          <button class="link-btn link-btn-delete" data-id="${link.id}">🗑️ 删除</button>
        </div>
      </div>
      <div class="link-snapshot" id="snapshot-${link.id}" title="查看大图预览">
        <div class="no-snapshot">🖼️</div>
      </div>
    `;

    // 懒加载快照：进入视口再加载、滚出即释放，防止数千张全尺寸快照同时驻留把标签页撑爆
    if (link.hasSnapshot) {
      const snapshotEl = card.querySelector(`#snapshot-${link.id}`);
      if (snapshotEl) {
        snapshotEl.dataset.lazySnapshot = '';
        snapshotEl.dataset.lazyKind = 'card';
        snapshotEl.dataset.lazyLoaded = '0';
        snapshotEl.dataset.linkId = link.id;
        snapshotEl._lazyLink = link;
        snapshotEl._lazyIndex = index;
        snapshotEl._lazyVisited = visited;
        getLazySnapshotObserver().observe(snapshotEl);
      }
    }
    
    // 复选框事件
    const checkbox = card.querySelector('.link-checkbox');
    checkbox.addEventListener('change', () => {
      setLinkSelected(link.id, checkbox.checked);
      updateBatchToolbar();
    });
    
    // 重复标签点击事件 - 过滤显示所有重复条目
    const dupBadge = card.querySelector('.duplicate-badge');
    if (dupBadge) {
      dupBadge.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const dupUrl = dupBadge.dataset.duplicateUrl;
        if (dupUrl) {
          filterByKeyword(dupUrl);
        }
      });
    }
    // 自定义标签胶囊点击事件 - 过滤显示该标签
    card.querySelectorAll('.link-tag, .utags-tag').forEach(tagEl => {
      bindTagAction(tagEl);
    });
    
    // 分组胶囊点击事件 - 过滤显示该分组
    card.querySelectorAll('.group-badge[data-group-name]').forEach(badgeEl => {
      badgeEl.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const groupName = e.currentTarget.dataset.groupName;
        // 如果是"无分组"，也可以作为关键字去搜索，看是否匹配需求（如果搜索框逻辑能匹配到就好）
        if (groupName) {
          filterByKeyword(groupName);
        }
      });
    });
    
    // 点击链接记录访问：左键走 click、中键走 mousedown，两者互斥，避免同一次点击被记两遍
    const linkEl = card.querySelector(".link-url");
    linkEl.addEventListener("mousedown", (e) => {
      // 中键（button 1）不会触发 click 事件，只能在这里记录
      if (e.button === 1) {
        recordVisit(e.currentTarget.dataset.url);
      }
    });
    linkEl.addEventListener("click", (e) => {
      if (e.button === 0) {
        recordVisit(e.currentTarget.dataset.url);
      }
    });

    // 收藏按钮
    card.querySelector(".link-btn-favorite").addEventListener("click", (e) => {
      const id = parseInt(e.currentTarget.dataset.id, 10);
      toggleFavoriteLink(id);
    });
    
    // 备注按钮
    card.querySelector(".link-btn-note").addEventListener("click", (e) => {
      const id = parseInt(e.currentTarget.dataset.id);
      showTagDialog(id);
    });
    
    // 移动按钮
    card.querySelector(".link-btn-move").addEventListener("click", (e) => {
      const id = parseInt(e.currentTarget.dataset.id);
      showMoveDialog(id);
    });
    
    // 复制按钮
    card.querySelector(".link-btn-copy").addEventListener("click", (e) => {
      const url = e.currentTarget.dataset.url;
      navigator.clipboard.writeText(url).then(() => {
        e.currentTarget.textContent = "✓ 已复制";
        setTimeout(() => {
          e.currentTarget.textContent = "📋 复制";
        }, 1500);
      });
    });

    // 清理这一条链接的访问记录（只对本条有效）
    card.querySelector(".link-btn-clear-visit").addEventListener("click", (e) => {
      const btn = e.currentTarget;
      const url = btn.dataset.url;
      const visited = getVisitedLinks();
      if (!visited[url]) {
        btn.textContent = "无记录";
        setTimeout(() => { btn.textContent = "🧹 清理访问"; }, 1200);
        return;
      }
      delete visited[url];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(visited));
      const content = btn.closest(".link-content");
      // 访问行可能残留多行，全部清掉
      if (content) {
        content.querySelectorAll(".link-meta").forEach(el => {
          if (el.querySelector(".link-visits")) el.remove();
        });
      }
      btn.textContent = "✓ 已清理";
      setTimeout(() => { btn.textContent = "🧹 清理访问"; }, 1500);
      // 未访问/已访问分组视图下需要重新分组
      if (currentView === "unvisited") renderLinks();
    });
    
    // 删除按钮
    card.querySelector(".link-btn-delete").addEventListener("click", (e) => {
      const id = parseInt(e.currentTarget.dataset.id);
      deleteLink(id);
    });
    
    return card;
  }
  
  // 显示标签对话框 (原备注对话框)
  function showTagDialog(linkId, { zIndex = 10000, afterSave } = {}) {
    const link = allLinks.find(l => l.id === linkId);
    if (!link) return;
    
    // 初始化本地副本以进行编辑
    let currentTags = Array.isArray(link.tags) ? [...link.tags] : [];
    
    const dialog = document.createElement('div');
    dialog.className = 'modal show';
    dialog.style.zIndex = String(zIndex);
    dialog.innerHTML = `
      <div class="modal-content" style="width: min(860px, 92vw); max-width: min(860px, 92vw); max-height: 88vh; z-index: ${zIndex + 1};">
        <div class="modal-header">
          <h2>编辑标签</h2>
          <button class="modal-close" id="tagDialogClose">✕</button>
        </div>
        <div class="modal-body" style="max-height: calc(88vh - 90px); overflow-y: auto;">
          <p style="margin-bottom: 15px; color: var(--text-muted); font-size: 14px; word-break: break-all;">
            ${escapeHtml(link.url)}
          </p>
          
          <div id="tagsContainer" style="min-height: 88px; padding: 10px; border: 2px solid var(--border); border-radius: 6px; background: var(--bg); display: flex; flex-direction: column; gap: 8px;">
            <!-- 标签将会被渲染在这里 -->
          </div>
          
          <div class="tag-input-group" style="align-items: center; gap: 12px; flex-wrap: wrap;">
            <input type="text" id="tagTextInput" placeholder="输入新标签..." maxlength="30" style="flex: 1; min-width: 150px;">
            <div style="display:flex; gap:12px; align-items:center; flex-shrink: 0;">
              <label style="font-size:13px; font-weight:bold; color:var(--text-muted); display:flex; align-items:center; gap:6px; cursor:pointer;" title="自定义胶囊背景色">
                背景<input type="color" id="tagColorInput" value="#0B74FF" style="width:40px;height:40px;padding:2px;cursor:pointer;border:2px solid var(--border);border-radius:6px;">
              </label>
              <label style="font-size:13px; font-weight:bold; color:var(--text-muted); display:flex; align-items:center; gap:6px; cursor:pointer;" title="自定义胶囊内文字的颜色">
                文字<input type="color" id="tagTextColorInput" value="#ffffff" style="width:40px;height:40px;padding:2px;cursor:pointer;border:2px solid var(--border);border-radius:6px;">
              </label>
            </div>
            <button class="btn btn-primary" id="addTagBtn" style="padding: 8px 20px; white-space: nowrap; height: 40px;">添加</button>
          </div>
          
          <div style="margin-top: 15px; border-top: 1px solid var(--border); padding-top: 10px;">
            <div style="font-size: 13px; color: var(--text-muted); margin-bottom: 8px;">标签列表 (点击快速添加)：</div>
            <div style="position: relative; margin-bottom: 10px;">
              <input
                type="text"
                id="historicalTagSearchInput"
                placeholder="搜索标签：空格分隔，匹配任意一个"
                style="width: 100%; padding: 10px 42px 10px 12px; border: 2px solid var(--border); border-radius: 6px; font-size: 14px; box-sizing: border-box;"
              >
              <button
                type="button"
                id="historicalTagSearchClear"
                title="清空搜索"
                style="display: none; position: absolute; right: 10px; top: 50%; transform: translateY(-50%); width: 24px; height: 24px; border: none; background: transparent; color: #5f6368; font-size: 22px; line-height: 24px; cursor: pointer; padding: 0;"
              >×</button>
            </div>
            <div id="historicalTagsContainer" style="display: flex; flex-direction: column; gap: 8px; max-height: 180px; overflow-y: auto;">
              <!-- 历史标签渲染在此处 -->
            </div>
          </div>
          
          <div style="display: flex; gap: 10px; justify-content: flex-end; align-items: center; margin-top: 25px; flex-wrap: wrap;">
            <div style="display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap;">
            <button class="btn btn-secondary" id="tagDialogCancel">取消</button>
            <button class="btn btn-danger" id="clearTags">清空全标签</button>
            <button class="btn btn-success" id="confirmTags">保存</button>
            </div>
          </div>
        </div>
      </div>
    `;
    
    document.body.appendChild(dialog);
    
    const container = dialog.querySelector('#tagsContainer');
    const textInput = dialog.querySelector('#tagTextInput');
    const colorInput = dialog.querySelector('#tagColorInput');
    const textColorInput = dialog.querySelector('#tagTextColorInput');
    const historicalContainer = dialog.querySelector('#historicalTagsContainer');
    const historicalTagSearchInput = dialog.querySelector('#historicalTagSearchInput');
    const historicalTagSearchClear = dialog.querySelector('#historicalTagSearchClear');
    textInput.maxLength = 2048;
    
    // 收集所有已存在的标签以供快速选择
    const allExistingTags = [];
    const tagMap = new Map();
    allLinks.forEach(l => {
        if (Array.isArray(l.tags)) {
            l.tags.forEach(t => {
                if (!tagMap.has(t.text)) {
                    tagMap.set(t.text, true);
                    allExistingTags.push(t);
                }
            });
        }
    });

    function createTagCapsule(tag, options = {}) {
      const { editable = false, historical = false, index = -1 } = options;
      const span = document.createElement('span');
      const textC = tag.textColor || '#ffffff';
      const isUrl = isTagUrl(tag.text);

      span.className = `edit-tag-capsule ${isUrl ? 'edit-tag-capsule-url' : 'edit-tag-capsule-text'}`;
      span.style.background = tag.color;
      span.style.color = textC;
      span.style.cursor = 'pointer';
      span.title = editable ? '点击重新编辑标签' : '点击直接添加此标签';

      if (historical) {
        span.style.opacity = '0.7';
        span.onmouseenter = () => span.style.opacity = '1';
        span.onmouseleave = () => span.style.opacity = '0.7';
      }

      span.innerHTML = `
        <span class="edit-tag-main">${escapeHtml(tag.text)}</span>
        ${editable ? `<span class="edit-tag-delete" data-index="${index}">✕</span>` : ''}
      `;

      span.addEventListener('click', (e) => {
        if (editable) {
          if (e.target.classList.contains('edit-tag-delete')) return;
          textInput.value = tag.text;
          colorInput.value = tag.color;
          textColorInput.value = textC;
          textInput.focus();
          return;
        }

        const existingIndex = currentTags.findIndex(t => t.text === tag.text);
        if (existingIndex >= 0) {
          currentTags[existingIndex].color = tag.color;
          currentTags[existingIndex].textColor = textC;
        } else {
          currentTags.push({ text: tag.text, color: tag.color, textColor: textC });
        }
        renderEditTags();
      });

      return span;
    }

    function renderTagSection(containerEl, title, tags, options = {}) {
      if (!tags.length) return;

      const section = document.createElement('div');
      section.className = 'edit-tag-section';

      const titleEl = document.createElement('div');
      titleEl.className = 'edit-tag-section-title';
      titleEl.textContent = `${title} (${tags.length})`;

      const body = document.createElement('div');
      body.className = 'edit-tag-section-body';

      tags.forEach(tag => {
        const capsule = createTagCapsule(tag, {
          ...options,
          index: options.editable ? currentTags.indexOf(tag) : -1
        });
        body.appendChild(capsule);
      });

      section.appendChild(titleEl);
      section.appendChild(body);
      containerEl.appendChild(section);
    }

    function renderHistoricalTags(searchText = '') {
      const keyword = searchText.trim().toLowerCase();
      const filteredTags = keyword
        ? allExistingTags.filter(tag => {
            const text = (tag.text || '').toLowerCase();
            const keywords = keyword
              .split(/\s+/)
              .map(part => part.trim())
              .filter(Boolean);

            return keywords.length > 0 && keywords.some(part => text.includes(part));
          })
        : allExistingTags;

      if (filteredTags.length === 0) {
        historicalContainer.innerHTML = keyword
          ? '<span style="font-size: 12px; color: var(--text-muted); font-style: italic;">没有找到匹配的标签</span>'
          : '<span style="font-size: 12px; color: var(--text-muted); font-style: italic;">暂无可用标签</span>';
        return;
      }

      historicalContainer.innerHTML = '';
      const historicalTextTags = filteredTags.filter(tag => !isTagUrl(tag.text));
      const historicalUrlTags = filteredTags.filter(tag => isTagUrl(tag.text));

      renderTagSection(historicalContainer, '文字标签', historicalTextTags, { historical: true });
      renderTagSection(historicalContainer, '网址标签', historicalUrlTags, { historical: true });
    }

    function updateHistoricalSearchClearButton() {
      historicalTagSearchClear.style.display = historicalTagSearchInput.value.trim() ? 'block' : 'none';
    }
    
    function renderEditTags() {
      container.innerHTML = '';
      if (currentTags.length === 0) {
        container.innerHTML = '<span style="color:var(--text-muted); font-size:13px; font-style:italic;">暂无标签</span>';
        return;
      }
      const textTags = currentTags.filter(tag => !isTagUrl(tag.text));
      const urlTags = currentTags.filter(tag => isTagUrl(tag.text));

      renderTagSection(container, '文字标签', textTags, { editable: true });
      renderTagSection(container, '网址标签', urlTags, { editable: true });
      
      container.querySelectorAll('.edit-tag-delete').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parseInt(e.currentTarget.dataset.index);
          currentTags.splice(idx, 1);
          renderEditTags();
        });
      });
      return;

      currentTags.forEach((tag, index) => {
        const span = document.createElement('span');
        span.className = 'edit-tag-capsule';
        span.style.background = tag.color;
        const textC = tag.textColor || '#ffffff';
        span.style.color = textC;
        span.style.cursor = 'pointer';
        span.title = '点击重新编辑标签';
        span.innerHTML = `${escapeHtml(tag.text)} <span class="edit-tag-delete" data-index="${index}">✕</span>`;
        
        span.addEventListener('click', (e) => {
          if (e.target.classList.contains('edit-tag-delete')) return;
          textInput.value = tag.text;
          colorInput.value = tag.color;
          textColorInput.value = textC;
          textInput.focus();
        });
        
        container.appendChild(span);
      });
      
      // 绑定删除事件
      container.querySelectorAll('.edit-tag-delete').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parseInt(e.currentTarget.dataset.index);
          currentTags.splice(idx, 1);
          renderEditTags();
        });
      });
    }
    
    renderEditTags();
    
    renderHistoricalTags();

    textInput.focus();
    
    function addNewTag() {
      const text = textInput.value.trim();
      const color = colorInput.value;
      const textColor = textColorInput.value;
      if (text) {
        const existingIndex = currentTags.findIndex(t => t.text === text);
        if (existingIndex >= 0) {
          currentTags[existingIndex].color = color;
          currentTags[existingIndex].textColor = textColor;
        } else {
          currentTags.push({ text, color, textColor });
        }
        textInput.value = '';
        renderEditTags();
      }
    }
    
    dialog.querySelector('#addTagBtn').addEventListener('click', addNewTag);
    textInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addNewTag();
      }
    });
    historicalTagSearchInput.addEventListener('input', (e) => {
      updateHistoricalSearchClearButton();
      renderHistoricalTags(e.target.value);
    });
    historicalTagSearchClear.addEventListener('click', () => {
      historicalTagSearchInput.value = '';
      updateHistoricalSearchClearButton();
      renderHistoricalTags('');
      historicalTagSearchInput.focus();
    });
    updateHistoricalSearchClearButton();
    
    dialog.querySelector('#tagDialogClose').addEventListener('click', () => dialog.remove());
    dialog.querySelector('#tagDialogCancel').addEventListener('click', () => dialog.remove());
    
    dialog.querySelector('#clearTags').addEventListener('click', () => {
      currentTags = [];
      renderEditTags();
    });
    
    dialog.querySelector('#confirmTags').addEventListener('click', () => {
      link.tags = currentTags;
      DB.saveLinks(allLinks).then(() => {
        renderLinks();
        dialog.remove();
        if (afterSave) afterSave(link);
      });
    });
    
    // 点击背景关闭
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.remove();
    });
  }

  function getSelectedLinks() {
    const selectedIds = getSelectedLinkIds();
    return allLinks.filter(link => selectedIds.includes(link.id));
  }

  function showBatchTagDialog() {
    const selectedLinks = getSelectedLinks();
    if (selectedLinks.length === 0) {
      alert('请先选择要打标签的链接');
      return;
    }

    const dialog = document.createElement('div');
    dialog.className = 'modal show';
    dialog.style.zIndex = '10000';
    dialog.innerHTML = `
      <div class="modal-content" style="width: min(860px, 92vw); max-width: min(860px, 92vw); max-height: 88vh; z-index: 10001;">
        <div class="modal-header">
          <h2>批量编辑标签</h2>
          <button class="modal-close" id="batchTagDialogClose">×</button>
        </div>
        <div class="modal-body" style="max-height: calc(88vh - 90px); overflow-y: auto;">
          <p style="margin-bottom: 15px; color: var(--text-muted); font-size: 14px;">
            已选中 ${selectedLinks.length} 个条目，正在批量编辑标签。
          </p>
          <div style="display:flex; gap:10px; align-items:center; margin-bottom: 12px; flex-wrap: wrap;">
            <input type="text" id="batchSelectedTagSearchInput" placeholder="搜索已选条目的标签..." style="flex: 1; min-width: 220px; padding: 10px 12px; border: 2px solid var(--border); border-radius: 6px; font-size: 14px; box-sizing: border-box;">
            <button class="btn btn-secondary" id="batchSelectedTagSearchClear" type="button">清空搜索</button>
            <button class="btn btn-danger" id="batchDeleteMatchedTagsBtn" type="button">删除过滤标签</button>
          </div>
          <div id="batchSelectedTagSearchMeta" style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);"></div>
          <div id="batchTagsContainer" style="min-height: 88px; padding: 10px; border: 2px solid var(--border); border-radius: 6px; background: var(--bg); display: flex; flex-direction: column; gap: 8px;"></div>
          <div class="tag-input-group" style="align-items: center; gap: 12px; flex-wrap: wrap;">
            <input type="text" id="batchTagTextInput" placeholder="输入新标签..." maxlength="30" style="flex: 1; min-width: 150px;">
            <label style="font-size: 13px; color: var(--text-muted); display: flex; align-items: center; gap: 6px;">
              背景
              <input type="color" id="batchTagColorInput" value="#795548" style="width: 42px; height: 42px; padding: 2px; border: 2px solid var(--border); border-radius: 6px;">
            </label>
            <label style="font-size: 13px; color: var(--text-muted); display: flex; align-items: center; gap: 6px;">
              文字
              <input type="color" id="batchTagTextColorInput" value="#ffffff" style="width: 42px; height: 42px; padding: 2px; border: 2px solid var(--border); border-radius: 6px;">
            </label>
            <button class="btn btn-primary" id="batchAddTagBtn" style="padding: 8px 20px; white-space: nowrap; height: 40px;">添加</button>
          </div>
          <div style="margin-top: 15px; border-top: 1px solid var(--border); padding-top: 10px;">
            <div style="font-size: 13px; color: var(--text-muted); margin-bottom: 8px;">标签列表 (点击快速添加)：</div>
            <div style="position: relative; margin-bottom: 10px;">
              <input type="text" id="batchHistoricalTagSearchInput" placeholder="搜索标签：空格分隔，匹配任意一个" style="width: 100%; padding: 10px 42px 10px 12px; border: 2px solid var(--border); border-radius: 6px; font-size: 14px; box-sizing: border-box;" />
              <button type="button" id="batchHistoricalTagSearchClear" title="清空搜索" style="display: none; position: absolute; right: 10px; top: 50%; transform: translateY(-50%); width: 24px; height: 24px; border: none; background: transparent; color: #5f6368; font-size: 22px; line-height: 24px; cursor: pointer; padding: 0;">x</button>
            </div>
            <div id="batchHistoricalTagsContainer" style="display: flex; flex-direction: column; gap: 8px; max-height: 180px; overflow-y: auto;"></div>
          </div>
          <div style="display: flex; gap: 10px; justify-content: flex-end; align-items: center; margin-top: 25px; flex-wrap: wrap;">
            <div style="display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap;">
              <button class="btn btn-secondary" id="batchTagDialogCancel">取消</button>
              <button class="btn btn-danger" id="batchClearTags">清空本次标签</button>
              <button class="btn btn-success" id="confirmBatchTags">保存</button>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(dialog);

    const linkTagStates = selectedLinks.map((link, index) => ({
      id: link.id,
      label: String(link.url || link.title || link.page || `条目 ${index + 1}`),
      tags: Array.isArray(link.tags)
        ? link.tags.map(tag => ({
            text: String(tag?.text || '').trim(),
            color: tag?.color || '#795548',
            textColor: tag?.textColor || '#ffffff'
          })).filter(tag => tag.text)
        : []
    }));
    let currentTags = [];
    const container = dialog.querySelector('#batchTagsContainer');
    const textInput = dialog.querySelector('#batchTagTextInput');
    const colorInput = dialog.querySelector('#batchTagColorInput');
    const textColorInput = dialog.querySelector('#batchTagTextColorInput');
    const batchSelectedTagSearchInput = dialog.querySelector('#batchSelectedTagSearchInput');
    const batchSelectedTagSearchClear = dialog.querySelector('#batchSelectedTagSearchClear');
    const batchDeleteMatchedTagsBtn = dialog.querySelector('#batchDeleteMatchedTagsBtn');
    const batchSelectedTagSearchMeta = dialog.querySelector('#batchSelectedTagSearchMeta');
    const historicalContainer = dialog.querySelector('#batchHistoricalTagsContainer');
    const historicalTagSearchInput = dialog.querySelector('#batchHistoricalTagSearchInput');
    const historicalTagSearchClear = dialog.querySelector('#batchHistoricalTagSearchClear');
    textInput.maxLength = 2048;
    let batchSelectedTagKeyword = '';

    function batchTagSearchMatchesDialog(tagText) {
      const keyword = batchSelectedTagKeyword.trim().toLowerCase();
      if (!keyword) return true;
      return String(tagText || '').trim().toLowerCase().includes(keyword);
    }

    function batchUpdateSearchMetaDialog() {
      if (!batchSelectedTagSearchMeta) return;

      const keyword = batchSelectedTagKeyword.trim();
      if (!keyword) {
        batchSelectedTagSearchMeta.textContent = `当前显示全部 ${selectedLinks.length} 个选中条目。`;
        return;
      }

      let matchedLinks = 0;
      let matchedTags = 0;
      linkTagStates.forEach((linkState) => {
        const count = linkState.tags.filter(tag => batchTagSearchMatchesDialog(tag.text)).length;
        if (count > 0) {
          matchedLinks += 1;
          matchedTags += count;
        }
      });

      batchSelectedTagSearchMeta.textContent = `搜索“${keyword}”后，显示 ${matchedLinks} 个条目，匹配到 ${matchedTags} 个已有标签。`;
    }

    textInput.placeholder = '输入新标签...';
    colorInput.value = '#0B74FF';
    colorInput.style.width = '40px';
    colorInput.style.height = '40px';
    colorInput.style.padding = '2px';
    colorInput.style.cursor = 'pointer';
    colorInput.style.border = '2px solid var(--border)';
    colorInput.style.borderRadius = '6px';
    textColorInput.style.width = '40px';
    textColorInput.style.height = '40px';
    textColorInput.style.padding = '2px';
    textColorInput.style.cursor = 'pointer';
    textColorInput.style.border = '2px solid var(--border)';
    textColorInput.style.borderRadius = '6px';

    const colorLabel = colorInput.closest('label');
    const textColorLabel = textColorInput.closest('label');
    [colorLabel, textColorLabel].forEach((label) => {
      if (!label) return;
      label.style.fontSize = '13px';
      label.style.fontWeight = 'bold';
      label.style.color = 'var(--text-muted)';
      label.style.display = 'flex';
      label.style.alignItems = 'center';
      label.style.gap = '6px';
      label.style.cursor = 'pointer';
    });

    if (historicalTagSearchInput) {
      historicalTagSearchInput.placeholder = '搜索标签：空格分隔，匹配任意一个';
      historicalTagSearchInput.setAttribute('style', 'width: 100%; padding: 10px 42px 10px 12px; border: 2px solid var(--border); border-radius: 6px; font-size: 14px; box-sizing: border-box;');
    }

    if (historicalTagSearchClear) {
      historicalTagSearchClear.textContent = '×';
      historicalTagSearchClear.title = '清空搜索';
    }

    const allExistingTags = [];
    const tagMap = new Map();
    allLinks.forEach(link => {
      if (!Array.isArray(link.tags)) return;
      link.tags.forEach(tag => {
        const tagText = String(tag?.text || '').trim();
        if (!tagText || tagMap.has(tagText)) return;
        tagMap.set(tagText, true);
        allExistingTags.push({
          text: tagText,
          color: tag?.color || '#795548',
          textColor: tag?.textColor || '#ffffff'
        });
      });
    });

    function createBatchTagCapsule(tag, options = {}) {
      const { editable = false, historical = false, index = -1 } = options;
      const span = document.createElement('span');
      const textC = tag.textColor || '#ffffff';
      const isUrl = isTagUrl(tag.text);

      span.className = `edit-tag-capsule ${isUrl ? 'edit-tag-capsule-url' : 'edit-tag-capsule-text'}`;
      span.style.background = tag.color;
      span.style.color = textC;
      span.style.cursor = 'pointer';
      span.title = editable ? '点击重新编辑标签' : '点击直接添加此标签';

      if (historical) {
        span.style.opacity = '0.7';
        span.onmouseenter = () => span.style.opacity = '1';
        span.onmouseleave = () => span.style.opacity = '0.7';
      }

      span.innerHTML = `
        <span class="edit-tag-main">${escapeHtml(tag.text)}</span>
        ${editable ? `<span class="edit-tag-delete" data-index="${index}">×</span>` : ''}
      `;

      span.addEventListener('click', (e) => {
        if (editable) {
          if (e.target.classList.contains('edit-tag-delete')) return;
          textInput.value = tag.text;
          colorInput.value = tag.color;
          textColorInput.value = textC;
          textInput.focus();
          return;
        }

        const existingIndex = currentTags.findIndex(item => item.text === tag.text);
        if (existingIndex >= 0) {
          currentTags[existingIndex].color = tag.color;
          currentTags[existingIndex].textColor = textC;
        } else {
          currentTags.push({ text: tag.text, color: tag.color, textColor: textC });
        }
        renderBatchEditTags();
      });

      return span;
    }

    function createPerLinkTagCapsule(linkState, tag, tagIndex) {
      const span = document.createElement('span');
      const textC = tag.textColor || '#ffffff';
      span.className = `edit-tag-capsule ${isTagUrl(tag.text) ? 'edit-tag-capsule-url' : 'edit-tag-capsule-text'}`;
      span.style.background = tag.color;
      span.style.color = textC;
      span.style.cursor = 'pointer';
      span.title = '点击重新编辑标签';
      span.innerHTML = `
        <span class="edit-tag-main">${escapeHtml(tag.text)}</span>
        <span class="edit-tag-delete" data-index="${tagIndex}">×</span>
      `;

      span.addEventListener('click', (e) => {
        const deleteBtn = e.target.closest('.edit-tag-delete');
        if (deleteBtn) {
          e.stopPropagation();
          linkState.tags.splice(tagIndex, 1);
          renderBatchEditTags();
          return;
        }

        textInput.value = tag.text;
        colorInput.value = tag.color;
        textColorInput.value = textC;
        textInput.focus();
      });

      return span;
    }

    function renderBatchTagSection(containerEl, title, tags, options = {}) {
      if (!tags.length) return;

      const section = document.createElement('div');
      section.className = 'edit-tag-section';

      const titleEl = document.createElement('div');
      titleEl.className = 'edit-tag-section-title';
      titleEl.textContent = `${title} (${tags.length})`;

      const body = document.createElement('div');
      body.className = 'edit-tag-section-body';

      tags.forEach(tag => {
        const capsule = createBatchTagCapsule(tag, {
          ...options,
          index: options.editable ? currentTags.indexOf(tag) : -1
        });
        body.appendChild(capsule);
      });

      section.appendChild(titleEl);
      section.appendChild(body);
      containerEl.appendChild(section);
    }

    function renderBatchHistoricalTags(searchText = '') {
      const keyword = searchText.trim().toLowerCase();
      const filteredTags = keyword
        ? allExistingTags.filter(tag => {
            const text = (tag.text || '').toLowerCase();
            const keywords = keyword.split(/\s+/).map(part => part.trim()).filter(Boolean);
            return keywords.length > 0 && keywords.some(part => text.includes(part));
          })
        : allExistingTags;

      if (filteredTags.length === 0) {
        historicalContainer.innerHTML = keyword
          ? '<span style="font-size: 12px; color: var(--text-muted); font-style: italic;">没有找到匹配的标签</span>'
          : '<span style="font-size: 12px; color: var(--text-muted); font-style: italic;">暂无可用标签</span>';
        return;
      }

      historicalContainer.innerHTML = '';
      const historicalTextTags = filteredTags.filter(tag => !isTagUrl(tag.text));
      const historicalUrlTags = filteredTags.filter(tag => isTagUrl(tag.text));

      renderBatchTagSection(historicalContainer, '文字标签', historicalTextTags, { historical: true });
      renderBatchTagSection(historicalContainer, '网址标签', historicalUrlTags, { historical: true });
    }

    function updateBatchHistoricalSearchClearButton() {
      historicalTagSearchClear.style.display = historicalTagSearchInput.value.trim() ? 'block' : 'none';
    }

    function renderBatchEditTags() {
      container.innerHTML = '';
      if (currentTags.length === 0) {
        container.innerHTML = '<span style="color:var(--text-muted); font-size:13px; font-style:italic;">暂无标签</span>';
        return;
      }

      const textTags = currentTags.filter(tag => !isTagUrl(tag.text));
      const urlTags = currentTags.filter(tag => isTagUrl(tag.text));

      renderBatchTagSection(container, '文字标签', textTags, { editable: true });
      renderBatchTagSection(container, '网址标签', urlTags, { editable: true });

      container.querySelectorAll('.edit-tag-delete').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parseInt(e.currentTarget.dataset.index, 10);
          currentTags.splice(idx, 1);
          renderBatchEditTags();
        });
      });
    }

    function renderBatchEditTags() {
      container.innerHTML = '';

      if (currentTags.length > 0) {
        const filteredCurrentTags = currentTags.filter(tag => batchTagSearchMatchesDialog(tag.text));
        const textTags = filteredCurrentTags.filter(tag => !isTagUrl(tag.text));
        const urlTags = filteredCurrentTags.filter(tag => isTagUrl(tag.text));
        renderBatchTagSection(container, '本次批量添加', textTags, { editable: true });
        renderBatchTagSection(container, '本次批量添加网址标签', urlTags, { editable: true });
      }

      linkTagStates.forEach((linkState, index) => {
        const visibleTags = linkState.tags.filter(tag => batchTagSearchMatchesDialog(tag.text));
        if (batchSelectedTagKeyword.trim() && visibleTags.length === 0) {
          return;
        }

        const section = document.createElement('div');
        section.className = 'edit-tag-section batch-tag-link-section';

        const titleEl = document.createElement('div');
        titleEl.className = 'edit-tag-section-title';
        titleEl.textContent = `条目 ${index + 1}`;

        const metaEl = document.createElement('div');
        metaEl.className = 'batch-tag-link-meta';
        metaEl.textContent = linkState.label;

        section.appendChild(titleEl);
        section.appendChild(metaEl);

        if (!visibleTags.length) {
          const emptyEl = document.createElement('span');
          emptyEl.style.color = 'var(--text-muted)';
          emptyEl.style.fontSize = '13px';
          emptyEl.style.fontStyle = 'italic';
          emptyEl.textContent = '暂无标签';
          section.appendChild(emptyEl);
        } else {
          const body = document.createElement('div');
          body.className = 'edit-tag-section-body';
          visibleTags.forEach((tag) => {
            const tagIndex = linkState.tags.findIndex(item => item.text === tag.text);
            if (tagIndex >= 0) {
              body.appendChild(createPerLinkTagCapsule(linkState, linkState.tags[tagIndex], tagIndex));
            }
          });
          section.appendChild(body);
        }

        container.appendChild(section);
      });

      container.querySelectorAll('.edit-tag-delete').forEach(btn => {
        const section = btn.closest('.edit-tag-section');
        const title = section?.querySelector('.edit-tag-section-title')?.textContent || '';
        if (!title.startsWith('本次批量添加')) return;
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parseInt(e.currentTarget.dataset.index, 10);
          currentTags.splice(idx, 1);
          renderBatchEditTags();
        });
      });

      if (!currentTags.length && !linkTagStates.some(linkState => {
        if (!batchSelectedTagKeyword.trim()) return true;
        return linkState.tags.some(tag => batchTagSearchMatchesDialog(tag.text));
      })) {
        container.innerHTML = '<span style="color:var(--text-muted); font-size:13px; font-style:italic;">没有匹配当前搜索的标签</span>';
      }

      batchUpdateSearchMetaDialog();
    }

    function addNewBatchTag() {
      const text = textInput.value.trim();
      const color = colorInput.value;
      const textColor = textColorInput.value;
      if (!text) return;

      const existingIndex = currentTags.findIndex(tag => tag.text === text);
      if (existingIndex >= 0) {
        currentTags[existingIndex].color = color;
        currentTags[existingIndex].textColor = textColor;
      } else {
        currentTags.push({ text, color, textColor });
      }

      textInput.value = '';
      renderBatchEditTags();
    }

    renderBatchEditTags();
    renderBatchHistoricalTags();
    updateBatchHistoricalSearchClearButton();
    textInput.focus();

    dialog.querySelector('#batchAddTagBtn').addEventListener('click', addNewBatchTag);
    textInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addNewBatchTag();
      }
    });
    historicalTagSearchInput.addEventListener('input', (e) => {
      updateBatchHistoricalSearchClearButton();
      renderBatchHistoricalTags(e.target.value);
    });
    historicalTagSearchClear.addEventListener('click', () => {
      historicalTagSearchInput.value = '';
      updateBatchHistoricalSearchClearButton();
      renderBatchHistoricalTags('');
      historicalTagSearchInput.focus();
    });
    batchSelectedTagSearchInput?.addEventListener('input', (e) => {
      batchSelectedTagKeyword = String(e.target.value || '');
      renderBatchEditTags();
    });
    batchSelectedTagSearchClear?.addEventListener('click', () => {
      batchSelectedTagKeyword = '';
      batchSelectedTagSearchInput.value = '';
      batchSelectedTagSearchInput.focus();
      renderBatchEditTags();
    });
    batchDeleteMatchedTagsBtn?.addEventListener('click', () => {
      const keyword = batchSelectedTagKeyword.trim();
      if (!keyword) {
        alert('请先输入要过滤的标签内容');
        return;
      }

      let removedCount = 0;

      linkTagStates.forEach((linkState) => {
        const beforeCount = linkState.tags.length;
        linkState.tags = linkState.tags.filter((tag) => !batchTagSearchMatchesDialog(tag.text));
        removedCount += beforeCount - linkState.tags.length;
      });

      const pendingBeforeCount = currentTags.length;
      currentTags = currentTags.filter((tag) => !batchTagSearchMatchesDialog(tag.text));
      removedCount += pendingBeforeCount - currentTags.length;

      if (removedCount === 0) {
        alert(`没有找到匹配过滤内容的标签：${keyword}`);
        return;
      }

      renderBatchEditTags();
    });

    dialog.querySelector('#batchTagDialogClose').addEventListener('click', () => dialog.remove());
    dialog.querySelector('#batchTagDialogCancel').addEventListener('click', () => dialog.remove());
    dialog.querySelector('#batchClearTags').addEventListener('click', () => {
      currentTags = [];
      renderBatchEditTags();
    });
    dialog.querySelector('#confirmBatchTags').addEventListener('click', () => {
      const nextTags = currentTags
        .map(tag => ({
          text: String(tag.text || '').trim(),
          color: tag.color || '#795548',
          textColor: tag.textColor || '#ffffff'
        }))
        .filter(tag => tag.text);

      selectedLinks.forEach(link => {
        const linkState = linkTagStates.find(item => item.id === link.id);
        const existingTags = linkState
          ? linkState.tags.map(tag => ({
              text: String(tag.text || '').trim(),
              color: tag.color || '#795548',
              textColor: tag.textColor || '#ffffff'
            })).filter(tag => tag.text)
          : [];
        nextTags.forEach(tag => {
          const existingIndex = existingTags.findIndex(item => item.text === tag.text);
          if (existingIndex >= 0) {
            existingTags[existingIndex].color = tag.color;
            existingTags[existingIndex].textColor = tag.textColor;
          } else {
            existingTags.push({ ...tag });
          }
        });
        link.tags = existingTags;
      });

      DB.saveLinks(allLinks).then(() => {
        renderLinks();
        dialog.remove();
      });
    });

    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.remove();
    });
  }
  
  // 显示移动对话框
  function showMoveDialog(linkId) {
    const link = allLinks.find(l => l.id === linkId);
    if (!link) return;
    
    let options = '<option value="">全局（无分组）</option>';
    allGroups.forEach(group => {
      const selected = link.groupId === group.id ? 'selected' : '';
      options += `<option value="${group.id}" ${selected}>${group.name}</option>`;
    });
    
    const dialog = document.createElement('div');
    dialog.className = 'modal show';
    dialog.style.zIndex = '10000';
    dialog.innerHTML = `
      <div class="modal-content" style="max-width: 400px; z-index: 10001;">
        <div class="modal-header">
          <h2>移动链接到分组</h2>
          <button class="modal-close" id="moveDialogClose">✕</button>
        </div>
        <div class="modal-body">
          <p style="margin-bottom: 15px; color: var(--text-muted); font-size: 14px;">
            ${escapeHtml(link.url.substring(0, 60))}${link.url.length > 60 ? '...' : ''}
          </p>
          <select id="moveToGroup" style="width: 100%; padding: 10px; border: 2px solid var(--border); border-radius: 6px; font-size: 14px; margin-bottom: 15px; position: relative; z-index: 10002;">
            ${options}
          </select>
          <div style="display: flex; gap: 10px; justify-content: flex-end; position: relative; z-index: 10002;">
            <button class="btn btn-secondary" id="moveDialogCancel">取消</button>
            <button class="btn btn-primary" id="confirmMove">确定</button>
          </div>
        </div>
      </div>
    `;
    
    document.body.appendChild(dialog);
    
    // 关闭按钮
    const closeBtn = dialog.querySelector('#moveDialogClose');
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dialog.remove();
    });
    
    // 取消按钮
    const cancelBtn = dialog.querySelector('#moveDialogCancel');
    cancelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dialog.remove();
    });
    
    // 确定按钮
    const confirmBtn = dialog.querySelector('#confirmMove');
    confirmBtn.addEventListener('click', () => {
      const newGroupId = dialog.querySelector('#moveToGroup').value || null;
      moveLinkToGroup(linkId, newGroupId);
      dialog.remove();
    });
    
    // 点击背景关闭
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) {
        dialog.remove();
      }
    });
  }
  
  // 移动链接到分组
  function moveLinkToGroup(linkId, newGroupId) {
    const link = allLinks.find(l => l.id === linkId);
    if (link) {
      link.groupId = newGroupId;
      DB.saveLinks(allLinks).then(() => {
        renderLinks();
      });
    }
  }
  
  // 视图切换
  viewTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      // 管理分组按钮、折叠按钮和按日期分组按钮特殊处理
      if (tab.id === "manageGroupsBtn" || tab.id === "toggleGroupsBtn" || tab.id === "byDateBtn") {
        return; // 不切换视图
      }

      if (tab.dataset.view === "thumbGrid") {
        currentDisplayMode = isThumbnailMode() ? "card" : "thumb";
        localStorage.setItem('currentDisplayMode', currentDisplayMode);
        syncViewTabState();
        renderLinks();
        return;
      }

      // 保存之前的视图（用于组内未访问模式）
      if (currentView !== "unvisited") {
        localStorage.setItem('previousView', currentView);
      }

      currentView = tab.dataset.view;
      localStorage.setItem('currentView', currentView);
      syncViewTabState();
      renderLinks();
    });
  });
  
  // 按日期分组按钮
  const byDateBtn = document.getElementById("byDateBtn");
  if (byDateBtn) {
    byDateBtn.addEventListener("click", () => {
      if (currentView !== "unvisited") {
        localStorage.setItem('previousView', currentView);
      }
      currentView = "byDate";
      localStorage.setItem('currentView', currentView);
      syncViewTabState();
      renderLinks();
    });
  }
  
  if (groupJumpBtn && groupJumpDropdown) {
    groupJumpBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      groupJumpDropdown.classList.toggle("show");
    });

    groupJumpDropdown.addEventListener("click", (e) => {
      const item = e.target.closest("a[data-index]");
      if (!item) return;
      e.preventDefault();
      
      const selectedIndex = Number(item.dataset.index);
      if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= groupJumpTargets.length) {
        return;
      }
      
      const section = groupJumpTargets[selectedIndex];
      const header = section.querySelector(".group-header");
      if (!header) return;
      
      if (header.classList.contains("collapsed")) {
        const content = section.querySelector(".group-content");
        setGroupCollapsedClasses(header, content, false);
        setGroupCollapsedStateValue(header.dataset.groupStateKey || "", false);
      }
      
      section.scrollIntoView({ block: "start" });
      header.classList.add("jump-highlight");
      setTimeout(() => header.classList.remove("jump-highlight"), 500);
      groupJumpDropdown.classList.remove("show");
    });
  }

  window.addEventListener("resize", updateFloatingToolPositions);
  
  // 折叠/展开所有分组
  toggleGroupsBtn.addEventListener("click", () => {
    groupsCollapsed = !groupsCollapsed;
    localStorage.setItem('groupsCollapsed', groupsCollapsed);
    
    const allGroupHeaders = document.querySelectorAll(".group-header");
    const allGroupContents = document.querySelectorAll(".group-content");
    
    allGroupHeaders.forEach(header => {
      if (groupsCollapsed) {
        header.classList.add("collapsed");
      } else {
        header.classList.remove("collapsed");
      }
    });
    
    allGroupContents.forEach(content => {
      if (groupsCollapsed) {
        content.classList.add("collapsed");
      } else {
        content.classList.remove("collapsed");
      }
    });

    allGroupHeaders.forEach(header => {
      setGroupCollapsedStateValue(header.dataset.groupStateKey || "", groupsCollapsed);
    });
    
    // 更新按钮文字
    toggleGroupsBtn.textContent = groupsCollapsed ? "📂 展开分组" : "📂 折叠分组";
  });
  
  // 删除链接
  async function deleteLink(id) {
    if (!confirm("确定要删除这个链接吗？")) return;

    // 链接已迁至 IndexedDB（v3）：单条 delete，不再整份数组读-改-写
    await DB.deleteLink(id);
    allLinks = allLinks.filter(l => l.id !== id);
    selectedLinkIds.delete(id);
    renderLinks();
    updateCount();
    updateBadge();
    DB.deleteSnapshot(id).then(() => {
      if (isThumbnailMode()) renderLinks();
    });
  }
  
  // 清空全部
  clearAllBtn.addEventListener("click", async () => {
    const snapshotCount = allLinks.filter(link => link.hasSnapshot).length;
    const linksText = snapshotCount > 0
      ? `${allLinks.length} 个链接（含 ${snapshotCount} 张快照）`
      : `${allLinks.length} 个链接`;
    if (!confirm(`确定要清空所有数据吗？\n\n将删除：\n${linksText}\n${favoriteLinkIds.length} 个收藏夹条目\n${favoriteSearchTags.length} 个快捷标签`)) return;
    
    // 清空所有快照与链接（均已存 IndexedDB）
    await DB.clearAllSnapshots();
    await DB.clearLinks();

    favoriteLinkIds = [];
    favoriteSearchTags = [];

    chrome.storage.local.set({
      [FAVORITE_LINK_IDS_STORAGE_KEY]: favoriteLinkIds,
      [FAVORITE_SEARCH_TAGS_STORAGE_KEY]: favoriteSearchTags
    }, () => {
      allLinks = [];
      selectedLinkIds.clear();
      renderLinks();
      renderFavoriteSidebar();
      updateCount();
      updateBadge();
    });
  });
  
  // 清空访问记录（访问次数 + 上次访问时间）
  clearVisitBtn.addEventListener("click", () => {
    const visited = getVisitedLinks();
    const visitCount = Object.keys(visited).length;
    if (visitCount === 0) {
      alert("没有访问记录！");
      return;
    }
    if (!confirm(`确定清空 ${visitCount} 个链接的访问记录（访问次数、上次访问时间）吗？`)) return;
    localStorage.removeItem(STORAGE_KEY);
    renderLinks();
    clearVisitBtn.textContent = "✓ 已清空";
    setTimeout(() => {
      clearVisitBtn.textContent = "🧹 清空访问";
    }, 1500);
  });
  
  // 保存HTML下拉菜单事件
  const htmlDropdown = saveHtmlDropdown ? saveHtmlDropdown.querySelector(".dropdown-content") : null;
  
  document.getElementById("exportAllHtmlSnap")?.addEventListener("click", (e) => { 
    e.preventDefault(); 
    if (htmlDropdown) htmlDropdown.classList.remove("show");
    exportLinks("html", { snapshots: true, selected: false }); 
  });
  document.getElementById("exportAllHtmlNoSnap")?.addEventListener("click", (e) => { 
    e.preventDefault(); 
    if (htmlDropdown) htmlDropdown.classList.remove("show");
    exportLinks("html", { snapshots: false, selected: false }); 
  });
  document.getElementById("exportSelectedHtmlSnap")?.addEventListener("click", (e) => { 
    e.preventDefault(); 
    if (htmlDropdown) htmlDropdown.classList.remove("show");
    exportLinks("html", { snapshots: true, selected: true }); 
  });
  document.getElementById("exportSelectedHtmlNoSnap")?.addEventListener("click", (e) => { 
    e.preventDefault(); 
    if (htmlDropdown) htmlDropdown.classList.remove("show");
    exportLinks("html", { snapshots: false, selected: true }); 
  });

  // 保存HTML默认按钮 (点击展开)
  saveHtmlBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (groupJumpDropdown) groupJumpDropdown.classList.remove("show");
    if (autoCloseModal) autoCloseModal.classList.remove("show");
    importDataDropdown?.classList.remove('show');
    if (htmlDropdown) htmlDropdown.classList.toggle("show");
  });

  autoCloseMenuBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (groupJumpDropdown) groupJumpDropdown.classList.remove("show");
    if (htmlDropdown) htmlDropdown.classList.remove("show");
    syncAutoCloseUI();
    autoCloseModal?.classList.add("show");
    if (getAutoCloseMode() === 'group') {
      setTimeout(() => autoCloseGroupSearch?.focus(), 50);
    }
  });

  document.querySelectorAll('input[name="autoCloseMode"]').forEach(radio => {
    radio.addEventListener("change", () => {
      setAutoCloseMode(radio.value);
      syncAutoCloseUI();
    });
  });

  // 点击页面其他地方关闭下拉菜单
  window.addEventListener("click", (e) => {
    if (htmlDropdown && htmlDropdown.classList.contains("show") && !e.target.closest(".dropdown")) {
      htmlDropdown.classList.remove("show");
    }
    if (exportDataDropdown && exportDataDropdown.classList.contains("show") && !e.target.closest(".dropdown")) {
      exportDataDropdown.classList.remove("show");
    }
    if (importDataDropdown && importDataDropdown.classList.contains("show") && !e.target.closest(".dropdown")) {
      importDataDropdown.classList.remove("show");
    }
    if (groupJumpDropdown && groupJumpDropdown.classList.contains("show") && !e.target.closest(".group-jump-dropdown")) {
      groupJumpDropdown.classList.remove("show");
    }
  });
  
  // 保存TXT按钮
  saveTxtBtn.addEventListener("click", () => {
    exportLinks("txt");
  });
  
  // 批量操作按钮
  setExportPrefixBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    if (htmlDropdown) htmlDropdown.classList.remove('show');
    const currentValue = sanitizeExportPrefix(exportFilePrefix);
    const input = prompt(
      '设置保存前缀。\n示例：Chrome、Edge、工作浏览器\n留空并确定可清除前缀。',
      currentValue
    );
    if (input === null) return;
    exportFilePrefix = sanitizeExportPrefix(input);
    chrome.storage.local.set({ [EXPORT_PREFIX_STORAGE_KEY]: exportFilePrefix }, () => {
      updateExportPrefixButtonText();
    });
  });

  const batchMoveBtn = document.getElementById("batchMoveBtn");
  const batchDeleteBtn = document.getElementById("batchDeleteBtn");
  const batchCancelBtn = document.getElementById("batchCancelBtn");
  let batchTagBtn = document.getElementById("batchTagBtn");
  if (!batchTagBtn && batchCancelBtn?.parentElement) {
    batchTagBtn = document.createElement("button");
    batchTagBtn.id = "batchTagBtn";
    batchTagBtn.className = "btn btn-warning";
    batchTagBtn.textContent = "🏷️ 批量标签";
    batchCancelBtn.insertAdjacentElement("afterend", batchTagBtn);
  }
  
  if (batchMoveBtn) batchMoveBtn.addEventListener("click", showBatchMoveDialog);
  if (batchDeleteBtn) batchDeleteBtn.addEventListener("click", batchDeleteLinks);
  if (batchCancelBtn) batchCancelBtn.addEventListener("click", cancelBatchSelection);
  if (batchTagBtn) batchTagBtn.addEventListener("click", showBatchTagDialog);
  
  // 批量工具栏全选复选框
  const batchSelectAllCheckbox = document.getElementById('batchSelectAllCheckbox');
  if (batchSelectAllCheckbox) {
    batchSelectAllCheckbox.addEventListener('change', () => {
      const isChecked = batchSelectAllCheckbox.checked;
      getRenderedLinkIds().forEach(linkId => {
        setLinkSelected(linkId, isChecked);
      });
      updateBatchToolbar();
    });
  }
  
  // 排序按钮
  const sortBtn = document.getElementById("sortBtn");
  let pageSortBtn = document.getElementById("pageSortBtn");
  if (!pageSortBtn && sortBtn && sortBtn.parentElement) {
    pageSortBtn = document.createElement("button");
    pageSortBtn.id = "pageSortBtn";
    pageSortBtn.className = "btn btn-secondary";
    sortBtn.insertAdjacentElement("afterend", pageSortBtn);
  }

  function updatePageSortButtonText() {
    if (!pageSortBtn) return;
    if (pageSortOrder === "asc") {
      pageSortBtn.textContent = "📄 按页数排序(少→多)";
    } else if (pageSortOrder === "desc") {
      pageSortBtn.textContent = "📄 按页数排序(多→少)";
    } else {
      pageSortBtn.textContent = "📄 按页数排序(关闭)";
    }
  }

  if (sortBtn) {
    // 从 localStorage 读取排序状态
    const savedSortOrder = localStorage.getItem('sortOrder') || 'oldest';
    sortOrder = savedSortOrder;
    pageSortOrder = localStorage.getItem('pageSortOrder') || 'off';
    
    // 初始化按钮文本
    sortBtn.textContent = sortOrder === "oldest" ? "⏱️ 按时间排序(旧→新)" : "⏱️ 按时间排序(新→旧)";
    updatePageSortButtonText();
    
    sortBtn.addEventListener("click", () => {
      sortOrder = sortOrder === "oldest" ? "newest" : "oldest";
      sortBtn.textContent = sortOrder === "oldest" ? "⏱️ 按时间排序(旧→新)" : "⏱️ 按时间排序(新→旧)";
      
      // 保存排序状态到 localStorage
      localStorage.setItem('sortOrder', sortOrder);
      
      renderLinks();
    });
  }

  if (pageSortBtn) {
    pageSortBtn.addEventListener("click", () => {
      if (pageSortOrder === "off") {
        pageSortOrder = "asc";
      } else if (pageSortOrder === "asc") {
        pageSortOrder = "desc";
      } else {
        pageSortOrder = "off";
      }

      localStorage.setItem('pageSortOrder', pageSortOrder);
      updatePageSortButtonText();
      renderLinks();
    });
  }
  
  // 导出链接 (异步支持快照)
  async function exportLinks(format, options = { snapshots: true, selected: false }) {
    try {
    let linksToExport = allLinks;
    
    if (options.selected) {
      const selectedIds = getSelectedLinkIds();
      
      if (selectedIds.length === 0) {
        alert("请先选择要导出的链接。");
        return;
      }
      linksToExport = allLinks.filter(l => selectedIds.includes(l.id));
    }

    if (linksToExport.length === 0) {
      alert("没有链接可导出。");
      return;
    }
    
    // 生成文件名时间戳
    const date = new Date();
    const fileTimestamp = date.getFullYear() + '-' + 
      (date.getMonth() + 1).toString().padStart(2, '0') + '-' + 
      date.getDate().toString().padStart(2, '0') + '-' + 
      date.getHours().toString().padStart(2, '0') + 
      date.getMinutes().toString().padStart(2, '0') + 
      date.getSeconds().toString().padStart(2, '0');
    
    if (format === "txt") {
      showImportProgress('正在导出 TXT...');
      updateImportProgress('生成 TXT 内容...', 50, (linksToExport.length + ' 条'));
      const out = linksToExport.map((l, i) => 
        `${i + 1}. ${l.url}\n来源: ${l.title || l.page || '未知'}\n日期: ${l.date || ''}`
      ).join("\n\n");
      const scopeText = options.selected ? "选中" : "全部";
      const filename = `保存了${linksToExport.length}个链接(${scopeText}) - ${fileTimestamp}.txt`;
      updateImportProgress('正在下载...', 95, '');
      downloadBlob(out, filename, "text/plain");
      setTimeout(closeImportProgress, 300);
    } else if (format === "csv") {
      showImportProgress('正在导出 CSV...');
      updateImportProgress('生成 CSV 内容...', 50, (linksToExport.length + ' 条'));
      const rows = ["序号,网址,来源,日期"];
      linksToExport.forEach((l, i) => {
        const url = `"${String(l.url || "").replace(/"/g, '""')}"`;
        const source = `"${String(l.title || l.page || "").replace(/"/g, '""')}"`;
        const date = `"${l.date || ""}"`;
        rows.push(`${i + 1},${url},${source},${date}`);
      });
      updateImportProgress('正在下载...', 95, '');
      downloadBlob(rows.join("\n"), "links.csv", "text/csv");
      setTimeout(closeImportProgress, 300);
    } else if (format === "html") {
      showImportProgress('正在导出 HTML...');
      // Read all required snapshots in one IndexedDB transaction.
      let snapshots = {};
      if (options.snapshots) {
        const snapshotIds = linksToExport.filter(link => link.hasSnapshot).map(link => link.id);
        // 单张快照约 325KB，全部内联进单个 HTML 会超出渲染进程内存上限。
        const estimatedMb = Math.round(snapshotIds.length * 0.33);
        if (estimatedMb > 300) {
          const proceed = confirm(
            `本次要内联 ${snapshotIds.length} 张截图，预计生成约 ${estimatedMb} MB 的单个 HTML 文件，` +
            `浏览器很可能因内存不足崩溃。\n\n` +
            `建议改用「导出数据 → 全部数据 JSON」，它采用流式写入，可安全备份全部数据（含截图）。\n\n` +
            `仍要继续生成 HTML 吗？`
          );
          if (!proceed) {
            closeImportProgress();
            return;
          }
        }
        updateImportProgress('读取快照 0/' + snapshotIds.length + '...', 10, '');
        snapshots = await getCachedSnapshots(snapshotIds, (completed, total) => {
          const safeCompleted = Math.min(completed, total);
          const percent = total > 0 ? Math.round((safeCompleted / total) * 70) : 70;
          updateImportProgress('读取快照 ' + safeCompleted + '/' + total + '...', percent, '');
        });
        updateImportProgress('读取快照 ' + snapshotIds.length + '/' + snapshotIds.length + '...', 70, '');
        updateImportProgress('生成 HTML 内容...', 80, '');
      }
      const timestamp = new Date().toLocaleString('zh-CN');
      const htmlContent = generateFullHTML(linksToExport, allGroups, timestamp, snapshots, options.snapshots);
      const scopeText = options.selected ? "选中" : "全部";
      const snapText = options.snapshots ? "带快照" : "无快照";
      const filename = `保存了${linksToExport.length}个链接(${scopeText}-${snapText}) - ${fileTimestamp}.html`;
      updateImportProgress('正在打包下载...', 95, '');
      downloadBlob(htmlContent, filename, "text/html");
      setTimeout(closeImportProgress, 300);
    } else if (format === "doc") {
      showImportProgress('正在导出 Word 文档...');
      updateImportProgress('生成文档内容...', 50, (linksToExport.length + ' 条'));
      const docParts = [
        "<!doctype html><html><head><meta charset='utf-8'></head><body>",
        "<h2>保存的链接</h2>"
      ];
      linksToExport.forEach((l, i) => {
        const safeUrl = escapeHtml(l.url);
        const safeSource = escapeHtml(l.title || l.page || "");
        const safeDate = escapeHtml(l.date || "");
        docParts.push(`<p style="font-family:Calibri,Arial;"><b>${i + 1}. ${safeUrl}</b><br><a href="${safeUrl}" style="color:#0645AD;text-decoration:underline;">${safeUrl}</a><br>来源: ${safeSource}<br>${safeDate}</p>`);
      });
      docParts.push("</body></html>");
      updateImportProgress('正在下载...', 95, '');
      downloadBlob(docParts.join("\n"), "links.doc", "application/msword");
      setTimeout(closeImportProgress, 300);
    }
    } catch(e) { closeImportProgress(); alert("导出出错: " + e.stack); }
  }
  
  function downloadBlob(content, filename, mime) {
    const prefix = getExportFilenamePrefix();
    if (prefix && /\.(html|json|txt)$/i.test(filename) && !filename.startsWith(prefix)) {
      filename = prefix + filename;
    }
    const blob = content instanceof Blob
      ? content
      : new Blob(Array.isArray(content) ? content : [content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    // 大数据量导出的下载读盘可能持续较久，延迟释放以免中断下载
    setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000);
  }
  
  // 生成导出文件名（含用户设置的前缀）
  function buildExportFilename(total, selected, ext = 'json') {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const scopeText = selected ? '选中条目' : '全部数据';
    let name = `链接收集器数据(${scopeText}-${total}个链接)_${stamp}.${ext}`;
    const prefix = getExportFilenamePrefix();
    if (prefix && !name.startsWith(prefix)) name = prefix + name;
    return name;
  }

  // 临时导出文件的保留时长：下载读盘是异步的，删太早会截断正在进行的下载。
  const EXPORT_TEMP_KEEP_MS = 30 * 60 * 1000;
  // 超过这个年龄的临时文件视为上次失败的残留，可以安全清理。
  const EXPORT_TEMP_STALE_MS = 30 * 60 * 1000;

  // 清理 OPFS 里过期的临时导出文件。
  // 只清理「本次导出不使用的」且「已存在超过 30 分钟」的文件，
  // 绝不触碰可能正在被下载读取的文件。
  async function sweepStaleExportFiles(dir, keepName) {
    try {
      if (typeof dir.entries !== 'function') return;
      const now = Date.now();
      for await (const [name, handle] of dir.entries()) {
        if (name === keepName || !handle || handle.kind !== 'file') continue;
        let age = Infinity;
        try {
          const file = await handle.getFile();
          age = now - file.lastModified;
        } catch (err) {
          age = Infinity;
        }
        if (age < EXPORT_TEMP_STALE_MS) continue;
        try {
          await dir.removeEntry(name);
        } catch (err) {
          console.warn('清理临时导出文件失败:', name, err);
        }
      }
    } catch (err) {
      console.warn('扫描临时导出目录失败:', err);
    }
  }

  // 创建导出写入目标（导出全程只有一个写入目标，最终只产生一个文件）。
  // 1) 有文件句柄：直接流式写入用户选定的位置，不产生任何临时副本。
  // 2) 无文件句柄：写入 OPFS 私有文件系统暂存，完成后作为「单个文件」交给下载。
  //    这样数据始终以流的方式落盘，既不会撑爆内存，也不会产生一堆分片文件。
  async function createExportSink(fileHandle, filename, tempDirName, tempFilePrefix) {
    if (fileHandle) {
      const stream = await fileHandle.createWritable();
      return {
        async write(chunk) { await stream.write(chunk); },
        async finish() { await stream.close(); },
        async abort() { try { await stream.abort(); } catch (err) { console.warn(err); } }
      };
    }

    if (!navigator.storage || typeof navigator.storage.getDirectory !== 'function') return null;

    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(tempDirName, { create: true });

    // 关键：每次导出用「唯一文件名」。
    // 若沿用固定文件名，连续导出时后一次会把前一次正在下载的源文件删掉/覆盖，
    // 结果是下载中断或得到截断的 JSON——备份文件直接被写坏。
    const tempFileName = `${tempFilePrefix}-${Date.now()}.json`;
    await sweepStaleExportFiles(dir, tempFileName);

    const handle = await dir.getFileHandle(tempFileName, { create: true });
    const stream = await handle.createWritable();
    const cleanup = () => {
      try { dir.removeEntry(tempFileName).catch(() => {}); } catch (err) { /* 忽略 */ }
    };

    return {
      async write(chunk) { await stream.write(chunk); },
      async finish() {
        await stream.close();
        const file = await handle.getFile();
        downloadBlob(file, filename, 'application/json');
        // 下载完成后才允许删除，且只删本次这个文件
        setTimeout(cleanup, EXPORT_TEMP_KEEP_MS);
      },
      async abort() {
        try { await stream.abort(); } catch (err) { console.warn(err); }
        cleanup();
      }
    };
  }

  // 导出数据为JSON（用于扩展间同步）
  // 全程流式写入：逐条读取快照并立即落盘，内存占用恒定在个位数 MB，
  // 既避免一次性把全部快照读进内存导致标签页 Out of Memory 崩溃，也保证只产生一个文件。
  async function exportData(options = { selected: false }) {
    const EXPORT_FLUSH_BYTES = 4 * 1024 * 1024;
    const OPFS_TEMP_DIR = 'export-temp';
    const OPFS_TEMP_PREFIX = 'export';
    let sink = null;
    try {
      const linksToExport = options.selected ? getSelectedLinks() : allLinks;
      if (options.selected && linksToExport.length === 0) {
        alert("请先选择要导出的链接");
        return;
      }

      const total = linksToExport.length;
      const exportLinkIds = new Set(linksToExport.map(link => String(link.id)));
      const snapshotIds = linksToExport.filter(link => link.hasSnapshot).map(link => link.id);
      const filename = buildExportFilename(total, !!options.selected);

      // 文件选择器依赖用户手势，必须放在任何 await 之前调用。
      // 该 API 在部分浏览器/扩展页不可用，失败时改走 OPFS 暂存，不再降级成分片文件。
      let fileHandle = null;
      if (typeof window.showSaveFilePicker === 'function') {
        try {
          fileHandle = await window.showSaveFilePicker({
            suggestedName: filename,
            types: [{ description: 'JSON 数据', accept: { 'application/json': ['.json'] } }]
          });
        } catch (pickerError) {
          if (pickerError && pickerError.name === 'AbortError') return;
          console.warn('showSaveFilePicker 不可用，改用 OPFS 暂存后单文件下载:', pickerError);
          fileHandle = null;
        }
      } else {
        console.warn('当前环境未提供 showSaveFilePicker，改用 OPFS 暂存后单文件下载。');
      }

      showImportProgress('正在导出 JSON...');
      updateImportProgress('准备导出 ' + total + ' 条链接...', 3, '');
      await new Promise(resolve => requestAnimationFrame(resolve));

      const metadataJson = JSON.stringify({
        version: '1.1',
        timestamp: new Date().toISOString(),
        exportScope: options.selected ? 'selected' : 'all',
        links: linksToExport,
        groups: allGroups,
        favoriteLinkIds: favoriteLinkIds.filter(id => exportLinkIds.has(String(id))),
        favoriteSearchTags
      });

      sink = await createExportSink(fileHandle, filename, OPFS_TEMP_DIR, OPFS_TEMP_PREFIX);

      if (!sink) {
        // 极端兜底：既无文件流 API 也无 OPFS 时才分片导出
        console.warn('文件流与 OPFS 均不可用，回退到分片导出。');
        await exportDataChunked(metadataJson, snapshotIds, total, !!options.selected);
        setTimeout(closeImportProgress, 800);
        return;
      }

      await sink.write(metadataJson.slice(0, -1));
      await sink.write(',"snapshots":{');

      let pending = [];
      let pendingBytes = 0;
      let written = 0;
      // 用 UTF-8 真实字节数统计体积，避免非 ASCII 内容导致显示偏小
      let writtenBytes = new Blob([metadataJson]).size;

      for (let index = 0; index < snapshotIds.length; index++) {
        // 逐条读取，用完即释放，不再经过 snapshotDataCache 常驻内存。
        const data = await DB.getSnapshot(snapshotIds[index]);
        if (!data) continue;
        const piece = (written > 0 ? ',' : '') + JSON.stringify(String(snapshotIds[index])) + ':' + JSON.stringify(data);
        pending.push(piece);
        pendingBytes += piece.length;
        written += 1;

        if (pendingBytes >= EXPORT_FLUSH_BYTES) {
          const chunk = pending.join('');
          await sink.write(chunk);
          writtenBytes += new Blob([chunk]).size;
          pending = [];
          pendingBytes = 0;
          const percent = 3 + Math.round((written / Math.max(snapshotIds.length, 1)) * 96);
          updateImportProgress(
            '写入快照 ' + written + '/' + snapshotIds.length + '（' + (writtenBytes / 1048576).toFixed(1) + ' MB）...',
            Math.min(percent, 99),
            ''
          );
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
      }

      if (pending.length > 0) {
        const chunk = pending.join('');
        await sink.write(chunk);
        writtenBytes += new Blob([chunk]).size;
      }
      await sink.write('}}');
      writtenBytes += 2;
      await sink.finish();
      sink = null;
      updateImportProgress('导出完成，共 ' + (writtenBytes / 1048576).toFixed(1) + ' MB，正在保存文件...', 100, '');
      setTimeout(closeImportProgress, 1500);
    } catch (e) {
      try { if (sink) await sink.abort(); } catch (abortError) { console.warn(abortError); }
      closeImportProgress();
      alert("导出失败: " + (e && e.message ? e.message : e));
    }
  }

  // 极端兜底导出：仅在文件流与 OPFS 都不可用时使用。
  // 把快照按分片拆成多个 JSON 文件逐个下载，控制单次内存峰值。
  async function exportDataChunked(metadataJson, snapshotIds, total, selected) {
    const CHUNK_SIZE = 200;
    const chunkCount = Math.max(1, Math.ceil(snapshotIds.length / CHUNK_SIZE));
    const baseName = buildExportFilename(total, selected).replace(/\.json$/i, '');

    for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex++) {
      const slice = snapshotIds.slice(chunkIndex * CHUNK_SIZE, (chunkIndex + 1) * CHUNK_SIZE);
      const parts = [metadataJson.slice(0, -1), ',"snapshots":{'];
      let first = true;

      for (const id of slice) {
        const data = await DB.getSnapshot(id);
        if (!data) continue;
        if (!first) parts.push(',');
        parts.push(JSON.stringify(String(id)), ':', JSON.stringify(data));
        first = false;
      }

      parts.push('}}');
      const blob = new Blob(parts, { type: 'application/json;charset=utf-8' });
      downloadBlob(blob, `${baseName}(part${chunkIndex + 1}of${chunkCount}).json`, 'application/json');

      const percent = Math.round(((chunkIndex + 1) / chunkCount) * 100);
      updateImportProgress(`分片导出 ${chunkIndex + 1}/${chunkCount}...`, percent, '浏览器可能提示“允许多个文件下载”，请选择允许');
      // 多文件下载需要间隔，否则会被浏览器拦截。
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  
  function getUrlKey(url) {
    return String(url || '').trim();
  }

  function getLinkByIdMap(links) {
    const map = new Map();
    links.forEach(link => map.set(String(link.id), link));
    return map;
  }

  function getLinkByUrlMap(links) {
    const map = new Map();
    links.forEach(link => {
      const urlKey = getUrlKey(link.url);
      if (urlKey && !map.has(urlKey)) map.set(urlKey, link);
    });
    return map;
  }

  function requestImportOptions(data, counts) {
    return new Promise((resolve) => {
      const modal = document.createElement('div');
      modal.className = 'modal show import-options-modal';
      modal.innerHTML = `
        <div class="modal-content import-options-content">
          <div class="modal-header">
            <h2>选择导入内容</h2>
            <button class="modal-close" type="button" data-action="cancel">✕</button>
          </div>
          <div class="modal-body">
            <div class="import-options-summary">
              <div>${counts.linksText}</div>
              <div>${counts.groups} 个分组</div>
              <div>${counts.favorites} 个收藏夹条目</div>
              <div>${counts.tags} 个快捷标签</div>
            </div>
            <div class="import-options-list">
              <label><input type="checkbox" data-import-option="links" ${counts.links > 0 ? 'checked' : ''}> 链接（含快照）</label>
              <label><input type="checkbox" data-import-option="favorites" ${counts.favorites > 0 ? 'checked' : ''}> 收藏夹</label>
              <label><input type="checkbox" data-import-option="tags" ${counts.tags > 0 ? 'checked' : ''}> 标签</label>
              <label><input type="checkbox" data-import-option="groups" ${counts.groups > 0 ? 'checked' : ''}> 分组</label>
            </div>
            <div class="import-mode-options">
              <label><input type="radio" name="importMode" value="merge" checked> 合并</label>
              <label><input type="radio" name="importMode" value="overwrite"> 覆盖</label>
            </div>
            <div class="import-options-actions">
              <button class="btn btn-primary" type="button" data-action="confirm">开始导入</button>
              <button class="btn btn-secondary" type="button" data-action="cancel">取消</button>
            </div>
          </div>
        </div>
      `;

      const close = (value) => {
        modal.remove();
        resolve(value);
      };

      modal.addEventListener('click', (e) => {
        if (e.target === modal || e.target.closest('[data-action="cancel"]')) {
          close(null);
          return;
        }
        if (!e.target.closest('[data-action="confirm"]')) return;

        const options = {
          links: modal.querySelector('[data-import-option="links"]')?.checked || false,
          favorites: modal.querySelector('[data-import-option="favorites"]')?.checked || false,
          tags: modal.querySelector('[data-import-option="tags"]')?.checked || false,
          groups: modal.querySelector('[data-import-option="groups"]')?.checked || false,
          mode: modal.querySelector('input[name="importMode"]:checked')?.value || 'merge'
        };
        if (!options.links && !options.favorites && !options.tags && !options.groups) {
          alert('请至少选择一项要导入的内容');
          return;
        }
        close(options);
      });

      document.body.appendChild(modal);
    });
  }

  function showLargeMessage(title, message) {
    const contentHtml = Array.isArray(message)
      ? `<div class="large-message-grid">${message.map((section) => `
          <section class="large-message-section">
            <h3>${escapeHtml(section.title)}</h3>
            <div>${section.lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')}</div>
          </section>
        `).join('')}</div>`
      : `<pre class="large-message-text">${escapeHtml(message)}</pre>`;
    const modal = document.createElement('div');
    modal.className = 'modal show large-message-modal';
    modal.innerHTML = `
      <div class="modal-content large-message-content">
        <div class="modal-header">
          <h2>${escapeHtml(title)}</h2>
          <button class="modal-close" type="button" data-action="close">✕</button>
        </div>
        <div class="modal-body">
          ${contentHtml}
          <div class="large-message-actions">
            <button class="btn btn-primary" type="button" data-action="close">确定</button>
          </div>
        </div>
      </div>
    `;

    modal.addEventListener('click', (e) => {
      if (e.target === modal || e.target.closest('[data-action="close"]')) {
        modal.remove();
      }
    });

    document.body.appendChild(modal);
  }

  // 导入进度弹窗
  let importProgressModal = null;
  let importProgressTimer = null;
  function showImportProgress(title) {
    if (importProgressTimer) {
      clearInterval(importProgressTimer);
      importProgressTimer = null;
    }
    if (importProgressModal) importProgressModal.remove();
    importProgressModal = document.createElement('div');
    importProgressModal.className = 'modal show';
    importProgressModal.innerHTML = `
      <div class="modal-content import-progress-content">
        <div class="modal-header">
          <h2>${escapeHtml(title)}</h2>
        </div>
        <div class="import-progress-body">
          <div class="import-progress-phase" id="importProgressPhase">准备中...</div>
          <div class="import-progress-bar-wrap">
            <div class="import-progress-bar-fill" id="importProgressBarFill" style="width: 0%"></div>
          </div>
          <div class="import-progress-detail" id="importProgressDetail"></div>
          <div class="import-progress-percent" id="importProgressPercent">0%</div>
        </div>
      </div>
    `;
    document.body.appendChild(importProgressModal);
  }
  function updateImportProgress(phase, percent, detail) {
    if (!importProgressModal) return;
    const phaseEl = importProgressModal.querySelector('#importProgressPhase');
    const fillEl = importProgressModal.querySelector('#importProgressBarFill');
    const detailEl = importProgressModal.querySelector('#importProgressDetail');
    const percentEl = importProgressModal.querySelector('#importProgressPercent');
    if (phaseEl && phase !== null) phaseEl.textContent = phase;
    if (percent !== undefined && percent !== null) {
      const safePercent = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
      if (fillEl) fillEl.style.width = safePercent + '%';
      if (percentEl) percentEl.textContent = safePercent + '%';
    }
    if (detailEl && detail !== null) detailEl.textContent = detail || '';
  }
  function closeImportProgress() {
    if (importProgressTimer) {
      clearInterval(importProgressTimer);
      importProgressTimer = null;
    }
    if (importProgressModal) {
      importProgressModal.remove();
      importProgressModal = null;
    }
  }

  // Parse large exports incrementally; snapshots are decoded and persisted one at a time.
  async function streamImportJson(file, onSnapshot, onProgress) {
    const reader = file.stream().getReader();
    let loadedBytes = 0;
    const decoder = new TextDecoder();
    let buf = '', done = false, root = false;
    const result = {};
    async function fill() { const r = await reader.read(); if (r.done) { buf += decoder.decode(); done = true; if (onProgress) onProgress(file.size); return false; } loadedBytes += r.value.byteLength; buf += decoder.decode(r.value, {stream:true}); if (onProgress) onProgress(loadedBytes); return true; }
    function ws(i) { while (i < buf.length && /\s/.test(buf[i])) i++; return i; }
    async function stringEnd(i) { while (true) { let esc=false; for (let j=i+1;j<buf.length;j++) { const c=buf[j]; if (esc) esc=false; else if(c==='\\') esc=true; else if(c==='"') return j+1; } if(done) throw new Error('JSON 字符串未闭合'); await fill(); } }
    async function valueEnd(i) { const first=buf[i]; if(first==='"') return stringEnd(i); if(first!=='{'&&first!=='[') { while(true) { for(let j=i;j<buf.length;j++) if(buf[j]===','||buf[j]=== '}') return j; if(done)return buf.length; await fill(); } } let stack=[first], ins=false, esc=false; let j=i+1; while(true) { for(;j<buf.length;j++){ const c=buf[j]; if(ins){if(esc)esc=false; else if(c==='\\')esc=true; else if(c==='"')ins=false; continue;} if(c==='"'){ins=true;continue;} if(c==='{'||c==='[')stack.push(c); else if(c==='}'||c===']'){if(stack.pop() !== (c==='}'?'{':'['))throw new Error('JSON 括号不匹配'); if(!stack.length)return j+1;} } if(done)throw new Error('JSON 值未完整结束'); await fill(); } }
    function take(n){const x=buf.slice(0,n);buf=buf.slice(n);return x;}
    while(true){
      let i=ws(0); if(!root){ if(buf[i]!=='{'){if(!(await fill()))throw new Error('JSON 文件为空或根对象不完整');continue;} take(i+1);root=true;continue; }
      i=ws(0); if(buf[i]==='}') break; if(buf[i]===','){take(i+1);continue;}
      const ke=await stringEnd(i); const key=JSON.parse(buf.slice(i,ke)); take(ke); i=ws(0); if(buf[i]!==':'){if(!(await fill()))throw new Error('JSON 键后缺少冒号');continue;} take(i+1); i=ws(0);
      if(key==='snapshots'){
        if(buf[i]!=='{') throw new Error('snapshots 必须是对象'); take(i+1);
        while(true){ i=ws(0); if(buf[i]==='}'){take(i+1);break;} if(buf[i]===','){take(i+1);continue;} const ie=await stringEnd(i); const id=JSON.parse(buf.slice(i,ie)); take(ie); i=ws(0); if(buf[i]!==':')throw new Error('快照键后缺少冒号'); take(i+1); i=ws(0); const ve=await valueEnd(i); const val=JSON.parse(buf.slice(i,ve)); take(ve); if(onSnapshot) await onSnapshot(id,val); }
      } else { const ve=await valueEnd(i); result[key]=JSON.parse(buf.slice(i,ve)); take(ve); }
    }
    return result;
  }

  async function importData(file) {
    const mb=(file.size/1024/1024).toFixed(1); showImportProgress('正在导入数据...'); updateImportProgress(`正在流式解析 JSON (${mb} MB)...`,5,'');
    try {
      const data=await streamImportJson(file); if(!Array.isArray(data.links)) throw new Error('无效的数据格式：缺少 links 数组');
      const sourceLinks=data.links.map(link=>({...link})); const importLinksCount=sourceLinks.length;
      const importGroupsCount=Array.isArray(data.groups)?data.groups.length:0; const importFavoriteLinksCount=Array.isArray(data.favoriteLinkIds)?data.favoriteLinkIds.length:0; const importFavoriteTagsCount=Array.isArray(data.favoriteSearchTags)?data.favoriteSearchTags.length:0;
      const importOptions=await requestImportOptions(data,{links:importLinksCount,linksText:`${importLinksCount} 个链接（可包含快照）`,groups:importGroupsCount,favorites:importFavoriteLinksCount,tags:importFavoriteTagsCount});
      if(!importOptions){closeImportProgress();return;} const overwrite=importOptions.mode==='overwrite'; const oldToFinal={}; const snapMap={}; const oldGroups={}; let added=0;
      if(importOptions.groups){const groups=Array.isArray(data.groups)?data.groups:[]; if(overwrite){allGroups=ensureValidGroups(groups,importOptions.links?sourceLinks:allLinks);} else {const byName=new Map(allGroups.map(g=>[String(g.name||'').trim().toLowerCase(),g]));let id=Math.max(0,...allGroups.map(g=>Number(g.id)||0))+1;groups.forEach(g=>{const k=String(g.name||'').trim().toLowerCase(),e=byName.get(k);if(e){oldGroups[g.id]=e.id;return;}const n={...g,id:String(id++),name:String(g.name||'未命名分组').trim()||'未命名分组'};allGroups.push(n);byName.set(k,n);oldGroups[g.id]=n.id;});}}
      if(importOptions.links){if(overwrite){allLinks=sourceLinks.map(l=>{const n={...l};if(n.groupId)n.groupId=oldGroups[n.groupId]??n.groupId;oldToFinal[l.id]=n.id;snapMap[l.id]=n.id;return n;});await DB.clearAllSnapshots();await DB.clearLinks();added=allLinks.length;}else{let id=Math.max(0,...allLinks.map(l=>Number(l.id)||0))+1;const byUrl=getLinkByUrlMap(allLinks);sourceLinks.forEach(l=>{const k=getUrlKey(l.url),e=k?byUrl.get(k):null;if(e){oldToFinal[l.id]=e.id;}else{const n={...l,id:id++};if(n.groupId)n.groupId=oldGroups[n.groupId]??n.groupId;allLinks.push(n);if(k)byUrl.set(k,n);oldToFinal[l.id]=n.id;snapMap[l.id]=n.id;added++;}});}} else {const byUrl=getLinkByUrlMap(allLinks);sourceLinks.forEach(l=>{const e=byUrl.get(getUrlKey(l.url));if(e)oldToFinal[l.id]=e.id;});}
      if(importOptions.favorites){const ids=(data.favoriteLinkIds||[]).map(id=>oldToFinal[id]??oldToFinal[String(id)]).filter(id=>id!=null);favoriteLinkIds=overwrite?ids.map(normalizeFavoriteId):Array.from(new Set([...favoriteLinkIds,...ids].map(String))).map(normalizeFavoriteId);}
      if(importOptions.tags){const tags=normalizeFavoriteSearchTagList(data.favoriteSearchTags);favoriteSearchTags=overwrite?tags:normalizeFavoriteSearchTagList([...favoriteSearchTags,...tags]);}
      allGroups=ensureValidGroups(allGroups,allLinks); updateImportProgress('正在逐条保存快照...',68,''); let snapshots=0;
      await streamImportJson(file,async(id,val)=>{const target=snapMap[id]??snapMap[String(id)];if(target){await DB.saveSnapshot(target,val);snapshots++;}},loaded=>{const percent=68+Math.min(26,Math.floor((loaded/Math.max(file.size,1))*26));updateImportProgress(`正在保存快照 ${snapshots}...`,percent,`${Math.round((loaded/Math.max(file.size,1))*100)}%`);});
      await DB.saveLinks(allLinks);
      chrome.storage.local.set({groups:allGroups,[FAVORITE_LINK_IDS_STORAGE_KEY]:favoriteLinkIds,[FAVORITE_SEARCH_TAGS_STORAGE_KEY]:favoriteSearchTags},()=>{
        closeImportProgress(); renderLinks(); renderFavoriteSidebar(); updateCount(); updateGroupCount(); updateBadge(); updateContextMenus();
        const formatLinksWithSnapshots = (prefix, count) => `${prefix} ${count} 个链接（含快照）`;
        const modeText = overwrite ? '覆盖结果' : '合并结果';
        const totalLines = [
          formatLinksWithSnapshots('原有', overwrite ? 0 : allLinks.length - added),
          formatLinksWithSnapshots('新增', added),
          formatLinksWithSnapshots('合计', allLinks.length),
          `${allGroups.length} 个分组`,
          `${favoriteLinkIds.length} 个收藏夹条目`,
          `${favoriteSearchTags.length} 个快捷标签`
        ];
        const resultLines = [
          formatLinksWithSnapshots('新增', added),
          !overwrite && importLinksCount - added > 0 ? formatLinksWithSnapshots('重复并跳过', importLinksCount - added) : '',
          importOptions.groups ? `新增 ${Math.max(0, allGroups.length)} 个分组，复用 0 个分组` : '',
          importOptions.favorites ? `${overwrite ? '覆盖' : '合并'} ${importFavoriteLinksCount} 个收藏夹条目` : '',
          importOptions.tags ? `${overwrite ? '覆盖' : '合并'} ${importFavoriteTagsCount} 个快捷标签` : ''
        ].filter(Boolean);
        showLargeMessage('导入成功', [
          { title: '选择的 JSON 内包含', lines: [formatLinksWithSnapshots('', importLinksCount).trim(), `${importGroupsCount} 个分组`, `${importFavoriteLinksCount} 个收藏夹条目`, `${importFavoriteTagsCount} 个快捷标签`] },
          { title: modeText, lines: resultLines.length ? resultLines : ['没有导入选中的数据'] },
          { title: '当前总计', lines: totalLines }
        ]);
      });
    } catch(err){console.error('JSON 导入失败:',err);closeImportProgress();alert(`导入失败：${err.message||err}`);}
  }

  function normalizeImportedUtagsBookmarks(data) {
    const source = data && typeof data === 'object' && data.data && typeof data.data === 'object'
      ? data.data
      : data;
    if (!source || typeof source !== 'object') {
      throw new Error('无效的 UTags JSON：缺少 data 对象');
    }

    const result = {};
    let importedCount = 0;
    Object.entries(source).forEach(([url, entry]) => {
      if (!entry || typeof entry !== 'object' || !Array.isArray(entry.tags)) return;
      const tags = entry.tags.map(tag => String(tag || '').trim()).filter(Boolean);
      if (tags.length === 0) return;

      const compactEntry = {
        tags: Array.from(new Set(tags)),
      };

      getUtagsUrlCandidates(url).forEach(key => {
        if (key) result[key] = compactEntry;
      });
      importedCount++;
    });

    if (importedCount === 0) {
      throw new Error('没有在 UTags JSON 中找到可用标签');
    }

    return { bookmarks: result, importedCount };
  }

  async function importUtagsData(file) {
    const fileSizeMB = (file.size / 1024 / 1024).toFixed(1);
    showImportProgress('正在导入 UTags JSON...');
    updateImportProgress(`正在读取 UTags JSON (${fileSizeMB} MB)...`, 0, '');

    // 模拟进度：FileReader.onprogress 对本地文件不可靠，经常不触发。
    // 按阶段分配百分比，每个阶段内定时推进，确保进度条真实可见。
    let currentPercent = 0;
    function startProgress(from, to, durationMs) {
      if (importProgressTimer) clearInterval(importProgressTimer);
      const start = performance.now();
      importProgressTimer = setInterval(() => {
        const elapsed = performance.now() - start;
        const ratio = Math.min(1, elapsed / durationMs);
        currentPercent = Math.round(from + (to - from) * ratio);
        updateImportProgress(null, currentPercent, `${currentPercent}%`);
      }, 50);
    }
    function stopProgress(atPercent) {
      if (importProgressTimer) clearInterval(importProgressTimer);
      currentPercent = atPercent;
      updateImportProgress(null, atPercent, `${atPercent}%`);
    }

    try {
      // 阶段 1：读取文件（0% -> 30%）
      startProgress(0, 30, 600);
      const text = await new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = (e) => resolve(new TextDecoder().decode(e.target.result));
        fr.onerror = () => reject(new Error('读取 UTags JSON 文件失败'));
        fr.readAsArrayBuffer(file);
      });
      stopProgress(30);

      // 阶段 2：解析数据（30% -> 60%）
      updateImportProgress('正在解析 UTags 标签...', null, '');
      startProgress(30, 60, 500);
      await new Promise(resolve => setTimeout(resolve, 0));
      const data = JSON.parse(text);
      const { bookmarks, importedCount } = normalizeImportedUtagsBookmarks(data);
      stopProgress(60);

      // 阶段 3：匹配当前链接（60% -> 85%）
      updateImportProgress('正在匹配当前链接...', null, '');
      startProgress(60, 85, 500);
      const matchedCount = allLinks.filter(link => getUtagsUrlCandidates(link.url).some(key => bookmarks[key])).length;
      stopProgress(85);

      // 阶段 4：保存数据（85% -> 100%）
      updateImportProgress('正在保存 UTags 数据...', null, '准备写入');
      startProgress(85, 100, 400);
      // Store both the raw full JSON (for UT 标签管理 stats/details) and the
      // normalized tag index (used for fast lookup on the manager page).
      const storagePayload = {
        [UTAGS_FULL_JSON_STORAGE_KEY]: data,
        [UTAGS_BOOKMARKS_STORAGE_KEY]: bookmarks,
        [UTAGS_IMPORTED_AT_STORAGE_KEY]: new Date().toISOString(),
        [UTAGS_DIRTY_STORAGE_KEY]: false,
      };
      await new Promise((resolve, reject) => {
        chrome.storage.local.set(storagePayload, () => chrome.runtime.lastError ? reject(chrome.runtime.lastError) : resolve());
      });
      stopProgress(100);
      utagsBookmarks = bookmarks;
      updateImportProgress('UTags 导入完成', 100, '数据已保存，正在准备结果');
      await new Promise(resolve => setTimeout(resolve, 80));
      closeImportProgress();
      showLargeMessage('UTags JSON 导入完成', [{
        title: '导入结果',
        lines: [
          `UTags 条目：${importedCount}`,
          `当前列表命中：${matchedCount}`,
          '已保存为只读 UTags 标签索引，不会修改扩展自身标签。'
        ]
      }]);
      // Update each rendered card's UTags container in place (no full re-render,
      // which would freeze the UI with thousands of links). Only the dedicated
      // .utags-tags-card container is touched, so UTags chips stay right below the URL.
      requestAnimationFrame(() => {
        document.querySelectorAll('.link-card').forEach(card => {
          const linkId = card.dataset.linkId || card.dataset.id;
          const link = allLinks.find(item => String(item.id) === String(linkId));
          if (!link) return;
          const freshHtml = getUtagsTagsHtml(link, 'card');
          let container = card.querySelector('.utags-tags-card');
          if (freshHtml) {
            if (!container) {
              container = document.createElement('div');
              container.className = 'utags-tags utags-tags-card';
              const urlEl = card.querySelector('.link-url');
              if (urlEl) urlEl.after(container);
            }
            const temp = document.createElement('div');
            temp.innerHTML = freshHtml;
            const freshContainer = temp.firstElementChild;
            if (freshContainer) container.innerHTML = freshContainer.innerHTML;
            container.querySelectorAll('.utags-tag').forEach(bindTagAction);
          } else if (container) {
            container.remove();
          }
        });
      });
    } catch (err) {
      console.error('UTags JSON 导入失败:', err);
      closeImportProgress();
      alert('UTags JSON 导入失败：' + (err.message || err));
    }
  }

  // 绑定导入导出按钮事件
  const exportDataBtn = document.getElementById('exportDataBtn');
  const importDataBtn = document.getElementById('importDataBtn');
  const importFileInput = document.getElementById('importFileInput');
  const exportDataDropdown = exportDataBtn?.closest('.dropdown')?.querySelector('.dropdown-content');
  const importDataDropdown = importDataBtn?.closest('.dropdown')?.querySelector('.dropdown-content');
  
  if (exportDataBtn) {
    exportDataBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (groupJumpDropdown) groupJumpDropdown.classList.remove("show");
      if (htmlDropdown) htmlDropdown.classList.remove("show");
      importDataDropdown?.classList.remove('show');
      exportDataDropdown?.classList.toggle('show');
    });
  }

  document.getElementById('exportAllJson')?.addEventListener('click', (e) => {
    e.preventDefault();
    exportData({ selected: false });
    exportDataDropdown?.classList.remove('show');
  });

  document.getElementById('exportSelectedJson')?.addEventListener('click', (e) => {
    e.preventDefault();
    exportData({ selected: true });
    exportDataDropdown?.classList.remove('show');
  });
  
  if (importDataBtn) {
    importDataBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (groupJumpDropdown) groupJumpDropdown.classList.remove("show");
      if (htmlDropdown) htmlDropdown.classList.remove("show");
      exportDataDropdown?.classList.remove('show');
      importDataDropdown?.classList.toggle('show');
    });
  }

  document.getElementById('importCollectorJson')?.addEventListener('click', (e) => {
    e.preventDefault();
    pendingImportType = 'collector';
    importDataDropdown?.classList.remove('show');
    importFileInput?.click();
  });

  document.getElementById('importUtagsJson')?.addEventListener('click', (e) => {
    e.preventDefault();
    pendingImportType = 'utags';
    importDataDropdown?.classList.remove('show');
    importFileInput?.click();
  });

  document.getElementById('openUtagsManagerBtn')?.addEventListener('click', () => {
    const url = chrome.runtime.getURL('utags-manager.html');
    chrome.tabs.create({ url });
  });
  
  if (importFileInput) {
    importFileInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        if (pendingImportType === 'utags') {
          importUtagsData(e.target.files[0]);
        } else {
          importData(e.target.files[0]);
        }
        pendingImportType = 'collector';
        e.target.value = ''; // 重置input
      }
    });
  }
  
  // 生成完整HTML（完全复刻Export Tabs样式）
  function generateFullHTML(links, groups, timestamp, snapshots = {}, includeSnapshots = true) {
    const tabCount = links.length;

    // 辅助函数：获取域名
    function getBaseDomain(url) {
      try {
        const hostname = new URL(url).hostname.replace('www.', '');
        const parts = hostname.split('.');
        return parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
      } catch { return 'unknown'; }
    }

    // 辅助函数：按域名分组
    function groupTabsByDomain(tabs) {
      const groups = {};
      tabs.forEach(tab => {
        const domain = getBaseDomain(tab.url);
        if (!groups[domain]) groups[domain] = [];
        groups[domain].push(tab);
      });
      return Object.keys(groups).sort().reduce((acc, domain) => {
        acc[domain] = groups[domain];
        return acc;
      }, {});
    }

    // 生成单个链接条目
    function generateTabEntry(link, index, inlineSnapshot = false) {
      const saveTime = link.date ? `<div class="tab-save-time">保存时间: ${escapeHtml(link.date)}</div>` : '';
      const pageCountText = getPageCountText(link);
      const pageCountValue = getPageCountValue(link);
      const batchN = pageCountValue > 600 ? 8 : pageCountValue > 350 ? 4 : pageCountValue > 250 ? 2 : 1;
      const pageCountDisplay = pageCountText
        ? `<div class="tab-page-count">页数: ${escapeHtml(pageCountText)} <span class="open-batch-wrap"><span class="open-link-btn-inline" role="button" onclick="window.openLinkByBatch(this)" title="按页数规则自动开 N 个标签 (autoBatchDivide)">打开${batchN}个标签</span><span class="open-batch-arrow" role="button" onclick="window.showBatchMenu(this)" title="手动选择要打开几个标签">▼</span></span></div>`
        : `<div class="tab-page-count"><span class="open-link-btn-inline" role="button" onclick="window.openLinkByBatch(this)" title="打开当前链接">打开</span></div>`;
      
      let tagsDisplay = '';
      if (link.tags && link.tags.length > 0) {
        const spanHTML = link.tags.map(t => `<span style="display:inline-block; padding:2px 8px; border-radius:12px; font-size:14px; font-weight:500; color:${t.textColor || '#ffffff'}; text-shadow:0 1px 1px rgba(0,0,0,0.3); background:${t.color}; margin-right:6px;">${escapeHtml(t.text)}</span>`).join('');
        tagsDisplay = `<div class="tab-tags" style="margin-top:6px;">${spanHTML}</div>`;
      }
      
      // 快照显示
      let snapshotHTML = '';
      const snapshotData = snapshots[link.id];
      if (includeSnapshots && snapshotData) {
        let markerHTML = '';
        if (link.clickPoint) {
          const { x, y, viewportW, viewportH } = link.clickPoint;
          if (viewportW && viewportH) {
            const left = (x / viewportW) * 100;
            const top = (y / viewportH) * 100;
            markerHTML = `<div class="snapshot-marker" style="left: ${left}%; top: ${top}%;"></div>`;
          }
        }
        snapshotHTML = `
          <div class="tab-snapshot" data-id="${link.id}" onclick="window.showPreview(this)">
            ${markerHTML}
          </div>
        `;
      }

      return `
        <div class="tab-entry" data-id="${link.id}" data-url="${escapeHtml(link.url)}" data-title="${escapeHtml(link.title || link.page || '')}" data-group-id="${link.groupId || ''}" data-page-count="${getPageCountValue(link)}" data-tags="${escapeHtml(link.tags ? link.tags.map(t=>t.text).join(' ') : '')}">
          <span class="tab-index">${index}</span>
          <input type="checkbox" class="tab-checkbox" onclick="window.toggleTabSelection(this, event)">
          <div class="tab-content">
            <a href="${escapeHtml(link.url)}" class="tab-title" target="_blank" onmousedown="window.handleLinkClick(event)">${escapeHtml(link.url)}</a>
            <div class="tab-url-container">
              <span class="tab-url-toggle" onclick="window.toggleUrl(this)">▶ 显示来源</span>
              <div class="tab-url collapsed">来源: ${escapeHtml(link.title || link.page || '未知')}</div>
            </div>
            ${saveTime}
            ${pageCountDisplay}
            ${tagsDisplay}
            <div class="visit-info"><span class="visit-time"></span><span class="visit-count"></span></div>
            <div class="tab-markers">
              <label class="marker-checkbox marker-downloaded">
                <input type="checkbox" class="marker-downloaded-cb" onchange="window.saveMarker(this, 'downloaded')">
                <span>✓ 已下载</span>
              </label>
              <label class="marker-checkbox marker-skipped">
                <input type="checkbox" class="marker-skipped-cb" onchange="window.saveMarker(this, 'skipped')">
                <span>✗ 未下载</span>
              </label>
            </div>
          </div>
          ${snapshotHTML}
        </div>`;
    }

    function generateThumbnailEntry(link, index) {
      const snapshotData = includeSnapshots ? snapshots[link.id] : '';
      const pageCountText = getPageCountText(link);
      const pageCountValue = getPageCountValue(link);
      const batchN = pageCountValue > 600 ? 8 : pageCountValue > 350 ? 4 : pageCountValue > 250 ? 2 : 1;
      const pageCountDisplay = pageCountText
        ? `<span class="thumb-page-count">页数: ${escapeHtml(pageCountText)} <span class="open-batch-wrap"><span class="open-link-btn-inline" role="button" onclick="window.openLinkByBatch(this)" title="按页数规则自动开 N 个标签 (autoBatchDivide)">打开${batchN}个标签</span><span class="open-batch-arrow" role="button" onclick="window.showBatchMenu(this)" title="手动选择要打开几个标签">▼</span></span></span>`
        : `<span class="thumb-page-count"><span class="open-link-btn-inline" role="button" onclick="window.openLinkByBatch(this)" title="打开当前链接">打开</span></span>`;
      const saveTime = link.date ? `<span class="thumb-save-time">${escapeHtml(link.date)}</span>` : '';
      const sourceText = escapeHtml(link.title || link.page || '未知');
      let markerHTML = '';
      if (snapshotData && link.clickPoint) {
        const { x, y, viewportW, viewportH } = link.clickPoint;
        if (viewportW && viewportH) {
          const left = (x / viewportW) * 100;
          const top = (y / viewportH) * 100;
          markerHTML = `<div class="snapshot-marker" style="left: ${left}%; top: ${top}%;"></div>`;
        }
      }

      const snapshotHTML = snapshotData
        ? `<div class="tab-snapshot export-thumb-snapshot" data-id="${link.id}" onclick="window.showPreview(this)">${markerHTML}</div>`
        : `<div class="export-thumb-snapshot export-thumb-empty"><span>无快照</span></div>`;

      const tagsDisplay = link.tags && link.tags.length > 0
        ? `<div class="export-thumb-tags">${link.tags.map(t => `<span style="background:${t.color}; color:${t.textColor || '#ffffff'};">${escapeHtml(t.text)}</span>`).join('')}</div>`
        : '';

      return `
        <div class="tab-entry export-thumb-entry" data-id="${link.id}" data-url="${escapeHtml(link.url)}" data-title="${escapeHtml(link.title || link.page || '')}" data-group-id="${link.groupId || ''}" data-page-count="${getPageCountValue(link)}" data-tags="${escapeHtml(link.tags ? link.tags.map(t=>t.text).join(' ') : '')}">
          <input type="checkbox" class="tab-checkbox export-thumb-checkbox" onclick="window.toggleTabSelection(this, event)">
          <span class="export-thumb-index">#${index}</span>
          ${snapshotHTML}
          <div class="export-thumb-detail">
            <a href="${escapeHtml(link.url)}" class="tab-title export-thumb-url" target="_blank" onmousedown="window.handleLinkClick(event)">${escapeHtml(link.url)}</a>
            <div class="tab-url-container">
              <span class="tab-url-toggle" onclick="window.toggleUrl(this)">▶ 显示来源</span>
              <div class="tab-url collapsed">来源: ${sourceText}</div>
            </div>
            <div class="export-thumb-meta">${saveTime}${pageCountDisplay}</div>
            ${tagsDisplay}
            <div class="visit-info"><span class="visit-time"></span><span class="visit-count"></span></div>
            <div class="tab-markers">
              <label class="marker-checkbox marker-downloaded">
                <input type="checkbox" class="marker-downloaded-cb" onchange="window.saveMarker(this, 'downloaded')">
                <span>✓ 已下载</span>
              </label>
              <label class="marker-checkbox marker-skipped">
                <input type="checkbox" class="marker-skipped-cb" onchange="window.saveMarker(this, 'skipped')">
                <span>✗ 未下载</span>
              </label>
            </div>
          </div>
        </div>`;
    }

    // 按字母排序
    const linksByTitle = [...links].sort((a, b) => (a.title || a.page || a.url || '').localeCompare(b.title || b.page || b.url || ''));
    // 按URL排序
    const linksByUrl = [...links].sort((a, b) => (a.url || '').localeCompare(b.url || ''));
    // 按域名分组
    const groupedLinksByDomain = groupTabsByDomain(links);
    
    // 按自定义分组生成HTML
    let customGroupsHTML = '';
    const globalLinks = links.filter(link => !link.groupId);
    if (globalLinks.length > 0) {
      // 组内按保存时间排序（新→旧）
      const sortedGlobalLinks = globalLinks.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        return dateB.localeCompare(dateA);
      });
      customGroupsHTML += `
        <div class="tab-group">
          <div class="group-header" onclick="window.toggleGroup(this)">
            <span class="group-header-title">
              <span style="display:inline-block;width:16px;height:16px;background:#9E9E9E;border-radius:3px;margin-right:8px;vertical-align:middle;"></span>
              全局（无分组） 【共有${globalLinks.length}个链接】
            </span>
            <span class="toggle-icon">▾</span>
          </div>
          <div class="group-content"><div class="list-content">${sortedGlobalLinks.map((link, i) => generateTabEntry(link, i + 1)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">${sortedGlobalLinks.map((link, i) => generateThumbnailEntry(link, i + 1)).join('')}</div></div></div>
        </div>`;
    }
    groups.forEach(group => {
      const groupLinks = links.filter(link => link.groupId === group.id);
      if (groupLinks.length > 0) {
        const sortedGroupLinks = groupLinks.sort((a, b) => {
          const dateA = a.date || '';
          const dateB = b.date || '';
          return dateB.localeCompare(dateA);
        });
        customGroupsHTML += `
          <div class="tab-group">
            <div class="group-header" onclick="window.toggleGroup(this)">
              <span class="group-header-title">
                <span style="display:inline-block;width:16px;height:16px;background:${escapeHtml(group.color)};border-radius:3px;margin-right:8px;vertical-align:middle;"></span>
                ${escapeHtml(group.name)} 【共有${groupLinks.length}个链接】
              </span>
              <span class="toggle-icon">▾</span>
            </div>
            <div class="group-content"><div class="list-content">${sortedGroupLinks.map((link, i) => generateTabEntry(link, i + 1)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">${sortedGroupLinks.map((link, i) => generateThumbnailEntry(link, i + 1)).join('')}</div></div></div>
          </div>`;
      }
    });
    
    // 按保存时间分组生成HTML
    let bySaveTimeHTML = '';
    const dateGroups = {};
    links.forEach(link => {
      const dateStr = link.date || '';
      const dateMatch = dateStr.match(/(\d{4})\/(\d{2})\/(\d{2})/);
      if (dateMatch) {
        const [, year, month, day] = dateMatch;
        const dateKey = `${year}/${month}/${day}`;
        const dateDisplay = `${month}月${day}日`;
        if (!dateGroups[dateKey]) {
          dateGroups[dateKey] = { display: dateDisplay, links: [] };
        }
        dateGroups[dateKey].links.push(link);
      }
    });
    
    const sortedDates = Object.keys(dateGroups).sort().reverse();
    sortedDates.forEach(dateKey => {
      const group = dateGroups[dateKey];
      // 组内按保存时间排序（新→旧）
      const sortedLinks = group.links.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        return dateB.localeCompare(dateA);
      });
      bySaveTimeHTML += `
        <div class="tab-group">
          <div class="group-header" onclick="window.toggleGroup(this)">
            <span class="group-header-title">📅 ${group.display} 【共有${group.links.length}个链接】</span>
            <span class="toggle-icon">▾</span>
          </div>
          <div class="group-content"><div class="list-content">${sortedLinks.map((link, i) => generateTabEntry(link, i + 1)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">${sortedLinks.map((link, i) => generateThumbnailEntry(link, i + 1)).join('')}</div></div></div>
        </div>`;
    });

    const ALL_TABS_JSON = JSON.stringify(links.map(l => ({
      id: l.id,
      url: l.url,
      title: l.title || l.page || '',
      date: l.date,
      pageCount: getPageCountValue(l),
      groupId: l.groupId,
      note: l.note || '',
      tags: Array.isArray(l.tags) ? l.tags.map(t => ({
        text: t.text,
        color: t.color,
        textColor: t.textColor || '#ffffff'
      })) : [],
      clickPoint: l.clickPoint
    })));
    const ALL_GROUPS_JSON = JSON.stringify(groups);
    const EXPORTED_FAVICON_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAfQAAAH0CAYAAADL1t+KAAAACXBIWXMAAA7EAAAOxAGVKw4bAAAFC2lUWHRYTUw6Y29tLmFkb2JlLnhtcAAAAAAAPD94cGFja2V0IGJlZ2luPSfvu78nIGlkPSdXNU0wTXBDZWhpSHpyZVN6TlRjemtjOWQnPz4KPHg6eG1wbWV0YSB4bWxuczp4PSdhZG9iZTpuczptZXRhLyc+CjxyZGY6UkRGIHhtbG5zOnJkZj0naHR0cDovL3d3dy53My5vcmcvMTk5OS8wMi8yMi1yZGYtc3ludGF4LW5zIyc+CgogPHJkZjpEZXNjcmlwdGlvbiByZGY6YWJvdXQ9JycKICB4bWxuczpBdHRyaWI9J2h0dHA6Ly9ucy5hdHRyaWJ1dGlvbi5jb20vYWRzLzEuMC8nPgogIDxBdHRyaWI6QWRzPgogICA8cmRmOlNlcT4KICAgIDxyZGY6bGkgcmRmOnBhcnNlVHlwZT0nUmVzb3VyY2UnPgogICAgIDxBdHRyaWI6Q3JlYXRlZD4yMDI1LTEwLTA3PC9BdHRyaWI6Q3JlYXRlZD4KICAgICA8QXR0cmliOkV4dElkPjk5YWEzMjU5LWNmNTMtNGJiMS05YzI1LTJiMGY4YWI0ZDlhMjwvQXR0cmliOkV4dElkPgogICAgIDxBdHRyaWI6RmJJZD41MjUyNjU5MTQxNzk1ODA8L0F0dHJpYjpGYklkPgogICAgIDxBdHRyaWI6VG91Y2hUeXBlPjI8L0F0dHJpYjpUb3VjaFR5cGU+CiAgICA8L3JkZjpsaT4KICAgPC9yZGY6U2VxPgogIDwvQXR0cmliOkFkcz4KIDwvcmRmOkRlc2NyaXB0aW9uPgoKIDxyZGY6RGVzY3JpcHRpb24gcmRmOmFib3V0PScnCiAgeG1sbnM6ZGM9J2h0dHA6Ly9wdXJsLm9yZy9kYy9lbGVtZW50cy8xLjEvJz4KICA8ZGM6dGl0bGU+CiAgIDxyZGY6QWx0PgogICAgPHJkZjpsaSB4bWw6bGFuZz0neC1kZWZhdWx0Jz5Db3B5IExpbmsgQ2hyb21lIEV4dGVuc2lvbiAtIDE8L3JkZjpsaT4KICAgPC9yZGY6QWx0PgogIDwvZGM6dGl0bGU+CiA8L3JkZjpEZXNjcmlwdGlvbj4KCiA8cmRmOkRlc2NyaXB0aW9uIHJkZjphYm91dD0nJwogIHhtbG5zOnBkZj0naHR0cDovL25zLmFkb2JlLmNvbS9wZGYvMS4zLyc+CiAgPHBkZjpBdXRob3I+RmFyaGFuIEFraWVyIFNoYXVuPC9wZGY6QXV0aG9yPgogPC9yZGY6RGVzY3JpcHRpb24+CgogPHJkZjpEZXNjcmlwdGlvbiByZGY6YWJvdXQ9JycKICB4bWxuczp4bXA9J2h0dHA6Ly9ucy5hZG9iZS5jb20veGFwLzEuMC8nPgogIDx4bXA6Q3JlYXRvclRvb2w+Q2FudmEgKFJlbmRlcmVyKSBkb2M9REFHMUU3SWpIYjAgdXNlcj1VQUM4R3VIR2h4RSBicmFuZD1CRDIwMjQyOTIgdGVtcGxhdGU9VGVhbCBhbmQgQmx1ZSBNb2Rlcm4gQ29ubmVjdCBMaW5rIEJ1c2luZXNzIENvbnN1bHRpbmcgTG9nbyBEZXNpZ248L3htcDpDcmVhdG9yVG9vbD4KIDwvcmRmOkRlc2NyaXB0aW9uPgo8L3JkZjpSREY+CjwveDp4bXBtZXRhPgo8P3hwYWNrZXQgZW5kPSdyJz8+Fq9DFgAARSdJREFUeJzs3W2wnkV9x/GvbV8EFgkgDwaEgEJAJAIjiKw8qIiOyoOKgUjCUyEBtApu1SpWx44dYGzZqh2h5PAQBcGmQq2FoSCggKxWYFQwIIKWAAXBgISwkE77oi/2joFwIOec3Nf1v+69fp+ZDHl3vgzD+d973XvtvgIREREZea+wDhAREZH1p4EuIiJSAQ10ERGRCmigi4iIVEADXUREpAIa6CIiIhXQQBcREamABrqIiEgFNNBFREQqoIEuIiJSAQ10ERGRCmigi4iIVEADXUREpAIa6CIiIhXQQBcREamABrqIiEgFNNBFREQqoIEuIiJSAQ10ERGRCmigi4iIVEADXUREpAIa6CIiIhXQQBcREamABrqIiEgFNNBFREQqoIEuIiJSAQ10ERGRCmigi4iIVEADXUREpAIa6CIjLPu4KTAd2Hjw5/l/3xiYBqwc58/Tq//uUljefrmIDJsGukiHZR83AHYBXgvsOPjzOmAn4DVD/FFPAHcD9wG/ApYC97sUfj3EnyEiDdJAF+mI7OMWwH6AB94M7AxsZRpV3APcD/wcuBW42aXwnG2SiKxNA13ESPZxd8rw9sA+lFX3qLgZuBG43qVwq3WMiGigi7Qm+/hK4IPAHOBAYCPboqF5FrgJuA74vkthqXGPSC9poIs0KPs4DTgEmAu8j7JJrXb/BXwD+Lo23Im0RwNdpAHZx/cA84D3A844x9ItwDnA1S6F/7OOEamZBrrIkGQfdwVOpQzyTY1zumYVsBg4x6Vwv3GLSJU00EXWQ/ZxQ+BoYAFlZ7qs28PAp4ArXAr/ax0jUgsNdJEpyD7uRRniHwZeaZwzyr4AfMWlsNI6RGTUaaCLTNBgl/rxwEJgN9ua6lwInOFSeNw6RGRUaaCLrEP28a2U1fgcYEPjnNotBj6l3fEik6eBLjKO7OMmwDGUTW6vN87po3MpK/YV1iEio0IDXeR5so/voKzG51q3CE8Cn3EpjFmHiIwCDXTpvezjlsCfAydSLj+RbvkpsMClcKd1iEiXaaBLb2Uf30sZ5EdYt8iEROCvdTGMyPg00KVXso/bACdRBvl2xjkyecuAhS6F66xDRLpGA116Ifv4fsrrZu+xbhGhHECzj0vhN9YhIsOkgS6NGFxTuoCyIt/WOEdkbQ8Cb9bud6mJBroMVfbxA5RBrmtKpet+CbzFpZCtQ0SG4c+sA2T0ZR9fS7lr/HhgK9sakQnbDbgSeLd1iMgwaIUuU5Z9nEtZjb/DukVkPZzlUjjDOkJkfWmgy6RkH3cGTgaOBV5lnCMyLEe4FK60jhBZHxrosk7Zxw2AIymr8bca54g04VngTS6FX1mHiEyVBrq8pOzjbOAUYB4w3ThHpGm/oQz1FdYhIlOhTXHyAtnHjYCjKavxvYxzRNr0OuA7wMHWISJToRW6AJB93IcyxOcCzjhHxJI2yclI0kDvscE1pSdQXjl7vXGOSJcc7lL4nnWEyGRooPdQ9vEAymr8Q8A04xyRLnoS2Mml8KR1iMhE6Tv0nhhcU7r6YpSdjXNEum4z4KvAMdYhIhOlFXrlso8HU1bjc6xbREbQIS6Fq60jRCZCA71Cg2tKT6IcAPMa4xyRUfYIsItLYaV1iMi66JF7RbKPh1BW44dZt4hUYmvgS8Dp1iEi66IV+ojLPm7LmmtKtzHOEanVG10Kd1lHiLwcrdBHVPbxCMog101RIs27CNjbOkLk5WiFPkIG15SeQlmN62IUkXYtdCmMWUeIvBQN9BGQfVx9FOvbjFNE+ux3wA4uhVXWISLj0SP3jhpcU3oq5T3YzYxzRAReDXwc+LJ1iMh4tELvkME1pSdQXjl7vXGOSJcc7lL4nnWEyGRooPdQ9vEAymr8Q8A04xyRLnoS2Mml8KR1iMhE6Tv0nhhcU7r6YpSdjXNEum4z4KvAMdYhIhOlFXrlso8HU1bjc6xbREbQIS6Fq60jRCZCA71Cg2tKT6IcAPMa4xyRUfYIsItLYaV1iMi66JF7RbKPh1BW44dZt4hUYmvgS8Dp1iEi66IV+ojLPm7LmmtKtzHOEanVG10Kd1lHiLwcrdBHVPbxCMog101RIs27CNjbOkLk5WiFPkIG15SeQlmN62IUkXYtdCmMWUeIvBQN9BGQfVx9FOvbjFNE+ux3wA4uhVXWISLj0SP3jhpcU3oq5T3YzYxzRAReDXwc+LJ1iMh4tELvkME1pXMpq/F9jXNE5MVWADN1I5t0kVboHZB93IMyxI8FNjLOkdH0DLAMeBR4ijJ4nqLc870J5frbjQf/3BHY1iZz5E0HPg18zjpEZG1aoRvKPh5Heay+j3WLjJRlwE3ArcDtwAOTPXN8cE3ubOANwO7AfsAeQ+6s1TOUVbrOeZdO0UBvWfZxS8pO9VMp38mJTMQvgAuBK1wKjzTxAwZD/i2UzZfHoVMGX87fuBS+aB0h8nwa6C3JPm4KnEU5jlVkIlYAlwBjLoU72/7h2cf3AR8B3tv2zx4BTwHb6UhY6RIN9BZkH08EzgY2t26RkfBDYJFL4XLrEIDs43bAX1GGu6xxhkvhLOsIkdU00BuUfdwVGAO8dYt03mPAYsog/61xy7iyj9sAXwAWWrd0xJMuBR3wJJ2hgd6Q7ONZwGesO6TzrqU8Ur/COmSiso87AF9BlwABHO9S+IZ1hAhooA/d4HjW7wB7WrdIZz1MORv8ApfCQ9YxU5V9fDflCVSfX4G7x6Wwq3WECGigD1X28RQgAhtYt0gnXQlc7FK4yjpkWLKP0yjXi37SusXQ210KP7SOENFAH4Ls44bAZcDh1i3SOQ9SVrGLXAqPW8c0Jft4EOX/gS2tWwx816XwAesIEQ309ZR93AK4Dh3KIS+0hPLd+PXWIW3JPm5O+fd+u3WLga1dCo9aR0i/aaCvh8EFKtcCM61bpBPupazGL+7zKWLZx0WUo4z75HMuhTOtI6TfNNCnKPu4L3AN5Wxn6a/nKJsgx1wKt1jHdEX28R+Bv7DuaNEyl8L21hHSbxroU5B9fBdlZS79dQ/wdeBS3bw1vuzjmcBnrTtadHCfvmKR7tFAn6Ts4wGUYT7NukVa9wzwbcpq/KfWMaMg+3gu5d6CPljiUjjKOkL6SwN9ErKPbwFuADa0bpFW3Ub5bvxyl8Iz1jGjJvv478Ah1h0t2cKlsNw6QvpJ96FPUPbxTcD30TDvixXApcD5LoW7rGNG3JHAzcBe1iEtOJZyFoVI67RCn4Ds4/bAHcBmxinSvFspq/ElLoXnrGNqMbg2+E5gK+uWht3nUphlHSH9oRX6WrKPmwJnWXfIpD1IOWZ0K5fCBzXMu82lsAw627qjYX27oEaMaYW+lp6dalWD1Uex3mgdIpMzeDf9MeuOBmXKB8xsHSL9oBX682QfZ6FhPgp+DXwSeJVL4cMa5qPJpfA4cJ51R4McMNc6QvpDu9xfqOZfLqPuOWAJZTV+q3WMDM3fUfflLQuAC60jpB/0yH0g+zgDeMS6Q17kl8AiYLFLYaV1jAxf9nEJMMe6o0FvcCncbR0h9dMKfY0vWAfIH60ELqesxrVLuH7/RN0D/RTg49YRUj+t0IHso6PcdS22/pM115Q+ax0j7ck+PgDMtO5oyAqXwibWEVI/rdCLj1gH9NjTlON1z3Up/NI6RsycD5xpHdGQzbOPR7gUrrAOkTr1caBvah0wZL91KfytdYRIw8asAxqmV9hkvfVxoNf2yF2716V6LoUfU+4WqNWR2cfafjdJy/o40Gvb2f9b6wCRllxgHdCgacA86wgZbX0c6LWt0KdnH+dbR4i0waVwI7DMuqNB87KPzjpCRlMfB3q2DmiAPtVLn5xvHdAgB8y1jpDR1MeBXuOn+wOyj7OsI0RaUvs76fqALlPSx4Fe62te+iUgvTC4yOS71h0N2if7ONs6QkaPBno9jrcOEGmRNseJrKV3A92l8Dj1vYsOsHn28UPWESJtcClcDTxq3dGgY60DZPT0bqAP3G8d0BB9qpc+qXmVPj37qJPjZFL6OtB/YR3QkHdlH2daR4i05ELrgIbpA7pMSl8H+o+sAxp0knWASBtcCsuAa607GnSg3l6RydBAr8+J1gEiLar5sTvoA7pMQi8HukthKfC0dUdDZmQfD7WOEGmDS+E7wHLrjgadYB0go6OXA33gFuuABum7N+mTxdYBDdLbKzJhfR7oN1sHNOjQ7OPW1hEiLVlkHdAwfUCXCenzQK/5GkbQozrpCZfCfdT9xE1vr8iE9HaguxQeAn5q3dEgfaqXPqn9fHdtdpV16u1AH/i2dUCDZmYfD7aOEGmDS+ESYIV1R4O0213Wqe8D/TLrgIZplS59cql1QINmZB8PsY6Qbuv1QHcpPEbdm+PmZB83t44QaUnN96SDPqDLOvR6oA9cbB3QsOOtA0Ta4FK4C7jduqNBh2UfZ1hHSHf1fqC7FBYD2bqjQfpUL31S++Y4vb0iL6n3A33gm9YBDZqVfTzAOkKkJd+yDmjYQusA6S4N9KL2T/VapUsvuBQycJF1R4NmZh/faR0h3aSBDrgUfgbcZd3RoPnZx+nWESIt+ShlJbvUOqQh+oAu49JAX+Nc64CGHWMdINIGl8Iql8KYS2E34GDgKuumITtSb6/IeDTQ17jEOqBhH7MOEGmbS+F6l8KhwPbA14CVtkVDc5x1gHSPBvrA4Lu3ml9hm5V9fLN1hIgFl8Iyl8JpwDbA6cBvjJPWlzbHyYtooL+QNseJVMylsNKl8FWXwo7AYcAN1k1TNCv7uJ91hHTLK6wDuib7eC8wy7qjIRnYavA0QkSA7OPOwF8C84ENjHMm45suBT16lz/SCv3Fat4c54CjrSNEusSlcK9LYSGwNfBZ4GHjpIk6Vm+vyPNpoL/YYuuAhumxu8g4XApPuRTOdilsCxwF/Ni6aQLmWwdId2igr8WlsIK6b2HbO/s42zpCpMtcCktcCh7Yk26fPneydYB0hwb6+GrfHKdfAiIT4FL4uUthPrAV8CXgceOktc3OPu5tHSHdoE1xLyH7+AAw07qjIStcCptYR4iMouzj8cBpwB7GKastcinoQ7pohf4yzrMOaND07KNOjhOZApfCYpfCnsCBwJXWPcC87KOzjhB7/w8AAP//7N151B1Fmfjx7/zOnDpaHUnEBAmgiY6ScQFnWAQbtBRRERAUUAkKQthBGGxx38BlVMQGBVkCssuOgCiKAlIIDYiMDlEhETGRJWKCkECXnP5rz+4fn2+WjVx+v1++57zP93Nej5mMv8hzRiav3/me7zkfXaEL2Nx7Gwf8HHjZu3iBd3FLgwaRoqQqvE5+fXCpvuBdHMkLsTpBgy6kKtwMLDD67UcBJwLzvIu3ehe7eBCLSD+VfFgL5L8vZBk06LJEG/4S2Ae4xbv4tHfxJO/iGtZBIoOm91pm0zMXana0dUBbadBliUutAz5ka/KZ7S97F3/hXdzMOkhkwNT59Iq10d7FidYRbaRBFwB6p6jdZt2xlDHA94AXvYvXexeDdZDIgGjq6RUrx1kHtJEGXT6szS+mOAi4x7v4mHdRH7mJrECqwgLgRuuOGu3lXRxnHdE2GnT5P6kKc4C2Hy6yPTDdu/iad/F07+IG1kEiLdXmH9D7YYp1QNto0GVp060Dhmh94AfAq97Fq7yLO1gHibSJ8dMrTdDH7kvRoMvS2vTluKGaBDzqXbzfu9jP0+NEBl3JV+nreRcPso5oE70pTj7Cu3gPMMhfQJsPXABcnKrwpnWMiJXefebnrTtq9OtUha9aR7SFrtBlWQb9p/pNgX8C5nsXp3oXt7YOErHQ0qdX+mk/7+JY64i20KDLR6QqXA0ssu7ogzXI99me9i7e6V38unWQiIFB/wF9ZY63DmgLfeQuy+RdPAc42bqjBs8B5wLTUxXesY4RaYJ3cSGwnnVHTVakKmxsHdEGukKX5WnDq2Dr8CngbMo+wEJkaYPy9MpIjNUZEJkGXZYpVWEu8KB1R41070265ALrgJpNtg5oAw26rIjuvYkUoPfluHusO2p0UO8s+E7ToMuKzAYWW0fU6ATrAJEGlTybXQNupjyLv4BGG3dUaMdrQOkCb2L2wBHlc4PtvDu0DquzWAJcG2qwgzrGJHWadBlQFIV5gANrTtqtIt3cQvrCGlC78s36DrAigZduiNVYQ7wLOuOGu3iXdzROkKa0PvyDboOsKQvdOlWqQqLgBmtO2q0fT1vYB0hTek96QZdB1jSoEsLqQpzgCesO2q0mnVAmngXd3O8dUBbaNClhVSFecDD1h012s27uJ91hDSn96QbdB1gRYMuzaQqvAZ4xLqjRpt7F3e1jpCm9J50g64DrOjTHCnPGv8v6d4Y51l3aNCFBV6hr+ddPMg6QqQJGnS5iRTZwDrrjhotAe6xjpDm9J50g64DzL8dbLTuqNE84CTrCGlS70k36DrAsv5XK5M3n8nGxjlSJh0rlWmd0A4adLk52scNkYe9wvRKhpu3ypI7ce7mcfQ+z0+vZMljvZvd9PV1syMDeh+k+0sVVV9Re9Njprk6K7ja8DDwXz6+N1XhQdYR6SJP9m5WZg7wAHAfcDNwd8nbL2uG+1fSq2JzvQ+Qfc31zyfO0cvRROAa65h0gbWjghq+0zoDfdzKNN+FG+r4+zo/nlRFIzC1v3B+UsO7kW12PHvtVUTvtu8M9HEr03wWsC5xj7W4vWnKXsGvEx9f+6spagXwQ6AguWlcPhI4S9fgdlCs87N4tL6R3z0W2B3SQ2Uft6VM8+XAfdY5kq6zv4d/tHWESIN2tB4Y/M6hUwz95tOz5Lqkq5/Qgb7m2cdjKQ7Vn2XdE2k268v35WnWESKtoHSpdIduX4xzpAxboU/G2dYhInW6Qpe/T9c36X3AFdY5Mrb2V6jqJhqkQZdVkqoQGyzjaT2WtXKQDxhcjJ9vHSFSLQ26rJQWqBcD16A7WtZ6p2p0YKiB0oHeEmWaLwNWSEdI2/L3gGumMKuSBnlLlGl+PnC9dIQu6ZeP7gHna3df6QpduidV4SvgVuuOlpV/qr+quL9+5v3bWUd0kSt0kYHjQusA6woBA5X6XOo+vxjYwjoEJLNZ/Hr5lWk6NnpCl65IVXgNeM66o0Y7ehfHWkdIE3pnPzjOu2jQxZx3cQzwT9YdLcGU/aMxzyXXEJY2Guc0x7v42t1pCaQqfIf85Wq9dYd0zaOkKjxhHaFCD1JfC7zn0iM8tTc21wDWATN02v+6dYB0nQZdzHkXTwY+at0hXfYk+fSvvBrfTrhjQqd9/QVwJfBv1h0tey0CLreO6A/Sc16SczIZ2cctgM8A91m3SFe9Sf3qIh2TwfDurnvS37AOkLa9AzxN+Vvudq3vY+w6Qaf5lWk+DXjUuqNla5XhRusA/VGLgANp8+tJkQ2AK9C4ZZA9Tj6N6yrrAJkm0fA6dPmAyV8cB5wE3AqsHXKjvp2lS5j1DeA/j6L4DvAEdWb3ma5u11oH6I9aZ+A4vTLNfwhsY50h03Qh8LWrrTtqNElD5f6cXumx0NXWHVmuK0mRfc7lt2o7P6QXDm5j3ZH+RvchS3+FqvAV4BHrrhp1Lkg9AT8BXn7fd+MDT5WI9Fkefad01IUf6m5VFmr9LYow01wZcLw5ym6kJN9dGt+oqfkKjyKdWb+Xc4zHq75fI3A3cKF1R4tmAv0v8V8DdwG7AncCX0aP7thXqQrvB3a17qhR5wX4O+CaEMQHM6d3cpnM8pOA4yy/2dlJkS2sQ6Sh63XhIt3OWePM81XAFQxw1ouAncC3UwihXhct0WnbfJXk/TZOfjTyX6w3Nk6Rdroj8L2r6gjrjM2zj+sA/wmcYt1Ro7M0X0xFG1qBnxbch+L1ZK9Kl4V6Al8Plbsj8FW6J7NfrNiFhO7gW4uQRfDJXZz59F2NwBPA5dYdNXpiG6+gDQuNEB0U2cby+FZ3B14BjgPl3sWvGqQ+WfxNwHvWHQ3SNm9PrhmsCYKQ3mB6xcG9KO8D7s3v4n4D7J+qgGbjxN3MOdcDAnr3xRZgXaqx7JfS+3Ee5bVh1I2QXvNXYokluTJU7nRqX1UON0M7H50Q2efW+JqB671XpNwH8o+RPlnlTMBdwCzgnyWCaSiXf6gIzAWeBPwymb+X9e8B1l51J96wzhA1OWMd0M4zCfn4n5xOVfj6oD+ij6drPP8WwGPA4cATwJ7AN4BvA5e0eP0+GnRfNwIeJdj1wZQevfFZv+i8k2V9/SrwAtEhtd7CZ/Lw4E6Wjbo5sDS5I2NL4uU487o4G9jdGukI9b6D9f9N4LiWrgz9cQtiF/5i8XjV9dKtLbNCA9TNkEd8ZuJao7M4Gvh4qlIyag6/4nh5B7dS+uqMwbM7jjsud6FUy/ik0vwdwAfAfVOVf1zz+TcHfkA4rRUL5i2Jj74taY06XjpkIJx9/Qb5e3ar1k4N/T2ON+4g7Ml6TqjDROuRIWshzkiE9b/ZSR47efyLwsnB6+TOBqVW9V9OB/gdwD4rXns8kXqQ+Xfr1gLTAVxLviXhfw89W6M0Hxhjc6dGsAQDe2rM9pfvOk45QY2ONn7B0MvfjOkv8fQxr4zuA0wAKi9tEvD3hW6m+vwV8IlSuw69t/fdKzN7+jPwV+TNwKrC7xs9XvVrhx7pFt3A2OS4pscPmnid+kca6S7fm1yfWaMmAkj8inZUOK/UQ8clhEPFf0E/H3TPn1wL0fPK8M49nAm4D7gEMAN5O+vRQdI+1n4sF1+3pncdTqXF8rbj9fQ3Qp7LCvpxM3Jf3fVIX3oTM2Fr7c6AFVhjLNb1zyv3gEMDu17zxgS5rLs87h+uEW4p7zjZm+/2zgo2kOfc2RtxO/F62fvhA4Cj2Y5ceJf8L2qHp0jo4RabvB9wGPEWfRjgfuTbL7k+aeu4d4LeWMDJ0T4J6kS8qzfpOkyD4+zXvwhO5hXU4hHh9fS3T5M8Sb2P5Q6UQvLHylc8DxLsTWK9N8NnA48DngkV2f1Bkbg5+q3g0Q4H7gq6FyB0tHSMco+fr4J8Rj/FA+jfLzueihA8wM3QjZOe67C63AlTbe9cAVQj24Bf8W2Na6I0MzyL4l+c3JocDI4LX1bW2fQvwLqgfJcNsQ+Gq6QfT7uvfGTalv3Ah8rvhnYjNfe3R+W1vmA6lyB+BzQj2I7/L+Pqd0gMqbyjQfDfwktcbt5fJoX26M4d+QR3pnAyMIJz3dSr5j0pNQ5IXA5dYdLdvXO4CnY4zJfq1y0N+Rjzn91zpD2nrYe4Z/y7deGSqf98S+rXq7nHiB7Q4N7+n90yU6XbjQ6AHg8xj7OkRpfRbxWOpHrDskg83gRrXLIbZW+TXiQO9A4GvAfwN4LEWDgW8+8vNsYOwo1weA56QrWjh3AX/JHeoaA3xJ/v5oKqW+8XXgd8Cv0C2Yv9P7F3l5qMfo1XuFyu0OvAf42e6+B63PlaFy79EgbYy+Sx6fvwAcsu6Q1tsL+MbM2hTW+Bl0+xLvh8odDdwGfAd4Pfo5Hut2c0KjN4d6E17tLw4vuY3D86n3CFdNFxU+S7z3YzrwKmA58aaSx9FmzvPeH+vot4mn85xK8Tj9Adg9g5+uP+xdbQ58B3hluqJF+8xc40vS8tL4vYKfi17bw9slB7lTV/gA8fTWxeQ5bc9PR+sgaVEe8djjlvR/hcq9ffBTr0XDvl0aXz/yfFUj+LZ0RP3kTuK2s4uA0cTvJtuDzyTj4sXib5PH7WnAH6br01jAnMAr0hX18y3E26lupvX5sotQ4fJQz0JgO3oW+6bWN1OVv3L6BTJfy3y5+NlajG6mTj4+9rm+IcVJ9eTbA+tDFfS6vpt4Se0zwJukO+r0Lgl14HAXcvwDwF1dbJ2mENMjHtdZrfPfBvRMS7Pxoqd+NdxJv0VrNvGzwDvSEfXzM8QD2L6DfgJuBf5MuL76E4PPvF11oVQeXAZ+lq4N3qX6sne1knir7wPAr6cbfF8PNcRr3D65p3qGVpfh/ep3M0KvPb2M34V+LNzVWCv5ubU1Om14PGuJ16FOl/7ycQg1JcaW7J+kw5qonjN8X6jbMdb9/yEVa0vgMxprXfzWc6VtHvxwJ/V9K0P7nv+IvmvUZeRn29PHdo9Y40cTf5fsZXkVn4jN2I7E76Q7WjSL/H6Mfq+bVpMmSvt6F/G7sL8S7tXXHmt9vy8Wd7Wf6d0ELATuQNIPeJfoxtF3AnM37T2sok8BHw65H3gOcV1wH+JmoFcDvwH+Dl1K89tSOq4nkUd9e6V6xhm7BkhVOG/tzmcFPgbsbB3SEufquZ7x69Kv9hI6JY8eIV6CP4g8H3p0GviLoW6mufTgtL6M4Z5JW1XYyzkQ+Arwjuz3rwhU6ONSpvneVIZ7vP0sDxP+lfj2Jd3Uk34NOjXNhXY1clvZO4m3BZuI1xJ1+DGRx3x7+vdtgFsp4ymzx11hJ9Pz38XgG4Pr+/mUae4M3T6Q3SN8fmVwQn/8D3Q+l2hqIXrtmfdYh2mQv6wbQufqAL8TaNBFYjN3bKT7CWWaD6fYwh1uvy6Pu06X36G5OT5uHdAQvec+EGWa3x18jdiY+I8oq/EHzfWFWVFLfDjlwm9v94Yb2F4PnAI8fB3QML38XQW8jlwm8oA07vvHxMtwJwDbrAMaphfRpQmrPXbH3pm0UAPUS8DrgXOx5aGyVutA7xVrvAX49nVH00KDLkNwJX3/pIcBz4+ytdIXE2sXreN1gPeMNf7fGmfd9F+O0iWnS8dWjRPJQ16Z5p8QHxw5j3ihxpnA3m39rml3mh/oUQjv4n1Fv5f2S+AXgD2tW6TzPgN8h7JzWbO/GKdXybUdPdZZ4lZ6Qm9WmeYJ4qcbv8KODn4cbcyX6y0RvyJcXisnRfaxRu828CPpjhoNm3zhxfL4qBfAb1rwixcvBdbT36jRhHjdzri8T6rCb4GDrDtqdJh3sW8f+KHJ9YJ1QJfoR+otUaX+3Lj8Z9LRMfBxfR1vqPchbSH3Wef3BJ7hXbzYu6hLuo9xihhWfQvZrWv5T3CkdUjD5u+o6wWmK9x7XY4dZ53SgPLZ1wHmz+4+oOxha5g/6k8bR/TvY8TvSPsDz1Le/JT2rRzYu0Z0pnVIR7WBDvTWKdN8N+AFwD9LdyjV+2jg3+iYVPULlWWfVFeuQ/cM5/8guqMGTQf62s4aP2HdUaM0geQ1N5fxjT7pqjQw1Pp8dJ6u5f7yKPDi5HT71bpD6vck8ImrrTu6zodx8qMysI5oIx3oq8s0nwv8BfDv1h1SJ4vw2HY3buuQqlCFwE+BC6w7+toZP8LjrDtq1NVPiA6otQiqwliouVn/Cw26DcMFlGl+HrCWdIdUzbvA3Noq96dQX7AFtnupbaw72srJlI/TyvQo6CiPXx6mLPCP9KQGGnQbrkM9ABwNnCvdUaW7pdQ32Y/Vz76QDiuL6YwPh5pc7qzP6wCU9cdV0hFdo09bfaM6QvV8M3qgm1K+qg6B111hC9thtpjFDT5Xn3L/Oj0uI+uFYn/sK3K2DmmJa1MVlmdYB2Q10qDbyBwtlL9G+HugFkBVmGcdodtYdNtuB44jH/SxjnGO1MCO3Wc16h4A/lm6QsqWqjAHWHfYaBvwf8p+6vhn6Qopez2cvj+bqxDv8fwZ8eF83TV+Y7s/CbpH0vVZiLK+fo3uML1v3SFlqBV6H/AuHk6PA0f7hjO+SGDcj40yjltYd9RoB+8CD1tHtJkO9Er1bqB7AnjFuqNG24bKfVU6ok8u9A5oew26rIp3gdcB7wX+6V3c4l3cxTpCpmvQZdXMlUPyeP1L4O+kW7p7f6q7D6+8yjpE+qFBl9W4H3gUOFm6o0bbA6udC/k6QvofDbqsiHdxt3VHjX7WuB94EqiR8Y+o2QekkzTo0hHeBf4G2M86QtrvMfLrRqqq3UvD7jM4Vw9QdiF0gLREgy4d4l3gf5H+b/xXvItbWUdIf3kXdwGPW3fUaEe5HvkN4x6PqiDm0WTn+Bf+A3gh+Wf8hz3qfT0q2WHiVa5yh8L42jCxI7AycLh1hPSHBl0GrAw6D3g68M9Ckl56/yI/zT4Y5QxgZvczLSh0zl9usg/W+I+Ie4q3AXOALfQ+1qg1dIPuP9LRW8HaaO8B1l5CZ8e8Bvi1wOeBl6bpzFXM9lO6fkllmr8E2BfYzjhH+u0h8tPswXEeoLwFWOYXT6zFg0C9fLUiSpYNkY5QfdOgSyeIV0/vBLwSnX06eIBfM7pC5zzfG0xXuPH+WM0nbeL9B5NOeaQv3sUNlD/Om1q31HZnA1elKvwdoD/6f4z4dZ1PKSllmk8BngN8wrpD+uBPwHct+J17bSj7hft5wL+Qr5F+QX5fqfZ5FwdJRxy3hBxPmebnEw/3vpi8Q/YSErPS3DYjHNjvWbfUZFXvA49ZB+iiXl6h9x7eP4xyJeoh8q2zzw7u9Q+5jsuLhno/1KHdfFKe+H1rpTtqXILHNfvlEyxpr/qC+6g9/BXpju4esyo8aR0iT2s+Qg6w7jBSHj3NNwU+ID3Q6E6o3JdDaXXJhlB5LfA8dJj3n1M+7foP9a+pxMvwf6Q7qsTnUl72Bfcs+S5nvfK6XW/WQIl31L6gn+KdUkYBv9WszJmr+j0MKu3WNf+AdR+8WfY1+ngPfcfY62m+B9v9HdIBdofK7QvVu0I6gl+M0tWtqwrzlfRjoRN3An8e+ExKROhLNMq7eDfwl3VH6SCLz20Bv0+v0IeTKrCduDvkgOpz0s+QPKyP2Vg+Scm+FslTyry7z95qh8vTPMafX47yB/gtpkW7B30eeJ/O8y3E89JvkO+Y/B6w6eQQeD11zN+f8uS6Bsl4zPQN+roPef3Mt40aHUO9MWmSOk63rgrry3i6x06A90h3pOnIO/QexgvBtz2oe3sUkKrxm/cf4kzVcf4jykJljTfpPP9z8oF0n9KugMYlPAKTFu3+AvyjzvOnAyuAnye8S/cif7F8MfDJVIR3rmt6Q0SyrE9fo1DH+QfU+e5jnT8SXu1qMp6iw+0+0SVTZhffndqG9tio0NfVG6xvD23fRd9hqtdMSn3j5CfR0t2X4tSmeT9pj7F9gEl1rHHR0dk0n03fYXI58ACJ7w2rQ+UBwL3Se7AfSb+H6qfAzyT+TFV4z7qnT12foA/b3sDD1h16U8o0n0k8A/1M6Y4eykj7l0iJQ4A+0mPfw9A4rT3+6U9h3CTtcfuvgL8QKve+EM9bJr0PabnOWxWes46o0bWqz98A2CLuSfWhVL3J1gG9Z1Q6hHx5nP63w5w+IL0X+rJUhTTfR9+gK/QdKe9prNGD0n8h76L5v4CPEY8DPUR1M91sHdCa8qh+8k8Ar69jVq7v6L2fH8slbty2Ch6T+1j3Z6nI1Ninro1K4Q1Q7aEDqQonW0e0sludrso0n0v8xL4f+Et0x4iuvA88M4+7+lAqibjh1D+Xz0n3d+p1vkJui/qxVIXeqQofyps6U6rC3Qd1Ok9AmeYj2f6Cv4iur5FvokvGvoZPku/BH2wd0fU6zr8MPF66o0Y7uyjJQaQ8es+g9FQnY5pvsI7oWlV/r/dDmu8NLADWse7QKymP31g/sJ0zqrQ9tlPWIqNO7zH0WqBLkZ1LvP1sWzTwRuBrqQoLe1+qUl2RNb4P8K4GXrPukEtVha3iSY0tadDlNlqhz0P2cUPgX5H6nX2HoQ28Bfx+qMoF1jF91pvibNcaJx3QhZRpnhzU6aLt8lTV+SAqiy3ruj9zjW1To5S2cV+TkqBBl31PBj8HvIY8gltj/SJOuf0g8K9QucPELeLaTx5z3RY4TQ9P5GLojR/Tjb+bM4FXrDvkClXhIeuYXvEuTgKeIV6OP0fpp3kY+J2nUha9/zMWdBkA3sXJ5LFfTh7w3Q3v4nb3AIthD6B+yDpG2uZNpf0fS7wt3BviE6AbG+fM11HWr+qP6faD3BfS0M7r18e5SsY4nLzY8I3A3mNqGx0urWcl6e+pCh1hZqNq0IWVaX4asANxAO/zjXNESvI28L0cDZwM3NHg7g8Bg+v6AXL3H2g8M6pvXqu+Ui6Vbhks6P0f0aCLrIrBjbj/BGYAP8rT+ALghlC5OaLyT0n/SP6G+r5Quf9c48f7x1C5C8Rt2e8NlftQXTqgq9QUukgR3gX+DmVC7aOAWdYtMioPAi+O6VXP0Kv3z6cqjLIOqVH2cVvgXOAb1i0iI+pN4JH4boY/nqrw/dYhXaKXL3hkpxN/P1Vhd6jcx6wjpNfOVdZbuA7oQgxUdyueSTy+OMc6R0bF08B0ahqHfihV4XrrkBqN624CrkfPGeTB3il1TA4iX1msB7xh3SO9FobKfWIyP9ag6x3e1fdT3mU/sp3w4Sz9oXdac4fwQCdV4dXWITJa7+xA183gufTMhZwHe4fQnPrrwPsCC6x7RCykKnyjdUh9ul+9/xb40yj3Q5TqqmM99bKJ0PzDHeXtaftUhf+0DiET0f9O7wO2E+5Gb2CT86xza8y3jpHR96rQvuNJdyQ1e8/hxtB+9o7Q+QXAq6wDqdEXgC9Jd8QWdaY4ibIeVqe/l78b20lVeNU6hEwu6Po89H6ghzP4afTf6P7CtWZ2RH6t8f1Uhfdah5CJ0Q69n7jh5pXotn5XNhqzN6FY3T5oHUKNoSvdx4FvA8vY/3r5YOkOKYdzrrqDx6D7PCXvM5N0JTrUu2h30H2elqXfJwDg3lSF0dYhJckMeP39O7u3kjRQppq7m3WN5la3wPOsM3q7+kjj3wLuQceUW1yWjn5k7+J2wOukO6rUw1roTnBdrW7jQ5TrlZ5nHSHiuL1Dh2ikj7DVs8Y3G6dIuX4FPEW6I41aB1uhh8Tpb+DxvZdGqV23aEtTFT60DpEy3Af8fVqhf4vGdMsCOqYMvIp1TY1Sz46ljCC925g/zDqkRrOAm6wDpp75Y/+r6AtJlC0v3R7oX9SC7kR1vafWmBsq9/XQ6WzaLpi9B/kR5ijrjM4vAz5kndH5GjS9v6Pqv6FbJ14POzH4MblJmZz+Xelc1X6qQuI98HLjKfA0Qkvq1izc2zpE8i8Bvlv3EKdVoXLzvENk5PrdA7SV2QesO9JTFzjLumoPyH2gzyNfja8HbrEOIc/pv9qVfG+8OfUr4wF/Aj4LfM06pB4fB17Gx2ymdW54AbLdlPXmXVyPP+qgbiX3bmiNz9vh5H7hDqofXwc8YB1Sj48Dj1jXlNL6D5PRsM1XwY4Mfktn2muAp6xD6vE14J1phe4b1h1tVKNB3ExXg95vXF2/KG7lCXQvjcFHgM9ah9Sj+9X7AWvQx5Z9+07+xs7Aj4dquv8jU8t2FgA/6eLvxafh/r68oV5xM11NaaD7GLCpdUeDOhOUbb7dOqQea5x0Nf4P1iH14N7gb0jX2E5PquQIZd8M/Da5v11bBh+W1fFfyf11gWBH4F4ffyv39+UNJQz1N6UBX9JocON31iH1WOOq4p7mseNx6Jjf8MpQeffBPz3OeDkPqz6eQ+UbR66PaqhbgONb4+8A/r3G/6+Jr0/dk9JgL+k2ZmU0vhdQpl+Ih0uPfw34qHVIKTMoqsKDdD1rvHjDTd95K6q/MmS8qgN33tljxL3n74fKLUzrnKqmQfdVvXvu3tyj8+P6E7qPdS0doZZRo7tjmG8drjiuzTu7zdtKfd+JFKNDxdU6W5IGbwjcShnU7zSOqVpW6La6gzW+R4cfrvY8fXQvveA/AvfY53rUNQnMPSnT/FvAOdYhNSuPmvxgRf+v2sjbupPwLpm4NwDnrUPq8Q5gNcph9A+sjf3nAt8jXw0voQzqr6gKf9S9PAQUG3MnLkQ5nN6N7m3t3H0nB9f6hfTRPNOt95OUvYFnEgujP4dms1quMHRM/oJ6Keg+m4Ohcqv7iuje0hEq8AHRbUI+vAX4TvZzZvDca75JPszo+XJnVw6/O27vQvfR6Li8RNxg9tjo+0evXw28N0eH+rGSv1h+b9rQZnpJQwMHL3cHd9sS+EljdztxA2D22Jyq8NLQOd3XWf3O/BK5v412JjCGePeCulz0J+B9eW3+2lD546hObh+v+6FzfQK6PvfG4v4Uu9fkr9Eu8vf1aOTWDz9J+RjxVOAN0Zs9VnTgLlvLfKwH8/jdTqLr7xR9q/4k+Q/uSVM6p7s7CemGuptrttvvTWnAV9IRfRBzt4Ieafgxpn/cjX4mHmoEm2V3Cx+TEwCyrceJd+j92ptSP4sj+5d0hJpefxB1F2VQZ2ZzL4qr5S7MDvr6G9E9bW6R9BpYFVwL7A98zL3IwL0l8fDw4QxYXi3Tw7vne53VHLLDHqfW6pP+WuA5wI8C+yWfY7Nr6T8JvB2wlDqzt7uQ/BT2KPAfJb+2o78v6Qg1DdrQh5RpvjaQb8zbgfkxvYwd1vjfSkeoebDG5xN3g09DX2df9vQ8eg9h5eA6fyLpyur6xfLzT4Fd0mk1mhp9fhZZJf0L8Uh8Hz6Javtv6XY0qu8h4ovf40L3sXbuvq/Y+gEfQm8yN3mn8O7BfQzlw5SaYuRMoH0PeiPhhuhqnt6h72/eLJyfh/CT2ewyn4E6QPlC4j7kSwKbAevQ7ZYak5N1jCd75eL1Ld7Lx3Q+GNeb4so0H87zhtIbOdY4Ls8T6G8TdlHmTvv6RcT9Is6M6WtsStw73AW8CdwPPAH8OPm3s8tsTdbzlXQ9OxD4Y/OXq20v2zjWnkE3jvL5XX8X2t9P8Xl+bPbnYiugjGsH0CVRHa7va5wzjaEyza8B3rPukO4b6v9n7KQF1vgfAtf/mjzfTXwc6xbZrsmfxdE2rOGDytwB7vAulyvNG/xQ+de/i2bQjdzI73v+Sryr4VDrjt7v2lv9auKaYB7wP8A9iIfftxB37l9nndO1fLztvBTVS+6jUa9ra2q6M+xwaeYkfvpC4IDuznX7Vu4v47cmB9T5L9LdiKd0rY39h53SPa1uk+9I6fwSXf0N6lq6R9v0hrIL+VmbD3b6e3SAV9qY37XW8edrnwGfS9dgWre1dJbdj+j6fD0a3dMO0TV+SSqkQZcGvJOnyWdoGzLNN9e84JQGdNVvDei56ozuFG8F1RctAdyM+Pyom4WTny0A9iVfUU9iB/VW2lP0jleKTW+KzQHCcV1zE3Aq8SazA3Bl4krjv+eTVeifJf7m4lVtAN2yW+yDgFt1fwJ41cx+rG7SybTqXuOzlA7T30u0CdXQOVVEmeZvo+xMP1F8JLt3owfa7rrJ+PW72XizS7gVcHGqwmLeL+80r/khwu2jLwM+IlSFu4nrkn8a3SPd8yuwD7r9Dv+ILty39W7fxF0A7hzs/r2ANWfdL6XY4wMdfv6Ba0LZ+ng58QX0I9PZ1h1tkNdWDfVQDvulGv1c7kh32dKL0H0YB2P32FHAV1MV5gBrA7rCXGB4V3mdcBbwu3QdyKHYoqv2ysT+tGagN1QvpkzzfYBXgl+Q7uh9XtdTh3b7COsfYxqAqXkGcDWV9UnA97Nebu/pvbG4r7gJ6L2hcv+Nfuhwu7bT70Ud2on+XqL9uXOOzT95D3D30Lnj3f6EfZiINzi9B9VLGvStMKWfvvO4nN6D7rW7mnSgB3L8eg9l3dt+krphsjfQc31V1jgjP6scB/wB8Ze8c4j7K/sRz2ebL1+ziN/P8mN6F8rP7vy7XlcoDehtj7yLeEM9f1zsm59GB/r10DljXN8g3hlUq1IVBvOmoLd4dwI2Lt8N5A3Iv+1kTFfxfvr+H+L07v0R9xkY+zvoZjQCN0t3zP8Dcl4XeUmDvhQnmyX8W1hbEf9byvZIAAAAASUVORK5CYII=';

    const EXPORTED_FAVICON_SMALL_DATA_URL = 'data:image/png;base64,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';
    const htmlParts = [];
    htmlParts.push(`<!DOCTYPE html><html><head><meta charset="UTF-8"><title>保存的链接 - ${timestamp}</title><link rel="icon" type="image/png" sizes="32x32" href="${EXPORTED_FAVICON_SMALL_DATA_URL}"><link rel="shortcut icon" href="${EXPORTED_FAVICON_SMALL_DATA_URL}">
      <style>
        body { font-family: Arial, sans-serif; margin: 0; padding: 20px 20px 20px 210px; background: #f5f5f5; }
        .static-header { background: #fff; padding: 20px; border-radius: 8px; margin-bottom: 20px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .sticky-controls { position: sticky; top: 15px; z-index: 1000; background: rgba(255,255,255,0.95); backdrop-filter: blur(8px); padding: 15px; border-radius: 8px; margin-bottom: 20px; box-shadow: 0 2px 8px rgba(0,0,0,0.15); display: flex; align-items: center; flex-wrap: wrap; gap: 15px; }
        .button-group { display: flex; flex-wrap: wrap; gap: 8px; }
        .button { padding: 8px 13px; background: #2196F3; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 14px; }
        .button:hover { background: #1976D2; }
        .search-container { flex-grow: 1; min-width: 200px; }
        .search-input { width: 100%; padding: 8px 12px; border: 1px solid #ddd; border-radius: 4px; font-size: 14px; }
        .search-panel { display: none; position: absolute; top: 100%; left: 12px; right: 12px; margin-top: 8px; padding: 10px; background: #fff; border: 1px solid #cfd8e3; border-radius: 8px; box-shadow: 0 10px 26px rgba(0,0,0,0.18); z-index: 1200; }
        .search-panel.open { display: block; }
        .side-stats { background: #f1f5f9; border: 1px solid #e3e7eb; border-radius: 6px; padding: 8px 10px; font-size: 12px; color: #444; line-height: 1.5; word-break: break-all; }
        .view-controls { position: fixed; left: 20px; top: 20px; width: 150px; z-index: 999; background: #fff; padding: 15px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.15); display: flex; flex-direction: column; gap: 10px; }
        .view-button { padding: 10px 12px; border: 1px solid #ddd; border-radius: 4px; background: white; cursor: pointer; font-size: 13px; text-align: left; }
        .view-button:hover { background: #f5f5f5; }
        .view-button.active { background: #2196F3; color: white; border-color: #2196F3; }
        .side-toggle { margin-top: 6px; padding-top: 12px; border-top: 1px solid #e3e7eb; }
        .side-toggle-button { width: 100%; padding: 10px 12px; border: 1px solid #bbdefb; border-radius: 4px; background: #e3f2fd; color: #0d47a1; cursor: pointer; font-size: 13px; text-align: left; line-height: 1.35; }
        .side-toggle-button.is-off { border-color: #ddd; background: #f5f5f5; color: #666; }
        .side-toggle-status { display: block; margin-top: 4px; font-size: 12px; font-weight: 700; }
        .side-toggle-label { display: block; margin-top: 10px; color: #555; font-size: 12px; font-weight: 700; }
        .side-toggle-input { width: 100%; box-sizing: border-box; margin-top: 5px; padding: 8px 10px; border: 1px solid #ddd; border-radius: 4px; font-size: 13px; outline: none; }
        .side-toggle-input:focus { border-color: #2196F3; box-shadow: 0 0 0 2px rgba(33,150,243,0.12); }
        .side-marker-stats { margin-top: 12px; padding-top: 12px; border-top: 1px solid #e3e7eb; font-size: 13px; }
        .side-marker-stats-total { font-weight: 700; color: #333; margin-bottom: 6px; }
        .side-marker-stats-row { color: #555; line-height: 1.8; }
        .side-dl-count { color: #4CAF50; font-weight: 700; }
        .side-sk-count { color: #F44336; font-weight: 700; }
        .tabs-container { background: #fff; padding: 20px; border-radius: 8px; }
        .tab-entry { padding: 15px; border: 2px solid #e3e7eb; border-radius: 6px; margin-bottom: 8px; display: flex; align-items: flex-start; gap: 12px; transition: background 0.2s, border-color 0.2s, box-shadow 0.2s; }
        .tab-entry:hover { background: #f9f9f9; border-color: #4a90e2; box-shadow: 0 0 0 1px #4a90e2; }
        .tab-entry.selected { background: #FFE0B2; border-color: #FB8C00; box-shadow: 0 0 0 3px rgba(251,140,0,0.55), 0 4px 14px rgba(251,140,0,0.35); }
        .tab-entry.hidden { display: none; }
        .tab-index { min-width: 30px; text-align: right; font-weight: bold; color: #666; font-size: 14px; flex-shrink: 0; }
        .tab-checkbox { margin-top: 4px; cursor: pointer; flex-shrink: 0; }
        .tab-content { flex-grow: 1; min-width: 0; }
        .tab-title { color: #2196F3; text-decoration: none; font-weight: 500; display: block; margin-bottom: 5px; word-break: break-word; background: #E8F5E9; padding: 4px 8px; border-radius: 4px; }
        .tab-title:hover { text-decoration: underline; }
        .tab-url-container { margin-top: 4px; }
        .tab-url { color: #666; font-size: 0.85em; word-break: break-all; max-height: 0; overflow: hidden; transition: max-height 0.3s; background: #FFEBEE; padding: 0 8px; border-radius: 4px; }
        .tab-url.expanded { max-height: 500px; margin-top: 4px; padding: 6px 8px; }
        .tab-url-toggle { color: #2196F3; font-size: 0.85em; cursor: pointer; user-select: none; display: inline-block; background: #FFFFFF; padding: 3px 8px; border-radius: 4px; }
        .tab-url-toggle:hover { text-decoration: underline; }
        .tab-save-time, .link-date { color: #555; font-size: 0.8em; margin-top: 4px; background: #E8F5E9; padding: 3px 8px; border-radius: 4px; display: inline-block; vertical-align: middle; line-height: 1.4; }
        .tab-page-count { color: #5b6ee1; font-size: 16px; margin-top: 4px; font-weight: 600; background: #FFEBEE; padding: 4px 8px; border-radius: 4px; display: inline-block; vertical-align: middle; line-height: 1.4; }
        .open-link-btn-inline { display: inline-block; margin-left: 6px; padding: 1px 8px; background: #2196F3; color: #fff; border: none; border-radius: 3px; cursor: pointer; font-size: 16px; font-weight: 600; vertical-align: baseline; line-height: 1.4; user-select: none; -webkit-user-select: none; transition: background 0.15s; }
        .open-link-btn-inline:hover { background: #1976D2; }
        .open-link-btn-inline:active { background: #0D47A1; }
        /* 手动选择打开个数：按钮 + 小箭头 + 下拉菜单 */
        .open-batch-wrap { display: inline-flex; align-items: stretch; margin-left: 6px; vertical-align: baseline; }
        .open-batch-wrap > .open-link-btn-inline { margin-left: 0; border-radius: 3px 0 0 3px; }
        .open-batch-arrow { display: inline-flex; align-items: center; padding: 0 5px; background: #1976D2; color: #fff; border-radius: 0 3px 3px 0; cursor: pointer; font-size: 10px; line-height: 1.4; user-select: none; -webkit-user-select: none; transition: background 0.15s; }
        .open-batch-arrow:hover { background: #0D47A1; }
        .open-batch-menu { position: absolute; z-index: 30000; display: none; min-width: 112px; padding: 4px 0; background: #fff; border: 1px solid #d0d7de; border-radius: 6px; box-shadow: 0 6px 18px rgba(0,0,0,0.18); font-size: 14px; color: #24292f; }
        .open-batch-menu-item { padding: 6px 12px; cursor: pointer; white-space: nowrap; }
        .open-batch-menu-item:hover { background: #e8f0fe; }
        .open-batch-menu-item.is-current { color: #1976D2; font-weight: 700; }
        .tab-note { color: #333; font-size: 0.85em; background: #FFF3E0; padding: 6px 10px; border-radius: 4px; margin-top: 6px; border-left: 3px solid #FF9800; }
        .visit-info { display: none; gap: 15px; font-size: 0.8em; margin-top: 6px; font-style: italic; color: #333; background: #FFEBEE; padding: 4px 8px; border-radius: 4px; }
        .visit-info.has-content { display: inline-flex; }
        .tab-group { margin-bottom: 20px; }
        .group-header { font-size: 1.1em; font-weight: 500; color: #666; padding: 10px; background: #f5f5f5; border-radius: 4px; cursor: pointer; display: flex; justify-content: space-between; align-items: center; }
        .group-header:hover { background: #eeeeee; }
        .group-header-title { display: flex; align-items: center; gap: 8px; }
        .group-marker-stats { font-size: 0.85em; color: #555; margin-left: 4px; }
        .group-marker-stats .dl-count { color: #4CAF50; font-weight: 600; }
        .group-marker-stats .sk-count { color: #F44336; font-weight: 600; }
        .toggle-icon { transition: transform 0.2s; }
        .collapsed .toggle-icon { transform: rotate(-90deg); }
        .group-content { margin-top: 10px; }
        .group-content.collapsed { max-height: 0; overflow: hidden; margin-top: 0; }
        .views > div { display: none; }
        .views > div.active { display: block; }
        .tab-markers { display: flex; gap: 8px; margin-top: 8px; }
        .marker-checkbox { cursor: pointer; font-size: 13px; display: flex; align-items: center; gap: 4px; padding: 4px 8px; border-radius: 4px; user-select: none; }
        .marker-checkbox:hover { background-color: #f0f0f0; }
        .marker-checkbox input { cursor: pointer; }
        .marker-downloaded { color: #4CAF50; font-weight: 500; background: #FFFFFF; padding: 3px 8px; border-radius: 4px; }
        .marker-skipped { color: #F44336; font-weight: 500; background: #FFFFFF; padding: 3px 8px; border-radius: 4px; }
        /* 点击访问背景色 — 七彩，按访问次数循环（颜色已反序：文字色→背景，背景色→文字） */
        .tab-entry.link-clicked-1 { background: #5E35B1; color: #d1c4e9; border-color: #5E35B1; }
        .tab-entry.link-clicked-1:hover { background: #7e57c2; }
        .tab-entry.link-clicked-2 { background: #1E88E5; color: #bbdefb; border-color: #1E88E5; }
        .tab-entry.link-clicked-2:hover { background: #42a5f5; }
        .tab-entry.link-clicked-3 { background: #00ACC1; color: #b2ebf2; border-color: #00ACC1; }
        .tab-entry.link-clicked-3:hover { background: #26c6da; }
        .tab-entry.link-clicked-4 { background: #C2185B; color: #F8BBD0; border-color: #C2185B; }
        .tab-entry.link-clicked-4:hover { background: #D81B60; }
        .tab-entry.link-clicked-5 { background: #F9A825; color: #fff9c4; border-color: #F9A825; }
        .tab-entry.link-clicked-5:hover { background: #fdd835; }
        .tab-entry.link-clicked-6 { background: #FB8C00; color: #ffe0b2; border-color: #FB8C00; }
        .tab-entry.link-clicked-6:hover { background: #ffa726; }
        .tab-entry.link-clicked-7 { background: #5D4037; color: #d7ccc8; border-color: #5D4037; }
        .tab-entry.link-clicked-7:hover { background: #795548; }
        .tab-entry.marker-downloaded-active { background: #a5d6a7; border-color: #388E3C; color: inherit; }
        .tab-entry.marker-downloaded-active:hover { background: #81c784; }
        .tab-entry.marker-skipped-active { background: #ef9a9a; border-color: #c62828; color: inherit; }
        .tab-entry.marker-skipped-active:hover { background: #e57373; }
        /* 勾选标记颜色覆盖点击颜色 */
        .tab-entry.marker-downloaded-active[class*="link-clicked"] { background: #a5d6a7 !important; border-color: #388E3C !important; color: inherit !important; }
        .tab-entry.marker-skipped-active[class*="link-clicked"] { background: #ef9a9a !important; border-color: #c62828 !important; color: inherit !important; }
        .visit-info.visited-count-1 { color: #311B92 !important; }
        .visit-info.visited-count-2 { color: #0D47A1 !important; }
        .visit-info.visited-count-3 { color: #006064 !important; }
        .visit-info.visited-count-4 { color: #880E4F !important; }
        .visit-info.visited-count-5 { color: #F57F17 !important; }
        .visit-info.visited-count-6 { color: #E65100 !important; }
        .visit-info.visited-count-7 { color: #5D4037 !important; }
        .empty-state { text-align: center; padding: 40px; color: #666; }
        
        /* Snapshot styles in Exported HTML */
        .tab-snapshot { width: 120px; height: 75px; border-radius: 4px; overflow: hidden; background: #fff; border: 1px solid #ddd; flex-shrink: 0; cursor: pointer; position: relative; display: flex; align-items: center; justify-content: center; }
        .tab-snapshot img { width: 100%; height: 100%; object-fit: contain; object-position: center; display: block; }
        .tab-snapshot .snapshot-marker { position: absolute; width: 8px; height: 8px; background: #ff4444; border-radius: 50%; transform: translate(-50%, -50%); border: 1px solid white; box-shadow: 0 0 3px rgba(0,0,0,0.5); pointer-events: none; }
        .tab-snapshot::before { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, #f5f5f5 0%, #ececec 50%, #f5f5f5 100%); background-size: 200% 100%; animation: snapshotLoading 1.2s ease-in-out infinite; }
        .tab-snapshot.has-image::before { display: none; }
        .export-thumb-grid { display: grid; grid-template-columns: repeat(var(--thumb-cols, 2), minmax(0, 1fr)); gap: 22px; align-items: start; }
        .export-thumb-entry { position: relative; display: flex; flex-direction: column; gap: 0; padding: 0; overflow: hidden; border-radius: 8px; background: #fff; border: 1px solid #e3e7eb; margin-bottom: 0; align-items: stretch; }
        .export-thumb-entry:hover { background: #fff; border-color: #b9d7ff; box-shadow: 0 0 0 1px #b9d7ff; }
        .export-thumb-entry.selected { background: #FFE0B2; border-color: #FB8C00; box-shadow: 0 0 0 3px rgba(251,140,0,0.55), 0 4px 14px rgba(251,140,0,0.35); }
        .export-thumb-checkbox { position: absolute; top: 10px; left: 10px; z-index: 4; margin: 0; }
        .export-thumb-index { position: absolute; top: 8px; right: 8px; z-index: 4; padding: 3px 8px; border-radius: 999px; background: rgba(0,0,0,0.68); color: #fff; font-size: 12px; font-weight: bold; }
        .export-thumb-snapshot { width: 100%; aspect-ratio: 16 / 9; height: auto; border: 0; border-bottom: 1px solid #e3e7eb; border-radius: 0; background: #eef2f7; }
        .export-thumb-snapshot img { width: 100%; height: 100%; object-fit: contain; object-position: center; display: block; }
        .export-thumb-empty { display: flex; align-items: center; justify-content: center; color: #789; font-size: 13px; }
        .export-thumb-detail { padding: 12px 14px 14px; min-width: 0; }
        .export-thumb-url { margin-bottom: 6px; font-size: 14px; line-height: 1.4; display: block; overflow-wrap: anywhere; }
        .export-thumb-meta { display: flex; flex-wrap: wrap; gap: 6px 10px; margin-top: 6px; color: #777; font-size: 12px; align-items: center; }
        .thumb-save-time { background: #E8F5E9; padding: 3px 8px; border-radius: 4px; color: #555; }
        .thumb-page-count { color: #5b6ee1; font-weight: 600; background: #FFEBEE; padding: 3px 8px; border-radius: 4px; font-size: 16px; }
        .export-thumb-tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
        .export-thumb-tags span { display: inline-flex; align-items: center; max-width: 100%; padding: 2px 7px; border-radius: 999px; font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
        .export-thumb-entry .tab-markers { margin-top: 8px; }
        body.tags-hidden .tab-tags,
        body.tags-hidden .export-thumb-tags { display: none !important; }
        #tagsToggleBtn.tags-hidden { background: #9E9E9E !important; box-shadow: 0 0 0 2px #BDBDBD; }
        @media (max-width: 900px) {
          .export-thumb-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        /* 缩略图模式：默认隐藏缩略图，显示列表 */
        .thumb-content { display: none; }
        .list-content { display: block; }
        /* 开启缩略图模式 */
        body.thumb-mode .thumb-content { display: block; }
        body.thumb-mode .list-content { display: none; }
        body.thumb-mode .export-thumb-grid { display: grid; }
        #thumbModeToggleBtn.thumb-active { background: #7B1FA2 !important; box-shadow: 0 0 0 2px #CE93D8; }
        #thumbColSelect { padding: 5px 8px; border-radius: 4px; border: 1px solid #CE93D8; background: #7B1FA2; color: #fff; font-size: 13px; cursor: pointer; outline: none; vertical-align: middle; }
        #thumbColSelect option { background: #4A148C; color: #fff; }
        @keyframes snapshotLoading { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
        
        /* === 高级大图预览弹窗 (复刻manager showPreviewModalV2) === */
        .exp-preview-modal { display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.8); z-index: 20000; cursor: zoom-out; overflow: hidden; }
        .exp-preview-modal.show { display: flex; align-items: stretch; justify-content: center; }
        .exp-preview-scroll-layer { width: 100%; height: 100vh; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; padding: 24px 0 28px; box-sizing: border-box; }
        .exp-preview-shell { position: relative; width: min(96vw, 1700px); max-width: min(96vw, 1700px); max-height: none; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; cursor: default; }
        .exp-preview-media-section { min-height: calc(100vh - 80px); display: flex; align-items: flex-start; position: relative; }
        .exp-preview-image-frame { display: block; min-height: 0; max-height: none; border-radius: 10px; overflow: visible; background: rgba(15,23,42,0.72); line-height: 0; box-shadow: 0 18px 40px rgba(0,0,0,0.28); width: 100%; position: relative; }
        .exp-preview-image-frame img { display: block; width: 100%; max-width: 100%; height: auto; max-height: none; border-radius: 10px; }
        .exp-preview-image-frame .snapshot-marker { position: absolute; width: 14px; height: 14px; background: #ff4444; border-radius: 50%; transform: translate(-50%,-50%); pointer-events: none; box-shadow: 0 0 8px rgba(0,0,0,0.8); border: 2px solid white; z-index: 100; }
        .exp-preview-nav-overlay { position: absolute; top: 0; bottom: 0; width: var(--exp-preview-nav-zone-width, 56px); opacity: 0; pointer-events: none; transition: opacity 0.18s ease; z-index: 2; }
        .exp-preview-nav-overlay-left { left: 0; background: linear-gradient(90deg, rgba(15,23,42,0.42) 0%, rgba(15,23,42,0.18) 62%, rgba(15,23,42,0) 100%); }
        .exp-preview-nav-overlay-right { right: 0; background: linear-gradient(270deg, rgba(15,23,42,0.42) 0%, rgba(15,23,42,0.18) 62%, rgba(15,23,42,0) 100%); }
        .exp-preview-nav-overlay.is-active { opacity: 1; }
        .exp-preview-nav-overlay.is-disabled { display: none; }
        .exp-preview-detail-section { margin-top: 28px; padding-top: 4px; background: #f5f7fa; border-radius: 12px; padding: 16px; }
      </style></head><body>
      <div class="sticky-controls">
        <div class="button-group">
          <button class="button" onclick="window.openTabsBySelector('.tab-entry')">打开全部</button>
          <button class="button" onclick="window.openTabsBySelector('.views > .active .tab-entry:not(.hidden)')">打开过滤后的</button>
          <button class="button" id="openSelectedButton" onclick="window.openTabsBySelector('.tab-checkbox:checked')" disabled>打开选中</button>
          <button class="button" style="background:#FF9800" onclick="window.toggleAllUrls()">一键展开来源</button>
          <button class="button" style="background:#673AB7" onclick="window.toggleAllGroups()">折叠/展开分组</button>
          <button class="button" style="background:#00BCD4" id="sortOrderBtn" onclick="window.toggleSortOrder()">排序: 新→旧</button>
          <button class="button" style="background:#3F51B5" id="pageSortOrderBtn" onclick="window.togglePageSortOrder()">页数排序: 少→多</button>
          <button class="button" style="background:#9C27B0" onclick="window.clearMarkers()">清除下载标记</button>
          <button class="button" style="background:#F44336" onclick="window.clearVisitHistory()">清除访问历史</button>
          <button class="button" style="background:#795548" id="tagsToggleBtn" onclick="window.toggleTagsVisibility()">标签显示</button>
          <button class="button" style="background:#9C27B0" id="thumbModeToggleBtn" onclick="window.toggleThumbMode()">🖼 缩略图关</button>
          <select id="thumbColSelect" onchange="window.setThumbCols(this.value)">
            <option value="1">1列</option>
            <option value="2" selected>2列</option>
            <option value="3">3列</option>
            <option value="4">4列</option>
            <option value="5">5列</option>
            <option value="6">6列</option>
            <option value="7">7列</option>
            <option value="8">8列</option>
          </select>
          <button class="button" style="background:#455A64" id="searchToggleBtn" onclick="window.toggleSearchPanel()">🔍 搜索</button>
        </div>
        <div class="search-panel" id="searchPanel">
          <div class="search-container" style="position: relative; display: flex; align-items: center;">
            <input type="text" class="search-input" placeholder="搜索..." oninput="window.searchTabs(this.value)" onkeydown="if(event.key==='Escape'){window.toggleSearchPanel(false);}" style="padding-right: 110px; width: 100%;">
            <div style="position: absolute; right: 15px; display: flex; align-items: center; gap: 10px;">
              <span id="clearSearchBtn" title="清空搜索" onclick="window.searchTabs('')" style="cursor: pointer; color: #666; font-size: 18px; user-select: none; display: none; margin-top: -2px;">✕</span>
              <span id="searchResultCount" style="font-size: 13px; font-weight: bold; color: #2196F3; display: none; white-space: nowrap;"></span>
            </div>
          </div>
        </div>
      </div>
      <div class="view-controls">
        <div class="side-stats"><div><strong>总链接数:</strong> ${tabCount}</div><div><strong>保存时间:</strong> ${timestamp}</div></div>
        <button class="view-button" data-view="recent">最新</button>
        <button class="view-button" data-view="bySaveTime">按保存时间分组</button>
        <button class="view-button" data-view="byCustomGroup">按自定义分组</button>
        <button class="view-button" data-view="byTabGroup">按标签组</button>
        <button class="view-button" data-view="byRulesUnvisited">未访问(聚合)</button>
        <button class="view-button" data-view="byRulesUnvisitedInGroup">未访问(组内)</button>
        <button class="view-button" data-view="grouped">按域名分组</button>
        <button class="view-button" data-view="byDownloaded" style="border-left: 4px solid #4CAF50;">✓ 已下载</button>
        <button class="view-button" data-view="byNotDownloaded" style="border-left: 4px solid #F44336;">✗ 未下载</button>
        <button class="view-button active" data-view="byUnchecked" style="border-left: 4px solid #9E9E9E;">⚪ 未勾选</button>
        <div class="side-toggle">
          <button type="button" class="side-toggle-button" id="utagsLinkToggleBtn" onclick="window.toggleUtagsLinking()">
            HTML联动UT标签
            <span class="side-toggle-status" id="utagsLinkToggleStatus">关闭</span>
          </button>
          <label class="side-toggle-label" for="utagsLinkTagInput">联动标签</label>
          <input class="side-toggle-input" id="utagsLinkTagInput" type="text" value="E脚本下载" placeholder="例如: 已下载" oninput="window.updateUtagsLinkTag(this.value)">
        </div>
        <div class="side-marker-stats" id="sideMarkerStats">
          <div class="side-marker-stats-total">共<span id="sideTotalCount">${tabCount}</span>个链接</div>
          <div class="side-marker-stats-row">已点击「<span id="sideClickedCount">00</span>」</div>
          <div class="side-marker-stats-row">剩余数「<span id="sideRemainingCount">00</span>」</div>
          <div class="side-marker-stats-row">已下载「<span class="side-dl-count" id="sideDlCount">00</span>」</div>
          <div class="side-marker-stats-row">未下载「<span class="side-sk-count" id="sideSkCount">00</span>」</div>
        </div>
      </div>
      <div class="views">
        <div class="tabs-container" id="recent">
          <div class="list-content">${links.map((link, i) => generateTabEntry(link, i + 1, true)).join('')}</div>
          <div class="thumb-content"><div class="export-thumb-grid">${links.map((link, i) => generateThumbnailEntry(link, i + 1)).join('')}</div></div>
        </div>
        <div class="tabs-container" id="bySaveTime">${bySaveTimeHTML}</div>
        <div class="tabs-container" id="byCustomGroup">${customGroupsHTML}</div>
        <div class="tabs-container" id="byTabGroup">
          <div class="tab-group">
            <div class="group-header" onclick="window.toggleGroup(this)">
              <span class="group-header-title">所有链接 【共有${links.length}个链接】</span>
              <span class="toggle-icon">▾</span>
            </div>
            <div class="group-content"><div class="list-content">${links.map((link, i) => generateTabEntry(link, i + 1)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">${links.map((link, i) => generateThumbnailEntry(link, i + 1)).join('')}</div></div></div>
          </div>
        </div>
        <div class="tabs-container" id="byRulesUnvisited"></div>
        <div class="tabs-container" id="byRulesUnvisitedInGroup"></div>
        <div class="tabs-container" id="grouped">
          ${Object.entries(groupedLinksByDomain).map(([domain, dLinks]) => {
            // 组内按保存时间排序（新→旧）
            const sortedLinks = dLinks.sort((a, b) => {
              const dateA = a.date || '';
              const dateB = b.date || '';
              return dateB.localeCompare(dateA);
            });
            return `
            <div class="tab-group">
              <div class="group-header" onclick="window.toggleGroup(this)">
                <span class="group-header-title">${domain} 【当前域名共有${dLinks.length}个链接】</span>
                <span class="toggle-icon">▾</span>
              </div>
              <div class="group-content"><div class="list-content">${sortedLinks.map((link, i) => generateTabEntry(link, i + 1)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">${sortedLinks.map((link, i) => generateThumbnailEntry(link, i + 1)).join('')}</div></div></div>
            </div>`;
          }).join('')}
        </div>
        <div class="tabs-container" id="byDownloaded"></div>
        <div class="tabs-container" id="byNotDownloaded"></div>
        <div class="tabs-container active" id="byUnchecked"></div>
      </div>
      
      <!-- 高级大图预览弹窗（复刻manager showPreviewModalV2）-->
      <div id="previewModal" class="exp-preview-modal"></div>

      <script>
        const MARKERS_STORAGE_KEY = 'tabSaverMarkers';
        const UTAGS_LINKING_STORAGE_KEY = 'tabSaverUtagsLinkingEnabled';
        const UTAGS_LINK_TAG_STORAGE_KEY = 'tabSaverUtagsLinkTag';
        const ALL_TABS_DATA = ${ALL_TABS_JSON};
        const ALL_SNAPSHOTS_DATA = `);

    // 分块写入快照 JSON，避免单个字符串超出 V8 长度限制
    if (includeSnapshots) {
      const snapshotEntries = Object.entries(snapshots);
      htmlParts.push('{');
      snapshotEntries.forEach(([id, data], index) => {
        if (index > 0) htmlParts.push(',');
        htmlParts.push(JSON.stringify(id), ':', JSON.stringify(data));
      });
      htmlParts.push('}');
    } else {
      htmlParts.push('{}');
    }

    htmlParts.push(`;
        const ALL_GROUPS_DATA = ${ALL_GROUPS_JSON};
        // 根据当前页面的链接列表 + 文件路径生成唯一 key, 不同导出的 HTML 互不干扰
        const _urlHash = ((urls, seed) => {
          const sorted = urls.map(l => l.url || '').sort().join('|') + '|' + seed;
          let h = 5381;
          for (let i = 0; i < sorted.length; i++) h = ((h << 5) + h + sorted.charCodeAt(i)) | 0;
          return Math.abs(h).toString(36);
        })(ALL_TABS_DATA, location.pathname);
        const STORAGE_KEY = 'tabSaverVisitedLinks_' + _urlHash;
        let currentSortOrder = 'desc'; // 'desc' = 新→旧(默认), 'asc' = 旧→新
        let currentPageSortOrder = 'asc'; // 'off' = 关闭, 'asc' = 少→多(默认), 'desc' = 多→少
        let isThumbMode = false;

        const DEFAULT_DOWNLOADED_UTAG = 'E脚本下载';
        let utagsLinkingEnabled = localStorage.getItem(UTAGS_LINKING_STORAGE_KEY) === '1';

        function getDownloadedUtag() {
          const input = document.getElementById('utagsLinkTagInput');
          return String(input?.value || localStorage.getItem(UTAGS_LINK_TAG_STORAGE_KEY) || DEFAULT_DOWNLOADED_UTAG).trim() || DEFAULT_DOWNLOADED_UTAG;
        }

        function updateUtagsLinkToggleUI() {
          const btn = document.getElementById('utagsLinkToggleBtn');
          const status = document.getElementById('utagsLinkToggleStatus');
          const input = document.getElementById('utagsLinkTagInput');
          if (btn) {
            btn.classList.toggle('is-off', !utagsLinkingEnabled);
            btn.title = utagsLinkingEnabled ? '已下载/未下载会自动联动 UTags 标签' : '只修改 HTML 下载标记，不联动 UTags 标签';
          }
          if (status) status.textContent = utagsLinkingEnabled ? '开启' : '关闭';
          if (input) input.value = getDownloadedUtag();
        }

        window.toggleUtagsLinking = () => {
          utagsLinkingEnabled = !utagsLinkingEnabled;
          localStorage.setItem(UTAGS_LINKING_STORAGE_KEY, utagsLinkingEnabled ? '1' : '0');
          updateUtagsLinkToggleUI();
        };

        window.updateUtagsLinkTag = (value) => {
          const tag = String(value || '').trim();
          if (tag) {
            localStorage.setItem(UTAGS_LINK_TAG_STORAGE_KEY, tag);
          } else {
            localStorage.removeItem(UTAGS_LINK_TAG_STORAGE_KEY);
          }
        };

        window.toggleThumbMode = () => {
          isThumbMode = !isThumbMode;
          document.body.classList.toggle('thumb-mode', isThumbMode);
          localStorage.setItem('exportThumbMode', isThumbMode ? '1' : '0');
          const btn = document.getElementById('thumbModeToggleBtn');
          if (btn) {
            btn.classList.toggle('thumb-active', isThumbMode);
            btn.textContent = isThumbMode ? '🖼 缩略图开' : '🖼 缩略图关';
          }
          if (isThumbMode) window.hydrateSnapshots();
        };

        window.toggleTagsVisibility = () => {
          const isHidden = document.body.classList.toggle('tags-hidden');
          localStorage.setItem('exportTagsHidden', isHidden ? '1' : '0');
          const btn = document.getElementById('tagsToggleBtn');
          if (btn) {
            btn.classList.toggle('tags-hidden', isHidden);
            btn.textContent = isHidden ? '标签隐藏' : '标签显示';
          }
        };

        const initTagsVisibility = () => {
          const isHidden = localStorage.getItem('exportTagsHidden') === '1';
          if (isHidden) {
            document.body.classList.add('tags-hidden');
            const btn = document.getElementById('tagsToggleBtn');
            if (btn) {
              btn.classList.add('tags-hidden');
              btn.textContent = '标签隐藏';
            }
          }
        };

        window.setThumbCols = (val) => {
          const cols = parseInt(val) || 4;
          document.documentElement.style.setProperty('--thumb-cols', cols);
          localStorage.setItem('exportThumbCols', cols);
        };

        const savedCols = parseInt(localStorage.getItem('exportThumbCols')) || 2;
        document.documentElement.style.setProperty('--thumb-cols', savedCols);

        const getVisitedLinks = () => JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
        const getMarkers = () => JSON.parse(localStorage.getItem(MARKERS_STORAGE_KEY) || '{}');
        const getMarkerKey = (entryOrLink) => {
          if (!entryOrLink) return '';
          const id = entryOrLink.dataset ? entryOrLink.dataset.id : entryOrLink.id;
          if (id !== undefined && id !== null && String(id)) return String(id);
          const url = entryOrLink.dataset ? entryOrLink.dataset.url : entryOrLink.url;
          return String(url || '');
        };
        const getPageCountValue = (link) => {
          const value = Number(link && link.pageCount);
          return Number.isInteger(value) && value > 0 ? value : 0;
        };
        const splitUtagsText = (value) => String(value || '').split(',').map(t => t.trim()).filter(Boolean);
        const findUtagsCaptainButton = (entry) => {
          if (!entry) return null;
          const localButton = entry.querySelector('button[data-utags_key][data-utags_tags], .utags_captain_tag[data-utags_key], .utags_captain_tag2[data-utags_key]');
          if (localButton) return localButton;
          const url = entry.dataset.url;
          if (!url) return null;
          return Array.from(document.querySelectorAll('button[data-utags_key][data-utags_tags], .utags_captain_tag[data-utags_key], .utags_captain_tag2[data-utags_key]'))
            .find(button => button.dataset.utags_key === url || button.closest('.tab-entry')?.dataset.url === url) || null;
        };
        const clickUtagsPromptOk = (attempt = 0) => {
          const prompt = document.querySelector('.utags_prompt');
          const okButton = prompt?.querySelector('.utags_primary');
          if (okButton) {
            okButton.click();
            return;
          }
          if (attempt < 40) setTimeout(() => clickUtagsPromptOk(attempt + 1), 50);
        };
        const setDownloadedUtag = (entry, enabled, tagName, attempt = 0) => {
          if (!utagsLinkingEnabled) return;
          const downloadedTag = String(tagName || getDownloadedUtag()).trim();
          if (!downloadedTag) return;
          const button = findUtagsCaptainButton(entry);
          if (!button) {
            if (attempt < 40) setTimeout(() => setDownloadedUtag(entry, enabled, downloadedTag, attempt + 1), 50);
            return;
          }
          const tags = splitUtagsText(button.dataset.utags_tags);
          const hasTag = tags.includes(downloadedTag);
          if (enabled && hasTag) return;
          if (!enabled && !hasTag) return;
          button.dataset.utags_tags = enabled
            ? [...tags, downloadedTag].join(', ')
            : tags.filter(tag => tag !== downloadedTag).join(', ');

          // UTags popup 会搅乱滚动位置, 先保存
          const scrollX = window.scrollX, scrollY = window.scrollY;
          button.click();
          clickUtagsPromptOk();
          setTimeout(() => { window.scrollTo(scrollX, scrollY); }, 100);
        };

        window.recordVisit = (el) => {
          const url = el.dataset.url;
          const visited = getVisitedLinks();
          const data = visited[url] || { count: 0 };
          data.count++;
          data.lastVisited = new Date().toISOString();
          visited[url] = data;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(visited));
          document.querySelectorAll('.tab-entry').forEach(entry => {
            if (entry.dataset.url === url) {
              updateVisitInfo(entry, data);
            }
          });
          updateSideMarkerStats();
        };

        const updateVisitInfo = (el, data) => {
          const timeEl = el.querySelector('.visit-time');
          const countEl = el.querySelector('.visit-count');
          const info = el.querySelector('.visit-info');
          if (data && data.count > 0) {
            if (timeEl) timeEl.textContent = '上次访问: ' + new Date(data.lastVisited).toLocaleString();
            if (countEl) countEl.textContent = '访问 ' + data.count + ' 次';
            if (info) info.classList.add('has-content');
            const colorIdx = (((data.count - 1) % 7) + 1);
            if (info) {
              for (let i = 1; i <= 7; i++) info.classList.remove('visited-count-' + i);
              info.classList.add('visited-count-' + colorIdx);
            }
            // 背景色跟访问次数同步
            for (let i = 1; i <= 7; i++) el.classList.remove('link-clicked-' + i);
            el.classList.add('link-clicked-' + colorIdx);
          } else {
            if (timeEl) timeEl.textContent = '';
            if (countEl) countEl.textContent = '';
            if (info) {
              info.classList.remove('has-content');
              for (let i = 1; i <= 7; i++) info.classList.remove('visited-count-' + i);
            }
            for (let i = 1; i <= 7; i++) el.classList.remove('link-clicked-' + i);
          }
        };

        window.handleLinkClick = (e) => { if (e.button <= 1) window.recordVisit(e.currentTarget.closest('.tab-entry')); };

        window.saveMarker = (cb, type) => {
          const tabEntry = cb.closest('.tab-entry');
          const markerKey = getMarkerKey(tabEntry);
          const markers = getMarkers();
          if (!markerKey) return;
          if (!markers[markerKey]) markers[markerKey] = {};

          if (cb.checked) {
            const otherType = type === 'downloaded' ? 'skipped' : 'downloaded';
            markers[markerKey][otherType] = false;
          }

          const linkedUtag = getDownloadedUtag();
          const previousLinkedUtag = markers[markerKey].utagsLinkedTag || linkedUtag;
          markers[markerKey][type] = cb.checked;
          if (type === 'downloaded') {
            if (cb.checked) {
              markers[markerKey].utagsLinkedTag = linkedUtag;
              setDownloadedUtag(tabEntry, true, linkedUtag);
            } else {
              delete markers[markerKey].utagsLinkedTag;
              setDownloadedUtag(tabEntry, false, previousLinkedUtag);
            }
          } else if (type === 'skipped' && cb.checked) {
            delete markers[markerKey].utagsLinkedTag;
            setDownloadedUtag(tabEntry, false, previousLinkedUtag);
          }
          localStorage.setItem(MARKERS_STORAGE_KEY, JSON.stringify(markers));

          // 只同步当前条目本身，以及它对应的详情卡片
          document.querySelectorAll('.tab-entry').forEach(entry => {
            if (getMarkerKey(entry) !== markerKey) return;
            const dlCb = entry.querySelector('.marker-downloaded-cb');
            const skCb = entry.querySelector('.marker-skipped-cb');
            if (dlCb) dlCb.checked = !!markers[markerKey].downloaded;
            if (skCb) skCb.checked = !!markers[markerKey].skipped;
            entry.classList.toggle('marker-downloaded-active', !!markers[markerKey].downloaded);
            entry.classList.toggle('marker-skipped-active', !!markers[markerKey].skipped);
          });
          updateGroupMarkerStats();
          updateSideMarkerStats();
        };

        window.clearMarkers = () => {
          if (confirm('确定要清除所有下载标记吗？')) {
            localStorage.removeItem(MARKERS_STORAGE_KEY);
            document.querySelectorAll('.marker-downloaded-cb, .marker-skipped-cb').forEach(c => c.checked = false);
            document.querySelectorAll('.tab-entry').forEach(e => {
              e.classList.remove('marker-downloaded-active', 'marker-skipped-active');
            });
            updateGroupMarkerStats();
            updateSideMarkerStats();
          }
        };

        function updateSideMarkerStats() {
          const sideStats = document.getElementById('sideMarkerStats');
          if (!sideStats) return;
          const markers = getMarkers();
          const visited = getVisitedLinks();
          const total = ALL_TABS_DATA.length;
          let dl = 0, sk = 0;
          ALL_TABS_DATA.forEach(t => {
            const markerKey = getMarkerKey(t);
            if (markerKey && markers[markerKey]) {
              if (markers[markerKey].downloaded) dl++;
              if (markers[markerKey].skipped) sk++;
            }
          });
          const clicked = Object.keys(visited).filter(url => url && visited[url] && visited[url].count > 0 && ALL_TABS_DATA.some(t => t.url === url)).length;
          const remaining = total - clicked;
          const totalEl = document.getElementById('sideTotalCount');
          const clickedEl = document.getElementById('sideClickedCount');
          const remainingEl = document.getElementById('sideRemainingCount');
          const dlEl = document.getElementById('sideDlCount');
          const skEl = document.getElementById('sideSkCount');
          if (totalEl) totalEl.textContent = total;
          if (clickedEl) clickedEl.textContent = String(clicked).padStart(2, '0');
          if (remainingEl) remainingEl.textContent = String(Math.max(0, remaining)).padStart(2, '0');
          if (dlEl) dlEl.textContent = String(dl).padStart(2, '0');
          if (skEl) skEl.textContent = String(sk).padStart(2, '0');
        }

        function updateGroupMarkerStats() {
          document.querySelectorAll('.tab-group').forEach(group => {
            const header = group.querySelector('.group-header');
            if (!header) return;
            const entries = group.querySelectorAll('.tab-entry');
            const downloadedIds = new Set();
            const skippedIds = new Set();
            entries.forEach(entry => {
              const id = entry.dataset.id;
              if (!id) return;
              if (entry.classList.contains('marker-downloaded-active')) downloadedIds.add(id);
              if (entry.classList.contains('marker-skipped-active')) skippedIds.add(id);
            });
            const titleSpan = header.querySelector('.group-header-title');
            if (!titleSpan) return;
            let stats = titleSpan.querySelector('.group-marker-stats');
            if (!stats) {
              stats = document.createElement('span');
              stats.className = 'group-marker-stats';
              titleSpan.appendChild(stats);
            }
            const dl = String(downloadedIds.size).padStart(2, '0');
            const sk = String(skippedIds.size).padStart(2, '0');
            stats.innerHTML = ' 勾选 已下载「<span class="dl-count">' + dl + '</span>」未下载「<span class="sk-count">' + sk + '</span>」';
          });
        }

        window.clearVisitHistory = () => {
          if (confirm('确定要清除访问历史吗？')) {
            localStorage.removeItem(STORAGE_KEY);
            document.querySelectorAll('.visit-time, .visit-count').forEach(e => e.textContent = '');
            document.querySelectorAll('.visit-info').forEach(info => {
              info.classList.remove('has-content');
              for (let i = 1; i <= 7; i++) info.classList.remove('visited-count-' + i);
            });
            document.querySelectorAll('.tab-entry').forEach(entry => {
              for (let i = 1; i <= 7; i++) entry.classList.remove('link-clicked-' + i);
            });
            updateSideMarkerStats();
          }
        };

        window.toggleUrl = (el) => {
          const url = el.nextElementSibling;
          const expanding = url.classList.contains('collapsed');
          url.classList.toggle('collapsed', !expanding);
          url.classList.toggle('expanded', expanding);
          el.textContent = expanding ? '▼ 隐藏来源' : '▶ 显示来源';
        };

        window.toggleGroup = (el) => { 
          el.classList.toggle('collapsed'); 
          el.nextElementSibling.classList.toggle('collapsed'); 
        };

        // 同一个链接会同时存在于列表视图和缩略图视图中（DOM 里是同 id 的两份副本）。
        // 点击某一份勾选框后，必须把同 id 的其它副本同步成同样的状态，
        // 否则取消勾选时另一份副本仍是勾选状态，导致“取消勾选”被立刻还原。
        window.updateSelectionState = (sourceCheckbox) => {
          if (sourceCheckbox) {
            const sourceEntry = sourceCheckbox.closest('.tab-entry');
            const sourceId = sourceEntry && sourceEntry.dataset.id;
            if (sourceId) {
              document.querySelectorAll('.tab-entry').forEach(entry => {
                if (entry.dataset.id !== sourceId) return;
                const twin = entry.querySelector('.tab-checkbox');
                if (twin) twin.checked = sourceCheckbox.checked;
              });
            }
          }
          const checkedIds = new Set();
          document.querySelectorAll('.tab-checkbox:checked').forEach(cb => {
            const entry = cb.closest('.tab-entry');
            if (entry && entry.dataset.id) checkedIds.add(entry.dataset.id);
          });
          document.querySelectorAll('.tab-entry').forEach(entry => {
            const isSelected = entry.dataset.id ? checkedIds.has(entry.dataset.id) : false;
            const cb = entry.querySelector('.tab-checkbox');
            if (cb) cb.checked = isSelected;
            entry.classList.toggle('selected', isSelected);
          });
          const btn = document.getElementById('openSelectedButton');
          btn.disabled = checkedIds.size === 0;
          btn.textContent = checkedIds.size > 0 ? \`打开选中 (\${checkedIds.size})\` : '打开选中';
        };

        // Shift+点击 连续多选：锚点记录上一次点选的条目，按 id 在当前视图内定位
        let _selectAnchor = null;

        // 列表视图与缩略图视图在 DOM 里各存一份同 id 副本，只取当前真正显示出来的那一份
        function getSelectableEntries(viewEl) {
          return Array.from(viewEl.querySelectorAll('.tab-entry')).filter(e => e.offsetParent !== null);
        }

        // 从锚点到当前条目整段按同一状态勾选；成功返回 true
        function applyRangeSelection(entry, view, wantChecked, sourceCheckbox) {
          if (!_selectAnchor || _selectAnchor.viewId !== view.id) return false;
          const entries = getSelectableEntries(view);
          const anchorEntry = entries.find(e => e.dataset.id === _selectAnchor.id);
          if (!anchorEntry) return false;

          // 按 DOM 顺序决定起点/终点，不依赖数组下标
          const anchorFirst = anchorEntry === entry ||
            !!(anchorEntry.compareDocumentPosition(entry) & Node.DOCUMENT_POSITION_FOLLOWING);
          const startEntry = anchorFirst ? anchorEntry : entry;
          const endEntry = anchorFirst ? entry : anchorEntry;

          let inRange = false;
          for (let i = 0; i < entries.length; i++) {
            if (entries[i] === startEntry) inRange = true;
            if (inRange) {
              const cb = entries[i].querySelector('.tab-checkbox');
              if (cb) cb.checked = wantChecked;
            }
            if (entries[i] === endEntry) break;
          }

          // 兜底：被点的那张必须落为目标状态，任何情况下都不能漏
          const targetCb = entry.querySelector('.tab-checkbox');
          if (targetCb) targetCb.checked = wantChecked;
          window.updateSelectionState(sourceCheckbox || targetCb);
          return true;
        }

        window.toggleTabSelection = (checkbox, ev) => {
          const entry = checkbox.closest('.tab-entry');
          const view = entry ? entry.closest('.views > div') : null;

          // Shift 勾选：锚点到当前整段同步；锚点保持不变，可连续扩选
          if (ev && ev.shiftKey && entry && view && applyRangeSelection(entry, view, checkbox.checked, checkbox)) {
            return;
          }

          window.updateSelectionState(checkbox);
          if (entry && view) {
            _selectAnchor = { viewId: view.id, id: entry.dataset.id };
          }
        };

        // 卡片上的链接、按钮、勾选框、快照、打开条数控件等保持原样，不参与整卡点选
        // 判定复用 window.isCardActionTarget（见下方「点击卡片空白处 = 勾选」）
        function isEntryActionTarget(target, entry) {
          if (typeof window.isCardActionTarget === 'function') return window.isCardActionTarget(target, entry);
          return !!target.closest('input, a, button, select, textarea, label');
        }

        // 按住 Shift 点卡片空白处时，阻止浏览器把 Shift 点击当成「扩展文字选区」
        document.addEventListener('mousedown', (e) => {
          if (!e.shiftKey) return;
          const entry = e.target.closest('.tab-entry');
          if (!entry || isEntryActionTarget(e.target, entry)) return;
          e.preventDefault();
        }, true);

        // Shift+点击整张卡片 = 从锚点整段选中
        document.addEventListener('click', (e) => {
          if (!e.shiftKey || e.button !== 0) return;
          const entry = e.target.closest('.tab-entry');
          if (!entry || isEntryActionTarget(e.target, entry)) return;
          const view = entry.closest('.views > div');
          const cb = entry.querySelector('.tab-checkbox');
          if (!view || !cb) return;
          e.preventDefault();
          // 整卡 Shift 点击一律「加选」这一段（与 Windows 资源管理器一致）
          const wantChecked = true;
          if (applyRangeSelection(entry, view, wantChecked, cb)) return;
          // 还没有锚点时，先选中当前这张并把它设为锚点
          cb.checked = wantChecked;
          window.updateSelectionState(cb);
          _selectAnchor = { viewId: view.id, id: entry.dataset.id };
        });

        window.clearTabSelection = () => {
          document.querySelectorAll('.tab-checkbox').forEach(cb => {
            cb.checked = false;
          });
          window.updateSelectionState();
        };

        // 搜索框收进按钮：点一下弹出，再点（或按 Esc）收起并清空过滤
        window.toggleSearchPanel = (force) => {
          const panel = document.getElementById('searchPanel');
          const btn = document.getElementById('searchToggleBtn');
          if (!panel) return;
          const open = typeof force === 'boolean' ? force : !panel.classList.contains('open');
          panel.classList.toggle('open', open);
          if (btn) btn.style.background = open ? '#1565C0' : '#455A64';
          if (open) {
            const input = panel.querySelector('.search-input');
            if (input) { input.focus(); input.select(); }
          } else {
            window.searchTabs('');
          }
        };

        window.searchTabs = (q) => {
          q = q.toLowerCase();
          const input = document.querySelector('.search-input');
          if (input && input.value !== q) input.value = q;
          
          const clearBtn = document.getElementById('clearSearchBtn');
          const countBadge = document.getElementById('searchResultCount');
          if (clearBtn) clearBtn.style.display = q ? 'inline-block' : 'none';
          
          const active = document.querySelector('.views > .active');
          let visibleCount = 0;
          const countedIds = new Set();
          active.querySelectorAll('.tab-entry').forEach(e => {
            const match = e.dataset.title.toLowerCase().includes(q) || 
                         e.dataset.url.toLowerCase().includes(q) || 
                         (e.dataset.pageCount && e.dataset.pageCount.includes(q)) ||
                         (e.dataset.tags && e.dataset.tags.toLowerCase().includes(q));
            e.classList.toggle('hidden', !match);
            if (match && !countedIds.has(e.dataset.id)) {
              countedIds.add(e.dataset.id);
              visibleCount++;
            }
          });
          
          if (countBadge) {
            if (q) {
              countBadge.textContent = '找到 ' + visibleCount + ' 个';
              countBadge.style.display = 'inline';
            } else {
              countBadge.style.display = 'none';
            }
          }
          
          active.querySelectorAll('.tab-group').forEach(g => {
            const hasVisible = g.querySelectorAll('.tab-entry:not(.hidden)').length > 0;
            g.style.display = hasVisible ? '' : 'none';
          });
        };

        const toUniqueEntries = (items) => {
          const unique = [];
          const seen = new Set();
          Array.from(items || []).forEach((item) => {
            if (!item) return;
            const key = getMarkerKey(item);
            if (!key || seen.has(key)) return;
            seen.add(key);
            unique.push(item);
          });
          return unique;
        };

        window.openTabsBySelector = (sel) => {
          let entries;
          if (sel === '.tab-entry') {
            entries = toUniqueEntries(ALL_TABS_DATA.map(link => ({ dataset: { id: String(link.id), url: link.url || '' } })));
          } else if (sel === '.tab-checkbox:checked') {
            entries = toUniqueEntries(Array.from(document.querySelectorAll(sel)).map(c => c.closest('.tab-entry')));
          } else {
            entries = toUniqueEntries(document.querySelectorAll(sel));
          }
          entries.forEach(e => {
            if (!e.classList || !e.classList.contains('hidden')) {
              window.open(e.dataset.url, '_blank', 'noopener,noreferrer');
              window.recordVisit(e);
            }
          });
          // 打开选中链接后自动清空勾选状态
          if (sel === '.tab-checkbox:checked') {
            window.clearTabSelection();
          }
        };

        // AI 魔改：根据页数自动计算默认批次数
        // > 600 → 8 批次；350 < x ≤ 600 → 4 批次；250 < x ≤ 350 → 2 批次；≤ 250 → 1 批次
        window.autoBatchDivide = (pages) => {
          if (pages > 600) return 8;
          if (pages > 350) return 4;
          if (pages > 250) return 2;
          return 1;
        };

        // 手动指定的打开个数（本次打开的这个 HTML 页面内有效，刷新后回到自动值）
        window.BATCH_OVERRIDES = window.BATCH_OVERRIDES || {};
        // 下拉菜单里可选的手动个数
        window.BATCH_MENU_VALUES = [1, 2, 3, 4, 5, 6, 7, 8];

        // 取实际要打开的个数：手动值优先，否则按页数规则
        window.resolveBatchCount = (linkId, pages) => {
          const manual = window.BATCH_OVERRIDES[String(linkId)];
          if (manual) return manual;
          return window.autoBatchDivide(pages || 0);
        };

        window.getBatchCount = (entry) => {
          if (!entry) return 1;
          return window.resolveBatchCount(entry.dataset.id, parseInt(entry.dataset.pageCount, 10) || 0);
        };

        // 单卡片批量开标签
        window.openLinkByBatch = (btn) => {
          const entry = btn.closest('.tab-entry');
          if (!entry) return;
          const url = entry.dataset.url;
          if (!url) return;
          const n = window.getBatchCount(entry);
          for (let i = 0; i < n; i++) {
            window.open(url, '_blank', 'noopener,noreferrer');
          }
          if (typeof window.recordVisit === 'function') window.recordVisit(entry);
        };

        window.hideBatchMenu = () => {
          const menu = document.getElementById('batchCountMenu');
          if (menu) menu.style.display = 'none';
          window.batchMenuEntryId = null;
        };

        window.ensureBatchMenu = () => {
          let menu = document.getElementById('batchCountMenu');
          if (menu) return menu;
          menu = document.createElement('div');
          menu.id = 'batchCountMenu';
          menu.className = 'open-batch-menu';
          const items = ['<div class="open-batch-menu-item" data-n="auto">自动</div>'];
          window.BATCH_MENU_VALUES.forEach(v => {
            items.push('<div class="open-batch-menu-item" data-n="' + v + '">' + v + ' 个</div>');
          });
          menu.innerHTML = items.join('');
          menu.addEventListener('click', (e) => {
            const item = e.target.closest('.open-batch-menu-item');
            if (!item) return;
            e.stopPropagation();
            const raw = item.dataset.n;
            window.setBatchCount(window.batchMenuEntryId, raw === 'auto' ? null : parseInt(raw, 10));
          });
          document.body.appendChild(menu);
          return menu;
        };

        // 点小箭头：在它下面弹出下拉菜单
        window.showBatchMenu = (arrow) => {
          const entry = arrow.closest('.tab-entry');
          if (!entry) return;
          if (window.batchMenuEntryId === entry.dataset.id && window._batchMenuAnchor === arrow) {
            const opened = document.getElementById('batchCountMenu');
            if (opened && opened.style.display === 'block') { window.hideBatchMenu(); return; }
          }
          const menu = window.ensureBatchMenu();
          window._batchMenuAnchor = arrow;
          window.batchMenuEntryId = entry.dataset.id;

          const autoValue = window.autoBatchDivide(parseInt(entry.dataset.pageCount, 10) || 0);
          const isAuto = !window.BATCH_OVERRIDES[String(entry.dataset.id)];
          const current = window.getBatchCount(entry);
          menu.querySelectorAll('.open-batch-menu-item').forEach(item => {
            const raw = item.dataset.n;
            if (raw === 'auto') {
              item.textContent = '自动（' + autoValue + '）';
              item.classList.toggle('is-current', isAuto);
            } else {
              item.classList.toggle('is-current', !isAuto && parseInt(raw, 10) === current);
            }
          });

          menu.style.display = 'block';
          menu.style.left = '0px';
          menu.style.top = '0px';
          const rect = arrow.getBoundingClientRect();
          const menuW = menu.offsetWidth;
          const menuH = menu.offsetHeight;
          const scrollX = window.scrollX || window.pageXOffset || 0;
          const scrollY = window.scrollY || window.pageYOffset || 0;
          const viewW = document.documentElement.clientWidth;
          const viewH = document.documentElement.clientHeight;
          let left = rect.right + scrollX - menuW;
          if (left < scrollX + 4) left = scrollX + 4;
          if (left + menuW > scrollX + viewW - 4) left = scrollX + viewW - 4 - menuW;
          let top = rect.bottom + scrollY + 2;
          if (rect.bottom + menuH + 6 > viewH) top = rect.top + scrollY - menuH - 2;
          menu.style.left = left + 'px';
          menu.style.top = top + 'px';
        };

        // 设置某条链接要打开的个数；n 传 null 表示恢复自动
        window.setBatchCount = (linkId, n) => {
          if (linkId === undefined || linkId === null) { window.hideBatchMenu(); return; }
          const key = String(linkId);
          if (n === null) delete window.BATCH_OVERRIDES[key];
          else window.BATCH_OVERRIDES[key] = n;

          document.querySelectorAll('.tab-entry').forEach(entry => {
            if (entry.dataset.id !== key) return;
            if (!entry.querySelector('.open-batch-arrow')) return;
            const btn = entry.querySelector('.open-link-btn-inline');
            if (!btn) return;
            btn.textContent = '打开' + window.getBatchCount(entry) + '个标签';
          });
          window.hideBatchMenu();
        };

        // 点空白处、按 Esc、滚动页面 都关掉菜单
        document.addEventListener('click', (e) => {
          const menu = document.getElementById('batchCountMenu');
          if (!menu || menu.style.display !== 'block') return;
          if (e.target.closest('#batchCountMenu') || e.target.closest('.open-batch-arrow')) return;
          window.hideBatchMenu();
        });
        document.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') window.hideBatchMenu();
        });
        window.addEventListener('scroll', () => { window.hideBatchMenu(); }, true);

        // 点击卡片空白处 = 勾选/取消勾选（省得去瞄准那个小方框）
        // 卡片里自带动作的元素不参与：链接、按钮、勾选框、显示来源、打开N个标签、快照图、已下载/未下载
        window.isCardActionTarget = (target, entry) => {
          let node = target;
          while (node && node !== entry) {
            const tag = node.tagName;
            if (tag === 'A' || tag === 'BUTTON' || tag === 'INPUT' || tag === 'LABEL' || tag === 'SELECT' || tag === 'TEXTAREA') return true;
            if (node.hasAttribute && node.hasAttribute('onclick')) return true;
            node = node.parentElement;
          }
          return false;
        };

        document.addEventListener('click', (e) => {
          if (e.button !== 0) return;
          // 按住 Shift 的整卡点击归「连续多选」处理，这里不能再反选一次
          if (e.shiftKey) return;
          const target = e.target;
          if (!target || !target.closest) return;
          const entry = target.closest('.tab-entry');
          if (!entry) return;
          if (window.isCardActionTarget(target, entry)) return;
          // 正在拖选文字时不勾选，避免误触
          if (window.getSelection && String(window.getSelection()).trim()) return;
          const checkbox = entry.querySelector('.tab-checkbox');
          if (!checkbox) return;
          checkbox.checked = !checkbox.checked;
          window.updateSelectionState(checkbox);
          // 普通点选后把这张记为 Shift 连选的锚点
          const view = entry.closest('.views > div');
          if (view) _selectAnchor = { viewId: view.id, id: entry.dataset.id };
        });

        window.toggleAllUrls = () => {
          const expanding = !window.allUrlsExpanded;
          const active = document.querySelector('.views > .active');
          active.querySelectorAll('.tab-url').forEach(u => u.classList.toggle('expanded', expanding));
          active.querySelectorAll('.tab-url-toggle').forEach(t => t.textContent = expanding ? '▼ 隐藏来源' : '▶ 显示来源');
          window.allUrlsExpanded = expanding;
        };

        window.toggleAllGroups = () => {
          const collapsing = !window.allGroupsCollapsed;
          const active = document.querySelector('.views > .active');
          active.querySelectorAll('.group-header').forEach(h => {
            if (collapsing) {
              h.classList.add('collapsed');
            } else {
              h.classList.remove('collapsed');
            }
          });
          active.querySelectorAll('.group-content').forEach(c => {
            if (collapsing) {
              c.classList.add('collapsed');
            } else {
              c.classList.remove('collapsed');
            }
          });
          window.allGroupsCollapsed = collapsing;
        };

        function hydrateSnapshotNode(el) {
          if (!el || el.dataset.hydrated === '1') return;
          const id = el.dataset.id;
          const dataUrl = ALL_SNAPSHOTS_DATA[id];
          if (!dataUrl) return;
          const img = document.createElement('img');
          img.src = dataUrl;
          img.alt = '快照';
          el.prepend(img);
          el.dataset.hydrated = '1';
          el.classList.add('has-image');
        }

        window.hydrateSnapshots = (base = document) => {
          base.querySelectorAll('.tab-snapshot[data-id]').forEach(hydrateSnapshotNode);
        };

        // === 高级大图预览（复刻 showPreviewModalV2）===
        let _gallery = { items: [], index: -1 };

        function _buildDetailHtml(link, galleryIndex) {
          if (!link) return '';
          const tmp = document.createElement('div');
          tmp.innerHTML = generateTabEntryInternal(link, galleryIndex - 1);
          const snap = tmp.querySelector('.tab-snapshot');
          if (snap) snap.remove();
          return \`<div class="exp-preview-detail-section">\${tmp.innerHTML}</div>\`;
        }

        function _bindExportPreviewNavOverlay(overlayHost, options = {}) {
          if (!overlayHost) return;

          const {
            canNavigate = false,
            isAtStart = false,
            isAtEnd = false,
            boundsSource = overlayHost
          } = options;

          const leftOverlay = overlayHost.querySelector('.exp-preview-nav-overlay-left');
          const rightOverlay = overlayHost.querySelector('.exp-preview-nav-overlay-right');
          if (!leftOverlay && !rightOverlay) return;

          const clearState = () => {
            leftOverlay?.classList.remove('is-active');
            rightOverlay?.classList.remove('is-active');
          };

          const updateState = (clientX) => {
            const hostRect = overlayHost.getBoundingClientRect();
            const rect = boundsSource?.getBoundingClientRect?.();
            if (!rect || !hostRect) {
              clearState();
              return;
            }

            const navZoneWidth = Math.min(96, Math.max(56, rect.width * 0.08));
            overlayHost.style.setProperty('--exp-preview-nav-zone-width', navZoneWidth + 'px');

            const overlayTop = Math.max(0, rect.top - hostRect.top);
            const overlayHeight = Math.max(0, rect.height);
            leftOverlay?.style.setProperty('top', overlayTop + 'px');
            leftOverlay?.style.setProperty('height', overlayHeight + 'px');
            leftOverlay?.style.setProperty('bottom', 'auto');
            rightOverlay?.style.setProperty('top', overlayTop + 'px');
            rightOverlay?.style.setProperty('height', overlayHeight + 'px');
            rightOverlay?.style.setProperty('bottom', 'auto');

            if (!canNavigate || clientX < rect.left || clientX > rect.right) {
              clearState();
              return;
            }

            const leftBound = rect.left + navZoneWidth;
            const rightBound = rect.right - navZoneWidth;
            leftOverlay?.classList.toggle('is-active', !isAtStart && clientX <= leftBound);
            rightOverlay?.classList.toggle('is-active', !isAtEnd && clientX >= rightBound);
          };

          overlayHost.addEventListener('mousemove', (e) => updateState(e.clientX));
          overlayHost.addEventListener('mouseleave', clearState);
          if (boundsSource && !boundsSource.complete) {
            boundsSource.addEventListener('load', () => {
              updateState(-1);
              clearState();
            }, { once: true });
          }
          updateState(-1);
          clearState();
        }

        function _renderPreviewModal() {
          const modal = document.getElementById('previewModal');
          const { items, index } = _gallery;
          const item = items[index];
          if (!item) return;

          const dataUrl = ALL_SNAPSHOTS_DATA[item.id];
          if (!dataUrl) return;

          const link = item.link;
          const clickPoint = link && link.clickPoint;

          let markerHtml = '';
          if (clickPoint && clickPoint.viewportW && clickPoint.viewportH) {
            const lp = (clickPoint.x / clickPoint.viewportW * 100).toFixed(3);
            const tp = (clickPoint.y / clickPoint.viewportH * 100).toFixed(3);
            markerHtml = \`<div class="snapshot-marker" style="position:absolute;left:\${lp}%;top:\${tp}%;"></div>\`;
          }

          const detailHtml = _buildDetailHtml(link, item.galleryIndex);
          const isAtStart = index <= 0;
          const isAtEnd = index >= items.length - 1;
          const canNavigate = items.length > 1;

          const prevScrollLayer = modal.querySelector('.exp-preview-scroll-layer');
          const savedScrollTop = prevScrollLayer ? prevScrollLayer.scrollTop : 0;

          modal.innerHTML = \`<div class="exp-preview-scroll-layer">
            <div class="exp-preview-shell">
              <div class="exp-preview-media-section">
                  <div class="exp-preview-nav-overlay exp-preview-nav-overlay-left\${isAtStart ? ' is-disabled' : ''}" aria-hidden="true"></div>
                  <div class="exp-preview-nav-overlay exp-preview-nav-overlay-right\${isAtEnd ? ' is-disabled' : ''}" aria-hidden="true"></div>
                <div class="exp-preview-image-frame" style="position:relative;">
                  <img src="\${dataUrl}" alt="快照预览">
                  \${markerHtml}
                </div>
              </div>
              \${detailHtml}
            </div>
          </div>\`;

          modal.classList.add('show');
          document.documentElement.style.overflow = 'hidden';
          applyState(modal);

          const newScrollLayer = modal.querySelector('.exp-preview-scroll-layer');
          if (newScrollLayer && savedScrollTop > 0) newScrollLayer.scrollTop = savedScrollTop;

          const imageFrame = modal.querySelector('.exp-preview-image-frame');
          const mediaSection = modal.querySelector('.exp-preview-media-section');
          _bindExportPreviewNavOverlay(mediaSection, {
            canNavigate,
            isAtStart,
            isAtEnd,
            boundsSource: imageFrame.querySelector('img')
          });

          modal.onclick = (e) => {
            if (e.target.closest('a, button, input, textarea, select, label')) return;
            const clickX = typeof e.clientX === 'number' ? e.clientX : 0;
            const zone = e.target.closest('.exp-preview-image-frame');
            if (!zone || !imageFrame) {
              _hidePreviewModal();
              return;
            }
            const rect = imageFrame.getBoundingClientRect();
            const navZoneWidth = Math.min(96, Math.max(56, rect.width * 0.08));
            const leftBound = rect.left + navZoneWidth;
            const rightBound = rect.right - navZoneWidth;

            if (canNavigate && clickX <= leftBound && !isAtStart) {
              _gallery.index--;
              _renderPreviewModal();
              return;
            }
            if (canNavigate && clickX >= rightBound && !isAtEnd) {
              _gallery.index++;
              _renderPreviewModal();
              return;
            }
            _hidePreviewModal();
          };
        }

        function _hidePreviewModal() {
          const modal = document.getElementById('previewModal');
          if (modal) {
            modal.classList.remove('show');
            modal.innerHTML = '';
          }
          document.documentElement.style.overflow = '';
        }

        window.showPreview = (el) => {
          hydrateSnapshotNode(el);
          const id = el.dataset.id;
          if (!ALL_SNAPSHOTS_DATA[id]) return;

          const active = document.querySelector('.views > .active');
          const items = [];
          let galleryIdx = 0;
          active.querySelectorAll('.tab-snapshot[data-id]').forEach((snapEl) => {
            if (snapEl.offsetParent === null) return;
            const snapId = snapEl.dataset.id;
            if (ALL_SNAPSHOTS_DATA[snapId]) {
              galleryIdx++;
              const link = ALL_TABS_DATA.find(t => String(t.id) === String(snapId));
              items.push({ id: snapId, link, galleryIndex: galleryIdx });
            }
          });

          let idx = items.findIndex(s => String(s.id) === String(id));
          if (idx === -1) {
            const link = ALL_TABS_DATA.find(t => String(t.id) === String(id));
            items.push({ id, link, galleryIndex: 1 });
            idx = items.length - 1;
          }

          _gallery = { items, index: idx };
          _renderPreviewModal();
        };

        // Esc and arrow keys
        document.addEventListener('keydown', (e) => {
          const modal = document.getElementById('previewModal');
          if (!modal || !modal.classList.contains('show')) return;
          if (e.key === 'Escape') { _hidePreviewModal(); }
          else if (e.key === 'ArrowLeft') { e.preventDefault(); if (_gallery.index > 0) { _gallery.index--; _renderPreviewModal(); } }
          else if (e.key === 'ArrowRight') { e.preventDefault(); if (_gallery.index < _gallery.items.length - 1) { _gallery.index++; _renderPreviewModal(); } }
        });

        function compareExportEntries(a, b) {
          if (currentPageSortOrder !== 'off') {
            const pageA = Number(a.dataset.pageCount || '0');
            const pageB = Number(b.dataset.pageCount || '0');
            if (pageA !== pageB) {
              return currentPageSortOrder === 'asc' ? pageA - pageB : pageB - pageA;
            }
          }

          const dateA = (a.querySelector('.tab-save-time')?.textContent.replace('保存时间: ', '') || a.querySelector('.thumb-save-time')?.textContent || '');
          const dateB = (b.querySelector('.tab-save-time')?.textContent.replace('保存时间: ', '') || b.querySelector('.thumb-save-time')?.textContent || '');
          return currentSortOrder === 'desc' ? dateB.localeCompare(dateA) : dateA.localeCompare(dateB);
        }

        function updateExportSortButtons() {
          const timeBtn = document.getElementById('sortOrderBtn');
          const pageBtn = document.getElementById('pageSortOrderBtn');
          if (timeBtn) {
            timeBtn.textContent = currentSortOrder === 'desc' ? '排序: 新→旧' : '排序: 旧→新';
          }
          if (pageBtn) {
            if (currentPageSortOrder === 'asc') {
              pageBtn.textContent = '页数排序: 少→多';
            } else if (currentPageSortOrder === 'desc') {
              pageBtn.textContent = '页数排序: 多→少';
            } else {
              pageBtn.textContent = '页数排序: 关闭';
            }
          }
        }

        function resortActiveView() {
          const active = document.querySelector('.views > .active');
          if (!active) return;

          function resortListContent(container) {
            const entries = Array.from(container.querySelectorAll(':scope > .tab-entry'));
            if (entries.length === 0) return;
            entries.sort(compareExportEntries);
            container.innerHTML = '';
            entries.forEach((entry, index) => {
              const indexEl = entry.querySelector('.tab-index');
              if (indexEl) indexEl.textContent = index + 1;
              container.appendChild(entry);
            });
          }

          function resortThumbGrid(grid) {
            const entries = Array.from(grid.children).filter(n => n.classList && n.classList.contains('tab-entry'));
            if (entries.length === 0) return;
            entries.sort(compareExportEntries);
            grid.innerHTML = '';
            entries.forEach((entry, index) => {
              const indexEl = entry.querySelector('.export-thumb-index');
              if (indexEl) indexEl.textContent = '#' + (index + 1);
              grid.appendChild(entry);
            });
          }

          // 有分组结构的视图
          const groups = active.querySelectorAll('.tab-group');
          if (groups.length > 0) {
            groups.forEach(group => {
              const content = group.querySelector('.group-content');
              if (!content) return;
              const listContent = content.querySelector('.list-content');
              if (listContent) resortListContent(listContent);
              const thumbGrid = content.querySelector('.export-thumb-grid');
              if (thumbGrid) resortThumbGrid(thumbGrid);
            });
            return;
          }

          // recent 视图：直接包含 list-content 和 thumb-content
          const listContent = active.querySelector(':scope > .list-content');
          if (listContent) resortListContent(listContent);
          const thumbGrid = active.querySelector(':scope > .thumb-content > .export-thumb-grid');
          if (thumbGrid) resortThumbGrid(thumbGrid);
        }

        window.toggleSortOrder = () => {
          currentSortOrder = currentSortOrder === 'desc' ? 'asc' : 'desc';
          updateExportSortButtons();
          resortActiveView();
        };

        window.togglePageSortOrder = () => {
          if (currentPageSortOrder === 'off') {
            currentPageSortOrder = 'asc';
          } else if (currentPageSortOrder === 'asc') {
            currentPageSortOrder = 'desc';
          } else {
            currentPageSortOrder = 'off';
          }
          updateExportSortButtons();
          resortActiveView();
        };

        function generateTabEntryInternal(link, i) {
          const escapeText = (value) => String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
          const saveTime = link.date ? '<div class="tab-save-time">保存时间: ' + escapeText(link.date) + '</div>' : '';
          const pageCount = getPageCountValue(link);
          const batchN = window.resolveBatchCount(link.id, pageCount);
          const pageCountDisplay = pageCount > 0
            ? '<div class="tab-page-count">页数: ' + pageCount + ' 页 <span class="open-batch-wrap"><span class="open-link-btn-inline" role="button" onclick="window.openLinkByBatch(this)" title="按页数规则自动开 N 个标签 (autoBatchDivide)">打开' + batchN + '个标签</span><span class="open-batch-arrow" role="button" onclick="window.showBatchMenu(this)" title="手动选择要打开几个标签">▼</span></span></div>'
            : '<div class="tab-page-count"><span class="open-link-btn-inline" role="button" onclick="window.openLinkByBatch(this)" title="打开当前链接">打开</span></div>';
          
          let tagsDisplay = '';
          if (link.tags && link.tags.length > 0) {
            const spanHTML = link.tags.map(t => '<span onclick="event.stopPropagation(); window.searchTabs(this.textContent.trim())" title="点击搜索该标签" style="display:inline-block; padding:2px 8px; border-radius:12px; font-size:14px; font-weight:500; color:' + (t.textColor || '#ffffff') + '; text-shadow:0 1px 1px rgba(0,0,0,0.3); background:' + t.color + '; margin-right:6px; cursor:pointer;">' + escapeText(t.text) + '</span>').join('');
            tagsDisplay = '<div class="tab-tags" style="margin-top:6px;">' + spanHTML + '</div>';
          }
          
          let snapshotHTML = '';
          const snapshotData = ALL_SNAPSHOTS_DATA[link.id];
          if (snapshotData) {
            let markerHTML = '';
            if (link.clickPoint) {
              const { x, y, viewportW, viewportH } = link.clickPoint;
              if (viewportW && viewportH) {
                const left = (x / viewportW) * 100;
                const top = (y / viewportH) * 100;
                markerHTML = '<div class="snapshot-marker" style="left: ' + left + '%; top: ' + top + '%;"></div>';
              }
            }
            snapshotHTML = '<div class="tab-snapshot has-image" data-id="' + link.id + '" onclick="window.showPreview(this)"><img src="' + snapshotData + '" alt="快照">' + markerHTML + '</div>';
          }

          return '<div class="tab-entry" data-id="' + link.id + '" data-url="' + escapeText(link.url) + '" data-title="' + escapeText(link.title || link.page || '') + '" data-page-count="' + pageCount + '" data-tags="' + escapeText(link.tags ? link.tags.map(t => t.text).join(' ') : '') + '">' +
            '<span class="tab-index">' + (i + 1) + '</span>' +
            '<input type="checkbox" class="tab-checkbox" onclick="window.toggleTabSelection(this, event)">' +
            '<div class="tab-content">' +
            '<a href="' + escapeText(link.url) + '" class="tab-title" target="_blank" onmousedown="window.handleLinkClick(event)">' + escapeText(link.url) + '</a>' +
            '<div class="tab-url-container">' +
            '<span class="tab-url-toggle" onclick="window.toggleUrl(this)">▶ 显示来源</span>' +
            '<div class="tab-url collapsed">来源: ' + escapeText(link.title || link.page || '未知') + '</div>' +
            '</div>' +
            saveTime + pageCountDisplay + tagsDisplay +
            '<div class="visit-info"><span class="visit-time"></span><span class="visit-count"></span></div>' +
            '<div class="tab-markers">' +
            '<label class="marker-checkbox marker-downloaded"><input type="checkbox" class="marker-downloaded-cb" onchange="window.saveMarker(this, &quot;downloaded&quot;)"><span>✓ 已下载</span></label>' +
            '<label class="marker-checkbox marker-skipped"><input type="checkbox" class="marker-skipped-cb" onchange="window.saveMarker(this, &quot;skipped&quot;)"><span>✗ 未下载</span></label>' +
            '</div></div>' + snapshotHTML + '</div>';
        }

        function generateThumbnailEntryInternal(link, i) {
          const escapeText = (value) => String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
          const snapshotData = ALL_SNAPSHOTS_DATA[link.id];
          const pageCount = getPageCountValue(link);
          const batchN = window.resolveBatchCount(link.id, pageCount);
          const pageCountDisplay = pageCount > 0
            ? '<span class="thumb-page-count">页数: ' + pageCount + ' 页 <span class="open-batch-wrap"><span class="open-link-btn-inline" role="button" onclick="window.openLinkByBatch(this)" title="按页数规则自动开 N 个标签 (autoBatchDivide)">打开' + batchN + '个标签</span><span class="open-batch-arrow" role="button" onclick="window.showBatchMenu(this)" title="手动选择要打开几个标签">▼</span></span></span>'
            : '<span class="thumb-page-count"><span class="open-link-btn-inline" role="button" onclick="window.openLinkByBatch(this)" title="打开当前链接">打开</span></span>';
          const saveTime = link.date ? '<span class="thumb-save-time">' + escapeText(link.date) + '</span>' : '';
          let markerHTML = '';
          if (snapshotData && link.clickPoint) {
            const { x, y, viewportW, viewportH } = link.clickPoint;
            if (viewportW && viewportH) {
              const left = (x / viewportW) * 100;
              const top = (y / viewportH) * 100;
              markerHTML = '<div class="snapshot-marker" style="left: ' + left + '%; top: ' + top + '%;"></div>';
            }
          }
          const snapshotHTML = snapshotData
            ? '<div class="tab-snapshot export-thumb-snapshot has-image" data-id="' + link.id + '" data-hydrated="1" onclick="window.showPreview(this)"><img src="' + snapshotData + '" alt="快照缩略图">' + markerHTML + '</div>'
            : '<div class="export-thumb-snapshot export-thumb-empty"><span>无快照</span></div>';
          const sourceText = escapeText(link.title || link.page || '未知');
          let tagsDisplay = '';
          if (link.tags && link.tags.length > 0) {
            tagsDisplay = '<div class="export-thumb-tags">' + link.tags.map(t => '<span style="background:' + t.color + '; color:' + (t.textColor || '#ffffff') + ';">' + escapeText(t.text) + '</span>').join('') + '</div>';
          }
          return '<div class="tab-entry export-thumb-entry" data-id="' + link.id + '" data-url="' + escapeText(link.url) + '" data-title="' + escapeText(link.title || link.page || '') + '" data-page-count="' + pageCount + '" data-tags="' + escapeText(link.tags ? link.tags.map(t => t.text).join(' ') : '') + '">' +
            '<input type="checkbox" class="tab-checkbox export-thumb-checkbox" onclick="window.toggleTabSelection(this, event)">' +
            '<span class="export-thumb-index">#' + (i + 1) + '</span>' +
            snapshotHTML +
            '<div class="export-thumb-detail">' +
            '<a href="' + escapeText(link.url) + '" class="tab-title export-thumb-url" target="_blank" onmousedown="window.handleLinkClick(event)">' + escapeText(link.url) + '</a>' +
            '<div class="tab-url-container"><span class="tab-url-toggle" onclick="window.toggleUrl(this)">▶ 显示来源</span><div class="tab-url collapsed">来源: ' + sourceText + '</div></div>' +
            '<div class="export-thumb-meta">' + saveTime + pageCountDisplay + '</div>' +
            tagsDisplay +
            '<div class="visit-info"><span class="visit-time"></span><span class="visit-count"></span></div>' +
            '<div class="tab-markers"><label class="marker-checkbox marker-downloaded"><input type="checkbox" class="marker-downloaded-cb" onchange="window.saveMarker(this, &quot;downloaded&quot;)"><span>✓ 已下载</span></label><label class="marker-checkbox marker-skipped"><input type="checkbox" class="marker-skipped-cb" onchange="window.saveMarker(this, &quot;skipped&quot;)"><span>✗ 未下载</span></label></div>' +
            '</div></div>';
        }

        function regenerateUnvisitedView() {
          const container = document.getElementById('byRulesUnvisited');
          const visited = getVisitedLinks();
          const unvisitedLinks = ALL_TABS_DATA.filter(t => !visited[t.url]);

          if (unvisitedLinks.length === 0) {
            container.innerHTML = '<div class="empty-state"><p>没有未访问的链接</p></div>';
            return;
          }

          container.innerHTML = \`
            <div class="tab-group">
              <div class="group-header" onclick="window.toggleGroup(this)">
                <span class="group-header-title">未访问的链接 【共有\${unvisitedLinks.length}个链接】</span>
                <span class="toggle-icon">▾</span>
              </div>
              <div class="group-content"><div class="list-content">\${unvisitedLinks.map((link, i) => generateTabEntryInternal(link, i)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">\${unvisitedLinks.map((link, i) => generateThumbnailEntryInternal(link, i)).join('')}</div></div></div>
            </div>\`;
          applyState(container);
        }

        function regenerateUnvisitedInGroupView() {
          const container = document.getElementById('byRulesUnvisitedInGroup');
          const visited = getVisitedLinks();
          const unvisitedLinks = ALL_TABS_DATA.filter(t => !visited[t.url]);

          if (unvisitedLinks.length === 0) {
            container.innerHTML = '<div class="empty-state"><p>没有未访问的链接</p></div>';
            return;
          }

          // 获取当前激活的视图类型（从localStorage或默认）
          const lastView = localStorage.getItem('lastNonUnvisitedView') || 'grouped';
          let html = '';

          if (lastView === 'grouped') {
            // 按域名分组
            const domainGroups = {};
            unvisitedLinks.forEach(link => {
              try {
                const hostname = new URL(link.url).hostname.replace('www.', '');
                const parts = hostname.split('.');
                const domain = parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
                if (!domainGroups[domain]) domainGroups[domain] = [];
                domainGroups[domain].push(link);
              } catch {
                if (!domainGroups['unknown']) domainGroups['unknown'] = [];
                domainGroups['unknown'].push(link);
              }
            });

            const sortedDomains = Object.keys(domainGroups).sort();
            sortedDomains.forEach(domain => {
              const links = domainGroups[domain];
              html += \`
                <div class="tab-group">
                  <div class="group-header" onclick="window.toggleGroup(this)">
                    <span class="group-header-title">\${domain} 【未访问 \${links.length} 个链接】</span>
                    <span class="toggle-icon">▾</span>
                  </div>
                  <div class="group-content"><div class="list-content">\${links.map((link, i) => generateTabEntryInternal(link, i)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">\${links.map((link, i) => generateThumbnailEntryInternal(link, i)).join('')}</div></div></div>
                </div>\`;
            });
          } else if (lastView === 'bySaveTime') {
            // 按保存时间分组
            const dateGroups = {};
            unvisitedLinks.forEach(link => {
              const dateStr = link.date || '';
              const dateMatch = dateStr.match(/(\\d{4})\\/(\\d{2})\\/(\\d{2})/);
              if (dateMatch) {
                const [, year, month, day] = dateMatch;
                const dateKey = \`\${year}/\${month}/\${day}\`;
                const dateDisplay = \`\${month}月\${day}日\`;
                if (!dateGroups[dateKey]) {
                  dateGroups[dateKey] = { display: dateDisplay, links: [] };
                }
                dateGroups[dateKey].links.push(link);
              }
            });

            const sortedDates = Object.keys(dateGroups).sort().reverse();
            sortedDates.forEach(dateKey => {
              const group = dateGroups[dateKey];
              html += \`
                <div class="tab-group">
                  <div class="group-header" onclick="window.toggleGroup(this)">
                    <span class="group-header-title">📅 \${group.display} 【未访问 \${group.links.length} 个链接】</span>
                    <span class="toggle-icon">▾</span>
                  </div>
                  <div class="group-content"><div class="list-content">\${group.links.map((link, i) => generateTabEntryInternal(link, i)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">\${group.links.map((link, i) => generateThumbnailEntryInternal(link, i)).join('')}</div></div></div>
                </div>\`;
            });
          } else if (lastView === 'byCustomGroup') {
            // 按自定义分组
            const globalLinks = unvisitedLinks.filter(link => !link.groupId);
            if (globalLinks.length > 0) {
              html += \`
                <div class="tab-group">
                  <div class="group-header" onclick="window.toggleGroup(this)">
                    <span class="group-header-title">
                      <span style="display:inline-block;width:16px;height:16px;background:#9E9E9E;border-radius:3px;margin-right:8px;vertical-align:middle;"></span>
                      全局（无分组） 【未访问 \${globalLinks.length} 个链接】
                    </span>
                    <span class="toggle-icon">▾</span>
                  </div>
                  <div class="group-content"><div class="list-content">\${globalLinks.map((link, i) => generateTabEntryInternal(link, i)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">\${globalLinks.map((link, i) => generateThumbnailEntryInternal(link, i)).join('')}</div></div></div>
                </div>\`;
            }
            
            ALL_GROUPS_DATA.forEach(group => {
              const groupLinks = unvisitedLinks.filter(link => link.groupId === group.id);
              if (groupLinks.length > 0) {
                html += \`
                  <div class="tab-group">
                    <div class="group-header" onclick="window.toggleGroup(this)">
                      <span class="group-header-title">
                        <span style="display:inline-block;width:16px;height:16px;background:\${group.color};border-radius:3px;margin-right:8px;vertical-align:middle;"></span>
                        \${group.name} 【未访问 \${groupLinks.length} 个链接】
                      </span>
                      <span class="toggle-icon">▾</span>
                    </div>
                    <div class="group-content"><div class="list-content">\${groupLinks.map((link, i) => generateTabEntryInternal(link, i)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">\${groupLinks.map((link, i) => generateThumbnailEntryInternal(link, i)).join('')}</div></div></div>
                  </div>\`;
              }
            });
          } else {
            // 默认按域名分组
            const domainGroups = {};
            unvisitedLinks.forEach(link => {
              try {
                const hostname = new URL(link.url).hostname.replace('www.', '');
                const parts = hostname.split('.');
                const domain = parts.length >= 2 ? parts.slice(-2).join('.') : hostname;
                if (!domainGroups[domain]) domainGroups[domain] = [];
                domainGroups[domain].push(link);
              } catch {
                if (!domainGroups['unknown']) domainGroups['unknown'] = [];
                domainGroups['unknown'].push(link);
              }
            });

            const sortedDomains = Object.keys(domainGroups).sort();
            sortedDomains.forEach(domain => {
              const links = domainGroups[domain];
              html += \`
                <div class="tab-group">
                  <div class="group-header" onclick="window.toggleGroup(this)">
                    <span class="group-header-title">\${domain} 【未访问 \${links.length} 个链接】</span>
                    <span class="toggle-icon">▾</span>
                  </div>
                  <div class="group-content"><div class="list-content">\${links.map((link, i) => generateTabEntryInternal(link, i)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">\${links.map((link, i) => generateThumbnailEntryInternal(link, i)).join('')}</div></div></div>
                </div>\`;
            });
          }

          container.innerHTML = html;
          applyState(container);
        }

        function regenerateByMarker(type) {
          const container = document.getElementById('by' + type);
          const markers = getMarkers();
          let filteredLinks;
          
          if (type === 'Downloaded') {
            filteredLinks = ALL_TABS_DATA.filter(t => {
              const markerKey = getMarkerKey(t);
              return markerKey && markers[markerKey] && markers[markerKey].downloaded;
            });
          } else if (type === 'NotDownloaded') {
            filteredLinks = ALL_TABS_DATA.filter(t => {
              const markerKey = getMarkerKey(t);
              return markerKey && markers[markerKey] && markers[markerKey].skipped;
            });
          } else { // Unchecked
            filteredLinks = ALL_TABS_DATA.filter(t => {
              const markerKey = getMarkerKey(t);
              return !markerKey || !markers[markerKey] || (!markers[markerKey].downloaded && !markers[markerKey].skipped);
            });
          }

          if (filteredLinks.length === 0) {
            container.innerHTML = '<div class="empty-state"><p>没有匹配的链接</p></div>';
            return;
          }

          container.innerHTML = \`
            <div class="tab-group">
              <div class="group-header" onclick="window.toggleGroup(this)">
                <span class="group-header-title">链接列表 【共有\${filteredLinks.length}个链接】</span>
                <span class="toggle-icon">▾</span>
              </div>
              <div class="group-content"><div class="list-content">\${filteredLinks.map((link, i) => generateTabEntryInternal(link, i)).join('')}</div><div class="thumb-content"><div class="export-thumb-grid">\${filteredLinks.map((link, i) => generateThumbnailEntryInternal(link, i)).join('')}</div></div></div>
            </div>\`;
          applyState(container);
        }

        function regenerateByTagsView() {
          const container = document.getElementById('byTabGroup');
          if (!container) return;
          const tagMap = new Map();
          const withoutTags = [];
          
          ALL_TABS_DATA.forEach(link => {
            if (!link.tags || link.tags.length === 0) {
              withoutTags.push(link);
            } else {
              link.tags.forEach(tag => {
                if (!tagMap.has(tag.text)) {
                  tagMap.set(tag.text, { color: tag.color, textColor: tag.textColor || '#ffffff', links: [] });
                }
                tagMap.get(tag.text).links.push(link);
              });
            }
          });

          let html = '';
          const sortedTags = Array.from(tagMap.keys()).sort();
          
          sortedTags.forEach(tagText => {
            const tagInfo = tagMap.get(tagText);
            const links = tagInfo.links;
            html += '<div class="tab-group">' +
              '<div class="group-header" onclick="window.toggleGroup(this)">' +
              '<span class="group-header-title">标签 <span onclick="event.stopPropagation(); window.searchTabs(this.textContent.trim())" title="点击搜索该标签" style="display:inline-block; padding:2px 6px; border-radius:10px; background:' + tagInfo.color + '; color:' + tagInfo.textColor + '; font-size:12px; cursor:pointer;">' + escapeHtml(tagText) + '</span> 【共有' + links.length + '个链接】</span>' +
              '<span class="toggle-icon">▾</span>' +
              '</div>' +
              '<div class="group-content"><div class="list-content">' + links.map((link, i) => generateTabEntryInternal(link, i)).join('') + '</div><div class="thumb-content"><div class="export-thumb-grid">' + links.map((link, i) => generateThumbnailEntryInternal(link, i)).join('') + '</div></div></div>' +
              '</div>';
          });
          
          if (withoutTags.length > 0) {
            html += '<div class="tab-group">' +
              '<div class="group-header" onclick="window.toggleGroup(this)">' +
              '<span class="group-header-title">未添加标签 【共有' + withoutTags.length + '个链接】</span>' +
              '<span class="toggle-icon">▾</span>' +
              '</div>' +
              '<div class="group-content"><div class="list-content">' + withoutTags.map((link, i) => generateTabEntryInternal(link, i)).join('') + '</div><div class="thumb-content"><div class="export-thumb-grid">' + withoutTags.map((link, i) => generateThumbnailEntryInternal(link, i)).join('') + '</div></div></div>' +
              '</div>';
          }

          container.innerHTML = html;
          applyState(container);
        }

        function applyState(base = document) {
          const visited = getVisitedLinks();
          const markers = getMarkers();
          base.querySelectorAll('.tab-entry').forEach(e => {
            const url = e.dataset.url;
            const markerKey = getMarkerKey(e);
            if (visited[url]) {
              updateVisitInfo(e, visited[url]);
            } else {
              updateVisitInfo(e, null);
            }
            if (markerKey && markers[markerKey]) {
              if (markers[markerKey].downloaded) e.querySelector('.marker-downloaded-cb').checked = true;
              if (markers[markerKey].skipped) e.querySelector('.marker-skipped-cb').checked = true;
              e.classList.toggle('marker-downloaded-active', !!markers[markerKey].downloaded);
              e.classList.toggle('marker-skipped-active', !!markers[markerKey].skipped);
            }
          });
          updateGroupMarkerStats();
          updateSideMarkerStats();
        }

        document.querySelectorAll('.view-button').forEach(btn => {
          btn.addEventListener('click', () => {
            document.querySelectorAll('.view-button').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.querySelectorAll('.views > div').forEach(v => v.classList.remove('active'));
            const target = document.getElementById(btn.dataset.view);
            target.classList.add('active');
            
            // 记录非未访问视图，用于组内未访问模式
            if (btn.dataset.view !== 'byRulesUnvisited' && btn.dataset.view !== 'byRulesUnvisitedInGroup') {
              localStorage.setItem('lastNonUnvisitedView', btn.dataset.view);
            }
            
            if (btn.dataset.view === 'byRulesUnvisited') {
              regenerateUnvisitedView();
            } else if (btn.dataset.view === 'byRulesUnvisitedInGroup') {
              regenerateUnvisitedInGroupView();
            } else if (btn.dataset.view === 'byTabGroup') {
              regenerateByTagsView();
            } else if (btn.dataset.view === 'byDownloaded') {
              regenerateByMarker('Downloaded');
            } else if (btn.dataset.view === 'byNotDownloaded') {
              regenerateByMarker('NotDownloaded');
            } else if (btn.dataset.view === 'byUnchecked') {
              regenerateByMarker('Unchecked');
            }
            window.searchTabs('');
            resortActiveView();
            window.hydrateSnapshots();
          });
        });

        document.addEventListener('DOMContentLoaded', () => {
          applyState();
          initTagsVisibility();
          // 默认视图为「未勾选」，该容器初始为空，需要在这里生成内容
          regenerateByMarker('Unchecked');
          window.hydrateSnapshots();
          updateExportSortButtons();
          updateUtagsLinkToggleUI();
          updateSideMarkerStats();
          // 应用默认页数排序（少→多）
          resortActiveView();
          // 恢复缩略图模式
          if (localStorage.getItem('exportThumbMode') === '1') {
            isThumbMode = true;
            document.body.classList.add('thumb-mode');
            const btn = document.getElementById('thumbModeToggleBtn');
            if (btn) {
              btn.classList.add('thumb-active');
              btn.textContent = '🖼 缩略图开';
            }
          }
          // 恢复缩略图列数
          const savedCols = parseInt(localStorage.getItem('exportThumbCols')) || 2;
          document.documentElement.style.setProperty('--thumb-cols', savedCols);
          const colSel = document.getElementById('thumbColSelect');
          if (colSel) colSel.value = savedCols;
        });
      </script></body></html>`);
    return htmlParts;
  }

  // 更新角标
  function updateBadge() {
    const count = allLinks.length;
    if (count > 0) {
      chrome.action.setBadgeText({ text: count > 9999 ? '999+' : String(count) });
      chrome.action.setBadgeBackgroundColor({ color: '#2196F3' });
      chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  }
  
  // 搜索
  searchInput.addEventListener("input", renderLinks);
  const clearBtn = document.getElementById('clearSearchBtn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      searchInput.value = '';
      renderLinks();
      searchInput.focus();
    });
  }

  favoriteSidebarToggle?.addEventListener('click', () => {
    setFavoriteSidebarOpen(true);
  });

  favoriteSidebarClose?.addEventListener('click', () => {
    setFavoriteSidebarOpen(false);
  });

  favoriteTagManageBtn?.addEventListener('click', () => {
    showFavoriteTagDialog();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && favoriteSidebar?.classList.contains('open')) {
      setFavoriteSidebarOpen(false);
    }
  });

  setFavoriteSidebarOpen(localStorage.getItem(FAVORITE_SIDEBAR_OPEN_KEY) === 'true');
  
  // 主题切换
  chrome.storage.local.get(["themeMode"], (res) => {
    themeMode = res.themeMode || "auto";
    applyTheme(themeMode);
  });
  
  themeBtn.addEventListener("click", () => {
    const modes = ["auto", "light", "dark"];
    const idx = modes.indexOf(themeMode);
    themeMode = modes[(idx + 1) % modes.length];
    applyTheme(themeMode);
    chrome.storage.local.set({ themeMode });
  });

  // 保存后自动关闭标签开关
  if (autoCloseTabBtn) {
    autoCloseTabBtn.addEventListener("change", () => {
      chrome.storage.local.set({ autoCloseTab: autoCloseTabBtn.checked }, () => {
        console.log("✅ 保存后自动关闭标签设置已更新:", autoCloseTabBtn.checked);
        updateAutoCloseSummary();
      });
    });
  }

  if (toastDurationSelect) {
    toastDurationSelect.addEventListener("change", () => {
      const duration = Math.min(5, Math.max(1, Number(toastDurationSelect.value) || 3));
      toastDurationSelect.value = String(duration);
      chrome.storage.local.set({ toastDurationSeconds: duration }, () => {
        console.log("✅ 弹窗关闭时间设置已更新:", duration);
      });
    });
  }
  
  function applyTheme(mode) {
    if (mode === "auto") {
      const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      document.body.classList.toggle("dark", prefersDark);
      themeBtn.textContent = "A";
    } else if (mode === "light") {
      document.body.classList.remove("dark");
      themeBtn.textContent = "☀️";
    } else {
      document.body.classList.add("dark");
      themeBtn.textContent = "🌙";
    }
  }
  
  // ========== 分组管理功能 ==========
  
  // 打开分组管理弹窗
  manageGroupsBtn.addEventListener("click", () => {
    groupModal.classList.add("show");
    renderGroupList();
  });

  closeAutoCloseModal?.addEventListener("click", () => {
    autoCloseModal?.classList.remove("show");
  });
  
  // 关闭分组管理弹窗
  closeGroupModal.addEventListener("click", () => {
    groupModal.classList.remove("show");
  });
  
  // 点击弹窗外部关闭
  groupModal.addEventListener("click", (e) => {
    if (e.target === groupModal) {
      groupModal.classList.remove("show");
    }
  });

  autoCloseModal?.addEventListener("click", (e) => {
    if (e.target === autoCloseModal) {
      autoCloseModal.classList.remove("show");
    }
  });

  autoCloseGroupSearch?.addEventListener("input", () => {
    renderAutoCloseGroupList();
  });
  
  // 渲染分组列表
  function renderGroupList() {
    groupList.innerHTML = "";
    
    // 更新弹窗标题的分组数量
    const groupCountBadge = document.getElementById("groupCountBadge");
    if (groupCountBadge) {
      groupCountBadge.textContent = allGroups.length;
    }
    
    allGroups.forEach((group, index) => {
      const linkCount = allLinks.filter(link => link.groupId === group.id).length;
      
      const item = document.createElement("div");
      item.className = "group-item";
      item.innerHTML = `
        <div class="group-sort-buttons">
          <button class="group-sort-btn" data-direction="up" data-index="${index}" ${index === 0 ? 'disabled' : ''}>▲</button>
          <button class="group-sort-btn" data-direction="down" data-index="${index}" ${index === allGroups.length - 1 ? 'disabled' : ''}>▼</button>
        </div>
        <div style="display:flex; align-items:center; gap:6px; flex-shrink:0; margin-right: 10px;">
          <label style="font-size:12px; font-weight:bold; color:var(--text-muted); display:flex; align-items:center; gap:4px; cursor:pointer;" title="修改背景色">
            背景<div class="group-color" style="position:relative; overflow:hidden; background: ${group.color};" data-group-id="${group.id}">
              <input type="color" value="${group.color}" class="group-color-input" style="position:absolute;left:0;top:0;width:100%;height:100%;opacity:0;cursor:pointer;">
            </div>
          </label>
          <label style="font-size:12px; font-weight:bold; color:var(--text-muted); display:flex; align-items:center; gap:4px; cursor:pointer;" title="修改文字色">
            文字<div class="group-text-color" style="position:relative; overflow:hidden; background: ${group.textColor || '#FFFFFF'}; border: 2px solid var(--border); width: 24px; height: 24px; border-radius: 4px; cursor: pointer;" data-group-id="${group.id}">
              <input type="color" value="${group.textColor || '#FFFFFF'}" class="group-text-color-input" style="position:absolute;left:0;top:-2px;width:100%;height:30px;opacity:0;cursor:pointer;">
            </div>
          </label>
        </div>
        <div class="group-name">${escapeHtml(group.name)}</div>
        <div class="group-count">${linkCount} 个链接</div>
        <div class="group-actions">
          <button class="group-btn group-btn-edit" data-group-id="${group.id}">✏️ 编辑</button>
          <button class="group-btn group-btn-delete" data-group-id="${group.id}">🗑️ 删除</button>
        </div>
      `;
      
      // 排序按钮
      const upBtn = item.querySelector('[data-direction="up"]');
      const downBtn = item.querySelector('[data-direction="down"]');
      
      if (upBtn && !upBtn.disabled) {
        upBtn.addEventListener("click", () => {
          moveGroup(index, index - 1);
        });
      }
      
      if (downBtn && !downBtn.disabled) {
        downBtn.addEventListener("click", () => {
          moveGroup(index, index + 1);
        });
      }
      
      // 颜色选择器
      const colorInput = item.querySelector(".group-color-input");
      colorInput.addEventListener("input", (e) => {
        // 实时预览
        item.querySelector(".group-color").style.background = e.target.value;
      });
      colorInput.addEventListener("change", (e) => {
        updateGroupColor(group.id, e.target.value);
      });
      
      // 文字颜色选择器
      const textColorInput = item.querySelector(".group-text-color-input");
      textColorInput.addEventListener("input", (e) => {
        // 实时预览
        item.querySelector(".group-text-color").style.background = e.target.value;
      });
      textColorInput.addEventListener("change", (e) => {
        updateGroupTextColor(group.id, e.target.value);
      });
      
      // 编辑按钮
      const editBtn = item.querySelector(".group-btn-edit");
      editBtn.addEventListener("click", () => {
        const newName = prompt("输入新的分组名称:", group.name);
        if (newName && newName.trim()) {
          updateGroupName(group.id, newName.trim());
        }
      });
      
      // 删除按钮
      const deleteBtn = item.querySelector(".group-btn-delete");
      deleteBtn.addEventListener("click", () => {
        deleteGroup(group.id);
      });
      
      groupList.appendChild(item);
    });
  }
  
  // 移动分组位置
  function moveGroup(fromIndex, toIndex) {
    if (toIndex < 0 || toIndex >= allGroups.length) return;
    
    const [movedGroup] = allGroups.splice(fromIndex, 1);
    allGroups.splice(toIndex, 0, movedGroup);
    
    chrome.storage.local.set({ groups: allGroups }, () => {
      renderGroupList();
      updateContextMenus();
      renderLinks();
    });
  }
  
  // 添加新分组
  addGroupBtn.addEventListener("click", () => {
    const name = newGroupName.value.trim();
    const color = newGroupColor.value;
    const textColor = newGroupTextColor ? newGroupTextColor.value : '#FFFFFF';
    
    if (!name) {
      alert("请输入分组名称！");
      return;
    }
    
    const newGroup = {
      id: 'group_' + Date.now(),
      name: name,
      color: color,
      textColor: textColor,
      autoCloseTab: false
    };
    
    allGroups.push(newGroup);
    chrome.storage.local.set({ groups: allGroups }, () => {
      newGroupName.value = "";
      newGroupColor.value = "#2196F3";
      if (newGroupTextColor) newGroupTextColor.value = "#FFFFFF";
      renderGroupList();
      renderAutoCloseGroupList();
      updateContextMenus();
      renderLinks();
      updateGroupCount();
      updateAutoCloseSummary();
    });
  });
  
  // 更新分组名称
  function updateGroupName(groupId, newName) {
    const group = allGroups.find(g => g.id === groupId);
    if (group) {
      group.name = newName;
      chrome.storage.local.set({ groups: allGroups }, () => {
        renderGroupList();
        updateContextMenus();
        renderLinks();
      });
    }
  }
  
  // 更新分组颜色
  function updateGroupColor(groupId, newColor) {
    const group = allGroups.find(g => g.id === groupId);
    if (group) {
      group.color = newColor;
      chrome.storage.local.set({ groups: allGroups }, () => {
        renderGroupList();
        renderLinks();
      });
    }
  }

  // 更新分组文字颜色
  function updateGroupTextColor(groupId, newColor) {
    const group = allGroups.find(g => g.id === groupId);
    if (group) {
      group.textColor = newColor;
      chrome.storage.local.set({ groups: allGroups }, () => {
        renderGroupList();
        renderLinks();
      });
    }
  }

  function updateGroupAutoCloseTab(groupId, enabled) {
    if (groupId === GLOBAL_AUTO_CLOSE_GROUP_ID) {
      globalAutoCloseGroupEnabled = !!enabled;
      chrome.storage.local.set({ globalAutoCloseTab: globalAutoCloseGroupEnabled }, () => {
        renderAutoCloseGroupList();
        updateAutoCloseSummary();
      });
      return;
    }
    const group = allGroups.find(g => g.id === groupId);
    if (!group) return;
    group.autoCloseTab = !!enabled;
    chrome.storage.local.set({ groups: allGroups }, () => {
      renderAutoCloseGroupList();
      updateAutoCloseSummary();
    });
  }
  
  // 删除分组
  async function deleteGroup(groupId) {
    const linkCount = allLinks.filter(link => link.groupId === groupId).length;
    
    if (linkCount > 0) {
      if (!confirm(`该分组中有 ${linkCount} 个链接，删除后这些链接也将被永久删除。确定要删除吗？`)) {
        return;
      }
      
      const linksToDelete = allLinks.filter(link => link.groupId === groupId);
      const snapshotIdsToDelete = linksToDelete.map(link => link.id);

      // 直接从 allLinks 中删除该分组的所有链接，并同步删除 IndexedDB 记录
      allLinks = allLinks.filter(link => link.groupId !== groupId);

      DB.deleteLinks(snapshotIdsToDelete).then(() => {
        // 删除分组
        allGroups = allGroups.filter(g => g.id !== groupId);
        chrome.storage.local.set({ groups: allGroups }, () => {
          renderGroupList();
          updateContextMenus();
          renderLinks();
          updateGroupCount();
          updateCount(); // 更新总计数
          updateBadge(); // 更新工具栏图标计数
          DB.deleteSnapshots(snapshotIdsToDelete).then(() => {
            if (isThumbnailMode()) renderLinks();
          });
        });
      });
    } else {
      if (!confirm("确定要删除这个分组吗？")) {
        return;
      }
      
      allGroups = allGroups.filter(g => g.id !== groupId);
      chrome.storage.local.set({ groups: allGroups }, () => {
        renderGroupList();
        updateContextMenus();
        renderLinks();
        updateGroupCount();
      });
    }
  }
  
  // 通知background更新右键菜单
  function updateContextMenus() {
    chrome.runtime.sendMessage({ action: 'updateContextMenus' });
  }
  
  // ========== 分组管理功能结束 ==========
  
  // 批量模式标记：只有通过"取消选择"才能关闭工具栏
  let batchModeActive = false;
  
  // 更新批量操作工具栏
  function updateBatchToolbar() {
    syncSelectionUI();
    const renderedIds = getRenderedLinkIds();
    const checkedCount = renderedIds.filter(linkId => isLinkSelected(linkId)).length;
    const batchToolbar = document.getElementById('batchToolbar');
    const batchCount = document.getElementById('batchCount');
    const selectAllCb = document.getElementById('batchSelectAllCheckbox');
    
    if (checkedCount > 0) {
      batchModeActive = true;
      batchToolbar.style.display = 'flex';
      batchCount.textContent = `已选择 ${checkedCount} 个`;
    } else if (batchModeActive) {
      // 批量模式激活后，即使取消全选也保持工具栏显示
      batchToolbar.style.display = 'flex';
      batchCount.textContent = `已选择 0 个`;
    } else {
      batchToolbar.style.display = 'none';
    }
    
    // 更新全选复选框状态
    if (selectAllCb) {
      if (renderedIds.length === 0) {
        selectAllCb.checked = false;
        selectAllCb.indeterminate = false;
      } else if (checkedCount === renderedIds.length) {
        selectAllCb.checked = true;
        selectAllCb.indeterminate = false;
      } else if (checkedCount > 0) {
        selectAllCb.checked = false;
        selectAllCb.indeterminate = true;
      } else {
        selectAllCb.checked = false;
        selectAllCb.indeterminate = false;
      }
    }
  }
  
  // 获取选中的链接ID
  function getSelectedLinkIds() {
    return Array.from(selectedLinkIds);
  }
  
  // 批量移动
  function showBatchMoveDialog() {
    const selectedIds = getSelectedLinkIds();
    if (selectedIds.length === 0) {
      alert('请先选择要移动的链接');
      return;
    }
    
    let options = '<option value="">全局（无分组）</option>';
    allGroups.forEach(group => {
      options += `<option value="${group.id}">${group.name}</option>`;
    });
    
    const dialog = document.createElement('div');
    dialog.className = 'modal show';
    dialog.style.zIndex = '10000';
    dialog.innerHTML = `
      <div class="modal-content" style="max-width: 400px; z-index: 10001;">
        <div class="modal-header">
          <h2>批量移动链接</h2>
          <button class="modal-close" id="batchMoveDialogClose">✕</button>
        </div>
        <div class="modal-body">
          <p style="margin-bottom: 15px; color: var(--text-muted); font-size: 14px;">
            将 ${selectedIds.length} 个链接移动到：
          </p>
          <select id="batchMoveToGroup" style="width: 100%; padding: 10px; border: 2px solid var(--border); border-radius: 6px; font-size: 14px; margin-bottom: 15px; position: relative; z-index: 10002;">
            ${options}
          </select>
          <div style="display: flex; gap: 10px; justify-content: flex-end; position: relative; z-index: 10002;">
            <button class="btn btn-secondary" id="batchMoveDialogCancel">取消</button>
            <button class="btn btn-primary" id="confirmBatchMove" style="cursor: pointer;">确定</button>
          </div>
        </div>
      </div>
    `;
    
    document.body.appendChild(dialog);
    
    // 关闭按钮
    const closeBtn = dialog.querySelector('#batchMoveDialogClose');
    if (closeBtn) {
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dialog.remove();
      });
    }
    
    // 取消按钮
    const cancelBtn = dialog.querySelector('#batchMoveDialogCancel');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        dialog.remove();
      });
    }
    
    // 确定按钮 - 关键修复
    const confirmBtn = dialog.querySelector('#confirmBatchMove');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        
        const selectElement = dialog.querySelector('#batchMoveToGroup');
        const newGroupId = selectElement.value || null;
        
        // 逐个移动链接
        selectedIds.forEach(linkId => {
          const link = allLinks.find(l => l.id === linkId);
          if (link) {
            link.groupId = newGroupId;
          }
        });
        
        // 保存到存储（IndexedDB）
        DB.saveLinks(allLinks).then(() => {
          selectedLinkIds.clear();
          renderLinks();
          dialog.remove();
          updateBatchToolbar();
        });
      });
    }
    
    // 点击背景关闭
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) {
        dialog.remove();
      }
    });
  }
  
  // 批量删除
  async function batchDeleteLinks() {
    const selectedIds = getSelectedLinkIds();
    if (selectedIds.length === 0) return;
    
    if (confirm(`确定要删除这 ${selectedIds.length} 个链接吗？`)) {
      // 直接删除，不调用deleteLink避免重复确认
      allLinks = allLinks.filter(l => !selectedIds.includes(l.id));
      selectedIds.forEach(id => selectedLinkIds.delete(id));
      DB.deleteLinks(selectedIds).then(() => {
        renderLinks();
        updateCount();
        updateBadge();
        updateBatchToolbar();
        DB.deleteSnapshots(selectedIds).then(() => {
          if (isThumbnailMode()) renderLinks();
        });
      });
    }
  }
  
  // 取消选择 - 这是唯一关闭批量工具栏的方式
  function cancelBatchSelection() {
    selectedLinkIds.clear();
    // 同时取消所有分组全选复选框
    document.querySelectorAll('.group-select-all').forEach(cb => {
      cb.checked = false;
      cb.indeterminate = false;
    });
    batchModeActive = false;
    const batchToolbar = document.getElementById('batchToolbar');
    if (batchToolbar) batchToolbar.style.display = 'none';
    const selectAllCb = document.getElementById('batchSelectAllCheckbox');
    if (selectAllCb) {
      selectAllCb.checked = false;
      selectAllCb.indeterminate = false;
    }
  }
  
  // 标记重复链接
  function markDuplicates() {
    const urlMap = {};
    allLinks.forEach(link => {
      if (!urlMap[link.url]) {
        urlMap[link.url] = [];
      }
      urlMap[link.url].push(link.id);
    });
    
    const duplicateIds = [];
    Object.values(urlMap).forEach(ids => {
      if (ids.length > 1) {
        duplicateIds.push(...ids);
      }
    });
    
    if (duplicateIds.length === 0) {
      alert('没有重复的链接');
      return;
    }
    
    // 自动选中所有重复链接
    getRenderedLinkIds().forEach(linkId => {
      if (duplicateIds.includes(linkId)) {
        selectedLinkIds.add(linkId);
      }
    });
    
    updateBatchToolbar();
    alert(`找到 ${duplicateIds.length} 个重复链接，已自动选中`);
  }
  
  // 过滤显示关键字(如：点击重复标签/胶囊标签等)
  function filterByKeyword(keyword) {
    // 如果关键字本身包含空格并且还没有加双引号，则将其包裹在双引号内作为一个整体查询
    if (keyword.includes(' ') && !keyword.startsWith('"') && !keyword.endsWith('"')) {
      keyword = `"${keyword}"`;
    }
    // 将关键字放入搜索框并触发过滤
    searchInput.value = keyword;
    // 保持当前视图不变，只在当前视图内执行过滤
    renderLinks();
    // 滚动到顶部
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  
  // 过滤重复链接（只显示重复的）
  let showingDuplicatesOnly = false;
  function filterDuplicates() {
    showingDuplicatesOnly = !showingDuplicatesOnly;
    
    if (showingDuplicatesOnly) {
      // 计算重复的URL
      const urlMap = {};
      allLinks.forEach(link => {
        if (!urlMap[link.url]) {
          urlMap[link.url] = 0;
        }
        urlMap[link.url]++;
      });
      
      // 隐藏非重复链接
      document.querySelectorAll('.link-card').forEach(card => {
        const linkId = parseInt(card.dataset.linkId);
        const link = allLinks.find(l => l.id === linkId);
        if (link && urlMap[link.url] <= 1) {
          card.style.display = 'none';
        } else {
          card.style.display = '';
        }
      });
      
      document.getElementById('filterDuplicateBtn').textContent = '🔍 显示全部';
    } else {
      // 显示所有链接
      document.querySelectorAll('.link-card').forEach(card => {
        card.style.display = '';
      });
      document.getElementById('filterDuplicateBtn').textContent = '🔍 过滤重复';
    }
  }
  
  // 绑定按钮事件
  const markDuplicateBtn = document.getElementById('markDuplicateBtn');
  const filterDuplicateBtn = document.getElementById('filterDuplicateBtn');
  
  if (markDuplicateBtn) {
    markDuplicateBtn.addEventListener('click', markDuplicates);
  }
  
  if (filterDuplicateBtn) {
    filterDuplicateBtn.addEventListener('click', filterDuplicates);
  }

  function setPreviewDetailLock(locked) {
    document.documentElement.classList.toggle('preview-detail-lock', locked);
    document.body.classList.toggle('preview-detail-lock', locked);
  }

  function hidePreviewModalV2() {
    const modal = document.getElementById('previewModalV2');
    if (modal) {
      modal.classList.remove('show');
      modal.scrollTop = 0;
    }
    setPreviewDetailLock(false);
  }

  function bindPreviewNavOverlay(overlayHost, options = {}) {
    if (!overlayHost) return;

    const {
      canNavigate = false,
      isAtStart = false,
      isAtEnd = false,
      leftSelector = '.preview-nav-overlay-left',
      rightSelector = '.preview-nav-overlay-right',
      widthMode = 'manager',
      boundsSource = overlayHost
    } = options;

    const leftOverlay = overlayHost.querySelector(leftSelector);
    const rightOverlay = overlayHost.querySelector(rightSelector);
    if (!leftOverlay && !rightOverlay) return;

    const clearState = () => {
      leftOverlay?.classList.remove('is-active');
      rightOverlay?.classList.remove('is-active');
    };

    const updateState = (clientX) => {
      const hostRect = overlayHost.getBoundingClientRect();
      const rect = boundsSource?.getBoundingClientRect?.();
      if (!rect || !hostRect) {
        clearState();
        return;
      }
      const navZoneWidth = widthMode === 'export'
        ? Math.min(96, Math.max(56, rect.width * 0.08))
        : Math.min(120, Math.max(72, rect.width * 0.12));

      overlayHost.style.setProperty('--preview-nav-zone-width', `${navZoneWidth}px`);
      overlayHost.style.setProperty('--exp-preview-nav-zone-width', `${navZoneWidth}px`);
      const overlayTop = Math.max(0, rect.top - hostRect.top);
      const overlayHeight = Math.max(0, rect.height);
      leftOverlay?.style.setProperty('top', `${overlayTop}px`);
      leftOverlay?.style.setProperty('height', `${overlayHeight}px`);
      leftOverlay?.style.setProperty('bottom', 'auto');
      rightOverlay?.style.setProperty('top', `${overlayTop}px`);
      rightOverlay?.style.setProperty('height', `${overlayHeight}px`);
      rightOverlay?.style.setProperty('bottom', 'auto');

      if (!canNavigate || clientX < rect.left || clientX > rect.right) {
        clearState();
        return;
      }

      const leftBoundary = rect.left + navZoneWidth;
      const rightBoundary = rect.right - navZoneWidth;
      leftOverlay?.classList.toggle('is-active', !isAtStart && clientX <= leftBoundary);
      rightOverlay?.classList.toggle('is-active', !isAtEnd && clientX >= rightBoundary);
    };

    // mousemove 频率极高，而 updateState 会读 getBoundingClientRect（强制布局）。
    // 列表有数千张卡时一次完整布局可达数百毫秒，不节流会把主线程占满导致页面假死。
    let navRafId = 0;
    let navLastClientX = -1;
    const scheduleNavUpdate = (clientX) => {
      navLastClientX = clientX;
      if (navRafId) return;
      navRafId = requestAnimationFrame(() => {
        navRafId = 0;
        updateState(navLastClientX);
      });
    };
    overlayHost.addEventListener('mousemove', (e) => scheduleNavUpdate(e.clientX));
    overlayHost.addEventListener('mouseleave', () => {
      if (navRafId) {
        cancelAnimationFrame(navRafId);
        navRafId = 0;
      }
      clearState();
    });
    if (boundsSource && !boundsSource.complete) {
      boundsSource.addEventListener('load', () => {
        updateState(-1);
        clearState();
      }, { once: true });
    }
    updateState(-1);
    clearState();
  }
  
  // 显示大图预览弹窗
  function showPreviewModalV2(options, legacyClickPoint) {
    const config = typeof options === 'string'
      ? { mode: 'simple', dataUrl: options, clickPoint: legacyClickPoint }
      : (options || {});
    const {
      mode = 'simple',
      dataUrl,
      clickPoint = null,
      link = null,
      index = null,
      visited = null,
      preserveGallery = false,
      preserveScrollTop = null
    } = config;

    if (!dataUrl) return;

    if (!preserveGallery && link) {
      previewGalleryState = buildPreviewGalleryItems(link, index, visited);
    } else if (!preserveGallery && !link) {
      previewGalleryState = { items: [], currentIndex: -1 };
    }

    let modal = document.getElementById('previewModalV2');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'previewModalV2';
      modal.className = 'preview-modal preview-modal-detail';
      modal.style.zIndex = '20010';
      document.body.appendChild(modal);
    }

    const detailHtml = mode === 'detail' && link
      ? buildPreviewCardDetailHtml(link, index, visited)
      : '';
    const canNavigate = previewGalleryState.currentIndex >= 0 && previewGalleryState.items.length > 1;
    const isAtStart = !canNavigate || previewGalleryState.currentIndex <= 0;
    const isAtEnd = !canNavigate || previewGalleryState.currentIndex >= previewGalleryState.items.length - 1;

    modal.innerHTML = `
      <div class="preview-scroll-layer">
        <div class="preview-shell ${mode === 'detail' ? 'detail' : 'simple'}">
          <div class="preview-media-section">
            <div class="preview-nav-overlay preview-nav-overlay-left${isAtStart ? ' is-disabled' : ''}" aria-hidden="true"></div>
            <div class="preview-nav-overlay preview-nav-overlay-right${isAtEnd ? ' is-disabled' : ''}" aria-hidden="true"></div>
            <div class="preview-container preview-image-frame">
              <img src="${dataUrl}" alt="快照预览" decoding="async">
            </div>
          </div>
          ${detailHtml ? `<div class="preview-detail-section">${detailHtml}</div>` : ''}
        </div>
      </div>
    `;

    const scrollLayer = modal.querySelector('.preview-scroll-layer');
    const shell = modal.querySelector('.preview-shell');
    const mediaSection = modal.querySelector('.preview-media-section');
    const container = modal.querySelector('.preview-container');
    const imageFrame = modal.querySelector('.preview-image-frame');
    const previewImage = modal.querySelector('.preview-container img');
    bindPreviewNavOverlay(mediaSection, {
      canNavigate,
      isAtStart,
      isAtEnd,
      widthMode: 'manager',
      boundsSource: previewImage
    });
    modal.onclick = async (e) => {
      if (isPreviewInteractiveTarget(e.target)) return;

        const clickX = typeof e.clientX === 'number' ? e.clientX : 0;
        const imageZoneTarget = e.target instanceof Element ? e.target.closest('.preview-image-frame') : null;
        const activeRect = imageZoneTarget
          ? imageFrame?.getBoundingClientRect?.()
          : shell?.getBoundingClientRect?.();
        const baseLeft = activeRect?.left ?? 0;
        const baseWidth = activeRect?.width ?? (window.innerWidth || document.documentElement.clientWidth || 1);
        const navZoneWidth = Math.min(120, Math.max(72, baseWidth * 0.12));
        const leftBoundary = baseLeft + navZoneWidth;
        const rightBoundary = baseLeft + baseWidth - navZoneWidth;

      if (canNavigate && clickX <= leftBoundary && !isAtStart) {
        await navigatePreviewGallery(-1);
        return;
      }

      if (canNavigate && clickX >= rightBoundary && !isAtEnd) {
        await navigatePreviewGallery(1);
        return;
      }

      hidePreviewModalV2();
    };

    const marker = createSnapshotMarker(clickPoint);
    if (marker && container) {
      marker.style.width = '20px';
      marker.style.height = '20px';
      container.appendChild(marker);
      positionMarkerOnRenderedImage(marker, clickPoint, previewImage, container);
    }

    if (mode === 'detail' && link) {
      const previewUrl = modal.querySelector('.preview-detail-link');
      if (previewUrl) {
        previewUrl.addEventListener('mousedown', (e) => {
          if (e.button === 0 || e.button === 1) {
            recordVisit(link.url);
          }
        });
      }

      modal.querySelectorAll('.preview-detail-card .link-tag, .preview-detail-card .utags-tag').forEach(tagEl => {
        bindTagAction(tagEl);
      });

      modal.querySelectorAll('.preview-detail-card .group-badge[data-group-name]').forEach(badgeEl => {
        badgeEl.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const groupName = e.currentTarget.dataset.groupName;
          if (groupName) {
            hidePreviewModalV2();
            filterByKeyword(groupName);
          }
        });
      });

      const dupBadge = modal.querySelector('.preview-detail-card .duplicate-badge');
      if (dupBadge) {
        dupBadge.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const dupUrl = dupBadge.dataset.duplicateUrl;
          if (dupUrl) {
            hidePreviewModalV2();
            filterByKeyword(dupUrl);
          }
        });
      }

      const detailCopyBtn = modal.querySelector('.preview-detail-card [data-action="copy-card-url"]');
      if (detailCopyBtn) {
        detailCopyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(link.url);
            const oldText = detailCopyBtn.textContent;
            detailCopyBtn.textContent = '已复制';
            setTimeout(() => {
              detailCopyBtn.textContent = oldText;
            }, 1200);
          } catch (err) {
            console.error('复制链接失败:', err);
          }
        });
      }

      const editCardBtn = modal.querySelector('.preview-detail-card [data-action="edit-card-tags"]');
      if (editCardBtn) {
        editCardBtn.addEventListener('click', () => {
          const scrollTop = modal.querySelector('.preview-scroll-layer')?.scrollTop || 0;
          showTagDialog(link.id, {
            zIndex: 25000,
            afterSave: (updatedLink) => {
              const visited = getVisitedLinks();
              showPreviewModalV2({
                mode: 'detail',
                dataUrl,
                clickPoint: updatedLink.clickPoint,
                link: updatedLink,
                index,
                visited,
                preserveGallery: true,
                preserveScrollTop: scrollTop
              });
            }
          });
        });
      }

      const moveCardBtn = modal.querySelector('.preview-detail-card [data-action="move-card-group"]');
      if (moveCardBtn) {
        moveCardBtn.addEventListener('click', () => {
          hidePreviewModalV2();
          showMoveDialog(link.id);
        });
      }

      const deleteBtn = modal.querySelector('.preview-detail-card [data-action="delete-card-link"]');
      if (deleteBtn) {
        deleteBtn.addEventListener('click', () => {
          hidePreviewModalV2();
          deleteLink(link.id);
        });
      }
    }

    setPreviewDetailLock(true);
    modal.classList.add('show');
    requestAnimationFrame(() => {
      if (scrollLayer) {
        scrollLayer.scrollTop = Number.isFinite(preserveScrollTop) ? preserveScrollTop : 0;
      }
    });
  }

  function showPreviewModal(dataUrl, clickPoint) {
    const config = typeof dataUrl === 'string'
      ? { mode: 'simple', dataUrl, clickPoint }
      : (dataUrl || {});
    const mode = config.mode || 'simple';
    const finalDataUrl = config.dataUrl;
    const finalClickPoint = config.clickPoint || clickPoint || null;
    const previewLink = config.link || null;
    const previewIndex = config.index || null;
    const previewVisited = config.visited || null;
    if (!finalDataUrl) return;

    let modal = document.getElementById('previewModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'previewModal';
      modal.className = 'preview-modal';
      modal.style.zIndex = '20000';
      document.body.appendChild(modal);
      
      // 监听 Esc 键关闭
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && modal.classList.contains('show')) {
          modal.classList.remove('show');
        }
      });
    }

    // 每次显示都重新构建内部结构，确保容器和点击监听器是最新的
    modal.innerHTML = `
      <div class="preview-container" style="position: relative; display: inline-block; line-height: 0; max-width: 95vw; max-height: 95vh;">
        <img id="previewImage" src="${dataUrl}" alt="预览大图" decoding="async" style="max-width: 100%; max-height: 100%; display: block; border-radius: 8px; box-shadow: 0 0 30px rgba(0,0,0,0.5); background: white;">
      </div>
    `;
    
    modal.onclick = () => {
      modal.classList.remove('show');
    };

    const container = modal.querySelector('.preview-container');
    const previewImage = modal.querySelector('#previewImage');
    
    // 添加点击位置标记
    if (clickPoint) {
      const marker = createSnapshotMarker(clickPoint);
      if (marker) {
        marker.style.width = '20px';
        marker.style.height = '20px';
        container.appendChild(marker);
        positionMarkerOnRenderedImage(marker, clickPoint, previewImage, container);
      }
    }
    
    modal.classList.add('show');
  }

  // 快捷键支持：按下 Esc 关闭预览
  window.addEventListener('keydown', (e) => {
    const modalV2 = document.getElementById('previewModalV2');
    if (modalV2 && modalV2.classList.contains('show')) {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navigatePreviewGallery(-1);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigatePreviewGallery(1);
        return;
      }
    }

    if (e.key === 'Escape') {
      const modal = document.getElementById('previewModal');
      if (modal && modal.classList.contains('show')) {
        modal.classList.remove('show');
      }
      const modalV2 = document.getElementById('previewModalV2');
      if (modalV2 && modalV2.classList.contains('show')) {
        hidePreviewModalV2();
      }
    }
  });

  // 初始加载：恢复视图tab的激活状态
  (function restoreActiveTab() {
    const validViews = new Set(['all', 'byGroup', 'byDomain', 'byNote', 'byFavorite', 'unvisited', 'byDate']);
    if (!validViews.has(currentView)) {
      currentView = 'all';
      localStorage.setItem('currentView', currentView);
    }
    if (!['card', 'thumb'].includes(currentDisplayMode)) {
      currentDisplayMode = 'card';
      localStorage.setItem('currentDisplayMode', currentDisplayMode);
    }
    syncViewTabState();
  })();

  loadLinks();
});
