import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose from "mongoose";
import { applyOldData, planOldData, readOldData } from "../src/lib/oldData.js";
import { setup } from "./helpers.js";

const ctx = setup();
const id = () => new mongoose.Types.ObjectId();

// Written straight to the database, exactly as the earlier version stored them.
async function earlier(uid, role, { approval, user = {} } = {}) {
  const _id = id();
  const now = new Date("2026-10-01");
  await mongoose.connection.collection("users").insertOne({ _id, firebaseUid: uid, name: uid, email: `${uid}@example.test`, role, createdAt: now, updatedAt: now, ...user });
  if (approval) {
    await mongoose.connection.collection("tutorprofiles").insertOne({ userId: _id, name: uid, district: "বগুড়া", subjects: ["গণিত"], approvalStatus: approval, createdAt: now, updatedAt: now });
  }
  return _id;
}
const convert = async () => {
  const { db } = mongoose.connection;
  return applyOldData(db, planOldData(await readOldData(db)));
};
const me = async (uid) => (await ctx.as(uid).get("/api/users/me").expect(200)).body.data.verificationStatus;
const listed = async () => (await ctx.http.get("/api/tutors").expect(200)).body.data.map((t) => t.name).sort();

test("teachers approved in the earlier version stay approved, and nobody else is", async () => {
  await earlier("approved", "teacher", { approval: "approved" });
  await earlier("older", "teacher", { approval: "approved", user: { verificationStatus: "pending" } });
  await earlier("waiting", "teacher", { approval: "pending" });
  await earlier("refused", "teacher", { approval: "rejected" });
  await earlier("noprofile", "teacher");
  await earlier("suspended", "teacher", { approval: "approved", user: { isActive: false } });
  await earlier("child", "student");
  assert.deepEqual(await listed(), []); // the problem this solves

  assert.equal(await convert(), 12);
  assert.deepEqual(await listed(), ["approved", "older"]);
  assert.deepEqual(await Promise.all(["approved", "older", "waiting", "refused", "noprofile", "child"].map(me)),
    ["verified", "verified", "pending", "rejected", "pending", "verified"]);
  await ctx.as("approved").get("/api/questions/teacher").expect(200);
  await ctx.as("waiting").get("/api/questions/teacher").expect(403);
  const pending = (await ctx.admin().get("/api/admin/teachers/pending").expect(200)).body.teachers.map((t) => t.name).sort();
  assert.deepEqual(pending, ["noprofile", "waiting"]);
  assert.equal(await convert(), 0); // running it again changes nothing
});

test("a decision made after the conversion is not undone by running it again", async () => {
  const _id = await earlier("t", "teacher", { approval: "approved" });
  await convert();
  await ctx.admin().patch(`/api/admin/teachers/${_id}/reject`).send({}).expect(200);
  assert.equal(await convert(), 0);
  assert.deepEqual(await listed(), []);
});

test("contradictions are reported and left alone", async () => {
  const refused = await earlier("refused", "teacher", { approval: "approved", user: { verificationStatus: "rejected" } });
  await earlier("pupil", "student", { approval: "approved", user: { verificationStatus: "verified" } });
  const plan = planOldData(await readOldData(mongoose.connection.db));
  assert.equal(plan.conflicts.length, 2);
  assert.ok(plan.conflicts.some((c) => c._id.equals(refused)));
  assert.equal(await convert(), 0);
  assert.deepEqual(await listed(), []);
});

test("lessons and scholarships saved by the earlier version still open", async () => {
  await earlier("child", "student", { user: { verificationStatus: "verified" } });
  const now = new Date();
  const lesson = { title: "সমীকরণ", classLevel: 8, subject: "গণিত", chapter: "বীজগণিত", contentType: "pdf", contentUrl: "https://example.test/a.pdf", status: "published", createdAt: now, updatedAt: now };
  // Hand-imported lessons used text such as "teacher-001" where an account id belongs.
  await mongoose.connection.collection("lessons").insertMany([
    { ...lesson, _id: id(), teacherId: id() }, { ...lesson, _id: id(), id: "lesson-001", teacherId: "teacher-001" },
  ]);
  await mongoose.connection.collection("scholarships").insertOne({ id: "scholarship-001", title: "বৃত্তি", description: "d", provider: "p", category: "need-based", amount: 5000, amountType: "yearly", eligibility: "সবাই", deadline: "2099-12-31", applicationUrl: "#", status: "published" });
  const lessons = (await ctx.http.get("/api/lessons?classLevel=8&subject=math").expect(200)).body.data;
  assert.equal(lessons.length, 2);
  for (const l of lessons) await ctx.as("child").get(`/api/lessons/${l._id}`).expect(200);
  assert.equal(await convert(), 1);
  assert.equal((await ctx.http.get("/api/scholarships").expect(200)).body.data.length, 1);
});
