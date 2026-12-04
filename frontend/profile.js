const $ = (id) => document.getElementById(id);
const COLORS = ['#dd840f', '#6644a8', '#db6724', '#e6b800', '#2e8b6e', '#b03a5b'];

function colorFor(name) {
  const str = String(name || 'User');
  let h = 0;
  for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

function ago(iso) {
  if (!iso) return '';
  const mins = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return mins + ' min ago';
  if (mins < 1440) return Math.floor(mins / 60) + ' hours ago';
  const days = Math.floor(mins / 1440);
  return days === 1 ? 'Yesterday' : days + ' days ago';
}

const likeLabel = (liked, n) => `${liked ? '♥' : '♡'} ${n ?? 0}`;

function getCurrentUser() {
  try {
    return JSON.parse(localStorage.getItem('wt_user') || 'null');
  } catch {
    return null;
  }
}

function postHtml(p) {
  const author = p.author || p.displayName || p.username || 'Member';
  const created = p.created_at || p.createdAt;
  const note = p.caption || p.note || '';
  const liked = Boolean(p.liked ?? p.likedByMe);
  const exercises = Array.isArray(p.exercises) ? p.exercises : [];

  return `
    <article class="post">
      <div class="postTop">
        <div class="avatar" style="background-color: ${colorFor(author)};">${esc(author[0].toUpperCase())}</div>
        <div>
          <span class="postAuthor">${esc(author)}</span>
          <div class="postTime">${ago(created)}</div>
        </div>
      </div>
      <h3 class="postTitle">${esc(p.title)}</h3>
      ${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="Workout photo" style="width:100%; max-height:360px; object-fit:cover; border-radius:8px; margin:10px 0;">` : ''}
      ${exercises.length ? `<ul class="postExercises">${exercises.map((e) => `<li>${esc(typeof e === 'string' ? e : e.name)}</li>`).join('')}</ul>` : ''}
      ${note ? `<p class="postNote">${esc(note)}</p>` : ''}
      <button type="button" class="smallBtn likeBtn${liked ? ' liked' : ''}" data-like="${esc(String(p.id))}">${likeLabel(liked, p.likes)}</button>
    </article>`;
}

async function loadProfile() {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramUserId = params.get('userId');
    const paramName = params.get('name');
    const me = getCurrentUser();

    const targetUserId = paramUserId || me?.id || me?._id || me?.userId;
    if (!targetUserId) {
      if (!requireLogin()) return;
    }

    const posts = await api('/posts');
    const userPosts = posts.filter((p) => String(p.userId) === String(targetUserId));

    const isMe = me && String(targetUserId) === String(me.id || me._id || me.userId);
    const myName = me?.name || me?.displayName || me?.username;

    const displayName =
      userPosts[0]?.author ||
      paramName ||
      (isMe ? myName : null) ||
      'Member';

    $('profileName').textContent = displayName;
    $('profileStats').textContent = `${userPosts.length} ${userPosts.length === 1 ? 'post' : 'posts'}`;

    $('userPosts').innerHTML = userPosts.length
      ? userPosts.map(postHtml).join('')
      : '<p class="message">No workouts posted yet.</p>';
  } catch (e) {
    say(e.message, true);
  }
}

$('userPosts').addEventListener('click', async (ev) => {
  const btn = ev.target.closest('[data-like]');
  if (!btn) return;
  if (!requireLogin()) return;
  try {
    const r = await api(`/posts/${btn.dataset.like}/like`, { method: 'POST' });
    btn.classList.toggle('liked', r.liked);
    btn.textContent = likeLabel(r.liked, r.likes);
  } catch (e) {
    say(e.message, true);
  }
});

loadProfile();