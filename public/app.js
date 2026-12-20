'use strict';

const feed = document.querySelector('#feed');
const filters = document.querySelector('#filters');
const search = document.querySelector('#search');
const count = document.querySelector('#board-count');
const toast = document.querySelector('#toast');
const composer = document.querySelector('#composer-section');
const countyPicker = document.querySelector('#county-picker');
const townPicker = document.querySelector('#town-picker');
const DEFAULT_TOWN_ID = 'dewitt-ar';
let currentTownId = new URLSearchParams(window.location.search).get('town') || DEFAULT_TOWN_ID;
let currentCountyId = new URLSearchParams(window.location.search).get('county') || '';
let towns = [];
let counties = [];
const categories = ['All conversations', 'Community', 'Question', 'Events', 'Lost & found', 'Local business'];
let posts = [];
let selectedCategory = 'All conversations';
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
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3400);
}
function relativeDate(value) {
  const date = new Date(value);
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes + ' min ago';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' hr' + (hours === 1 ? '' : 's') + ' ago';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function renderFilters() {
  filters.replaceChildren();
  for (const category of categories) {
    const button = el('button', 'filter-chip' + (selectedCategory === category ? ' active' : ''), category);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(selectedCategory === category));
    button.addEventListener('click', () => { selectedCategory = category; renderFilters(); renderFeed(); });
    filters.append(button);
  }
}
function renderReplies(post, container) {
  for (const reply of post.replies) {
    const item = el('div', 'reply-item');
    const meta = el('div', 'reply-meta');
    meta.append(el('span', 'anonymous-label', 'ANONYMOUS NEIGHBOR'), el('span', '', relativeDate(reply.createdAt)));
    item.append(meta, el('p', 'reply-body', reply.body));
    const report = el('button', 'text-button reply-report', 'Report');
    report.type = 'button';
    report.addEventListener('click', () => reportItem('/api/posts/' + encodeURIComponent(post.id) + '/replies/' + encodeURIComponent(reply.id) + '/report'));
    item.append(report);
    container.append(item);
  }
}
function renderFeed() {
  const query = search.value.trim().toLocaleLowerCase();
  const shown = posts.filter((post) => {
    const categoryMatch = selectedCategory === 'All conversations' || post.category === selectedCategory;
    const textMatch = !query || (post.title + ' ' + post.body).toLocaleLowerCase().includes(query);
    return categoryMatch && textMatch;
  });
  count.textContent = posts.length + ' ' + (posts.length === 1 ? 'conversation' : 'conversations');
  feed.replaceChildren();
  if (!shown.length) {
    const empty = el('div', 'empty-card');
    empty.append(el('span', 'empty-star', '✳'), el('h3', '', posts.length ? 'Nothing in this corner yet.' : 'The first conversation starts here.'), el('p', '', posts.length ? 'Try another category or search.' : 'Ask a question, share something useful, or let neighbors know what is happening. Posts are reviewed before they appear.'));
    if (!posts.length) {
      const button = el('button', 'button button-dark', 'Write the first post →');
      button.type = 'button';
      button.addEventListener('click', openComposer);
      empty.append(button);
    }
    feed.append(empty);
    return;
  }
  for (const post of shown) {
    const article = el('article', 'post-card');
    const top = el('div', 'post-topline');
    top.append(el('span', 'category-label', post.category), el('span', 'post-date', relativeDate(post.createdAt)));
    article.append(top, el('h3', 'post-title', post.title), el('p', 'post-body', post.body));
    const replyList = el('div', 'reply-list');
    renderReplies(post, replyList);
    if (post.replies.length) article.append(replyList);
    const actions = el('div', 'post-actions');
    const replyButton = el('button', 'text-button', '↩ Reply' + (post.replies.length ? ' · ' + post.replies.length : ''));
    replyButton.type = 'button';
    replyButton.addEventListener('click', () => openReplyForm(post, article));
    const reportButton = el('button', 'text-button', 'Report');
    reportButton.type = 'button';
    reportButton.addEventListener('click', () => reportItem('/api/posts/' + encodeURIComponent(post.id) + '/report'));
    actions.append(replyButton, reportButton);
    article.append(actions);
    feed.append(article);
  }
}
function openComposer() {
  composer.hidden = false;
  composer.scrollIntoView({ behavior: 'smooth', block: 'start' });
  composer.querySelector('select').focus({ preventScroll: true });
}
function makeReportForm(endpoint) {
  const form = el('form', 'report-form');
  const label = el('label', '', 'Why are you reporting this?');
  const select = document.createElement('select');
  select.name = 'reason';
  select.required = true;
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Choose one';
  select.append(placeholder);
  for (const reason of ['Spam', 'Harassment', 'Private information', 'Other']) {
    const option = document.createElement('option');
    option.value = reason;
    option.textContent = reason;
    select.append(option);
  }
  label.append(select);
  const submit = el('button', 'button button-outline button-small', 'Send report');
  submit.type = 'submit';
  const cancel = el('button', 'text-button', 'Cancel');
  cancel.type = 'button';
  cancel.addEventListener('click', () => form.closest('.report-overlay').remove());
  form.append(label, submit, cancel);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await requestJson(endpoint, { method: 'POST', body: JSON.stringify({ reason: select.value }) });
      showToast('Thanks. Your report was sent to the moderators.');
      form.closest('.report-overlay').remove();
    } catch (error) { showToast(error.message); submit.disabled = false; }
  });
  return form;
}
function reportItem(endpoint) {
  const existing = document.querySelector('.report-overlay');
  if (existing) existing.remove();
  const overlay = el('div', 'report-overlay');
  const dialog = el('section', 'report-dialog');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-label', 'Report content');
  dialog.append(el('h3', '', 'Let the moderators know'), el('p', '', 'Reports are anonymous. Choose the closest reason.'), makeReportForm(endpoint));
  overlay.append(dialog);
  overlay.addEventListener('click', (event) => { if (event.target === overlay) overlay.remove(); });
  document.body.append(overlay);
  dialog.querySelector('select').focus();
}
function openReplyForm(post, article) {
  const prior = article.querySelector('.reply-composer');
  if (prior) { prior.remove(); return; }
  const form = el('form', 'reply-composer');
  const label = el('label', '', 'Reply anonymously');
  const textarea = document.createElement('textarea');
  textarea.name = 'body';
  textarea.rows = 3;
  textarea.maxLength = 700;
  textarea.minLength = 2;
  textarea.required = true;
  textarea.placeholder = 'Keep it kind and leave out private details.';
  label.append(textarea);
  const submit = el('button', 'button button-dark button-small', 'Send for review →');
  submit.type = 'submit';
  const message = el('span', 'form-message');
  form.append(label, submit, message);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try {
      const body = new FormData(form).get('body');
      const result = await requestJson('/api/posts/' + encodeURIComponent(post.id) + '/replies', { method: 'POST', body: JSON.stringify({ body }) });
      form.replaceChildren(el('p', 'success-note', result.message));
    } catch (error) { message.textContent = error.message; submit.disabled = false; }
  });
  article.append(form);
  textarea.focus();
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
function updateTownCopy(town) {
  const place = town.boardType === 'county' ? 'residents across ' + town.name : town.name;
  const location = town.name + ', ' + town.region;
  document.querySelector('#town-name').textContent = town.name + '?';
  document.querySelector('#town-card-title').textContent = location;
  document.querySelector('#footer-town').textContent = 'A community board for ' + place + ', ' + town.region + '.';
  document.querySelector('#admin-link').href = adminUrl(town.id, currentCountyId);
  document.title = 'Topix2 — ' + location;
  document.querySelector('meta[name="description"]').content = 'An anonymous community message board for ' + place + ', ' + town.region + '.';
  const loading = document.querySelector('#loading-card');
  if (loading) loading.textContent = 'Opening the ' + town.name + ' board…';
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
  updateTownCopy(town);
  window.history.replaceState(null, '', boardUrl(currentTownId, currentCountyId));
  return town;
}
countyPicker.addEventListener('change', () => {
  currentCountyId = countyPicker.value;
  const localBoards = boardsForCounty(currentCountyId);
  const next = localBoards.find((item) => item.boardType === 'county') || localBoards[0];
  if (next) window.location.assign(boardUrl(next.id, currentCountyId));
});
townPicker.addEventListener('change', () => {
  window.location.assign(boardUrl(townPicker.value, currentCountyId));
});
async function requestJson(url, options = {}) {
  const parsed = new URL(url, window.location.origin);
  if (parsed.pathname === '/api/posts' || parsed.pathname.startsWith('/api/posts/')) {
    parsed.searchParams.set('town', currentTownId);
  }
  const response = await fetch(parsed.pathname + parsed.search, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}) } });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result;
}

document.querySelector('#open-composer').addEventListener('click', openComposer);
document.querySelector('#close-composer').addEventListener('click', () => { composer.hidden = true; });
document.querySelector('#post-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  const message = document.querySelector('#post-message');
  submit.disabled = true;
  message.textContent = '';
  try {
    const data = Object.fromEntries(new FormData(form).entries());
    const result = await requestJson('/api/posts', { method: 'POST', body: JSON.stringify(data) });
    form.reset();
    message.textContent = result.message;
    showToast(result.message);
  } catch (error) { message.textContent = error.message; }
  finally { submit.disabled = false; }
});
search.addEventListener('input', renderFeed);
async function loadBoard() {
  try {
    const town = await loadTownPicker();
    const result = await requestJson('/api/posts');
    posts = result.posts;
    updateTownCopy(result.town || town);
    renderFilters();
    renderFeed();
  } catch {
    feed.replaceChildren(el('div', 'empty-card', 'The board could not load right now. Refresh the page to try again.'));
  }
}
renderFilters();
loadBoard();