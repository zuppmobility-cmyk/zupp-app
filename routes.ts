import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertRideSchema, insertUserSchema, insertServiceZoneSchema, insertTurboRuleSchema, insertNegotiationSchema, defaultPricing, defaultTurboConfig, driverPlans, founderConfig, referralConfig, bonusConfig } from "@shared/schema";
import { z } from "zod";
import multer from "multer";
import path from "path";
import express from "express";
import { getSecurityEvents, getBlockedIps, unblockIp, manualBlockIp, adminLimiter, rideLimiter } from "./security";
import { setDriverLocation, getDriverLocation, removeDriverLocation, isRedisConnected } from "./redis";
import { publishRideRequest, getQueueStats, isQueueConnected } from "./queue";
import { hashPassword, verifyPassword, signToken, verifyToken, extractToken } from "./auth";
import { uploadToS3, generatePresignedUploadUrl, isS3Configured, getS3Status } from "./s3";
import { insertPaymentSchema } from "@shared/schema";
import fs from "fs";
import os from "os";

const uploadsDir = path.join(process.cwd(), "uploads");
const multerStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});
const upload = multer({
  storage: multerStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = /\.(jpg|jpeg|png|gif|webp|svg|mp4|mov|avi|webm)$/i;
    if (allowed.test(path.extname(file.originalname))) {
      cb(null, true);
    } else {
      cb(new Error("Tipo de arquivo não permitido"));
    }
  },
});

function sanitizeUser(user: any) {
  if (!user) return user;
  const { passwordHash: _, ...safe } = user;
  return safe;
}

