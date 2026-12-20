'use strict';

const loginCard = document.querySelector('#login-card');
const adminApp = document.querySelector('#admin-app');
const loginMessage = document.querySelector('#login-message');
const content = document.querySelector('#admin-content');
const toast = document.querySelector('#toast');
const tabs = document.querySelector('#admin-tabs');
const countyPicker = document.querySelector('#admin-county-picker');
const townPicker = document.querySelector('#admin-town-picker');
const DEFAULT_TOWN_ID = 'dewitt-ar';
let currentTownId = new URLSearchParams(window.location.search).get('town') || DEFAULT_TOWN_ID;
let currentCountyId = new URLSearchParams(window.location.search).get('county') || '';
let towns = [];
let counties = [];
let currentTab = 'queue';
let csrfToken = '';
let data = { posts: [], reports: [], activity: [] };
let toastTimer;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3000);
}
function formatDate(value) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
function boardUrl(townId, countyId = currentCountyId) {
  const params = new URLSearchParams();
  if (townId !== DEFAULT_TOWN_ID) params.set('town', townId);
  const town = towns.find((item) => item.id === townId);
  const mappedCounties = town ? (town.counties || []).map((item) => item.id) : [];
  if (town && town.boardType !== 'county' && mappedCounties.length > 1 && mappedCounties.includes(countyId)) {
    params.set('county', countyId);
  }
  const query = params.toString();
  return query ? '/?' + query : '/';
}
function adminUrl(townId, countyId = currentCountyId) {
  const publicUrl = boardUrl(townId, countyId);
  return publicUrl === '/' ? '/admin' : '/admin' + publicUrl;
}
function boardsForCounty(countyId) {
  return towns.filter((item) => (item.counties || []).some((county) => county.id === countyId));
}
function renderTownPicker(countyId, preferredTownId) {
  const localBoards = boardsForCounty(countyId);
  const countyBoard = localBoards.find((item) => item.boardType === 'county');
  const communities = localBoards.filter((item) => item.boardType !== 'county');
  const groups = [];
  if (countyBoard) {
    const group = document.createElement('optgroup');
    group.label = 'County board';
    const option = document.createElement('option');
    option.value = countyBoard.id;
    option.textContent = 'County-wide board';
    group.append(option);
    groups.push(group);
  }
  if (communities.length) {
    const group = document.createElement('optgroup');
    group.label = 'Communities';
    for (const item of communities) {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.name;
      group.append(option);
    }
    groups.push(group);
  }
  townPicker.replaceChildren(...groups);
  const selected = localBoards.find((item) => item.id === preferredTownId) || countyBoard || communities[0];
  if (!selected) throw new Error('No community boards are listed for this county.');
  townPicker.value = selected.id;
  return selected;
}
function updateAdminTown(town) {
  const label = town.boardType === 'county' ? town.name : town.name + ', Arkansas';
  document.querySelector('#admin-town-label').textContent = 'PRIVATE ADMIN PAGE · ' + label.toUpperCase();
  document.querySelector('#public-board-link').href = boardUrl(town.id, currentCountyId);
  document.querySelector('#admin-back-board').href = boardUrl(town.id, currentCountyId);
}
async function loadTownPicker() {
  const result = await requestJson('/api/towns');
  towns = result.towns || [];
  counties = result.counties || [];
  let town = towns.find((item) => item.id === currentTownId);
  if (!town) {
    currentTownId = DEFAULT_TOWN_ID;
    town = towns.find((item) => item.id === currentTownId);
    const url = new URL(window.location.href);
    url.searchParams.delete('town');
    url.searchParams.delete('county');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  if (!town) throw new Error('No town boards are available.');
  const mappedCounties = town.counties || [];
  const requestedCountyId = new URLSearchParams(window.location.search).get('county');
  currentCountyId = mappedCounties.some((item) => item.id === requestedCountyId)
    ? requestedCountyId
    : (mappedCounties[0] && mappedCounties[0].id) || (counties[0] && counties[0].id) || '';
  if (!currentCountyId) throw new Error('No county information is available for these boards.');
  countyPicker.replaceChildren(...counties.map((item) => {
    const option = document.createElement('option');
    option.value = item.id;
    option.textContent = item.name + ' County';
    return option;
  }));
  countyPicker.value = currentCountyId;
  town = renderTownPicker(currentCountyId, town.id);
  currentTownId = town.id;
  updateAdminTown(town);
  window.history.replaceState(null, '', adminUrl(currentTownId, currentCountyId));
  return town;
}
function switchAdminBoard(town) {
  if (!town) return;
  currentTownId = town.id;
  const mappedCounties = (town.counties || []).map((item) => item.id);
  if (!mappedCounties.includes(currentCountyId)) currentCountyId = mappedCounties[0] || counties[0].id;
  countyPicker.value = currentCountyId;
  town = renderTownPicker(currentCountyId, town.id);
  currentTownId = town.id;
  updateAdminTown(town);
  window.history.replaceState(null, '', adminUrl(currentTownId, currentCountyId));
  currentTab = 'queue';
  if (!adminApp.hidden) loadAdminData().catch((error) => showToast(error.message));
}
async function requestJson(url, options = {}) {
  const parsed = new URL(url, window.location.origin);
  const townScoped = parsed.pathname === '/api/admin/data' || parsed.pathname.startsWith('/api/admin/posts/') || parsed.pathname.startsWith('/api/admin/reports/');
  if (townScoped) parsed.searchParams.set('town', currentTownId);
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (options.method === 'PATCH' || (options.method === 'POST' && url.includes('/logout'))) headers['X-CSRF-Token'] = csrfToken;
  const response = await fetch(parsed.pathname + parsed.search, { ...options, headers });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  if (result.csrfToken) csrfToken = result.csrfToken;
  if (Array.isArray(result.posts) && Array.isArray(result.activity)) data = result;
  return result;
}
countyPicker.addEventListener('change', () => {
  currentCountyId = countyPicker.value;
  const localBoards = boardsForCounty(currentCountyId);
  const next = localBoards.find((item) => item.boardType === 'county') || localBoards[0];
  switchAdminBoard(next);
});
townPicker.addEventListener('change', () => {
  switchAdminBoard(towns.find((item) => item.id === townPicker.value));
});
function updateCounts() {
  const pendingPosts = data.posts.filter((post) => post.status === 'pending').length;
  const pendingReplies = data.posts.reduce((sum, post) => sum + post.replies.filter((reply) => reply.status === 'pending').length, 0);
  const openReports = data.reports.filter((report) => report.status === 'open').length;
  document.querySelector('#queue-count').textContent = pendingPosts + pendingReplies || '';
  document.querySelector('#report-count').textContent = openReports || '';
  document.querySelector('#stats').replaceChildren(
    statCard('Waiting for review', String(pendingPosts + pendingReplies)),
    statCard('Open reports', String(openReports)),
    statCard('Activity records', String(data.activity.length))
  );
}
function statCard(label, value) {
  const card = el('div', 'stat-card');
  card.append(el('span', '', label), el('strong', '', value));
  return card;
}
function actionButton(label, action, className = 'button button-outline button-small') {
  const button = el('button', className, label);
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}
function statusPill(status) { return el('span', 'status-pill status-' + status, status); }
function moderationActions(endpoint, status) {
  const actions = el('div', 'moderation-actions');
  if (status === 'pending' || status === 'hidden') actions.append(actionButton(status === 'pending' ? 'Approve' : 'Restore', () => moderate(endpoint, status === 'pending' ? 'approve' : 'restore'), 'button button-dark button-small'));
  if (status === 'published') actions.append(actionButton('Hide', () => moderate(endpoint, 'hide')));
  if (status !== 'removed') actions.append(actionButton('Remove', () => moderate(endpoint, 'remove'), 'button button-danger button-small'));
  if (status === 'removed') actions.append(actionButton('Restore', () => moderate(endpoint, 'restore')));
  return actions;
}
async function moderate(endpoint, action) {
  try {
    data = await requestJson(endpoint, { method: 'PATCH', body: JSON.stringify({ action }) });
    render();
    showToast('The moderation action was saved and logged.');
  } catch (error) { showToast(error.message); }
}
function postCard(post, queueOnly = false) {
  const card = el('article', 'admin-post-card');
  const header = el('div', 'admin-post-header');
  const meta = el('div', 'admin-meta');
  meta.append(el('span', 'category-label', post.category), statusPill(post.status));
  header.append(meta, el('time', 'post-date', formatDate(post.createdAt)));
  card.append(header, el('h3', '', post.title), el('p', 'admin-post-body', post.body));
  card.append(moderationActions('/api/admin/posts/' + encodeURIComponent(post.id), post.status));
  const replies = queueOnly ? post.replies.filter((reply) => reply.status === 'pending') : post.replies;
  for (const reply of replies) {
    const replyCard = el('div', 'admin-reply status-border-' + reply.status);
    const replyHead = el('div', 'admin-meta');
    replyHead.append(el('strong', '', 'Anonymous reply'), statusPill(reply.status), el('time', 'post-date', formatDate(reply.createdAt)));
    replyCard.append(replyHead, el('p', '', reply.body));
    replyCard.append(moderationActions('/api/admin/posts/' + encodeURIComponent(post.id) + '/replies/' + encodeURIComponent(reply.id), reply.status));
    card.append(replyCard);
  }
  return card;
}
function emptyState(title, description) {
  const box = el('div', 'empty-card admin-empty');
  box.append(el('span', 'empty-star', '✳'), el('h3', '', title), el('p', '', description));
  return box;
}
function renderQueue() {
  const pending = data.posts.filter((post) => post.status === 'pending').map((post) => postCard(post, true));
  for (const post of data.posts.filter((item) => item.status === 'published')) {
    const replies = post.replies.filter((reply) => reply.status === 'pending');
    if (replies.length) pending.push(postCard({ ...post, replies }, true));
  }
  if (!pending.length) return emptyState('You’re all caught up.', 'New posts and replies will show here for review.');
  const list = document.createDocumentFragment();
  for (const card of pending) list.append(card);
  return list;
}
function renderBoard() {
  if (!data.posts.length) return emptyState('No conversations yet.', 'The board is ready for its first neighbor post.');
  const list = document.createDocumentFragment();
  for (const post of data.posts.slice().reverse()) list.append(postCard(post));
  return list;
}
function renderReports() {
  const reports = data.reports.filter((report) => report.status === 'open');
  if (!reports.length) return emptyState('No open reports.', 'Community reports will show up here.');
  const list = document.createDocumentFragment();
  for (const report of reports.slice().reverse()) {
    const card = el('article', 'report-card');
    const post = data.posts.find((item) => item.id === report.threadId);
    const target = report.targetType === 'reply' ? (post && post.replies.find((reply) => reply.id === report.targetId)) : post;
    card.append(el('div', 'admin-meta', report.reason + ' · ' + formatDate(report.createdAt)));
    card.append(el('h3', '', target ? (report.targetType === 'reply' ? 'Reply in: ' + post.title : post.title) : 'Removed discussion'));
    if (target && report.targetType === 'reply') card.append(el('p', 'admin-post-body', target.body));
    card.append(el('p', 'report-note', 'Filed anonymously. No reporter identity or network address is recorded.'));
    card.append(actionButton('Mark resolved', () => moderate('/api/admin/reports/' + encodeURIComponent(report.id), 'resolve'), 'button button-dark button-small'));
    list.append(card);
  }
  return list;
}
function renderActivity() {
  if (!data.activity.length) return emptyState('No activity recorded yet.', 'Board and admin actions are recorded here.');
  const list = el('div', 'activity-list');
  for (const item of data.activity) {
    const row = el('article', 'activity-row');
    const details = el('div', 'activity-details');
    details.append(el('p', '', item.summary), el('div', 'activity-meta', item.actor + ' · ' + item.type + ' · ' + formatDate(item.occurredAt)));
    row.append(el('span', 'activity-marker', '•'), details);
    list.append(row);
  }
  return list;
}
function render() {
  const openCount = data.reports.filter((item) => item.status === 'open').length;
  const pendingCount = data.posts.filter((post) => post.status === 'pending').length + data.posts.reduce((n, post) => n + post.replies.filter((reply) => reply.status === 'pending').length, 0);
  document.querySelector('#queue-count').textContent = pendingCount || '';
  document.querySelector('#report-count').textContent = openCount || '';
  document.querySelector('#stats').replaceChildren(statCard('Waiting for review', String(pendingCount)), statCard('Open reports', String(openCount)), statCard('Activity records', String(data.activity.length)));
  content.replaceChildren(currentTab === 'queue' ? renderQueue() : currentTab === 'board' ? renderBoard() : currentTab === 'reports' ? renderReports() : renderActivity());
  tabs.querySelectorAll('button').forEach((button) => {
    const active = button.dataset.tab === currentTab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
}
async function loadAdminData() {
  data = await requestJson('/api/admin/data');
  if (data.town) updateAdminTown(data.town);
  render();
}
tabs.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-tab]');
  if (!button) return;
  currentTab = button.dataset.tab;
  render();
});
document.querySelector('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  submit.disabled = true;
  loginMessage.textContent = '';
  try {
    const password = new FormData(form).get('password');
    await requestJson('/api/admin/login', { method: 'POST', body: JSON.stringify({ password }) });
    loginCard.hidden = true;
    adminApp.hidden = false;
    await loadAdminData();
  } catch (error) { loginMessage.textContent = error.message; }
  finally { submit.disabled = false; }
});
document.querySelector('#logout').addEventListener('click', async () => {
  try {
    await requestJson('/api/admin/logout', { method: 'POST', body: '{}' });
    csrfToken = '';
    adminApp.hidden = true;
    loginCard.hidden = false;
    showToast('You have signed out.');
  } catch (error) { showToast(error.message); }
});
async function initialize() {
  try {
    await loadTownPicker();
    const session = await requestJson('/api/admin/session');
    csrfToken = session.csrfToken || '';
    if (session.authenticated) { adminApp.hidden = false; await loadAdminData(); }
    else loginCard.hidden = false;
  } catch { loginCard.hidden = false; }
}
initialize();