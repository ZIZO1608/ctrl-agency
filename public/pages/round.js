/* The morning round: late work, clients one by one, money, the team, then your own day. The next step of a client is one sentence from fixed rules. */
import { S, $, L, esc, can, get, post, icon, ib, btn, list, toast, A, P, go, refresh, today, day, fmt, clock, m$, usd, user, mark, face, faces, tmark, hue, frames, count, wa, KIND, CR } from "/lib.js";
const R = { c: 0, d: null };   // the steps come from the server: each person gets the parts they work on
const NAME = () => ({ late: L("المتأخر", "Late work"), clients: L("الزبائن", "Clients"), money: L("المال", "Money"), team: L("الفريق", "Team"), me: L("يومك أنت", "Your day") });
const q = (t) => `<bdi>${esc(t)}</bdi>`, days = (n) => count(n, "يوم", "يومين", "أيام", "يوماً", "day", "days"), tasksN = (n) => count(n, "مهمة", "مهمتان", "مهام", "مهمة", "task", "tasks");

/* one sentence for each thing a client may need */
const SAY = {
  shoot: (n) => L(`هل تم تصوير ${day(n.date)}؟ ما زال بلا جواب`, `Did ${n.date === today() ? "today's" : `the ${fmt(n.date, { day: "numeric", month: "short" })}`} shoot happen? Nobody has answered`),
  late: (n) => (n.n === 1 ? L(`${q(n.title)} متأخرة، أنهِها أو غيّر موعدها`, `${q(n.title)} is late: finish it or give it a new day`) : L(`${tasksN(n.n)} متأخرة، ابدأ بـ ${q(n.title)}`, `${tasksN(n.n)} are late, start with ${q(n.title)}`)),
  change: (n) => L("طلب تعديلاً على التقويم، راجعه وأجبه", "They asked for a change on the calendar: look at it and answer"),
  review: (n) => (n.n === 1 ? L(`${q(n.title)} بانتظار موافقتك`, `${q(n.title)} is waiting for your approval`) : L(`${count(n.n, "عمل", "عملان", "أعمال", "عملاً", "piece", "pieces")} بانتظار موافقتك، أولها ${q(n.title)}`, `${n.n} pieces are waiting for your approval, first ${q(n.title)}`)),
  owed: (n) => L(`عليه ${m$(n.usd)} متأخرة منذ ${days(n.days)}، ذكّره بها`, `Owes ${m$(n.usd)}, ${days(n.days)} late: send a reminder`),
  send: (n) => L(`${q(n.title)} جاهز، أرسل له الرابط ليوافق`, `${q(n.title)} is ready: send them the link to approve`),
  wait: (n) => L(`لم يجب على ${q(n.title)} منذ أيام، ذكّره`, `No answer about ${q(n.title)} for days: remind them`),
  extras: (n) => L(`${count(n.n, "عمل إضافي", "عملان إضافيان", "أعمال إضافية", "عملاً إضافياً", "extra", "extras")} بانتظار قرارك: يُحسب عليه أم لا؟`, `${count(n.n, "", "", "", "", "extra", "extras")} to decide: charge for it or not?`),
  ends: (n) => (n.left < 0 ? L("انتهى الاتفاق معه، جدّده أو أوقفه", "Their agreement ended: renew it or stop it") : n.left === 0 ? L("الاتفاق ينتهي اليوم، تحدث معه عن التجديد", "Their agreement ends today: talk about renewing") : L(`الاتفاق ينتهي بعد ${days(n.left)}، تحدث معه عن التجديد`, `Their agreement ends in ${days(n.left)}: talk about renewing`)),
  low: (n) => L(`آخر تقييم منه <bdi>${n.v.toFixed(1)}</bdi> من 5، اتصل به واسأله`, `Their last rating was ${n.v.toFixed(1)} of 5: call and ask why`),
  plan: (n) => L(`${count(n.n, "عمل", "عملان", "أعمال", "عملاً", "", "")} من الباقة بلا موعد هذا الشهر، وزّعها`, `${count(n.n, "", "", "", "", "piece", "pieces")} of the package ${n.n === 1 ? "has" : "have"} no day this month: plan ${n.n === 1 ? "it" : "them"}`),
  book: (n) => L(`بقي له ${count(n.n, "جلسة تصوير واحدة", "جلستا تصوير", "جلسات تصوير", "جلسة تصوير", "", "")} هذا الشهر، احجز موعداً`, `${count(n.n, "", "", "", "", "shoot", "shoots")} left in the package this month: book a day`),
  hold: (n) => L(`${q(n.title)} معلّقة: ${q(n.why)}`, `${q(n.title)} is on hold: ${q(n.why)}`)
};
const lk = (h, x, c = "") => `<a class="btn ${c}" href="${h}">${x}</a>`;
/* the button that does it */
const DO = {
  shoot: (n, c, p) => !can("shoots") ? "" : btn("shoot-done", n.id, L("نعم، تم", "Yes, it did"), p) + btn("shoot-move", n.id, L("تأجّل", "Postponed")), late: (n, c, p) => !n.open ? "" : lk(`#/task/${n.id}`, L("افتح المهمة", "Open the task"), p), review: (n, c, p) => !n.open ? "" : lk(`#/task/${n.id}`, L("راجع العمل", "Review it"), p), send: (n, c, p) => !n.open ? "" : lk(`#/task/${n.id}`, L("افتح وأرسل", "Open and send"), p), wait: (n, c, p) => !n.open ? "" : lk(`#/task/${n.id}`, L("افتح وذكّره", "Open and remind"), p), hold: (n, c, p) => !n.open ? "" : lk(`#/task/${n.id}`, L("افتح المهمة", "Open the task"), p),
  change: (n, c, p) => lk(`#/cal/${c.id}/${n.month}`, L("افتح التقويم", "Open the calendar"), p), plan: (n, c, p) => lk(`#/cal/${c.id}/${n.month}`, L("افتح التقويم", "Open the calendar"), p), extras: (n, c, p) => lk(`#/client/${c.id}`, L("قرّر الآن", "Decide now"), p), ends: (n, c, p) => lk(`#/client/${c.id}`, L("صفحة الزبون", "Client's page"), p), low: (n, c, p) => lk("#/ratings", L("افتح التقييم", "Open the rating"), p),
  owed: (n, c, p) => (c.phone ? `<a class="btn ${p}" target="_blank" rel="noopener" href="${esc(remind(c, n.usd))}">${L("تذكير واتساب", "Remind on WhatsApp")}</a>` : "") + btn("pay-new", c.id, L("دفع الآن", "They paid"), c.phone ? "" : p), book: (n, c, p) => btn("shoot-new", c.id, L("احجز تصويراً", "Book a shoot"), p)
};
const remind = (c, sum) => wa(c.phone, c.lang === "en" ? `Hello, a small reminder that ${usd(sum)} is still open on your account with us. Thank you.` : `مرحبا، تذكير لطيف: بقي على حسابكم معنا ${usd(sum)}. شكراً لكم.`);
/* the same sentence at the top of the client's own page */
export const nextStep = (c) => { const n = c.next && c.next[0]; return n ? `<div class="nxt mid2" data-tour="client-next">${CR}<div><span class="mute">${L("الخطوة التالية", "Next step")}</span><b class="nx1">${SAY[n.k](n)}</b>${c.next.length > 1 ? `<p>${L("وبعدها:", "After that:")} ${c.next.slice(1, 3).map((x) => SAY[x.k](x)).join(L("، ", ", "))}</p>` : ""}</div><div class="acts">${n.k === "extras" || n.k === "ends" ? "" : DO[n.k](n, c, "p")}</div></div>` : ""; };

