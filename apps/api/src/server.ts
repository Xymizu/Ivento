import { app } from "./app.js";
import { prisma } from "./db.js";
import { env } from "./env.js";
import { runExpiryJob } from "./orders.js";
import { runEmailJob, runSaleReminderJob } from "./email.js";

const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`API berjalan di http://${env.HOST}:${env.PORT}`);
});

const runJob = () => {
  runExpiryJob().catch((err) => console.error("Job kedaluwarsa gagal:", err));
  runSaleReminderJob()
    .catch((err) => console.error("Job pengingat penjualan gagal:", err))
    .finally(() => {
      runEmailJob().catch((err) => console.error("Job email gagal:", err));
    });
};
runJob();
const job = setInterval(runJob, env.EXPIRY_JOB_INTERVAL_MS);
job.unref();

let shuttingDown = false;
function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(JSON.stringify({ level: "info", message: `Menutup server (${signal})` }));
  clearInterval(job);
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  server.closeIdleConnections();
  server.close(() => {
    void prisma
      .$disconnect()
      .catch((err) => console.error("Gagal menutup koneksi database:", err))
      .finally(() => {
        clearTimeout(force);
        process.exit(0);
      });
  });
}

process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
