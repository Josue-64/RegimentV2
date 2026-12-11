const { CosmosClient } = require("@azure/cosmos");
const crypto = require("crypto");

const DATABASE_NAME = "regimentdb";
const CONTAINER_SPECS = {
  users: "/id",
  sessions: "/id",
  exercises: "/id",
  workouts: "/userId",
  logs: "/userId",
  posts: "/id",
};

let containersPromise = null;

async function connect() {
  const connectionString = process.env.CosmosDBConnection;
  if (!connectionString) {
    throw new Error(
      "CosmosDBConnection app setting is not set. Add it in Function App > Settings > Environment variables."
    );
  }

  const client = new CosmosClient(connectionString);
  const { database } = await client.databases.createIfNotExists({ id: DATABASE_NAME });

  const containers = {};
  for (const [name, pk] of Object.entries(CONTAINER_SPECS)) {
    const { container } = await database.containers.createIfNotExists({
      id: name,
      partitionKey: { paths: [pk] },
    });
    containers[name] = container;
  }
  return containers;
}

function getContainers() {
  if (!containersPromise) {
    containersPromise = connect().catch((err) => {
      containersPromise = null;
      throw err;
    });
  }
  return containersPromise;
}

function json(status, body) {
  return {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
    body: JSON.stringify(body),
  };
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = String(stored || "").split(":");
  if (!salt || !key) return false;
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(key, "hex"), Buffer.from(hash, "hex"));
}

async function getAuthUser(request) {
  const auth = request.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;

  const { sessions } = await getContainers();
  try {
    const { resource } = await sessions.item(token, token).read();
    return resource ? { id: resource.userId, name: resource.name, email: resource.email } : null;
  } catch {
    return null;
  }
}

module.exports = { getContainers, json, hashPassword, verifyPassword, getAuthUser };