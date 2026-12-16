const http = require("node:http");
const path = require("node:path");
const fs = require("node:fs/promises");
const {
    createHash,
    createHmac,
    randomBytes,
    timingSafeEqual
} = require("node:crypto");

const root = __dirname;
const port = Number(process.env.PORT) || 8080;
const supabaseUrl = process.env.SUPABASE_URL || "https://yvmgmhtmlxymaezmhxlh.supabase.co";
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const moderatorPassword = process.env.SUPPORT_MODERATOR_PASSWORD;
const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".ico": "image/x-icon"
};
const moderatorLoginAttempts = new Map();

function sendJson(response, status, value, headers = {}) {
    response.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        ...headers
    });
    response.end(JSON.stringify(value));
}

async function readJsonBody(request) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > 16 * 1024) {
            const error = new Error("İstek boyutu çok büyük.");
            error.statusCode = 413;
            throw error;
        }
        chunks.push(chunk);
    }

    try {
        return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
        const error = new Error("Geçersiz JSON isteği.");
        error.statusCode = 400;
        throw error;
    }
}

function requireBackendConfiguration() {
    if (!serviceRoleKey) {
        const error = new Error("Sunucuda SUPABASE_SERVICE_ROLE_KEY ayarlı değil.");
        error.statusCode = 503;
        throw error;
    }
}

