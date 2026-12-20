const loginView = document.getElementById("login-view");
const dashboardView = document.getElementById("dashboard-view");
const loginForm = document.getElementById("login-form");
const loginStatus = document.getElementById("login-status");
const dashboardStatus = document.getElementById("dashboard-status");
const profileStatus = document.getElementById("profile-status");
const skillStatus = document.getElementById("skill-status");
const projectStatus = document.getElementById("project-status");
const certStatus = document.getElementById("cert-status");
const sidebar = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");

let csrfToken = "";
let activeSection = "overview";
let messageFilter = "all";
let state = {
  profile: null,
  skills: [],
  projects: [],
  certifications: [],
  messages: []
};

const SECTION_META = {
  overview: { eyebrow: "OVERVIEW", title: "Portfolio Dashboard" },
  profile: { eyebrow: "PORTFOLIO CONTENT", title: "Personal Information" },
  skills: { eyebrow: "CAPABILITIES", title: "Manage Skills" },
  projects: { eyebrow: "SELECTED WORK", title: "Manage Projects" },
  certifications: { eyebrow: "CREDENTIALS", title: "Certifications & Documents" },
  messages: { eyebrow: "INBOX", title: "Contact Messages" }
};

function setNotice(element, message, kind = "") {
  if (!element) return;
  element.textContent = message;
  element.dataset.kind = kind;
}

function setStatus(formNotice, message, kind = "") {
  setNotice(dashboardStatus, message, kind);
  if (formNotice) {
    setNotice(formNotice, message, kind);
  }
}

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (options.method && options.method !== "GET" && csrfToken) {
    headers.set("X-CSRF-Token", csrfToken);
  }
  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
    credentials: "include"
  });
  if (response.status === 204) {
    return null;
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) {
      csrfToken = "";
      showLogin();
    }
    if (!(response.status === 401 && path === "/admin/session")) {
      console.error(`API Error: ${options.method || "GET"} ${path} - ${response.status}`, result);
    }
    throw new Error(result.error || `Request failed (${response.status} ${response.statusText}).`);
  }
  return result;
}

function showLogin() {
  dashboardView.hidden = true;
  loginView.hidden = false;
}

function showDashboard(username) {
  loginView.hidden = true;
  dashboardView.hidden = false;
  if (username) {
    document.getElementById("admin-user-label").textContent = username;
  }
}

function closeSidebar() {
  sidebar.classList.remove("open");
  sidebarBackdrop.hidden = true;
}

function openSidebar() {
  sidebar.classList.add("open");
  sidebarBackdrop.hidden = false;
}

function switchSection(section) {
  activeSection = SECTION_META[section] ? section : "overview";
  const meta = SECTION_META[activeSection];
  document.getElementById("view-eyebrow").textContent = meta.eyebrow;
  document.getElementById("view-title").textContent = meta.title;

  for (const btn of document.querySelectorAll(".nav-item[data-section]")) {
    btn.classList.toggle("active", btn.dataset.section === activeSection);
  }
  for (const panel of document.querySelectorAll(".view-section[data-panel]")) {
    const isActive = panel.dataset.panel === activeSection;
    panel.hidden = !isActive;
    panel.classList.toggle("active", isActive);
  }
  closeSidebar();
}

function fillForm(form, values) {
  for (const [name, value] of Object.entries(values)) {
    const input = form.elements.namedItem(name);
    if (input) {
      input.value = value ?? "";
    }
  }
}

function readForm(form, numberFields = []) {
  const values = Object.fromEntries(new FormData(form).entries());
  for (const field of numberFields) {
    values[field] = Number(values[field]);
  }
  delete values.id;
  return values;
}

function makeButton(label, className, action) {
  const button = document.createElement("button");
  button.className = `button secondary ${className || ""}`.trim();
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", action);
  return button;
}

function isValidMediaInput(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed || trimmed.length > 500) {
    return false;
  }
  if (
    /^\/images\/[a-zA-Z0-9._%() -]+$/.test(trimmed) ||
    /^\/api\/images\/[a-z0-9-]+$/.test(trimmed) ||
    /^\/api\/files\/[a-z0-9-]+$/.test(trimmed)
  ) {
    return true;
  }
  try {
    return new URL(trimmed).protocol === "https:";
  } catch {
    return false;
  }
}

