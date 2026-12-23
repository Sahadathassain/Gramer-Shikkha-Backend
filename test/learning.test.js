import { randomBytes, randomUUID } from "node:crypto";
import UploadPart from "../src/models/UploadPart.js";
import { PART } from "../src/lib/fileTypes.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import Progress from "../src/models/Progress.js";
import QuizAttempt from "../src/models/QuizAttempt.js";
import Question from "../src/models/Question.js";
import { streak } from "../src/modules/progress.js";
import { PDF, setup } from "./helpers.js";

const ctx = setup();
const upload = (who, purpose, body = PDF) =>
  who.post(`/api/files?purpose=${purpose}&name=a.pdf`).set("Content-Type", "application/octet-stream").send(body);
const quizBody = {
  title: "কুইজ",
  questions: [
    { text: "১+১", options: ["১", "২"], correctIndex: 1 },
    { text: "২+২", options: ["৪", "৫"], correctIndex: 0 },
  ],
};
const item = (clientId, type, payload, at = new Date()) => ({ clientId, type, payload, at });

test("a teacher's lesson is private until approved, and reviewed again after edits", async () => {
  await ctx.join("t", "teacher", { verificationStatus: "verified" });
  await ctx.join("other", "teacher", { verificationStatus: "verified" });
  await ctx.join("s7", "student", { classLevel: 7 });
  await ctx.join("s8", "student", { classLevel: 8 });
  const t = ctx.as("t");
  const file = (await upload(t, "lesson").expect(201)).body.data;
  const lesson = (await t.post("/api/lessons").send({
    title: "ভগ্নাংশ", classLevel: 7, subject: "গণিত", contentType: "pdf", fileIds: [file._id],
  }).expect(201)).body.data;
  assert.equal(lesson.status, "pending");
  await ctx.http.get(`/api/lessons/${lesson._id}`).expect(404);
  await ctx.http.get(`/api/files/${file._id}`).expect(404);
  await ctx.as("s7").get(`/api/files/${file._id}`).expect(404);
  await t.get(`/api/files/${file._id}`).expect(200);

  await ctx.admin().patch(`/api/lessons/admin/${lesson._id}/approve`).expect(200);
  await ctx.admin().patch(`/api/lessons/admin/${lesson._id}/approve`).expect(400);
  await ctx.http.get(`/api/files/${file._id}`).expect(200);
  assert.equal((await ctx.http.get("/api/lessons?classLevel=7&subject=math")).body.data.length, 1);
  assert.equal((await ctx.as("s7").get("/api/notifications")).body.unread, 1);
  assert.equal((await ctx.as("s8").get("/api/notifications")).body.unread, 0);

  await ctx.as("other").patch(`/api/lessons/${lesson._id}`).send({ title: "x" }).expect(403);
  const edited = await t.patch(`/api/lessons/${lesson._id}`).send({ title: "নতুন" }).expect(200);
  assert.deepEqual([edited.body.data.status, edited.body.data.version], ["pending", 2]);
  await ctx.http.get(`/api/lessons/${lesson._id}`).expect(404);
});

