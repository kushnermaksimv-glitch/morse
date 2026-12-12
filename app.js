
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  getDoc,
  doc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// FIREBASE

const firebaseConfig = {
  apiKey: "AIzaSyB6lD_6jl4OfB-CZ4id80H8BnnwtSbHXcg",
  authDomain: "morsecloud.firebaseapp.com",
  projectId: "morsecloud",
  storageBucket: "morsecloud.firebasestorage.app",
  messagingSenderId: "502988450306",
  appId: "1:502988450306:web:fce85f380822df625a951b",
  measurementId: "G-518W19NNS5",
  databaseURL: "https://morsecloud-default-rtdb.firebaseio.com"
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

const app = document.querySelector("#app");
const toast = document.querySelector("#toast");

let user = null;
let currentProject = null;
let currentFile = "index.html";
let files = {};
let chatUnsubscribe = null;
let isRegister = false;
let chatSending = false;

const starterFiles = {
  "index.html": `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My Website</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main>
    <h1>Hello, MorseCloud!</h1>
    <p>Мой первый сайт.</p>
    <button id="hello">Нажми меня</button>
  </main>
  <script src="script.js"><\/script>
</body>
</html>`,

  "style.css": `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #07110d;
  color: #58ed99;
  font-family: Arial, sans-serif;
}

main { text-align: center; }

button {
  background: #58ed99;
  border: 0;
  border-radius: 8px;
  padding: 12px 20px;
  cursor: pointer;
}`,

  "script.js": `document.querySelector("#hello").onclick = () => {
  alert("Hello from MorseCloud!");
};`
};

// HELPERS

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function notify(message, type = "success") {
  toast.textContent = message;
  toast.className = `toast visible ${type}`;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => {
    toast.className = "toast";
  }, 3000);
}

function showFatalError(error) {
  console.error(error);
  app.innerHTML = `
    <div class="loading">
      <h2>Не удалось запустить MorseCloud</h2>
      <p>${escapeHTML(error.message || "Неизвестная ошибка")}</p>
      <p>Открой Console в инструментах разработчика для подробностей.</p>
    </div>
  `;
}

function errorText(error) {
  const messages = {
    "auth/email-already-in-use": "Этот email уже зарегистрирован.",
    "auth/invalid-email": "Неверный email.",
    "auth/weak-password": "Пароль должен содержать минимум 6 символов.",
    "auth/invalid-credential": "Неверный email или пароль.",
    "auth/network-request-failed": "Проверь подключение к интернету.",
    "permission-denied": "Нет доступа. Проверь правила Firebase."
  };

  return messages[error.code] || error.message || "Неизвестная ошибка.";
}

function stopChatListener() {
  if (chatUnsubscribe) {
    chatUnsubscribe();
    chatUnsubscribe = null;
  }
}

// AUTH