function setMediaMode(target, mode) {
  const uploadBox = document.getElementById(target === "project" ? "project-upload-box" : "cert-upload-box");
  const picker = document.getElementById(target === "project" ? "project-media-picker" : "cert-media-picker");
  uploadBox.hidden = mode !== "upload";
  for (const btn of picker.querySelectorAll("[data-media-mode]")) {
    btn.classList.toggle("active", btn.dataset.mediaMode === mode);
  }
}

function renderImagePreview(container, url, emptyText = "No image selected") {
  container.replaceChildren();
  const clean = String(url || "").trim();
  if (!clean) {
    const empty = document.createElement("span");
    empty.className = "preview-empty";
    empty.textContent = emptyText;
    container.append(empty);
    return;
  }
  if (!isValidMediaInput(clean)) {
    const err = document.createElement("span");
    err.className = "preview-empty";
    err.textContent = "Enter an https:// URL, /images/..., or upload a file.";
    container.append(err);
    return;
  }
  const img = document.createElement("img");
  img.src = clean;
  img.alt = "Preview";
  img.addEventListener("error", () => {
    container.replaceChildren();
    const err = document.createElement("span");
    err.className = "preview-empty";
    err.textContent = "Could not load image preview.";
    container.append(err);
  });
  const sourceLabel = document.createElement("span");
  sourceLabel.className = "field-hint";
  sourceLabel.textContent = clean.startsWith("/api/") ? "Stored in MongoDB" : "External / Site URL";
  container.append(img, sourceLabel);
}

function renderCertPreview(container, fileUrl, fileType) {
  container.replaceChildren();
  const clean = String(fileUrl || "").trim();
  if (!clean) {
    const empty = document.createElement("span");
    empty.className = "preview-empty";
    empty.textContent = "No certificate selected";
    container.append(empty);
    return;
  }
  if (fileType === "image" && isValidMediaInput(clean)) {
    renderImagePreview(container, clean, "No certificate selected");
    return;
  }
  const frame = document.createElement("iframe");
  frame.className = "cert-pdf-frame";
  frame.src = `${clean}#toolbar=0&navpanes=0&view=FitH`;
  frame.title = "Certificate PDF preview";
  const link = document.createElement("a");
  link.className = "button secondary";
  link.href = clean;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Open full PDF";
  const sourceLabel = document.createElement("span");
  sourceLabel.className = "field-hint";
  sourceLabel.textContent = clean.startsWith("/api/files/") ? "Stored in MongoDB" : "Online URL";
  container.append(frame, link, sourceLabel);
}

