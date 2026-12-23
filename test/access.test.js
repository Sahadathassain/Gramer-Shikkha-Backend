import assert from "node:assert/strict";
import { test } from "node:test";
import User from "../src/models/User.js";
import { setup } from "./helpers.js";

const legacy = {
  oldstudent: { role: "student", name: "Old Student" },
  oldteacher: { role: "teacher", verificationStatus: "verified" },
  sneaky: { role: "admin" },
};
const ctx = setup({ readLegacyProfile: async (uid) => legacy[uid] ?? null });

test("every protected route refuses anonymous and wrong-role users", async () => {
  await ctx.join("s", "student");
  await ctx.join("p", "parent");
  await ctx.join("t", "teacher", { verificationStatus: "verified" });
  await ctx.join("newt", "teacher");
  const id = "64b000000000000000000001";
  const adminOnly = [
    ["get", "/api/admin/stats"], ["get", "/api/admin/users"], ["get", "/api/admin/audit"], ["get", "/api/admin/teachers/pending"],
    ["patch", `/api/admin/teachers/${id}/approve`], ["patch", `/api/admin/teachers/${id}/reject`], ["patch", `/api/admin/users/${id}/active`],
    ["get", "/api/lessons/admin/pending"], ["patch", `/api/lessons/admin/${id}/approve`], ["patch", `/api/lessons/admin/${id}/unpublish`],
    ["get", "/api/quizzes/admin/pending"], ["patch", `/api/quizzes/admin/${id}/approve`],
    ["post", "/api/scholarships"], ["patch", `/api/scholarships/${id}`], ["delete", `/api/scholarships/${id}`], ["get", "/api/scholarships/admin/all"],
    ["get", "/api/tutors/admin/pending"], ["patch", `/api/tutors/admin/${id}/approve`], ["patch", `/api/tutors/admin/${id}/status`],
    ["post", "/api/centers"], ["delete", `/api/centers/${id}`], ["get", "/api/reports"], ["patch", `/api/reports/${id}/resolve`],
    ["post", "/api/catalog/subjects"], ["post", "/api/catalog/chapters"], ["post", "/api/notifications/announce"],
  ];
  for (const [method, url] of adminOnly) {
    assert.equal((await ctx.http[method](url).send({})).status, 401, `anonymous ${method} ${url}`);
    for (const uid of ["s", "p", "t"]) assert.equal((await ctx.as(uid)[method](url).send({})).status, 403, `${uid} ${method} ${url}`);
  }
  const others = [
    ["post", "/api/lessons", ["s", "p", "newt"]], ["post", "/api/questions", ["p", "t"]], ["get", "/api/questions/my", ["p", "t"]],
    ["get", "/api/questions/teacher", ["s", "p", "newt"]], ["post", "/api/sync", ["p", "t"]], ["get", "/api/progress", ["p", "t"]],
    ["get", "/api/parents/children", ["s", "t"]], ["post", "/api/parents/code", ["p", "t"]], ["get", "/api/tutors/me", ["s", "p"]],
  ];
  for (const [method, url, uids] of others) {
    assert.equal((await ctx.http[method](url).send({})).status, 401);
    for (const uid of uids) assert.equal((await ctx.as(uid)[method](url).send({})).status, 403, `${uid} ${method} ${url}`);
  }
});

test("a user cannot give themselves a role, a status or another email", async () => {
  await ctx.as("x").post("/api/users").send({ role: "admin" }).expect(400);
  const res = await ctx.as("x").post("/api/users").send({ role: "teacher", email: "victim@example.com", verificationStatus: "verified" }).expect(201);
  assert.equal(res.body.data.email, "x@example.test");
  assert.equal(res.body.data.verificationStatus, "pending");
  await ctx.as("x").patch("/api/users/me").send({ role: "admin", verificationStatus: "verified", isActive: false }).expect(200);
  const user = await User.findOne({ firebaseUid: "x" });
  assert.deepEqual([user.role, user.verificationStatus, user.isActive], ["teacher", "pending", true]);
  await ctx.as("x").post("/api/users").send({ role: "student" }).expect(409);
});

test("legacy Firestore accounts are imported without their privileges", async () => {
  const student = await ctx.as("oldstudent").get("/api/users/me").expect(200);
  assert.equal(student.body.data.role, "student");
  const teacher = await ctx.as("oldteacher").get("/api/users/me").expect(200);
  assert.equal(teacher.body.data.verificationStatus, "pending");
  await ctx.as("sneaky").get("/api/users/me").expect(404);
  await ctx.as("sneaky").get("/api/admin/stats").expect(404);
});

test("the admin claim works, and suspended accounts are locked out", async () => {
  const me = await ctx.admin().get("/api/users/me").expect(200);
  assert.equal(me.body.data.role, "admin");
  const user = await ctx.join("s", "student");
  await ctx.admin().patch(`/api/admin/users/${user.id}/active`).send({ isActive: false }).expect(200);
  await ctx.as("s").get("/api/users/me").expect(403);
  await ctx.admin().patch(`/api/admin/users/${me.body.data._id}/active`).send({ isActive: false }).expect(400);
});

test("users can read only their own profile", async () => {
  await ctx.join("a", "student");
  await ctx.join("b", "student");
  await ctx.as("a").get("/api/users/a").expect(200);
  await ctx.as("a").get("/api/users/b").expect(403);
  await ctx.admin().get("/api/users/b").expect(200);
});

test("bad input gives 400 and unknown routes 404", async () => {
  for (const url of ["/api/lessons/nope", "/api/tutors/nope", "/api/scholarships/nope", "/api/files/nope"]) await ctx.http.get(url).expect(400);
  await ctx.http.get("/api/lessons?search=((((").expect(200);
  await ctx.http.get("/api/missing").expect(404);
  await ctx.http.get("/api/users/me").set("Authorization", "Bearer garbage").expect(401);
  await ctx.http.get("/api/health").expect(200);
});