test("downloads support ranges and match the manifest checksum", async () => {
  const { createHash } = await import("node:crypto");
  const admin = ctx.admin();
  const file = (await upload(admin, "lesson").expect(201)).body.data;
  const lesson = await ctx.lesson({ contentType: "pdf", fileIds: [file._id] });
  const manifest = (await ctx.http.get(`/api/lessons/${lesson._id}/manifest`).expect(200)).body.data;
  assert.equal(manifest.totalBytes, PDF.length);
  const get = (range) => ctx.http.get(`/api/files/${file._id}`).set("Range", range).buffer(true)
    .parse((res, cb) => { const c = []; res.on("data", (d) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });
  const a = await get("bytes=0-99").expect(206);
  const b = await get("bytes=100-").expect(206);
  assert.equal(a.headers["content-range"], `bytes 0-99/${PDF.length}`);
  const joined = Buffer.concat([a.body, b.body]);
  assert.ok(joined.equals(PDF));
  assert.equal(createHash("sha256").update(joined).digest("hex"), manifest.files[0].sha256);
  assert.ok((await get("bytes=-10").expect(206)).body.equals(PDF.subarray(-10)));
  await get("bytes=99999-").expect(416);
});

test("uploads are checked by content, purpose and owner", async () => {
  await ctx.join("s", "student");
  await ctx.join("t", "teacher", { verificationStatus: "verified" });
  await ctx.join("t2", "teacher", { verificationStatus: "verified" });
  await upload(ctx.as("s"), "lesson").expect(403);
  await upload(ctx.as("t"), "lesson", Buffer.from("<html><script>alert(1)</script></html>")).expect(415);
  await upload(ctx.http, "lesson").expect(401);
  const file = (await upload(ctx.as("t"), "lesson").expect(201)).body.data;
  await ctx.as("t2").post("/api/lessons").send({
    title: "x", classLevel: 7, subject: "math", contentType: "pdf", fileIds: [file._id],
  }).expect(403);
});

test("a large file sent in parts is stored whole, and only for its owner", async () => {
  await ctx.join("s", "student");
  await ctx.join("t", "teacher", { verificationStatus: "verified" });
  await ctx.join("t2", "teacher", { verificationStatus: "verified" });
  const file = Buffer.concat([Buffer.from("%PDF-1.4\n"), randomBytes(PART * 2 + 1234)]);
  const id = randomUUID();
  const part = (who, i, body = file.subarray(i * PART, (i + 1) * PART), purpose = "lesson") =>
    ctx.as(who).put(`/api/files/parts/${id}/${i}?purpose=${purpose}`).set("Content-Type", "application/octet-stream").send(body);
  const finish = (who, parts = 3) => ctx.as(who).post(`/api/files?purpose=lesson&name=big.pdf&upload=${id}&parts=${parts}`);
  await part("s", 0, PDF).expect(403);
  await part("t", 25, PDF).expect(400);
  await part("t", 0, Buffer.alloc(PART + 1)).expect(413);
  await part("t", 2).expect(200); // any order, and a repeated part replaces the first try
  await part("t", 0).expect(200);
  await part("t", 0).expect(200);
  await finish("t").expect(400); // one part is missing
  await part("t", 1).expect(200);
  await finish("t2").expect(400); // someone else's parts
  const saved = (await finish("t").expect(201)).body.data;
  assert.equal(saved.bytes, file.length);
  const back = await ctx.as("t").get(`/api/files/${saved._id}`).buffer(true).parse((res, done) => {
    const all = []; res.on("data", (c) => all.push(c)).on("end", () => done(null, Buffer.concat(all)));
  }).expect(200);
  assert.ok(back.body.equals(file));
  assert.equal(await UploadPart.countDocuments(), 0);
});

test("syncing the same items again changes nothing", async () => {
  await ctx.join("s", "student");
  const s = ctx.as("s");
  const lesson = await ctx.lesson();
  const quiz = (await ctx.admin().put(`/api/quizzes/lesson/${lesson._id}`).send(quizBody).expect(200)).body.data;
  const answers = quiz.questions.map((q, i) => ({ questionId: q._id, selected: i === 0 ? 1 : 1 }));
  const items = [
    item("a1", "progress", { lessonId: lesson._id, percent: 100 }, new Date(Date.now() - 60000)),
    item("a2", "progress", { lessonId: lesson._id, percent: 40 }),
    item("a3", "attempt", { quizId: quiz._id, quizVersion: 1, answers }),
    item("a4", "saved", { lessonId: lesson._id, saved: true }),
    item("a5", "question", { question: "কেন?", subject: "গণিত", classLevel: 7 }),
  ];
  // Twice in a row, then twice at the same moment.
  for (let i = 0; i < 2; i++) {
    const { body } = await s.post("/api/sync").send({ items }).expect(200);
    assert.ok(body.data.every((r) => r.ok), JSON.stringify(body.data));
    assert.deepEqual(body.data[2].data, { correct: 1, total: 2 });
  }
  await Promise.all([s.post("/api/sync").send({ items }), s.post("/api/sync").send({ items })]);
  assert.equal(await QuizAttempt.countDocuments(), 1);
  assert.equal(await Question.countDocuments(), 1);
  const [progress] = await Progress.find();
  assert.equal(await Progress.countDocuments(), 1);
  assert.equal(progress.percent, 100);
  assert.ok(progress.completedAt);
  const state = (await s.get("/api/progress").expect(200)).body.data;
  assert.deepEqual(state.saved, [lesson._id]);
});

test("simultaneous first syncs do not duplicate", async () => {
  await ctx.join("s", "student");
  const lesson = await ctx.lesson();
  const quiz = (await ctx.admin().put(`/api/quizzes/lesson/${lesson._id}`).send(quizBody)).body.data;
  const items = [
    item("p", "progress", { lessonId: lesson._id, percent: 100 }),
    item("q", "attempt", { quizId: quiz._id, quizVersion: 1, answers: [] }),
    item("r", "question", { question: "?", subject: "গণিত", classLevel: 7 }),
  ];
  const all = await Promise.all(Array.from({ length: 5 }, () => ctx.as("s").post("/api/sync").send({ items })));
  for (const res of all) assert.ok(res.body.data.every((r) => r.ok), JSON.stringify(res.body));
  assert.deepEqual([await Progress.countDocuments(), await QuizAttempt.countDocuments(), await Question.countDocuments()], [1, 1, 1]);
});

test("one bad sync item does not block the rest, and future dates are corrected", async () => {
  await ctx.join("s", "student");
  const lesson = await ctx.lesson();
  const { body } = await ctx.as("s").post("/api/sync").send({ items: [
    item("bad", "progress", { lessonId: "64b000000000000000000001", percent: 10 }),
    item("good", "progress", { lessonId: lesson._id, percent: 10 }, new Date("2099-01-01")),
  ] }).expect(200);
  assert.deepEqual(body.data.map((r) => [r.ok, r.retry]), [[false, false], [true, undefined]]);
  assert.ok((await Progress.findOne()).lastStudiedAt <= new Date());
});

test("an offline attempt is scored against the version the student saw", async () => {
  await ctx.join("s", "student");
  const lesson = await ctx.lesson();
  const put = (body) => ctx.admin().put(`/api/quizzes/lesson/${lesson._id}`).send(body).expect(200);
  const v1 = (await put(quizBody)).body.data;
  const flipped = { ...quizBody, questions: quizBody.questions.map((q) => ({ ...q, correctIndex: 1 - q.correctIndex })) };
  const v2 = (await put(flipped)).body.data;
  assert.equal(v2.version, 2);
  const answers = [{ questionId: v1.questions[0]._id, selected: 1 }, { questionId: v1.questions[1]._id, selected: 0 }];
  const { body } = await ctx.as("s").post("/api/sync").send({ items: [item("v1", "attempt", { quizId: v1._id, quizVersion: 1, answers })] });
  assert.deepEqual(body.data[0].data, { correct: 2, total: 2 });
});

test("streaks count consecutive days up to today or yesterday", () => {
  assert.equal(streak(["2026-01-01", "2026-01-02", "2026-01-03"], "2026-01-03"), 3);
  assert.equal(streak(["2026-01-01", "2026-01-02"], "2026-01-03"), 2);
  assert.equal(streak(["2026-01-01"], "2026-01-03"), 0);
  assert.equal(streak([], "2026-01-03"), 0);
});
