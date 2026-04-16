import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import FranchiseLogin from "@/pages/franchise-login";
import FranchiseDashboard from "@/pages/franchise-dashboard";
import { FranchiseeProvider } from "@/lib/franchisee-context";
import RideStatus from "@/pages/ride-status";
import History from "@/pages/history";
import Profile from "@/pages/profile";
import Support from "@/pages/support";
import Privacy from "@/pages/privacy";
import DriverDashboard from "@/pages/driver-dashboard";
import DriverEarnings from "@/pages/driver-earnings";
import AdminDashboard from "@/pages/admin-dashboard";
import AdminAnalytics from "@/pages/admin-analytics";
import AdminDrivers from "@/pages/admin-drivers";
import AdminSettings from "@/pages/admin-settings";
import AdminRevenue from "@/pages/admin-revenue";
import AdminZones from "@/pages/admin-zones";
import AdminRides from "@/pages/admin-rides";
import AdminSubscriptions from "@/pages/admin-subscriptions";
import AdminPlans from "@/pages/admin-plans";
import AdminFranchisees from "@/pages/admin-franchisees";
import AdminSecurity from "@/pages/admin-security";
import AdminInfra from "@/pages/admin-infra";
import AdminPayments from "@/pages/admin-payments";
import PassengerApp from "@/pages/passenger-app";
import DriverApp from "@/pages/driver-app";
import DriverPlans from "@/pages/driver-plans";
import DriverRegister from "@/pages/driver-register";
import Referral from "@/pages/referral";
import Bonus from "@/pages/bonus";
import Ads from "@/pages/ads";
import Turbo from "@/pages/turbo";
import NegociaPage from "@/pages/negocia";
import Setup from "@/pages/setup";
import DownloadPage from "@/pages/download";
import QRCodePage from "@/pages/qrcode";
import TermsPage from "@/pages/terms";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { UserProvider, useUser } from "@/lib/user-context";
import { AccessibilityProvider } from "@/lib/accessibility-context";
import { ZuppLogo } from "@/components/zupp-logo";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Redirect, useLocation } from "wouter";
import { ChevronLeft } from "lucide-react";
import type { User } from "@shared/schema";

function RoleGuard({ role, children }: { role: string; children: React.ReactNode }) {
  const { currentUser } = useUser();
  if (currentUser?.role !== role) return <Redirect to="/" />;
  return <>{children}</>;
}

function DriverGuard({ children }: { children: React.ReactNode }) {
  const { currentUser } = useUser();
  if (currentUser?.role !== "driver") return <Redirect to="/" />;
  return <>{children}</>;
}

const rootPaths = ["/", "/admin", "/driver"];

function BackButton() {
  const [location, navigate] = useLocation();
  const { currentUser } = useUser();
  const isRoot = rootPaths.includes(location);
  if (isRoot) return null;
  const backTo = currentUser?.role === "admin" ? "/admin" : currentUser?.role === "driver" ? "/" : "/";
  return (
    <button
      onClick={() => navigate(backTo)}
      className="flex items-center justify-center w-8 h-8 rounded-lg active:bg-muted/50 transition-colors -ml-1"
      data-testid="button-back"
    >
      <ChevronLeft className="w-5 h-5 text-foreground" />
    </button>
  );
}

