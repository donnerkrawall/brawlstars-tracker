const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = process.env.PORT || 3000;
const ROOT_DIR = __dirname;
const ENV_PATH = path.join(ROOT_DIR, ".env");

loadEnvFile(ENV_PATH);

const apiToken = process.env.BRAWLSTARS_API_TOKEN;

if (!apiToken) {
    console.error("BRAWLSTARS_API_TOKEN fehlt. Bitte .env pruefen.");
    process.exit(1);
}

const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8"
};

const server = http.createServer(async (req, res) => {
    try {
        const requestUrl = new URL(req.url, `http://${req.headers.host}`);

        if (requestUrl.pathname.startsWith("/api/player/")) {
            await handlePlayerRequest(req, res, requestUrl);
            return;
        }

        serveStaticFile(requestUrl.pathname, res);
    } catch (error) {
        sendJson(res, 500, {
            error: "Serverfehler",
            message: error.message
        });
    }
});

server.listen(PORT, () => {
    console.log(`Server laeuft auf http://localhost:${PORT}`);
});

async function handlePlayerRequest(req, res, requestUrl) {
    if (req.method !== "GET") {
        sendJson(res, 405, { error: "Methode nicht erlaubt" });
        return;
    }

    const rawTag = decodeURIComponent(requestUrl.pathname.replace("/api/player/", ""));
    const cleanTag = sanitizeTag(rawTag);

    if (!cleanTag) {
        sendJson(res, 400, { error: "Ungueltiger Spielertag" });
        return;
    }

    const upstreamUrl = `https://api.brawlstars.com/v1/players/%23${cleanTag}`;
    const response = await fetch(upstreamUrl, {
        headers: {
            Accept: "application/json",
            Authorization: `Bearer ${apiToken}`
        }
    });

    const text = await response.text();
    let payload;

    try {
        payload = JSON.parse(text);
    } catch {
        payload = { error: "Unerwartete API-Antwort", raw: text };
    }

    sendJson(res, response.status, payload);
}

function serveStaticFile(requestPath, res) {
    const safePath = requestPath === "/" ? "index.html" : requestPath.replace(/^\/+/, "");
    const normalizedPath = path.normalize(safePath);
    const filePath = path.resolve(ROOT_DIR, normalizedPath);

    if (!filePath.startsWith(ROOT_DIR)) {
        sendText(res, 403, "Zugriff verweigert");
        return;
    }

    fs.readFile(filePath, (error, data) => {
        if (error) {
            sendText(res, 404, "Datei nicht gefunden");
            return;
        }

        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
            "Content-Type": contentTypes[ext] || "application/octet-stream"
        });
        res.end(data);
    });
}

function sendJson(res, statusCode, payload) {
    res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(payload));
}

function sendText(res, statusCode, message) {
    res.writeHead(statusCode, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(message);
}

function sanitizeTag(tag) {
    return String(tag || "")
        .trim()
        .replace(/^#/, "")
        .toUpperCase()
        .replace(/[^0289PYLQGRJCUV]/g, "");
}

function loadEnvFile(filePath) {
    if (!fs.existsSync(filePath)) {
        return;
    }

    const envLines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);

    for (const line of envLines) {
        if (!line || line.trim().startsWith("#")) {
            continue;
        }

        const separatorIndex = line.indexOf("=");

        if (separatorIndex === -1) {
            continue;
        }

        const key = line.slice(0, separatorIndex).trim();
        const value = line.slice(separatorIndex + 1).trim();

        if (key && !process.env[key]) {
            process.env[key] = value;
        }
    }
}
