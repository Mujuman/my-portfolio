import { randomBytes } from "node:crypto";
import express from "express";
import session from "express-session";
import MongoStore from "connect-mongo";
import helmet from "helmet";
import mongoose from "mongoose";
import { connectDatabase, ensureInitialPortfolio } from "./database.js";
import {
  AdminUser,
  CertificateFile,
  Certification,
  ContactMessage,
  Profile,
  Project,
  ProjectImage,
  Skill
} from "./models.js";
import {
  createSlug,
  hasValidCsrfToken,
  limitRequests,
  matchesFileMagicBytes,
  passwordHashFormatIsValid,
  validOrigin,
  verifyPassword
} from "./security.js";

const app = express();
const router = express.Router();
const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};
const csrf = (req, res, next) => {
  if (!validOrigin(req)) {
    return res.status(403).json({ error: "This request origin is not allowed." });
  }
  if (!hasValidCsrfToken(req)) {
    return res.status(403).json({ error: "Your session has expired. Please sign in again." });
  }
  next();
};
const sameOrigin = (req, res, next) => {
  if (!validOrigin(req)) {
    return res.status(403).json({ error: "This request origin is not allowed." });
  }
  next();
};
const requireAdmin = (req, res, next) => {
  if (!req.session?.admin) {
    return res.status(401).json({ error: "Please sign in to continue." });
  }
  next();
};

app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      connectSrc: ["'self'", "https://www.google-analytics.com", "https://www.googletagmanager.com"],
      fontSrc: ["'self'", "data:", "https://fonts.gstatic.com", "https://unpkg.com"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      frameSrc: ["'self'", "https://www.google.com", "https://maps.google.com"],
      imgSrc: ["'self'", "data:", "https:"],
      objectSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://www.googletagmanager.com", "https://unpkg.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://unpkg.com"]
    }
  },
  frameguard: { action: "sameorigin" },
  crossOriginEmbedderPolicy: false
}));
const smallJsonParser = express.json({ limit: "20kb", type: "application/json" });
const imageJsonParser = express.json({ limit: "2mb", type: "application/json" });
const fileJsonParser = express.json({ limit: "4mb", type: "application/json" });
app.use((req, res, next) => {
  if (req.path === "/api/admin/images" && req.method === "POST") {
    return imageJsonParser(req, res, next);
  }
  if (req.path === "/api/admin/files" && req.method === "POST") {
    return fileJsonParser(req, res, next);
  }
  return smallJsonParser(req, res, next);
});

// CORS headers for cross-origin credential requests
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin && validOrigin(req)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-CSRF-Token, Authorization");
    res.setHeader("Access-Control-Max-Age", "86400");
  }

  // Always handle OPTIONS requests
  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  next();
});

let sessionStore;
let sessionMiddleware;

function isAdminConfigured() {
  if (!process.env.ADMIN_USERNAME || !process.env.SESSION_SECRET ||
    process.env.SESSION_SECRET.length < 32 ||
    !passwordHashFormatIsValid(process.env.ADMIN_PASSWORD_HASH) ||
    !process.env.APP_ORIGINS && !process.env.APP_ORIGIN) {
    return false;
  }
  const origins = (process.env.APP_ORIGINS || process.env.APP_ORIGIN)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return origins.length > 0 && origins.every((value) => {
    try {
      const origin = new URL(value);
      return origin.origin === value &&
        (origin.protocol === "https:" ||
          (origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname)));
    } catch {
      return false;
    }
  });
}

const initializeRequest = asyncRoute(async (req, res, next) => {
  try {
    await connectDatabase();
  } catch (error) {
    logDatabaseConnectionFailure(error);
    return res.status(503).json({ error: "The portfolio service is temporarily unavailable." });
  }

  try {
    if (!sessionStore) {
      sessionStore = MongoStore.create({
        client: mongoose.connection.getClient(),
        collectionName: "portfolio_sessions",
        ttl: 60 * 60 * 8,
        autoRemove: "native"
      });
      sessionStore.setMaxListeners(20);
      sessionMiddleware = session({
        name: "portfolio.sid",
        secret: process.env.SESSION_SECRET || "missing-session-secret-configure-before-use",
        store: sessionStore,
        resave: false,
        saveUninitialized: false,
        cookie: {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production" || process.env.VERCEL === "1",
          maxAge: 8 * 60 * 60 * 1000
        }
      });
    }
    sessionMiddleware(req, res, next);
  } catch {
    console.error("Portfolio session initialization failed.");
    return res.status(503).json({ error: "The portfolio service is temporarily unavailable." });
  }
});

