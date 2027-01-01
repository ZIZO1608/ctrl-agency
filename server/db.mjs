/* One SQLite file in DATA_DIR. Money is whole cents. The schema only ever moves forward through MIGRATIONS. */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { iso, token } from "./util.mjs";

export const MIGRATIONS = [`
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE counters (name TEXT PRIMARY KEY, last INTEGER NOT NULL) STRICT;
CREATE TABLE users (
  id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name_ar TEXT NOT NULL, name_en TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('admin','manager','employee')),
  jobs TEXT NOT NULL DEFAULT '[]', pass TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 0, lang TEXT NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar','en')),
  active INTEGER NOT NULL DEFAULT 1, salary INTEGER NOT NULL DEFAULT 0, rate_post INTEGER NOT NULL DEFAULT 0, rate_reel INTEGER NOT NULL DEFAULT 0, rate_shoot INTEGER NOT NULL DEFAULT 0,
  phone TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL) STRICT;
CREATE TABLE sessions (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL, created_at TEXT NOT NULL) STRICT;
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE push_subs (endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TEXT NOT NULL) STRICT;
CREATE INDEX push_user ON push_subs(user_id);
CREATE TABLE notifications (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL, body TEXT NOT NULL, url TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL) STRICT;
CREATE INDEX notif_user ON notifications(user_id, id);
CREATE TABLE sent_reminders (key TEXT PRIMARY KEY, at TEXT NOT NULL) STRICT;
CREATE TABLE activity (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), who TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, detail TEXT NOT NULL DEFAULT '', at TEXT NOT NULL) STRICT;
CREATE INDEX activity_entity ON activity(entity, entity_id);
CREATE TABLE errors (id INTEGER PRIMARY KEY, source TEXT NOT NULL, message TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', at TEXT NOT NULL) STRICT;

CREATE TABLE packages (id INTEGER PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL, posts INTEGER NOT NULL DEFAULT 0, reels INTEGER NOT NULL DEFAULT 0, stories INTEGER NOT NULL DEFAULT 0, shoots INTEGER NOT NULL DEFAULT 0, details TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1) STRICT;
CREATE TABLE services (id INTEGER PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT NOT NULL, price INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1) STRICT;
CREATE TABLE print_items (id INTEGER PRIMARY KEY, name TEXT NOT NULL, unit TEXT NOT NULL, cost INTEGER NOT NULL, design INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1) STRICT;

CREATE TABLE clients (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', instagram TEXT NOT NULL DEFAULT '',
  package_id INTEGER REFERENCES packages(id), fee INTEGER NOT NULL DEFAULT 0, posts INTEGER NOT NULL DEFAULT 0, reels INTEGER NOT NULL DEFAULT 0, stories INTEGER NOT NULL DEFAULT 0, shoots INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, lang TEXT NOT NULL DEFAULT 'ar' CHECK (lang IN ('ar','en')), portal TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL) STRICT;
CREATE TABLE folders (id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), name TEXT NOT NULL, created_at TEXT NOT NULL) STRICT;
CREATE INDEX folders_client ON folders(client_id);
CREATE TABLE refs (id INTEGER PRIMARY KEY, folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE, url TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', user_id INTEGER REFERENCES users(id), created_at TEXT NOT NULL) STRICT;
CREATE INDEX refs_folder ON refs(folder_id);

CREATE TABLE shoots (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), title TEXT NOT NULL, date TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, leave_at TEXT, place TEXT NOT NULL DEFAULT '', map TEXT NOT NULL DEFAULT '',
  shots TEXT NOT NULL DEFAULT '', reels INTEGER NOT NULL DEFAULT 0, editor_id INTEGER REFERENCES users(id), status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','done','cancelled')), created_at TEXT NOT NULL, CHECK (end > start)) STRICT;
CREATE INDEX shoots_date ON shoots(date);
CREATE TABLE shoot_crew (shoot_id INTEGER NOT NULL REFERENCES shoots(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY (shoot_id, user_id)) STRICT;

CREATE TABLE proposals (
  id INTEGER PRIMARY KEY, number TEXT UNIQUE, client_id INTEGER REFERENCES clients(id), to_name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'ar', need TEXT NOT NULL DEFAULT '', idea TEXT NOT NULL DEFAULT '', work TEXT NOT NULL DEFAULT '',
  discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0), total INTEGER NOT NULL DEFAULT 0, valid_until TEXT NOT NULL, monthly INTEGER NOT NULL DEFAULT 0, package_id INTEGER REFERENCES packages(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','accepted','rejected')), client_ok_at TEXT, invoice_id INTEGER REFERENCES invoices(id), token TEXT NOT NULL UNIQUE, user_id INTEGER REFERENCES users(id), created_at TEXT NOT NULL) STRICT;
CREATE TABLE proposal_lines (id INTEGER PRIMARY KEY, proposal_id INTEGER NOT NULL REFERENCES proposals(id) ON DELETE CASCADE, pos INTEGER NOT NULL, descr TEXT NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0), price INTEGER NOT NULL CHECK (price >= 0), kind TEXT NOT NULL DEFAULT 'other') STRICT;
CREATE INDEX pl_prop ON proposal_lines(proposal_id);

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('post','reel','story','design','print','other')), client_id INTEGER REFERENCES clients(id), assignee_id INTEGER NOT NULL REFERENCES users(id),
  stage INTEGER NOT NULL DEFAULT 0 CHECK (stage BETWEEN 0 AND 4), due TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', caption TEXT NOT NULL DEFAULT '', ref_url TEXT NOT NULL DEFAULT '', work_url TEXT NOT NULL DEFAULT '',
  revisions INTEGER NOT NULL DEFAULT 0, client_changes INTEGER NOT NULL DEFAULT 0, shoot_id INTEGER REFERENCES shoots(id), in_package INTEGER NOT NULL DEFAULT 1, approved_via TEXT, done_at TEXT, deleted INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL) STRICT;
CREATE INDEX tasks_client ON tasks(client_id); CREATE INDEX tasks_assignee ON tasks(assignee_id, stage); CREATE INDEX tasks_due ON tasks(due);
CREATE TABLE comments (id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id), who TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL) STRICT;
CREATE INDEX comments_task ON comments(task_id);
CREATE TABLE files (id INTEGER PRIMARY KEY, task_id INTEGER REFERENCES tasks(id) ON DELETE CASCADE, message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, path TEXT NOT NULL UNIQUE, user_id INTEGER REFERENCES users(id), at TEXT NOT NULL) STRICT;
CREATE INDEX files_task ON files(task_id); CREATE INDEX files_msg ON files(message_id);
CREATE TABLE plan_items (id INTEGER PRIMARY KEY, month TEXT NOT NULL, client_id INTEGER NOT NULL REFERENCES clients(id), kind TEXT NOT NULL CHECK (kind IN ('post','reel')), title TEXT NOT NULL, idea TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, assignee_id INTEGER REFERENCES users(id), task_id INTEGER REFERENCES tasks(id), created_at TEXT NOT NULL) STRICT;
CREATE INDEX plan_month ON plan_items(month);
CREATE TABLE ratings (id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), month TEXT NOT NULL, scores TEXT NOT NULL, comment TEXT NOT NULL DEFAULT '', at TEXT NOT NULL, UNIQUE (client_id, month)) STRICT;

CREATE TABLE invoices (
  id INTEGER PRIMARY KEY, number TEXT UNIQUE, client_id INTEGER NOT NULL REFERENCES clients(id), status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','void')), month TEXT,
  discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0), total INTEGER NOT NULL DEFAULT 0 CHECK (total >= 0), due TEXT NOT NULL, notes TEXT NOT NULL DEFAULT '', issued_on TEXT, void_reason TEXT, token TEXT NOT NULL UNIQUE, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
  CHECK ((status = 'draft') = (number IS NULL))) STRICT;
CREATE INDEX inv_client ON invoices(client_id);
CREATE UNIQUE INDEX inv_month ON invoices(client_id, month) WHERE month IS NOT NULL AND status <> 'void';
CREATE TABLE invoice_lines (id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE, pos INTEGER NOT NULL, descr TEXT NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0), price INTEGER NOT NULL CHECK (price >= 0)) STRICT;
CREATE INDEX il_inv ON invoice_lines(invoice_id);
CREATE TABLE payments (
  id INTEGER PRIMARY KEY, number TEXT NOT NULL UNIQUE, client_id INTEGER NOT NULL REFERENCES clients(id), usd INTEGER NOT NULL CHECK (usd > 0), currency TEXT NOT NULL CHECK (currency IN ('USD','SYP')), amount INTEGER NOT NULL CHECK (amount > 0), rate REAL NOT NULL CHECK (rate > 0),
  holder_id INTEGER NOT NULL REFERENCES users(id), date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', void INTEGER NOT NULL DEFAULT 0, void_reason TEXT, token TEXT NOT NULL UNIQUE, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL) STRICT;
CREATE INDEX pay_client ON payments(client_id);
CREATE TABLE allocations (id INTEGER PRIMARY KEY, payment_id INTEGER NOT NULL REFERENCES payments(id), invoice_id INTEGER NOT NULL REFERENCES invoices(id), usd INTEGER NOT NULL CHECK (usd > 0)) STRICT;
CREATE INDEX al_pay ON allocations(payment_id); CREATE INDEX al_inv ON allocations(invoice_id);
CREATE TABLE expenses (
  id INTEGER PRIMARY KEY, date TEXT NOT NULL, category TEXT NOT NULL CHECK (category IN ('transport','subscriptions','equipment','print','rent','ads','salary','other','draw')), usd INTEGER NOT NULL CHECK (usd > 0), currency TEXT NOT NULL CHECK (currency IN ('USD','SYP')), amount INTEGER NOT NULL CHECK (amount > 0), rate REAL NOT NULL CHECK (rate > 0),
  client_id INTEGER REFERENCES clients(id), payee_id INTEGER REFERENCES users(id), holder_id INTEGER NOT NULL REFERENCES users(id), note TEXT NOT NULL DEFAULT '', void INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL) STRICT;
CREATE INDEX exp_date ON expenses(date);
CREATE TABLE transfers (id INTEGER PRIMARY KEY, date TEXT NOT NULL, from_id INTEGER NOT NULL REFERENCES users(id), to_id INTEGER NOT NULL REFERENCES users(id), usd INTEGER NOT NULL CHECK (usd > 0), currency TEXT NOT NULL CHECK (currency IN ('USD','SYP')), amount INTEGER NOT NULL CHECK (amount > 0), rate REAL NOT NULL, note TEXT NOT NULL DEFAULT '', void INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL, CHECK (from_id <> to_id)) STRICT;

CREATE TABLE time_entries (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), task_id INTEGER NOT NULL REFERENCES tasks(id), start INTEGER NOT NULL, end INTEGER, day TEXT NOT NULL,
  asked INTEGER, seen INTEGER NOT NULL, auto INTEGER NOT NULL DEFAULT 0, void INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', CHECK (end IS NULL OR end >= start)) STRICT;
CREATE UNIQUE INDEX time_running ON time_entries(user_id) WHERE end IS NULL;   -- one running timer per person, kept by the database itself
CREATE INDEX time_task ON time_entries(task_id); CREATE INDEX time_day ON time_entries(day, user_id);
CREATE TABLE charges (
  id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), task_id INTEGER REFERENCES tasks(id), kind TEXT NOT NULL CHECK (kind IN ('extra','edit','other')), descr TEXT NOT NULL, usd INTEGER NOT NULL CHECK (usd >= 0),
  status TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','approved','dismissed')), invoice_id INTEGER REFERENCES invoices(id) ON DELETE SET NULL, created_at TEXT NOT NULL) STRICT;
CREATE INDEX charges_client ON charges(client_id, status);
CREATE TABLE report_notes (client_id INTEGER NOT NULL REFERENCES clients(id), month TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', followers INTEGER, reach INTEGER, engagement INTEGER, PRIMARY KEY (client_id, month)) STRICT;

CREATE TABLE channels (id INTEGER PRIMARY KEY, name TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL CHECK (kind IN ('news','team','direct')), closed INTEGER NOT NULL DEFAULT 0, pair TEXT UNIQUE, created_at TEXT NOT NULL) STRICT;
CREATE TABLE channel_members (channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY (channel_id, user_id)) STRICT;
CREATE TABLE messages (id INTEGER PRIMARY KEY, channel_id INTEGER NOT NULL REFERENCES channels(id), user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL DEFAULT '', reply_id INTEGER REFERENCES messages(id), task_id INTEGER REFERENCES tasks(id), pinned INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL) STRICT;
CREATE INDEX messages_channel ON messages(channel_id, id);
CREATE TABLE reactions (message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), emoji TEXT NOT NULL, PRIMARY KEY (message_id, user_id, emoji)) STRICT;
CREATE TABLE channel_reads (channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), last_id INTEGER NOT NULL, muted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (channel_id, user_id)) STRICT;

CREATE TABLE shoutouts (id INTEGER PRIMARY KEY, from_id INTEGER NOT NULL REFERENCES users(id), to_id INTEGER NOT NULL REFERENCES users(id), icon TEXT NOT NULL, body TEXT NOT NULL, day TEXT NOT NULL, at TEXT NOT NULL, CHECK (from_id <> to_id)) STRICT;
CREATE INDEX shout_day ON shoutouts(day);
CREATE TABLE awards (month TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), note TEXT NOT NULL DEFAULT '', by_id INTEGER REFERENCES users(id), at TEXT NOT NULL) STRICT;

CREATE TABLE leads (
  id INTEGER PRIMARY KEY, place TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', website TEXT NOT NULL DEFAULT '', social TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', map TEXT NOT NULL DEFAULT '',
  site TEXT NOT NULL DEFAULT '', score INTEGER, why TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'ar', subject TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '', offer TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','replied','meeting','proposal','won','lost','skipped')), via TEXT, contacted_at TEXT, follow_on TEXT, client_id INTEGER REFERENCES clients(id), created_at TEXT NOT NULL) STRICT;
CREATE INDEX leads_status ON leads(status);
CREATE TABLE lead_searches (id INTEGER PRIMARY KEY, what TEXT NOT NULL, place TEXT NOT NULL, found INTEGER NOT NULL, added INTEGER NOT NULL, date TEXT NOT NULL) STRICT;
`,
`ALTER TABLE push_subs ADD COLUMN session TEXT;
ALTER TABLE tasks ADD COLUMN first_done TEXT;          -- pay, points and monthly counts use the first time it was finished
UPDATE tasks SET first_done=COALESCE(done_at, (SELECT date(MIN(a.at),'+3 hours') FROM activity a WHERE a.entity='task' AND a.entity_id=tasks.id AND ((a.action='move' AND a.detail LIKE '%> 4') OR a.action='approve')));
ALTER TABLE invoice_lines ADD COLUMN charge_id INTEGER REFERENCES charges(id);
CREATE INDEX il_charge ON invoice_lines(charge_id);
UPDATE invoice_lines SET charge_id=m.cid FROM (SELECT l.id lid, c.id cid FROM
  (SELECT id, invoice_id, descr, price, ROW_NUMBER() OVER (PARTITION BY invoice_id, descr, price ORDER BY pos) n FROM invoice_lines WHERE qty=1) l JOIN
  (SELECT id, invoice_id, descr, usd, ROW_NUMBER() OVER (PARTITION BY invoice_id, descr, usd ORDER BY id) n FROM charges WHERE invoice_id IS NOT NULL) c
  ON c.invoice_id=l.invoice_id AND c.descr=l.descr AND c.usd=l.price AND c.n=l.n) m WHERE m.lid=invoice_lines.id;
CREATE TABLE pay_rates (user_id INTEGER NOT NULL REFERENCES users(id), month TEXT NOT NULL, salary INTEGER NOT NULL, rate_post INTEGER NOT NULL, rate_reel INTEGER NOT NULL, rate_shoot INTEGER NOT NULL, PRIMARY KEY (user_id, month)) STRICT;   -- valid from that month on
INSERT INTO pay_rates SELECT id, substr(created_at,1,7), salary, rate_post, rate_reel, rate_shoot FROM users;
INSERT OR REPLACE INTO pay_rates SELECT id, strftime('%Y-%m', COALESCE((SELECT MAX(a.at) FROM activity a WHERE a.entity='user' AND a.action='edit' AND a.entity_id=users.id), created_at), 'start of month', '+1 month'), 0, rate_post, rate_reel, rate_shoot FROM users WHERE active=0;
CREATE TABLE requests (key TEXT PRIMARY KEY, sent TEXT NOT NULL, answer TEXT NOT NULL, at TEXT NOT NULL) STRICT;       -- the same form sent twice is saved once
`,
`ALTER TABLE tasks ADD COLUMN done_by INTEGER REFERENCES users(id);      -- whoever finished it is the one paid, also when it is given to someone else later
UPDATE tasks SET done_by=assignee_id WHERE first_done IS NOT NULL;
`,
`CREATE TABLE form_answers (id INTEGER PRIMARY KEY, who TEXT NOT NULL, answers TEXT NOT NULL, at TEXT NOT NULL) STRICT;
`,
// accounts: invitation links, two-step codes, signed-in devices and the sign-in history
`ALTER TABLE users ADD COLUMN joined_at TEXT;                 -- empty until the person has chosen a password of their own
ALTER TABLE users ADD COLUMN totp TEXT;                      -- the key shared with the phone app, when two-step is on
ALTER TABLE users ADD COLUMN totp_step INTEGER NOT NULL DEFAULT 0;
UPDATE users SET joined_at=created_at WHERE must_change=0;
ALTER TABLE sessions ADD COLUMN device TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN ip TEXT NOT NULL DEFAULT '';
ALTER TABLE sessions ADD COLUMN seen TEXT;
ALTER TABLE sessions ADD COLUMN keep INTEGER NOT NULL DEFAULT 1;
UPDATE sessions SET seen=created_at;
CREATE TABLE links (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('join','reset')), expires INTEGER NOT NULL, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL) STRICT;
CREATE TABLE backup_codes (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, hash TEXT NOT NULL, PRIMARY KEY (user_id, hash)) STRICT;
CREATE TABLE logins (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, ok INTEGER NOT NULL, how TEXT NOT NULL, device TEXT NOT NULL, ip TEXT NOT NULL, dev TEXT NOT NULL, at TEXT NOT NULL) STRICT;
CREATE INDEX logins_user ON logins(user_id, ok, dev);
`,
// notes (private, for chosen people, or for the team) and a page for each person
`CREATE TABLE notes (id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', tag TEXT NOT NULL DEFAULT '', color INTEGER, day TEXT, share TEXT NOT NULL DEFAULT 'me' CHECK (share IN ('me','some','team')), can_edit INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by INTEGER REFERENCES users(id), body_at TEXT NOT NULL, body_by INTEGER REFERENCES users(id)) STRICT;
CREATE INDEX notes_owner ON notes(owner_id); CREATE INDEX notes_share ON notes(share); CREATE INDEX notes_day ON notes(day);
CREATE TABLE note_people (note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), PRIMARY KEY (note_id, user_id)) STRICT;
CREATE TABLE note_marks (note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), pinned INTEGER NOT NULL DEFAULT 0, seen TEXT NOT NULL DEFAULT '', PRIMARY KEY (note_id, user_id)) STRICT;
CREATE TABLE note_items (id INTEGER PRIMARY KEY, note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE, text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, done_by INTEGER REFERENCES users(id)) STRICT;
CREATE INDEX note_items_note ON note_items(note_id);
CREATE TABLE note_comments (id INTEGER PRIMARY KEY, note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id), body TEXT NOT NULL, at TEXT NOT NULL) STRICT;
CREATE INDEX note_comments_note ON note_comments(note_id);
CREATE TABLE note_versions (id INTEGER PRIMARY KEY, note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE, body TEXT NOT NULL, by_id INTEGER REFERENCES users(id), at TEXT NOT NULL) STRICT;
CREATE INDEX note_versions_note ON note_versions(note_id);
CREATE TABLE profiles (user_id INTEGER PRIMARY KEY REFERENCES users(id), about TEXT NOT NULL DEFAULT '', skills TEXT NOT NULL DEFAULT '[]', links TEXT NOT NULL DEFAULT '[]', show_phone INTEGER NOT NULL DEFAULT 0, photo TEXT, photo_v INTEGER NOT NULL DEFAULT 0) STRICT;
ALTER TABLE files ADD COLUMN note_id INTEGER REFERENCES notes(id) ON DELETE CASCADE;
ALTER TABLE files ADD COLUMN profile_id INTEGER REFERENCES users(id);
ALTER TABLE tasks ADD COLUMN client_sent_at TEXT;
ALTER TABLE proposal_lines ADD COLUMN once INTEGER NOT NULL DEFAULT 0;
ALTER TABLE expenses ADD COLUMN for_month TEXT;
CREATE INDEX files_note ON files(note_id); CREATE INDEX files_profile ON files(profile_id);
`,
// client calendars: the month plan holds more kinds, what the client sees, and their answer. Ratings say more. Task checklists, contract dates
`CREATE TABLE plan_new (id INTEGER PRIMARY KEY, month TEXT NOT NULL, client_id INTEGER NOT NULL REFERENCES clients(id), kind TEXT NOT NULL CHECK (kind IN ('post','reel','story','design','ad','event','meeting','other')), title TEXT NOT NULL, idea TEXT NOT NULL DEFAULT '', caption TEXT NOT NULL DEFAULT '', ref_url TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, time TEXT,
  assignee_id INTEGER REFERENCES users(id), task_id INTEGER REFERENCES tasks(id), made INTEGER NOT NULL DEFAULT 0, state TEXT CHECK (state IN ('ok','change')), client_note TEXT NOT NULL DEFAULT '', published_at TEXT, post_url TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL) STRICT;
INSERT INTO plan_new(id,month,client_id,kind,title,idea,date,assignee_id,task_id,made,created_at) SELECT id,month,client_id,kind,title,idea,date,assignee_id,task_id,1,created_at FROM plan_items;
DROP TABLE plan_items; ALTER TABLE plan_new RENAME TO plan_items;
CREATE INDEX plan_month ON plan_items(month); CREATE INDEX plan_client ON plan_items(client_id, month); CREATE INDEX plan_task ON plan_items(task_id);
CREATE TABLE client_months (client_id INTEGER NOT NULL REFERENCES clients(id), month TEXT NOT NULL, shared_at TEXT, seen_at TEXT, note TEXT NOT NULL DEFAULT '', PRIMARY KEY (client_id, month)) STRICT;
CREATE TABLE rating_asks (client_id INTEGER NOT NULL REFERENCES clients(id), month TEXT NOT NULL, at TEXT NOT NULL, by_id INTEGER REFERENCES users(id), opened_at TEXT, PRIMARY KEY (client_id, month)) STRICT;
ALTER TABLE ratings ADD COLUMN name TEXT NOT NULL DEFAULT ''; ALTER TABLE ratings ADD COLUMN picks TEXT NOT NULL DEFAULT '[]'; ALTER TABLE ratings ADD COLUMN wishes TEXT NOT NULL DEFAULT '[]'; ALTER TABLE ratings ADD COLUMN wish_note TEXT NOT NULL DEFAULT '';
CREATE TABLE task_items (id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, done_by INTEGER REFERENCES users(id)) STRICT;
CREATE INDEX task_items_task ON task_items(task_id);
ALTER TABLE clients ADD COLUMN starts TEXT; ALTER TABLE clients ADD COLUMN ends TEXT;
`,
// task templates, counting the cash, and a private link to each client's account statement
`CREATE TABLE templates (id INTEGER PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', steps TEXT NOT NULL DEFAULT '', days INTEGER NOT NULL DEFAULT 3, assignee_id INTEGER REFERENCES users(id)) STRICT;
INSERT INTO templates(name,kind,title,days,steps) VALUES
('ريل كامل','reel','ريل',3,'كتابة الفكرة وأول ثانيتين' || char(10) || 'اختيار الموسيقى' || char(10) || 'المونتاج' || char(10) || 'إضافة النصوص على الفيديو' || char(10) || 'تصميم الغلاف' || char(10) || 'كتابة نص المنشور'),
('بوست','post','بوست',2,'كتابة العنوان' || char(10) || 'التصميم' || char(10) || 'مراجعة الأسماء والأرقام' || char(10) || 'كتابة نص المنشور'),
('تحضير جلسة تصوير','other','تحضير جلسة التصوير',1,'تأكيد الموعد مع الزبون' || char(10) || 'تجهيز قائمة اللقطات' || char(10) || 'شحن البطاريات' || char(10) || 'تفريغ كروت الذاكرة' || char(10) || 'تجهيز الإضاءة والمايك'),
('مطبوعات','print','مطبوعات',4,'أخذ القياس والكمية من الزبون' || char(10) || 'التصميم' || char(10) || 'موافقة الزبون على التصميم' || char(10) || 'الإرسال إلى المطبعة' || char(10) || 'الاستلام والتأكد من الجودة');
CREATE TABLE cash_checks (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), date TEXT NOT NULL, usd_was INTEGER NOT NULL, usd_now INTEGER NOT NULL, syp_was INTEGER NOT NULL, syp_now INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', void INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL) STRICT;
CREATE INDEX cash_checks_user ON cash_checks(user_id, date);
ALTER TABLE clients ADD COLUMN money_token TEXT;
UPDATE clients SET money_token=lower(hex(randomblob(18)));
CREATE UNIQUE INDEX clients_money ON clients(money_token);
`,
// photo sessions: photographers from outside the team, a price for each person on a session, and payments for sessions
`CREATE TABLE outsiders (id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', rate INTEGER NOT NULL DEFAULT 0 CHECK (rate >= 0), active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL) STRICT;
CREATE TABLE shoot_out (shoot_id INTEGER NOT NULL REFERENCES shoots(id) ON DELETE CASCADE, out_id INTEGER NOT NULL REFERENCES outsiders(id), fee INTEGER NOT NULL CHECK (fee >= 0), PRIMARY KEY (shoot_id, out_id)) STRICT;
CREATE INDEX shoot_out_person ON shoot_out(out_id); CREATE INDEX shoot_crew_person ON shoot_crew(user_id);
ALTER TABLE shoot_crew ADD COLUMN fee INTEGER CHECK (fee IS NULL OR fee >= 0);   -- empty = the person's usual price that month
ALTER TABLE expenses ADD COLUMN out_id INTEGER REFERENCES outsiders(id);
ALTER TABLE expenses ADD COLUMN sessions INTEGER NOT NULL DEFAULT 0;
`, `
ALTER TABLE tasks ADD COLUMN hold TEXT CHECK (hold IS NULL OR hold <> '');   -- why it waits. A task on hold is never late
ALTER TABLE tasks ADD COLUMN hold_on TEXT;
ALTER TABLE shoot_crew ADD COLUMN coming TEXT CHECK (coming IS NULL OR coming IN ('yes','no'));
ALTER TABLE expenses ADD COLUMN got TEXT CHECK (got IS NULL OR got IN ('yes','no'));   -- what the photographer said about the money
CREATE TABLE rounds (user_id INTEGER NOT NULL REFERENCES users(id), date TEXT NOT NULL, key TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (user_id, date, key)) STRICT;
CREATE TABLE repeats (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, currency TEXT NOT NULL CHECK (currency IN ('USD','SYP')), amount INTEGER NOT NULL CHECK (amount > 0), day INTEGER NOT NULL CHECK (day BETWEEN 1 AND 28), active INTEGER NOT NULL DEFAULT 1, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL) STRICT;
CREATE TABLE repeat_marks (repeat_id INTEGER NOT NULL REFERENCES repeats(id), month TEXT NOT NULL, expense_id INTEGER REFERENCES expenses(id), PRIMARY KEY (repeat_id, month)) STRICT;   -- no expense = skipped that month
CREATE INDEX repeat_marks_expense ON repeat_marks(expense_id);
`,
// where the money is: in the hand, or in that person's Sham Cash. A person can also move their own money between the two
`ALTER TABLE payments ADD COLUMN via TEXT NOT NULL DEFAULT 'cash' CHECK (via IN ('cash','sham'));
ALTER TABLE expenses ADD COLUMN via TEXT NOT NULL DEFAULT 'cash' CHECK (via IN ('cash','sham'));
ALTER TABLE cash_checks ADD COLUMN via TEXT NOT NULL DEFAULT 'cash' CHECK (via IN ('cash','sham'));
CREATE TABLE transfers_new (id INTEGER PRIMARY KEY, date TEXT NOT NULL, from_id INTEGER NOT NULL REFERENCES users(id), to_id INTEGER NOT NULL REFERENCES users(id), usd INTEGER NOT NULL CHECK (usd > 0), currency TEXT NOT NULL CHECK (currency IN ('USD','SYP')), amount INTEGER NOT NULL CHECK (amount > 0), rate REAL NOT NULL, note TEXT NOT NULL DEFAULT '', void INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL,
  via TEXT NOT NULL DEFAULT 'cash' CHECK (via IN ('cash','sham')), via_to TEXT NOT NULL DEFAULT 'cash' CHECK (via_to IN ('cash','sham')), CHECK (from_id <> to_id OR via <> via_to)) STRICT;
INSERT INTO transfers_new(id,date,from_id,to_id,usd,currency,amount,rate,note,void,created_by,created_at) SELECT id,date,from_id,to_id,usd,currency,amount,rate,note,void,created_by,created_at FROM transfers;
DROP TABLE transfers; ALTER TABLE transfers_new RENAME TO transfers;
`,
// time for work that is not a task, pauses, time typed by hand, and how long a task should take
`ALTER TABLE tasks ADD COLUMN plan_min INTEGER CHECK (plan_min IS NULL OR plan_min > 0);
ALTER TABLE tasks ADD COLUMN plan_told INTEGER NOT NULL DEFAULT 0;
ALTER TABLE clients ADD COLUMN hours_month REAL CHECK (hours_month IS NULL OR hours_month > 0);   -- empty = the fee divided by what one hour costs
CREATE TABLE time_new (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), task_id INTEGER REFERENCES tasks(id), what TEXT, client_id INTEGER REFERENCES clients(id), start INTEGER NOT NULL, end INTEGER, day TEXT NOT NULL,
  asked INTEGER, seen INTEGER NOT NULL, auto INTEGER NOT NULL DEFAULT 0, paused INTEGER NOT NULL DEFAULT 0, hand INTEGER NOT NULL DEFAULT 0, void INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', CHECK (end IS NULL OR end >= start), CHECK ((task_id IS NULL) <> (what IS NULL))) STRICT;
INSERT INTO time_new(id,user_id,task_id,start,end,day,asked,seen,auto,void,note) SELECT id,user_id,task_id,start,end,day,asked,seen,auto,void,note FROM time_entries;
DROP TABLE time_entries; ALTER TABLE time_new RENAME TO time_entries;
CREATE UNIQUE INDEX time_running ON time_entries(user_id) WHERE end IS NULL;
CREATE INDEX time_task ON time_entries(task_id); CREATE INDEX time_day ON time_entries(day, user_id);
`,
  /* 13: requests from the public form, contracts signed on the phone, and following up on what got no answer */
  `
CREATE TABLE asks (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, contact TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL, instagram TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'ar', answers TEXT NOT NULL, src TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','offer','client','no')), client_id INTEGER REFERENCES clients(id), meet_on TEXT, later TEXT, at TEXT NOT NULL) STRICT;
CREATE INDEX asks_status ON asks(status);
CREATE INDEX asks_client ON asks(client_id);
CREATE TABLE contracts (
  id INTEGER PRIMARY KEY, number TEXT UNIQUE, client_id INTEGER REFERENCES clients(id), proposal_id INTEGER REFERENCES proposals(id), to_name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT 'ar',
  work TEXT NOT NULL, price TEXT NOT NULL, starts TEXT NOT NULL, ends TEXT, terms TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','signed','void')), token TEXT NOT NULL UNIQUE, user_id INTEGER REFERENCES users(id),
  our_name TEXT NOT NULL DEFAULT '', our_sign TEXT NOT NULL DEFAULT '', sent_at TEXT, seen_at TEXT, nudged_at TEXT, nudges INTEGER NOT NULL DEFAULT 0, later TEXT,
  sign_name TEXT NOT NULL DEFAULT '', sign_role TEXT NOT NULL DEFAULT '', sign TEXT NOT NULL DEFAULT '', signed_at TEXT, sign_from TEXT NOT NULL DEFAULT '', code TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL) STRICT;
CREATE INDEX contracts_client ON contracts(client_id);
CREATE INDEX contracts_prop ON contracts(proposal_id);
ALTER TABLE proposals ADD COLUMN ask_id INTEGER REFERENCES asks(id);
ALTER TABLE proposals ADD COLUMN sent_at TEXT;
ALTER TABLE proposals ADD COLUMN seen_at TEXT;
ALTER TABLE proposals ADD COLUMN nudged_at TEXT;
ALTER TABLE proposals ADD COLUMN nudges INTEGER NOT NULL DEFAULT 0;
ALTER TABLE proposals ADD COLUMN later TEXT;
UPDATE proposals SET sent_at=created_at WHERE status<>'draft';
ALTER TABLE users ADD COLUMN sign TEXT NOT NULL DEFAULT '';
`,
  /* 14: the call sheet, the shots and pictures the client approves, and versions of a file */
  `
ALTER TABLE shoots ADD COLUMN contact TEXT NOT NULL DEFAULT '';
ALTER TABLE shoots ADD COLUMN contact_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE shoots ADD COLUMN crew_note TEXT NOT NULL DEFAULT '';
ALTER TABLE shoots ADD COLUMN board TEXT NOT NULL DEFAULT '' CHECK (board IN ('','sent','ok','change','again'));   -- again = changed after the client said yes
ALTER TABLE shoots ADD COLUMN board_at TEXT;
ALTER TABLE shoots ADD COLUMN board_seen TEXT;
ALTER TABLE shoots ADD COLUMN board_note TEXT NOT NULL DEFAULT '';
ALTER TABLE shoot_crew ADD COLUMN arrive TEXT;   -- empty = when the shoot starts
ALTER TABLE shoot_crew ADD COLUMN seen_at TEXT;
ALTER TABLE shoot_out ADD COLUMN arrive TEXT;
ALTER TABLE shoot_out ADD COLUMN seen_at TEXT;
ALTER TABLE shoot_out ADD COLUMN coming TEXT;
ALTER TABLE shoot_out ADD COLUMN token TEXT;
CREATE UNIQUE INDEX shoot_out_token ON shoot_out(token);
CREATE TABLE shoot_shots (shoot_id INTEGER NOT NULL REFERENCES shoots(id) ON DELETE CASCADE, text TEXT NOT NULL, user_id INTEGER REFERENCES users(id), at TEXT NOT NULL, PRIMARY KEY (shoot_id, text)) STRICT;
CREATE TABLE shoot_links (id INTEGER PRIMARY KEY, shoot_id INTEGER NOT NULL REFERENCES shoots(id) ON DELETE CASCADE, url TEXT NOT NULL, title TEXT NOT NULL DEFAULT '') STRICT;
CREATE INDEX shoot_links_shoot ON shoot_links(shoot_id);
ALTER TABLE files ADD COLUMN shoot_id INTEGER REFERENCES shoots(id) ON DELETE CASCADE;
ALTER TABLE files ADD COLUMN first_id INTEGER;                     -- the first version of this file; empty on the first one
ALTER TABLE files ADD COLUMN ver INTEGER NOT NULL DEFAULT 1;
ALTER TABLE files ADD COLUMN old INTEGER NOT NULL DEFAULT 0;       -- 1 = another version is the one in use
CREATE INDEX files_shoot ON files(shoot_id);
`, `
CREATE TABLE roles (id INTEGER PRIMARY KEY, name_ar TEXT NOT NULL, name_en TEXT NOT NULL, can TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL) STRICT;
ALTER TABLE users ADD COLUMN role_id INTEGER REFERENCES roles(id);   -- only with level 'employee'; empty = the ready-made role of the level
ALTER TABLE users ADD COLUMN extra TEXT NOT NULL DEFAULT '{}';       -- switches changed for this person alone: {"money":1,"team":0}
ALTER TABLE users ADD COLUMN pass_by INTEGER;                          -- who typed the temporary password (only means something with must_change)
INSERT INTO roles(name_ar,name_en,can,created_at) VALUES
  ('منسّق','Coordinator','["tasks","plan","shoots","clients","team"]',strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('محاسب','Accountant','["clients","prices","money"]',strftime('%Y-%m-%dT%H:%M:%fZ','now'));
`,
`
-- notes at a second of a video. No user means the client wrote it
CREATE TABLE marks (id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, file_id INTEGER REFERENCES files(id) ON DELETE CASCADE, at INTEGER NOT NULL, note TEXT NOT NULL, user_id INTEGER REFERENCES users(id), done INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL) STRICT;
CREATE INDEX mark_task ON marks(task_id);
`
];

