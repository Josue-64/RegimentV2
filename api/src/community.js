const { app } = require("@azure/functions");
const crypto = require("crypto");
const { BlobServiceClient } = require("@azure/storage-blob");
const { getContainers, json, getAuthUser } = require("./db");
const { text, optionalText, array } = require("./validation");

async function uploadPostImage(base64DataUrl) {
  if (!base64DataUrl || !base64DataUrl.startsWith("data:image/")) return null;

  const connStr = process.env.BlobStorageConnection;
  if (!connStr) throw new Error("BlobStorageConnection is not set on the Function App.");

  const match = base64DataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) throw new Error("Invalid image format.");

  const mimeType = match[1];
  const ext = mimeType.split("/")[1].replace("jpeg", "jpg");
  const buffer = Buffer.from(match[2], "base64");

  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error("Image must be under 5 MB.");
  }

  const blobService = BlobServiceClient.fromConnectionString(connStr);
  const container = blobService.getContainerClient("post-images");
  await container.createIfNotExists({ access: "blob" });

  const blobName = `${crypto.randomUUID()}.${ext}`;
  const blockBlob = container.getBlockBlobClient(blobName);
  await blockBlob.uploadData(buffer, {
    blobHTTPHeaders: { blobContentType: mimeType },
  });

  return blockBlob.url;
}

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
      const title = text(body.title, "Post title", 100, { required: true });
      const caption = optionalText(body.caption, "Caption", 500);
      const exercises = array(body.exercises, "Exercises", 20)
        .map((exercise) => text(typeof exercise === "string" ? exercise : exercise?.name, "Exercise name", 100));

      if (!title) {
        return json(400, { error: "Post title is required." });
      }

      const imageUrl = body.image ? await uploadPostImage(String(body.image)) : null;

      const post = {
        id: crypto.randomUUID(),
        userId: user.id,
        author: user.name,
        title,
        caption,
        exercises,
        imageUrl,
        likedBy: [],
        created_at: new Date().toISOString(),
      };
      await posts.items.create(post);
      return json(201, { ...post, likes: 0, liked: false });
    } catch (err) {
      if (err.statusCode === 400) return json(400, { error: err.message });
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