function safeProfile(profile) {
  if (!profile) {
    return null;
  }
  const { _id, ...data } = profile;
  return data;
}

function validWebUrl(value, allowLocalMedia = false) {
  if (typeof value !== "string" || value.length > 500) {
    return false;
  }
  if (allowLocalMedia && (
    /^\/images\/[a-zA-Z0-9._%() -]+$/.test(value) ||
    /^\/api\/images\/[a-z0-9-]+$/.test(value) ||
    /^\/api\/files\/[a-z0-9-]+$/.test(value)
  )) {
    return true;
  }
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function sanitizeFilename(value, fallback = "certificate") {
  const cleaned = String(value || "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
  return cleaned || fallback;
}

function parseOrder(value) {
  const order = Number(value);
  return Number.isInteger(order) && order >= 0 && order <= 10000 ? order : null;
}

function publicError(res, error) {
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return res.status(400).json({ error: "Please check the submitted values and try again." });
  }
  if (error?.code === 11000) {
    return res.status(409).json({ error: "An item with that name already exists." });
  }
  console.error("Portfolio API operation failed.");
  return res.status(500).json({ error: "The request could not be completed." });
}

function logDatabaseConnectionFailure(error) {
  const message = error instanceof Error
    ? error.message.replace(/mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi, "mongodb+srv://[redacted]")
    : "Unknown database connection error.";
  console.error("Portfolio database connection failed.", {
    name: error instanceof Error ? error.name : "UnknownError",
    code: error?.code,
    message
  });
}

router.get("/health", (req, res) => {
  res.json({ status: "ok", endpoints: "skills and projects GET endpoints added" });
});

router.get("/portfolio", asyncRoute(async (req, res) => {
  await ensureInitialPortfolio();
  const [profile, skills, projects, certifications] = await Promise.all([
    Profile.findById("owner-profile").lean(),
    Skill.find().sort({ order: 1, name: 1 }).lean(),
    Project.find().sort({ order: 1, title: 1 }).lean(),
    Certification.find().sort({ order: 1, title: 1 }).lean()
  ]);
  res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
  res.json({
    profile: safeProfile(profile),
    skills: skills.map(({ _id, name, percent, order }) => ({ id: _id, name, percent, order })),
    projects: projects.map(({ _id, ...project }) => ({ id: _id, ...project })),
    certifications: certifications.map(({ _id, ...cert }) => ({ id: _id, ...cert }))
  });
}));

router.post("/contact", sameOrigin, asyncRoute(async (req, res) => {
  if (req.body?.website) {
    return res.status(201).json({ message: "Thanks for your message." });
  }
  if (!await limitRequests(req, "contact", 5, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many messages. Please try again later." });
  }

  const { name, email, phone = "", message } = req.body || {};
  if (typeof name !== "string" || !name.trim() || name.trim().length > 80 ||
    typeof email !== "string" || email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof phone !== "string" || phone.length > 40 ||
    typeof message !== "string" || !message.trim() || message.trim().length > 3000) {
    return res.status(400).json({ error: "Please complete each field with valid information." });
  }

  await ContactMessage.create({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    phone: phone.trim(),
    message: message.trim()
  });
  res.status(201).json({ message: "Thanks for your message. I'll be in touch soon." });
}));

router.post("/admin/login", asyncRoute(async (req, res) => {
  if (!validOrigin(req)) {
    return res.status(403).json({ error: "This request origin is not allowed." });
  }
  if (!await limitRequests(req, "login", 8, 15 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many sign-in attempts. Try again in 15 minutes." });
  }

  const username = typeof req.body?.username === "string" ? req.body.username : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";

  // Try MongoDB authentication first
  if (username && password) {
    try {
      const adminUser = await AdminUser.findOne({ username: username }).lean();
      if (adminUser && verifyPassword(password, adminUser.passwordHash)) {
        await new Promise((resolve, reject) => {
          req.session.regenerate((error) => error ? reject(error) : resolve());
        });
        req.session.admin = true;
        req.session.username = adminUser.username;
        req.session.csrfToken = randomBytes(32).toString("hex");
        return res.json({ username: adminUser.username, csrfToken: req.session.csrfToken });
      }
    } catch (error) {
      // MongoDB check failed, continue to env var check
    }
  }

  // Fall back to environment variable authentication
  if (!isAdminConfigured()) {
    return res.status(503).json({ error: "Admin authentication is not configured." });
  }

  const usernameMatches = username.length <= 100 &&
    username === process.env.ADMIN_USERNAME;
  const passwordMatches = password.length <= 1024 &&
    verifyPassword(password, process.env.ADMIN_PASSWORD_HASH);
  if (!usernameMatches || !passwordMatches) {
    return res.status(401).json({ error: "The username or password is incorrect." });
  }

  await new Promise((resolve, reject) => {
    req.session.regenerate((error) => error ? reject(error) : resolve());
  });
  req.session.admin = true;
  req.session.username = process.env.ADMIN_USERNAME;
  req.session.csrfToken = randomBytes(32).toString("hex");
  res.json({ username: process.env.ADMIN_USERNAME, csrfToken: req.session.csrfToken });
}));

router.get("/admin/session", requireAdmin, (req, res) => {
  if (!req.session.username && !isAdminConfigured()) {
    return res.status(503).json({ error: "Admin authentication is not configured." });
  }
  res.set("Cache-Control", "no-store");
  res.json({
    username: req.session.username || process.env.ADMIN_USERNAME,
    csrfToken: req.session.csrfToken
  });
});

router.post("/admin/logout", requireAdmin, csrf, asyncRoute(async (req, res) => {
  await new Promise((resolve, reject) => {
    req.session.destroy((error) => error ? reject(error) : resolve());
  });
  res.clearCookie("portfolio.sid", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" || process.env.VERCEL === "1"
  });
  res.status(204).end();
}));

router.get("/admin/portfolio", requireAdmin, asyncRoute(async (req, res) => {
  if (!req.session.username && !isAdminConfigured()) {
    return res.status(503).json({ error: "Admin authentication is not configured." });
  }
  await ensureInitialPortfolio();
  const [profile, skills, projects, certifications] = await Promise.all([
    Profile.findById("owner-profile").lean(),
    Skill.find().sort({ order: 1, name: 1 }).lean(),
    Project.find().sort({ order: 1, title: 1 }).lean(),
    Certification.find().sort({ order: 1, title: 1 }).lean()
  ]);
  res.set("Cache-Control", "no-store");
  res.json({
    profile: safeProfile(profile),
    skills: skills.map(({ _id, ...skill }) => ({ id: _id, ...skill })),
    projects: projects.map(({ _id, ...project }) => ({ id: _id, ...project })),
    certifications: certifications.map(({ _id, ...cert }) => ({ id: _id, ...cert }))
  });
}));

router.put("/admin/profile", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const fields = [
    "name", "role", "bio", "age", "gender", "languages", "email",
    "work", "freelance", "phone", "country", "experienceYears",
    "projectCount", "clientCount"
  ];
  const profile = Object.fromEntries(fields
    .filter((field) => Object.hasOwn(req.body || {}, field))
    .map((field) => [field, req.body[field]]));
  if (Object.keys(profile).length !== fields.length) {
    return res.status(400).json({ error: "Please provide all profile fields." });
  }

  const updated = await Profile.findByIdAndUpdate(
    "owner-profile",
    { $set: profile },
    { new: true, runValidators: true, upsert: true, setDefaultsOnInsert: true }
  ).lean();
  res.json({ profile: safeProfile(updated) });
}));

