/**
 * Before the rebuild, a teacher's approval was kept only as tutorprofiles.approvalStatus and
 * new accounts had no verificationStatus. The rebuild reads verificationStatus and status, so
 * without this step approved teachers are locked out and waiting ones are in nobody's list.
 * Pure: decides what to fill in, and changes nothing.
 */
const TEXT_DEADLINE = { deadline: { $type: "string", $regex: "^\\d{4}-\\d{2}-\\d{2}$" } };
const STATUS = { approved: "verified", rejected: "rejected", pending: "pending" };

export function planOldData({ users, profiles, directoryEntries = 0, textDeadlines = 0 }) {
  // A profile that already has the new field was converted, or decided on, since. Leave it alone.
  const old = profiles.filter((p) => p.verificationStatus == null);
  const oldByUser = new Map(old.map((p) => [String(p.userId), p]));
  const plan = { users: [], profiles: [], conflicts: [], directoryEntries, textDeadlines };

  for (const user of users) {
    const approval = oldByUser.get(String(user._id))?.approvalStatus;
    const missing = user.verificationStatus == null;
    if (user.role !== "teacher") {
      if (missing) plan.users.push({ _id: user._id, from: null, to: "verified", role: user.role });
    } else if (missing) {
      plan.users.push({ _id: user._id, from: null, to: STATUS[approval] ?? "pending", role: user.role });
    } else if (approval === "approved" && user.verificationStatus === "pending") {
      plan.users.push({ _id: user._id, from: "pending", to: "verified", role: user.role });
    } else if (approval === "approved" && user.verificationStatus === "rejected") {
      plan.conflicts.push({ _id: user._id, reason: "The account was rejected but its tutor profile was approved" });
    }
  }

  const byId = new Map(users.map((u) => [String(u._id), u]));
  const conflicted = new Set(plan.conflicts.map((c) => String(c._id)));
  for (const profile of old) {
    const owner = byId.get(String(profile.userId));
    const approved = profile.approvalStatus === "approved";
    if (approved && owner?.role !== "teacher") {
      plan.conflicts.push({ _id: profile._id, reason: "An approved tutor profile has no teacher account" });
      continue;
    }
    if (conflicted.has(String(profile.userId))) continue;
    plan.profiles.push({
      _id: profile._id,
      from: profile.approvalStatus ?? null,
      set: {
        verificationStatus: STATUS[profile.approvalStatus] ?? "pending",
        // Suspended people must not reappear in the public list.
        status: !approved ? "draft" : owner.isActive === false ? "suspended" : "published",
        verifiedAt: approved ? profile.updatedAt ?? null : null,
      },
    });
  }
  return plan;
}

/** Only fills in what the plan says, and only where nothing changed since it was made. */
export async function applyOldData(db, plan) {
  let changed = 0;
  // Accounts first: if this stops halfway, running it again still finds the unconverted profiles.
  for (const { _id, from, to } of plan.users) {
    changed += (await db.collection("users").updateOne({ _id, verificationStatus: from }, { $set: { verificationStatus: to } })).modifiedCount;
  }
  for (const { _id, from, set } of plan.profiles) {
    changed += (await db.collection("tutorprofiles").updateOne({ _id, approvalStatus: from, verificationStatus: null }, { $set: set })).modifiedCount;
  }
  // Records imported from JSON hold the deadline as text, which date filters never match.
  changed += (await db.collection("scholarships").updateMany(TEXT_DEADLINE, [
    { $set: { deadline: { $toDate: "$deadline" } } },
  ])).modifiedCount;
  return changed;
}

export async function readOldData(db) {
  const [users, profiles, directoryEntries, textDeadlines] = await Promise.all([
    db.collection("users").find({}, { projection: { role: 1, verificationStatus: 1, isActive: 1 } }).toArray(),
    db.collection("tutorprofiles").find({}, { projection: { userId: 1, approvalStatus: 1, verificationStatus: 1, updatedAt: 1 } }).toArray(),
    db.collection("tutors").countDocuments(),
    db.collection("scholarships").countDocuments(TEXT_DEADLINE),
  ]);
  return { users, profiles, directoryEntries, textDeadlines };
}
