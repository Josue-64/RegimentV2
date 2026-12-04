const $ = (id) => document.getElementById(id);
const COLORS = ['#dd840f', '#6644a8', '#db6724', '#e6b800', '#2e8b6e', '#b03a5b'];
let allPosts = [];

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

function readResizedImage(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const maxW = 1200;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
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
        <a href="profile.html?userId=${encodeURIComponent(p.userId || '')}&name=${encodeURIComponent(author)}" style="display:flex; align-items:center; gap:10px; text-decoration:none; color:inherit;">
          <div class="avatar" style="background-color: ${colorFor(author)};">${esc(author[0].toUpperCase())}</div>
          <div>
            <span class="postAuthor">${esc(author)}</span>
            <div class="postTime">${ago(created)}</div>
          </div>
        </a>
      </div>
      <h3 class="postTitle">${esc(p.title)}</h3>
      ${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="Workout photo" style="width:100%; max-height:360px; object-fit:cover; border-radius:8px; margin:10px 0;">` : ''}
      ${exercises.length ? `<ul class="postExercises">${exercises.map((e) => `<li>${esc(typeof e === 'string' ? e : e.name)}</li>`).join('')}</ul>` : ''}
      ${note ? `<p class="postNote">${esc(note)}</p>` : ''}
      <button type="button" class="smallBtn likeBtn${liked ? ' liked' : ''}" data-like="${esc(String(p.id))}">${likeLabel(liked, p.likes)}</button>
    </article>`;
}

function renderFeed() {
  const q = $('searchBar').value.trim().toLowerCase();
  const filtered = q
    ? allPosts.filter((p) => {
        const author = (p.author || p.displayName || '').toLowerCase();
        const title = (p.title || '').toLowerCase();
        const note = (p.caption || p.note || '').toLowerCase();
        const exList = Array.isArray(p.exercises) ? p.exercises.join(' ').toLowerCase() : '';
        return author.includes(q) || title.includes(q) || note.includes(q) || exList.includes(q);
      })
    : allPosts;

  $('feed').innerHTML = filtered.length
    ? filtered.map(postHtml).join('')
    : '<p class="message">No workouts found. Be the first to share one!</p>';
}

async function loadFeed() {
  try {
    allPosts = await api('/posts');
    renderFeed();
  } catch (e) {
    say(e.message, true);
  }
}

$('feed').addEventListener('click', async (ev) => {
  const btn = ev.target.closest('[data-like]');
  if (!btn) return;
  const id = btn.dataset.like;
  if (!requireLogin()) return;
  try {
    const r = await api(`/posts/${id}/like`, { method: 'POST' });
    btn.classList.toggle('liked', r.liked);
    btn.textContent = likeLabel(r.liked, r.likes);
    const post = allPosts.find((p) => String(p.id) === String(id));
    if (post) {
      post.liked = r.liked;
      post.likes = r.likes;
    }
  } catch (e) {
    say(e.message, true);
  }
});

$('shareBtn').addEventListener('click', async () => {
  if (!requireLogin()) return;
  const exercises = $('shareExercises').value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  try {
    const file = $('sharePhoto')?.files?.[0];
    const image = await readResizedImage(file);
    await api('/posts', {
      method: 'POST',
      body: {
        title: $('shareTitle').value,
        exercises,
        caption: $('shareNote').value,
        image
      }
    });
    ['shareTitle', 'shareExercises', 'shareNote'].forEach((id) => ($(id).value = ''));
    if ($('sharePhoto')) $('sharePhoto').value = '';
    say('Shared!');
    loadFeed();
  } catch (e) {
    say(e.message, true);
  }
});

$('searchBar').addEventListener('input', renderFeed);

loadFeed();