const express = require("express");
const cors = require("cors");

const healthRoutes = require("./routes/health.routes");
const notificationRoutes = require("./routes/notification.routes");
const firestoreRoutes = require("./routes/firestore.routes");
const paymentRoutes = require("./routes/payment.routes");
const createTransactionPaymentRoutes = require("./routes/createTransactionPayment.routes");
const boothLockRoutes = require("./routes/boothLock.routes");
const checkTimeoutRoutes = require("./routes/checkTimeout.routes");
const cartItemRoutes = require("./routes/cartItem.routes");
const { notFound, errorHandler } = require("./middleware/error.middleware");

const { backupRouter } = require("./routes/backup.routes");

const { repairBoothLocksRouter } = require("./routes/repairBoothLocks.routes");

const app = express();
app.set('trust proxy', require('./config/trustedProxy').trustedProxies(process.env.TRUSTED_PROXY_CIDRS));

const captureRawBody = (req, res, buf) => {
  if (buf && buf.length) {
    req.rawBody = buf.toString("utf8");
  }
};

app.use(cors({ origin: process.env.CORS_ORIGIN || "*", exposedHeaders: ["X-Session-Token", "X-Request-ID"] }));
app.use('/api', require('./routes/phase1.routes').createPhase1Router(require('./config/mysql').getPool()));
app.use(express.json({ limit: "1mb", verify: captureRawBody }));
app.use(express.urlencoded({ extended: true, verify: captureRawBody }));
app.use(express.text({ type: "*/*", limit: "1mb", verify: captureRawBody }));

app.use("/api/admin/backups", backupRouter());
app.use("/health", healthRoutes);
app.use("/CreateTransactionPayment", createTransactionPaymentRoutes);
app.use("/api/payments/create-transaction", createTransactionPaymentRoutes);
app.use("/CallbackPaymentNotifyURL", paymentRoutes);
app.use("/api/payments/callback", paymentRoutes);
app.use("/CheckTimeout", checkTimeoutRoutes);
app.use("/api/check-timeout", checkTimeoutRoutes);
app.use("/GetCartItem", cartItemRoutes);
app.use("/api/cart-items", cartItemRoutes);
app.use("/api/cart/items", cartItemRoutes);
app.use(
  "/uat/CreateTransactionPayment",
  (req, res, next) => {
    req.databaseProfile = "uat";
    next();
  },
  createTransactionPaymentRoutes
);
app.use(
  "/api/uat/payments/create-transaction",
  (req, res, next) => {
    req.databaseProfile = "uat";
    next();
  },
  createTransactionPaymentRoutes
);
app.use(
  "/uat/CallbackPaymentNotifyURL",
  (req, res, next) => {
    req.databaseProfile = "uat";
    next();
  },
  paymentRoutes
);
app.use(
  "/api/uat/payments/callback",
  (req, res, next) => {
    req.databaseProfile = "uat";
    next();
  },
  paymentRoutes
);
app.use(
  "/uat/CheckTimeout",
  (req, res, next) => {
    req.databaseProfile = "uat";
    next();
  },
  checkTimeoutRoutes
);
app.use(
  "/api/uat/check-timeout",
  (req, res, next) => {
    req.databaseProfile = "uat";
    next();
  },
  checkTimeoutRoutes
);
app.use(
  "/uat/GetCartItem",
  (req, res, next) => {
    req.databaseProfile = "uat";
    next();
  },
  cartItemRoutes
);
app.use(
  "/api/uat/cart-items",
  (req, res, next) => {
    req.databaseProfile = "uat";
    next();
  },
  cartItemRoutes
);
app.use(
  "/api/uat/cart/items",
  (req, res, next) => {
    req.databaseProfile = "uat";
    next();
  },
  cartItemRoutes
);
app.use("/api/notifications", notificationRoutes);
app.use("/api/firestore", firestoreRoutes);
app.use("/api/booth-locks", boothLockRoutes);

app.use("/api/RepairBoothLocks", repairBoothLocksRouter());

app.use(notFound);
app.use(errorHandler);

module.exports = app;
