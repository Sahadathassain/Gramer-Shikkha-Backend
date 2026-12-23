import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import Question from "../src/models/Question.js";
import TutorProfile from "../src/models/TutorProfile.js";
import User from "../src/models/User.js";
import { createApp } from "../src/app.js";
import { verifyDevToken } from "../src/config/devAuth.js";
import supertest from "supertest";
import { PDF, setup, token } from "./helpers.js";

const ctx = setup();
const bearer = (uid) => ["Authorization", `Bearer ${token(uid)}`];
const tutor = { name: "T", district: "রংপুর", phone: "0170", subjects: ["গণিত"], teachingMode: ["home"] };
const publishedTutor = async (uid = "t") => {
  const teacher = await ctx.join(uid, "teacher", { verificationStatus: "verified" });
  const { body } = await ctx.as(uid).post("/api/tutors").send(tutor).expect(201);
  await ctx.admin().patch(`/api/tutors/admin/${body.data._id}/approve`).send({}).expect(200);
  return { teacher, id: body.data._id };
};

// Reads the route list from the source, so a new route fails here until it is classified.
const MOUNTS = { progress: { progressRouter: "/api/progress", syncRouter: "/api/sync" } };
function routes() {
  const dir = new URL("../src/modules/", import.meta.url);
  return readdirSync(dir).flatMap((file) => {
    const name = file.replace(".js", "");
    const source = readFileSync(new URL(file, dir), "utf8");
    return [...source.matchAll(/^\s*(\w*[rR]outer)\.(get|post|put|patch|delete)\(\s*"([^"]+)"/gm)].map(([, router, method, path]) => {
      const base = MOUNTS[name]?.[router] ?? `/api/${name}`;
      return `${method} ${base}${path === "/" ? "" : path}`;
    });
  });
}
const PUBLIC = new Set([
  "get /api/catalog", "get /api/centers", "get /api/files/:id", "get /api/lessons", "get /api/lessons/:id",
  "get /api/lessons/:id/manifest", "get /api/quizzes", "get /api/scholarships", "get /api/scholarships/:id",
  "get /api/tutors", "get /api/tutors/:id",
]);
const ADMIN = (route) =>
  /\/admin(\/|$)/.test(route) || /^(post|patch|delete) \/api\/(catalog|centers|scholarships)(\/|$)/.test(route) && !route.includes("reminder") ||
  ["post /api/notifications/announce", "get /api/reports", "patch /api/reports/:id/resolve"].includes(route);
const TEACHER = new Set([
  "get /api/questions/teacher", "patch /api/questions/:id/answer", "post /api/lessons", "patch /api/lessons/:id", "put /api/quizzes/lesson/:lessonId",
]);

test("every route in the source is protected as intended", async () => {
  await ctx.join("s", "student");
  await ctx.join("p", "parent");
  await ctx.join("pending", "teacher");
  await ctx.join("t", "teacher", { verificationStatus: "verified" });
  await User.create({ firebaseUid: "old-admin", name: "x", role: "admin" }); // stored role, no claim
  const all = routes();
  assert.ok(all.length > 65, `found only ${all.length} routes`);
  assert.ok(all.filter(ADMIN).length > 30);
  const call = (route, who) => {
    const [method, path] = route.split(" ");
    const request = ctx.http[method](path.replace(/:\w+/g, "507f1f77bcf86cd799439011"));
    return who ? request.set(...bearer(who)) : request;
  };
  for (const route of all) {
    const anonymous = (await call(route)).status;
    if (PUBLIC.has(route)) { assert.notEqual(anonymous, 401, route); continue; }
    assert.equal(anonymous, 401, `anonymous ${route}`);
    if (ADMIN(route)) for (const who of ["s", "p", "pending", "t", "old-admin"]) assert.equal((await call(route, who)).status, 403, `${who} ${route}`);
    if (TEACHER.has(route)) for (const who of ["s", "p", "pending"]) assert.equal((await call(route, who)).status, 403, `${who} ${route}`);
  }
});

test("only the Firebase claim makes an admin; a stored role does not", async () => {
  await User.create({ firebaseUid: "old-admin", name: "x", role: "admin" });
  await ctx.as("old-admin").get("/api/admin/stats").expect(403);
  const me = await ctx.as("old-admin").get("/api/users/me").expect(200);
  assert.notEqual(me.body.data.role, "admin");
});

