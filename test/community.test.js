import assert from "node:assert/strict";
import { test } from "node:test";
import Notification from "../src/models/Notification.js";
import { PDF, setup } from "./helpers.js";

const ctx = setup();
const future = (days) => new Date(Date.now() + days * 86400000).toISOString();
const verified = { verificationStatus: "verified" };

test("question, private attachment, answer and notification", async () => {
  await ctx.join("s", "student", { name: "Rahim Uddin", phone: "0170" });
  await ctx.join("s2", "student");
  await ctx.join("t", "teacher", verified);
  await ctx.join("t2", "teacher", verified);
  const png = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(50)]);
  const file = (await ctx.as("s").post("/api/files?purpose=question").set("Content-Type", "image/png").send(png).expect(201)).body.data;
  const asked = (await ctx.as("s").post("/api/questions").send({
    question: "কেন?", subject: "গণিত", classLevel: 7, fileIds: [file._id],
  }).expect(201)).body.question;

  await ctx.http.get(`/api/files/${file._id}`).expect(404);
  await ctx.as("s2").get(`/api/files/${file._id}`).expect(404);
  await ctx.as("t").get(`/api/files/${file._id}`).expect(200);

  const list = (await ctx.as("t").get("/api/questions/teacher").expect(200)).body.questions;
  assert.deepEqual(Object.keys(list[0].studentId).sort(), ["_id", "name"]);
  assert.equal(list[0].studentId.name, "Rahim");

  const [a, b] = await Promise.all(["t", "t2"].map((t) => ctx.as(t).patch(`/api/questions/${asked._id}/answer`).send({ answer: "কারণ" })));
  assert.deepEqual([a.status, b.status].sort(), [200, 400]);
  assert.equal((await ctx.as("s").get("/api/questions/my")).body.questions[0].answer, "কারণ");
  const inbox = (await ctx.as("s").get("/api/notifications")).body;
  assert.equal(inbox.data[0].type, "answer");
  await ctx.as("s").post("/api/notifications/read").send({}).expect(200);
  assert.equal((await ctx.as("s").get("/api/notifications")).body.unread, 0);
});

test("query objects cannot be used to pick a teacher", async () => {
  await ctx.join("s", "student");
  await ctx.join("t", "teacher", verified);
  await ctx.as("s").post("/api/questions").send({ question: "?", subject: "x", classLevel: 7, teacherId: { $ne: null } }).expect(400);
});

test("a question for one teacher is hidden from others", async () => {
  await ctx.join("s", "student");
  const t = await ctx.join("t", "teacher", verified);
  await ctx.join("t2", "teacher", verified);
  const q = (await ctx.as("s").post("/api/questions").send({ question: "?", subject: "x", classLevel: 7, teacherId: t.id }).expect(201)).body.question;
  assert.equal((await ctx.as("t2").get("/api/questions/teacher")).body.count, 0);
  await ctx.as("t2").patch(`/api/questions/${q._id}/answer`).send({ answer: "x" }).expect(403);
  await ctx.as("t2").post("/api/reports").send({ targetType: "question", targetId: q._id, reason: "x" }).expect(404);
});

test("parents see a child only with the child's code, until either side unlinks", async () => {
  const s = await ctx.join("s", "student", { name: "Mina" });
  await ctx.join("p", "parent");
  await ctx.join("p2", "parent");
  const lesson = await ctx.lesson();
  const { code } = (await ctx.as("s").post("/api/parents/code").expect(201)).body.data;
  await ctx.as("p").post("/api/parents/link").send({ code: "WRONG123" }).expect(400);
  await ctx.as("p").post("/api/parents/link").send({ code: ` ${code.slice(0, 4)}-${code.slice(4).toLowerCase()}` }).expect(201);
  await ctx.as("p2").post("/api/parents/link").send({ code }).expect(400);
  await ctx.as("s").post("/api/sync").send({ items: [{ clientId: "1", type: "progress", at: new Date(), payload: { lessonId: lesson._id, percent: 100 } }] });
  const children = (await ctx.as("p").get("/api/parents/children").expect(200)).body.data;
  assert.equal(children[0].student._id, s.id);
  assert.equal(children[0].summary.completed, 1);
  assert.equal(children[0].summary.streak, 1);
  assert.equal((await ctx.as("p").get("/api/notifications")).body.data[0].type, "child");
  await ctx.as("p2").delete(`/api/parents/links/${children[0].linkId}`).expect(404);
  await ctx.as("s").delete(`/api/parents/links/${children[0].linkId}`).expect(200);
  assert.equal((await ctx.as("p").get("/api/parents/children")).body.data.length, 0);
});

test("link codes cannot be guessed by repeated attempts", async () => {
  await ctx.join("p", "parent");
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await ctx.as("p").post("/api/parents/link").send({ code: "AAAA2222" })).status);
  assert.equal(codes.at(-1), 429);
});

