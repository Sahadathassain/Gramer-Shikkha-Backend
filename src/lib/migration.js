/** Compares the old and new account stores. Pure: reads nothing and changes nothing. */
const SELF_ROLES = ["student", "parent", "teacher"];
export const maskEmail = (email = "") => email.replace(/^(.).*(@.*)$/, "$1***$2");

export function compareAccounts({ auth, firestore, mongo }) {
  const authById = new Map(auth.map((a) => [a.uid, a]));
  const mongoById = new Map(mongo.map((m) => [m.firebaseUid, m]));
  const old = new Map(firestore.map((f) => [f.uid, f]));
  const who = (uid) => ({ uid, email: maskEmail(authById.get(uid)?.email), emailConfirmed: authById.get(uid)?.emailVerified ?? false });
  const count = (list, key) => list.reduce((n, x) => ({ ...n, [x[key] ?? "none"]: (n[x[key] ?? "none"] ?? 0) + 1 }), {});

  const duplicates = mongo.map((m) => m.firebaseUid).filter((uid, i, all) => all.indexOf(uid) !== i);
  return {
    totals: { firebaseAccounts: auth.length, firestoreProfiles: count(firestore, "role"), mongoProfiles: count(mongo, "role") },
    // Could have been written by the person themselves. Each needs a human decision.
    firestoreAdmins: firestore.filter((f) => f.role === "admin").map((f) => ({ ...who(f.uid), alreadyHasClaim: authById.get(f.uid)?.admin ?? false })),
    claimAdmins: auth.filter((a) => a.admin).map((a) => who(a.uid)),
    mongoAdminsWithoutClaim: mongo.filter((m) => m.role === "admin" && !authById.get(m.firebaseUid)?.admin).map((m) => who(m.firebaseUid)),
    // Approved in MongoDB, possibly by someone who had made themselves an admin.
    verifiedTeachersToConfirm: mongo.filter((m) => m.role === "teacher" && m.verificationStatus === "verified").map((m) => who(m.firebaseUid)),
    teachersToApproveAgain: firestore.filter((f) => f.role === "teacher" && f.verificationStatus === "verified" && !mongoById.has(f.uid)).map((f) => who(f.uid)),
    roleConflicts: firestore.filter((f) => mongoById.has(f.uid) && f.role !== mongoById.get(f.uid).role)
      .map((f) => ({ ...who(f.uid), firestore: f.role ?? "none", mongo: mongoById.get(f.uid).role })),
    unknownRoles: firestore.filter((f) => f.role && f.role !== "admin" && !SELF_ROLES.includes(f.role)).map((f) => who(f.uid)),
    importedOnNextLogin: firestore.filter((f) => SELF_ROLES.includes(f.role) && authById.has(f.uid) && !mongoById.has(f.uid)).length,
    mustChooseRole: auth.filter((a) => !a.admin && !mongoById.has(a.uid) && !SELF_ROLES.includes(old.get(a.uid)?.role)).length,
    profilesWithoutAccount: mongo.filter((m) => !authById.has(m.firebaseUid)).length,
    duplicateMongoProfiles: [...new Set(duplicates)],
  };
}
