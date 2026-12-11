/* Supportly AI admin dashboard — mock data.
 * Single source of demo data for dashboard.js. Replace with API calls
 * (see API_CONFIG in api_client.js) when the backend is ready. */
const series = (n, base, amp, seed) => Array.from({ length: n }, (_, i) =>
  Math.round(base + amp * Math.sin((i + seed) / 1.7) + amp * 0.5 * Math.cos((i * seed) / 3)));

const DASHBOARD_DATA = {
  ranges: {
    today: {
      labels: ['00:00', '02:00', '04:00', '06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'],
      current: [8, 5, 3, 6, 18, 31, 36, 34, 29, 24, 17, 11],
      previous: [7, 4, 4, 5, 15, 27, 33, 30, 28, 21, 15, 10],
      ai: [7, 5, 3, 5, 15, 27, 31, 29, 25, 21, 15, 10],
      human: [1, 0, 0, 1, 3, 4, 5, 5, 4, 3, 2, 1],
      stats: { total: '222', ai: '193', esc: '6', rt: '2.1s', ch: [9.4, 11.2, -14.3, -8.7] },
    },
    '7d': {
      labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      current: [168, 192, 205, 187, 221, 164, 147],
      previous: [151, 170, 182, 176, 190, 150, 139],
      ai: [142, 163, 176, 160, 189, 140, 122],
      human: [8, 7, 6, 5, 7, 5, 4],
      stats: { total: '1,284', ai: '1,092', esc: '42', rt: '2.4s', ch: [12.5, 18.2, -8.4, -12.3] },
    },
    '30d': {
      labels: Array.from({ length: 30 }, (_, i) => `D${i + 1}`),
      current: series(30, 180, 30, 2), previous: series(30, 165, 26, 4),
      ai: series(30, 152, 26, 2), human: series(30, 7, 2, 5),
      stats: { total: '5,412', ai: '4,601', esc: '173', rt: '2.6s', ch: [9.8, 14.1, -5.2, -7.9] },
    },
    '90d': {
      labels: Array.from({ length: 13 }, (_, i) => `W${i + 1}`),
      current: series(13, 1240, 140, 1), previous: series(13, 1120, 120, 3),
      ai: series(13, 1050, 120, 1), human: series(13, 46, 8, 2),
      stats: { total: '16,108', ai: '13,527', esc: '559', rt: '2.8s', ch: [21.4, 26.0, -11.7, -15.2] },
    },
  },

  conversations: [
    { id: 4821, customer: 'Ava Thompson', email: 'ava.t@example.com', subject: 'Where is my order #ORD-1001?', category: 'Order Status', assigned: 'AI Agent', status: 'Resolved', time: '2m ago', channel: 'Web chat' },
    { id: 4820, customer: 'Liam Carter', email: 'liam.c@example.com', subject: 'Refund not received after return', category: 'Returns', assigned: 'Sarah Kim', status: 'Escalated', time: '6m ago', channel: 'Email' },
    { id: 4819, customer: 'Mia Rodriguez', email: 'mia.r@example.com', subject: 'Does the linen shirt run small?', category: 'Product', assigned: 'AI Agent', status: 'Resolved', time: '11m ago', channel: 'Web chat' },
    { id: 4818, customer: 'Noah Patel', email: 'noah.p@example.com', subject: 'Charged twice for one order', category: 'Billing', assigned: 'James Lee', status: 'Open', time: '18m ago', channel: 'Web chat' },
    { id: 4817, customer: 'Emma Wilson', email: 'emma.w@example.com', subject: 'Change delivery address', category: 'Shipping', assigned: 'AI Agent', status: 'Pending', time: '24m ago', channel: 'WhatsApp' },
    { id: 4816, customer: 'Oliver Brown', email: 'oliver.b@example.com', subject: 'Package marked delivered but missing', category: 'Shipping', assigned: 'Sarah Kim', status: 'Escalated', time: '32m ago', channel: 'Web chat' },
    { id: 4815, customer: 'Sophia Nguyen', email: 'sophia.n@example.com', subject: 'Exchange sneakers for a larger size', category: 'Returns', assigned: 'AI Agent', status: 'Resolved', time: '41m ago', channel: 'Web chat' },
    { id: 4814, customer: 'Lucas Martin', email: 'lucas.m@example.com', subject: 'Discount code not applying', category: 'Billing', assigned: 'AI Agent', status: 'Resolved', time: '55m ago', channel: 'Email' },
    { id: 4813, customer: 'Isabella Garcia', email: 'isabella.g@example.com', subject: 'When will the tote be back in stock?', category: 'Product', assigned: 'AI Agent', status: 'Open', time: '1h ago', channel: 'Web chat' },
    { id: 4812, customer: 'Ethan Davis', email: 'ethan.d@example.com', subject: 'Order arrived damaged', category: 'Returns', assigned: 'James Lee', status: 'Pending', time: '1h ago', channel: 'WhatsApp' },
    { id: 4811, customer: 'Chloe Anderson', email: 'chloe.a@example.com', subject: 'Track my express delivery', category: 'Order Status', assigned: 'AI Agent', status: 'Resolved', time: '2h ago', channel: 'Web chat' },
    { id: 4810, customer: 'Mason Clark', email: 'mason.c@example.com', subject: 'Cancel my subscription box', category: 'Billing', assigned: 'AI Agent', status: 'Resolved', time: '3h ago', channel: 'Email' },
  ],

  messages: {
    4820: [
      { from: 'customer', text: 'I returned my jacket two weeks ago and still have no refund.' },
      { from: 'ai', text: 'I can see return RMA-2291 was received on Nov 28. Refunds usually take 5–7 business days, so this is overdue.' },
      { from: 'customer', text: 'This is really frustrating, I need the money back.' },
      { from: 'system', text: 'Escalated to Sarah Kim · reason: refund overdue + negative sentiment' },
    ],
    4816: [
      { from: 'customer', text: 'My parcel says delivered but nothing is at my door.' },
      { from: 'ai', text: 'The courier marked it delivered at 14:12 near your address. I\'m opening a lost-parcel case with a specialist.' },
      { from: 'system', text: 'Escalated to Sarah Kim · reason: missing delivery claim' },
    ],
  },

  activity: [
    { type: 'ai', icon: 'bi-robot', title: 'AI resolved a return request', meta: 'Sophia Nguyen · exchange approved', time: '2m' },
    { type: 'esc', icon: 'bi-exclamation-triangle', title: 'Conversation escalated', meta: 'Liam Carter · refund overdue', time: '6m' },
    { type: 'track', icon: 'bi-truck', title: 'Order tracking shared', meta: 'ORD-1001 · ETA today 18:00', time: '9m' },
    { type: 'req', icon: 'bi-person-plus', title: 'New customer request', meta: 'Noah Patel · billing question', time: '18m' },
    { type: 'ai', icon: 'bi-robot', title: 'AI answered product question', meta: 'Mia Rodriguez · sizing guide', time: '11m' },
    { type: 'track', icon: 'bi-geo-alt', title: 'Delivery address updated', meta: 'Emma Wilson · ORD-1007', time: '24m' },
  ],

  notifications: [
    { icon: 'bi-exclamation-triangle', tone: 'amber', text: 'Liam Carter was escalated to Sarah Kim', time: '6m ago' },
    { icon: 'bi-graph-up-arrow', tone: 'indigo', text: 'AI resolution rate hit 85% this week', time: '1h ago' },
    { icon: 'bi-journal-check', tone: 'green', text: 'Returns policy article was updated', time: '3h ago' },
  ],

  orders: [
    { id: 'ORD-1001', customer: 'Ava Thompson', items: 2, total: 129.0, carrier: 'DHL Express', eta: 'Today', status: 'In Transit' },
    { id: 'ORD-1002', customer: 'Liam Carter', items: 1, total: 89.5, carrier: 'UPS', eta: '—', status: 'Returned' },
    { id: 'ORD-1003', customer: 'Mia Rodriguez', items: 3, total: 214.0, carrier: 'FedEx', eta: 'Dec 14', status: 'Packed' },
    { id: 'ORD-1004', customer: 'Noah Patel', items: 1, total: 59.0, carrier: 'DHL Express', eta: 'Delivered', status: 'Delivered' },
    { id: 'ORD-1005', customer: 'Oliver Brown', items: 2, total: 148.0, carrier: 'UPS', eta: 'Delivered', status: 'Delivered' },
    { id: 'ORD-1006', customer: 'Sophia Nguyen', items: 1, total: 120.0, carrier: 'FedEx', eta: 'Dec 15', status: 'Placed' },
    { id: 'ORD-1007', customer: 'Emma Wilson', items: 4, total: 302.4, carrier: 'DHL Express', eta: 'Dec 13', status: 'In Transit' },
  ],

  products: [
    { name: 'Linen Overshirt', sku: 'LN-204', price: 89, stock: 42, mentions: 128, icon: 'bi-handbag', tone: 'indigo' },
    { name: 'Pastel Runner Sneakers', sku: 'SN-118', price: 120, stock: 8, mentions: 214, icon: 'bi-lightning', tone: 'pink' },
    { name: 'Canvas Tote', sku: 'TT-031', price: 45, stock: 0, mentions: 96, icon: 'bi-bag', tone: 'amber' },
    { name: 'Gift Bundle Box', sku: 'GB-007', price: 65, stock: 120, mentions: 58, icon: 'bi-gift', tone: 'green' },
    { name: 'Merino Crew Sweater', sku: 'MS-552', price: 110, stock: 23, mentions: 74, icon: 'bi-snow', tone: 'indigo' },
    { name: 'Everyday Cotton Tee', sku: 'CT-019', price: 29, stock: 310, mentions: 141, icon: 'bi-tag', tone: 'pink' },
  ],

  knowledge: [
    { title: 'Returns & exchanges policy', category: 'Returns', updated: '3h ago', uses: 412 },
    { title: 'Shipping times and carriers', category: 'Shipping', updated: '1d ago', uses: 389 },
    { title: 'Refund processing timeline', category: 'Billing', updated: '2d ago', uses: 276 },
    { title: 'Size guide: tops and outerwear', category: 'Product', updated: '4d ago', uses: 231 },
    { title: 'Damaged or missing items', category: 'Returns', updated: '1w ago', uses: 164 },
    { title: 'Discount codes and promotions', category: 'Billing', updated: '2w ago', uses: 120 },
  ],

  csat: { labels: ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'W7', 'W8'], values: [4.3, 4.4, 4.4, 4.5, 4.6, 4.5, 4.7, 4.8] },
  categories: { labels: ['Order Status', 'Returns', 'Shipping', 'Product', 'Billing'], values: [34, 22, 18, 15, 11] },
};
