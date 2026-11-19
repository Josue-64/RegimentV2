const { app } = require("@azure/functions");
const crypto = require("crypto");
const { getContainers, json, getAuthUser } = require("./db");

app.http("posts", {
  methods: ["GET", "POST"],
  authLevel: "anonymous",
  route: "posts",
  handler: async (request) => {
    try {
      const user = await getAuthUser(request);
      const { posts } = await getContainers();

      if (request.method === "GET") {
        const { resources } = await posts.items.query("SELECT * FROM c").fetchAll();
        resources.sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));

        const formatted = resources.map((p) => {
          const likedBy = Array.isArray(p.likedBy) ? p.likedBy : [];
          return {
            ...p,
            likes: likedBy.length,
            liked: user ? likedBy.includes(user.id) : false,
          };
        });
        return json(200, formatted);
      }

      if (!user) return json(401, { error: "Sign in required to share a post." });

      const body = await request.json().catch(() => ({}));
      const title = String(body.title || "").trim();
      const caption = String(body.caption || "").trim();
      const exercises = Array.isArray(body.exercises) ? body.exercises : [];

      if (!title) {
        return json(400, { error: "Post title is required." });
      }

      const post = {
        id: crypto.randomUUID(),
        userId: user.id,
        author: user.name,
        title,
        caption,
        exercises,
        likedBy: [],
        created_at: new Date().toISOString(),
      };
      await posts.items.create(post);
      return json(201, { ...post, likes: 0, liked: false });
    } catch (err) {
      return json(500, { error: err.message });
    }
  },
});

app.http("postLike", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "posts/{id}/like",
  handler: async (request) => {
    try {
      const user = await getAuthUser(request);
      if (!user) return json(401, { error: "Sign in required to like a post." });

      const id = request.params.id;
      const { posts } = await getContainers();
      const { resource: post } = await posts.item(id, id).read();

      if (!post) return json(404, { error: "Post not found." });

      const likedBy = Array.isArray(post.likedBy) ? post.likedBy : [];
      const idx = likedBy.indexOf(user.id);
      if (idx >= 0) {
        likedBy.splice(idx, 1);
      } else {
        likedBy.push(user.id);
      }

      post.likedBy = likedBy;
      await posts.item(id, id).replace(post);

      return json(200, { likes: likedBy.length, liked: likedBy.includes(user.id) });
    } catch (err) {
      return json(500, { error: err.message });
    }
  },
});