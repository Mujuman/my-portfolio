const menu = document.getElementById("menu");
const nav = document.getElementById("nav");
const times = document.getElementById("times");
const apiBase = "/api";

menu.addEventListener("click", () => {
  nav.style.right = "0";
  menu.setAttribute("aria-expanded", "true");
});

times.addEventListener("click", () => {
  nav.style.right = "-100%";
  menu.setAttribute("aria-expanded", "false");
});

nav.querySelectorAll('a[href^="#"]').forEach((anchor) => {
  anchor.addEventListener("click", () => {
    nav.style.right = "-100%";
    menu.setAttribute("aria-expanded", "false");
  });
});

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function renderSkills(skills) {
  const primary = document.getElementById("skills-primary");
  const secondary = document.getElementById("skills-secondary");
  primary.replaceChildren();
  secondary.replaceChildren();

  const firstColumnLength = Math.ceil(skills.length / 2);
  skills.forEach((skill, index) => {
    const box = makeElement("div", "skill-box");
    const name = makeElement("div", "skill-name");
    const title = makeElement("h3", "", skill.name);
    const bar = makeElement("div", "bar");
    const progress = makeElement("div", "progress");
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", skill.name);
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", "100");
    progress.setAttribute("aria-valuenow", String(skill.percent));
    const fill = makeElement("div", "skill-fill");
    fill.style.width = `${skill.percent}%`;
    const percent = makeElement("span", "", `${skill.percent}%`);
    progress.append(fill);
    bar.append(progress, percent);
    name.append(title, bar);
    box.append(name);
    (index < firstColumnLength ? primary : secondary).append(box);
  });

  const footerSkills = document.getElementById("footer-skill-list");
  footerSkills.replaceChildren();
  skills.forEach((skill) => footerSkills.append(makeElement("p", "", skill.name)));
}

function makeProjectLink(url, label, text, icon, className = "pro-btn") {
  if (!url) {
    return null;
  }
  const link = makeElement("a", className);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.setAttribute("aria-label", label);
  const symbol = makeElement("i", icon);
  symbol.setAttribute("aria-hidden", "true");
  link.append(symbol, document.createTextNode(` ${text}`));
  return link;
}

function renderProjects(projects) {
  const list = document.getElementById("project-list");
  list.replaceChildren();

  projects.forEach((project) => {
    const card = makeElement("article", "pro-card");
    const media = makeElement("div", "pro-media");
    const image = makeElement("img", "pro-img");
    image.src = project.imageUrl;
    image.alt = project.title;
    image.loading = "lazy";
    image.decoding = "async";
    media.append(image);

    const details = makeElement("div", "pro-link");
    details.append(makeElement("h3", "", project.title));

    const description = makeElement("p", "pro-desc", project.description);
    details.append(description);

    if (String(project.description || "").length > 135) {
      const toggle = makeElement("button", "pro-more", "Read more");
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", "false");
      toggle.addEventListener("click", () => {
        const expanded = description.classList.toggle("is-expanded");
        toggle.textContent = expanded ? "Show less" : "Read more";
        toggle.setAttribute("aria-expanded", String(expanded));
      });
      details.append(toggle);
    }

    if (project.technologies) {
      const techList = makeElement("div", "tech-list");
      project.technologies
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .forEach((tech) => techList.append(makeElement("span", "tech-pill", tech)));
      if (techList.childElementCount) {
        details.append(techList);
      }
    }

    const links = makeElement("div", "links");
    const liveLink = makeProjectLink(
      project.liveUrl,
      `View ${project.title}`,
      "Live Demo",
      "fa-solid fa-arrow-up-right-from-square",
      "pro-btn"
    );
    const sourceLink = makeProjectLink(
      project.sourceUrl,
      `${project.title} source code`,
      "Source Code",
      "fa-brands fa-github",
      "pro-btn secondary"
    );
    if (liveLink) {
      links.append(liveLink);
    }
    if (sourceLink) {
      links.append(sourceLink);
    }
    details.append(links);
    card.append(media, details);
    list.append(card);
  });
}

