import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import { redis } from "./config/redis";
import { errorHandler } from "./core/middlewares/errorHandler";
import { accessRecord, requestContext } from "./core/middlewares/requestContext";
import { v1Router } from "./router/v1";
import { publicSignRouter } from "./modules/public/publicSign.routes";

export const app = express();

if (process.env.TRUST_PROXY === "true") {
  // Trust only private/loopback proxy hops. Public client addresses then come
  // from the proxy-managed X-Forwarded-For chain instead of arbitrary headers.
  app.set("trust proxy", "loopback, linklocal, uniquelocal");
}

app.use(requestContext);
app.use(morgan<express.Request, express.Response>((_tokens, req, res) => accessRecord(req, res)));

// Security headers
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        frameSrc: ["'self'", 'http://localhost:3000'],
        frameAncestors: ["'self'", 'http://localhost:3000'],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  })
);

// CORS configuration
const allowedOrigins = env.CORS_ORIGIN 
  ? env.CORS_ORIGIN.split(',').map(o => o.trim())
  : ['http://localhost:3000'];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, Postman, etc.)
      if (!origin) return callback(null, true);
      
      if (allowedOrigins.includes('*') && env.NODE_ENV !== 'production') {
        callback(null, true);
        return;
      }
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Cache-Control', 'Pragma', 'Expires'],
  })
);
app.use(express.json({ limit: "25mb" }));


app.get("/health", async (_req, res) => {
  try {
    await Promise.all([prisma.$queryRaw`SELECT 1`, redis.ping()]);
    res.json({ success: true, data: { status: "ok" } });
  } catch {
    res.status(503).json({ success: false, data: { status: "unavailable" } });
  }
});

app.use("/api/v1", v1Router);
app.use("/public/sign", publicSignRouter);
app.use(errorHandler);