test("suspending or rejecting a teacher takes down their tutor profile", async () => {
  await ctx.join("s", "student");
  for (const [uid, act] of [
    ["t1", (id) => ctx.admin().patch(`/api/admin/users/${id}/active`).send({ isActive: false })],
    ["t2", (id) => ctx.admin().patch(`/api/admin/teachers/${id}/reject`).send({})],
  ]) {
    const { teacher, id } = await publishedTutor(uid);
    await ctx.http.get(`/api/tutors/${id}`).expect(200);
    await act(teacher.id).expect(200);
    await ctx.http.get(`/api/tutors/${id}`).expect(404);
    await ctx.as("s").get(`/api/tutors/${id}/contact`).expect(404);
  }
});

test("a tutor cannot be published before the teacher account is verified", async () => {
  await ctx.join("t", "teacher");
  const { body } = await ctx.as("t").post("/api/tutors").send(tutor).expect(201);
  await ctx.admin().patch(`/api/tutors/admin/${body.data._id}/approve`).send({}).expect(400);
  assert.equal((await TutorProfile.findById(body.data._id)).status, "draft");
});

test("an answer hidden by an admin is no longer sent to the student", async () => {
  await ctx.join("s", "student");
  await ctx.join("t", "teacher", { verificationStatus: "verified" });
  const { body } = await ctx.as("s").post("/api/questions").send({ question: "?", subject: "গণিত", classLevel: "7" }).expect(201);
  await ctx.as("t").patch(`/api/questions/${body.question._id}/answer`).send({ answer: "harmful" }).expect(200);
  await Question.updateOne({ _id: body.question._id }, { isHidden: true });
  const mine = await ctx.as("s").get("/api/questions/my").expect(200);
  assert.ok(!JSON.stringify(mine.body).includes("harmful"));
});

test("an admin approves exactly the version they looked at", async () => {
  await ctx.join("t", "teacher", { verificationStatus: "verified" });
  const { body } = await ctx.as("t").post("/api/lessons").send({ title: "A", classLevel: 7, subject: "math", contentType: "text", body: "good" }).expect(201);
  const lesson = body.data;
  await ctx.as("t").patch(`/api/lessons/${lesson._id}`).send({ body: "swapped" }).expect(200);
  await ctx.admin().patch(`/api/lessons/admin/${lesson._id}/approve`).send({ version: lesson.version }).expect(409);
  await ctx.admin().patch(`/api/lessons/admin/${lesson._id}/approve`).send({ version: lesson.version + 1 }).expect(200);
});

test("a teacher waiting for approval cannot use reports to look for questions", async () => {
  await ctx.join("s", "student");
  await ctx.join("t", "teacher");
  const { body } = await ctx.as("s").post("/api/questions").send({ question: "?", subject: "গণিত", classLevel: "7" }).expect(201);
  await ctx.as("t").post("/api/reports").send({ targetType: "question", targetId: body.question._id, reason: "x" }).expect(404);
});

test("if old accounts cannot be read, nobody is given a new role by mistake", async () => {
  const http = supertest(createApp({ verifyToken: verifyDevToken, readLegacyProfile: async () => { throw new Error("down"); } }));
  await http.get("/api/users/me").set(...bearer("x")).expect(503);
  await http.post("/api/users").set(...bearer("x")).send({ role: "student" }).expect(503);
  assert.equal(await User.countDocuments(), 0);
});

test("admins can see whether an email address was confirmed", async () => {
  let verified = false;
  const http = supertest(createApp({ verifyToken: async (t) => ({ ...(await verifyDevToken(t)), emailVerified: verified }) }));
  await http.post("/api/users").set(...bearer("x")).send({ role: "teacher" }).expect(201);
  assert.equal((await User.findOne()).emailVerified, false);
  verified = true;
  await http.get("/api/users/me").set(...bearer("x")).expect(200);
  assert.equal((await User.findOne()).emailVerified, true);
});

test("uploads, questions and contact lookups are limited per person", async () => {
  const http = supertest(createApp({ verifyToken: verifyDevToken, limits: { requests: 100000, uploads: 2, contacts: 2 } }));
  const { id } = await publishedTutor();
  await ctx.join("s", "student");
  const upload = () => http.post("/api/files?purpose=question").set(...bearer("s")).set("Content-Type", "application/pdf").send(PDF);
  const contact = () => http.get(`/api/tutors/${id}/contact`).set(...bearer("s"));
  for (const run of [upload, contact]) {
    for (let i = 0; i < 2; i++) assert.ok((await run()).status < 300);
    assert.equal((await run()).status, 429);
  }
  const items = Array.from({ length: 40 }, (_, i) => ({ clientId: `q${i}`, type: "question", at: new Date(), payload: { question: "?", subject: "গণিত", classLevel: "7" } }));
  const { body } = await http.post("/api/sync").set(...bearer("s")).send({ items }).expect(200);
  assert.ok(body.data.some((r) => !r.ok && r.retry), "extra questions wait for tomorrow instead of being lost");
  assert.ok((await Question.countDocuments()) <= 30);
});