function sanitizeUsers(users: any[]) {
  return users.map(sanitizeUser);
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  app.use("/uploads", express.static(uploadsDir));

  async function getTurboStatus() {
    const activeRules = await storage.getActiveTurboRules();
    const now = new Date();
    const brasiliaOffset = -3;
    const utcHours = now.getUTCHours();
    const currentHour = (utcHours + brasiliaOffset + 24) % 24;
    const utcDay = now.getUTCDay();
    const currentDay = (utcHours + brasiliaOffset < 0) ? (utcDay + 6) % 7 : utcDay;

    let matchedRule: { name: string; discountPercent: number; platformShare: number } | null = null;

    for (const rule of activeRules) {
      const dayMatch = rule.dayOfWeek === "all" || rule.dayOfWeek.split(",").map(d => parseInt(d.trim())).includes(currentDay);
      if (!dayMatch) continue;

      let hourMatch = false;
      if (rule.startHour <= rule.endHour) {
        hourMatch = currentHour >= rule.startHour && currentHour < rule.endHour;
      } else {
        hourMatch = currentHour >= rule.startHour || currentHour < rule.endHour;
      }

      if (hourMatch) {
        matchedRule = { name: rule.name, discountPercent: rule.discountPercent, platformShare: rule.platformShare };
        break;
      }
    }

    const turboConfig = (await storage.getSettings("turboConfig")) || defaultTurboConfig;
    const drivers = await storage.getDrivers();
    const driversOnline = drivers.filter(d => d.isOnline).length;

    const allRides = await storage.getAllRides();
    const fiveMinAgo = new Date(now.getTime() - 5 * 60 * 1000);
    const recentRides = allRides.filter(r => r.createdAt && new Date(r.createdAt) >= fiveMinAgo).length;
    const ridesPerMinute = recentRides / 5;

    let turboActive = !!matchedRule;
    let discountPercent = matchedRule?.discountPercent || 0;
    let platformShare = matchedRule?.platformShare || 0;
    let ruleName = matchedRule?.name || null;
    let surgeActive = false;
    let surgePercent = 0;
    let triggerReason = matchedRule ? "scheduled_rule" : "none";

    if (!turboActive && turboConfig.autoTriggerEnabled) {
      if (driversOnline > turboConfig.minDriversOnline && ridesPerMinute < turboConfig.maxRidesPerMinute) {
        turboActive = true;
        discountPercent = 10;
        platformShare = 50;
        ruleName = "Auto-Turbo";
        triggerReason = "auto_trigger";
      }
    }

    if (!turboActive && turboConfig.surgeEnabled) {
      if (driversOnline < turboConfig.minDriversForSurge) {
        surgeActive = true;
        surgePercent = turboConfig.surgePercent || 15;
      }
    }

    if (!turboActive && !surgeActive) triggerReason = "none";
    if (surgeActive) triggerReason = "surge";

    const totalDrivers = drivers.length;
    return {
      turboActive, discountPercent, platformShare, ruleName, surgeActive, surgePercent,
      realtime: {
        driversOnline,
        totalDrivers,
        ridesPerMinute: Math.round(ridesPerMinute * 10) / 10,
        recentRides,
        currentHour,
        currentDay,
        triggerReason,
        timestamp: now.toISOString(),
      }
    };
  }

  app.get("/api/users/:id", async (req, res) => {
    const user = await storage.getUser(req.params.id);
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(sanitizeUser(user));
  });

  app.get("/api/users/email/:email", async (req, res) => {
    const user = await storage.getUserByEmail(req.params.email);
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(sanitizeUser(user));
  });

  // Self-registration for new passengers and drivers
  app.post("/api/auth/register", async (req, res) => {
    try {
      const { name, email, phone, password, role, cnh, vehiclePlate, vehicleModel, vehicleColor, vehicleYear } = req.body;
      if (!name || !email || !phone || !password) {
        return res.status(400).json({ error: "Preencha nome, email, telefone e senha" });
      }
      if (!["passenger", "driver"].includes(role)) {
        return res.status(400).json({ error: "Tipo de conta inválido" });
      }
      if (password.length < 6) {
        return res.status(400).json({ error: "Senha deve ter pelo menos 6 caracteres" });
      }

      // Check for existing email
      const existing = await storage.getUserByEmail(email.toLowerCase().trim());
      if (existing) {
        return res.status(409).json({ error: "Este e-mail já está cadastrado" });
      }

      const hashed = await hashPassword(password);

      const user = await storage.createUser({
        name: name.trim(),
        email: email.toLowerCase().trim(),
        phone: phone.trim(),
        role,
        passwordHash: hashed,
        documentStatus: role === "driver" ? "pending" : "approved",
        isOnline: false,
      });

      // For drivers, create vehicle record if details provided
      if (role === "driver" && vehiclePlate && vehicleModel) {
        await storage.createVehicle({
          driverId: user.id,
          model: vehicleModel,
          licensePlate: vehiclePlate.toUpperCase(),
          color: vehicleColor || "Não informado",
          type: "economy",
        });
        if (cnh) {
          await storage.updateUser(user.id, { documentCnh: cnh });
        }
      }

      const token = signToken({ userId: user.id, role: user.role });
      const { passwordHash: _, ...safeUser } = user as any;
      res.json({ token, user: safeUser, message: role === "driver" ? "Cadastro enviado! Aguarde aprovação do admin." : "Conta criada com sucesso!" });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/driver/register", async (req, res) => {
    try {
      const {
        name, email, phone, cpf, cnh, vehiclePlate, vehicleModel,
        documentCnhUrl, documentVehicleUrl, documentNadaConstaUrl, documentSelfieUrl,
      } = req.body;
      if (!name || !email || !phone || !cpf || !cnh || !vehiclePlate || !vehicleModel) {
        return res.status(400).json({ error: "Preencha todos os campos obrigatórios" });
      }
      if (!documentCnhUrl || !documentVehicleUrl || !documentNadaConstaUrl || !documentSelfieUrl) {
        return res.status(400).json({ error: "Envie todos os documentos obrigatórios: CNH, CRLV, Nada Consta e Selfie" });
      }
      const user = await storage.createUser({
        name,
        email,
        phone,
        role: "driver",
        isOnline: false,
        documentStatus: "pending",
        documentCnh: cnh,
        documentVehicle: vehiclePlate,
        documentCnhUrl,
        documentVehicleUrl,
        documentNadaConstaUrl,
        documentSelfieUrl,
        documentNadaConstaStatus: "pending",
      });
      await storage.createVehicle({
        driverId: user.id,
        model: vehicleModel,
        plate: vehiclePlate,
        color: "",
        year: new Date().getFullYear(),
      });
      res.json({ success: true, userId: user.id, message: "Cadastro enviado para aprovação" });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/users", async (req, res) => {
    try {
      const data = insertUserSchema.parse(req.body);
      const user = await storage.createUser(data);
      res.json(user);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch("/api/users/:id", async (req, res) => {
    try {
      const user = await storage.updateUser(req.params.id, req.body);
      if (!user) return res.status(404).json({ error: "User not found" });
      res.json(user);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/drivers", async (req, res) => {
    const drivers = await storage.getDrivers();
    res.json(sanitizeUsers(drivers));
  });

  app.get("/api/users", async (req, res) => {
    const all = await storage.getAllUsers();
    res.json(sanitizeUsers(all));
  });

  app.get("/api/vehicles/:driverId", async (req, res) => {
    const vehicle = await storage.getVehicle(req.params.driverId);
    if (!vehicle) return res.status(404).json({ error: "Vehicle not found" });
    res.json(vehicle);
  });

  app.post("/api/vehicles/:driverId", async (req, res) => {
    try {
      const vehicle = await storage.upsertVehicle(req.params.driverId, req.body);
      res.json(vehicle);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/rides/pending", async (req, res) => {
    const pending = await storage.getPendingRides();
    res.json(pending);
  });

  app.get("/api/rides/:id", async (req, res) => {
    const ride = await storage.getRide(req.params.id);
    if (!ride) return res.status(404).json({ error: "Ride not found" });
    res.json(ride);
  });

  app.get("/api/rides/passenger/:passengerId", async (req, res) => {
    const rides = await storage.getRidesByPassenger(req.params.passengerId);
    res.json(rides);
  });

  app.get("/api/rides/driver/:driverId", async (req, res) => {
    const rides = await storage.getRidesByDriver(req.params.driverId);
    res.json(rides);
  });

  app.get("/api/rides/active/passenger/:passengerId", async (req, res) => {
    const ride = await storage.getActiveRideByPassenger(req.params.passengerId);
    if (ride && ride.createdAt) {
      const ageMs = Date.now() - new Date(ride.createdAt).getTime();
      const staleThresholdMs = 30 * 60 * 1000;
      if (ageMs > staleThresholdMs && ["searching", "matched", "arriving", "in_progress"].includes(ride.status)) {
        await storage.updateRide(ride.id, { status: "completed", paymentStatus: "paid", completedAt: new Date() });
        return res.json(null);
      }
    }
    res.json(ride || null);
  });

  app.get("/api/rides/active/driver/:driverId", async (req, res) => {
    const ride = await storage.getActiveRideByDriver(req.params.driverId);
    res.json(ride || null);
  });

  app.post("/api/rides", async (req, res) => {
    try {
      const { origin, destination, vehicleType, passengerId, paymentMethod, lat, lng } = req.body;
      if (!origin || !destination || !vehicleType || !passengerId) {
        return res.status(400).json({ error: "Missing required fields" });
      }

      const activeZones = await storage.getActiveServiceZones();
      if (activeZones.length > 0) {
        const hasCoords = lat != null && lng != null && typeof lat === "number" && typeof lng === "number";
        if (!hasCoords) {
          return res.status(400).json({ error: "Localização GPS obrigatória quando há zonas de serviço ativas. Permita o acesso à localização no navegador." });
        }
        const inZone = activeZones.find(z => {
          const dist = haversineKm(lat, lng, z.centerLat, z.centerLng);
          return dist <= z.radiusKm;
        });
        if (!inZone) {
          return res.status(403).json({ error: "Você está fora da área de cobertura do Zupp. O serviço não está disponível na sua localização." });
        }
      }

      const pricing = (await storage.getSettings("pricing")) || defaultPricing;
      const distance = Math.random() * 20 + 2;
      const duration = Math.round(distance * 2.5 + Math.random() * 5);
      const mult = pricing.multipliers?.[vehicleType] || 1;
      const rawFare = pricing.baseFare + pricing.perKm * distance * mult + pricing.perMin * duration;
      const feePercent = pricing.platformFeePercent ?? 0.03;
      const feeMin = pricing.platformFeeMin ?? 1.0;
      const feeMax = pricing.platformFeeMax ?? 2.0;
      const platformFee = Math.min(feeMax, Math.max(feeMin, rawFare * feePercent));
      let fare = Math.round((rawFare + platformFee) * 100) / 100;

      const turboStatus = await getTurboStatus();
      if (turboStatus.turboActive) {
        const totalDiscount = fare * turboStatus.discountPercent / 100;
        fare = Math.round((fare - totalDiscount) * 100) / 100;
      } else if (turboStatus.surgeActive) {
        fare = Math.round(fare * (1 + turboStatus.surgePercent / 100) * 100) / 100;
      }

      let creditsApplied = 0;
      const creditIdsUsed: string[] = [];
      const availableCredits = await storage.getAvailableCredits(passengerId);
      let remainingFare = fare;
      for (const credit of availableCredits) {
        if (remainingFare <= 0) break;
        const discount = Math.min(credit.amount, remainingFare);
        creditsApplied += discount;
        remainingFare -= discount;
        creditIdsUsed.push(credit.id);
      }
      if (creditsApplied > 0) {
        fare = Math.round(Math.max(fare - creditsApplied, 0) * 100) / 100;
      }

      const ride = await storage.createRide({
        passengerId,
        driverId: null,
        origin,
        destination,
        status: "searching",
        vehicleType,
        fare,
        distance: Math.round(distance * 10) / 10,
        duration,
        paymentMethod: paymentMethod || "cash",
        paymentStatus: "pending",
      });

      // Publicar corrida na fila SQS (ou fallback em memória)
      publishRideRequest({
        rideId: ride.id,
        passengerId,
        origin,
        destination,
        vehicleType,
        paymentMethod: paymentMethod || "cash",
        fare,
        createdAt: new Date().toISOString(),
      }).catch(err => console.warn("[Queue] Falha ao publicar corrida:", err));

      for (const creditId of creditIdsUsed) {
        await storage.updateUserCredit(creditId, {
          status: "used",
          usedInRideId: ride.id,
        } as any);
      }

      setTimeout(async () => {
        const drivers = await storage.getDrivers();
        const available = drivers.filter(d => d.isOnline && d.documentStatus === "approved" && !d.isBlocked);
        if (available.length > 0) {
          const driver = available[Math.floor(Math.random() * available.length)];
          await storage.updateRide(ride.id, { status: "matched", driverId: driver.id });
          setTimeout(async () => {
            await storage.updateRide(ride.id, { status: "arriving" });
            setTimeout(async () => {
              await storage.updateRide(ride.id, { status: "in_progress" });
              setTimeout(async () => {
                const completedRide = await storage.updateRide(ride.id, {
                  status: "completed",
                  paymentStatus: "paid",
                  completedAt: new Date(),
                });

                if (completedRide) {
                  try {
                    const fare = completedRide.fare || 0;
                    const passId = completedRide.passengerId;

                    // Increment driver's monthly ride count and apply commission escalation for Pro plan
                    if (completedRide.driverId) {
                      const driverSub = await storage.getDriverSubscription(completedRide.driverId);
                      const driver = await storage.getUser(completedRide.driverId);

                      // --- Commission & earnings calculation ---
                      let commissionRate = 0.03; // default 3%
                      if (driverSub && driverSub.status === "active") {
                        const newCount = (driverSub.monthlyRidesUsed || 0) + 1;
                        const proPlan = driverPlans.find(p => p.id === "pro");
                        const isPro = driverSub.planName === "Pro";
                        const threshold = (proPlan as any)?.rideThreshold ?? 150;
                        const afterRate = (proPlan as any)?.commissionAfterLimit ?? 7;
                        // If Pro plan and crosses threshold, bump commission rate
                        if (isPro && newCount > threshold) {
                          commissionRate = afterRate / 100;
                          await storage.updateSubscription(driverSub.id, {
                            monthlyRidesUsed: newCount,
                            notes: `Plano Pro — taxa elevada para ${afterRate}% (acima de ${threshold} corridas/mês)`,
                          });
                        } else {
                          await storage.updateSubscription(driverSub.id, { monthlyRidesUsed: newCount });
                        }
                      }

                      const comissao = Math.round(fare * commissionRate * 100) / 100;
                      const valorMotorista = Math.round((fare - comissao) * 100) / 100;

                      // Store comissao/valorMotorista in ride record
                      await storage.updateRide(completedRide.id, { comissao, valorMotorista } as any);

                      // Update driver financials with wallet transaction log
                      if (driver) {
                        const payMethod = completedRide.paymentMethod || "cash";
                        const currentSaldo = driver.saldo ?? 0;
                        const currentDevedor = driver.saldoDevedor ?? 0;

                        if (payMethod === "cash") {
                          // Driver collected cash directly → owes commission to platform
                          const newDevedor = Math.round((currentDevedor + comissao) * 100) / 100;
                          await storage.updateUser(driver.id, { saldoDevedor: newDevedor } as any);
                          await storage.createWalletTransaction({
                            driverId: driver.id,
                            type: "debt_cash",
                            amount: -comissao,
                            description: `Comissão corrida #${completedRide.id.slice(-6)} (dinheiro) — você ficou com R$${fare.toFixed(2)}`,
                            rideId: completedRide.id,
                            balanceBefore: currentSaldo,
                            debtBefore: currentDevedor,
                            balanceAfter: currentSaldo,
                            debtAfter: newDevedor,
                          });
                        } else {
                          // Platform received payment → credit driver, auto-settle debt
                          let newSaldo = currentSaldo;
                          let newDevedor = currentDevedor;
                          let txDescription = "";

                          if (currentDevedor > 0) {
                            // Auto-settle: deduct outstanding debt from this earning first
                            if (valorMotorista >= currentDevedor) {
                              // Earning covers entire debt
                              newSaldo = Math.round((currentSaldo + valorMotorista - currentDevedor) * 100) / 100;
                              newDevedor = 0;
                              txDescription = `Corrida #${completedRide.id.slice(-6)} (${payMethod}) — R$${valorMotorista.toFixed(2)} recebido, dívida R$${currentDevedor.toFixed(2)} quitada`;
                            } else {
                              // Earning partially covers debt
                              newDevedor = Math.round((currentDevedor - valorMotorista) * 100) / 100;
                              newSaldo = currentSaldo;
                              txDescription = `Corrida #${completedRide.id.slice(-6)} (${payMethod}) — R$${valorMotorista.toFixed(2)} abateu dívida (saldo devedor: R$${newDevedor.toFixed(2)})`;
                            }
                            await storage.createWalletTransaction({
                              driverId: driver.id,
                              type: "debt_settled",
                              amount: valorMotorista,
                              description: txDescription,
                              rideId: completedRide.id,
                              balanceBefore: currentSaldo,
                              debtBefore: currentDevedor,
                              balanceAfter: newSaldo,
                              debtAfter: newDevedor,
                            });
                          } else {
                            // No debt — full credit to balance
                            newSaldo = Math.round((currentSaldo + valorMotorista) * 100) / 100;
                            txDescription = `Corrida #${completedRide.id.slice(-6)} (${payMethod}) — ganhou R$${valorMotorista.toFixed(2)}`;
                            await storage.createWalletTransaction({
                              driverId: driver.id,
                              type: payMethod === "pix" ? "earning_pix" : "earning_card",
                              amount: valorMotorista,
                              description: txDescription,
                              rideId: completedRide.id,
                              balanceBefore: currentSaldo,
                              debtBefore: currentDevedor,
                              balanceAfter: newSaldo,
                              debtAfter: 0,
                            });
                          }

                          await storage.updateUser(driver.id, {
                            saldo: newSaldo,
                            saldoDevedor: newDevedor,
                          } as any);
                        }

                        // Block driver if debt exceeds limit
                        const updatedDriver = await storage.getUser(driver.id);
                        if (updatedDriver) {
                          const debtLimit = updatedDriver.limiteDevedor ?? 50;
                          if ((updatedDriver.saldoDevedor ?? 0) >= debtLimit && !updatedDriver.isBlocked) {
                            await storage.updateUser(driver.id, {
                              isBlocked: true,
                              blockedReason: `Saldo devedor atingiu o limite de R$${debtLimit.toFixed(2)}. Regularize para continuar rodando.`,
                            } as any);
                          }
                        }
                      }
                    }

                    if (fare >= bonusConfig.welcomeBonus.minRideFare) {
                      const userCreds = await storage.getUserCredits(passId);
                      const lockedCreds = userCreds
                        .filter(c => c.status === "locked")
                        .sort((a, b) => new Date(a.createdAt!).getTime() - new Date(b.createdAt!).getTime());

                      if (lockedCreds.length > 0) {
                        const cred = lockedCreds[0];
                        const newCompleted = (cred.ridesCompleted || 0) + 1;
                        if (newCompleted >= cred.ridesRequired) {
                          await storage.updateUserCredit(cred.id, {
                            status: "unlocked",
                            ridesCompleted: newCompleted,
                            unlockedAfterRideId: completedRide.id,
                          } as any);
                        } else {
                          await storage.updateUserCredit(cred.id, {
                            ridesCompleted: newCompleted,
                          } as any);
                        }
                      }
                    }

                    const pendingAsReferred = (await storage.getReferralsByReferred(passId))
                      .filter(r => r.status === "pending");

                    for (const ref of pendingAsReferred) {
                      const completedCount = await storage.getCompletedRideCount(passId);
                      if (completedCount >= referralConfig.ridesRequiredToUnlock && fare >= referralConfig.minRideFareForBonus) {
                        const now = new Date();
                        const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
                        const referrerReferrals = await storage.getReferralsByUser(ref.referrerUserId);
                        const monthlyCredited = referrerReferrals.filter(
                          r => r.status === "credited" && r.creditedAt && new Date(r.creditedAt) >= firstOfMonth
                        ).length;

                        if (monthlyCredited < referralConfig.maxMonthlyReferrals) {
                          await storage.updateReferral(ref.id, {
                            status: "credited",
                            referredFirstRideId: completedRide.id,
                            creditedAt: new Date(),
                          });

                          const expiresAt = new Date();
                          expiresAt.setDate(expiresAt.getDate() + bonusConfig.referralBonus.expirationDays);

                          await storage.createUserCredit({
                            userId: ref.referrerUserId,
                            type: "referral_referrer",
                            label: "Bônus indicação (quem indicou)",
                            amount: bonusConfig.referralBonus.referrerAmount,
                            status: "unlocked",
                            ridesRequired: 0,
                            ridesCompleted: 0,
                            referralId: ref.id,
                            expiresAt,
                          });

                          await storage.createUserCredit({
                            userId: passId,
                            type: "referral_referred",
                            label: "Bônus indicação (indicado)",
                            amount: bonusConfig.referralBonus.referredAmount,
                            status: "unlocked",
                            ridesRequired: 0,
                            ridesCompleted: 0,
                            referralId: ref.id,
                            expiresAt,
                          });
                        }
                      }
                    }
                  } catch (e) {
                  }
                }
              }, (duration || 10) * 1000 * 2);
            }, 8000);
          }, 10000);
        }
      }, 3000);

      res.json(ride);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch("/api/rides/:id", async (req, res) => {
    try {
      const ride = await storage.updateRide(req.params.id, req.body);
      if (!ride) return res.status(404).json({ error: "Ride not found" });
      res.json(ride);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/rides/:id/accept", async (req, res) => {
    try {
      const { driverId } = req.body;
      const ride = await storage.getRide(req.params.id);
      if (!ride) return res.status(404).json({ error: "Ride not found" });
      if (ride.status !== "searching") return res.status(400).json({ error: "Ride is not available" });
      const updated = await storage.updateRide(ride.id, { status: "matched", driverId });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/rides/:id/cancel", async (req, res) => {
    try {
      const ride = await storage.getRide(req.params.id);
      if (!ride) return res.status(404).json({ error: "Ride not found" });
      const cancellable = ["searching", "matched", "arriving", "in_progress"];
      if (!cancellable.includes(ride.status)) {
        return res.status(400).json({ error: "Esta corrida não pode ser cancelada" });
      }
      const updated = await storage.updateRide(req.params.id, { status: "cancelled", paymentStatus: "refunded" });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/admin/stats", async (req, res) => {
    const stats = await storage.getAdminStats();
    res.json(stats);
  });

  app.get("/api/admin/rides", async (req, res) => {
    const all = await storage.getAllRides();
    res.json(all);
  });

  app.get("/api/admin/drivers", async (req, res) => {
    const drivers = await storage.getDrivers();
    const withVehicles = await Promise.all(
      drivers.map(async (d) => {
        const vehicle = await storage.getVehicle(d.id);
        return { ...d, vehicle };
      })
    );
    res.json(withVehicles);
  });

  app.post("/api/admin/drivers/:id/approve", async (req, res) => {
    const user = await storage.updateUser(req.params.id, { documentStatus: "approved" });
    if (!user) return res.status(404).json({ error: "Driver not found" });
    res.json(user);
  });

  app.post("/api/admin/drivers/:id/reject", async (req, res) => {
    const user = await storage.updateUser(req.params.id, { documentStatus: "rejected" });
    if (!user) return res.status(404).json({ error: "Driver not found" });
    res.json(user);
  });

  app.post("/api/admin/drivers/:id/block", async (req, res) => {
    const { reason } = req.body;
    const user = await storage.updateUser(req.params.id, {
      isBlocked: true,
      blockedReason: reason || "Bloqueado pelo administrador",
      isOnline: false,
    });
    if (!user) return res.status(404).json({ error: "Driver not found" });
    res.json(user);
  });

  app.post("/api/admin/drivers/:id/unblock", async (req, res) => {
    const user = await storage.updateUser(req.params.id, {
      isBlocked: false,
      blockedReason: null,
    });
    if (!user) return res.status(404).json({ error: "Driver not found" });
    res.json(user);
  });

  // Financial management for drivers
  app.patch("/api/admin/drivers/:id/financials", async (req, res) => {
    try {
      const { saldo, saldoDevedor, limiteDevedor } = req.body;
      const updates: Record<string, any> = {};
      if (saldo !== undefined) updates.saldo = parseFloat(saldo);
      if (saldoDevedor !== undefined) updates.saldoDevedor = parseFloat(saldoDevedor);
      if (limiteDevedor !== undefined) updates.limiteDevedor = parseFloat(limiteDevedor);
      const user = await storage.updateUser(req.params.id, updates as any);
      if (!user) return res.status(404).json({ error: "Driver not found" });
      res.json(user);
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  // Driver wallet (self-service)
  app.get("/api/drivers/:id/wallet", async (req, res) => {
    const user = await storage.getUser(req.params.id);
    if (!user) return res.status(404).json({ error: "Not found" });
    const rides = await storage.getRidesByDriver(req.params.id);
    const completed = rides.filter(r => r.status === "completed");

    const now = new Date();
    const todayStr = now.toISOString().split("T")[0];
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const todayRides = completed.filter(r => r.completedAt && new Date(r.completedAt).toISOString().split("T")[0] === todayStr);
    const weekRides = completed.filter(r => r.completedAt && new Date(r.completedAt) >= weekAgo);

    const todayEarned = todayRides.reduce((s, r) => s + (r.valorMotorista || 0), 0);
    const weekEarned = weekRides.reduce((s, r) => s + (r.valorMotorista || 0), 0);
    const totalEarned = completed.reduce((s, r) => s + (r.valorMotorista || 0), 0);
    const totalCommission = completed.reduce((s, r) => s + (r.comissao || 0), 0);

    const debtLimit = user.limiteDevedor ?? 50;
    const currentDebt = user.saldoDevedor ?? 0;
    const debtPercent = Math.min(100, Math.round((currentDebt / debtLimit) * 100));

    res.json({
      saldo: user.saldo ?? 0,
      saldoDevedor: currentDebt,
      limiteDevedor: debtLimit,
      debtPercent,
      isBlocked: user.isBlocked ?? false,
      blockedReason: user.blockedReason,
      totalRides: completed.length,
      todayRides: todayRides.length,
      weekRides: weekRides.length,
      totalEarned: Math.round(totalEarned * 100) / 100,
      todayEarned: Math.round(todayEarned * 100) / 100,
      weekEarned: Math.round(weekEarned * 100) / 100,
      totalCommission: Math.round(totalCommission * 100) / 100,
    });
  });

  // Driver wallet transactions
  app.get("/api/drivers/:id/wallet/transactions", async (req, res) => {
    const limit = parseInt(req.query.limit as string) || 30;
    const txs = await storage.getWalletTransactions(req.params.id, limit);
    res.json(txs);
  });

  // Driver withdrawal request (Pix)
  app.post("/api/drivers/:id/wallet/withdraw", async (req, res) => {
    try {
      const user = await storage.getUser(req.params.id);
      if (!user) return res.status(404).json({ error: "Not found" });

      const currentSaldo = user.saldo ?? 0;
      const requestedAmount = parseFloat(req.body.amount) || currentSaldo;

      if (requestedAmount <= 0) return res.status(400).json({ error: "Valor inválido para saque" });
      if (requestedAmount > currentSaldo) return res.status(400).json({ error: "Saldo insuficiente" });
      if ((user.saldoDevedor ?? 0) > 0) return res.status(400).json({ error: "Regularize seu saldo devedor antes de sacar" });

      const newSaldo = Math.round((currentSaldo - requestedAmount) * 100) / 100;
      await storage.updateUser(user.id, { saldo: newSaldo } as any);
      await storage.createWalletTransaction({
        driverId: user.id,
        type: "withdrawal",
        amount: -requestedAmount,
        description: `Saque via Pix — R$${requestedAmount.toFixed(2)}`,
        rideId: null as any,
        balanceBefore: currentSaldo,
        debtBefore: user.saldoDevedor ?? 0,
        balanceAfter: newSaldo,
        debtAfter: user.saldoDevedor ?? 0,
      });

      res.json({ success: true, withdrawn: requestedAmount, newSaldo, message: "Solicitação de saque enviada! Processamento em até 1 dia útil." });
    } catch (e: any) {
      res.status(400).json({ error: e.message });
    }
  });

  app.get("/api/admin/settings", async (req, res) => {
    const pricing = (await storage.getSettings("pricing")) || defaultPricing;
    res.json(pricing);
  });

  app.patch("/api/admin/settings", async (req, res) => {
    try {
      const result = await storage.upsertSettings("pricing", req.body);
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/settings/payment", async (req, res) => {
    const val = (await storage.getSettings("company_payment")) || {
      pixKey: "34.930.538/0001-17",
      pixType: "CNPJ",
      bank: "Mercado Pago",
      agency: "0001",
      accountNumber: "64818679945",
      accountName: "Zupp Tecnologia e Transporte Ltda.",
      cnpj: "34.930.538/0001-17",
      monthlyPlanNote: "Mensalidade Zupp – informe seu nome e CPF",
      commissionNote: "Comissão Zupp – informe seu nome e número da corrida",
    };
    res.json(val);
  });

  app.patch("/api/admin/settings/payment", async (req, res) => {
    try {
      const result = await storage.upsertSettings("company_payment", req.body);
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/admin/revenue", async (req, res) => {
    const all = await storage.getAllRides();
    const completed = all.filter(r => r.status === "completed" && r.fare);

    const byDay: Record<string, { date: string; revenue: number; rides: number; cash: number; card: number; pix: number }> = {};
    completed.forEach(r => {
      const date = r.createdAt ? new Date(r.createdAt).toISOString().split("T")[0] : "unknown";
      if (!byDay[date]) byDay[date] = { date, revenue: 0, rides: 0, cash: 0, card: 0, pix: 0 };
      byDay[date].revenue += r.fare || 0;
      byDay[date].rides += 1;
      const pm = r.paymentMethod || "cash";
      if (pm === "cash") byDay[date].cash += r.fare || 0;
      else if (pm === "card") byDay[date].card += r.fare || 0;
      else if (pm === "pix") byDay[date].pix += r.fare || 0;
    });

    const daily = Object.values(byDay).sort((a, b) => a.date.localeCompare(b.date));
    const totalRevenue = completed.reduce((s, r) => s + (r.fare || 0), 0);
    const totalCash = completed.filter(r => r.paymentMethod === "cash").reduce((s, r) => s + (r.fare || 0), 0);
    const totalCard = completed.filter(r => r.paymentMethod === "card").reduce((s, r) => s + (r.fare || 0), 0);
    const totalPix = completed.filter(r => r.paymentMethod === "pix").reduce((s, r) => s + (r.fare || 0), 0);

    res.json({
      daily,
      summary: {
        totalRevenue: Math.round(totalRevenue * 100) / 100,
        totalRides: completed.length,
        avgFare: completed.length > 0 ? Math.round((totalRevenue / completed.length) * 100) / 100 : 0,
        byPayment: {
          cash: Math.round(totalCash * 100) / 100,
          card: Math.round(totalCard * 100) / 100,
          pix: Math.round(totalPix * 100) / 100,
        },
      },
    });
  });

  app.get("/api/admin/analytics", async (req, res) => {
    try {
      const all = await storage.getAllRides();
      const now = new Date();

      const dayKey = (d: Date) => d.toISOString().split("T")[0];
      const startOf = (d: Date) => { const c = new Date(d); c.setHours(0,0,0,0); return c; };

      const today = startOf(now);
      const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
      const thisMonday = new Date(today); thisMonday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
      const lastMonday = new Date(thisMonday); lastMonday.setDate(lastMonday.getDate() - 7);

      // Last 30 days daily stats
      const dailyMap: Record<string, { date: string; count: number; revenue: number; completed: number; cancelled: number }> = {};
      for (let i = 29; i >= 0; i--) {
        const d = new Date(today); d.setDate(d.getDate() - i);
        const k = dayKey(d);
        dailyMap[k] = { date: k, count: 0, revenue: 0, completed: 0, cancelled: 0, inProgress: 0 };
      }
      const activeStatuses = new Set(["searching", "matched", "arriving", "in_progress"]);
      all.forEach(r => {
        const k = r.createdAt ? dayKey(new Date(r.createdAt)) : null;
        if (k && dailyMap[k]) {
          dailyMap[k].count++;
          if (r.status === "completed") { dailyMap[k].completed++; dailyMap[k].revenue += r.fare || 0; }
          if (r.status === "cancelled") dailyMap[k].cancelled++;
          if (activeStatuses.has(r.status)) dailyMap[k].inProgress++;
        }
      });
      const dailyRides = Object.values(dailyMap).map(d => ({ ...d, revenue: Math.round(d.revenue * 100) / 100 }));

      // By status
      const statusCount: Record<string, number> = {};
      all.forEach(r => { statusCount[r.status] = (statusCount[r.status] || 0) + 1; });
      const byStatus = Object.entries(statusCount).map(([name, value]) => ({ name, value }));

      // By payment method (completed only)
      const pmCount: Record<string, number> = {};
      all.filter(r => r.status === "completed").forEach(r => {
        const pm = r.paymentMethod || "cash";
        pmCount[pm] = (pmCount[pm] || 0) + 1;
      });
      const byPaymentMethod = Object.entries(pmCount).map(([name, value]) => ({ name, value }));

      // Weekly comparison (Mon–Sun)
      const dayNames = ["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"];
      const weeklyComparison = dayNames.map((day, i) => {
        const thisDay = new Date(thisMonday); thisDay.setDate(thisMonday.getDate() + i);
        const lastDay = new Date(lastMonday); lastDay.setDate(lastMonday.getDate() + i);
        const thisK = dayKey(thisDay);
        const lastK = dayKey(lastDay);
        const thisCount = all.filter(r => r.createdAt && dayKey(new Date(r.createdAt)) === thisK).length;
        const lastCount = all.filter(r => r.createdAt && dayKey(new Date(r.createdAt)) === lastK).length;
        return { day, semanaAtual: thisCount, semanaAnterior: lastCount };
      });

      // Hourly distribution
      const hourMap: Record<number, number> = {};
      for (let h = 0; h < 24; h++) hourMap[h] = 0;
      all.forEach(r => {
        if (r.createdAt) { const h = new Date(r.createdAt).getHours(); hourMap[h] = (hourMap[h] || 0) + 1; }
      });
      const hourlyDistribution = Object.entries(hourMap).map(([h, count]) => ({ hour: `${h.padStart ? h : String(h).padStart(2,"0")}h`, count }));

      // Summary periods
      const ridesOn = (d: Date) => all.filter(r => r.createdAt && dayKey(new Date(r.createdAt)) === dayKey(d)).length;
      const revenueOn = (d: Date) => all.filter(r => r.status === "completed" && r.createdAt && dayKey(new Date(r.createdAt)) === dayKey(d)).reduce((s, r) => s + (r.fare || 0), 0);

      res.json({
        dailyRides,
        byStatus,
        byPaymentMethod,
        weeklyComparison,
        hourlyDistribution,
        summary: {
          today: { rides: ridesOn(today), revenue: Math.round(revenueOn(today) * 100) / 100 },
          yesterday: { rides: ridesOn(yesterday), revenue: Math.round(revenueOn(yesterday) * 100) / 100 },
          total: { rides: all.length, completed: all.filter(r => r.status === "completed").length },
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/admin/subscriptions", async (req, res) => {
    const subs = await storage.getAllSubscriptions();
    const drivers = await storage.getDrivers();
    const enriched = subs.map(s => {
      const driver = drivers.find(d => d.id === s.driverId);
      return { ...s, driver };
    });
    res.json(enriched);
  });

  app.get("/api/admin/subscriptions/summary", async (req, res) => {
    const subs = await storage.getAllSubscriptions();
    const active = subs.filter(s => s.status === "active");
    const inactive = subs.filter(s => s.status === "inactive");
    const overdue = subs.filter(s => s.status === "overdue");
    const monthlyRevenue = active.reduce((sum, s) => sum + (s.monthlyFee || 0), 0);
    res.json({
      total: subs.length,
      active: active.length,
      inactive: inactive.length,
      overdue: overdue.length,
      monthlyRevenue: Math.round(monthlyRevenue * 100) / 100,
    });
  });

  app.post("/api/admin/subscriptions", async (req, res) => {
    try {
      const { driverId, monthlyFee, planName, notes } = req.body;
      if (!driverId) return res.status(400).json({ error: "Motorista obrigatório" });
      const existing = await storage.getDriverSubscription(driverId);
      if (existing) return res.status(400).json({ error: "Motorista já possui assinatura" });
      const now = new Date();
      const nextMonth = new Date(now);
      nextMonth.setMonth(nextMonth.getMonth() + 1);
      const sub = await storage.createSubscription({
        driverId,
        monthlyFee: monthlyFee || 250,
        planName: planName || "Mensal",
        status: "active",
        startDate: now,
        nextPaymentDate: nextMonth,
        notes: notes || null,
        endDate: null,
        lastPaymentDate: now,
      });
      res.json(sub);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch("/api/admin/subscriptions/:id", async (req, res) => {
    try {
      const updated = await storage.updateSubscription(req.params.id, req.body);
      if (!updated) return res.status(404).json({ error: "Assinatura não encontrada" });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/admin/subscriptions/:id/activate", async (req, res) => {
    const now = new Date();
    const nextMonth = new Date(now);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const updated = await storage.updateSubscription(req.params.id, {
      status: "active",
      startDate: now,
      lastPaymentDate: now,
      nextPaymentDate: nextMonth,
    });
    if (!updated) return res.status(404).json({ error: "Assinatura não encontrada" });
    res.json(updated);
  });

  app.post("/api/admin/subscriptions/:id/deactivate", async (req, res) => {
    const updated = await storage.updateSubscription(req.params.id, {
      status: "inactive",
      endDate: new Date(),
    });
    if (!updated) return res.status(404).json({ error: "Assinatura não encontrada" });
    res.json(updated);
  });

  app.post("/api/admin/subscriptions/:id/mark-paid", async (req, res) => {
    const now = new Date();
    const nextMonth = new Date(now);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    const updated = await storage.updateSubscription(req.params.id, {
      status: "active",
      lastPaymentDate: now,
      nextPaymentDate: nextMonth,
    });
    if (!updated) return res.status(404).json({ error: "Assinatura não encontrada" });
    res.json(updated);
  });

  app.delete("/api/admin/subscriptions/:id", async (req, res) => {
    const ok = await storage.deleteSubscription(req.params.id);
    if (!ok) return res.status(404).json({ error: "Assinatura não encontrada" });
    res.json({ success: true });
  });

  app.get("/api/plans", async (req, res) => {
    const subs = await storage.getAllSubscriptions();
    const founderCount = subs.filter(s => s.isFounder).length;
    const spotsLeft = Math.max(0, founderConfig.maxFounders - founderCount);
    res.json({
      plans: driverPlans,
      founder: {
        ...founderConfig,
        currentCount: founderCount,
        spotsLeft,
        available: spotsLeft > 0,
      },
    });
  });

  app.get("/api/plans/founder-spots", async (req, res) => {
    const subs = await storage.getAllSubscriptions();
    const founderCount = subs.filter(s => s.isFounder).length;
    const spotsLeft = Math.max(0, founderConfig.maxFounders - founderCount);
    res.json({ founderCount, spotsLeft, maxFounders: founderConfig.maxFounders, available: spotsLeft > 0 });
  });

  app.get("/api/driver/subscription/:driverId", async (req, res) => {
    const sub = await storage.getDriverSubscription(req.params.driverId);
    if (!sub) return res.json(null);
    res.json(sub);
  });

  app.post("/api/driver/subscribe", async (req, res) => {
    try {
      const { driverId, planId } = req.body;
      if (!driverId || !planId) return res.status(400).json({ error: "Dados incompletos" });

      const existing = await storage.getDriverSubscription(driverId);
      if (existing) return res.status(400).json({ error: "Você já possui um plano ativo" });

      let fee: number;
      let founderFlag = false;
      let founderOriginalPrice = null;
      let planName: string;
      let rideLimit: number | null = null;
      let commissionPercent = 0;
      let priority = "normal";

      if (planId === "fundador") {
        const subs = await storage.getAllSubscriptions();
        const founderCount = subs.filter(s => s.isFounder).length;
        if (founderCount >= founderConfig.maxFounders) {
          return res.status(400).json({ error: "Vagas do Plano Fundador esgotadas" });
        }
        fee = founderConfig.monthlyFee;
        founderFlag = true;
        founderOriginalPrice = founderConfig.monthlyFee;
        planName = "Fundador";
        commissionPercent = founderConfig.commissionPercent;
        priority = "high";
      } else {
        const plan = driverPlans.find(p => p.id === planId);
        if (!plan) return res.status(400).json({ error: "Plano não encontrado" });
        fee = plan.monthlyFee;
        planName = plan.name;
        rideLimit = plan.rideLimit;
        commissionPercent = plan.commissionPercent;
        priority = plan.priority;
      }

      const now = new Date();
      const nextMonth = new Date(now);
      nextMonth.setMonth(nextMonth.getMonth() + 1);

      const sub = await storage.createSubscription({
        driverId,
        planName,
        monthlyFee: fee,
        status: "active",
        rideLimit,
        extraRideFee: 0,
        priority,
        isFounder: founderFlag,
        founderOriginalPrice,
        monthlyRidesUsed: 0,
        isHighlighted: planId === "elite" || planId === "fundador",
        startDate: now,
        lastPaymentDate: now,
        nextPaymentDate: nextMonth,
        endDate: null,
        notes: founderFlag ? "Motorista Fundador — R$39,90/mês + 3% vitalício. Sem re-entrada." : null,
      });
      res.json(sub);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/admin/zones", async (req, res) => {
    const code = req.headers["x-zone-code"] as string;
    if (!process.env.ADMIN_ZONE_CODE || code !== process.env.ADMIN_ZONE_CODE) {
      return res.status(403).json({ error: "Código de acesso inválido" });
    }
    const zones = await storage.getAllServiceZones();
    res.json(zones);
  });

  app.get("/api/zones/active", async (req, res) => {
    const zones = await storage.getActiveServiceZones();
    res.json(zones);
  });

  app.post("/api/admin/zones", async (req, res) => {
    try {
      const { accessCode, ...zoneData } = req.body;
      if (accessCode !== process.env.ADMIN_ZONE_CODE) {
        return res.status(403).json({ error: "Código de acesso inválido" });
      }
      const parsed = insertServiceZoneSchema.parse(zoneData);
      const zone = await storage.createServiceZone(parsed);
      res.json(zone);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch("/api/admin/zones/:id", async (req, res) => {
    try {
      const { accessCode, ...updateData } = req.body;
      if (accessCode !== process.env.ADMIN_ZONE_CODE) {
        return res.status(403).json({ error: "Código de acesso inválido" });
      }
      const zone = await storage.updateServiceZone(req.params.id, updateData);
      if (!zone) return res.status(404).json({ error: "Zona não encontrada" });
      res.json(zone);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/admin/zones/:id/toggle", async (req, res) => {
    try {
      const { accessCode } = req.body;
      if (accessCode !== process.env.ADMIN_ZONE_CODE) {
        return res.status(403).json({ error: "Código de acesso inválido" });
      }
      const zone = await storage.getServiceZone(req.params.id);
      if (!zone) return res.status(404).json({ error: "Zona não encontrada" });
      const updated = await storage.updateServiceZone(req.params.id, {
        isActive: !zone.isActive,
        activatedAt: !zone.isActive ? new Date() : null,
      });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete("/api/admin/zones/:id", async (req, res) => {
    try {
      const { accessCode } = req.body;
      if (accessCode !== process.env.ADMIN_ZONE_CODE) {
        return res.status(403).json({ error: "Código de acesso inválido" });
      }
      const deleted = await storage.deleteServiceZone(req.params.id);
      if (!deleted) return res.status(404).json({ error: "Zona não encontrada" });
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/zones/check", async (req, res) => {
    const { lat, lng } = req.body;
    if (lat == null || lng == null) {
      return res.status(400).json({ error: "Coordenadas obrigatórias" });
    }
    const activeZones = await storage.getActiveServiceZones();
    if (activeZones.length === 0) {
      return res.json({ allowed: true, message: "Serviço disponível em toda a região" });
    }
    const inZone = activeZones.find(z => {
      const dist = haversineKm(lat, lng, z.centerLat, z.centerLng);
      return dist <= z.radiusKm;
    });
    if (inZone) {
      return res.json({ allowed: true, zone: inZone });
    }
    return res.json({ allowed: false, message: "Você está fora da área de cobertura do Zupp" });
  });

  app.post("/api/referral/generate", async (req, res) => {
    try {
      const { userId } = req.body;
      if (!userId) return res.status(400).json({ error: "userId obrigatório" });

      const existingReferrals = await storage.getReferralsByUser(userId);
      if (existingReferrals.length > 0) {
        const code = existingReferrals[0].referralCode;
        return res.json({ code, referralLink: `https://zupp.app/r/${code}` });
      }

      const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
      let code = "";
      let attempts = 0;
      do {
        code = "MOV";
        for (let i = 0; i < 3; i++) {
          code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        const collision = await storage.getReferralByCode(code);
        if (!collision) break;
        attempts++;
      } while (attempts < 10);

      const referral = await storage.createReferral({
        referrerUserId: userId,
        referralCode: code,
        status: "pending",
        bonusAmount: referralConfig.bonusAmount,
      });

      res.json({ code, referralLink: `https://zupp.app/r/${code}`, referral });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/referral/my/:userId", async (req, res) => {
    try {
      const userReferrals = await storage.getReferralsByUser(req.params.userId);

      const now = new Date();
      const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

      const referralCode = userReferrals.length > 0 ? userReferrals[0].referralCode : null;
      const pending = userReferrals.filter(r => r.status === "pending" && !r.referredUserId).length;
      const completed = userReferrals.filter(r => r.status === "pending" && r.referredUserId).length;
      const credited = userReferrals.filter(r => r.status === "credited").length;
      const totalBonus = userReferrals
        .filter(r => r.status === "credited")
        .reduce((sum, r) => sum + (r.bonusAmount || 0), 0);
      const monthlyBonus = userReferrals
        .filter(r => r.status === "credited" && r.creditedAt && new Date(r.creditedAt) >= firstOfMonth)
        .reduce((sum, r) => sum + (r.bonusAmount || 0), 0);

      res.json({
        referralCode,
        referrals: userReferrals,
        stats: {
          total: userReferrals.length,
          pending,
          completed,
          credited,
          totalBonus,
          monthlyBonus,
        },
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/referral/apply", async (req, res) => {
    try {
      const { code, userId } = req.body;
      if (!code || !userId) return res.status(400).json({ error: "code e userId obrigatórios" });

      const referral = await storage.getReferralByCode(code);
      if (!referral) return res.status(404).json({ error: "Código de indicação não encontrado" });
      if (referral.referrerUserId === userId) return res.status(400).json({ error: "Você não pode usar seu próprio código" });
      if (referral.referredUserId) return res.status(400).json({ error: "Este código já foi utilizado" });
      if (referral.status !== "pending") return res.status(400).json({ error: "Este código não está mais disponível" });

      const existingRef = await storage.getReferralsByReferred(userId);
      if (existingRef.length > 0) return res.status(400).json({ error: "Você já utilizou um código de indicação" });

      const updated = await storage.updateReferral(referral.id, {
        referredUserId: userId,
      });

      res.json({ success: true, referral: updated });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/credits/:userId", async (req, res) => {
    try {
      const credits = await storage.getUserCredits(req.params.userId);
      const now = new Date();
      const locked = credits.filter(c => c.status === "locked" && (!c.expiresAt || new Date(c.expiresAt) > now));
      const unlocked = credits.filter(c => c.status === "unlocked" && (!c.expiresAt || new Date(c.expiresAt) > now));
      const used = credits.filter(c => c.status === "used");
      const expired = credits.filter(c => c.status === "expired" || (c.expiresAt && new Date(c.expiresAt) <= now && c.status !== "used"));

      const availableBalance = unlocked.reduce((sum, c) => sum + c.amount, 0);
      const lockedBalance = locked.reduce((sum, c) => sum + c.amount, 0);
      const totalUsed = used.reduce((sum, c) => sum + c.amount, 0);

      res.json({
        credits,
        balance: { available: availableBalance, locked: lockedBalance, used: totalUsed },
        config: bonusConfig,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post("/api/credits/welcome", async (req, res) => {
    try {
      const { userId } = req.body;
      if (!userId) return res.status(400).json({ error: "userId obrigatório" });

      const existing = await storage.getUserCredits(userId);
      const hasWelcome = existing.some(c => c.type === "welcome");
      if (hasWelcome) return res.status(400).json({ error: "Bônus de boas-vindas já recebido" });

      const { welcomeBonus } = bonusConfig;
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + welcomeBonus.expirationDays);

      const created = [];
      for (let i = 0; i < welcomeBonus.splitInto; i++) {
        const credit = await storage.createUserCredit({
          userId,
          type: "welcome",
          label: `Boas-vindas ${i + 1}/${welcomeBonus.splitInto}`,
          amount: welcomeBonus.amountPerCredit,
          status: "locked",
          ridesRequired: welcomeBonus.ridesRequiredPerCredit,
          ridesCompleted: 0,
          expiresAt,
        });
        created.push(credit);
      }

      res.json({ success: true, credits: created, message: `R$${welcomeBonus.totalAmount} em créditos adicionados! Complete corridas para desbloquear.` });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/ads", async (req, res) => {
    const activeAds = await storage.getActiveAds();
    res.json(activeAds);
  });

  app.post("/api/ads", upload.fields([
    { name: "logo", maxCount: 1 },
    { name: "video", maxCount: 1 },
  ]), async (req, res) => {
    try {
      const { businessName, businessEmail, businessPhone, title, description, budget, planId } = req.body;
      if (!businessName || !businessEmail || !title || !description) {
        return res.status(400).json({ error: "Campos obrigatórios: businessName, businessEmail, title, description" });
      }
      const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
      const imageUrl = files?.logo?.[0] ? `/uploads/${files.logo[0].filename}` : null;
      const videoUrl = files?.video?.[0] ? `/uploads/${files.video[0].filename}` : null;
      const ad = await storage.createAd({
        businessName,
        businessEmail,
        businessPhone: businessPhone || null,
        title,
        description,
        imageUrl,
        videoUrl,
        planId: planId || null,
        budget: Number(budget) || 0,
        status: "pending",
      });
      res.json(ad);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch("/api/ads/:id", async (req, res) => {
    try {
      const updated = await storage.updateAd(req.params.id, req.body);
      if (!updated) return res.status(404).json({ error: "Anúncio não encontrado" });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete("/api/ads/:id", async (req, res) => {
    try {
      const ok = await storage.deleteAd(req.params.id);
      if (!ok) return res.status(404).json({ error: "Anúncio não encontrado" });
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/admin/ads", async (req, res) => {
    const allAds = await storage.getAllAds();
    res.json(allAds);
  });

  app.get("/api/turbo/status", async (req, res) => {
    try {
      const status = await getTurboStatus();
      res.json(status);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/admin/turbo/rules", async (req, res) => {
    const rules = await storage.getAllTurboRules();
    res.json(rules);
  });

  app.post("/api/admin/turbo/rules", async (req, res) => {
    try {
      const data = insertTurboRuleSchema.parse(req.body);
      const rule = await storage.createTurboRule(data);
      res.json(rule);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch("/api/admin/turbo/rules/:id", async (req, res) => {
    try {
      const { name, dayOfWeek, startHour, endHour, discountPercent, platformShare, isActive, region } = req.body;
      const sanitized: Record<string, any> = {};
      if (name !== undefined) sanitized.name = String(name);
      if (dayOfWeek !== undefined) sanitized.dayOfWeek = String(dayOfWeek);
      if (startHour !== undefined) { const h = Number(startHour); if (h < 0 || h > 23) return res.status(400).json({ error: "startHour must be 0-23" }); sanitized.startHour = h; }
      if (endHour !== undefined) { const h = Number(endHour); if (h < 0 || h > 23) return res.status(400).json({ error: "endHour must be 0-23" }); sanitized.endHour = h; }
      if (discountPercent !== undefined) { const v = Number(discountPercent); if (v < 0 || v > 100) return res.status(400).json({ error: "discountPercent must be 0-100" }); sanitized.discountPercent = v; }
      if (platformShare !== undefined) { const v = Number(platformShare); if (v < 0 || v > 100) return res.status(400).json({ error: "platformShare must be 0-100" }); sanitized.platformShare = v; }
      if (isActive !== undefined) sanitized.isActive = Boolean(isActive);
      if (region !== undefined) sanitized.region = region;
      const updated = await storage.updateTurboRule(req.params.id, sanitized);
      if (!updated) return res.status(404).json({ error: "Regra não encontrada" });
      res.json(updated);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete("/api/admin/turbo/rules/:id", async (req, res) => {
    try {
      const ok = await storage.deleteTurboRule(req.params.id);
      if (!ok) return res.status(404).json({ error: "Regra não encontrada" });
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.get("/api/admin/turbo/config", async (req, res) => {
    const config = (await storage.getSettings("turboConfig")) || defaultTurboConfig;
    res.json(config);
  });

  app.patch("/api/admin/turbo/config", async (req, res) => {
    try {
      const { autoTriggerEnabled, minDriversOnline, maxRidesPerMinute, surgeEnabled, surgePercent, minDriversForSurge } = req.body;
      const sanitized: Record<string, any> = {};
      if (autoTriggerEnabled !== undefined) sanitized.autoTriggerEnabled = Boolean(autoTriggerEnabled);
      if (minDriversOnline !== undefined) { const v = Number(minDriversOnline); if (v < 0) return res.status(400).json({ error: "Invalid minDriversOnline" }); sanitized.minDriversOnline = v; }
      if (maxRidesPerMinute !== undefined) { const v = Number(maxRidesPerMinute); if (v < 0) return res.status(400).json({ error: "Invalid maxRidesPerMinute" }); sanitized.maxRidesPerMinute = v; }
      if (surgeEnabled !== undefined) sanitized.surgeEnabled = Boolean(surgeEnabled);
      if (surgePercent !== undefined) { const v = Number(surgePercent); if (v < 0 || v > 200) return res.status(400).json({ error: "surgePercent must be 0-200" }); sanitized.surgePercent = v; }
      if (minDriversForSurge !== undefined) { const v = Number(minDriversForSurge); if (v < 0) return res.status(400).json({ error: "Invalid minDriversForSurge" }); sanitized.minDriversForSurge = v; }
      const existing = await storage.getSettings("turboConfig");
      const merged = { ...defaultTurboConfig, ...(existing?.value || {}), ...sanitized };
      const result = await storage.upsertSettings("turboConfig", merged);
      res.json(result);
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // Franchisee routes
  app.get("/api/admin/franchisees", async (_req, res) => {
    try {
      const all = await storage.getAllFranchisees();
      res.json(all);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.post("/api/admin/franchisees", async (req, res) => {
    try {
      const data = req.body;
      if (!data.name || !data.city || !data.state) return res.status(400).json({ error: "name, city e state são obrigatórios" });
      const f = await storage.createFranchisee({
        name: data.name,
        email: data.email || null,
        phone: data.phone || null,
        city: data.city,
        state: data.state,
        revenueSharePercent: Number(data.revenueSharePercent) || 50,
        pixKey: data.pixKey || null,
        status: data.status || "active",
        notes: data.notes || null,
      });
      res.json(f);
    } catch (err: any) { res.status(400).json({ error: err.message }); }
  });

  app.patch("/api/admin/franchisees/:id", async (req, res) => {
    try {
      const f = await storage.updateFranchisee(req.params.id, req.body);
      if (!f) return res.status(404).json({ error: "Franqueado não encontrado" });
      res.json(f);
    } catch (err: any) { res.status(400).json({ error: err.message }); }
  });

  app.delete("/api/admin/franchisees/:id", async (req, res) => {
    try {
      const ok = await storage.deleteFranchisee(req.params.id);
      if (!ok) return res.status(404).json({ error: "Franqueado não encontrado" });
      res.json({ success: true });
    } catch (err: any) { res.status(400).json({ error: err.message }); }
  });

  app.get("/api/admin/franchisees/:id/revenue", async (req, res) => {
    try {
      const f = await storage.getFranchisee(req.params.id);
      if (!f) return res.status(404).json({ error: "Franqueado não encontrado" });
      const lastPayment = await storage.getLastPayment(f.id);
      const since = lastPayment ? new Date(lastPayment.periodEnd) : undefined;
      const pending = await storage.getFranchiseeRevenue(f.city, f.state, since);
      const all = await storage.getFranchiseeRevenue(f.city, f.state);
      const pendingShare = pending.totalRevenue * (f.revenueSharePercent / 100);
      const totalShare = all.totalRevenue * (f.revenueSharePercent / 100);
      res.json({
        totalRevenue: all.totalRevenue,
        totalRides: all.totalRides,
        pendingRevenue: pending.totalRevenue,
        pendingRides: pending.totalRides,
        pendingShare,
        totalShare,
        franchiseePercent: f.revenueSharePercent,
        lastPaymentDate: lastPayment?.createdAt || null,
        pixKey: f.pixKey,
      });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.get("/api/admin/franchisees/:id/payments", async (req, res) => {
    try {
      const payments = await storage.getPaymentsByFranchisee(req.params.id);
      res.json(payments);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.post("/api/admin/franchisees/:id/pay", async (req, res) => {
    try {
      const f = await storage.getFranchisee(req.params.id);
      if (!f) return res.status(404).json({ error: "Franqueado não encontrado" });
      const lastPayment = await storage.getLastPayment(f.id);
      const since = lastPayment ? new Date(lastPayment.periodEnd) : undefined;
      const revenue = await storage.getFranchiseeRevenue(f.city, f.state, since);
      if (revenue.totalRides === 0) return res.status(400).json({ error: "Não há corridas pendentes de repasse" });
      const amount = revenue.totalRevenue * (f.revenueSharePercent / 100);
      const now = new Date();
      const payment = await storage.createFranchiseePayment({
        franchiseeId: f.id,
        amount,
        ridesCount: revenue.totalRides,
        periodStart: since || new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
        periodEnd: now,
        status: "paid",
        pixKey: f.pixKey || null,
        notes: req.body.notes || null,
      });
      res.json(payment);
    } catch (err: any) { res.status(400).json({ error: err.message }); }
  });

  // ── Portal Franqueado ─────────────────────────────────────────────────
  app.post("/api/franchise/login", async (req, res) => {
    try {
      const { email, accessCode } = req.body;
      if (!email || !accessCode) return res.status(400).json({ error: "Email e código obrigatórios" });
      const f = await storage.getFranchiseeByAccessCode(email.trim(), accessCode.trim());
      if (!f) return res.status(401).json({ error: "Email ou código de acesso incorretos" });
      if (f.status !== "active") return res.status(403).json({ error: "Conta de franqueado inativa" });
      res.json({ franchisee: f });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.get("/api/franchise/:id/stats", async (req, res) => {
    try {
      const f = await storage.getFranchisee(req.params.id);
      if (!f) return res.status(404).json({ error: "Franqueado não encontrado" });
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const [monthly, allTime, drivers, lastPayment] = await Promise.all([
        storage.getFranchiseeRevenue(f.city, f.state, startOfMonth),
        storage.getFranchiseeRevenue(f.city, f.state),
        storage.getDriversByCity(f.city),
        storage.getLastPayment(f.id),
      ]);
      const pending = allTime.totalRevenue * (f.revenueSharePercent / 100)
        - (lastPayment ? (allTime.totalRevenue - monthly.totalRevenue) * (f.revenueSharePercent / 100) : 0);
      res.json({
        city: f.city, state: f.state,
        monthlyRevenue: monthly.totalRevenue,
        monthlyRides: monthly.totalRides,
        totalRevenue: allTime.totalRevenue,
        totalRides: allTime.totalRides,
        activeDrivers: drivers.filter(d => d.isOnline).length,
        totalDrivers: drivers.length,
        myShare: f.revenueSharePercent,
        myEarnings: allTime.totalRevenue * (f.revenueSharePercent / 100),
        lastPayment,
      });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.get("/api/franchise/:id/rides", async (req, res) => {
    try {
      const f = await storage.getFranchisee(req.params.id);
      if (!f) return res.status(404).json({ error: "Franqueado não encontrado" });
      const { completedRides } = await storage.getFranchiseeRevenue(f.city, f.state);
      res.json(completedRides.slice(0, 50));
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.get("/api/franchise/:id/drivers", async (req, res) => {
    try {
      const f = await storage.getFranchisee(req.params.id);
      if (!f) return res.status(404).json({ error: "Franqueado não encontrado" });
      const drivers = await storage.getDriversByCity(f.city);
      res.json(drivers);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.get("/api/franchise/:id/payments", async (req, res) => {
    try {
      const payments = await storage.getPaymentsByFranchisee(req.params.id);
      res.json(payments);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.patch("/api/franchise/:id/bank-account", async (req, res) => {
    try {
      const { pixKey, pixType, bankName, bankAgency, bankAccount, bankAccountType } = req.body;
      const updated = await storage.updateFranchisee(req.params.id, {
        pixKey, pixType, bankName, bankAgency, bankAccount, bankAccountType,
      });
      res.json(updated);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.post("/api/admin/franchisees/:id/access-code", adminLimiter, async (req, res) => {
    try {
      const { accessCode } = req.body;
      if (!accessCode) return res.status(400).json({ error: "Código obrigatório" });
      const f = await storage.updateFranchisee(req.params.id, { accessCode });
      res.json(f);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // ── Segurança ────────────────────────────────────────────────────────
  app.get("/api/admin/security/events", adminLimiter, async (_req, res) => {
    try { res.json(await getSecurityEvents()); }
    catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.get("/api/admin/security/blocked-ips", adminLimiter, async (_req, res) => {
    try { res.json(await getBlockedIps()); }
    catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.delete("/api/admin/security/blocked-ips/:ip", adminLimiter, async (req, res) => {
    try {
      await unblockIp(decodeURIComponent(req.params.ip));
      res.json({ success: true });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  app.post("/api/admin/security/block-ip", adminLimiter, async (req, res) => {
    try {
      const { ip, reason } = req.body;
      if (!ip) return res.status(400).json({ error: "IP obrigatório" });
      await manualBlockIp(ip, reason || "Bloqueio manual pelo admin");
      res.json({ success: true });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // ── Negotiations (Negocia) ──────────────────────────────────────────────

  // Passenger creates a negotiation (price proposal)
  app.post("/api/negotiations", async (req, res) => {
    try {
      const body = insertNegotiationSchema.parse(req.body);
      const neg = await storage.createNegotiation(body);
      res.json(neg);
    } catch (err: any) { res.status(400).json({ error: err.message }); }
  });

  // Passenger fetches their own negotiations
  app.get("/api/negotiations/passenger/:passengerId", async (req, res) => {
    try {
      const list = await storage.getNegotiationsByPassenger(req.params.passengerId);
      res.json(list);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Drivers fetch all open/countered negotiations
  app.get("/api/negotiations/open", async (req, res) => {
    try {
      const list = await storage.getOpenNegotiations();
      // Enrich with passenger name
      const enriched = await Promise.all(list.map(async (n) => {
        const passenger = await storage.getUser(n.passengerId);
        return { ...n, passengerName: passenger?.name || "Passageiro" };
      }));
      res.json(enriched);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Driver accepts at passenger price → creates a ride
  app.post("/api/negotiations/:id/accept", async (req, res) => {
    try {
      const { driverId } = req.body;
      if (!driverId) return res.status(400).json({ error: "driverId obrigatório" });
      const neg = await storage.getNegotiation(req.params.id);
      if (!neg) return res.status(404).json({ error: "Negociação não encontrada" });
      if (neg.status !== "open" && neg.status !== "countered") return res.status(400).json({ error: "Negociação não está aberta" });

      // Create a real ride from the negotiation
      const finalPrice = neg.driverCounterPrice ?? neg.passengerPrice;
      const ride = await storage.createRide({
        passengerId: neg.passengerId,
        driverId,
        origin: neg.origin,
        destination: neg.destination,
        status: "matched",
        vehicleType: neg.vehicleType as any,
        fare: finalPrice,
        paymentMethod: neg.paymentMethod as any,
        paymentStatus: "pending",
      });

      await storage.updateNegotiation(req.params.id, { status: "accepted", driverId, rideId: ride.id });
      res.json({ success: true, ride, negotiationId: req.params.id });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Driver makes a counter-offer
  app.post("/api/negotiations/:id/counter", async (req, res) => {
    try {
      const { driverId, counterPrice } = req.body;
      if (!driverId || !counterPrice) return res.status(400).json({ error: "driverId e counterPrice obrigatórios" });
      const neg = await storage.getNegotiation(req.params.id);
      if (!neg) return res.status(404).json({ error: "Negociação não encontrada" });
      if (neg.status !== "open") return res.status(400).json({ error: "Somente negociações abertas podem receber contra-proposta" });

      const updated = await storage.updateNegotiation(req.params.id, {
        status: "countered",
        driverId,
        driverCounterPrice: parseFloat(counterPrice),
      });
      res.json(updated);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Passenger accepts a counter-offer → creates a ride
  app.post("/api/negotiations/:id/accept-counter", async (req, res) => {
    try {
      const neg = await storage.getNegotiation(req.params.id);
      if (!neg) return res.status(404).json({ error: "Negociação não encontrada" });
      if (neg.status !== "countered" || !neg.driverId) return res.status(400).json({ error: "Sem contra-proposta para aceitar" });

      const ride = await storage.createRide({
        passengerId: neg.passengerId,
        driverId: neg.driverId,
        origin: neg.origin,
        destination: neg.destination,
        status: "matched",
        vehicleType: neg.vehicleType as any,
        fare: neg.driverCounterPrice!,
        paymentMethod: neg.paymentMethod as any,
        paymentStatus: "pending",
      });

      await storage.updateNegotiation(req.params.id, { status: "accepted", rideId: ride.id });
      res.json({ success: true, ride, negotiationId: req.params.id });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Passenger or driver declines
  app.post("/api/negotiations/:id/decline", async (req, res) => {
    try {
      const neg = await storage.getNegotiation(req.params.id);
      if (!neg) return res.status(404).json({ error: "Negociação não encontrada" });
      const updated = await storage.updateNegotiation(req.params.id, { status: "declined" });
      res.json(updated);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // ─── Localização em tempo real via Redis (estilo Uber) ──────────────────────

  // Motorista atualiza sua localização (chamado a cada ~5s pelo app)
  app.post("/api/drivers/:id/location", async (req, res) => {
    try {
      const { lat, lng, isOnline } = req.body;
      if (typeof lat !== "number" || typeof lng !== "number") {
        return res.status(400).json({ error: "lat e lng são obrigatórios e devem ser números" });
      }
      const driverId = req.params.id;
      await setDriverLocation({
        driverId,
        lat,
        lng,
        isOnline: isOnline !== false,
        updatedAt: new Date().toISOString(),
      });
      res.json({ success: true, cached: isRedisConnected() ? "redis" : "memory" });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Buscar última localização conhecida de um motorista
  app.get("/api/drivers/:id/location", async (req, res) => {
    try {
      const loc = await getDriverLocation(req.params.id);
      if (!loc) return res.status(404).json({ error: "Localização não encontrada ou expirada" });
      res.json(loc);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Motorista fica offline → remove localização do cache
  app.delete("/api/drivers/:id/location", async (req, res) => {
    try {
      await removeDriverLocation(req.params.id);
      res.json({ success: true });
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // ─── Status de infraestrutura estendido (Redis + SQS + S3 + Server) ─────────
  app.get("/api/infra/status", async (_req, res) => {
    const memUsage = process.memoryUsage();
    const uptime = process.uptime();

    // contar WebSocket connections
    let wsConnections = 0;
    try {
      const { wss } = require("./index");
      wsConnections = wss?.clients?.size ?? 0;
    } catch {}

    res.json({
      redis: {
        connected: isRedisConnected(),
        provider: isRedisConnected() ? "AWS ElastiCache / Redis" : "In-Memory Fallback",
      },
      queue: {
        ...getQueueStats(),
        connected: isQueueConnected(),
      },
      s3: getS3Status(),
      server: {
        uptime: Math.floor(uptime),
        uptimeFormatted: formatUptime(uptime),
        memory: {
          rss: Math.round(memUsage.rss / 1024 / 1024),
          heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
          heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
        },
        nodeVersion: process.version,
        platform: process.platform,
        cpus: os.cpus().length,
        hostname: os.hostname(),
        loadAvg: os.loadavg().map(n => Math.round(n * 100) / 100),
      },
      websocket: {
        connections: wsConnections,
      },
      timestamp: new Date().toISOString(),
    });
  });

  // ─── Pagamentos ──────────────────────────────────────────────────────────────

  // Criar pagamento ao completar corrida
  app.post("/api/payments", async (req, res) => {
    try {
      const body = insertPaymentSchema.parse(req.body);
      const payment = await storage.createPayment(body);
      res.json(payment);
    } catch (err: any) {
      if (err.name === "ZodError") return res.status(400).json({ error: "Dados inválidos", details: err.errors });
      res.status(500).json({ error: err.message });
    }
  });

  // Buscar pagamento por ID
  app.get("/api/payments/:id", async (req, res) => {
    try {
      const p = await storage.getPayment(req.params.id);
      if (!p) return res.status(404).json({ error: "Pagamento não encontrado" });
      res.json(p);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Buscar pagamento por corrida
  app.get("/api/payments/ride/:rideId", async (req, res) => {
    try {
      const p = await storage.getPaymentByRide(req.params.rideId);
      if (!p) return res.status(404).json({ error: "Pagamento não encontrado" });
      res.json(p);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Histórico de pagamentos do passageiro
  app.get("/api/payments/passenger/:userId", async (req, res) => {
    try {
      const ps = await storage.getPaymentsByPassenger(req.params.userId);
      res.json(ps);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Histórico de recebimentos do motorista
  app.get("/api/payments/driver/:driverId", async (req, res) => {
    try {
      const ps = await storage.getPaymentsByDriver(req.params.driverId);
      res.json(ps);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Atualizar status do pagamento (confirmar PIX, etc.)
  app.patch("/api/payments/:id", async (req, res) => {
    try {
      const { status, pixTransactionId, paidAt, notes } = req.body;
      const updateData: any = {};
      if (status) updateData.status = status;
      if (pixTransactionId) updateData.pixTransactionId = pixTransactionId;
      if (status === "paid" || paidAt) updateData.paidAt = new Date();
      if (notes) updateData.notes = notes;
      const updated = await storage.updatePayment(req.params.id, updateData);
      if (!updated) return res.status(404).json({ error: "Pagamento não encontrado" });
      res.json(updated);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Reembolso
  app.post("/api/payments/:id/refund", async (req, res) => {
    try {
      const p = await storage.getPayment(req.params.id);
      if (!p) return res.status(404).json({ error: "Pagamento não encontrado" });
      if (p.status !== "paid") return res.status(400).json({ error: "Só é possível reembolsar pagamentos confirmados" });
      const updated = await storage.updatePayment(req.params.id, { status: "refunded", notes: req.body.reason || "Reembolso solicitado" });
      res.json(updated);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Admin: todos os pagamentos
  app.get("/api/admin/payments", adminLimiter, async (_req, res) => {
    try {
      const ps = await storage.getAllPayments();
      res.json(ps);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // Admin: estatísticas de pagamentos
  app.get("/api/admin/payments/stats", adminLimiter, async (_req, res) => {
    try {
      const stats = await storage.getPaymentStats();
      res.json(stats);
    } catch (err: any) { res.status(500).json({ error: err.message }); }
  });

  // ─── Auth: Login com email/senha ─────────────────────────────────────────────
  app.post("/api/auth/login", async (req, res) => {
    try {
      const { email, password } = z.object({
        email: z.string().email(),
        password: z.string().min(1),
      }).parse(req.body);

      const user = await storage.getUserByEmail(email.toLowerCase());
      if (!user) return res.status(401).json({ error: "Email ou senha incorretos" });

      if (user.passwordHash) {
        const ok = await verifyPassword(password, user.passwordHash);
        if (!ok) return res.status(401).json({ error: "Email ou senha incorretos" });
      } else {
        // fallback demo: qualquer senha funciona se não tem hash
        const adminPass = process.env.ADMIN_PASSWORD;
        const allowedPasswords = ["zupp123", "admin123"];
        if (adminPass) allowedPasswords.push(adminPass);
        if (!allowedPasswords.includes(password)) {
          return res.status(401).json({ error: "Email ou senha incorretos" });
        }
      }

      const token = signToken({ userId: user.id, role: user.role });
      const { passwordHash: _, ...safeUser } = user;
      res.json({ token, user: safeUser });
    } catch (err: any) {
      if (err.name === "ZodError") return res.status(400).json({ error: "Dados inválidos" });
      res.status(500).json({ error: err.message });
    }
  });

  // ─── Auth: Verificar token ────────────────────────────────────────────────────
  app.get("/api/auth/me", async (req, res) => {
    try {
      const token = extractToken(req);
      if (!token) return res.status(401).json({ error: "Não autenticado" });
      const payload = verifyToken(token);
      if (!payload) return res.status(401).json({ error: "Token inválido" });
      const user = await storage.getUser(payload.userId);
      if (!user) return res.status(404).json({ error: "Usuário não encontrado" });
      const { passwordHash: _, ...safeUser } = user;
      res.json(safeUser);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ─── Auth: Definir/alterar senha ─────────────────────────────────────────────
  app.post("/api/auth/set-password", async (req, res) => {
    try {
      const { userId, password } = z.object({
        userId: z.string(),
        password: z.string().min(6, "Senha mínima de 6 caracteres"),
      }).parse(req.body);

      const passwordHash = await hashPassword(password);
      await storage.updateUser(userId, { passwordHash } as any);
      res.json({ success: true });
    } catch (err: any) {
      if (err.name === "ZodError") return res.status(400).json({ error: err.errors[0].message });
      res.status(500).json({ error: err.message });
    }
  });

  // ─── S3: Gerar URL assinada para upload ──────────────────────────────────────
  app.post("/api/s3/presign", async (req, res) => {
    try {
      if (!isS3Configured()) {
        return res.status(503).json({ error: "S3 não configurado no servidor" });
      }
      const { folder, ext, mimeType } = z.object({
        folder: z.enum(["documents", "avatars", "vehicles"]),
        ext: z.string().regex(/^[a-z0-9]+$/i),
        mimeType: z.string(),
      }).parse(req.body);

      const result = await generatePresignedUploadUrl(folder, ext, mimeType);
      res.json(result);
    } catch (err: any) {
      if (err.name === "ZodError") return res.status(400).json({ error: "Dados inválidos" });
      res.status(500).json({ error: err.message });
    }
  });

  // ─── Documentos do motorista: upload para S3 ou disco ────────────────────────
  const uploadMemory = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

  app.post("/api/drivers/:id/documents/upload", uploadMemory.single("file"), async (req: any, res) => {
    try {
      const { id } = req.params;
      const { docType } = z.object({ docType: z.enum(["cnh", "vehicle", "selfie"]) }).parse(req.body);
      if (!req.file) return res.status(400).json({ error: "Arquivo não enviado" });

      let fileUrl: string;

      if (isS3Configured()) {
        fileUrl = await uploadToS3(
          req.file.buffer,
          req.file.originalname,
          req.file.mimetype,
          `documents/${id}`
        );
      } else {
        const ext = path.extname(req.file.originalname);
        const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
        const filepath = path.join(process.cwd(), "uploads", filename);
        if (!fs.existsSync(path.join(process.cwd(), "uploads"))) {
          fs.mkdirSync(path.join(process.cwd(), "uploads"), { recursive: true });
        }
        fs.writeFileSync(filepath, req.file.buffer);
        fileUrl = `/uploads/${filename}`;
      }

      const fieldMap: Record<string, string> = {
        cnh: "documentCnhUrl",
        vehicle: "documentVehicleUrl",
        selfie: "documentSelfieUrl",
      };
      await storage.updateUser(id, { [fieldMap[docType]]: fileUrl } as any);

      res.json({ success: true, url: fileUrl, storage: isS3Configured() ? "s3" : "local" });
    } catch (err: any) {
      if (err.name === "ZodError") return res.status(400).json({ error: "Dados inválidos" });
      res.status(500).json({ error: err.message });
    }
  });

  return httpServer;
}

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  return `${m}m ${s}s`;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
