import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import app from "../server/app.js";
import { CertificateFile, Certification, ProjectImage } from "../server/models.js";
import { matchesFileMagicBytes } from "../server/security.js";

function collectRoutes(expressApp) {
  const routes = [];
  for (const layer of expressApp._router.stack) {
    if (layer.name === "router" && layer.handle?.stack) {
      for (const routeLayer of layer.handle.stack) {
        if (routeLayer.route) {
          const methods = Object.keys(routeLayer.route.methods).map((m) => m.toUpperCase());
          routes.push({ path: routeLayer.route.path, methods });
        }
      }
    } else if (layer.route) {
      const methods = Object.keys(layer.route.methods).map((m) => m.toUpperCase());
      routes.push({ path: layer.route.path, methods });
    }
  }
  return routes;
}

test("server exposes all required admin CRUD endpoints", () => {
  const routes = collectRoutes(app);
  const expected = [
    ["GET", "/health"],
    ["GET", "/portfolio"],
    ["POST", "/contact"],
    ["POST", "/admin/login"],
    ["GET", "/admin/session"],
    ["POST", "/admin/logout"],
    ["GET", "/admin/portfolio"],
    ["PUT", "/admin/profile"],
    ["GET", "/admin/skills/:id"],
    ["POST", "/admin/skills"],
    ["PUT", "/admin/skills/:id"],
    ["DELETE", "/admin/skills/:id"],
    ["POST", "/admin/images"],
    ["GET", "/api/images/:id"],
    ["POST", "/admin/files"],
    ["GET", "/api/files/:id"],
    ["GET", "/admin/projects/:id"],
    ["POST", "/admin/projects"],
    ["PUT", "/admin/projects/:id"],
    ["DELETE", "/admin/projects/:id"],
    ["GET", "/admin/certifications/:id"],
    ["POST", "/admin/certifications"],
    ["PUT", "/admin/certifications/:id"],
    ["DELETE", "/admin/certifications/:id"],
    ["GET", "/admin/messages"],
    ["PATCH", "/admin/messages/:id"],
    ["DELETE", "/admin/messages/:id"]
  ];

  for (const [method, routePath] of expected) {
    const match = routes.find((r) => r.path === routePath && r.methods.includes(method));
    assert.ok(match, `Missing route ${method} ${routePath}`);
  }
});

test("ProjectImage model validates image metadata and rejects unsafe types or sizes", async () => {
  await assert.doesNotReject(
    new ProjectImage({
      _id: "img-123abc",
      contentType: "image/png",
      data: Buffer.from("png"),
      size: 3
    }).validate()
  );
  await assert.rejects(
    new ProjectImage({
      _id: "img-123abc",
      contentType: "image/svg+xml",
      data: Buffer.from("<svg/>"),
      size: 6
    }).validate(),
    { name: "ValidationError" }
  );
  await assert.rejects(
    new ProjectImage({
      _id: "../bad-id",
      contentType: "image/png",
      data: Buffer.from("png"),
      size: 3
    }).validate(),
    { name: "ValidationError" }
  );
});