function showAuth() {
  stopChatListener();

  app.innerHTML = `
    <div class="auth-page">
      <section class="auth-info">
        <div class="logo">MORSE<span>CLOUD</span></div>
        <div class="eyebrow">DEVELOPER COMMUNITY</div>
        <h1>Build.<br>Share.<br><span>Connect.</span></h1>
        <p>Your code. Your projects. Your community.</p>
      </section>

      <section class="auth-box">
        <div class="auth-tabs">
          <button id="loginTab" class="active">Войти</button>
          <button id="registerTab">Регистрация</button>
        </div>

        <form id="authForm">
          <div id="nameField" class="field hidden">
            <label>ИМЯ</label>
            <input id="name" maxlength="40" placeholder="Твоё имя">
          </div>

          <div class="field">
            <label>EMAIL</label>
            <input id="email" type="email" required placeholder="you@example.com">
          </div>

          <div class="field">
            <label>ПАРОЛЬ</label>
            <input id="password" type="password" minlength="6" required placeholder="Минимум 6 символов">
          </div>

          <button class="primary auth-submit" id="authSubmit">Войти →</button>
          <p class="auth-error" id="authError"></p>
        </form>
      </section>
    </div>
  `;

  const loginTab = document.querySelector("#loginTab");
  const registerTab = document.querySelector("#registerTab");
  const nameField = document.querySelector("#nameField");
  const submit = document.querySelector("#authSubmit");

  function setMode(register) {
    isRegister = register;
    loginTab.classList.toggle("active", !register);
    registerTab.classList.toggle("active", register);
    nameField.classList.toggle("hidden", !register);
    submit.textContent = register ? "Создать аккаунт →" : "Войти →";
  }

  loginTab.onclick = () => setMode(false);
  registerTab.onclick = () => setMode(true);

  document.querySelector("#authForm").onsubmit = async event => {
    event.preventDefault();

    const email = document.querySelector("#email").value.trim();
    const password = document.querySelector("#password").value;
    const name = document.querySelector("#name").value.trim();
    const errorBox = document.querySelector("#authError");

    errorBox.textContent = "";
    submit.disabled = true;
    submit.textContent = "Подключение...";

    try {
      if (isRegister) {
        if (!name) throw new Error("Введи своё имя.");

        const result = await createUserWithEmailAndPassword(
          auth, email, password
        );

        await updateProfile(result.user, { displayName: name });
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (error) {
      errorBox.textContent = errorText(error);
      submit.disabled = false;
      setMode(isRegister);
    }
  };
}

// MAIN LAYOUT

function showDashboard() {
  stopChatListener();

  app.innerHTML = `
    <div class="layout">
      <aside class="sidebar">
        <div class="brand">MORSE<span>CLOUD</span></div>

        <div class="side-title">WORKSPACE</div>
        <button class="nav active" id="projectsNav">▦ <span>Мои проекты</span></button>
        <button class="nav" id="createNav">＋ <span>Новый проект</span></button>

        <div class="side-title">COMMUNITY</div>
        <button class="nav" id="communityNav">◉ <span>Сообщество</span></button>
        <button class="nav" id="chatNav">▤ <span>Общий чат</span></button>

        <div class="account">
          <strong>${escapeHTML(user.displayName || "Developer")}</strong>
          <small>${escapeHTML(user.email)}</small>
          <button class="secondary" id="logout">Выйти ↗</button>
        </div>
      </aside>

      <main class="main">
        <header class="topbar">
          <span>MORSECLOUD / DEVELOPER COMMUNITY</span>
          <span class="online">● SYSTEM ONLINE</span>
        </header>
        <section class="content" id="content"></section>
      </main>
    </div>
  `;

  document.querySelector("#logout").onclick = () => signOut(auth);
  document.querySelector("#projectsNav").onclick = showProjects;
  document.querySelector("#createNav").onclick = createProject;
  document.querySelector("#communityNav").onclick = showCommunity;
  document.querySelector("#chatNav").onclick = showChat;

  showProjects();
}

function setActiveNav(id) {
  document.querySelectorAll(".nav").forEach(button => {
    button.classList.remove("active");
  });
  document.querySelector(`#${id}`)?.classList.add("active");
}

// PROJECTS

async function showProjects() {
  stopChatListener();
  setActiveNav("projectsNav");

  const content = document.querySelector("#content");

  content.innerHTML = `
    <div class="heading">
      <div>
        <div class="eyebrow">YOUR DIGITAL WORKSPACE</div>
        <h1>Мои проекты.</h1>
        <p>Создавай, редактируй и сохраняй свои идеи.</p>
      </div>
      <button class="primary" id="newProject">＋ Новый проект</button>
    </div>

    <div class="stats">
      <div class="stat"><small>MY PROJECTS</small><strong id="projectCount">...</strong><small>Всего проектов</small></div>
      <div class="stat"><small>ACCOUNT</small><strong>ACTIVE</strong><small>Firebase Authentication</small></div>
      <div class="stat"><small>DATABASE</small><strong>ONLINE</strong><small>Cloud Firestore</small></div>
    </div>

    <h3>Все проекты</h3>
    <div class="project-grid" id="projectGrid">
      <div class="empty">Загружаем проекты...</div>
    </div>
  `;

  document.querySelector("#newProject").onclick = createProject;

  try {
    const result = await getDocs(query(
      collection(db, "projects"),
      where("ownerId", "==", user.uid)
    ));

    const projects = result.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));

    document.querySelector("#projectCount").textContent = projects.length;

    const grid = document.querySelector("#projectGrid");

    if (!projects.length) {
      grid.innerHTML = `
        <div class="empty">
          <h2>Здесь пока пусто</h2>
          <p>Создай свой первый проект!</p>
          <button class="primary" id="firstProject">Создать проект</button>
        </div>
      `;
      document.querySelector("#firstProject").onclick = createProject;
      return;
    }

    grid.innerHTML = projects.map(project => `
      <article class="project-card">
        <div class="eyebrow">⌘ PROJECT</div>
        <h3>${escapeHTML(project.name)}</h3>
        <p>${escapeHTML(project.description || "Без описания")}</p>
        <div class="project-footer">
          <small>${project.isPublic ? "PUBLIC" : "PRIVATE"}</small>
          <button data-open="${project.id}">Открыть →</button>
        </div>
        <button class="danger" data-delete="${project.id}" style="margin-top:12px">Удалить</button>
      </article>
    `).join("");

    grid.querySelectorAll("[data-open]").forEach(button => {
      button.onclick = () => openProject(button.dataset.open);
    });

    grid.querySelectorAll("[data-delete]").forEach(button => {
      button.onclick = () => deleteProject(button.dataset.delete);
    });

  } catch (error) {
    document.querySelector("#projectGrid").innerHTML =
      `<div class="empty">${escapeHTML(errorText(error))}</div>`;
  }
}

