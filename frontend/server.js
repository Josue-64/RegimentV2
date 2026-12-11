const http = require("http");
const fs = require("fs");
const path = require("path");

const port = process.env.PORT || 8080;

// Map file extensions to Content-Types so the browser loads CSS, JS, and images properly
const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml"
};

http
  .createServer((request, response) => {
    const urlPath = request.url.split("?")[0];

    // Keep the /config endpoint so your frontend can fetch API_BASE from Azure App Settings
    if (urlPath === "/config") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ apiBase: process.env.API_BASE || "" }));
      return;
    }

    // Route "/" to home.html (or index.html if you rename home.html to index.html)
    let filePath = urlPath === "/" ? "/home.html" : urlPath;
    const fullPath = path.join(__dirname, filePath);

    // Prevent directory traversal attacks
    if (!fullPath.startsWith(__dirname)) {
      response.writeHead(403, { "Content-Type": "text/plain" });
      response.end("Forbidden");
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = mimeTypes[ext] || "application/octet-stream";

    fs.readFile(fullPath, (error, contents) => {
      if (error) {
        response.writeHead(404, { "Content-Type": "text/plain" });
        response.end("Not found: " + urlPath);
        return;
      }
      response.writeHead(200, { "Content-Type": contentType });
      response.end(contents);
    });
  })
  .listen(port, () => console.log("Website running on port " + port));