router.get("/admin/skills/:id", requireAdmin, asyncRoute(async (req, res) => {
  const skill = await Skill.findById(req.params.id).lean();
  if (!skill) {
    return res.status(404).json({ error: "Skill not found." });
  }
  res.json({ skill: { id: skill._id, name: skill.name, percent: skill.percent, order: skill.order } });
}));

router.post("/admin/skills", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const { name, percent, order = 0 } = req.body || {};
  const normalizedName = typeof name === "string" ? name.trim() : "";
  const parsedPercent = Number(percent);
  const parsedOrder = parseOrder(order);
  const slug = createSlug(normalizedName);
  if (!normalizedName || normalizedName.length > 60 || !slug || !Number.isInteger(parsedPercent) ||
    parsedPercent < 0 || parsedPercent > 100 || parsedOrder === null) {
    return res.status(400).json({ error: "Enter a skill name with letters or numbers and a whole-number percentage from 0 to 100." });
  }
  const skill = await Skill.create({
    _id: slug,
    name: normalizedName,
    percent: parsedPercent,
    order: parsedOrder
  });
  res.status(201).json({ skill: { id: skill._id, name: skill.name, percent: skill.percent, order: skill.order } });
}));

router.put("/admin/skills/:id", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const skillId = req.params.id;
  const { name, percent, order = 0 } = req.body || {};
  const normalizedName = typeof name === "string" ? name.trim() : "";
  const parsedPercent = Number(percent);
  const parsedOrder = parseOrder(order);
  if (!normalizedName || normalizedName.length > 60 || !Number.isInteger(parsedPercent) ||
    parsedPercent < 0 || parsedPercent > 100 || parsedOrder === null) {
    return res.status(400).json({ error: "Enter a skill name and a whole-number percentage from 0 to 100." });
  }
  const skill = await Skill.findByIdAndUpdate(skillId, {
    $set: { name: normalizedName, percent: parsedPercent, order: parsedOrder }
  }, { new: true, runValidators: true }).lean();
  if (!skill) {
    console.log(`Skill not found for update: ${skillId}`);
    return res.status(404).json({ error: "Skill not found." });
  }
  console.log(`Skill updated: ${skillId}`);
  res.json({ skill: { id: skill._id, name: skill.name, percent: skill.percent, order: skill.order } });
}));