async function createProject() {
  const name = prompt("Название проекта:");
  if (!name?.trim()) return;

  const description = prompt("Краткое описание проекта:") || "";
  const isPublic = confirm("Сделать проект публичным?");

  try {
    const result = await addDoc(collection(db, "projects"), {
      name: name.trim().slice(0, 60),
      description: description.trim().slice(0, 250),
      isPublic,
      ownerId: user.uid,
      ownerName: user.displayName || "Developer",
      files: starterFiles,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    notify("Проект создан!");
    await openProject(result.id);
  } catch (error) {
    notify(errorText(error), "error");
  }
}

async function deleteProject(projectId) {
  if (!confirm("Точно удалить проект?")) return;

  try {
    await deleteDoc(doc(db, "projects", projectId));
    notify("Проект удалён.");
    showProjects();
  } catch (error) {
    notify(errorText(error), "error");
  }
}

async function showCommunity() {
  stopChatListener();
  setActiveNav("communityNav");

  const content = document.querySelector("#content");

  content.innerHTML = `
    <div class="heading">
      <div>
        <div class="eyebrow">MORSECLOUD COMMUNITY</div>
        <h1>Сообщество.</h1>
        <p>Открывай проекты других разработчиков.</p>
      </div>
    </div>
    <div class="project-grid" id="publicGrid">
      <div class="empty">Загружаем проекты...</div>
    </div>
  `;

  try {
    const result = await getDocs(query(
      collection(db, "projects"),
      where("isPublic", "==", true)
    ));

    const projects = result.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));

    const grid = document.querySelector("#publicGrid");

    if (!projects.length) {
      grid.innerHTML = `<div class="empty">Публичных проектов пока нет.</div>`;
      return;
    }

    grid.innerHTML = projects.map(project => `
      <article class="project-card">
        <div class="eyebrow">PUBLIC PROJECT</div>
        <h3>${escapeHTML(project.name)}</h3>
        <p>${escapeHTML(project.description || "Без описания")}</p>
        <div class="project-footer">
          <small>${escapeHTML(project.ownerName || "Developer")}</small>
          <button data-public-open="${project.id}">Посмотреть →</button>
        </div>
      </article>
    `).join("");

    grid.querySelectorAll("[data-public-open]").forEach(button => {
      button.onclick = () => openProject(button.dataset.publicOpen, true);
    });

  } catch (error) {
    document.querySelector("#publicGrid").innerHTML =
      `<div class="empty">${escapeHTML(errorText(error))}</div>`;
  }
}

