import { db } from "./db";
import { users, vehicles, rides, settings, serviceZones, driverSubscriptions, referrals, ads, turboRules, userCredits, franchisees, franchiseePayments, negotiations, payments, walletTransactions } from "@shared/schema";
import { eq, desc, or, sql, and, gte, lte, count, sum, isNull, ilike, gt } from "drizzle-orm";
import { hashPassword } from "./auth";
import type { User, Vehicle, Ride, Settings, ServiceZone, DriverSubscription, Referral, Ad, InsertUser, InsertVehicle, InsertRide, InsertSettings, InsertServiceZone, InsertDriverSubscription, InsertReferral, InsertAd, TurboRule, InsertTurboRule, UserCredit, InsertUserCredit, Franchisee, InsertFranchisee, FranchiseePayment, InsertFranchiseePayment, Negotiation, InsertNegotiation, Payment, InsertPayment, WalletTransaction, InsertWalletTransaction } from "@shared/schema";
import { defaultPricing } from "@shared/schema";

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getAllUsers(): Promise<User[]>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: string, data: Partial<InsertUser>): Promise<User | undefined>;

  getVehicle(driverId: string): Promise<Vehicle | undefined>;
  createVehicle(vehicle: InsertVehicle): Promise<Vehicle>;
  upsertVehicle(driverId: string, data: Partial<InsertVehicle>): Promise<Vehicle>;

  getRide(id: string): Promise<Ride | undefined>;
  getAllRides(): Promise<Ride[]>;
  getRidesByPassenger(passengerId: string): Promise<Ride[]>;
  getRidesByDriver(driverId: string): Promise<Ride[]>;
  getPendingRides(): Promise<Ride[]>;
  getActiveRideByPassenger(passengerId: string): Promise<Ride | undefined>;
  getActiveRideByDriver(driverId: string): Promise<Ride | undefined>;
  createRide(ride: InsertRide): Promise<Ride>;
  updateRide(id: string, data: Partial<InsertRide & { completedAt: Date | null }>): Promise<Ride | undefined>;

  getDrivers(): Promise<User[]>;

  getSettings(key: string): Promise<any>;
  upsertSettings(key: string, value: any): Promise<Settings>;

  getAllServiceZones(): Promise<ServiceZone[]>;
  getActiveServiceZones(): Promise<ServiceZone[]>;
  getServiceZone(id: string): Promise<ServiceZone | undefined>;
  createServiceZone(zone: InsertServiceZone): Promise<ServiceZone>;
  updateServiceZone(id: string, data: Partial<InsertServiceZone & { isActive: boolean; activatedAt: Date | null }>): Promise<ServiceZone | undefined>;
  deleteServiceZone(id: string): Promise<boolean>;

  getDriverSubscription(driverId: string): Promise<DriverSubscription | undefined>;
  getAllSubscriptions(): Promise<DriverSubscription[]>;
  createSubscription(sub: InsertDriverSubscription): Promise<DriverSubscription>;
  updateSubscription(id: string, data: Partial<InsertDriverSubscription>): Promise<DriverSubscription | undefined>;
  deleteSubscription(id: string): Promise<boolean>;

  getReferralsByUser(userId: string): Promise<Referral[]>;
  getReferralsByReferred(userId: string): Promise<Referral[]>;
  getReferralByCode(code: string): Promise<Referral | undefined>;
  createReferral(data: InsertReferral): Promise<Referral>;
  updateReferral(id: string, data: any): Promise<Referral | undefined>;

  getAllAds(): Promise<Ad[]>;
  getActiveAds(): Promise<Ad[]>;
  createAd(data: InsertAd): Promise<Ad>;
  updateAd(id: string, data: Partial<InsertAd>): Promise<Ad | undefined>;
  deleteAd(id: string): Promise<boolean>;

  getAllTurboRules(): Promise<TurboRule[]>;
  getActiveTurboRules(): Promise<TurboRule[]>;
  createTurboRule(data: InsertTurboRule): Promise<TurboRule>;
  updateTurboRule(id: string, data: Partial<InsertTurboRule>): Promise<TurboRule | undefined>;
  deleteTurboRule(id: string): Promise<boolean>;

  getUserCredits(userId: string): Promise<UserCredit[]>;
  createUserCredit(data: InsertUserCredit): Promise<UserCredit>;
  updateUserCredit(id: string, data: Partial<InsertUserCredit>): Promise<UserCredit | undefined>;
  getAvailableCredits(userId: string): Promise<UserCredit[]>;
  getCompletedRideCount(passengerId: string): Promise<number>;

  getAllFranchisees(): Promise<Franchisee[]>;
  getFranchisee(id: string): Promise<Franchisee | undefined>;
  getFranchiseeByAccessCode(email: string, accessCode: string): Promise<Franchisee | undefined>;
  createFranchisee(data: InsertFranchisee): Promise<Franchisee>;
  updateFranchisee(id: string, data: Partial<InsertFranchisee>): Promise<Franchisee | undefined>;
  deleteFranchisee(id: string): Promise<boolean>;
  getFranchiseeRevenue(city: string, state: string, since?: Date): Promise<{ totalRevenue: number; totalRides: number; completedRides: Ride[] }>;
  getDriversByCity(city: string): Promise<User[]>;
  getPaymentsByFranchisee(franchiseeId: string): Promise<FranchiseePayment[]>;
  createFranchiseePayment(data: InsertFranchiseePayment): Promise<FranchiseePayment>;
  getLastPayment(franchiseeId: string): Promise<FranchiseePayment | undefined>;

  getAdminStats(): Promise<{
    totalRides: number;
    completedRides: number;
    activeRides: number;
    totalRevenue: number;
    totalDrivers: number;
    onlineDrivers: number;
    totalPassengers: number;
    pendingApprovals: number;
  }>;

  createNegotiation(data: InsertNegotiation): Promise<Negotiation>;
  getNegotiationsByPassenger(passengerId: string): Promise<Negotiation[]>;
  getOpenNegotiations(): Promise<Negotiation[]>;
  getNegotiation(id: string): Promise<Negotiation | undefined>;
  updateNegotiation(id: string, data: Partial<InsertNegotiation & { driverId: string | null; rideId: string | null; driverCounterPrice: number | null; expiresAt: Date | null }>): Promise<Negotiation | undefined>;

  createPayment(data: InsertPayment): Promise<Payment>;
  getPayment(id: string): Promise<Payment | undefined>;
  getPaymentByRide(rideId: string): Promise<Payment | undefined>;
  getPaymentsByPassenger(passengerId: string): Promise<Payment[]>;
  getPaymentsByDriver(driverId: string): Promise<Payment[]>;
  getAllPayments(limit?: number): Promise<Payment[]>;
  updatePayment(id: string, data: Partial<InsertPayment & { paidAt: Date | null }>): Promise<Payment | undefined>;
  getPaymentStats(): Promise<{ total: number; byMethod: Record<string, number>; byStatus: Record<string, number>; totalAmount: number; todayAmount: number; pendingAmount: number }>;

  createWalletTransaction(data: InsertWalletTransaction): Promise<WalletTransaction>;
  getWalletTransactions(driverId: string, limit?: number): Promise<WalletTransaction[]>;

  seedData(): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async getAllUsers(): Promise<User[]> {
    return db.select().from(users).orderBy(desc(users.createdAt));
  }

  async createUser(user: InsertUser): Promise<User> {
    const [created] = await db.insert(users).values(user).returning();
    return created;
  }

  async updateUser(id: string, data: Partial<InsertUser>): Promise<User | undefined> {
    const [updated] = await db.update(users).set(data).where(eq(users.id, id)).returning();
    return updated;
  }

  async getVehicle(driverId: string): Promise<Vehicle | undefined> {
    const [vehicle] = await db.select().from(vehicles).where(eq(vehicles.driverId, driverId));
    return vehicle;
  }

  async createVehicle(vehicle: InsertVehicle): Promise<Vehicle> {
    const [created] = await db.insert(vehicles).values(vehicle).returning();
    return created;
  }

  async upsertVehicle(driverId: string, data: Partial<InsertVehicle>): Promise<Vehicle> {
    const existing = await this.getVehicle(driverId);
    if (existing) {
      const [updated] = await db.update(vehicles).set(data).where(eq(vehicles.driverId, driverId)).returning();
      return updated;
    } else {
      const [created] = await db.insert(vehicles).values({ driverId, ...data } as InsertVehicle).returning();
      return created;
    }
  }

  async getRide(id: string): Promise<Ride | undefined> {
    const [ride] = await db.select().from(rides).where(eq(rides.id, id));
    return ride;
  }

  async getAllRides(): Promise<Ride[]> {
    return db.select().from(rides).orderBy(desc(rides.createdAt));
  }

  async getRidesByPassenger(passengerId: string): Promise<Ride[]> {
    return db.select().from(rides).where(eq(rides.passengerId, passengerId)).orderBy(desc(rides.createdAt));
  }

  async getRidesByDriver(driverId: string): Promise<Ride[]> {
    return db.select().from(rides).where(eq(rides.driverId, driverId)).orderBy(desc(rides.createdAt));
  }

  async getPendingRides(): Promise<Ride[]> {
    return db.select().from(rides).where(eq(rides.status, "searching")).orderBy(desc(rides.createdAt));
  }

  async getActiveRideByPassenger(passengerId: string): Promise<Ride | undefined> {
    const activeStatuses = ["searching", "matched", "arriving", "in_progress"];
    const result = await db.select().from(rides).where(eq(rides.passengerId, passengerId)).orderBy(desc(rides.createdAt));
    return result.find(r => activeStatuses.includes(r.status));
  }

  async getActiveRideByDriver(driverId: string): Promise<Ride | undefined> {
    const activeStatuses = ["matched", "arriving", "in_progress"];
    const result = await db.select().from(rides).where(eq(rides.driverId, driverId)).orderBy(desc(rides.createdAt));
    return result.find(r => activeStatuses.includes(r.status));
  }

  async createRide(ride: InsertRide): Promise<Ride> {
    const [created] = await db.insert(rides).values(ride).returning();
    return created;
  }

  async updateRide(id: string, data: any): Promise<Ride | undefined> {
    const [updated] = await db.update(rides).set(data).where(eq(rides.id, id)).returning();
    return updated;
  }

  async getDrivers(): Promise<User[]> {
    return db.select().from(users).where(eq(users.role, "driver"));
  }

  async getSettings(key: string): Promise<any> {
    const [setting] = await db.select().from(settings).where(eq(settings.key, key));
    return setting?.value ?? null;
  }

  async upsertSettings(key: string, value: any): Promise<Settings> {
    const existing = await db.select().from(settings).where(eq(settings.key, key));
    if (existing.length > 0) {
      const [updated] = await db.update(settings)
        .set({ value, updatedAt: new Date() })
        .where(eq(settings.key, key))
        .returning();
      return updated;
    }
    const [created] = await db.insert(settings).values({ key, value }).returning();
    return created;
  }

  async getAllServiceZones(): Promise<ServiceZone[]> {
    return db.select().from(serviceZones).orderBy(desc(serviceZones.createdAt));
  }

  async getActiveServiceZones(): Promise<ServiceZone[]> {
    return db.select().from(serviceZones).where(eq(serviceZones.isActive, true));
  }

  async getServiceZone(id: string): Promise<ServiceZone | undefined> {
    const [zone] = await db.select().from(serviceZones).where(eq(serviceZones.id, id));
    return zone;
  }

  async createServiceZone(zone: InsertServiceZone): Promise<ServiceZone> {
    const [created] = await db.insert(serviceZones).values(zone).returning();
    return created;
  }

  async updateServiceZone(id: string, data: any): Promise<ServiceZone | undefined> {
    const [updated] = await db.update(serviceZones).set(data).where(eq(serviceZones.id, id)).returning();
    return updated;
  }

  async deleteServiceZone(id: string): Promise<boolean> {
    const result = await db.delete(serviceZones).where(eq(serviceZones.id, id)).returning();
    return result.length > 0;
  }

  async getDriverSubscription(driverId: string): Promise<DriverSubscription | undefined> {
    const [sub] = await db.select().from(driverSubscriptions).where(eq(driverSubscriptions.driverId, driverId));
    return sub;
  }

  async getAllSubscriptions(): Promise<DriverSubscription[]> {
    return db.select().from(driverSubscriptions).orderBy(desc(driverSubscriptions.createdAt));
  }

  async createSubscription(sub: InsertDriverSubscription): Promise<DriverSubscription> {
    const [created] = await db.insert(driverSubscriptions).values(sub).returning();
    return created;
  }

  async updateSubscription(id: string, data: any): Promise<DriverSubscription | undefined> {
    const [updated] = await db.update(driverSubscriptions).set(data).where(eq(driverSubscriptions.id, id)).returning();
    return updated;
  }

  async deleteSubscription(id: string): Promise<boolean> {
    const result = await db.delete(driverSubscriptions).where(eq(driverSubscriptions.id, id)).returning();
    return result.length > 0;
  }

  async getReferralsByUser(userId: string): Promise<Referral[]> {
    return db.select().from(referrals).where(eq(referrals.referrerUserId, userId)).orderBy(desc(referrals.createdAt));
  }

  async getReferralsByReferred(userId: string): Promise<Referral[]> {
    return db.select().from(referrals).where(eq(referrals.referredUserId, userId)).orderBy(desc(referrals.createdAt));
  }

  async getReferralByCode(code: string): Promise<Referral | undefined> {
    const [referral] = await db.select().from(referrals).where(eq(referrals.referralCode, code));
    return referral;
  }

  async createReferral(data: InsertReferral): Promise<Referral> {
    const [created] = await db.insert(referrals).values(data).returning();
    return created;
  }

  async updateReferral(id: string, data: any): Promise<Referral | undefined> {
    const [updated] = await db.update(referrals).set(data).where(eq(referrals.id, id)).returning();
    return updated;
  }

  async getAllAds(): Promise<Ad[]> {
    return db.select().from(ads).orderBy(desc(ads.createdAt));
  }

  async getActiveAds(): Promise<Ad[]> {
    return db.select().from(ads).where(eq(ads.status, "active")).orderBy(desc(ads.createdAt));
  }

  async createAd(data: InsertAd): Promise<Ad> {
    const [created] = await db.insert(ads).values(data).returning();
    return created;
  }

  async updateAd(id: string, data: Partial<InsertAd>): Promise<Ad | undefined> {
    const [updated] = await db.update(ads).set(data).where(eq(ads.id, id)).returning();
    return updated;
  }

  async deleteAd(id: string): Promise<boolean> {
    const result = await db.delete(ads).where(eq(ads.id, id)).returning();
    return result.length > 0;
  }

  async getAllTurboRules(): Promise<TurboRule[]> {
    return db.select().from(turboRules).orderBy(desc(turboRules.createdAt));
  }

  async getActiveTurboRules(): Promise<TurboRule[]> {
    return db.select().from(turboRules).where(eq(turboRules.isActive, true));
  }

  async createTurboRule(data: InsertTurboRule): Promise<TurboRule> {
    const [created] = await db.insert(turboRules).values(data).returning();
    return created;
  }

  async updateTurboRule(id: string, data: Partial<InsertTurboRule>): Promise<TurboRule | undefined> {
    const [updated] = await db.update(turboRules).set(data).where(eq(turboRules.id, id)).returning();
    return updated;
  }

  async deleteTurboRule(id: string): Promise<boolean> {
    const result = await db.delete(turboRules).where(eq(turboRules.id, id)).returning();
    return result.length > 0;
  }

  async getUserCredits(userId: string): Promise<UserCredit[]> {
    return db.select().from(userCredits).where(eq(userCredits.userId, userId)).orderBy(desc(userCredits.createdAt));
  }

  async createUserCredit(data: InsertUserCredit): Promise<UserCredit> {
    const [created] = await db.insert(userCredits).values(data).returning();
    return created;
  }

  async updateUserCredit(id: string, data: Partial<InsertUserCredit>): Promise<UserCredit | undefined> {
    const [updated] = await db.update(userCredits).set(data).where(eq(userCredits.id, id)).returning();
    return updated;
  }

  async getAvailableCredits(userId: string): Promise<UserCredit[]> {
    return db.select().from(userCredits)
      .where(and(eq(userCredits.userId, userId), eq(userCredits.status, "unlocked")))
      .orderBy(userCredits.createdAt);
  }

  async getCompletedRideCount(passengerId: string): Promise<number> {
    const result = await db.select({ count: count() })
      .from(rides)
      .where(and(eq(rides.passengerId, passengerId), eq(rides.status, "completed")));
    return result[0]?.count || 0;
  }

  async getAdminStats() {
    const allRides = await db.select().from(rides);
    const allUsers = await db.select().from(users);

    const completedRides = allRides.filter(r => r.status === "completed");
    const activeRides = allRides.filter(r => ["searching", "matched", "arriving", "in_progress"].includes(r.status));
    const drivers = allUsers.filter(u => u.role === "driver");
    const passengers = allUsers.filter(u => u.role === "passenger");
    const pendingApprovals = drivers.filter(d => d.documentStatus === "pending");
    const onlineDrivers = drivers.filter(d => d.isOnline);
    const totalRevenue = completedRides.reduce((sum, r) => sum + (r.fare || 0), 0);

    return {
      totalRides: allRides.length,
      completedRides: completedRides.length,
      activeRides: activeRides.length,
      totalRevenue,
      totalDrivers: drivers.length,
      onlineDrivers: onlineDrivers.length,
      totalPassengers: passengers.length,
      pendingApprovals: pendingApprovals.length,
    };
  }

  async getAllFranchisees(): Promise<Franchisee[]> {
    return await db.select().from(franchisees).orderBy(desc(franchisees.createdAt));
  }

  async getFranchisee(id: string): Promise<Franchisee | undefined> {
    const [f] = await db.select().from(franchisees).where(eq(franchisees.id, id));
    return f;
  }

  async createFranchisee(data: InsertFranchisee): Promise<Franchisee> {
    const [f] = await db.insert(franchisees).values(data).returning();
    return f;
  }

  async updateFranchisee(id: string, data: Partial<InsertFranchisee>): Promise<Franchisee | undefined> {
    const [f] = await db.update(franchisees).set(data).where(eq(franchisees.id, id)).returning();
    return f;
  }

  async deleteFranchisee(id: string): Promise<boolean> {
    const result = await db.delete(franchisees).where(eq(franchisees.id, id)).returning();
    return result.length > 0;
  }

  async getFranchiseeByAccessCode(email: string, accessCode: string): Promise<Franchisee | undefined> {
    const [f] = await db.select().from(franchisees)
      .where(and(ilike(franchisees.email, email), ilike(franchisees.accessCode, accessCode)));
    return f;
  }

  async getDriversByCity(city: string): Promise<User[]> {
    // Drivers who have done rides in this city
    const driverIds = await db.selectDistinct({ driverId: rides.driverId })
      .from(rides)
      .where(and(
        or(ilike(rides.origin, `%${city}%`), ilike(rides.destination, `%${city}%`)),
        sql`${rides.driverId} is not null`
      ));
    const ids = driverIds.map(d => d.driverId).filter(Boolean) as string[];
    if (ids.length === 0) return [];
    return await db.select().from(users)
      .where(and(eq(users.role, "driver"), sql`${users.id} = ANY(${ids})`));
  }

  async getFranchiseeRevenue(city: string, state: string, since?: Date): Promise<{ totalRevenue: number; totalRides: number; completedRides: Ride[] }> {
    const conditions = [
      eq(rides.status, "completed"),
      or(
        ilike(rides.origin, `%${city}%`),
        ilike(rides.destination, `%${city}%`)
      ),
    ];
    if (since) conditions.push(gt(rides.completedAt, since));
    const allRides = await db.select().from(rides).where(and(...conditions as any[]));
    const totalRevenue = allRides.reduce((sum, r) => sum + (r.fare || 0), 0);
    return { totalRevenue, totalRides: allRides.length, completedRides: allRides };
  }

  async getPaymentsByFranchisee(franchiseeId: string): Promise<FranchiseePayment[]> {
    return await db.select().from(franchiseePayments)
      .where(eq(franchiseePayments.franchiseeId, franchiseeId))
      .orderBy(desc(franchiseePayments.createdAt));
  }

  async createFranchiseePayment(data: InsertFranchiseePayment): Promise<FranchiseePayment> {
    const [p] = await db.insert(franchiseePayments).values(data).returning();
    return p;
  }

  async getLastPayment(franchiseeId: string): Promise<FranchiseePayment | undefined> {
    const [p] = await db.select().from(franchiseePayments)
      .where(eq(franchiseePayments.franchiseeId, franchiseeId))
      .orderBy(desc(franchiseePayments.createdAt))
      .limit(1);
    return p;
  }

  async seedData(): Promise<void> {
    const adminEnvEmail = process.env.ADMIN_EMAIL;
    const adminEnvPassword = process.env.ADMIN_PASSWORD;
    if (adminEnvEmail || adminEnvPassword) {
      const ph = adminEnvPassword ? await hashPassword(adminEnvPassword) : undefined;

      if (adminEnvEmail) {
        const [userWithEmail] = await db.select().from(users).where(eq(users.email, adminEnvEmail)).limit(1);
        if (userWithEmail) {
          const upd: Record<string, any> = { role: "admin" };
          if (ph) upd.passwordHash = ph;
          await db.update(users).set(upd).where(eq(users.id, userWithEmail.id));
        } else {
          const [existingAdmin] = await db.select().from(users).where(eq(users.role, "admin")).limit(1);
          if (existingAdmin) {
            const upd: Record<string, any> = { email: adminEnvEmail };
            if (ph) upd.passwordHash = ph;
            await db.update(users).set(upd).where(eq(users.id, existingAdmin.id));
          }
        }
      } else if (adminEnvPassword && ph) {
        const [existingAdmin] = await db.select().from(users).where(eq(users.role, "admin")).limit(1);
        if (existingAdmin) {
          await db.update(users).set({ passwordHash: ph } as any).where(eq(users.id, existingAdmin.id));
        }
      }
    }

    const existing = await db.select().from(users).limit(1);
    if (existing.length > 0) return;

    const admin = await this.createUser({
      name: "Admin Zupp",
      email: adminEnvEmail || "admin@zupp.com",
      phone: "+55 11 90000-0000",
      role: "admin",
      rating: 5.0,
      totalRides: 0,
      avatar: null,
      isOnline: true,
      documentStatus: "approved",
    });
    if (adminEnvPassword) {
      const ph = await hashPassword(adminEnvPassword);
      await db.update(users).set({ passwordHash: ph } as any).where(eq(users.id, admin.id));
    }

    const passenger1 = await this.createUser({
      name: "Ana Costa",
      email: "ana@zupp.com",
      phone: "+55 11 98765-4321",
      role: "passenger",
      rating: 4.8,
      totalRides: 47,
      avatar: null,
      isOnline: true,
    });

    const driver1 = await this.createUser({
      name: "Carlos Mendes",
      email: "carlos@zupp.com",
      phone: "+55 11 91234-5678",
      role: "driver",
      rating: 4.9,
      totalRides: 312,
      avatar: null,
      isOnline: true,
      documentStatus: "approved",
      documentCnh: "CNH-12345678",
      documentVehicle: "CRLV-2024-SP",
    });

    const driver2 = await this.createUser({
      name: "Fernanda Lima",
      email: "fernanda@zupp.com",
      phone: "+55 11 99876-5432",
      role: "driver",
      rating: 4.7,
      totalRides: 198,
      avatar: null,
      isOnline: true,
      documentStatus: "approved",
      documentCnh: "CNH-87654321",
      documentVehicle: "CRLV-2024-RJ",
    });

    const driver3 = await this.createUser({
      name: "Ricardo Santos",
      email: "ricardo@zupp.com",
      phone: "+55 11 92345-6789",
      role: "driver",
      rating: 4.6,
      totalRides: 89,
      avatar: null,
      isOnline: false,
      documentStatus: "pending",
      documentCnh: "CNH-11112222",
      documentVehicle: "CRLV-2024-MG",
    });

    await this.createVehicle({
      driverId: driver1.id,
      model: "Toyota Corolla",
      color: "Prata",
      licensePlate: "ABC-1234",
      type: "comfort",
    });

    await this.createVehicle({
      driverId: driver2.id,
      model: "Honda Civic",
      color: "Preto",
      licensePlate: "DEF-5678",
      type: "premium",
    });

    await this.createVehicle({
      driverId: driver3.id,
      model: "Volkswagen Gol",
      color: "Branco",
      licensePlate: "GHI-9012",
      type: "economy",
    });

    await this.upsertSettings("pricing", defaultPricing);

    const now = new Date();
    const past = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    await db.insert(rides).values([
      {
        passengerId: passenger1.id,
        driverId: driver1.id,
        origin: "Av. Paulista, 1000",
        destination: "Aeroporto de Congonhas",
        status: "completed",
        vehicleType: "comfort",
        fare: 45.50,
        distance: 12.3,
        duration: 28,
        passengerRating: 5,
        driverRating: 5,
        paymentMethod: "card",
        paymentStatus: "paid",
        createdAt: past(1),
        completedAt: past(1),
      },
      {
        passengerId: passenger1.id,
        driverId: driver2.id,
        origin: "Shopping Ibirapuera",
        destination: "Parque Villa-Lobos",
        status: "completed",
        vehicleType: "premium",
        fare: 62.80,
        distance: 15.7,
        duration: 35,
        passengerRating: 5,
        driverRating: 4,
        paymentMethod: "pix",
        paymentStatus: "paid",
        createdAt: past(2),
        completedAt: past(2),
      },
      {
        passengerId: passenger1.id,
        driverId: driver3.id,
        origin: "Estação Sé",
        destination: "Mercado Municipal",
        status: "completed",
        vehicleType: "economy",
        fare: 18.90,
        distance: 3.2,
        duration: 12,
        passengerRating: 4,
        driverRating: 5,
        paymentMethod: "cash",
        paymentStatus: "paid",
        createdAt: past(3),
        completedAt: past(3),
      },
      {
        passengerId: passenger1.id,
        driverId: driver1.id,
        origin: "Pinheiros",
        destination: "Vila Madalena",
        status: "completed",
        vehicleType: "economy",
        fare: 22.40,
        distance: 5.1,
        duration: 18,
        passengerRating: 5,
        driverRating: 5,
        paymentMethod: "cash",
        paymentStatus: "paid",
        createdAt: past(5),
        completedAt: past(5),
      },
      {
        passengerId: passenger1.id,
        driverId: driver2.id,
        origin: "Moema",
        destination: "Itaim Bibi",
        status: "cancelled",
        vehicleType: "comfort",
        fare: null,
        distance: null,
        duration: null,
        paymentStatus: "refunded",
        createdAt: past(7),
      },
    ]);
  }

  async createNegotiation(data: InsertNegotiation): Promise<Negotiation> {
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000); // 30 min
    const [created] = await db.insert(negotiations).values({ ...data, expiresAt }).returning();
    return created;
  }

  async getNegotiationsByPassenger(passengerId: string): Promise<Negotiation[]> {
    return db.select().from(negotiations).where(eq(negotiations.passengerId, passengerId)).orderBy(desc(negotiations.createdAt));
  }

  async getOpenNegotiations(): Promise<Negotiation[]> {
    return db.select().from(negotiations)
      .where(or(eq(negotiations.status, "open"), eq(negotiations.status, "countered")))
      .orderBy(desc(negotiations.createdAt));
  }

  async getNegotiation(id: string): Promise<Negotiation | undefined> {
    const [neg] = await db.select().from(negotiations).where(eq(negotiations.id, id));
    return neg;
  }

  async updateNegotiation(id: string, data: any): Promise<Negotiation | undefined> {
    const [updated] = await db.update(negotiations).set(data).where(eq(negotiations.id, id)).returning();
    return updated;
  }

  async createPayment(data: InsertPayment): Promise<Payment> {
    const [created] = await db.insert(payments).values(data).returning();
    return created;
  }

  async getPayment(id: string): Promise<Payment | undefined> {
    const [p] = await db.select().from(payments).where(eq(payments.id, id));
    return p;
  }

  async getPaymentByRide(rideId: string): Promise<Payment | undefined> {
    const [p] = await db.select().from(payments).where(eq(payments.rideId, rideId));
    return p;
  }

  async getPaymentsByPassenger(passengerId: string): Promise<Payment[]> {
    return db.select().from(payments).where(eq(payments.passengerId, passengerId)).orderBy(desc(payments.createdAt));
  }

  async getPaymentsByDriver(driverId: string): Promise<Payment[]> {
    return db.select().from(payments).where(eq(payments.driverId, driverId)).orderBy(desc(payments.createdAt));
  }

  async getAllPayments(limit = 200): Promise<Payment[]> {
    return db.select().from(payments).orderBy(desc(payments.createdAt)).limit(limit);
  }

  async updatePayment(id: string, data: any): Promise<Payment | undefined> {
    const [updated] = await db.update(payments).set(data).where(eq(payments.id, id)).returning();
    return updated;
  }

  async getPaymentStats(): Promise<{ total: number; byMethod: Record<string, number>; byStatus: Record<string, number>; totalAmount: number; todayAmount: number; pendingAmount: number }> {
    const all = await db.select().from(payments);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const byMethod: Record<string, number> = {};
    const byStatus: Record<string, number> = {};
    let totalAmount = 0;
    let todayAmount = 0;
    let pendingAmount = 0;

    for (const p of all) {
      byMethod[p.method] = (byMethod[p.method] || 0) + 1;
      byStatus[p.status] = (byStatus[p.status] || 0) + 1;
      if (p.status === "paid") {
        totalAmount += p.amount;
        if (p.paidAt && new Date(p.paidAt) >= today) todayAmount += p.amount;
      }
      if (p.status === "pending" || p.status === "processing") {
        pendingAmount += p.amount;
      }
    }

    return { total: all.length, byMethod, byStatus, totalAmount, todayAmount, pendingAmount };
  }

  async createWalletTransaction(data: InsertWalletTransaction): Promise<WalletTransaction> {
    const [tx] = await db.insert(walletTransactions).values(data).returning();
    return tx;
  }

  async getWalletTransactions(driverId: string, limit = 50): Promise<WalletTransaction[]> {
    return db.select().from(walletTransactions)
      .where(eq(walletTransactions.driverId, driverId))
      .orderBy(desc(walletTransactions.createdAt))
      .limit(limit);
  }
}

export const storage = new DatabaseStorage();
