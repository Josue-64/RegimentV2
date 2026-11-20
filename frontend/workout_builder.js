const $ = (id) => document.getElementById(id);
let routine = [];
let catalog = [];
let dragIndex = null;

const getMuscle = (e) => e.muscle_group || e.muscle || '';
const details = (e) => [getMuscle(e), e.machine, e.grip].filter(Boolean).join(' · ');

async function loadCatalog() {
  const p = new URLSearchParams({ muscle: $('muscleFilter').value });
  if ($('searchBox').value.trim()) p.set('q', $('searchBox').value.trim());
  try {
    catalog = await api('/exercises?' + p);
    renderCatalog();
  } catch (e) {
    say(e.message, true);
  }
}

function renderCatalog() {
  $('catalogList').innerHTML = catalog.length
    ? catalog.map((e) => `
        <div class="exerciseItem">
          <div>
            <div class="exerciseName">${esc(e.name)}</div>
            <div class="exerciseDetails">${esc(details(e))}</div>
          </div>
          <button type="button" class="smallBtn" data-add="${esc(String(e.id))}">Add</button>
        </div>`).join('')
    : '<p class="exerciseDetails">No exercises found.</p>';
}

function renderRoutine() {
  $('routineList').innerHTML = routine.length
    ? routine.map((e, i) => `
        <div class="exerciseItem" draggable="true" data-index="${i}" style="cursor: grab;">
          <div>
            <div class="exerciseName">☰ ${esc(e.name)}</div>
            <div class="exerciseDetails">${esc(details(e))}</div>
          </div>
          <button type="button" class="smallBtn removeBtn" data-remove="${i}">Remove</button>
        </div>`).join('')
    : '<p class="exerciseDetails">Add exercises from the catalog.</p>';
}

// Add exercise from catalog
$('catalogList').addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-add]');
  if (!btn) return;
  const id = btn.dataset.add;
  const ex = catalog.find((e) => String(e.id) === String(id));
  if (!ex) return;
  if (routine.some((r) => String(r.id) === String(ex.id))) {
    return say(ex.name + ' is already in your workout.', true);
  }
  routine.push(ex);
  renderRoutine();
  say('');
});

// Remove exercise from routine
$('routineList').addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-remove]');
  if (!btn) return;
  routine.splice(Number(btn.dataset.remove), 1);
  renderRoutine();
});

// Drag-and-drop reordering in Your Workout
$('routineList').addEventListener('dragstart', (ev) => {
  const item = ev.target.closest('[data-index]');
  if (!item) return;
  dragIndex = Number(item.dataset.index);
  item.style.opacity = '0.5';
  ev.dataTransfer.effectAllowed = 'move';
});

$('routineList').addEventListener('dragend', (ev) => {
  const item = ev.target.closest('[data-index]');
  if (item) item.style.opacity = '1';
  dragIndex = null;
});

$('routineList').addEventListener('dragover', (ev) => {
  ev.preventDefault();
  ev.dataTransfer.dropEffect = 'move';
});

$('routineList').addEventListener('drop', (ev) => {
  ev.preventDefault();
  const targetItem = ev.target.closest('[data-index]');
  if (!targetItem || dragIndex === null) return;
  const dropIndex = Number(targetItem.dataset.index);
  if (dragIndex === dropIndex) return;

  const [moved] = routine.splice(dragIndex, 1);
  routine.splice(dropIndex, 0, moved);
  dragIndex = null;
  renderRoutine();
});

let timer;
$('searchBox').addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(loadCatalog, 250);
});
$('muscleFilter').addEventListener('change', loadCatalog);

$('customBtn').addEventListener('click', async () => {
  try {
    await api('/exercises', {
      method: 'POST',
      body: {
        name: $('customName').value,
        machine: $('customMachine').value,
        grip: $('customGrip').value,
        muscle_group: $('customMuscle').value,
        muscle: $('customMuscle').value
      }
    });
    ['customName', 'customMachine', 'customGrip'].forEach((id) => ($(id).value = ''));
    say('Custom exercise added to your catalog.');
    loadCatalog();
  } catch (e) {
    say(e.message, true);
  }
});

$('saveBtn').addEventListener('click', async () => {
  try {
    const title = $('workoutName').value.trim();
    await api('/workouts', {
      method: 'POST',
      body: {
        name: title,
        title: title,
        exercises: routine,
        exerciseIds: routine.map((e) => e.id)
      }
    });
    say(`Saved "${title}". Open the Workout Log to track it.`);
    $('workoutName').value = '';
    routine = [];
    renderRoutine();
  } catch (e) {
    say(e.message, true);
  }
});

if (requireLogin()) {
  renderRoutine();
  loadCatalog();
}