const $ = (id) => document.getElementById(id);
let workouts = [];
let allExercises = [];
let pastLogs = [];
let rows = []; // { exercise, last, weight, sets, reps, alts }

const getMuscle = (e) => e.muscle_group || e.muscle || '';

function renderRows() {
  $('logList').innerHTML = rows.map((r, i) => `
    <div class="logRow" data-i="${i}">
      <div class="exerciseName">${esc(r.exercise.name)}</div>
      <div class="exerciseDetails">${esc([getMuscle(r.exercise), r.exercise.machine].filter(Boolean).join(' · '))}</div>
      ${r.last ? `<div class="exerciseDetails">Last time: ${esc(r.last.weight)} × ${esc(r.last.sets)} sets × ${esc(r.last.reps)} reps</div>` : ''}
      <div class="logInputs">
        <label class="logField"><span>Weight</span><input type="number" min="0" max="10000" step="any" data-f="weight" value="${esc(r.weight)}"></label>
        <label class="logField"><span>Sets</span><input type="number" min="1" max="100" step="1" data-f="sets" value="${esc(r.sets)}"></label>
        <label class="logField"><span>Reps</span><input type="number" min="1" max="1000" step="1" data-f="reps" value="${esc(r.reps)}"></label>
      </div>
      <button type="button" class="smallBtn removeBtn" data-swap="${i}" style="margin-top:8px">Machine busy? Swap</button>
      ${r.alts ? `<div class="altRow">${r.alts.length
        ? r.alts.map((a) => `<button type="button" class="smallBtn" data-pick="${i}:${esc(String(a.id))}">${esc(a.name)}${a.machine ? ' (' + esc(a.machine) + ')' : ''}</button>`).join('')
        : '<span class="exerciseDetails">No alternatives found.</span>'}</div>` : ''}
    </div>`).join('');
}

// Keep typed values in memory so re-rendering never wipes them
$('logList').addEventListener('input', (ev) => {
  const f = ev.target.dataset.f;
  if (f) rows[Number(ev.target.closest('.logRow').dataset.i)][f] = ev.target.value;
});

// Swap exercise with another in the same muscle group
$('logList').addEventListener('click', (ev) => {
  const { swap, pick } = ev.target.dataset;
  if (swap !== undefined) {
    const r = rows[Number(swap)];
    const muscle = getMuscle(r.exercise).trim().toLowerCase();
    const otherExercises = allExercises.filter(
      (a) => String(a.id) !== String(r.exercise.id) && a.name !== r.exercise.name
    );
    const sameMuscle = otherExercises.filter(
      (a) => getMuscle(a).trim().toLowerCase() === muscle
    );
    r.alts = sameMuscle.length ? sameMuscle : otherExercises;
    renderRows();
  } else if (pick) {
    const [idxStr, altId] = pick.split(':');
    const i = Number(idxStr);
    const alt = rows[i].alts.find((a) => String(a.id) === String(altId));
    if (alt) {
      rows[i] = { exercise: alt, last: findLastPerformance(alt), weight: '', sets: '', reps: '', alts: null };
      renderRows();
    }
  }
});

function findLastPerformance(exercise) {
  for (const log of pastLogs) {
    const list = Array.isArray(log.sets) ? log.sets : Array.isArray(log.entries) ? log.entries : [];
    const match = list.find(
      (s) => String(s.exerciseId) === String(exercise.id) || (s.exercise && s.exercise === exercise.name)
    );
    if (match) return match;
  }
  return null;
}

function loadWorkout() {
  const id = $('workoutSelect').value;
  const w = workouts.find((item) => String(item.id) === String(id));
  if (!w) return;

  const exList = Array.isArray(w.exercises) ? w.exercises : [];
  rows = exList.map((exercise) => ({
    exercise,
    last: findLastPerformance(exercise),
    weight: '',
    sets: '',
    reps: '',
    alts: null
  }));
  renderRows();
}

function renderPast() {
  $('pastList').innerHTML = pastLogs.length
    ? pastLogs.map((l) => {
        const items = Array.isArray(l.sets) ? l.sets : Array.isArray(l.entries) ? l.entries : [];
        const dateStr = l.logged_at || l.loggedAt || l.createdAt;
        return `
          <div class="pastWorkout">
            <div class="pastHeader">
              <strong>${esc(l.title || l.workoutName || 'Workout Session')}</strong>
              <div class="pastMeta">
                <span class="exerciseDetails">${dateStr ? new Date(dateStr).toLocaleDateString() : ''}</span>
                <button type="button" class="deleteLogX" data-del-log="${esc(String(l.id))}" title="Delete workout log" aria-label="Delete workout log">×</button>
              </div>
            </div>
            ${items.map((e) => `<div class="pastLine">${esc(e.exercise || e.name || 'Exercise')}: ${esc(e.weight)} × ${esc(e.sets)} × ${esc(e.reps)}</div>`).join('')}
          </div>`;
      }).join('')
    : '<p class="exerciseDetails">Nothing logged yet.</p>';
}

// Delete a past workout log when clicking the corner ×
$('pastList').addEventListener('click', async (ev) => {
  const logId = ev.target.dataset.delLog;
  if (!logId) return;
  if (!confirm('Delete this workout log?')) return;

  try {
    await api(`/logs/${encodeURIComponent(logId)}`, { method: 'DELETE' });
    pastLogs = pastLogs.filter((l) => String(l.id) !== String(logId));
    renderPast();
    loadWorkout();
    say('Workout log deleted.');
  } catch (e) {
    say(e.message, true);
  }
});

$('workoutSelect').addEventListener('change', loadWorkout);

$('logBtn').addEventListener('click', async () => {
  const sets = rows
    .filter((r) => r.weight !== '' && r.sets !== '' && r.reps !== '')
    .map((r) => ({
      exerciseId: r.exercise.id,
      exercise: r.exercise.name,
      weight: Number(r.weight),
      sets: Number(r.sets),
      reps: Number(r.reps)
    }));

  if (!sets.length) return say('Fill in weight, sets and reps for at least one exercise.', true);

  const selectedWorkout = workouts.find((w) => String(w.id) === String($('workoutSelect').value));
  try {
    await api('/logs', {
      method: 'POST',
      body: {
        workout_id: selectedWorkout ? selectedWorkout.id : null,
        title: selectedWorkout ? (selectedWorkout.title || selectedWorkout.name) : 'Workout Session',
        sets
      }
    });
    say('Workout logged. Nice work!');
    pastLogs = await api('/logs');
    renderPast();
    loadWorkout();
  } catch (e) {
    say(e.message, true);
  }
});

async function init() {
  try {
    const [fetchedWorkouts, fetchedLogs, fetchedExercises] = await Promise.all([
      api('/workouts'),
      api('/logs'),
      api('/exercises').catch(() => [])
    ]);
    workouts = fetchedWorkouts;
    pastLogs = fetchedLogs;
    allExercises = fetchedExercises;

    if (!workouts.length) {
      $('workoutSelect').hidden = true;
      $('logBtn').hidden = true;
      $('message').textContent = 'No saved workouts found. Build one first.';
    } else {
      $('workoutSelect').hidden = false;
      $('logBtn').hidden = false;
      $('message').textContent = '';
      $('workoutSelect').innerHTML = workouts
        .map((w) => `<option value="${esc(String(w.id))}">${esc(w.title || w.name || 'Untitled Workout')}</option>`)
        .join('');
      loadWorkout();
    }
    renderPast();
  } catch (e) {
    say(e.message, true);
  }
}

if (requireLogin()) init();