const left = (d) => d.steps.filter((k) => !d.done.includes(k)), after = (k) => R.d.steps[R.d.steps.indexOf(k) + 1] || "end";
const card = (h, cd, at, inside = "", acts = "") => `<div class="shot lt ${h}" data-tour="round-card">${CR}<span class="cd">${cd}</span><p class="at">${at}</p>${inside}<div class="acts">${acts}</div></div>`;
const on = (k) => btn("rd-next", k, after(k) === "end" ? `${icon("check", "sm")} ${L("إنهاء الجولة", "Finish the round")}` : `${L("تم، التالي:", "Done, next:")} ${NAME()[after(k)]}`, "p");
const skip = (k) => `<p class="ltn">${btn("rd-skip", k, L("تخطّي هذه الخطوة", "Skip this step"))}</p>`;

const V = {
  late: (d) => (d.late ? card("rd0", L("أولاً، المتأخر", "First, what is late"), L(`${count(d.late, "شيء واحد", "شيئان", "أشياء", "شيئاً", "", "")} بانتظار قرارك`, `${count(d.late, "", "", "", "", "thing", "things")} to decide`), `<p>${L("تأتيك واحدة واحدة: تم، تأجيل، أو لم يعد مطلوباً.", "They come one at a time: done, later, or not needed.")}</p>`, lk("#/late", L("راجعها الآن", "Go through them"), "p")) + skip("late") : card("rd0", L("أولاً، المتأخر", "First, what is late"), L("لا شيء متأخر", "Nothing is late"), d.held ? `<p>${L("معلّقة:", "On hold:")} ${tasksN(d.held)}</p>` : "", on("late"))),
  clients(d) {
    const l = d.clients; if (!l.length) return card("rd0", L("الزبائن", "Clients"), L("لا يوجد زبائن بعد", "No clients yet"), "", on("clients"));
    let i = l.findIndex((c) => c.id === R.c); if (i < 0) i = Math.max(0, l.findIndex((c) => !c.seen)); const c = l[i], n = c.next[0], more = c.next.slice(1), use = [["posts", L("بوستات", "Posts")], ["reels", L("ريلز", "Reels")]].filter(([k]) => c.quota[k]); R.c = c.id; R.l = l;
    const facts = [c.shoot && `${L("التصوير القادم", "Next shoot")} ${day(c.shoot.date)} <bdi>${c.shoot.start}</bdi>`, c.post && `${L("النشر القادم", "Next post")} ${day(c.post.date)}`, c.balance > 0 && !c.next.some((x) => x.k === "owed") && `${L("عليه", "Owes")} ${m$(c.balance)}`].filter(Boolean);
    return `<div class="rdm" data-tour="round-marks">${ib("rd-go", l[(i + l.length - 1) % l.length].id, "chevron-left", L("السابق", "Previous"), "flp")}<b><bdi dir="ltr">${i + 1} / ${l.length}</bdi></b>${ib("rd-go", l[(i + 1) % l.length].id, "chevron-right", L("التالي", "Next"), "flp")}<span class="rdl">${l.map((x) => `<button type="button" data-a="rd-go" data-v="${x.id}" class="${x.seen ? "ok" : ""} ${x.next.length ? "todo" : ""}" ${x.id === c.id ? 'aria-current="true"' : ""} aria-label="${esc(x.name)}${x.seen ? L("، تم", ", done") : ""}" title="${esc(x.name)}">${mark(x.id, x.name)}</button>`).join("")}</span></div>
    <div class="shot lt rdc ${hue(c.id)}" data-tour="round-card">${CR}<div class="who">${mark(c.id, c.name)}<div><b><a href="#/client/${c.id}">${esc(c.name)}</a></b><span>${n ? L("الخطوة التالية", "Next step") : L("كل شيء على ما يرام", "All is well")}</span></div></div><p class="at">${n ? SAY[n.k](n) : L("لا يحتاج شيئاً اليوم", "Nothing needed today")}</p>
    ${more.length ? `<ul class="rdn">${more.slice(0, 3).map((x) => `<li>${SAY[x.k](x)}</li>`).join("")}</ul>` : ""}${use.length || facts.length ? `<div class="rdf">${use.map(([k, x]) => `<span>${x} <bdi dir="ltr">${c.planned[k]}/${c.quota[k]}</bdi> ${c.quota[k] <= 16 ? frames(c.planned[k], c.quota[k]) : ""}</span>`).join("")}${facts.map((x) => `<span>${x}</span>`).join("")}</div>` : ""}
    <div class="acts">${n ? DO[n.k](n, c, "p") : ""}${btn("rd-seen", c.id, `${icon("check", "sm")} ${l.filter((x) => !x.seen && x.id !== c.id).length ? L("تم، الزبون التالي", "Done, next client") : L("تم، انتهى الزبائن", "Done, that was the last")}`, n ? "" : "p")}</div></div>${skip("clients")}`;
  },
  money(d) {
    const m = d.money, sum = m.overdue.reduce((a, i) => a + i.open, 0), late = (i) => Math.round((Date.parse(d.date) - Date.parse(i.due)) / 864e5), cl = (i) => d.clients.find((c) => c.id === i.client_id) || {}, row = (h, ic, t, s, e) => `<li><a class="r" href="${h}"><i class="mk n">${icon(ic, "sm")}</i><div><b>${t}</b>${s ? `<small>${s}</small>` : ""}</div>${e ? `<span class="end">${e}</span>` : ""}</a></li>`;
    const rows = [...m.overdue.map((i) => `<li class="r">${mark(i.client_id, i.client)}<div><button type="button" class="lk2" data-a="inv" data-v="${i.id}">${esc(i.client)}</button><small class="late">${L("متأخرة منذ", "Late by")} ${days(late(i))}</small></div><span class="end"><b>${m$(i.open)}</b></span>${cl(i).phone ? `<a class="btn" target="_blank" rel="noopener" href="${esc(remind(cl(i), i.open))}">${L("تذكير", "Remind")}</a>` : ""}</li>`),
      m.drafts && row("#/money/invoices", "receipt", L("فواتير للموافقة", "Invoices to approve"), "", m.drafts), m.photo.usd > 0 && row("#/sessions/pay", "camera", L("مستحقات المصورين", "Photographers to pay"), "", m$(m.photo.usd)), m.repeats.length && row("#/money/expenses", "repeat", L("مصاريف شهرية بانتظار التسجيل", "Monthly expenses to record"), m.repeats.map((r) => q(r.name)).join(L("، ", ", ")), m.repeats.length), m.count && row("#/money/expenses", "wallet", L("جرد ما معك من مال الوكالة", "Count the agency's money you hold"), L("مرة كل أسبوع", "Once a week"), "")].filter(Boolean);
    return `${card("rd0", L("المال", "Money"), sum ? L(`${m$(sum)} متأخرة على الزبائن`, `${m$(sum)} overdue from clients`) : rows.length ? L("لا دفعات متأخرة على الزبائن", "No client is late with a payment") : L("لا شيء بانتظارك", "Nothing is waiting for you"), "", on("money"))}${rows.length ? `<div class="mid2">${list(rows)}</div>` : ""}${skip("money")}`;
  },
  team(d) {
    const idle = d.team.filter((u) => !u.open && !u.shoots), busy = d.team.filter((u) => u.late);
    return `${card("rd0", L("الفريق اليوم", "The team today"), busy.length ? L(`${count(busy.length, "شخص واحد", "شخصان", "أشخاص", "شخصاً", "", "")} عنده عمل متأخر`, `${count(busy.length, "", "", "", "", "person has", "people have")} late work`) : idle.length ? L(`${idle.map((u) => esc(user(u.user_id))).slice(0, 3).join(L("، ", ", "))}: لا عمل بعد`, `Nothing to do yet: ${idle.map((u) => esc(user(u.user_id))).slice(0, 3).join(", ")}`) : L("كل واحد عنده ما يعمله", "Everyone has something to do"), "", on("team"))}
    <div class="mid2">${d.unsure.length ? `<section><h2>${L("لم يؤكدوا الحضور بعد", "Not confirmed yet")}</h2>${list(d.unsure.map((s) => `<li><a class="r" href="#/shoot/${s.id}">${mark(s.client_id, s.client)}<div><b>${esc(s.client)}</b><small>${s.crew.filter((u) => s.said[u] !== "yes").map((u) => `${esc(user(u))}${s.said[u] === "no" ? ` <span class="late">${L("لا يستطيع", "can't come")}</span>` : ""}`).join(L("، ", ", "))}</small></div><span class="end">${day(s.date)} <bdi>${s.start}</bdi></span></a></li>`))}</section>` : ""}
    <section><h2>${L("عمل كل واحد", "What each person has")}</h2>${list(d.team.map((u) => `<li><a class="r" href="#/person/${u.user_id}">${face(u.user_id)}<div><b>${esc(user(u.user_id))}</b><small>${[u.shoots && count(u.shoots, "تصوير اليوم", "تصويران اليوم", "جلسات تصوير اليوم", "جلسة تصوير اليوم", "shoot today", "shoots today"), u.next && `${L("التالي:", "Next:")} ${q(u.next.title)}`, u.held && `${L("معلّقة:", "On hold:")} <bdi>${u.held}</bdi>`].filter(Boolean).join(" · ") || L("لا يوجد عمل عليه", "Nothing assigned")}</small></div><span class="end">${u.late ? `<span class="pill bad">${L("متأخرة", "Late")} <bdi>${u.late}</bdi></span>` : u.open ? `<bdi>${u.open}</bdi> ${L("مفتوحة", "open")}` : u.shoots ? "" : `<span class="pill">${L("متفرغ", "Free")}</span>`}</span></a></li>`))}</section></div>${skip("team")}`;
  },
  me(d) {
    const m = d.me, tr = (t) => `<li><a class="r" href="#/task/${t.id}">${tmark(t)}<div><b>${esc(t.title)}</b><small>${esc(t.client || KIND()[t.kind])}</small></div><span class="end ${t.due < today() ? "late" : ""}">${day(t.due)}</span></a></li>`, n = m.tasks.length + m.review.length + m.shoots.length;
    return `${card("rd0", L("وأخيراً، يومك أنت", "Last, your own day"), n ? [m.shoots.length && count(m.shoots.length, "تصوير واحد", "تصويران", "جلسات تصوير", "جلسة تصوير", "shoot", "shoots"), m.review.length && count(m.review.length, "عمل للموافقة", "عملان للموافقة", "أعمال للموافقة", "عملاً للموافقة", "to approve", "to approve"), m.tasks.length && count(m.tasks.length, "مهمة عليك", "مهمتان عليك", "مهام عليك", "مهمة عليك", "task for you", "tasks for you")].filter(Boolean).join(L("، ", ", ")) : L("يومك مفتوح", "Your day is open"), "", on("me"))}
    <div class="mid2">${m.shoots.length ? `<section><h2>${L("تصوير اليوم", "Shoots today")}</h2>${list(m.shoots.map((s) => `<li><a class="r" href="#/shoot/${s.id}">${mark(s.client_id, s.client)}<div><b>${esc(s.client)}</b><small>${esc(s.place)}</small></div><span class="end"><bdi>${s.start}</bdi></span></a></li>`))}</section>` : ""}${m.review.length ? `<section><h2>${L("بانتظار موافقتك", "Needs your approval")}</h2>${list(m.review.map(tr))}</section>` : ""}${m.tasks.length ? `<section><h2>${L("مهامك اليوم", "Your tasks today")}</h2>${list(m.tasks.map(tr))}</section>` : ""}</div>${skip("me")}`;
  },
  end(d) {
    const l = left(d); return l.length ? `<div class="nxt lt0">${CR}<div><b>${L("بقي من الجولة", "Still open in the round")}</b><p>${l.map((k) => NAME()[k]).join(L("، ", ", "))}</p></div>${lk(`#/round/${l[0]}`, L("أكملها", "Continue"), "p")}</div>`
      : `<div class="nxt ok lt0">${CR}<div><b>${L("انتهت الجولة، يوم موفق", "The round is done. Have a good day")}</b><p>${L("راجعت كل شيء. تبدأ من جديد غداً.", "You went through everything. It starts fresh tomorrow.")}</p></div>${lk("#/today", L("إلى اليوم", "Back to Today"), "p")}</div>`;
  }
};
P.round = {
  need: "tasks|clients|money", up: "#/today", topics: ["tasks", "shoots", "money", "clients", "round"], soft: true, title: () => L("جولة الصباح", "Morning round"), load: () => get("/round"),
  leave() { R.c = 0; },
  view(d, k) {
    R.d = d; S.round = left(d).length > 0; if (!d.steps.includes(k) && k !== "end") k = left(d)[0] || "end"; R.k = k; const nw = R.just; R.just = "";
    return `<nav class="rds" aria-label="${L("خطوات الجولة", "Steps of the round")}" data-tour="round-steps">${d.steps.map((x) => `<a href="#/round/${x}" class="${d.done.includes(x) ? "ok" : ""} ${nw === x || (nw === "me" && d.done.includes(x)) ? "nw" : ""}" ${x === k ? 'aria-current="step"' : ""}><i>${d.done.includes(x) ? icon("check", "sm") : ""}</i><span>${NAME()[x]}</span></a>`).join("")}</nav>${V[k](d)}`;
  }
};
const to = (k) => { $("view").scrollTop = 0; return go(`#/round/${k}`); };
A["rd-next"] = async (k) => { await post("/round", { key: k }); R.just = k; R.d.done.push(k); await to(k === "me" ? "end" : after(k)); };
A["rd-skip"] = (k) => to(after(k)); A["rd-go"] = (v) => { R.c = Number(v); return refresh.page(); };
A["rd-seen"] = async (v) => {
  const l = R.l, i = l.findIndex((c) => c.id === Number(v)); await post("/round", { key: `c${v}` }); l[i].seen = true; const n = [...l.slice(i + 1), ...l.slice(0, i)].find((c) => !c.seen);
  if (n) { R.c = n.id; await refresh.page(); const b = $("view").querySelector(".rdc a"); if (b) b.focus({ preventScroll: true }); } else await A["rd-next"]("clients");
};
/* on Today, until the round is finished */
export const roundCard = (r) => (r ? `<div class="ask1 rdt" data-tour="round">${icon("list-checks")}<div><b>${r.begun ? L("أكمل جولة الصباح", "Finish the morning round") : L("ابدأ بجولة الصباح", "Start with the morning round")}</b><p>${r.begun ? L(`أنهيت <bdi>${r.n}</bdi> من <bdi>${r.of}</bdi>`, `${r.n} of ${r.of} done`) : L("كل ما يحتاج قرارك اليوم، واحدة واحدة.", "Everything that needs you today, one at a time.")}</p></div>${r.begun ? frames(r.n, r.of) : ""}<a class="btn p" href="#/round">${r.begun ? L("أكمل", "Continue") : L("ابدأ", "Start")}</a></div>` : "");
