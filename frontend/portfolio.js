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

function renderCertifications(certifications = []) {
  const list = document.getElementById("certifications-list");
  if (!list) {
    return;
  }
  list.replaceChildren();
  if (!certifications.length) {
    list.append(makeElement("p", "cert-empty", "Verified certificates will appear here once added."));
    return;
  }

  certifications.forEach((cert) => {
    const card = makeElement("article", "cert-card");
    const media = makeElement("div", cert.fileType === "pdf" ? "cert-media is-pdf" : "cert-media");
    if (cert.fileType === "image") {
      const image = makeElement("img");
      image.src = cert.fileUrl;
      image.alt = `${cert.title} certificate`;
      image.loading = "lazy";
      image.decoding = "async";
      media.append(image);
    } else {
      const frame = makeElement("iframe", "cert-pdf-frame");
      frame.src = `${cert.fileUrl}#toolbar=0&navpanes=0&view=FitH`;
      frame.title = `${cert.title} PDF certificate`;
      frame.loading = "lazy";
      media.append(frame);

      const pill = makeElement("span", "cert-pdf-pill", "PDF");
      media.append(pill);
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
    const viewLink = makeElement("a", "cert-btn");
    viewLink.href = cert.fileUrl;
    viewLink.target = "_blank";
    viewLink.rel = "noopener noreferrer";
    const viewIcon = makeElement("i", cert.fileType === "pdf" ? "fa-solid fa-file-pdf" : "fa-solid fa-image");
    viewIcon.setAttribute("aria-hidden", "true");
    viewLink.append(viewIcon, document.createTextNode(cert.fileType === "pdf" ? " View PDF" : " View Certificate"));
    actions.append(viewLink);

    if (cert.credentialUrl) {
      const verifyLink = makeElement("a", "cert-btn secondary");
      verifyLink.href = cert.credentialUrl;
      verifyLink.target = "_blank";
      verifyLink.rel = "noopener noreferrer";
      verifyLink.textContent = "Verify";
      actions.append(verifyLink);
    }

    body.append(actions);
    card.append(media, body);
    list.append(card);
  });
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