async function supabaseRequest(resource, options = {}) {
    requireBackendConfiguration();
    const headers = {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json"
    };
    if (options.prefer) headers.Prefer = options.prefer;

    const response = await fetch(`${supabaseUrl}/rest/v1/${resource}`, {
        method: options.method || "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    const responseText = await response.text();
    let data = null;
    if (responseText) {
        try {
            data = JSON.parse(responseText);
        } catch {
            data = { message: responseText };
        }
    }
    if (!response.ok) {
        const error = new Error(data?.message || `Supabase isteği başarısız oldu (${response.status}).`);
        error.statusCode = response.status >= 400 && response.status < 500 ? 400 : 502;
        throw error;
    }
    return data;
}

function hashTicketCode(ticketCode) {
    if (typeof ticketCode !== "string" || !/^[a-f0-9]{64}$/i.test(ticketCode)) {
        const error = new Error("Ticket kodu geçersiz.");
        error.statusCode = 400;
        throw error;
    }
    return createHash("sha256").update(ticketCode.toLowerCase()).digest("hex");
}

function cleanTicket(ticket) {
    if (!ticket) return null;
    return {
        id: ticket.id,
        category: ticket.category,
        subject: ticket.subject,
        initial_message: ticket.initial_message,
        status: ticket.status,
        created_at: ticket.created_at,
        updated_at: ticket.updated_at
    };
}

function validateMessage(value, label) {
    if (typeof value !== "string") {
        const error = new Error(`${label} geçersiz.`);
        error.statusCode = 400;
        throw error;
    }
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 3000) {
        const error = new Error(`${label} 1-3000 karakter olmalı.`);
        error.statusCode = 400;
        throw error;
    }
    return trimmed;
}

async function findTicketByCode(ticketCode) {
    const accessCodeHash = hashTicketCode(ticketCode);
    const query = new URLSearchParams({
        access_code_hash: `eq.${accessCodeHash}`,
        select: "id,category,subject,initial_message,status,created_at,updated_at",
        limit: "1"
    });
    const tickets = await supabaseRequest(`support_tickets?${query}`);
    if (!tickets.length) {
        const error = new Error("Bu ticket koduyla eşleşen bir ticket bulunamadı.");
        error.statusCode = 404;
        throw error;
    }
    return tickets[0];
}

async function findTicketById(ticketId) {
    const query = new URLSearchParams({
        id: `eq.${ticketId}`,
        select: "id,category,subject,initial_message,status,created_at,updated_at",
        limit: "1"
    });
    const [ticket] = await supabaseRequest(`support_tickets?${query}`);
    if (!ticket) {
        const error = new Error("Ticket bulunamadı.");
        error.statusCode = 404;
        throw error;
    }
    return ticket;
}

async function getTicketMessages(ticketId) {
    const query = new URLSearchParams({
        ticket_id: `eq.${ticketId}`,
        select: "id,sender_role,body,created_at",
        order: "created_at.asc"
    });
    return supabaseRequest(`support_ticket_messages?${query}`);
}

async function deleteSupportTicket(ticketId) {
    const deletedTickets = await supabaseRequest(`support_tickets?id=eq.${ticketId}`, {
        method: "DELETE",
        prefer: "return=representation"
    });
    if (!deletedTickets?.length) {
        const error = new Error("Ticket bulunamadı veya zaten silinmiş.");
        error.statusCode = 404;
        throw error;
    }
}

function encodeBase64Url(value) {
    return Buffer.from(value).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function moderatorSessionSignature(payload) {
    return createHmac("sha256", `${moderatorPassword}:${serviceRoleKey}`).update(payload).digest("hex");
}

function createModeratorSession() {
    const payload = encodeBase64Url(JSON.stringify({ expiresAt: Date.now() + 8 * 60 * 60 * 1000 }));
    return `${payload}.${moderatorSessionSignature(payload)}`;
}

function getCookie(request, name) {
    const cookies = request.headers.cookie || "";
    const match = cookies.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
    return match ? match.slice(name.length + 1) : "";
}

function isModeratorSessionValid(request) {
    if (!moderatorPassword || !serviceRoleKey) return false;
    const [payload, signature] = getCookie(request, "support_moderator").split(".");
    if (!payload || !signature) return false;

    const expected = moderatorSessionSignature(payload);
    const providedBuffer = Buffer.from(signature, "hex");
    const expectedBuffer = Buffer.from(expected, "hex");
    if (providedBuffer.length !== expectedBuffer.length || !timingSafeEqual(providedBuffer, expectedBuffer)) return false;

    try {
        const session = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
        return Number.isFinite(session.expiresAt) && session.expiresAt > Date.now();
    } catch {
        return false;
    }
}

function requireModerator(request) {
    requireBackendConfiguration();
    if (!moderatorPassword) {
        const error = new Error("Sunucuda SUPPORT_MODERATOR_PASSWORD ayarlı değil.");
        error.statusCode = 503;
        throw error;
    }
    if (!isModeratorSessionValid(request)) {
        const error = new Error("Moderatör girişi gerekli.");
        error.statusCode = 401;
        throw error;
    }
}

function secureCookie(request) {
    return request.socket.encrypted || request.headers["x-forwarded-proto"] === "https";
}

function moderatorCookie(request, value, maxAge) {
    return `support_moderator=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secureCookie(request) ? "; Secure" : ""}`;
}

function checkModeratorLoginLimit(request) {
    const address = request.socket.remoteAddress || "unknown";
    const now = Date.now();
    const entry = moderatorLoginAttempts.get(address);
    if (entry?.lockedUntil > now) {
        const error = new Error("Çok fazla hatalı deneme yapıldı. Bir süre sonra tekrar dene.");
        error.statusCode = 429;
        throw error;
    }
    if (!entry || now - entry.startedAt > 15 * 60 * 1000) {
        moderatorLoginAttempts.set(address, { count: 0, startedAt: now, lockedUntil: 0 });
    }
    return address;
}

function recordModeratorLoginFailure(address) {
    const entry = moderatorLoginAttempts.get(address);
    entry.count += 1;
    if (entry.count >= 5) entry.lockedUntil = Date.now() + 15 * 60 * 1000;
}

async function handleApiRequest(request, response, requestUrl) {
    try {
        if (request.method === "POST" && requestUrl.pathname === "/api/support/tickets") {
            const body = await readJsonBody(request);
            if (!["gameplay", "technical"].includes(body.category)) {
                const error = new Error("Geçerli bir destek türü seç.");
                error.statusCode = 400;
                throw error;
            }
            const subject = validateMessage(body.subject, "Konu");
            if (subject.length > 120) {
                const error = new Error("Konu en fazla 120 karakter olabilir.");
                error.statusCode = 400;
                throw error;
            }
            const initialMessage = validateMessage(body.initialMessage, "İlk mesaj");
            const ticketCode = randomBytes(32).toString("hex");
            const [ticket] = await supabaseRequest("support_tickets", {
                method: "POST",
                prefer: "return=representation",
                body: [{
                    access_code_hash: hashTicketCode(ticketCode),
                    category: body.category,
                    subject,
                    initial_message: initialMessage,
                    status: "open"
                }]
            });
            sendJson(response, 201, { ticketCode, ticket: cleanTicket(ticket) });
            return;
        }

        if (request.method === "POST" && requestUrl.pathname === "/api/support/tickets/access") {
            const body = await readJsonBody(request);
            const ticket = await findTicketByCode(body.ticketCode);
            const messages = await getTicketMessages(ticket.id);
            sendJson(response, 200, { ticket: cleanTicket(ticket), messages });
            return;
        }

        if (request.method === "POST" && requestUrl.pathname === "/api/support/tickets/messages") {
            const body = await readJsonBody(request);
            const ticket = await findTicketByCode(body.ticketCode);
            if (ticket.status === "closed") {
                const error = new Error("Bu ticket kapatılmış; yeni mesaj gönderilemez.");
                error.statusCode = 409;
                throw error;
            }
            const message = {
                ticket_id: ticket.id,
                sender_role: "user",
                body: validateMessage(body.message, "Mesaj")
            };
            const [savedMessage] = await supabaseRequest("support_ticket_messages", {
                method: "POST",
                prefer: "return=representation",
                body: [message]
            });
            await supabaseRequest(`support_tickets?id=eq.${ticket.id}`, {
                method: "PATCH",
                body: { status: "open" }
            });
            sendJson(response, 201, { message: savedMessage });
            return;
        }

        if (request.method === "POST" && requestUrl.pathname === "/api/mod/support/login") {
            requireBackendConfiguration();
            if (!moderatorPassword) {
                const error = new Error("Sunucuda SUPPORT_MODERATOR_PASSWORD ayarlı değil.");
                error.statusCode = 503;
                throw error;
            }
            const address = checkModeratorLoginLimit(request);
            const body = await readJsonBody(request);
            const supplied = createHash("sha256").update(String(body.password || "")).digest();
            const expected = createHash("sha256").update(moderatorPassword).digest();
            if (!timingSafeEqual(supplied, expected)) {
                recordModeratorLoginFailure(address);
                const error = new Error("Moderatör şifresi hatalı.");
                error.statusCode = 401;
                throw error;
            }
            moderatorLoginAttempts.delete(address);
            sendJson(response, 200, { ok: true }, {
                "Set-Cookie": moderatorCookie(request, createModeratorSession(), 8 * 60 * 60)
            });
            return;
        }

        if (request.method === "POST" && requestUrl.pathname === "/api/mod/support/logout") {
            sendJson(response, 200, { ok: true }, {
                "Set-Cookie": moderatorCookie(request, "", 0)
            });
            return;
        }

        if (requestUrl.pathname.startsWith("/api/mod/support/")) requireModerator(request);

        if (request.method === "GET" && requestUrl.pathname === "/api/mod/support/tickets") {
            const query = new URLSearchParams({
                select: "id,category,subject,initial_message,status,created_at,updated_at",
                order: "updated_at.desc"
            });
            const tickets = await supabaseRequest(`support_tickets?${query}`);
            sendJson(response, 200, { tickets: tickets.map(cleanTicket) });
            return;
        }

        const moderatorMessagesMatch = requestUrl.pathname.match(/^\/api\/mod\/support\/tickets\/([0-9a-f-]{36})\/messages$/i);
        if (moderatorMessagesMatch && request.method === "GET") {
            const ticketId = moderatorMessagesMatch[1];
            const ticket = await findTicketById(ticketId);
            sendJson(response, 200, { ticket: cleanTicket(ticket), messages: await getTicketMessages(ticketId) });
            return;
        }

        if (moderatorMessagesMatch && request.method === "POST") {
            const ticketId = moderatorMessagesMatch[1];
            const ticket = await findTicketById(ticketId);
            if (ticket.status === "closed") {
                const error = new Error("Bu ticket kapatılmış; yeniden açıp yanıt gönder.");
                error.statusCode = 409;
                throw error;
            }
            const body = await readJsonBody(request);
            const [savedMessage] = await supabaseRequest("support_ticket_messages", {
                method: "POST",
                prefer: "return=representation",
                body: [{
                    ticket_id: ticketId,
                    sender_role: "moderator",
                    body: validateMessage(body.message, "Mesaj")
                }]
            });
            await supabaseRequest(`support_tickets?id=eq.${ticketId}`, {
                method: "PATCH",
                body: { status: "waiting_user" }
            });
            sendJson(response, 201, { message: savedMessage });
            return;
        }

        const moderatorStatusMatch = requestUrl.pathname.match(/^\/api\/mod\/support\/tickets\/([0-9a-f-]{36})\/status$/i);
        if (moderatorStatusMatch && request.method === "PATCH") {
            const body = await readJsonBody(request);
            if (!["open", "waiting_user", "closed"].includes(body.status)) {
                const error = new Error("Ticket durumu geçersiz.");
                error.statusCode = 400;
                throw error;
            }
            if (body.status === "closed") {
                await deleteSupportTicket(moderatorStatusMatch[1]);
                sendJson(response, 200, { ok: true, deleted: true });
                return;
            }
            await findTicketById(moderatorStatusMatch[1]);
            await supabaseRequest(`support_tickets?id=eq.${moderatorStatusMatch[1]}`, {
                method: "PATCH",
                body: { status: body.status }
            });
            sendJson(response, 200, { ok: true });
            return;
        }

        const moderatorTicketMatch = requestUrl.pathname.match(/^\/api\/mod\/support\/tickets\/([0-9a-f-]{36})$/i);
        if (moderatorTicketMatch && request.method === "DELETE") {
            await deleteSupportTicket(moderatorTicketMatch[1]);
            sendJson(response, 200, { ok: true, deleted: true });
            return;
        }

        const error = new Error("API adresi bulunamadı.");
        error.statusCode = 404;
        throw error;
    } catch (error) {
        if (!error.statusCode || error.statusCode >= 500) {
            console.error("API isteğinde hata oluştu:", error);
        }
        sendJson(response, error.statusCode || 500, { error: error.message || "Beklenmeyen sunucu hatası." });
    }
}

const server = http.createServer(async (request, response) => {
    const requestUrl = new URL(request.url, `http://${request.headers.host || "localhost"}`);
    if (requestUrl.pathname.startsWith("/api/")) {
        await handleApiRequest(request, response, requestUrl);
        return;
    }

    if (!["GET", "HEAD"].includes(request.method)) {
        response.writeHead(405, { Allow: "GET, HEAD" });
        response.end("Method not allowed");
        return;
    }

    let requestedPath;
    try {
        requestedPath = decodeURIComponent(requestUrl.pathname);
    } catch {
        response.writeHead(400);
        response.end("Bad request");
        return;
    }
    const relativePath = requestedPath === "/" ? "index.html" : requestedPath.replace(/^\/+/, "");
    const filePath = path.resolve(root, relativePath);

    if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
        response.writeHead(403);
        response.end("Forbidden");
        return;
    }

    try {
        const stats = await fs.stat(filePath);
        if (!stats.isFile()) throw new Error("Not a file");

        response.writeHead(200, {
            "Content-Type": contentTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream",
            "Cache-Control": "no-cache",
            "X-Content-Type-Options": "nosniff"
        });
        if (request.method === "HEAD") {
            response.end();
            return;
        }
        response.end(await fs.readFile(filePath));
    } catch {
        response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        response.end("Not found");
    }
});

server.listen(port, "0.0.0.0", () => {
    console.log(`Site http://localhost:${port} adresinde çalışıyor.`);
});