// EDITOR

async function openProject(projectId, forceReadOnly = false) {
  stopChatListener();

  try {
    const result = await getDoc(doc(db, "projects", projectId));

    if (!result.exists()) throw new Error("Проект не найден.");

    const project = { id: result.id, ...result.data() };

    if (project.ownerId !== user.uid && !project.isPublic) {
      throw new Error("Нет доступа к проекту.");
    }

    currentProject = project;
    files = { ...starterFiles, ...(project.files || {}) };
    currentFile = "index.html";

    renderEditor(forceReadOnly || project.ownerId !== user.uid);
  } catch (error) {
    notify(errorText(error), "error");
  }
}

function renderEditor(readOnly = false) {
  const content = document.querySelector("#content");

  content.innerHTML = `
    <div class="editor-head">
      <button class="secondary" id="back">← Назад</button>
      <strong>${escapeHTML(currentProject.name)}</strong>
      <div class="actions">
        <button class="secondary" id="preview">▶ Preview</button>
        ${readOnly ? "" : '<button class="primary" id="save">Сохранить</button>'}
      </div>
    </div>

    <div class="editor">
      <aside class="files">
        <h4>EXPLORER</h4>
        <div id="fileList"></div>
        ${readOnly ? "" : '<button class="secondary" id="addFile" style="margin-top:15px">＋ Файл</button>'}
      </aside>

      <section class="code-area">
        <div class="tabs" id="fileTabs"></div>
        <textarea id="code" spellcheck="false" autocapitalize="off" ${readOnly ? "readonly" : ""}></textarea>
        <div class="editor-footer">
          <span>● EDITOR</span>
          <span id="lineCount">1 LINE</span>
          <span>${readOnly ? "READ ONLY" : "UTF-8"}</span>
        </div>
      </section>
    </div>

    <div class="preview hidden" id="previewArea">
      <div class="preview-bar">
        LIVE PREVIEW
        <button id="closePreview">Закрыть ×</button>
      </div>
      <iframe id="previewFrame" sandbox="allow-scripts" title="Project preview"></iframe>
    </div>
  `;

  document.querySelector("#back").onclick = () => {
    currentProject.ownerId === user.uid ? showProjects() : showCommunity();
  };

  document.querySelector("#preview").onclick = showPreview;
  document.querySelector("#closePreview").onclick = () => {
    document.querySelector("#previewArea").classList.add("hidden");
  };

  if (!readOnly) {
    document.querySelector("#save").onclick = saveProject;
    document.querySelector("#addFile").onclick = addFile;
  }

  document.querySelector("#code").addEventListener("input", updateLineCount);

  renderFileList();
  selectFile(currentFile);
}

function renderFileList() {
  const list = document.querySelector("#fileList");
  const tabs = document.querySelector("#fileTabs");

  list.innerHTML = Object.keys(files).map(name => `
    <button class="file ${name === currentFile ? "active" : ""}" data-file="${escapeHTML(name)}">
      ◇ ${escapeHTML(name)}
    </button>
  `).join("");

  tabs.innerHTML = Object.keys(files).map(name => `
    <button class="${name === currentFile ? "active" : ""}" data-tab="${escapeHTML(name)}">
      ${escapeHTML(name)}
    </button>
  `).join("");

  list.querySelectorAll("[data-file]").forEach(button => {
    button.onclick = () => selectFile(button.dataset.file);
  });

  tabs.querySelectorAll("[data-tab]").forEach(button => {
    button.onclick = () => selectFile(button.dataset.tab);
  });
}

function selectFile(name) {
  const editor = document.querySelector("#code");

  if (editor && currentFile in files) {
    files[currentFile] = editor.value;
  }

  if (!(name in files)) return;

  currentFile = name;
  editor.value = files[name] || "";
  renderFileList();
  updateLineCount();
}

function updateLineCount() {
  const editor = document.querySelector("#code");
  if (!editor) return;

  const count = editor.value.split("\n").length;
  document.querySelector("#lineCount").textContent = `${count} LINES`;
}

