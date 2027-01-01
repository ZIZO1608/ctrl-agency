/* The guided tours: what they say and where they point. Loaded only when someone opens a tour. Text is edited here. */
import { S, $, can, mayGo, go, A, today, addMonths } from "/lib.js";
import { guide, showMine } from "/pages/install.js";
const t = (id) => `[data-tour="${id}"]`, step = (target, ar, arText, en, enText, more = {}) => ({ ...(target ? { target: t(target) } : {}), title: { ar, en }, text: { ar: arText, en: enText }, ...(more.path && !more.when ? { when: () => mayGo(more.path) } : {}), ...(more.optional ? { wait: more.path ? 2500 : 500 } : {}), ...more });
const wide = () => matchMedia("(min-width:821px)").matches, phone = () => !wide(), client = () => (S.boot.clients.find((c) => c.active) || {}).id;

// the install page holds its steps in the language on the screen, a tour needs both
const guideBoth = () => { const was = S.lang; try { S.lang = "ar"; const a = guide(); S.lang = "en"; const e = guide(); return a.map(([t1, x1], i) => ({ title: { ar: t1, en: e[i][0] }, text: { ar: x1, en: e[i][1] } })); } finally { S.lang = was; } };
export const tours = () => [
  { id: "start", path: "#/today", title: { ar: "البداية", en: "Start here" }, description: { ar: "النظام كله بدقيقة", en: "The whole system in a minute" }, steps: [
    step("", "أهلاً بك في كنترول", "جولة قصيرة تعرّفك على أهم ما في النظام. يمكنك إغلاقها متى شئت.", "Welcome to CTRL", "A short tour of the parts you'll use every day. Close it whenever you like."),
    step("menu", "كل شيء من هنا", "ضع الفأرة على القائمة فتفتح مع الأسماء. العمل اليومي في الأعلى، وتحته الزبائن والفريق وباقي الأقسام.", "Everything starts here", "Move the mouse over the menu and it opens with the names. Daily work is at the top, then clients, the team and the rest.", { when: wide }),
    step("bottom", "كل شيء من هنا", "العمل اليومي في هذا الشريط، وباقي الأقسام وصفحتك تحت زر القائمة.", "Everything starts here", "Daily work is on this bar. The other sections and your own page are under Menu.", { when: phone }),
    step("next-shoot", "التصوير القادم", "متى يبدأ، ومتى ننطلق، وأين، ومن يذهب. اضغط عليه لترى اللقطات المطلوبة.", "The next shoot", "When it starts, when to leave, where it is and who is going. Open it for the shot list.", { optional: true }),
    step("next-task", "مهمتك التالية", "أهم عمل عليك الآن. زر واحد يبدأ العمل ويشغّل المؤقت معه.", "Your next task", "The most important thing on your list. One button starts it, and the timer with it.", { optional: true }),
    step("round", "جولة الصباح", "ابدأ يومك من هنا: المتأخر، ثم الزبائن واحداً واحداً، ثم المال والفريق.", "The morning round", "Start your day here: late work, then each client, then money and the team.", { optional: true, roles: ["tasks", "clients", "money"] }),
    step("follow", "من لم يجب بعد", "عرض أو عقد بلا جواب منذ ثلاثة أيام يظهر هنا. الرسالة مكتوبة، تراجعها وترسلها أنت من واتساب.", "Who hasn't answered", "An offer or contract with no answer for three days shows here. The message is written, and you check it and send it on WhatsApp.", { optional: true, roles: ["clients", "prices"] }),
    step("publish", "للنشر الآن", "ما يجب نشره اليوم، مع نصه وملفاته. اضغط تم نشره بعد أن يخرج.", "To publish", "What goes out today, with its text and files. Mark it as published once it's out.", { optional: true }),
    step("my-tasks", "مهامك أنت", "هذه المهام المطلوبة منك. افتح المهمة لترى الريفرنس والملاحظات وتبدأ العمل.", "Your own tasks", "This is the work waiting for you. Open a task for its reference and notes, and start from there."),
    step("find", "ابحث أو انتقل بسرعة", "اكتب اسم مهمة أو قسم لتصل إليه مباشرة. اختصاره على الكمبيوتر Ctrl مع K.", "Get anywhere fast", "Type a task or a section to jump to it. On a computer, the shortcut is Ctrl and K."),
    step("bell", "الإشعارات", "المهام الجديدة ومواعيد التصوير تصلك هنا. لتصلك على الموبايل أيضاً، فعّل الإشعارات من صفحة حسابي.", "Notifications", "New tasks and shoot times arrive here. To get them on your phone too, turn them on in My account.")
  ] },
  { id: "install", path: "#/install", title: { ar: "تنزيل التطبيق", en: "Install the app" }, description: { ar: "على الكمبيوتر أو أندرويد أو آيفون", en: "On a computer, Android or iPhone" }, steps: [
    step("ins-device", "اختر جهازك", "كمبيوتر أو أندرويد أو آيفون. عرفنا جهازك هذا واخترناه عنك، وتستطيع رؤية خطوات الباقي.", "Choose your device", "Computer, Android or iPhone. We picked the one you are using, and you can look at the others.", { before: showMine }),
    ...guideBoth().map((g, i) => ({ target: t(`ins-${i + 1}`), ...g }))
  ] },
  { id: "tasks", path: "#/tasks", title: { ar: "المهام", en: "Tasks" }, description: { ar: "من الريفرنس حتى موافقة الزبون", en: "From the reference to the client's approval" }, steps: [
    step("board", "أربع مراحل لكل عمل", "ريفرنس، ثم قيد العمل، ثم مراجعة، ثم عند الزبون. لكل زبون لون واحد في كل الشاشات.", "Four stages for all work", "Reference, in progress, review, then with the client. Each client keeps one colour on every screen.", { when: wide }),
    step("stages", "أربع مراحل لكل عمل", "ريفرنس، ثم قيد العمل، ثم مراجعة، ثم عند الزبون. اضغط على مرحلة لترى مهامها.", "Four stages for all work", "Reference, in progress, review, then with the client. Tap a stage to see its tasks.", { when: phone }),
    step("tools", "إضافة مهمة", "اكتب العنوان والنوع وموعد التسليم، واربطها بالزبون.", "Add a task", "Give it a title, a type and a due date, and link it to the client."),
    step("task-filters", "اختر ما تريد رؤيته", "حسب الشخص أو الزبون أو النوع أو المرحلة أو الموعد، ويمكنك جمع أكثر من خيار.", "See only what you need", "By person, client, type, stage or date, and you can combine them.", { optional: true }),
    step("export", "ملف من أي صفحة", "يعطيك ما تراه الآن كملف Excel أو PDF أو صورة عليها شعار كنترول. تجد الزر نفسه في باقي الصفحات.", "A file from any page", "It gives you what you see now as an Excel file, a PDF or a picture with the CTRL logo. The same button is on the other pages.", { optional: true }),
    step("task-by", "حسب المرحلة أو الموعد", "اعرض المهام حسب الموعد لترى المتأخر والقريب، وما هو معلّق بانتظار أحد.", "By stage or by date", "Switch to dates to see what is late, what is close, and what is on hold waiting for someone."),
    step("", "داخل المهمة", "زر البدء يشغّل المؤقت. عند الانتهاء ارفع الملف أو ضع رابطه، ثم أرسل العمل للمراجعة.", "Inside a task", "Start runs a timer. When you finish, upload the file or add its link, then send it for review."),
    step("", "نسخ الملف", "عند التعديل اضغط نسخة جديدة تحت الملف. القديمة تبقى محفوظة، ويمكنك العودة إليها، والزبون يرى المستعملة فقط.", "Versions of a file", "After a change, press New version under the file. The old one stays saved and you can go back to it. The client sees only the one in use."),
    step("", "بعد المراجعة", "وافق ليذهب العمل إلى الزبون، أو أعده مع كتابة التعديل المطلوب. تنتهي المهمة عندما يوافق الزبون.", "After the review", "Approve it to pass it to the client, or return it and say what to change. It is done when the client approves.", { roles: ["tasks"] })
  ] },
  { id: "calendar", path: "#/calendar", title: { ar: "التقويم والتصوير", en: "Calendar and shoots" }, description: { ar: "المواعيد وخطة الشهر", en: "Dates and the month plan" }, steps: [
    step("pad", "اسحب الورقة", "اسحب ورقة الشهر بالفأرة أو بإصبعك فيظهر الشهر التالي. واضغط على أي يوم لترى عمله أو لتثبّت عليه ملاحظة.", "Pull the sheet", "Pull the month with the mouse or your finger and the next one appears. Press any day to see its work or pin a note on it.", { optional: true }),
    step("calendar-nav", "أسبوع أو شهر", "الملوّن جلسة تصوير بلون زبونها، والأبيض مهمة في يوم تسليمها.", "A week or a month", "Filled with the client's colour is a shoot. White is a task on the day it is due."),
    step("tools", "موعد تصوير جديد", "حدد الوقت والمكان والفريق واللقطات. يصل تذكير للفريق قبل التصوير، وسؤال بعده: هل تم؟", "Book a shoot", "Set the time, place, crew and shot list. The crew is reminded before it, and asked afterwards if it happened.", { roles: ["shoots"] }),
    step("", "ورقة اليوم", "لكل يوم تصوير ورقة واحدة: متى يصل كل شخص، والمكان، ومن تسأل عنه، واللقطات. ترسلها للمجموعة أو تطبعها، وترى من فتحها.", "The call sheet", "Each shoot day has one sheet: when everyone arrives, the place, who to ask for and the shots. Send it to the group or print it, and see who opened it."),
    step("", "الزبون يوافق قبل التصوير", "داخل موعد التصوير اكتب كل لقطة على سطر وأضف صوراً للشكل المطلوب، ثم أرسلها للزبون. يوافق من هاتفه أو يكتب ما يغيّره.", "The client approves before the shoot", "Inside a shoot, write one shot on each line and add pictures for the look, then send it to the client. They approve on their phone or write what to change.", { roles: ["shoots"] }),
    step("month-plan", "تقاويم الزبائن", "من هنا تفتح تقويم المحتوى لكل زبون: ماذا يُنشر وفي أي يوم.", "Client calendars", "This opens the content calendar of each client: what goes out, and on which day.", { roles: ["plan"] })
  ] },
  { id: "notes", path: "#/notes", title: { ar: "الملاحظات", en: "Notes" }, description: { ar: "خاصة بك أو مشتركة مع الفريق", en: "Private, or shared with the team" }, steps: [
    step("tools", "ملاحظة جديدة", "اكتب فكرة أو قائمة أشياء، وأضف صوراً وملفات. تُحفظ وحدها وأنت تكتب.", "A new note", "Write an idea or a list, and add photos and files. It saves by itself while you type."),
    step("tab-me", "خاصة أو مشتركة", "كل ملاحظة جديدة خاصة بك، ولا تراها الإدارة. من داخلها تختار مشاركتها مع أشخاص أو مع كل الفريق.", "Private or shared", "Every new note is private, and management can't see it here. Open it to share it with chosen people or the whole team."),
    step("note-find", "البحث", "يبحث في العنوان والنص وقائمة الأشياء.", "Search", "It looks in the title, the text and the list.")
  ] },
  { id: "profile", path: `#/person/${S.boot.user.id}`, title: { ar: "صفحتك الشخصية", en: "Your own page" }, description: { ar: "صورتك ومهاراتك وأعمالك", en: "Your photo, skills and work" }, steps: [
    step("tools", "عرّف عن نفسك", "أضف نبذة ومهاراتك وروابط أعمالك. يراها الفريق فقط.", "Introduce yourself", "Add a few words, your skills and links to your work. Only the team sees them."),
    step("work", "أعمالك", "ارفع أفضل صورك وفيديوهاتك وتصاميمك لتبقى في مكان واحد.", "Your work", "Upload your best photos, videos and designs so they are all in one place.")
  ] },
  { id: "clients", path: "#/clients", title: { ar: "الزبائن", en: "Clients" }, description: { ar: "الباقات وصفحة الزبون", en: "Packages and the client's page" }, steps: [
    step("asks", "الطلبات تصل وحدها", "ضع رابط النموذج على إنستغرام. من يعبّيه يظهر هنا مع أجوبته، وبضغطة يصبح زبوناً أو يصله عرض سعر.", "Requests arrive by themselves", "Put the form link on Instagram. Whoever fills it in shows up here with their answers. One tap makes them a client or starts an offer."),
    step("tools", "إضافة زبون", "اختر الباقة فتُملأ الأعداد والسعر وحدها، ويمكنك تعديلها لهذا الزبون.", "Add a client", "Choose a package and the numbers and price fill in. You can change them for this client."),
    ...(client() ? [
      step("client-package", "كم بقي من الباقة؟", "كل مربع قطعة من الباقة. الممتلئ مستعمل هذا الشهر، والأحمر زيادة عن الاتفاق.", "What is left in the package", "Each frame is one piece. Filled ones are used this month, red ones go beyond the agreement.", { path: `#/client/${client()}`, optional: true }),
      step("client-link", "رابط خاص للزبون", "يفتحه بدون كلمة سر ليرى العمل ويوافق، أو يكتب ملاحظته على الثانية نفسها من الفيديو، ويقيّم الشهر.", "A private link for the client", "It opens without a password. They see the work and approve it, or write a note on the exact second of a video, and rate the month.", { path: `#/client/${client()}` }),
      step("rep-story", "قصة الشهر", "شاشات متحركة عن شهر الزبون، بدون أسعار. شاهدها ثم أرسلها بواتساب، ويستطيع مشاركتها كصورة.", "The month's story", "Moving screens about the client's month, without prices. Watch it, then send it on WhatsApp. They can share it as a picture.", { path: `#/reports/client/${addMonths(today().slice(0, 7), -1)}/${client()}`, optional: true })] : [])
  ] },
  { id: "calendars", path: "#/calendars", title: { ar: "تقاويم الزبائن", en: "Client calendars" }, description: { ar: "من الفكرة حتى موافقة الزبون", en: "From the idea to the client's approval" }, steps: [
    step("cal-cards", "شهر كل زبون بنظرة", "كل لون نوع: بوست أو ريل أو تصوير. والكلمة في الأعلى تخبرك أين وصل: أُرسل، أو وافق، أو طلب تعديلاً.", "Every client's month at a glance", "Each colour is a kind: a post, a reel, a shoot. The word at the top says where it stands: sent, approved, or a change asked."),
    ...(client() ? [step("cal-grid", "اكتب واسحب", "اضغط على يوم لتضيف إليه، وعلى أي بند لتعدّله. وعلى الكمبيوتر اسحبه إلى يوم آخر.", "Write and drag", "Press a day to add to it, and press an item to change it. On a computer you can drag it to another day.", { path: `#/cal/${client()}` }),
      step("cal-next", "الخطوة التالية دائماً هنا", "توزيع الباقة، ثم الإرسال للزبون بواتساب، ثم التسليم للفريق بعد موافقته.", "The next step is always here", "Spread the package, send it to the client on WhatsApp, then give it to the team once they approve.", { path: `#/cal/${client()}` })] : [])
  ] },
  { id: "ratings", path: "#/ratings", title: { ar: "تقييمات الزبائن", en: "Client ratings" }, description: { ar: "رابط يقيّم منه الزبون عملنا", en: "A link where clients rate the work" }, steps: [
    step("rate-ask", "اطلب التقييم", "زر واحد يفتح واتساب ومعه الرابط. ترى من فتحه ومن أجاب.", "Ask for a rating", "One button opens WhatsApp with the link in it. You see who opened it and who answered."),
    step("rate-sum", "أين نتحسن؟", "معدل الشهر، وترتيب من الأضعف إلى الأقوى، وتحته ما كتبه الزبائن.", "Where can we do better?", "The month's average, sorted from weakest to strongest, with what clients wrote below it.")
  ] },
  { id: "time", path: "#/time", title: { ar: "وقتي", en: "My time" }, description: { ar: "المؤقت والأسبوع والوقت المنسي", en: "The timer, your week and forgotten time" }, steps: [
    step("clock", "ابدأ واستراحة وإيقاف", "اختر مهمة أو عملاً آخر مثل اجتماع، فيبدأ المؤقت. استراحة توقفه، ومتابعة تكمل من نفس الرقم.", "Start, pause, stop", "Pick a task, or other work like a meeting, and the timer starts. Pause stops it, and Continue goes on from the same number."),
    step("week-strip", "أسبوعك بنظرة", "كل سطر يوم، وكل قطعة عمل بلون زبونها. اضغط على يوم لترى تفاصيله وتصحح أي وقت.", "Your week at a glance", "Each row is a day and each block is work in the client's colour. Press a day to see its details and fix a time."),
    step("time-add", "نسيت تشغيل المؤقت؟", "أضف الوقت من هنا مع السبب. يظهر للإدارة أنه أُضيف باليد.", "Forgot the timer?", "Add the time here with a reason. Management sees that it was typed by hand.")
  ] },
  { id: "load", path: "#/time/load", title: { ar: "من عنده وقت؟", en: "Who is free?" }, description: { ar: "توزيع العمل وساعات الزبائن", en: "Sharing the work, and client hours" }, steps: [
    step("load-pick", "من يأخذ العمل القادم؟", "الأكثر فراغاً هذا الأسبوع لكل نوع عمل.", "Who takes the next job?", "The person with the most free time this week, for each kind of work.", { optional: true }),
    step("load-grid", "أسبوع الفريق", "كل مربع يوم، وكلما امتلأ زاد العمل. الأحمر فوق الطاقة. اضغط على شخص لترى عمله.", "The team's week", "Each box is a day, and it fills up with work. Red is too much. Press a person to see their work."),
    step("tab-clients", "ساعات كل زبون", "كم ساعة عملنا وكم تغطي باقته. يصلك تنبيه قبل أن تنتهي.", "Hours for each client", "How many hours we worked and how many the package covers. You get a note before they run out."),
    step("tab-fit", "نأخذ زبوناً جديداً؟", "قبل أن تقول نعم: اختر الباقة، والنظام يقول إن كان وقت الفريق يكفي.", "Take a new client?", "Before you say yes: choose the package, and the system says if the team has the time.")
  ] },
  { id: "late", path: "#/late", title: { ar: "العمل المتأخر", en: "Late work" }, description: { ar: "قرار واحد لكل عمل متأخر", en: "One decision for each late thing" }, steps: [
    step("late-card", "واحدة واحدة", "انتهت، أو إلى الغد، أو لم تعد مطلوبة. اضغط زراً وتأتي التالية وحدها.", "One at a time", "Done, tomorrow, or not needed. Press a button and the next one comes by itself.", { optional: true }),
    step("", "كل صباح سبت", "يصلك تذكير إن بقي عمل متأخر، حتى يبدأ الأسبوع نظيفاً.", "Every Saturday morning", "You get a reminder if anything is late, so the week starts clean.")
  ] },
  { id: "round", path: "#/round/clients", title: { ar: "جولة الصباح", en: "Morning round" }, description: { ar: "راجع كل شيء، واحدة واحدة", en: "Go through everything, one at a time" }, steps: [
    step("round-steps", "خمس خطوات", "المتأخر، الزبائن، المال، الفريق، ثم يومك أنت. يتذكر النظام أين وصلت حتى نهاية اليوم.", "Five steps", "Late work, clients, money, the team, then your own day. The system remembers where you stopped until the day ends."),
    step("round-marks", "كل الزبائن", "النقطة الحمراء تعني أن الزبون يحتاج شيئاً. الباهت راجعته اليوم.", "All your clients", "A red dot means the client needs something. The faded ones you already went through today.", { optional: true }),
    step("round-card", "خطوة واحدة لكل زبون", "جملة واحدة تقول ما المطلوب، والزر الأخضر يفتحه. ثم اضغط تم لتنتقل إلى الزبون التالي.", "One step for each client", "One sentence says what is needed, and the green button takes you there. Then press Done for the next client.")
  ] },
  { id: "sessions", path: "#/sessions/plan", roles: ["shoots", "money"], title: { ar: "جلسات التصوير", en: "Photo sessions" }, description: { ar: "المواعيد وأجور المصورين", en: "The schedule and what photographers are paid" }, steps: [
    step("tools", "حجز جلسة", "اختر الزبون واليوم والمصور. أجر المصور يظهر وحده، ويمكنك تغييره لهذه الجلسة.", "Book a session", "Choose the client, the day and the photographer. Their usual price is filled in, and you can change it for this session."),
    step("sess-list", "جلسات الشهر", "كل جلسة مع مصورها وأجره، وهل دُفع أم لا. اضغط عليها للتفاصيل ولإرسالها إلى المصور.", "The month's sessions", "Each one with its photographer, the pay, and whether it was paid. Open it for the details, or to send them to the photographer.", { optional: true }),
    step("sess-owed", "كم بقي أن ندفع", "عندما تتم الجلسة يُضاف أجرها هنا وحده.", "What is still to pay", "When a session is done, its pay is added here by itself.", { path: "#/sessions/pay" }),
    step("sess-people", "لكل مصور حسابه", "اضغط دفع وسجّل المبلغ كاملاً أو جزءاً منه. يُخصم من الصندوق وتُغطى الجلسات الأقدم أولاً.", "An account for each photographer", "Press Pay and record all of it or part of it. It leaves the cash, and the oldest sessions are covered first.", { path: "#/sessions/pay" })
  ] },
  { id: "money", path: can("money") ? "#/money/invoices" : "#/money", title: { ar: "المالية", en: "Money" }, description: { ar: "الفواتير والدفعات والأسعار", en: "Invoices, payments and prices" }, steps: [
    step("tab-invoices", "الفواتير", "كل شهر تظهر فواتير الباقات كمسودات. راجعها ثم اضغط إصدار. بعد الإصدار تُلغى الفاتورة ولا تُعدّل.", "Invoices", "Package invoices appear as drafts each month. Check them, then press Issue. After that an invoice can be cancelled but not edited.", { path: "#/money/invoices" }),
    step("tab-payments", "الدفعات", "سجّل الدفعة بالدولار أو بالليرة مع سعر اليوم، ثم أعطِ الزبون سند قبض.", "Payments", "Record a payment in dollars, or in pounds with that day's rate, then give the client a receipt.", { path: "#/money/payments" }),
    step("tab-proposals", "العروض والأسعار", "هنا العروض وحاسبات الأسعار. عرض مرتب للزبون الجديد، يصبح فاتورة بعد القبول.", "Proposals and prices", "Proposals and the price calculators are here. A tidy offer for a new client. Once accepted, it becomes an invoice.", { path: "#/money/proposals" }),
    step("", "العقد والتوقيع", "من داخل العرض اضغط إنشاء العقد. يوقّعه الزبون بإصبعه على هاتفه، فتجهز مسودة الفاتورة والمهام وحدها.", "The contract", "Inside an offer, press Make the contract. The client signs it with a finger on their phone, and the draft invoice and tasks get ready by themselves.", { path: "#/money/proposals" }),
    step("tab-expenses", "الصندوق والمصاريف", "سجّل ما دفعته، واعرف كم يحمل كل واحد من مال الوكالة.", "Cash and expenses", "Record what you spent, and see how much of the agency's money each person holds.", { path: "#/money/expenses" }),
    step("say", "اكتبها بجملة", "مثلاً: دفعت 500 ليرة تكسي. يفتح النموذج جاهزاً، تراجعه ثم تحفظ.", "Write it in a sentence", "For example: paid 500 pounds for a taxi. The form opens filled in; you check it and save.", { path: "#/money/expenses" }),
    step("sham", "الكاش وشام كاش", "رصيد لكل منهما. عند كل دفعة تختار الطريقة، وعندما تسحب من شام كاش تسجّلها من هنا.", "Cash and Sham Cash", "Each has its own balance. You choose the way for every payment, and when you take money out of Sham Cash you record it here.", { path: "#/money/expenses", optional: true }),
    step("repeats", "مصاريف كل شهر", "الإيجار والإنترنت تُكتب مرة واحدة، ثم يسألك النظام كل شهر هل دُفعت.", "Every month's expenses", "Write the rent and the internet once, and the system asks every month if they were paid.", { path: "#/money/expenses" }),
    step("cash-count", "جرد كل أسبوع", "عُدّ ما معك وقارنه بالنظام. إن اختلف فاكتب المبلغ الحقيقي ويُسجّل الفرق.", "Count once a week", "Count what you hold and compare. If it's different, write the real amount and the difference is recorded.", { path: "#/money/expenses" }),
    step("tab-ahead", "الشهر القادم", "كم يدخل وكم يخرج، محسوباً من الباقات والرواتب والمصاريف الشهرية.", "Next month", "What comes in and what goes out, added up from the packages, salaries and monthly expenses.", { path: "#/money/ahead" }),
    step("tab-calc", "بكم نبيع الريل؟", "اكتب ساعات التصوير والمونتاج فتظهر التكلفة والربح والسعر، ثم حوّلها إلى عرض.", "What should a reel cost?", "Enter the shooting and editing hours to see the cost, profit and price, then turn it into a proposal.", { path: "#/money/calc" }),
    step("print-quote", "الطباعة بأي مطبعة", "اكتب ما طلبته المطبعة هذه المرة، فيظهر السعر للزبون. لا حاجة لقائمة أسعار.", "Printing at any print shop", "Type what the shop asked for this time and the client's price appears. You don't need a price list.", { path: "#/money/print" })
  ] },
  { id: "team", path: "#/team", title: { ar: "الفريق", en: "Team" }, description: { ar: "الترتيب والشكر", en: "The leaderboard and shoutouts" }, steps: [
    step("people", "صفحة لكل شخص", "اضغط على الصورة لترى مهاراته وأعماله وملاحظاته المشتركة.", "A page for each person", "Press a photo to see their skills, their work and the notes they shared."),
    step("ranking", "ترتيب عادل", "النقاط للعمل الذي تمت الموافقة عليه فقط. ومن هنا تفتح شرح طريقة الحساب.", "A fair ranking", "Only approved work earns points. Open the line below the list to see how it is counted."),
    step("tools", "اشكر زميلك", "رسالة قصيرة يراها كل الفريق، وتعطيه نقاطاً إضافية.", "Thank a teammate", "A short message the whole team can see. It also earns them extra points.")
  ] },
  { id: "settings", path: "#/settings", title: { ar: "الإعدادات", en: "Settings" }, description: { ar: "الأسعار وحسابات الفريق", en: "Prices and team accounts" }, steps: [
    step("tab-prices", "الأسعار", "الباقات والخدمات والمطبوعات. منها تُملأ الفواتير والعروض والحاسبات.", "Prices", "Packages, services and print items. Invoices, proposals and the calculators use them.", { path: "#/settings/prices" }),
    step("tab-team", "حسابات الفريق", "أرسل دعوة لكل شخص، فيختار كلمة سره بنفسه. من هنا أيضاً تغيّر دوره أو توقف حسابه.", "Team accounts", "Send each person an invitation and they choose their own password. You also change their role or switch the account off here.", { path: "#/settings/team" }),
    step("tab-security", "الأمان", "ترى هنا من دخل ومن أي جهاز، وآخر التغييرات في النظام.", "Security", "See who signed in and from which device, and the latest changes in the system.", { path: "#/settings/security" }),
    step("tab-agency", "معلومات الوكالة", "الاسم والهاتف والعنوان كما تظهر على الفواتير والعروض.", "Agency details", "The name, phone and address as they appear on invoices and proposals.", { path: "#/settings/agency" })
  ] }
];

export function ready() {
  const T = window.SiteTour; if (T.config) T.destroy();
  T.init({ tours: tours().filter((x) => mayGo(x.path)), lang: () => S.lang, setLang: (l) => A.lang(l), role: () => (S.boot ? S.boot.user.can : []), navigate: (p) => go(p), launcher: false, theme: { accent: "#6A7946", soft: "#eceee0", text: "#111310", muted: "#5a5f51", font: "Ctrl,Tahoma,Arial,sans-serif", radius: "22px" }, voice: { default: "off" },
    onEvent: (e) => { if (e.type === "start") S.tour = true; if (e.type === "finish" || e.type === "stop") { S.tour = false; setTimeout(() => { if (document.activeElement === document.body && !document.querySelector("dialog[open]")) $("view").focus({ preventScroll: true }); }, 60); }   // the browser lets go of the hidden card a moment later
    } });
  return T;
}
