const { app } = require("@azure/functions");
const crypto = require("crypto");
const { getContainers, json, getAuthUser } = require("./db");
const { text, optionalText, array } = require("./validation");

app.http("workouts", {
  methods: ["GET", "POST"],
  authLevel: "anonymous",
  route: "workouts",
  handler: async (request) => {
    try {
      const user = await getAuthUser(request);
      if (!user) return json(401, { error: "Sign in required." });

      const { workouts } = await getContainers();

      if (request.method === "GET") {
        const { resources } = await workouts.items
          .query({
            query: "SELECT * FROM c WHERE c.userId = @uid",
            parameters: [{ name: "@uid", value: user.id }],
          })
          .fetchAll();

        resources.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
        return json(200, resources);
      }

      const body = await request.json().catch(() => ({}));
      const title = text(body.title || body.name, "Workout title", 100, { required: true });
      const notes = optionalText(body.notes, "Notes", 500);
      const exercises = array(body.exercises, "Exercises", 50).map((exercise) => ({
        id: text(exercise?.id, "Exercise ID", 100),
        name: text(exercise?.name, "Exercise name", 100, { required: true }),
        muscle_group: optionalText(exercise?.muscle_group || exercise?.muscle, "Muscle group", 50),
        muscle: optionalText(exercise?.muscle_group || exercise?.muscle, "Muscle", 50),
        machine: optionalText(exercise?.machine, "Machine", 100),
        grip: optionalText(exercise?.grip, "Grip", 100),
      }));

      if (!title || exercises.length === 0) {
        return json(400, { error: "Workout title and at least one exercise are required." });
      }

      const workout = {
        id: crypto.randomUUID(),
        userId: user.id,
        title,
        notes,
        exercises,
        createdAt: new Date().toISOString(),
      };
      await workouts.items.create(workout);
      return json(201, workout);
    } catch (err) {
      if (err.statusCode === 400) return json(400, { error: err.message });
      return json(500, { error: err.message });
    }
  },
});

app.http("workoutDelete", {
  methods: ["DELETE"],
  authLevel: "anonymous",
  route: "workouts/{id}",
  handler: async (request) => {
    try {
      const user = await getAuthUser(request);
      if (!user) return json(401, { error: "Sign in required." });

      const id = request.params.id;
      const { workouts } = await getContainers();
      await workouts.item(id, user.id).delete();
      return json(200, { ok: true });
    } catch (err) {
      if (err.code === 404) return json(404, { error: "Workout not found." });
      return json(500, { error: err.message });
    }
  },
});