async function fileToCompressedDataUrl(file) {
  const bitmap = await createImageBitmap(file);
  const maxWidth = 1280;
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const webp = canvas.toDataURL("image/webp", 0.85);
  if (webp.startsWith("data:image/webp") && webp.length < 1800000) {
    return webp;
  }
  return canvas.toDataURL("image/jpeg", 0.85);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

function renderOverview() {
  const skills = state.skills || [];
  const projects = state.projects || [];
  const certs = state.certifications || [];
  const messages = state.messages || [];
  const unreadCount = messages.filter((m) => !m.readAt).length;

  // Sidebar badges
  document.getElementById("nav-count-skills").textContent = String(skills.length);
  document.getElementById("nav-count-projects").textContent = String(projects.length);
  document.getElementById("nav-count-certs").textContent = String(certs.length);
  const msgBadge = document.getElementById("nav-count-messages");
  msgBadge.textContent = String(unreadCount || messages.length);
  msgBadge.classList.toggle("has-unread", unreadCount > 0);

  // KPI Cards
  const mongoProjects = projects.filter((p) => String(p.imageUrl || "").startsWith("/api/")).length;
  const onlineProjects = projects.length - mongoProjects;
  document.getElementById("stat-projects").textContent = String(projects.length);
  document.getElementById("stat-projects-sub").textContent = `${mongoProjects} MongoDB · ${onlineProjects} site/online URLs`;

  const avgSkill = skills.length
    ? Math.round(skills.reduce((sum, s) => sum + Number(s.percent || 0), 0) / skills.length)
    : 0;
  document.getElementById("stat-skills").textContent = String(skills.length);
  document.getElementById("stat-skills-sub").textContent = `Average proficiency: ${avgSkill}%`;

  const pdfCerts = certs.filter((c) => c.fileType === "pdf").length;
  const imgCerts = certs.length - pdfCerts;
  document.getElementById("stat-certs").textContent = String(certs.length);
  document.getElementById("stat-certs-sub").textContent = `${pdfCerts} PDFs · ${imgCerts} images`;

  document.getElementById("stat-messages").textContent = String(messages.length);
  document.getElementById("stat-messages-sub").textContent = `${unreadCount} unread · ${messages.length - unreadCount} read`;

  // Top skills chart
  const chart = document.getElementById("overview-skills-chart");
  chart.replaceChildren();
  const topSkills = [...skills].sort((a, b) => b.percent - a.percent).slice(0, 6);
  if (!topSkills.length) {
    chart.innerHTML = '<p class="empty-state">No skills added yet.</p>';
  } else {
    for (const skill of topSkills) {
      const row = document.createElement("div");
      row.className = "chart-row";
      const meta = document.createElement("div");
      meta.className = "chart-meta";
      meta.innerHTML = `<span></span><span>${skill.percent}%</span>`;
      meta.firstElementChild.textContent = skill.name;
      const track = document.createElement("div");
      track.className = "chart-track";
      const fill = document.createElement("div");
      fill.className = "chart-fill";
      fill.style.width = `${Math.min(100, Math.max(0, skill.percent))}%`;
      track.append(fill);
      row.append(meta, track);
      chart.append(row);
    }
  }

  // Recent messages preview
  const recentList = document.getElementById("overview-recent-messages");
  recentList.replaceChildren();
  const recent = messages.slice(0, 4);
  if (!recent.length) {
    recentList.innerHTML = '<p class="empty-state">No contact messages yet.</p>';
  } else {
    for (const message of recent) {
      const item = document.createElement("article");
      item.className = "item";
      const copy = document.createElement("div");
      copy.className = "item-copy";
      const title = document.createElement("strong");
      title.textContent = message.name;
      if (!message.readAt) {
        const badge = document.createElement("span");
        badge.className = "badge-pill";
        badge.textContent = "Unread";
        title.append(badge);
      }
      const snippet = document.createElement("p");
      snippet.textContent = message.message.length > 90
        ? `${message.message.slice(0, 90)}…`
        : message.message;
      copy.append(title, snippet);
      item.append(copy);
      recentList.append(item);
    }
  }

  // Public highlights
  const highlights = document.getElementById("overview-highlights");
  highlights.replaceChildren();
  const profile = state.profile || {};
  const items = [
    ["Experience Listed", `${profile.experienceYears ?? 0}+ years`],
    ["Projects Counter", `${profile.projectCount ?? 0}+`],
    ["Happy Clients", `${profile.clientCount ?? 0}+`],
    ["Freelance Status", profile.freelance || "Available"]
  ];
  for (const [label, val] of items) {
    const box = document.createElement("div");
    box.className = "highlight-box";
    const s = document.createElement("span");
    s.textContent = label;
    const strong = document.createElement("strong");
    strong.textContent = String(val);
    box.append(s, strong);
    highlights.append(box);
  }
}

function renderSkills() {
  const list = document.getElementById("skills-list");
  list.replaceChildren();
  if (!state.skills.length) {
    list.innerHTML = '<p class="empty-state">No skills added yet.</p>';
    return;
  }

  for (const skill of state.skills) {
    const item = document.createElement("article");
    item.className = "item";
    const copy = document.createElement("div");
    copy.className = "item-copy";
    const title = document.createElement("strong");
    title.textContent = `${skill.name} — ${skill.percent}%`;
    const order = document.createElement("p");
    order.textContent = `Display order: ${skill.order}`;
    copy.append(title, order);
    const actions = document.createElement("div");
    actions.className = "item-actions";
    actions.append(
      makeButton("Edit", "", () => editSkill(skill)),
      makeButton("Delete", "danger", () => deleteItem(`/admin/skills/${encodeURIComponent(skill.id)}`, `Delete ${skill.name}?`, skill.id))
    );
    item.append(copy, actions);
    list.append(item);
  }
}

function editSkill(skill) {
  switchSection("skills");
  const form = document.getElementById("skill-form");
  fillForm(form, skill);
  document.getElementById("skill-save").textContent = "Save skill";
  form.querySelector('[data-cancel="skill-form"]').hidden = false;
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

function renderProjects() {
  const list = document.getElementById("projects-list");
  list.replaceChildren();
  if (!state.projects.length) {
    list.innerHTML = '<p class="empty-state">No projects added yet.</p>';
    return;
  }

  for (const project of state.projects) {
    const item = document.createElement("article");
    item.className = "item";
    const main = document.createElement("div");
    main.className = "item-main";
    const thumb = document.createElement("img");
    thumb.className = "item-thumb";
    thumb.src = project.imageUrl;
    thumb.alt = project.title;
    thumb.loading = "lazy";
    const copy = document.createElement("div");
    copy.className = "item-copy";
    const title = document.createElement("strong");
    title.textContent = project.title;
    const badge = document.createElement("span");
    badge.className = "badge-pill";
    badge.textContent = String(project.imageUrl || "").startsWith("/api/") ? "MongoDB" : "URL";
    title.append(badge);
    const description = document.createElement("p");
    description.textContent = project.description;
    const technologies = document.createElement("p");
    technologies.textContent = project.technologies || "No technologies listed";
    copy.append(title, description, technologies);
    main.append(thumb, copy);
    const actions = document.createElement("div");
    actions.className = "item-actions";
    actions.append(
      makeButton("Edit", "", () => editProject(project)),
      makeButton("Delete", "danger", () => deleteItem(`/admin/projects/${encodeURIComponent(project.id)}`, `Delete ${project.title}?`, project.id))
    );
    item.append(main, actions);
    list.append(item);
  }
}

function editProject(project) {
  switchSection("projects");
  const form = document.getElementById("project-form");
  fillForm(form, project);
  setMediaMode("project", String(project.imageUrl || "").startsWith("/api/") ? "upload" : "url");
  renderImagePreview(document.getElementById("project-image-preview"), project.imageUrl);
  document.getElementById("project-save").textContent = "Save project";
  form.querySelector('[data-cancel="project-form"]').hidden = false;
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

function renderCertifications() {
  const list = document.getElementById("certs-list");
  list.replaceChildren();
  const certs = state.certifications || [];
  if (!certs.length) {
    list.innerHTML = '<p class="empty-state">No certifications uploaded yet.</p>';
    return;
  }

  for (const cert of certs) {
    const item = document.createElement("article");
    item.className = "item";
    const main = document.createElement("div");
    main.className = "item-main";
    if (cert.fileType === "image") {
      const thumb = document.createElement("img");
      thumb.className = "item-thumb";
      thumb.src = cert.fileUrl;
      thumb.alt = cert.title;
      thumb.loading = "lazy";
      main.append(thumb);
    } else {
      const pdf = document.createElement("span");
      pdf.className = "pdf-badge";
      pdf.textContent = "PDF";
      main.append(pdf);
    }
    const copy = document.createElement("div");
    copy.className = "item-copy";
    const title = document.createElement("strong");
    title.textContent = cert.title;
    const meta = document.createElement("p");
    meta.textContent = [cert.issuer, cert.issueDate, cert.credentialId ? `ID: ${cert.credentialId}` : ""].filter(Boolean).join(" · ");
    const fileLink = document.createElement("a");
    fileLink.href = cert.fileUrl;
    fileLink.target = "_blank";
    fileLink.rel = "noopener noreferrer";
    fileLink.textContent = cert.fileType === "pdf" ? "View PDF certificate" : "View certificate image";
    copy.append(title, meta, fileLink);
    main.append(copy);

    const actions = document.createElement("div");
    actions.className = "item-actions";
    actions.append(
      makeButton("Edit", "", () => editCertification(cert)),
      makeButton("Delete", "danger", () => deleteItem(`/admin/certifications/${encodeURIComponent(cert.id)}`, `Delete ${cert.title}?`, cert.id))
    );
    item.append(main, actions);
    list.append(item);
  }
}

function editCertification(cert) {
  switchSection("certifications");
  const form = document.getElementById("cert-form");
  fillForm(form, cert);
  setMediaMode("cert", String(cert.fileUrl || "").startsWith("/api/") ? "upload" : "url");
  renderCertPreview(document.getElementById("cert-file-preview"), cert.fileUrl, cert.fileType);
  document.getElementById("cert-save").textContent = "Save certificate";
  form.querySelector('[data-cancel="cert-form"]').hidden = false;
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

function renderMessages(messages) {
  const list = document.getElementById("messages-list");
  list.replaceChildren();
  const filtered = messages.filter((m) => {
    if (messageFilter === "unread") return !m.readAt;
    if (messageFilter === "read") return Boolean(m.readAt);
    return true;
  });

  if (!filtered.length) {
    list.innerHTML = `<p class="empty-state">No ${messageFilter === "all" ? "" : `${messageFilter} `}contact messages.</p>`;
    return;
  }

  for (const message of filtered) {
    const item = document.createElement("article");
    item.className = "item message-item";
    const copy = document.createElement("div");
    copy.className = "item-copy";
    const title = document.createElement("strong");
    title.textContent = message.name;
    if (!message.readAt) {
      const badge = document.createElement("span");
      badge.className = "badge-pill";
      badge.textContent = "New";
      title.append(badge);
    }
    const contact = document.createElement("a");
    contact.href = `mailto:${message.email}`;
    contact.textContent = message.email;
    const body = document.createElement("p");
    body.className = "message-body";
    body.textContent = message.message;
    const date = document.createElement("p");
    date.textContent = new Date(message.createdAt).toLocaleString();
    copy.append(title, contact, body, date);
    if (message.phone) {
      const phone = document.createElement("p");
      phone.textContent = message.phone;
      copy.append(phone);
    }
    const actions = document.createElement("div");
    actions.className = "item-actions";
    actions.append(
      makeButton(message.readAt ? "Mark unread" : "Mark read", "", () => updateMessage(message)),
      makeButton("Delete", "danger", () => deleteMessage(message))
    );
    item.append(copy, actions);
    list.append(item);
  }
}

async function loadMessages() {
  const { messages } = await api("/admin/messages");
  state.messages = messages;
  renderMessages(messages);
  renderOverview();
}

async function loadDashboard() {
  const result = await api("/admin/portfolio");
  state = {
    ...result,
    certifications: result.certifications || [],
    messages: state.messages || []
  };
  fillForm(document.getElementById("profile-form"), result.profile);
  renderSkills();
  renderProjects();
  renderCertifications();
  await loadMessages();
}

async function deleteItem(path, question, deletedId = "") {
  if (!window.confirm(question)) {
    return;
  }
  try {
    await api(path, { method: "DELETE" });
    if (deletedId) {
      for (const formId of ["skill-form", "project-form", "cert-form"]) {
        const form = document.getElementById(formId);
        if (form.elements.id.value === deletedId) {
          resetEntityForm(formId);
        }
      }
    }
    await loadDashboard();
    setNotice(dashboardStatus, "Item deleted.", "success");
  } catch (error) {
    setNotice(dashboardStatus, error.message, "error");
  }
}

async function updateMessage(message) {
  try {
    await api(`/admin/messages/${encodeURIComponent(message._id)}`, {
      method: "PATCH",
      body: JSON.stringify({ read: !message.readAt })
    });
    await loadMessages();
    setNotice(dashboardStatus, "Message updated.", "success");
  } catch (error) {
    setNotice(dashboardStatus, error.message, "error");
  }
}

async function deleteMessage(message) {
  if (!window.confirm(`Delete the message from ${message.name}?`)) {
    return;
  }
  try {
    await api(`/admin/messages/${encodeURIComponent(message._id)}`, { method: "DELETE" });
    await loadMessages();
    setNotice(dashboardStatus, "Message deleted.", "success");
  } catch (error) {
    setNotice(dashboardStatus, error.message, "error");
  }
}

function resetEntityForm(formId) {
  const form = document.getElementById(formId);
  form.reset();
  form.elements.id.value = "";
  form.elements.order.value = "0";
  form.querySelector("[data-cancel]").hidden = true;
  if (formId === "skill-form") {
    document.getElementById("skill-save").textContent = "Add skill";
  } else if (formId === "project-form") {
    document.getElementById("project-save").textContent = "Add project";
    setMediaMode("project", "upload");
    renderImagePreview(document.getElementById("project-image-preview"), "");
  } else if (formId === "cert-form") {
    document.getElementById("cert-save").textContent = "Add certificate";
    setMediaMode("cert", "upload");
    renderCertPreview(document.getElementById("cert-file-preview"), "", "pdf");
  }
}

// Sidebar & Section Navigation
document.getElementById("sidebar-toggle").addEventListener("click", openSidebar);
document.getElementById("sidebar-close").addEventListener("click", closeSidebar);
sidebarBackdrop.addEventListener("click", closeSidebar);

for (const btn of document.querySelectorAll(".nav-item[data-section]")) {
  btn.addEventListener("click", () => switchSection(btn.dataset.section));
}

for (const btn of document.querySelectorAll("[data-jump]")) {
  btn.addEventListener("click", () => switchSection(btn.dataset.jump));
}

for (const btn of document.querySelectorAll("[data-media-mode]")) {
  btn.addEventListener("click", () => setMediaMode(btn.dataset.target, btn.dataset.mediaMode));
}

for (const btn of document.querySelectorAll("[data-msg-filter]")) {
  btn.addEventListener("click", () => {
    messageFilter = btn.dataset.msgFilter;
    for (const tab of document.querySelectorAll("[data-msg-filter]")) {
      tab.classList.toggle("active", tab === btn);
    }
    renderMessages(state.messages || []);
  });
}

// Live URL Previews
const projectFormEl = document.getElementById("project-form");
projectFormEl.elements.imageUrl.addEventListener("input", () => {
  renderImagePreview(document.getElementById("project-image-preview"), projectFormEl.elements.imageUrl.value);
});

const certFormEl = document.getElementById("cert-form");
const updateCertPreview = () => {
  const url = certFormEl.elements.fileUrl.value;
  if (/\.pdf(?:[?#].*)?$/i.test(url)) {
    certFormEl.elements.fileType.value = "pdf";
  }
  renderCertPreview(document.getElementById("cert-file-preview"), url, certFormEl.elements.fileType.value);
};
certFormEl.elements.fileUrl.addEventListener("input", updateCertPreview);
certFormEl.elements.fileType.addEventListener("change", updateCertPreview);

// Project Image Upload to MongoDB
document.getElementById("project-image-file").addEventListener("change", async (event) => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  const saveButton = document.getElementById("project-save");
  saveButton.disabled = true;
  setStatus(projectStatus, "Uploading image to MongoDB…");
  try {
    const dataUrl = await fileToCompressedDataUrl(file);
    const result = await api("/admin/images", {
      method: "POST",
      body: JSON.stringify({ dataUrl })
    });
    projectFormEl.elements.imageUrl.value = result.imageUrl;
    renderImagePreview(document.getElementById("project-image-preview"), result.imageUrl);
    setStatus(projectStatus, "Image uploaded to MongoDB. Click Add project to save.", "success");
  } catch (error) {
    setStatus(projectStatus, error.message, "error");
  } finally {
    saveButton.disabled = false;
    input.value = "";
  }
});

// Certification PDF / Image Upload to MongoDB
document.getElementById("cert-file-input").addEventListener("change", async (event) => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  const saveButton = document.getElementById("cert-save");
  saveButton.disabled = true;
  setStatus(certStatus, "Uploading certificate to MongoDB…");
  try {
    let dataUrl;
    if (file.type === "application/pdf") {
      if (file.size > 2800000) {
        throw new Error("PDF file must be under 2.8 MB.");
      }
      dataUrl = await readFileAsDataUrl(file);
    } else {
      dataUrl = await fileToCompressedDataUrl(file);
    }
    const result = await api("/admin/files", {
      method: "POST",
      body: JSON.stringify({ dataUrl, filename: file.name })
    });
    certFormEl.elements.fileUrl.value = result.fileUrl;
    certFormEl.elements.fileType.value = result.fileType;
    renderCertPreview(document.getElementById("cert-file-preview"), result.fileUrl, result.fileType);
    setStatus(certStatus, "Certificate uploaded to MongoDB. Click Add certificate to save.", "success");
  } catch (error) {
    setStatus(certStatus, error.message, "error");
  } finally {
    saveButton.disabled = false;
    input.value = "";
  }
});

// Auth & Form Submissions
loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  setNotice(loginStatus, "Signing in…");
  const submit = loginForm.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const credentials = Object.fromEntries(new FormData(loginForm).entries());
    const result = await api("/admin/login", {
      method: "POST",
      body: JSON.stringify(credentials)
    });
    csrfToken = result.csrfToken;
    loginForm.reset();
    showDashboard(result.username);
    await loadDashboard();
    setNotice(dashboardStatus, `Signed in as ${result.username}.`, "success");
  } catch (error) {
    setNotice(loginStatus, error.message, "error");
  } finally {
    submit.disabled = false;
  }
});

document.getElementById("profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const profile = readForm(event.currentTarget, [
      "age", "experienceYears", "projectCount", "clientCount"
    ]);
    const result = await api("/admin/profile", {
      method: "PUT",
      body: JSON.stringify(profile)
    });
    state.profile = result.profile;
    renderOverview();
    setStatus(profileStatus, "Personal information saved.", "success");
  } catch (error) {
    setStatus(profileStatus, error.message, "error");
  }
});

