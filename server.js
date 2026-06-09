const express = require('express');
const Database = require('better-sqlite3');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = new Database(path.join(__dirname, 'flower_shop.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    book_date TEXT NOT NULL,
    purpose TEXT NOT NULL,
    budget_min INTEGER DEFAULT 0,
    budget_max INTEGER DEFAULT 0,
    requirements TEXT DEFAULT '',
    status TEXT DEFAULT 'pending',
    created_at TEXT DEFAULT (datetime('now','localtime')),
    confirmed_at TEXT
  );
`);

// Seed sample data
const count = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;
if (count === 0) {
  const today = new Date();
  const seedOrders = [];
  const purposes = ['wedding', 'opening', 'birthday'];
  const names = ['张小花', '李美丽', '王建国', '赵晓明', '刘芳', '陈思思', '孙大伟', '周婷'];
  const phones = ['13800001111', '13900002222', '15800003333', '18600004444', '13700005555', '15900006666', '18800007777', '13600008888'];
  const statuses = ['pending', 'making', 'shipping', 'done'];
  const reqs = [
    '希望花束颜色鲜艳，搭配满天星',
    '需要大气庄重的风格，适合开业典礼',
    '温馨可爱风格，附带生日贺卡',
    '请用粉色系为主，搭配百合',
    '需要红色玫瑰为主，搭配绿叶',
    '简约现代风格，不要太夸张',
    '希望有向日葵元素，阳光活力',
    '高档包装，适合送重要客户'
  ];

  const insert = db.prepare(`INSERT INTO orders (customer_name, phone, book_date, purpose, budget_min, budget_max, requirements, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  const insertMany = db.transaction((orders) => {
    for (const o of orders) insert.run(...o);
  });

  for (let i = 0; i < 20; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() + Math.floor(Math.random() * 21) - 5);
    const dateStr = d.toISOString().slice(0, 10);
    const pIdx = Math.floor(Math.random() * purposes.length);
    const nIdx = i % names.length;
    const sIdx = Math.floor(Math.random() * statuses.length);
    const bMin = [200, 500, 100][pIdx];
    const bMax = [800, 3000, 500][pIdx];
    const created = new Date(today);
    created.setDate(created.getDate() - Math.floor(Math.random() * 5));
    insertMany([[
      names[nIdx], phones[nIdx], dateStr, purposes[pIdx],
      bMin, bMax, reqs[nIdx], statuses[sIdx],
      created.toISOString().slice(0, 10) + ' 10:00:00'
    ]]);
  }
  console.log('Seeded 20 sample orders.');
}

// Customer: create booking
app.post('/api/orders', (req, res) => {
  const { customer_name, phone, book_date, purpose, budget_min, budget_max, requirements } = req.body;
  if (!customer_name || !phone || !book_date || !purpose) {
    return res.status(400).json({ error: '请填写必填项' });
  }
  const stmt = db.prepare(`INSERT INTO orders (customer_name, phone, book_date, purpose, budget_min, budget_max, requirements) VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const info = stmt.run(customer_name, phone, book_date, purpose, budget_min || 0, budget_max || 0, requirements || '');
  res.json({ id: info.lastInsertRowid, message: '预约提交成功！' });
});

// Admin: get orders by month or by date range
app.get('/api/orders', (req, res) => {
  const { month, start, end } = req.query;
  let rows;
  if (month) {
    rows = db.prepare(`SELECT * FROM orders WHERE book_date LIKE ? ORDER BY book_date, id`).all(month + '%');
  } else if (start && end) {
    rows = db.prepare(`SELECT * FROM orders WHERE book_date BETWEEN ? AND ? ORDER BY book_date, id`).all(start, end);
  } else {
    rows = db.prepare(`SELECT * FROM orders ORDER BY book_date DESC, id DESC`).all();
  }
  res.json(rows);
});

// Admin: update order status
app.put('/api/orders/:id/status', (req, res) => {
  const { status } = req.body;
  const valid = ['pending', 'making', 'shipping', 'done'];
  if (!valid.includes(status)) return res.status(400).json({ error: '无效状态' });
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  db.prepare(`UPDATE orders SET status = ?, confirmed_at = CASE WHEN ? = 'making' THEN datetime('now','localtime') ELSE confirmed_at END WHERE id = ?`).run(status, status, req.params.id);
  res.json({ message: '状态已更新' });
});

// Admin: confirm order (status -> making)
app.post('/api/orders/:id/confirm', (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  db.prepare(`UPDATE orders SET status = 'making', confirmed_at = datetime('now','localtime') WHERE id = ?`).run(req.params.id);
  res.json({ message: `已确认 ${order.customer_name} 的订单，客户将收到确认通知` });
});

// Admin: reject order
app.post('/api/orders/:id/reject', (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  db.prepare(`UPDATE orders SET status = 'done' WHERE id = ?`).run(req.params.id);
  res.json({ message: `已拒绝 ${order.customer_name} 的订单` });
});

// Admin: update order info (customer info, date, etc.)
app.put('/api/orders/:id', (req, res) => {
  const { customer_name, phone, book_date, purpose, budget_min, budget_max, requirements } = req.body;
  if (!customer_name || !phone || !book_date || !purpose) {
    return res.status(400).json({ error: '请填写必填项' });
  }
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ error: '订单不存在' });
  if (order.status === 'pending') {
    return res.status(400).json({ error: '待确认订单请先确认或拒绝，确认后才能编辑信息' });
  }
  const oldDate = order.book_date;
  db.prepare(`UPDATE orders SET customer_name = ?, phone = ?, book_date = ?, purpose = ?, budget_min = ?, budget_max = ?, requirements = ? WHERE id = ?`).run(
    customer_name, phone, book_date, purpose,
    budget_min || 0, budget_max || 0, requirements || '',
    req.params.id
  );
  const dateChanged = oldDate !== book_date;
  res.json({
    message: dateChanged ? `订单信息已更新，已移至 ${book_date}` : '订单信息已更新',
    date_changed: dateChanged,
    old_date: oldDate,
    new_date: book_date
  });
});

// Admin: next week booking volume
app.get('/api/analytics/next-week', (req, res) => {
  const today = new Date();
  const nextMonday = new Date(today);
  const dayOfWeek = today.getDay();
  const daysUntilNextMon = dayOfWeek === 0 ? 1 : 8 - dayOfWeek;
  nextMonday.setDate(today.getDate() + daysUntilNextMon);

  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(nextMonday);
    d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().slice(0, 10);
    const row = db.prepare(`SELECT COUNT(*) AS count FROM orders WHERE book_date = ?`).get(dateStr);
    const byPurpose = db.prepare(`SELECT purpose, COUNT(*) AS count FROM orders WHERE book_date = ? GROUP BY purpose`).all(dateStr);
    days.push({ date: dateStr, weekday: ['周一','周二','周三','周四','周五','周六','周日'][i], total: row.count, by_purpose: byPurpose });
  }
  res.json(days);
});

// Notifications endpoint (customer check)
app.get('/api/notifications/:phone', (req, res) => {
  const rows = db.prepare(`SELECT id, book_date, purpose, status, confirmed_at FROM orders WHERE phone = ? AND status != 'pending' ORDER BY confirmed_at DESC`).all(req.params.phone);
  res.json(rows);
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = 3002;
app.listen(PORT, () => console.log(`花店预约系统运行在 http://localhost:${PORT}`));