export const DEFAULTS = {
  agency_ar: "كنترول", agency_en: "CTRL", phone: "", email: "", address: "حلب، سوريا", instagram: "",
  hour_rate: 500, fixed_month: 0, reels_month: 30, margin: 50, shoot_cost: 0, reels_shoot: 2, syp_rate: 0, rounds: 2, valid_days: 14, due_days: 7,
  morning: "08:30", before: 30, after: 30, off_days: [5], day_hours: 6, check_every: 90, check_wait: 10, edit_pct: 25, levels: { simple: { shoot: 1, edit: 1.5 }, medium: { shoot: 1.5, edit: 2.5 }, complex: { shoot: 4, edit: 7 } }, work_examples: "", auto_plan: 1, evening: "20:00", start_open: 1, follow_days: 3, terms_ar: "", terms_en: ""
};

export function openDb(dir){
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, "ctrl.db"));
  db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA synchronous=NORMAL;");
  const cache = new Map();
  const q = (sql) => { let s = cache.get(sql); if (!s) { s = db.prepare(sql); cache.set(sql, s); } return s; };
  const all = (sql, ...a) => q(sql).all(...a), one = (sql, ...a) => q(sql).get(...a), run = (sql, ...a) => q(sql).run(...a);
  let depth = 0;
  const tx = (fn) => {
    if (depth) return fn();                       // already inside a transaction: join it
    db.exec("BEGIN IMMEDIATE"); depth = 1;
    try { const r = fn(); if (r instanceof Promise) throw new Error("tx must be synchronous"); db.exec("COMMIT"); return r; }
    catch (e) { db.exec("ROLLBACK"); throw e; } finally { depth = 0; }
  };
  const insert = (t, row) => { const k = Object.keys(row); return Number(run(`INSERT INTO ${t} (${k.join(",")}) VALUES (${k.map(() => "?").join(",")})`, ...Object.values(row)).lastInsertRowid); };
  const update = (t, id, row) => { const k = Object.keys(row); if (k.length) run(`UPDATE ${t} SET ${k.map((x) => x + "=?").join(",")} WHERE id=?`, ...Object.values(row), id); };

  const v = Number(one("PRAGMA user_version").user_version);
  for (let i = v; i < MIGRATIONS.length; i++) tx(() => { db.exec(MIGRATIONS[i]); db.exec(`PRAGMA user_version=${i + 1}`); if (i === 0) seed(); });

  function seed(){
    insert("channels", { name: "إعلانات", kind: "news", created_at: iso() }); insert("channels", { name: "الفريق", kind: "team", created_at: iso() });
    // names only. The agency's real prices are typed or loaded in Settings and live in the database, never in the code
    for (const x of [["ريل", "Reel"], ["بوست", "Social media post"]]) insert("services", { name_ar: x[0], name_en: x[1], price: 0 });
  }
  const settings = () => { const o = structuredClone(DEFAULTS); for (const r of all("SELECT key,value FROM settings")) if (r.key in DEFAULTS) o[r.key] = JSON.parse(r.value); return o; };
  const setKv = (k, val) => run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", k, JSON.stringify(val));
  const getKv = (k) => { const r = one("SELECT value FROM settings WHERE key=?", k); return r ? JSON.parse(r.value) : null; };
  const log = (u, action, entity, id = null, detail = "") => insert("activity", { user_id: u ? u.id : null, who: u ? u.name_en : "client", action, entity, entity_id: id, detail: String(detail).slice(0, 500), at: iso() });
  const error = (source, e) => { try { insert("errors", { source: String(source).slice(0, 200), message: String((e && e.message) || e).slice(0, 500), detail: String((e && e.stack) || "").slice(0, 3000), at: iso() }); run("DELETE FROM errors WHERE id < (SELECT MAX(id) FROM errors) - 1000"); } catch (x) { console.error(x); } };
  const next = (name) => Number(one("INSERT INTO counters(name,last) VALUES(?,1) ON CONFLICT(name) DO UPDATE SET last=last+1 RETURNING last", name).last);
  const newClientToken = () => token(18);
  return { raw: db, dir, q, all, one, run, tx, insert, update, settings, setKv, getKv, log, error, next, newClientToken, close: () => { cache.clear(); db.close(); } };
}
