const { app } = require("@azure/functions");
const crypto = require("crypto");
const { getContainers, json, getAuthUser } = require("./db");

app.http("logs", {
  methods: ["GET", "POST"],
  authLevel: "anonymous",
  route: "logs",
  handler: async (request) => {
    try {
      const user = await getAuthUser(request);
      if (!user) return json(401, { error: "Sign in required." });

      const { logs } = await getContainers();

      if (request.method === "GET") {
        const { resources } = await logs.items
          .query({
            query: "SELECT * FROM c WHERE c.userId = @uid",
            parameters: [{ name: "@uid", value: user.id }],
          })
          .fetchAll();

        resources.sort((a, b) => (b.logged_at || b.createdAt || "").localeCompare(a.logged_at || a.createdAt || ""));
        return json(200, resources);
      }

      const body = await request.json().catch(() => ({}));
      const title = String(body.title || "Workout Session").trim();
      const notes = String(body.notes || "").trim();
      const sets = Array.isArray(body.sets) ? body.sets : [];

      if (sets.length === 0) {
        return json(400, { error: "At least one set is required to log a workout." });
      }

      const entry = {
        id: crypto.randomUUID(),
        userId: user.id,
        workout_id: body.workout_id || null,
        title,
        notes,
        sets,
        logged_at: new Date().toISOString(),
      };
      await logs.items.create(entry);
      return json(201, entry);
    } catch (err) {
      return json(500, { error: err.message });
    }
  },
});

app.http("deleteLog", {
  methods: ["DELETE"],
  authLevel: "anonymous",
  route: "logs/{id}",
  handler: async (request) => {
    try {
      const user = await getAuthUser(request);
      if (!user) return json(401, { error: "Sign in required." });

      const id = request.params.id;
      if (!id) return json(400, { error: "Log ID is required." });

      const { logs } = await getContainers();
      await logs.item(id, user.id).delete();

      return json(200, { deleted: true, id });
    } catch (err) {
      if (err.code === 404) return json(404, { error: "Workout log not found." });
      return json(500, { error: err.message });
    }
  },
});