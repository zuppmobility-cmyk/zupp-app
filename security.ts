import { Request, Response, NextFunction } from "express";
import rateLimit from "express-rate-limit";
import { db } from "./db";
import { securityEvents, blockedIps } from "@shared/schema";
import { eq, desc, gte, and } from "drizzle-orm";

function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (forwarded) return (typeof forwarded === "string" ? forwarded : forwarded[0]).split(",")[0].trim();
  return req.socket?.remoteAddress || "unknown";
}

async function logEvent(type: string, ip: string, path: string, details: string, blocked = false) {
  try {
    await db.insert(securityEvents).values({ type, ip, path, details, blocked });
  } catch (_) {}
}

async function isBlocked(ip: string): Promise<boolean> {
  const now = new Date();
  const [entry] = await db.select().from(blockedIps)
    .where(eq(blockedIps.ip, ip)).limit(1);
  if (!entry) return false;
  if (entry.expiresAt && entry.expiresAt < now) {
    await db.delete(blockedIps).where(eq(blockedIps.ip, ip));
    return false;
  }
  return true;
}

async function blockIp(ip: string, reason: string, hours = 24) {
  const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
  await db.insert(blockedIps).values({ ip, reason, expiresAt })
    .onConflictDoUpdate({ target: blockedIps.ip, set: { reason, expiresAt } });
}

// Middleware: bloqueia IPs na lista negra
export async function ipBlockMiddleware(req: Request, res: Response, next: NextFunction) {
  const ip = getClientIp(req);
  try {
    if (await isBlocked(ip)) {
      await logEvent("blocked_ip_access", ip, req.path, "IP bloqueado tentou acessar o sistema", true);
      return res.status(403).json({ error: "Acesso bloqueado. Entre em contato com o suporte." });
    }
  } catch (_) {}
  next();
}

// Rate limiter geral — 200 req por minuto por IP
export const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => getClientIp(req),
  handler: async (req, res) => {
    const ip = getClientIp(req);
    await logEvent("rate_limit", ip, req.path, "Muitas requisições", false);
    // Do NOT block IPs — just throttle the request
    res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
  },
});

// Rate limiter para rotas admin — 60 req por minuto
export const adminLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => getClientIp(req),
  handler: async (req, res) => {
    const ip = getClientIp(req);
    await logEvent("admin_rate_limit", ip, req.path, "Tentativa excessiva de acesso admin", false);
    // Do NOT block IPs — just throttle
    res.status(429).json({ error: "Acesso suspenso por segurança." });
  },
});

// Rate limiter para corridas — anti-fraude (máx 5 por minuto por IP)
export const rideLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  keyGenerator: (req) => getClientIp(req),
  handler: async (req, res) => {
    const ip = getClientIp(req);
    await logEvent("ride_fraud", ip, req.path, "Solicitação excessiva de corridas — possível fraude", true);
    res.status(429).json({ error: "Muitas solicitações de corrida. Aguarde." });
  },
});

// Detector de padrão suspeito (header incomum, bot, scanner)
// IMPORTANT: rejects suspicious requests but does NOT block IPs to avoid
// locking out legitimate users on shared IPs (proxies, Replit infrastructure).
export function suspiciousRequestDetector(req: Request, res: Response, next: NextFunction) {
  const ip = getClientIp(req);
  const ua = req.headers["user-agent"] || "";
  const suspicious = [
    /sqlmap/i, /nikto/i, /nmap/i, /masscan/i, /zgrab/i,
    /python-requests/i, /scrapy/i,
    /dirbuster/i, /burpsuite/i, /hydra/i, /medusa/i,
  ];
  if (suspicious.some(p => p.test(ua))) {
    logEvent("suspicious_ua", ip, req.path, `User-agent suspeito: ${ua.slice(0, 100)}`, true);
    // Do NOT call blockIp() — reject the request only, never ban the IP
    return res.status(403).json({ error: "Acesso negado." });
  }
  // Block path traversal and SQL injection attempts in URL
  const fullUrl = req.url;
  const dangerousPatterns = [
    /\.\.\//,/\/etc\/passwd/,/\/proc\//,
    /'.*OR.*'.*=/i,/UNION.*SELECT/i,/<script>/i,
    /base64_decode/i,
  ];
  if (dangerousPatterns.some(p => p.test(fullUrl))) {
    logEvent("injection_attempt", ip, req.path, `Tentativa de injeção: ${fullUrl.slice(0, 100)}`, true);
    // Do NOT call blockIp() — reject the request only, never ban the IP
    return res.status(403).json({ error: "Acesso negado." });
  }
  next();
}

// API para admin — listar eventos de segurança e IPs bloqueados
export async function getSecurityEvents() {
  return await db.select().from(securityEvents).orderBy(desc(securityEvents.createdAt)).limit(100);
}
export async function getBlockedIps() {
  return await db.select().from(blockedIps).orderBy(desc(blockedIps.blockedAt));
}
export async function unblockIp(ip: string) {
  await db.delete(blockedIps).where(eq(blockedIps.ip, ip));
}
export async function manualBlockIp(ip: string, reason: string) {
  await blockIp(ip, reason, 720);
}