function addFile() {
  const name = prompt("Имя файла, например about.html:");
  if (!name) return;

  const safeName = name.trim();

  if (!/^[a-zA-Z0-9_.-]{1,60}$/.test(safeName) || safeName.includes("..")) {
    notify("Недопустимое имя файла.", "error");
    return;
  }

  if (safeName in files) {
    notify("Такой файл уже существует.", "error");
    return;
  }

  files[currentFile] = document.querySelector("#code").value;
  files[safeName] = "";
  selectFile(safeName);
  notify("Файл добавлен.");
}

async function saveProject() {
  const button = document.querySelector("#save");
  button.disabled = true;
  button.textContent = "Сохранение...";

  try {
    files[currentFile] = document.querySelector("#code").value;

    await updateDoc(doc(db, "projects", currentProject.id), {
      files,
      updatedAt: serverTimestamp()
    });

    currentProject.files = { ...files };
    notify("Проект сохранён!");
  } catch (error) {
    notify(errorText(error), "error");
  } finally {
    button.disabled = false;
    button.textContent = "Сохранить";
  }
}

function showPreview() {
  files[currentFile] = document.querySelector("#code").value;

  const html = files["index.html"] || "<h1>Создай index.html</h1>";
  const css = files["style.css"] || "";
  const js = files["script.js"] || "";

  const page = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <style>${css.replace(/<\/style/gi, "<\\/style")}</style>
    </head>
    <body>
      ${html
        .replace(/<link[^>]*href=["']style\.css["'][^>]*>/gi, "")
        .replace(/<script[^>]*src=["']script\.js["']><\/script>/gi, "")}
      <script>${js.replace(/<\/script/gi, "<\\/script")}<\/script>
    </body>
    </html>
  `;

  document.querySelector("#previewFrame").srcdoc = page;
  document.querySelector("#previewArea").classList.remove("hidden");
}

// LIVE COMMUNITY CHAT

function showChat() {
  setActiveNav("chatNav");
  stopChatListener();

  const content = document.querySelector("#content");

  content.innerHTML = `
    <div class="heading">
      <div>
        <div class="eyebrow">LIVE COMMUNITY</div>
        <h1>Общий чат.</h1>
        <p>Общайся с другими участниками MorseCloud.</p>
      </div>
    </div>

    <div class="chat-layout">
      <section class="chat-panel">
        <div class="chat-top">
          <strong># general</strong>
          <small>LIVE CHAT</small>
        </div>

        <div class="messages" id="messages">
          <div class="empty">ПодключаемсforEach(button => {
      button.onclick = () => openProject(button.dataset.open);
    });

    grid.querySelectorAll("[data-delete]").forEach(button => {
      button.onclick = () => deleteProject(button.dataset.delete);
    });

  } catch (error) {
    document.querySelector("#projectGrid").innerHTML =
      `<div class="empty">${escapeHTML(errorText(error))}</div>`;
  }
}

function createProject() {
  const modal = document.createElement("div");
  modal.className = "modal-backdrop";

  modal.innerHTML = `
    <form class="modal" id="projectForm">
      <h2>Новый проект</h2>

      <label>НАЗВАНИЕ</label>
      <input id="projectName" required maxlength="50" placeholder="My Website">

      <label>ОПИСАНИЕ</label>
      <textarea id="projectDescription" maxlength="250" placeholder="Описание проекта"></textarea>

      <label style="display:flex;gap:10px;align-items:center">
        <input type="checkbox" id="projectPublic" style="width:auto">
        Публичный проект
      </label>

      <button class="primary" type="submit">Создать →</button>
      <button type="button" class="secondary" id="cancelModal" style="width:100%;margin-top:10px">Отмена</button>
    </form>
  `;

  document.body.append(modal);
  document.querySelector("#cancelModal").onclick = () => modal.remove();

  document.querySelector("#projectForm").onsubmit = async event => {
    event.preventDefault();

    const button = event.submitter;
    button.disabled = true;

    try {
      const created = await addDoc(collection(db, "projects"), {
        name: document.querySelector("#projectName").value.trim(),
        description: document.querySelector("#projectDescription").value.trim(),
        isPublic: document.querySelector("#projectPublic").checked,
        ownerId: user.uid,
        ownerName: user.displayName || "Developer",
        files: starterFiles,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });

      modal.remove();
      notify("Проект создан!");
      await showProjects();

      const newProject = {
        id: created.id,
        ownerId: user.uid,
        name: document.querySelector("#projectName")?.value || "Project",
        files: starterFiles
      };

      // Загружаем созданный проект напрямую по его ID.
      await openProjectById(created.id);
    } catch (error) {
      notify(errorText(error), "error");
      button.disabled = false;
    }
  };
}

async function deleteProject(projectId) {
  if (!confirm("Точно удалить проект? Это действие нельзя отменить.")) return;

  try {
    await deleteDoc(doc(db, "projects", projectId));
    notify("Проект удалён.");
    await showProjects();
  } catch (error) {
    notify(errorText(error), "error");
  }
}

async function showPublicProjects() {
  const content = document.querySelector("#content");

  content.innerHTML = `
    <div class="heading">
      <div>
        <div class="eyebrow">COMMUNITY</div>
        <h1>Публичные проекты.</h1>
        <p>Проекты, которыми поделились разработчики.</p>
      </div>
    </div>
    <div class="project-grid" id="publicGrid">
      <div class="empty">Загружаем...</div>
    </div>
  `;

  try {
    const result = await getDocs(query(
      collection(db, "projects"),
      where("isPublic", "==", true)
    ));

    const publicProjects = result.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));

    const grid = document.querySelector("#publicGrid");

    if (!publicProjects.length) {
      grid.innerHTML = `<div class="empty">Публичных проектов пока нет.</div>`;
      return;
    }

    grid.innerHTML = publicProjects.map(project => `
      <article class="project-card">
        <div style="color:var(--green);font:10px var(--mono)">PUBLIC PROJECT</div>
        <h3>${escapeHTML(project.name)}</h3>
        <p>${escapeHTML(project.description || "Без описания")}</p>
        <div class="project-card-footer">
          <span style="font-size:10px;color:var(--muted)">
            ${escapeHTML(project.ownerName || "Developer")}
          </span>
          <button data-public-open="${project.id}">Открыть →</button>
        </div>
      </article>
    `).join("");

    grid.querySelectorAll("[data-public-open]").forEach(button => {
      button.onclick = () => openProjectById(button.dataset.publicOpen, true);
    });

  } catch (error) {
    document.querySelector("#publicGrid").innerHTML =
      `<div class="empty">${escapeHTML(errorText(error))}</div>`;
  }
}

// EDITOR

async function openProjectById(projectId, readOnly = false) {
  try {
    const result = await getDocs(query(
      collection(db, "projects"),
      where("__name__", "==", projectId)
    ));

    if (result.empty) throw new Error("Проект не найден.");

    const project = {
      id: result.docs[0].id,
      ...result.docs[0].data()
    };

    if (project.ownerId !== user.uid && !project.isPublic) {
      throw new Error("Нет доступа к проекту.");
    }

    currentProject = project;
    files = { ...starterFiles, ...(project.files || {}) };
    currentFile = Object.keys(files)[0];

    renderEditor(readOnly || project.ownerId !== user.uid);
  } catch (error) {
    notify(errorText(error), "error");
  }
}

function renderEditor(readOnly = false) {
  const content = document.querySelector("#content");

  content.innerHTML = `
    <div class="editor-head">
      <button class="secondary" id="back">← Проекты</button>
      <strong>${escapeHTML(currentProject.name)}</strong>
      <div class="actions">
        <button class="secondary" id="preview">▶ Preview</button>
        ${readOnly ? "" : '<button class="primary" id="save">Сохранить</button>'}
      </div>
    </div>

    <div class="editor">
      <aside class="files">
        <h4>EXPLORER</h4>
        <div id="fileList"></div>
        ${readOnly ? "" : '<button class="secondary" id="addFile" style="margin-top:15px">＋ Файл</button>'}
      </aside>

      <section class="code-area">
        <div class="tabs" id="fileTabs"></div>
        <textarea id="code" spellcheck="false" autocapitalize="off" ${readOnly ? "readonly" : ""}></textarea>
        <div class="editor-footer">
          <span>● EDITOR</span>
          <span id="lineCount">1 LINE</span>
          <span>${readOnly ? "READ ONLY" : "UTF-8"}</span>
        </div>
      </section>
    </div>

    <div class="preview hidden" id="previewArea">
      <div class="preview-bar">
        LIVE PREVIEW
        <button id="closePreview">Закрыть ×</button>
      </div>
      <iframe id="previewFrame" sandbox="allow-scripts" title="Project preview"></iframe>
    </div>
  `;

  document.querySelector("#back").onclick = () => {
    showProjects();
  };

  document.querySelector("#preview").onclick = showPreview;

  document.querySelector("#closePreview").onclick = () => {
    document.querySelector("#previewArea").classList.add("hidden");
  };

  if (!readOnly) {
    document.querySelector("#save").onclick = saveProject;
    document.querySelector("#addFile").onclick = addFile;
  }

  renderFileList();
  selectFile(currentFile);
}

function renderFileList() {
  const list = document.querySelector("#fileList");
  const tabs = document.querySelector("#fileTabs");

  list.innerHTML = Object.keys(files).map(name => `
    <button class="file ${name === currentFile ? "active" : ""}" data-file="${escapeHTML(name)}">
      ◇ ${escapeHTML(name)}
    </button>
  `).join("");

  tabs.innerHTML = Object.keys(files).map(name => `
    <button class="${name === currentFile ? "active" : ""}" data-tab="${escapeHTML(name)}">
      ${escapeHTML(name)}
    </button>
  `).join("");

  list.querySelectorAll("[data-file]").forEach(button => {
    button.onclick = () => selectFile(button.dataset.file);
  });

  tabs.querySelectorAll("[data-tab]").forEach(button => {
    button.onclick = () => selectFile(button.dataset.tab);
  });
}

function selectFile(name) {
  const editor = document.querySelector("#code");

  if (editor && currentFile && currentFile in files) {
    files[currentFile] = editor.value;
  }

  if (!(name in files)) return;

  currentFile = name;
  editor.value = files[name] || "";

  renderFileList();
  updateLineCount();
}

function updateLineCount() {
  const editor = document.querySelector("#code");
  if (!editor) return;

  const count = editor.value.split("\n").length;
  document.querySelector("#lineCount").textContent = `${count} LINES`;
}

function addFile() {
  const name = prompt("Название файла, например about.html");
  if (!name) return;

  const safeName = name.trim();

  if (!/^[a-zA-Z0-9_.-]{1,60}$/.test(safeName) || safeName.includes("..")) {
    notify("Недопустимое имя файла.", "error");
    return;
  }

  if (safeName in files) {
    notify("Такой файл уже существует.", "error");
    return;
  }

  files[currentFile] = document.querySelector("#code").value;
  files[safeName] = "";

  selectFile(safeName);
  notify("Файл добавлен.");
}

async function saveProject() {
  const button = document.querySelector("#save");
  button.disabled = true;
  button.textContent = "Сохранение...";

  try {
    files[currentFile] = document.querySelector("#code").value;

    await updateDoc(doc(db, "projects", currentProject.id), {
      files,
      updatedAt: serverTimestamp()
    });

    currentProject.files = { ...files };
    notify("Проект сохранён!");
  } catch (error) {
    notify(errorText(error), "error");
  } finally {
    button.disabled = false;
    button.textContent = "Сохранить";
  }
}

// PREVIEW

function showPreview() {
  files[currentFile] = document.querySelector("#code").value;

  const html = files["index.html"] || "<h1>Создай index.html</h1>";
  const css = files["style.css"] || "";
  const js = files["script.js"] || "";

  const page = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8">
      <style>${css.replace(/<\/style/gi, "<\\/style")}</style>
    </head>
    <body>
      ${html
        .replace(/<link[^>]*href=["']style\.css["'][^>]*>/gi, "")
        .replace(/<script[^>]*src=["
