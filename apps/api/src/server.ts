import { app } from "./app.js";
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
server.on("close", () => clearInterval(job));