router.delete("/admin/skills/:id", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const skillId = req.params.id;
  console.log(`Attempting to delete skill: ${skillId}`);
  const result = await Skill.findByIdAndDelete(skillId);
  if (!result) {
    console.log(`Skill not found: ${skillId}`);
    return res.status(404).json({ error: "Skill not found." });
  }
  console.log(`Skill deleted successfully: ${skillId}`);
  res.status(204).end();
}));

router.post("/admin/projects", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const project = normalizeProject(req.body);
  if (project.error) {
    return res.status(400).json({ error: project.error });
  }
  const created = await Project.create({ _id: createSlug(project.value.title), ...project.value });
  res.status(201).json({ project: { id: created._id, ...created.toObject() } });
}));

router.get("/admin/projects/:id", requireAdmin, asyncRoute(async (req, res) => {
  const project = await Project.findById(req.params.id).lean();
  if (!project) {
    return res.status(404).json({ error: "Project not found." });
  }
  res.json({ project: { id: project._id, ...project } });
}));

router.put("/admin/projects/:id", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const project = normalizeProject(req.body);
  if (project.error) {
    return res.status(400).json({ error: project.error });
  }
  const updated = await Project.findByIdAndUpdate(req.params.id, {
    $set: project.value
  }, { new: true, runValidators: true }).lean();
  if (!updated) {
    return res.status(404).json({ error: "Project not found." });
  }
  res.json({ project: { id: updated._id, ...updated } });
}));

function normalizeProject(body = {}) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const technologies = typeof body.technologies === "string" ? body.technologies.trim() : "";
  const imageUrl = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
  const liveUrl = typeof body.liveUrl === "string" ? body.liveUrl.trim() : "";
  const sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl.trim() : "";
  const order = parseOrder(body.order ?? 0);

  if (!title || title.length > 120 || !createSlug(title)) {
    return { error: "Enter a project title (up to 120 characters) containing letters or numbers." };
  }
  if (!description || description.length > 1000) {
    return { error: "Enter a project description (up to 1000 characters)." };
  }
  if (technologies.length > 300) {
    return { error: "Technologies must be 300 characters or fewer." };
  }
  if (!validWebUrl(imageUrl, true)) {
    return { error: "Image must be uploaded, a site path (/images/file.png), or an https:// URL (local computer paths like C:\\... cannot load online)." };
  }
  if (liveUrl && !validWebUrl(liveUrl)) {
    return { error: "Live demo URL must be a valid https:// link." };
  }
  if (sourceUrl && !validWebUrl(sourceUrl)) {
    return { error: "Source code URL must be a valid https:// link." };
  }
  if (order === null) {
    return { error: "Display order must be a whole number from 0 to 10000." };
  }
  return { value: { title, description, technologies, imageUrl, liveUrl, sourceUrl, order } };
}

router.post("/admin/images", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const dataUrl = typeof req.body?.dataUrl === "string" ? req.body.dataUrl.trim() : "";
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    return res.status(400).json({ error: "Upload a valid PNG, JPEG, or WebP image." });
  }
  const contentType = match[1];
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > 1500000 || !matchesFileMagicBytes(buffer, contentType)) {
    return res.status(400).json({ error: "Uploaded image must be a valid PNG, JPEG, or WebP under 1.5 MB." });
  }

  const imageId = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  await ProjectImage.create({
    _id: imageId,
    contentType,
    data: buffer,
    size: buffer.length
  });
  res.status(201).json({ imageUrl: `/api/images/${imageId}` });
}));