const pdfDocCache = new Map();

function getPdfJs() {
  const lib = window.pdfjsLib;
  if (lib && !lib.GlobalWorkerOptions.workerSrc) {
    lib.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.min.js";
  }
  return lib;
}

function loadPdfDocument(url) {
  if (!pdfDocCache.has(url)) {
    const lib = getPdfJs();
    if (!lib) {
      return Promise.reject(new Error("PDF renderer unavailable."));
    }
    pdfDocCache.set(url, lib.getDocument({ url }).promise);
  }
  return pdfDocCache.get(url);
}

async function renderPdfPageToCanvas(page, canvas, targetWidth) {
  const baseViewport = page.getViewport({ scale: 1 });
  const cssScale = Math.max(0.5, targetWidth / baseViewport.width);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const renderViewport = page.getViewport({ scale: cssScale * dpr });

  canvas.width = Math.ceil(renderViewport.width);
  canvas.height = Math.ceil(renderViewport.height);
  canvas.style.width = `${Math.ceil(baseViewport.width * cssScale)}px`;
  canvas.style.height = "auto";

  const ctx = canvas.getContext("2d");
  await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;
}

async function renderPdfThumbnail(url, canvas, statusEl, mediaEl) {
  try {
    const pdf = await loadPdfDocument(url);
    const page = await pdf.getPage(1);
    const width = Math.max(mediaEl.clientWidth || 320, 320);
    await renderPdfPageToCanvas(page, canvas, width);
    statusEl.hidden = true;
  } catch {
    canvas.hidden = true;
    statusEl.replaceChildren();
    const icon = makeElement("i", "fa-solid fa-file-pdf");
    icon.setAttribute("aria-hidden", "true");
    statusEl.append(icon, makeElement("span", "", "PDF Certificate — Tap View PDF"));
    statusEl.hidden = false;
  }
}

const certModal = document.getElementById("cert-modal");
const certModalTitle = document.getElementById("cert-modal-title");
const certModalMeta = document.getElementById("cert-modal-meta");
const certModalDownload = document.getElementById("cert-modal-download");
const certModalBody = document.getElementById("cert-modal-body");

function closeCertModal() {
  if (!certModal) return;
  certModal.hidden = true;
  document.body.style.overflow = "";
  certModalBody.replaceChildren();
}

if (certModal) {
  document.getElementById("cert-modal-close").addEventListener("click", closeCertModal);
  document.getElementById("cert-modal-backdrop").addEventListener("click", closeCertModal);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !certModal.hidden) {
      closeCertModal();
    }
  });
}

async function openCertModal(cert) {
  if (!certModal) return;
  certModalTitle.textContent = cert.title;
  certModalMeta.textContent = [cert.issuer, cert.issueDate, cert.credentialId ? `ID: ${cert.credentialId}` : ""]
    .filter(Boolean)
    .join(" · ");
  certModalDownload.href = cert.fileUrl;
  certModalDownload.textContent = cert.fileType === "pdf" ? "Open PDF" : "Open Image";
  certModalBody.replaceChildren(makeElement("p", "cert-empty", "Loading certificate…"));
  certModal.hidden = false;
  document.body.style.overflow = "hidden";

  if (cert.fileType === "image") {
    const img = makeElement("img");
    img.src = cert.fileUrl;
    img.alt = `${cert.title} certificate`;
    certModalBody.replaceChildren(img);
    return;
  }

  try {
    const pdf = await loadPdfDocument(cert.fileUrl);
    certModalBody.replaceChildren();
    const targetWidth = Math.min(820, Math.max(280, certModalBody.clientWidth - 32));
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const canvas = makeElement("canvas");
      canvas.setAttribute("aria-label", `${cert.title} page ${pageNum}`);
      certModalBody.append(canvas);
      await renderPdfPageToCanvas(page, canvas, targetWidth);
    }
  } catch {
    const fallback = makeElement("iframe", "cert-pdf-frame");
    fallback.src = cert.fileUrl;
    fallback.title = cert.title;
    certModalBody.replaceChildren(fallback);
  }
}

