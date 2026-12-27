import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, DEFAULT_RETAIL_PACKAGES } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const PACKAGES_FILE = path.join(DATA_DIR, 'packages.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJson(filePath, fallback) {
  ensureDataDir();
  if (!fs.existsSync(filePath)) {
    writeJson(filePath, fallback);
    return structuredClone(fallback);
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return structuredClone(fallback);
  }
}

function writeJson(filePath, data) {
  ensureDataDir();
  const tmpFile = `${filePath}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, filePath);
}

export function getOrders() {
  return readJson(ORDERS_FILE, []);
}

export function saveOrders(orders) {
  writeJson(ORDERS_FILE, orders);
}

export function findOrderByCode(orderCode) {
  const normalized = String(orderCode || '').trim().toUpperCase();
  return getOrders().find((o) => o.orderCode === normalized) || null;
}

export function createOrder(order) {
  const orders = getOrders();
  orders.unshift(order);
  saveOrders(orders);
  return order;
}

export function updateOrder(orderCode, patch) {
  const orders = getOrders();
  const normalized = String(orderCode || '').trim().toUpperCase();
  const idx = orders.findIndex((o) => o.orderCode === normalized);
  if (idx === -1) return null;
  orders[idx] = { ...orders[idx], ...patch, updatedAt: new Date().toISOString() };
  saveOrders(orders);
  return orders[idx];
}

export function getRetailPackages() {
  return readJson(PACKAGES_FILE, DEFAULT_RETAIL_PACKAGES);
}

export function saveRetailPackages(packages) {
  writeJson(PACKAGES_FILE, packages);
}

export function getSettings() {
  return readJson(SETTINGS_FILE, {
    shopName: 'Locket Gold Store',
    bankId: config.bank.id,
    bankAccount: config.bank.account,
    bankAccountName: config.bank.accountName,
    supportZalo: '',
    googleClientId: config.googleClientId,
    webhookSecret: config.webhookSecret,
    payosClientId: config.payos.clientId,
    payosApiKey: config.payos.apiKey,
    payosChecksumKey: config.payos.checksumKey,
    telegramBotToken: config.telegram.botToken,
    telegramOrderChatId: config.telegram.orderChatId,
    telegramPaymentChatId: config.telegram.paymentChatId,
    telegramApproveChatId: config.telegram.approveChatId,
  });
}

export function saveSettings(patch) {
  const current = getSettings();
  const next = { ...current, ...patch };
  writeJson(SETTINGS_FILE, next);
  return next;
}

export function getUsers() {
  return readJson(USERS_FILE, []);
}

export function findUserByIdentifier(identifier) {
  const norm = String(identifier || '').trim().toLowerCase();
  return getUsers().find((u) => u.identifier === norm) || null;
}

export function findUserById(id) {
  return getUsers().find((u) => u.id === id) || null;
}

export function createUser(user) {
  const users = getUsers();
  users.push(user);
  writeJson(USERS_FILE, users);
  return user;
}