router.post("/admin/files", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const dataUrl = typeof req.body?.dataUrl === "string" ? req.body.dataUrl.trim() : "";
  const match = /^data:(application\/pdf|image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) {
    return res.status(400).json({ error: "Upload a valid PDF, PNG, JPEG, or WebP file." });
  }
  const contentType = match[1];
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > 2800000 || !matchesFileMagicBytes(buffer, contentType)) {
    return res.status(400).json({ error: "Uploaded certificate must be a valid PDF or image under 2.8 MB." });
  }

  const fileId = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  const defaultExt = contentType === "application/pdf" ? "pdf" : contentType.split("/")[1];
  const filename = sanitizeFilename(req.body?.filename, `certificate.${defaultExt}`);
  await CertificateFile.create({
    _id: fileId,
    filename,
    contentType,
    data: buffer,
    size: buffer.length
  });
  res.status(201).json({
    fileUrl: `/api/files/${fileId}`,
    fileType: contentType === "application/pdf" ? "pdf" : "image",
    filename
  });
}));

function normalizeCertification(body = {}) {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const issuer = typeof body.issuer === "string" ? body.issuer.trim() : "";
  const issueDate = typeof body.issueDate === "string" ? body.issueDate.trim() : "";
  const credentialId = typeof body.credentialId === "string" ? body.credentialId.trim() : "";
  const credentialUrl = typeof body.credentialUrl === "string" ? body.credentialUrl.trim() : "";
  const fileUrl = typeof body.fileUrl === "string" ? body.fileUrl.trim() : "";
  const rawType = typeof body.fileType === "string" ? body.fileType.trim().toLowerCase() : "";
  const fileType = rawType === "pdf" || rawType === "image"
    ? rawType
    : (/\.pdf(?:[?#].*)?$/i.test(fileUrl) ? "pdf" : "image");
  const order = parseOrder(body.order ?? 0);

  if (!title || title.length > 140 || !createSlug(title)) {
    return { error: "Enter a certification title (up to 140 characters)." };
  }
  if (!issuer || issuer.length > 120) {
    return { error: "Enter the issuing organization (up to 120 characters)." };
  }
  if (issueDate.length > 40 || credentialId.length > 100) {
    return { error: "Issue date or credential ID is too long." };
  }
  if (!validWebUrl(fileUrl, true)) {
    return { error: "Upload a PDF or image certificate, or enter an https:// URL." };
  }
  if (credentialUrl && !validWebUrl(credentialUrl)) {
    return { error: "Verification URL must be a valid https:// link." };
  }
  if (order === null) {
    return { error: "Display order must be a whole number from 0 to 10000." };
  }
  return {
    value: { title, issuer, issueDate, credentialId, credentialUrl, fileUrl, fileType, order }
  };
}

router.get("/admin/certifications/:id", requireAdmin, asyncRoute(async (req, res) => {
  const certification = await Certification.findById(req.params.id).lean();
  if (!certification) {
    return res.status(404).json({ error: "Certification not found." });
  }
  res.json({ certification: { id: certification._id, ...certification } });
}));

router.post("/admin/certifications", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const cert = normalizeCertification(req.body);
  if (cert.error) {
    return res.status(400).json({ error: cert.error });
  }
  const baseSlug = createSlug(cert.value.title);
  const existing = await Certification.exists({ _id: baseSlug });
  const id = existing ? `${baseSlug}-${randomBytes(2).toString("hex")}` : baseSlug;
  const created = await Certification.create({ _id: id, ...cert.value });
  res.status(201).json({ certification: { id: created._id, ...created.toObject() } });
}));

router.put("/admin/certifications/:id", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const cert = normalizeCertification(req.body);
  if (cert.error) {
    return res.status(400).json({ error: cert.error });
  }
  const updated = await Certification.findByIdAndUpdate(
    req.params.id,
    { $set: cert.value },
    { new: true, runValidators: true }
  ).lean();
  if (!updated) {
    return res.status(404).json({ error: "Certification not found." });
  }
  res.json({ certification: { id: updated._id, ...updated } });
}));