test("admins manage scholarships; expired ones are hidden; reminders arrive once", async () => {
  const admin = ctx.admin();
  const base = { description: "d", provider: "p", status: "published" };
  await admin.post("/api/scholarships").send({ ...base, title: "open-ended" }).expect(201);
  await admin.post("/api/scholarships").send({ ...base, title: "expired", deadline: future(-1) }).expect(201);
  const soon = (await admin.post("/api/scholarships").send({ ...base, title: "soon", deadline: future(2), eligibleClasses: [9] }).expect(201)).body.data;
  const list = (await ctx.http.get("/api/scholarships").expect(200)).body.data;
  assert.deepEqual(list.map((s) => s.title), ["soon", "open-ended"]);
  assert.equal("createdBy" in list[0], false);
  assert.deepEqual((await ctx.http.get("/api/scholarships?classLevel=7")).body.data.map((s) => s.title), ["open-ended"]);

  await admin.patch(`/api/scholarships/${soon._id}`).send({ verificationStatus: "verified" }).expect(400);
  const v = await admin.patch(`/api/scholarships/${soon._id}`).send({ verificationStatus: "verified", sourceUrl: "https://example.org" }).expect(200);
  assert.ok(v.body.data.verifiedAt);
  await admin.patch(`/api/scholarships/${soon._id}`).send({ applicationUrl: "javascript:alert(1)" }).expect(400);

  await ctx.join("s", "student");
  await ctx.as("s").put(`/api/scholarships/${soon._id}/reminder`).expect(200);
  await ctx.as("s").get("/api/notifications");
  await ctx.as("s").get("/api/notifications");
  assert.equal(await Notification.countDocuments({ type: "scholarship" }), 1);
  await admin.delete(`/api/scholarships/${soon._id}`).expect(200);
});

test("tutor contact details stay private and rejected profiles can be resubmitted", async () => {
  await ctx.join("t", "teacher", { verificationStatus: "verified" });
  await ctx.join("s", "student");
  const tutor = (await ctx.as("t").post("/api/tutors").send({
    name: "Karim", district: "Tangail", phone: "01700", address: "House 1", gender: "female", verificationStatus: "verified",
  }).expect(201)).body.data;
  assert.equal(tutor.verificationStatus, "pending");
  const admin = ctx.admin();
  await admin.patch(`/api/tutors/admin/${tutor._id}/status`).send({ status: "published" }).expect(400);
  await admin.patch(`/api/tutors/admin/${tutor._id}/reject`).send({ adminNote: "ছবি দিন" }).expect(200);
  const again = await ctx.as("t").patch("/api/tutors/me").send({ bio: "ok" }).expect(200);
  assert.equal(again.body.data.verificationStatus, "pending");
  await admin.patch(`/api/tutors/admin/${tutor._id}/approve`).expect(200);
  for (const url of ["/api/tutors", `/api/tutors/${tutor._id}`]) {
    const text = JSON.stringify((await ctx.http.get(url).expect(200)).body);
    for (const secret of ["01700", "House 1", "t@example.test"]) assert.ok(!text.includes(secret), `${url} leaks ${secret}`);
  }
  await ctx.http.get(`/api/tutors/${tutor._id}/contact`).expect(401);
  assert.equal((await ctx.as("s").get(`/api/tutors/${tutor._id}/contact`).expect(200)).body.data.phone, "01700");
  assert.equal((await ctx.http.get("/api/tutors?gender=male")).body.data.length, 0);
});

test("reports let an admin hide content", async () => {
  await ctx.join("s", "student");
  const lesson = await ctx.lesson();
  await ctx.as("s").post("/api/reports").send({ targetType: "lesson", targetId: lesson._id, reason: "ভুল তথ্য" }).expect(201);
  const [report] = (await ctx.admin().get("/api/reports").expect(200)).body.data;
  assert.equal(report.target.title, "ভগ্নাংশ");
  await ctx.admin().patch(`/api/reports/${report._id}/resolve`).send({ hide: true }).expect(200);
  await ctx.http.get(`/api/lessons/${lesson._id}`).expect(404);
  assert.equal((await ctx.admin().get("/api/reports")).body.data.length, 0);
});

test("catalog, centers, stats and announcements", async () => {
  const admin = ctx.admin();
  assert.ok((await ctx.http.get("/api/catalog?classLevel=6").expect(200)).body.data.subjects.length > 5);
  const chapter = (await admin.post("/api/catalog/chapters").send({ subjectSlug: "math", classLevel: 7, title: "ভগ্নাংশ", order: 1 }).expect(201)).body.data;
  await admin.post("/api/catalog/chapters").send({ subjectSlug: "math", classLevel: 7, title: "আবার", order: 1 }).expect(409);
  await ctx.lesson({ chapterId: chapter._id });
  await admin.post("/api/lessons").send({ title: "x", classLevel: 8, subject: "math", contentType: "text", body: "x", chapterId: chapter._id }).expect(400);
  await admin.delete(`/api/catalog/chapters/${chapter._id}`).expect(409);
  await admin.patch("/api/catalog/subjects/math").send({ name: "সাধারণ গণিত" }).expect(200);
  const { subjects, counts } = (await ctx.http.get("/api/catalog?classLevel=7")).body.data;
  assert.equal(subjects.find((s) => s.slug === "math").color, "green");
  assert.equal(counts[0].count, 1);

  await admin.post("/api/centers").send({ name: "Library", type: "library", district: "Tangail" }).expect(201);
  assert.equal((await ctx.http.get("/api/centers?district=tangail")).body.data.length, 1);
  await ctx.join("s", "student");
  assert.equal((await admin.post("/api/notifications/announce").send({ title: "ছুটি", role: "student" }).expect(201)).body.data.recipients, 1);
  const { stats } = (await admin.get("/api/admin/stats").expect(200)).body;
  assert.deepEqual([stats.students, stats.publishedLessons], [1, 1]);
  assert.ok((await admin.get("/api/admin/audit")).body.data.length > 0);
  assert.ok(PDF.length);
});