document.getElementById("skill-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const id = form.elements.id.value;
  try {
    const skill = readForm(form, ["percent", "order"]);
    await api(id ? `/admin/skills/${encodeURIComponent(id)}` : "/admin/skills", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(skill)
    });
    resetEntityForm("skill-form");
    await loadDashboard();
    setStatus(skillStatus, id ? "Skill updated." : "Skill added.", "success");
  } catch (error) {
    setStatus(skillStatus, error.message, "error");
  }
});

projectFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = projectFormEl.elements.id.value;
  const project = readForm(projectFormEl, ["order"]);
  if (!isValidMediaInput(project.imageUrl)) {
    setStatus(
      projectStatus,
      "Upload an image to MongoDB or enter a valid online https:// image URL (not C:\\...).",
      "error"
    );
    projectFormEl.elements.imageUrl.focus();
    return;
  }
  try {
    await api(id ? `/admin/projects/${encodeURIComponent(id)}` : "/admin/projects", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(project)
    });
    resetEntityForm("project-form");
    await loadDashboard();
    setStatus(projectStatus, id ? "Project updated." : "Project added.", "success");
  } catch (error) {
    setStatus(projectStatus, error.message, "error");
  }
});

certFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = certFormEl.elements.id.value;
  const cert = readForm(certFormEl, ["order"]);
  if (!isValidMediaInput(cert.fileUrl)) {
    setStatus(
      certStatus,
      "Upload a PDF/image certificate to MongoDB or enter an https:// URL.",
      "error"
    );
    certFormEl.elements.fileUrl.focus();
    return;
  }
  try {
    await api(id ? `/admin/certifications/${encodeURIComponent(id)}` : "/admin/certifications", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(cert)
    });
    resetEntityForm("cert-form");
    await loadDashboard();
    setStatus(certStatus, id ? "Certificate updated." : "Certificate added.", "success");
  } catch (error) {
    setStatus(certStatus, error.message, "error");
  }
});

for (const cancel of document.querySelectorAll("[data-cancel]")) {
  cancel.addEventListener("click", () => resetEntityForm(cancel.dataset.cancel));
}

document.getElementById("refresh-messages").addEventListener("click", async () => {
  try {
    await loadMessages();
    setNotice(dashboardStatus, "Messages refreshed.", "success");
  } catch (error) {
    setNotice(dashboardStatus, error.message, "error");
  }
});

document.getElementById("logout-button").addEventListener("click", async () => {
  try {
    await api("/admin/logout", { method: "POST" });
    csrfToken = "";
    showLogin();
    setNotice(loginStatus, "You have signed out.", "success");
  } catch (error) {
    setNotice(dashboardStatus, error.message, "error");
  }
});

try {
  const session = await api("/admin/session");
  csrfToken = session.csrfToken;
  showDashboard(session.username);
  await loadDashboard();
} catch (error) {
  showLogin();
  if (error.message !== "Please sign in to continue.") {
    setNotice(loginStatus, error.message, "error");
  }
}