test("CertificateFile, Certification models, and magic-byte validation enforce safe types", async () => {
  await assert.doesNotReject(
    new CertificateFile({
      _id: "cert-123abc",
      filename: "aws-cert.pdf",
      contentType: "application/pdf",
      data: Buffer.from("%PDF-1.4"),
      size: 8
    }).validate()
  );
  await assert.rejects(
    new CertificateFile({
      _id: "cert-123abc",
      filename: "script.html",
      contentType: "text/html",
      data: Buffer.from("<script/>"),
      size: 9
    }).validate(),
    { name: "ValidationError" }
  );
  await assert.doesNotReject(
    new Certification({
      _id: "fullstack-cert",
      title: "Full-Stack Developer",
      issuer: "Werabe University",
      fileUrl: "/api/files/cert-123abc",
      fileType: "pdf"
    }).validate()
  );

  assert.equal(matchesFileMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png"), true);
  assert.equal(matchesFileMagicBytes(Buffer.from("%PDF-1.7"), "application/pdf"), true);
  assert.equal(matchesFileMagicBytes(Buffer.from("<svg/>"), "application/pdf"), false);
  assert.equal(matchesFileMagicBytes(Buffer.from("not-a-jpg"), "image/jpeg"), false);
});

test("frontend renders Certifications section and admin includes sidebar, stats, and media pickers", () => {
  const frontendHtml = fs.readFileSync("frontend/index.html", "utf8");
  assert.match(frontendHtml, /id="certification"/);
  assert.match(frontendHtml, /id="cert-marquee"/);
  assert.match(frontendHtml, /id="certifications-list"/);
  assert.match(frontendHtml, /id="cert-marquee-toggle"/);
  assert.match(frontendHtml, /href="#certification"/);
  assert.equal((frontendHtml.match(/id="cert-modal"/g) || []).length, 1);
  assert.ok(fs.existsSync("frontend/vendor/pdfjs/pdf.min.js"));
  assert.ok(fs.existsSync("frontend/vendor/pdfjs/pdf.worker.min.js"));

  const adminHtml = fs.readFileSync("admin/index.html", "utf8");
  assert.match(adminHtml, /class="sidebar"/);
  assert.match(adminHtml, /id="stat-projects"/);
  assert.match(adminHtml, /id="stat-certs"/);
  assert.match(adminHtml, /id="cert-form"/);
  assert.match(adminHtml, /id="cert-file-input"/);
});

test("server uses a single Vercel API entrypoint without conflicting catch-all files", () => {
  const serverApiFiles = fs.readdirSync("server/api", { withFileTypes: true });
  assert.deepEqual(
    serverApiFiles.map((entry) => entry.name),
    ["index.js"]
  );
  const vercelConfig = JSON.parse(fs.readFileSync("server/vercel.json", "utf8"));
  assert.deepEqual(vercelConfig.rewrites, [
    { source: "/api/(.*)", destination: "/api" }
  ]);
});

test("CORS preflight returns 200 with allowed origin headers for configured origin", async () => {
  const originalOrigins = process.env.APP_ORIGINS;
  process.env.APP_ORIGINS = "https://mujahidh-admin.vercel.app";
  const server = app.listen(0);
  const port = server.address().port;
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/admin/messages/6ae9814b8dfe530654631670`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://mujahidh-admin.vercel.app",
        "Access-Control-Request-Method": "DELETE"
      }
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://mujahidh-admin.vercel.app");
    assert.equal(response.headers.get("access-control-allow-credentials"), "true");
    assert.match(response.headers.get("access-control-allow-methods") || "", /\bDELETE\b/);
    assert.match(response.headers.get("access-control-allow-methods") || "", /\bPATCH\b/);
    assert.match(response.headers.get("access-control-allow-methods") || "", /\bPUT\b/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (originalOrigins === undefined) {
      delete process.env.APP_ORIGINS;
    } else {
      process.env.APP_ORIGINS = originalOrigins;
    }
  }
});

test("frontend index.html meets technical SEO and structured data requirements", () => {
  const html = fs.readFileSync("frontend/index.html", "utf8");

  const h1Matches = html.match(/<h1\b[^>]*>/gi) || [];
  assert.equal(h1Matches.length, 1, "Expected exactly one <h1> tag");

  assert.match(html, /<main\b/i);
  assert.match(html, /<nav\b/i);
  assert.match(html, /<title>[^<]{20,70}<\/title>/i);
  assert.match(html, /<link rel="canonical" href="https:\/\/mujahidh\.vercel\.app\/">/i);
  assert.match(html, /<meta name="robots" content="index, follow/i);

  const descMatch = html.match(/<meta name="description" content="([^"]+)"/i);
  assert.ok(descMatch, "Missing meta description");
  assert.ok(descMatch[1].length >= 70 && descMatch[1].length <= 165, `Description length ${descMatch[1].length} out of range`);

  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  assert.ok(ldMatch, "Missing JSON-LD structured data");
  const jsonLd = JSON.parse(ldMatch[1]);
  assert.equal(jsonLd["@context"], "https://schema.org");
  assert.ok(Array.isArray(jsonLd["@graph"]));
  const types = jsonLd["@graph"].map((node) => node["@type"]);
  for (const requiredType of ["WebSite", "ProfilePage", "Person", "ItemList"]) {
    assert.ok(types.includes(requiredType), `Missing JSON-LD type ${requiredType}`);
  }

  assert.equal(/mujahidhuseen75@gmail\.com/i.test(html), false, "Typo email should not exist");
});

test("robots.txt, sitemap.xml, webmanifest, and vercel configs are valid and reference existing assets", () => {
  const robots = fs.readFileSync("frontend/robots.txt", "utf8");
  assert.match(robots, /User-agent:\s*\*/);
  assert.match(robots, /Sitemap:\s*https:\/\/mujahidh\.vercel\.app\/sitemap\.xml/);

  const llms = fs.readFileSync("frontend/llms.txt", "utf8");
  assert.match(llms, /Mujahid Hussen/);
  assert.match(llms, /Werabe University/);
  assert.match(llms, /Information Systems/);
  assert.match(llms, /https:\/\/mujahidh\.vercel\.app\//);

  const adminRobots = fs.readFileSync("admin/robots.txt", "utf8");
  assert.match(adminRobots, /Disallow:\s*\//);

  const sitemap = fs.readFileSync("frontend/sitemap.xml", "utf8");
  assert.match(sitemap, /<loc>https:\/\/mujahidh\.vercel\.app\/<\/loc>/);
  const imageMatches = [...sitemap.matchAll(/<image:loc>https:\/\/mujahidh\.vercel\.app(\/[^<]+)<\/image:loc>/g)];
  assert.ok(imageMatches.length >= 10, "Expected portfolio images in sitemap.xml");
  for (const [, imagePath] of imageMatches) {
    const localPath = path.join("frontend", decodeURIComponent(imagePath).replace(/^\//, ""));
    assert.ok(fs.existsSync(localPath), `Missing sitemap image asset: ${localPath}`);
  }

  const manifest = JSON.parse(fs.readFileSync("frontend/site.webmanifest", "utf8"));
  assert.equal(manifest.start_url, "/");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  for (const icon of manifest.icons) {
    const localIcon = path.join("frontend", icon.src.replace(/^\//, ""));
    assert.ok(fs.existsSync(localIcon), `Missing manifest icon asset: ${localIcon}`);
  }

  const adminVercel = JSON.parse(fs.readFileSync(path.join("admin", "vercel.json"), "utf8"));
  assert.equal(adminVercel.headers?.[0]?.headers?.[0]?.key, "X-Robots-Tag");
  assert.equal(adminVercel.headers?.[0]?.headers?.[0]?.value, "noindex, nofollow");

  const frontendVercel = JSON.parse(fs.readFileSync(path.join("frontend", "vercel.json"), "utf8"));
  assert.ok(Array.isArray(frontendVercel.headers) && frontendVercel.headers.length >= 4);
});
