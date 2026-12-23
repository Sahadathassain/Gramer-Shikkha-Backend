/**
 * npm run dev:local
 * Runs the whole API on this computer with a temporary database, sample data and
 * development logins. Needs no Firebase or MongoDB account. Data is lost on exit.
 */
import { MongoMemoryServer } from "mongodb-memory-server-core";

process.env.NODE_ENV = "development";
process.env.DEV_AUTH = "true";
const mongo = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
process.env.MONGODB_URI = mongo.getUri("gramer-shikkha-dev"); // always the temporary database, whatever .env says
await import("../server.js");
const { seedSampleData } = await import("./sampleData.js");
await seedSampleData();
console.log("Sample data ready. Logins: student, parent, teacher, newteacher, admin");