function AppLayout() {
  const { currentUserId, setCurrentUser, currentUser, isDriver, setCurrentUserId } = useUser();
  const isAdmin = currentUser?.role === "admin";

  const { data: user, isLoading: userLoading, isError: userError } = useQuery<User>({
    queryKey: ["/api/users", currentUserId],
    queryFn: () => fetch(`/api/users/${currentUserId}`).then(r => r.json()),
    enabled: !!currentUserId,
    retry: 1,
  });

  // Keep currentUser in sync with the periodically-refreshed query
  useEffect(() => {
    if (user && !('error' in (user as any))) setCurrentUser(user);
  }, [user]);

  // If the user no longer exists on the server, clear the session safely
  useEffect(() => {
    if (!userLoading && currentUserId && (userError || (user && 'error' in (user as any)))) {
      localStorage.removeItem("zupp_user_id");
      localStorage.removeItem("zupp_token");
      setCurrentUserId("");
    }
  }, [userLoading, userError, user, currentUserId]);

  // No saved session → show login
  if (!currentUserId) return <Setup />;

  // Page-reload case: we have a userId but haven't loaded user data yet
  // AND the user didn't just login (currentUser would already be set from login response)
  if (userLoading && !currentUser) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-black">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-amber-500/30 border-t-amber-500 rounded-full animate-spin" />
          <p className="text-amber-400/60 text-sm">Carregando…</p>
        </div>
      </div>
    );
  }

  // No user data (error case handled by the effect above) — show login until effect fires
  if (!currentUser) return <Setup />;



  return (
    <SidebarProvider defaultOpen={false} style={{ "--sidebar-width": "16rem" } as React.CSSProperties}>
      <div className="flex h-screen w-full bg-background">
        <AppSidebar />
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          <header className="flex items-center gap-2 px-4 py-3 border-b border-border bg-background flex-shrink-0">
            <SidebarTrigger data-testid="button-sidebar-toggle" />
            <BackButton />
            <ZuppLogo size="sm" />
          </header>
          <main className="flex-1 overflow-y-auto">
            <div className="h-full overflow-y-auto">
              <Switch>
                <Route path="/">{() => isAdmin ? <Redirect to="/admin" /> : (isDriver ? <DriverApp /> : <PassengerApp />)}</Route>
                <Route path="/ride/:id" component={RideStatus} />
                <Route path="/history" component={History} />
                <Route path="/profile" component={Profile} />
                <Route path="/support" component={Support} />
                <Route path="/privacy" component={Privacy} />
                <Route path="/app/passenger" component={PassengerApp} />
                <Route path="/app/driver">{() => <DriverGuard><DriverApp /></DriverGuard>}</Route>
                <Route path="/driver">{() => <DriverGuard><DriverDashboard /></DriverGuard>}</Route>
                <Route path="/driver/earnings">{() => <DriverGuard><DriverEarnings /></DriverGuard>}</Route>
                <Route path="/driver/plans" component={DriverPlans} />
                <Route path="/driver/register" component={DriverRegister} />
                <Route path="/negocia" component={NegociaPage} />
                <Route path="/referral" component={Referral} />
                <Route path="/bonus" component={Bonus} />
                <Route path="/ads" component={Ads} />
                <Route path="/turbo" component={Turbo} />
                <Route path="/admin">{() => <RoleGuard role="admin"><AdminDashboard /></RoleGuard>}</Route>
                <Route path="/admin/analytics">{() => <RoleGuard role="admin"><AdminAnalytics /></RoleGuard>}</Route>
                <Route path="/admin/drivers">{() => <RoleGuard role="admin"><AdminDrivers /></RoleGuard>}</Route>
                <Route path="/admin/settings">{() => <RoleGuard role="admin"><AdminSettings /></RoleGuard>}</Route>
                <Route path="/admin/revenue">{() => <RoleGuard role="admin"><AdminRevenue /></RoleGuard>}</Route>
                <Route path="/admin/rides">{() => <RoleGuard role="admin"><AdminRides /></RoleGuard>}</Route>
                <Route path="/admin/zones">{() => <RoleGuard role="admin"><AdminZones /></RoleGuard>}</Route>
                <Route path="/admin/plans">{() => <RoleGuard role="admin"><AdminPlans /></RoleGuard>}</Route>
                <Route path="/admin/subscriptions">{() => <RoleGuard role="admin"><AdminSubscriptions /></RoleGuard>}</Route>
                <Route path="/admin/ads">{() => <RoleGuard role="admin"><Ads /></RoleGuard>}</Route>
                <Route path="/admin/turbo">{() => <RoleGuard role="admin"><Turbo /></RoleGuard>}</Route>
                <Route path="/admin/franchisees">{() => <RoleGuard role="admin"><AdminFranchisees /></RoleGuard>}</Route>
                <Route path="/admin/security">{() => <RoleGuard role="admin"><AdminSecurity /></RoleGuard>}</Route>
                <Route path="/admin/infra">{() => <RoleGuard role="admin"><AdminInfra /></RoleGuard>}</Route>
                <Route path="/admin/payments">{() => <RoleGuard role="admin"><AdminPayments /></RoleGuard>}</Route>
                <Route path="/download" component={DownloadPage} />
                <Route path="/terms" component={TermsPage} />
                <Route path="/driver-app">{() => <DriverGuard><DriverDashboard /></DriverGuard>}</Route>
                <Route component={NotFound} />
              </Switch>
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AccessibilityProvider>
          <FranchiseeProvider>
            <UserProvider>
              <Switch>
                <Route path="/franchise" component={FranchiseLogin} />
                <Route path="/franchise/dashboard" component={FranchiseDashboard} />
                <Route path="/download" component={DownloadPage} />
                <Route path="/qrcode" component={QRCodePage} />
                <Route>{() => <AppLayout />}</Route>
              </Switch>
              <Toaster />
            </UserProvider>
          </FranchiseeProvider>
        </AccessibilityProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
