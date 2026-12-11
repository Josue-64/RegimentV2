const { app } = require("@azure/functions");
const crypto = require("crypto");
const { getContainers, json, getAuthUser } = require("./db");
const { text, optionalText } = require("./validation");

const DEFAULT_EXERCISES = [
  { name: "Barbell Bench Press", muscle_group: "Chest" },
  { name: "Incline Dumbbell Press", muscle_group: "Chest" },
  { name: "Push-Ups", muscle_group: "Chest" },
  { name: "Pull-Ups", muscle_group: "Back" },
  { name: "Barbell Row", muscle_group: "Back" },
  { name: "Lat Pulldown", muscle_group: "Back" },
  { name: "Barbell Back Squat", muscle_group: "Quads" },
  { name: "Leg Press", muscle_group: "Quads" },
  { name: "Romanian Deadlift", muscle_group: "Hamstrings" },
  { name: "Deadlift", muscle_group: "Hamstrings" },
  { name: "Walking Lunges", muscle_group: "Glutes" },
  { name: "Hip Thrusts", muscle_group: "Glutes" },
  { name: "Bulgarian Split Squat", muscle_group: "Glutes" },
  { name: "Calf Raises", muscle_group: "Calves" },
  { name: "Overhead Press", muscle_group: "Shoulders" },
  { name: "Lateral Raises", muscle_group: "Shoulders" },
  { name: "Face Pulls", muscle_group: "Shoulders" },
  { name: "Barbell Curl", muscle_group: "Biceps" },
  { name: "Hammer Curl", muscle_group: "Biceps" },
  { name: "Tricep Rope Pushdown", muscle_group: "Triceps" },
  { name: "Plank", muscle_group: "Core" },
  { name: "Hanging Leg Raises", muscle_group: "Core" },
];

async function ensureSeeded(exercises) {
  const { resources } = await exercises.items.query("SELECT VALUE COUNT(1) FROM c").fetchAll();
  if ((resources[0] || 0) > 0) return;

  for (const ex of DEFAULT_EXERCISES) {
    await exercises.items.create({
      id: crypto.randomUUID(),
      name: ex.name,
      muscle_group: ex.muscle_group,
      user_id: null,
    });
  }
}

app.http("exercises", {
  methods: ["GET", "POST"],
  authLevel: "anonymous",
  route: "exercises",
  handler: async (request) => {
    try {
      const user = await getAuthUser(request);
      if (!user) return json(401, { error: "Sign in required." });

      const { exercises } = await getContainers();
      await ensureSeeded(exercises);

      if (request.method === "GET") {
        const { resources } = await exercises.items
          .query({
            query: "SELECT * FROM c WHERE c.user_id = null OR c.user_id = @uid",
            parameters: [{ name: "@uid", value: user.id }],
          })
          .fetchAll();

        const norm = (v) => String(v || "").trim().toLowerCase();
        // The page sends ?muscle=<group>&q=<text>; "search" is still accepted too
        const search = optionalText(request.query.get("search") || request.query.get("q"), "Search", 100).toLowerCase();
        const muscle = optionalText(request.query.get("muscle"), "Muscle filter", 50).toLowerCase();
        const ARMS = ["arms", "biceps", "triceps"]; // older custom exercises may be saved as Biceps/Triceps
        const LEGS = ["legs", "quads", "hamstrings", "glutes", "calves"]; // older custom exercises may be saved as Quads/Hamstrings/Glutes/Calves
        const sameMuscle = (group) => {
          const g = norm(group);
          return g === muscle || (ARMS.includes(muscle) && ARMS.includes(g)) || (LEGS.includes(muscle) && LEGS.includes(g));
        };

        let filtered = resources;
        if (muscle && muscle !== "all") filtered = filtered.filter((e) => sameMuscle(e.muscle_group));
        if (search) {
          filtered = filtered.filter(
            (e) => norm(e.name).includes(search) || norm(e.muscle_group).includes(search)
          );
        }

        filtered.sort((a, b) => a.muscle_group.localeCompare(b.muscle_group) || a.name.localeCompare(b.name));
        return json(200, filtered);
      }

      const body = await request.json().catch(() => ({}));
      const name = text(body.name, "Exercise name", 100, { required: true });
      const muscle_group = text(body.muscle_group || body.muscle, "Muscle group", 50, { required: true });

      const item = {
        id: crypto.randomUUID(),
        name,
        muscle_group,
        user_id: user.id,
      };
      await exercises.items.create(item);
      return json(201, item);
    } catch (err) {
      if (err.statusCode === 400) return json(400, { error: err.message });
      return json(500, { error: err.message });
    }
  },
});