router.delete("/admin/certifications/:id", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const result = await Certification.findByIdAndDelete(req.params.id);
  if (!result) {
    return res.status(404).json({ error: "Certification not found." });
  }
  if (typeof result.fileUrl === "string" && result.fileUrl.startsWith("/api/files/")) {
    const fileId = result.fileUrl.slice("/api/files/".length);
    if (/^[a-z0-9-]+$/.test(fileId)) {
      await CertificateFile.findByIdAndDelete(fileId).catch(() => {});
    }
  }
  res.status(204).end();
}));

router.delete("/admin/projects/:id", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const projectId = req.params.id;
  console.log(`Attempting to delete project: ${projectId}`);
  const result = await Project.findByIdAndDelete(projectId);
  if (!result) {
    console.log(`Project not found: ${projectId}`);
    return res.status(404).json({ error: "Project not found." });
  }
  if (typeof result.imageUrl === "string" && result.imageUrl.startsWith("/api/images/")) {
    const imageId = result.imageUrl.slice("/api/images/".length);
    if (/^[a-z0-9-]+$/.test(imageId)) {
      await ProjectImage.findByIdAndDelete(imageId).catch(() => {});
    }
  }
  console.log(`Project deleted successfully: ${projectId}`);
  res.status(204).end();
}));

router.get("/admin/messages", requireAdmin, asyncRoute(async (req, res) => {
  const messages = await ContactMessage.find()
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  res.set("Cache-Control", "no-store");
  res.json({ messages });
}));

router.patch("/admin/messages/:id", requireAdmin, csrf, asyncRoute(async (req, res) => {
  if (typeof req.body?.read !== "boolean") {
    return res.status(400).json({ error: "Choose whether the message has been read." });
  }
  const message = await ContactMessage.findByIdAndUpdate(req.params.id, {
    $set: { readAt: req.body.read ? new Date() : null }
  }, { new: true }).lean();
  if (!message) {
    return res.status(404).json({ error: "Message not found." });
  }
  res.json({ message });
}));

router.delete("/admin/messages/:id", requireAdmin, csrf, asyncRoute(async (req, res) => {
  const message = await ContactMessage.findByIdAndDelete(req.params.id);
  if (!message) {
    return res.status(404).json({ error: "Message not found." });
  }
  res.status(204).end();
}));

router.use((req, res) => {
  res.status(404).json({ error: "API endpoint not found." });
});

async function ensureApiReady(req, res, next) {
  try {
    await connectDatabase();
    return next();
  } catch (error) {
    logDatabaseConnectionFailure(error);
    return res.status(503).json({ error: "The portfolio service is temporarily unavailable." });
  }
}

app.get("/api/images/:id", ensureApiReady, asyncRoute(async (req, res) => {
  if (!/^[a-z0-9-]+$/.test(req.params.id)) {
    return res.status(404).json({ error: "Image not found." });
  }
  const image = await ProjectImage.findById(req.params.id).lean();
  if (!image) {
    return res.status(404).json({ error: "Image not found." });
  }
  const body = Buffer.isBuffer(image.data) ? image.data : Buffer.from(image.data.buffer);
  res.set("Content-Type", image.contentType);
  res.set("Cache-Control", "public, max-age=31536000, immutable");
  res.set("X-Content-Type-Options", "nosniff");
  res.send(body);
}));

app.get("/api/files/:id", ensureApiReady, asyncRoute(async (req, res) => {
  if (!/^[a-z0-9-]+$/.test(req.params.id)) {
    return res.status(404).json({ error: "File not found." });
  }
  const file = await CertificateFile.findById(req.params.id).lean();
  if (!file) {
    return res.status(404).json({ error: "File not found." });
  }
  const body = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data.buffer);
  res.set("Content-Type", file.contentType);
  res.set("Content-Disposition", `inline; filename="${sanitizeFilename(file.filename)}"`);
  res.set("Cache-Control", "public, max-age=31536000, immutable");
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "SAMEORIGIN");
  res.set(
    "Content-Security-Policy",
    "default-src 'self'; object-src 'self'; frame-ancestors 'self' https://mujahidh.vercel.app https://mujahidh-admin.vercel.app http://localhost:3000"
  );
  res.send(body);
}));

app.use("/api", ensureApiReady, initializeRequest, router);
app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }
  if (error?.type === "entity.too.large") {
    return res.status(413).json({ error: "The submitted data is too large." });
  }
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(400).json({ error: "The request body must be valid JSON." });
  }
  return publicError(res, error);
});

export default app;
