const { app } = require("@azure/functions");
const { getContainers, json, getAuthUser } = require("./db");

app.http("coach", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "coach",
  handler: async (request) => {
    try {
      const user = await getAuthUser(request);
      if (!user) return json(401, { error: "Sign in required to use RegimentAI." });

      const body = await request.json().catch(() => ({}));
      const message = String(body.message || "").trim();
      if (!message) return json(400, { error: "Please enter a question or goal." });

      const endpoint = (process.env.AZURE_OPENAI_ENDPOINT || "").trim();
      const apiKey = process.env.AZURE_OPENAI_KEY;
      const deployment = process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-5-nano";

      if (!endpoint || !apiKey) {
        return json(500, { error: "Azure AI environment variables are not configured." });
      }

      // Pull the user's recent workouts from Cosmos DB for tailored advice
      let workoutContext = "";
      try {
        const containers = await getContainers();
        if (containers.workouts) {
          const { resources } = await containers.workouts.items
            .query({
              query: "SELECT TOP 5 * FROM c WHERE c.userId = @uid ORDER BY c.created_at DESC",
              parameters: [{ name: "@uid", value: user.id }],
            })
            .fetchAll();
          if (resources.length) {
            workoutContext = `\nUser's recent workouts: ${JSON.stringify(resources)}`;
          }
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
            "You are RegimentAI, the built-in strength, conditioning, and fitness coach for the Regiment workout tracker app. Refer to yourself as RegimentAI when asked who you are. Give concise, practical, actionable workout suggestions, sets/reps, form cues, recovery tips and machine recommendations if applicable." +
            workoutContext,
          input: message,
          reasoning: { effort: "minimal" },
          max_output_tokens: 1500,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        return json(res.status, { error: data.error?.message || "Azure AI request failed." });
      }

      // Extract assistant text from Responses API output array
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
      return json(500, { error: err.message });
    }
  },
});