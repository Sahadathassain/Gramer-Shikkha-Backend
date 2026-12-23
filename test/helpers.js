import { after, before, beforeEach } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import mongoose from "mongoose";
import supertest from "supertest";
import { createApp } from "../src/app.js";
import { verifyDevToken } from "../src/config/devAuth.js";
import User from "../src/models/User.js";

export const token = (uid, { admin = false } = {}) => `dev:${uid}:${uid}${admin ? ":admin" : ""}`;

export function setup(options = {}) {
  const ctx = {};
  before(async () => {
    ctx.mongo = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
    await mongoose.connect(ctx.mongo.getUri());
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
    ctx.http = supertest(createApp({ verifyToken: verifyDevToken, limits: { requests: 100000 }, ...options }));
  });
  beforeEach(() => Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({}))));
  after(async () => {
    await mongoose.disconnect();
    await ctx.mongo.stop();
  });

  /** ctx.as("rahim").get("/api/...") */
  ctx.as = (uid, opts) => {
    const auth = (method) => (url) => ctx.http[method](url).set("Authorization", `Bearer ${token(uid, opts)}`);
    return Object.fromEntries(["get", "post", "put", "patch", "delete"].map((m) => [m, auth(m)]));
  };
  ctx.admin = () => ctx.as("admin1", { admin: true });
  ctx.join = async (uid, role, extra = {}) => {
    await ctx.as(uid).post("/api/users").send({ role }).expect(201);
    return User.findOneAndUpdate({ firebaseUid: uid }, extra, { returnDocument: "after" });
  };
  ctx.lesson = async (extra = {}) => {
    const res = await ctx.admin().post("/api/lessons").send({
      title: "ভগ্নাংশ", classLevel: 7, subject: "math", contentType: "text", body: "পাঠ", ...extra,
    }).expect(201);
    return res.body.data;
  };
  return ctx;
}
export const PDF = Buffer.from("%PDF-1.4\n" + "0123456789".repeat(50));