const certMarquee = document.getElementById("cert-marquee");
const certMarqueeControls = document.getElementById("cert-marquee-controls");
const certMarqueeToggle = document.getElementById("cert-marquee-toggle");

if (certMarquee && certMarqueeToggle) {
  certMarqueeToggle.addEventListener("click", () => {
    const paused = certMarquee.classList.toggle("is-paused");
    certMarqueeToggle.setAttribute("aria-pressed", String(paused));
    const icon = certMarqueeToggle.querySelector("i");
    const label = certMarqueeToggle.querySelector("span");
    if (icon) {
      icon.className = paused ? "fa-solid fa-play" : "fa-solid fa-pause";
    }
    if (label) {
      label.textContent = paused ? "Resume scroll" : "Pause scroll";
    }
  });
}

function buildCertificateCard(cert, isDuplicate = false) {
  const card = makeElement("article", "cert-card");
  if (isDuplicate) {
    card.setAttribute("aria-hidden", "true");
  }
  const media = makeElement("div", cert.fileType === "pdf" ? "cert-media is-pdf" : "cert-media");
  if (cert.fileType === "image") {
    const image = makeElement("img");
    image.src = cert.fileUrl;
    image.alt = isDuplicate ? "" : `${cert.title} certificate`;
    image.loading = "lazy";
    image.decoding = "async";
    image.style.cursor = "pointer";
    image.addEventListener("click", () => openCertModal(cert));
    media.append(image);
  } else {
    const canvas = makeElement("canvas", "cert-pdf-canvas");
    if (!isDuplicate) {
      canvas.setAttribute("aria-label", `${cert.title} PDF preview`);
    }
    const loading = makeElement("div", "cert-pdf-loading");
    const loadingIcon = makeElement("i", "fa-solid fa-file-pdf");
    loadingIcon.setAttribute("aria-hidden", "true");
    loading.append(loadingIcon, makeElement("span", "", "Loading preview…"));
    const pill = makeElement("span", "cert-pdf-pill", "PDF");

    media.append(canvas, loading, pill);
    media.addEventListener("click", () => openCertModal(cert));
    renderPdfThumbnail(cert.fileUrl, canvas, loading, media);
  }

  const body = makeElement("div", "cert-body");
  body.append(
    makeElement("h3", "", cert.title),
    makeElement("p", "cert-issuer", cert.issuer)
  );
  const metaText = [cert.issueDate, cert.credentialId ? `ID: ${cert.credentialId}` : ""].filter(Boolean).join(" · ");
  if (metaText) {
    body.append(makeElement("p", "cert-meta", metaText));
  }

  const actions = makeElement("div", "cert-actions");
  const viewBtn = makeElement("button", "cert-btn");
  viewBtn.type = "button";
  if (isDuplicate) {
    viewBtn.tabIndex = -1;
  }
  const viewIcon = makeElement("i", cert.fileType === "pdf" ? "fa-solid fa-file-pdf" : "fa-solid fa-image");
  viewIcon.setAttribute("aria-hidden", "true");
  viewBtn.append(viewIcon, document.createTextNode(cert.fileType === "pdf" ? " View PDF" : " View Certificate"));
  viewBtn.addEventListener("click", () => openCertModal(cert));
  actions.append(viewBtn);

  if (cert.credentialUrl) {
    const verifyLink = makeElement("a", "cert-btn secondary");
    verifyLink.href = cert.credentialUrl;
    verifyLink.target = "_blank";
    verifyLink.rel = "noopener noreferrer";
    if (isDuplicate) {
      verifyLink.tabIndex = -1;
    }
    verifyLink.textContent = "Verify";
    actions.append(verifyLink);
  }

  body.append(actions);
  card.append(media, body);
  return card;
}

