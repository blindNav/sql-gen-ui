// Chat page. Everything that comes from the server (SQL, rows, reasons, model text) and from Keycloak is put on the
// page with textContent, never as HTML.
import { ApiError, ask, type ChatResponse, SessionEndedError } from './api';
import { completeSignIn, displayName, onSessionEnded, realmName, signIn, SignInError, signOut } from './auth';

const OK = new Set(['ALLOWED', 'GENERATED_ONLY']);
const WARN = new Set(['REFUSED_BY_MODEL', 'NO_SOURCE', 'INVALID_OUTPUT']);

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) {
    throw new Error(`#${id} is missing`);
  }
  return node as T;
}

const loginView = byId<HTMLElement>('login-view');
const chatView = byId<HTMLElement>('chat-view');
const session = byId<HTMLElement>('session');
const loginError = byId<HTMLElement>('login-error');
const answers = byId<HTMLElement>('answers');
const questionInput = byId<HTMLTextAreaElement>('question');
const executeInput = byId<HTMLInputElement>('execute');
const askButton = byId<HTMLButtonElement>('ask-button');
const loginButton = byId<HTMLButtonElement>('login');
const chatForm = byId<HTMLFormElement>('chat-form');
const statusLine = byId<HTMLElement>('status');

function el(tag: string, className?: string | null, text?: unknown): HTMLElement {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined && text !== null) {
    node.textContent = String(text);
  }
  return node;
}

function showLogin(message?: string): void {
  chatView.hidden = true;
  session.hidden = true;
  statusLine.hidden = true;
  loginView.hidden = false;
  answers.replaceChildren();
  loginError.textContent = message ?? '';
  loginError.hidden = !message;
  loginButton.disabled = false;
  loginButton.focus();
}

function showChat(name: string): void {
  loginView.hidden = true;
  statusLine.hidden = true;
  loginError.hidden = true;
  byId('who').textContent = name;
  session.hidden = false;
  chatView.hidden = false;
  questionInput.focus();
}

loginButton.addEventListener('click', async () => {
  loginButton.disabled = true;
  try {
    await signIn();
  } catch {
    showLogin('Keycloak cannot be reached.');
  }
});

byId('logout').addEventListener('click', async () => {
  try {
    await signOut();
  } catch {
    showLogin();
  }
});

questionInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});

chatForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const question = questionInput.value.trim();
  if (!question) {
    return;
  }
  askButton.disabled = true;
  askButton.textContent = 'Asking…';
  try {
    answers.prepend(answerCard(await ask(question, executeInput.checked)));
    questionInput.value = '';
  } catch (error) {
    if (error instanceof SessionEndedError) {
      showLogin('The session has ended. Sign in again.');
      return;
    }
    answers.prepend(errorCard(question, error instanceof ApiError ? error.message : 'The server cannot be reached.'));
  } finally {
    askButton.disabled = false;
    askButton.textContent = 'Ask';
  }
});

function errorCard(question: string, message: string): HTMLElement {
  const card = el('article', 'answer');
  card.append(el('p', 'question', question), el('p', 'reason', message));
  return card;
}

function badgeClass(decision: string): string {
  if (OK.has(decision)) {
    return 'badge ok';
  }
  return WARN.has(decision) ? 'badge warn' : 'badge bad';
}

function answerCard(answer: ChatResponse): HTMLElement {
  const card = el('article', 'answer');
  card.append(el('p', 'question', answer.question));

  const meta = el('p', 'meta');
  meta.append(el('span', badgeClass(answer.decision), answer.decision));
  const facts: string[] = [];
  if (answer.source) {
    facts.push(`source: ${answer.source}`);
  }
  if (answer.attempts) {
    facts.push(`attempts: ${answer.attempts}`);
  }
  const total = answer.timingsMs?.total;
  if (typeof total === 'number') {
    facts.push(`${total} ms`);
  }
  if (facts.length) {
    meta.append(` ${facts.join(' · ')}`);
  }
  card.append(meta);

  if (answer.reason) {
    card.append(el('p', 'reason', answer.reason));
  }
  if (answer.naturalLanguageResponse) {
    card.append(el('p', 'text', answer.naturalLanguageResponse));
  }
  if (answer.sql) {
    card.append(el('pre', null, answer.sql));
  }
  if (answer.decision === 'ALLOWED' && Array.isArray(answer.result)) {
    card.append(resultTable(answer, answer.result));
    const count = `${answer.result.length} ${answer.result.length === 1 ? 'row' : 'rows'}`;
    card.append(el('p', 'meta', answer.truncated
      ? `${count} (more rows exist; the result was cut at the row limit)`
      : count));
  }
  return card;
}

function resultTable(answer: ChatResponse, rows: Array<Record<string, unknown>>): HTMLElement {
  const first = rows[0];
  const columns = answer.columns?.length ? answer.columns : first ? Object.keys(first) : [];
  const table = document.createElement('table');
  const head = el('tr');
  columns.forEach((column) => head.append(el('th', null, column)));
  table.createTHead().append(head);
  const body = table.createTBody();
  rows.forEach((row) => {
    const tr = el('tr');
    columns.forEach((column) => {
      const value = row[column];
      if (value === null || value === undefined) {
        tr.append(el('td', 'null', 'null'));
      } else if (typeof value === 'number') {
        tr.append(el('td', 'num', value));
      } else {
        tr.append(el('td', null, typeof value === 'object' ? JSON.stringify(value) : value));
      }
    });
    body.append(tr);
  });
  const wrap = el('div', 'table-wrap');
  wrap.append(table);
  return wrap;
}

async function start(): Promise<void> {
  byId('realm').textContent = realmName();
  onSessionEnded(() => showLogin('The session has ended. Sign in again.'));
  statusLine.textContent = 'Loading…';
  statusLine.hidden = false;
  try {
    const user = await completeSignIn();
    if (user && !user.expired) {
      showChat(displayName(user));
    } else {
      showLogin();
    }
  } catch (error) {
    showLogin(error instanceof SignInError ? `Sign-in failed: ${error.message}` : 'Keycloak cannot be reached.');
  }
}

void start();
