const { app } = require("@azure/functions");
const { getContainers, json, getAuthUser } = require("./db");
const { text } = require("./validation");

app.http("coach", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "coach",
  handler: async (request) => {
    try {
      const user = await getAuthUser(request);
      if (!user) return json(401, { error: "Sign in required to use RegimentAI." });

      const body = await request.json().catch(() => ({}));
      const message = text(body.message, "Coach prompt", 1000, { required: true });

      const endpoint = (process.env.AZURE_OPENAI_ENDPOINT || "").trim();
      const apiKey = process.env.AZURE_OPENAI_KEY;
      const deployment = process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-5-nano";

      if (!endpoint || !apiKey) {
        return json(500, { error: "Azure AI environment variables are not configured." });
      }

      // Pull the user's saved workout templates and full workout log history from Cosmos DB
      let contextBlock = "";
      try {
        const { logs, workouts } = await getContainers();

        const [logRes, workoutRes] = await Promise.all([
          logs.items
            .query(
              {
                query: "SELECT * FROM c WHERE c.userId = @uid ORDER BY c._ts ASC",
                parameters: [{ name: "@uid", value: user.id }],
              },
              { partitionKey: user.id }
            )
            .fetchAll(),
          workouts.items
            .query(
              {
                query: "SELECT * FROM c WHERE c.userId = @uid ORDER BY c._ts DESC",
                parameters: [{ name: "@uid", value: user.id }],
              },
              { partitionKey: user.id }
            )
            .fetchAll(),
        ]);

        const stripMeta = (items) =>
          items.map(({ _rid, _self, _etag, _attachments, _ts, ...rest }) => ({
            loggedAt: _ts ? new Date(_ts * 1000).toLocaleDateString("en-US") : undefined,
            ...rest,
          }));

        if (workoutRes.resources.length) {
          contextBlock += `\nUser's saved workout routines:\n${JSON.stringify(stripMeta(workoutRes.resources))}`;
        }
        if (logRes.resources.length) {
          contextBlock += `\nComplete user workout log history (${logRes.resources.length} sessions, oldest to newest):\n${JSON.stringify(stripMeta(logRes.resources))}`;
        } else {
          contextBlock += "\nUser has no logged workouts yet.";
        }
      } catch (_) {}

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": apiKey,
        },
        body: JSON.stringify({
          model: deployment,
          instructions:
            "You are RegimentAI, the built-in strength, conditioning, and fitness coach for the Regiment workout tracker app. Refer to yourself as RegimentAI when asked who you are. " +
            "STRICT BREVITY RULES: Keep every response under 150 words. No greetings, intros, disclaimers, or wrap-up paragraphs. " +
            "Use short bullet points (max 5-7 bullets, 1 short sentence each). Give concrete numbers (exercises, sets x reps, target weights, or machine swaps) based on the user's routines and workout logs." +
            contextBlock,
          input: message,
          reasoning: { effort: "minimal" },
          max_output_tokens: 1500,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        return json(res.status, { error: data.error?.message || "Azure AI request failed." });
      }

      const reply =
        data.output_text ||
        data.output
          ?.filter((item) => item.type === "message")
          ?.flatMap((item) => item.content || [])
          ?.map((part) => part.text)
          ?.filter(Boolean)
          ?.join("\n") ||
        `No text returned (status: ${data.status || "unknown"}).`;

      return json(200, { reply });
    } catch (err) {
      if (err.statusCode === 400) return json(400, { error: err.message });
      return json(500, { error: err.message });
    }
  },
});