function createCertificationGroup(certifications, repeats, isDuplicateGroup = false) {
  const group = makeElement("div", "cert-group");
  if (isDuplicateGroup) {
    group.setAttribute("aria-hidden", "true");
  }
  for (let repeat = 0; repeat < repeats; repeat += 1) {
    const markDuplicate = isDuplicateGroup || repeat > 0;
    certifications.forEach((cert) => {
      group.append(buildCertificateCard(cert, markDuplicate));
    });
  }
  return group;
}

function renderCertifications(certifications = []) {
  const list = document.getElementById("certifications-list");
  if (!list) {
    return;
  }
  list.replaceChildren();
  if (!certifications.length) {
    list.classList.add("is-static");
    if (certMarqueeControls) {
      certMarqueeControls.hidden = true;
    }
    list.append(makeElement("p", "cert-empty", "Verified certificates will appear here once added."));
    return;
  }

  list.classList.remove("is-static");
  if (certMarqueeControls) {
    certMarqueeControls.hidden = false;
  }

  const repeatsPerGroup = Math.max(1, Math.ceil(5 / certifications.length));
  const cardsPerGroup = certifications.length * repeatsPerGroup;
  list.style.setProperty("--cert-duration", `${Math.max(24, cardsPerGroup * 6)}s`);

  list.append(
    createCertificationGroup(certifications, repeatsPerGroup, false),
    createCertificationGroup(certifications, repeatsPerGroup, true)
  );
}

function renderProfile(profile) {
  document.querySelectorAll("[data-profile]").forEach((element) => {
    const key = element.dataset.profile;
    if (Object.hasOwn(profile, key) && profile[key] !== null && profile[key] !== "") {
      element.textContent = String(profile[key]);
    }
  });
  document.querySelectorAll(".profile-name").forEach((element) => {
    element.textContent = profile.name;
  });
}

async function loadPortfolio() {
  const projectStatus = document.getElementById("project-status");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${apiBase}/portfolio`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal
    });
    if (!response.ok) {
      throw new Error(`Portfolio API returned HTTP ${response.status}.`);
    }
    const portfolio = await response.json();
    if (portfolio.profile) {
      renderProfile(portfolio.profile);
    }
    if (Array.isArray(portfolio.skills)) {
      renderSkills(portfolio.skills);
    }
    if (Array.isArray(portfolio.projects)) {
      renderProjects(portfolio.projects);
    }
    renderCertifications(Array.isArray(portfolio.certifications) ? portfolio.certifications : []);
    projectStatus.hidden = true;
  } finally {
    clearTimeout(timer);
  }
}

loadPortfolio().catch((error) => {
  const projectStatus = document.getElementById("project-status");
  projectStatus.textContent = "Live project updates are unavailable. Showing the saved project list.";
  projectStatus.hidden = false;
  const certList = document.getElementById("certifications-list");
  if (certList) {
    certList.classList.add("is-static");
    if (certMarqueeControls) {
      certMarqueeControls.hidden = true;
    }
    certList.replaceChildren(makeElement("p", "cert-empty", "Live certifications are temporarily unavailable."));
  }
  console.warn("Portfolio content could not be refreshed from the server.", error);
});

const contactForm = document.getElementById("contact-form");
const contactStatus = document.getElementById("contact-status");
contactForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!contactForm.reportValidity()) {
    return;
  }

  const submitButton = contactForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  contactStatus.textContent = "Sending your message…";
  contactStatus.dataset.kind = "";

  try {
    const formData = new FormData(contactForm);
    const response = await fetch(`${apiBase}/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(Object.fromEntries(formData.entries()))
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.error || "Your message could not be sent. Please try again.");
    }
    contactForm.reset();
    contactStatus.textContent = result.message;
    contactStatus.dataset.kind = "success";
  } catch (error) {
    contactStatus.textContent = error.message || "Unable to send your message. Please try again.";
    contactStatus.dataset.kind = "error";
  } finally {
    submitButton.disabled = false;
  }
});
