const { app } = require("@azure/functions");
const crypto = require("crypto");
const { getContainers, json, hashPassword, verifyPassword } = require("./db");
const { text } = require("./validation");

async function createSession(sessions, user) {
  const token = crypto.randomBytes(24).toString("hex");
  await sessions.items.create({
    id: token,
    userId: user.id,
    name: user.name,
    email: user.email,
    createdAt: new Date().toISOString(),
  });
  return token;
}

app.http("authRegister", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "auth/register",
  handler: async (request) => {
    try {
      const body = await request.json().catch(() => ({}));
      const name = text(body.name, "Name", 50, { required: true });
      const email = text(body.email, "Email", 254, { required: true }).toLowerCase();
      const password = text(body.password, "Password", 128, { required: true });

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json(400, { error: "Enter a valid email address." });
      }
      if (password.length < 6) {
        return json(400, { error: "Name, email, and a password (6+ chars) are required." });
      }

      const { users, sessions } = await getContainers();
      const { resources: existing } = await users.items
        .query({
          query: "SELECT * FROM c WHERE c.email = @email",
          parameters: [{ name: "@email", value: email }],
        })
        .fetchAll();

      if (existing.length > 0) {
        return json(409, { error: "An account with that email already exists." });
      }

      const user = {
        id: crypto.randomUUID(),
        name,
        email,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
      };
      await users.items.create(user);
      const token = await createSession(sessions, user);

      return json(201, { token, user: { id: user.id, name: user.name, email: user.email } });
    } catch (err) {
      if (err.statusCode === 400) return json(400, { error: err.message });
      return json(500, { error: err.message });
    }
  },
});

app.http("authLogin", {
  methods: ["POST"],
  authLevel: "anonymous",
  route: "auth/login",
  handler: async (request) => {
    try {
      const body = await request.json().catch(() => ({}));
      const email = text(body.email, "Email", 254, { required: true }).toLowerCase();
      const password = text(body.password, "Password", 128, { required: true });

      if (!email || !password) {
        return json(400, { error: "Email and password are required." });
      }

      const { users, sessions } = await getContainers();
      const { resources } = await users.items
        .query({
          query: "SELECT * FROM c WHERE c.email = @email",
          parameters: [{ name: "@email", value: email }],
        })
        .fetchAll();

      const user = resources[0];
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return json(401, { error: "Invalid email or password." });
      }

      const token = await createSession(sessions, user);
      return json(200, { token, user: { id: user.id, name: user.name, email: user.email } });
    } catch (err) {
      if (err.statusCode === 400) return json(400, { error: err.message });
      return json(500, { error: err.message });
    }
  },
});