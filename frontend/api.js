// Shared by every page: token storage, API calls, nav Sign In / Sign Out
const Auth = {
  get token() { return localStorage.getItem('wt_token'); },
  set(token, user) { localStorage.setItem('wt_token', token); localStorage.setItem('wt_user', JSON.stringify(user)); },
  clear() { localStorage.removeItem('wt_token'); localStorage.removeItem('wt_user'); }
};

let API_BASE = null;

async function getApiBase() {
  if (API_BASE !== null) return API_BASE;
  try {
    const cfg = await (await fetch('/config')).json();
    API_BASE = (cfg.apiBase || '').replace(/\/+$/, '');
  } catch {
    API_BASE = '';
  }
  return API_BASE;
}

async function api(path, { method = 'GET', body } = {}) {
  if (body) {
    const payload = JSON.stringify(body);
    if (payload.length > 64 * 1024) throw new Error('Request is too large. Please shorten your input.');

    const dangerousText = /(<\s*script\b|<\/?\s*(iframe|object|embed)\b|javascript\s*:|data\s*:\s*text\/html|on\w+\s*=|(?:<\?php)|(?:\beval\s*\(|new\s+Function\s*\(|<%)/i;
    const sqlInjection = /(?:\bunion\s+(?:all\s+)?select\b|(?:;\s*)(?:drop|alter|truncate|delete|insert|update)\b|--(?:\s|$)|\/\*|\b(?:or|and)\s+\d+\s*=\s*\d+)/i;
    function inspect(value, key) {
      if (typeof value === 'string') {
        if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
          throw new Error('Input contains unsupported control characters.');
        }
        if (key !== 'password' && (dangerousText.test(value) || sqlInjection.test(value))) {
          throw new Error('Input contains content that is not allowed.');
        }
      } else if (Array.isArray(value)) {
        value.forEach((item) => inspect(item));
      } else if (value && typeof value === 'object') {
        Object.entries(value).forEach(([childKey, childValue]) => inspect(childValue, childKey));
      }
    }
    inspect(body);
  }
  const base = await getApiBase();
  if (!base) {
    throw new Error('API_BASE is not set. Add it to the Web App settings (ending in /api).');
  }

  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (Auth.token) headers.Authorization = 'Bearer ' + Auth.token;

  let res;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    res = await fetch(base + path, { method, headers, signal: ctl.signal, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new Error(e.name === 'AbortError'
      ? 'The server took too long to respond. The API may be waking up, so try again in a moment.'
      : "Can't reach the API server. Check API_BASE and CORS settings.");
  } finally { clearTimeout(timer); }
  const data = await res.json().catch(() => ({}));

  if (res.status === 401 && Auth.token) { Auth.clear(); goToLogin(); }   // expired session
  if (!res.ok) throw new Error(data.error || explain(res.status));
  return data;
}

// Plain-English reasons when the response has no message of its own
function explain(status) {
  if (status === 401 || status === 403) return 'The website could not authenticate to the API. Check the FUNCTION_KEY setting on the Web App.';
  if (status === 404) return 'API not found. Check API_BASE on the Web App and that the Function App is deployed.';
  if (status >= 500) return 'The API is not responding (error ' + status + '). Check the Function App settings and its logs.';
  return 'Request failed (error ' + status + ').';
}

function goToLogin() {
  location.href = 'login.html?next=' + encodeURIComponent(location.pathname.split('/').pop() || 'home.html');
}
function requireLogin() { if (!Auth.token) { goToLogin(); return false; } return true; }

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function say(text, isError) {
  const m = document.getElementById('message');
  if (!m) return;
  m.textContent = text;
  m.classList.toggle('error', !!isError);
}

document.addEventListener('DOMContentLoaded', () => {
  const nav = document.querySelector('nav');
  if (nav) {
    nav.querySelectorAll('a[href="login.html"]').forEach((a) => a.remove());
    const a = document.createElement('a');
    if (Auth.token) {
      a.href = '#'; a.textContent = 'Sign Out';
      a.addEventListener('click', (e) => { e.preventDefault(); Auth.clear(); location.href = 'home.html'; });
    } else { a.href = 'login.html'; a.textContent = 'Sign In'; }
    nav.appendChild(a);
  }
  // Home page "Get Started" goes straight to the builder when already signed in
  const start = document.querySelector('.hero a[href="login.html"]');
  if (start && Auth.token) start.href = 'workout_builder.html';
});