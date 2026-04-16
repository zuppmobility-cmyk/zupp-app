import { useLocation } from "wouter";
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import { Home, Clock, User, Car, ChevronRight, DollarSign, Settings, Users, BarChart3, Shield, MapPin, Activity, HeadphonesIcon, Globe, CreditCard, Crown, Gift, Megaphone, Zap, MessageSquare, Scan, Percent, Wallet, Building2, Download, HandshakeIcon, Server, type LucideIcon } from "lucide-react";
import { useUser } from "@/lib/user-context";
import { useAccessibility } from "@/lib/accessibility-context";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

type MenuItem = {
  title: string;
  url: string;
  icon: LucideIcon;
  iconColor?: string;
  badge?: string;
  badgeColor?: string;
};

export function AppSidebar() {
  const [location, navigate] = useLocation();
  const { currentUser, isDriver } = useUser();
  const { t, language, setLanguage } = useAccessibility();
  const { isMobile, setOpenMobile } = useSidebar();
  const isAdmin = currentUser?.role === "admin";
  const pt = language === "pt";

  const passengerItems: MenuItem[] = [
    { title: pt ? "Início" : "Home", url: "/", icon: Home, iconColor: "text-orange-500" },
    { title: pt ? "Negocia" : "Negotiate", url: "/negocia", icon: HandshakeIcon, iconColor: "text-amber-500", badge: pt ? "Novo" : "New", badgeColor: "bg-amber-500" },
    { title: pt ? "📲 Baixar Apps" : "📲 Download Apps", url: "/download", icon: Download, iconColor: "text-indigo-500", badge: "Instalar", badgeColor: "bg-indigo-500" },
    { title: pt ? "Atividade" : "Activity", url: "/history", icon: Clock, iconColor: "text-red-500" },
    { title: pt ? "Modo Turbo" : "Turbo Mode", url: "/turbo", icon: Zap, iconColor: "text-yellow-500", badge: pt ? "Economize" : "Save", badgeColor: "bg-amber-500" },
    { title: pt ? "Central de segurança" : "Safety Center", url: "/support", icon: Shield, iconColor: "text-blue-500" },
    { title: pt ? "Métodos de pagamento" : "Payment Methods", url: "/profile", icon: Wallet, iconColor: "text-blue-600" },
    { title: pt ? "Configurações" : "Settings", url: "/profile", icon: Settings, iconColor: "text-gray-500" },
    { title: pt ? "Meus Créditos" : "My Credits", url: "/bonus", icon: Wallet, iconColor: "text-emerald-500", badge: pt ? "R$10" : "R$10", badgeColor: "bg-emerald-500" },
    { title: pt ? "Convide Amigos" : "Invite Friends", url: "/referral", icon: Gift, iconColor: "text-pink-500" },
    { title: pt ? "Seja Motorista" : "Become a Driver", url: "/driver/register", icon: Car, iconColor: "text-orange-600" },
    { title: pt ? "Descontos" : "Discounts", url: "/turbo", icon: Percent, iconColor: "text-purple-500" },
    { title: pt ? "Planos" : "Plans", url: "/driver/plans", icon: Crown, iconColor: "text-yellow-600" },
    { title: pt ? "Anúncios" : "Ads", url: "/ads", icon: Megaphone, iconColor: "text-green-600" },
    { title: pt ? "Privacidade" : "Privacy", url: "/privacy", icon: Shield, iconColor: "text-gray-400" },
  ];

  const driverItems: MenuItem[] = [
    { title: pt ? "Dashboard" : "Dashboard", url: "/", icon: Car, iconColor: "text-orange-500" },
    { title: pt ? "Negocia" : "Negotiate", url: "/negocia", icon: HandshakeIcon, iconColor: "text-amber-500", badge: pt ? "Ofertas" : "Offers", badgeColor: "bg-amber-500" },
    { title: pt ? "📲 Baixar Apps" : "📲 Download Apps", url: "/download", icon: Download, iconColor: "text-indigo-500", badge: "Instalar", badgeColor: "bg-indigo-500" },
    { title: pt ? "Meus Planos" : "My Plans", url: "/driver/plans", icon: CreditCard, iconColor: "text-blue-500" },
    { title: pt ? "Ganhos" : "Earnings", url: "/driver/earnings", icon: DollarSign, iconColor: "text-green-500" },
    { title: pt ? "Histórico" : "History", url: "/history", icon: Clock, iconColor: "text-red-500" },
    { title: pt ? "Ajuda" : "Support", url: "/support", icon: HeadphonesIcon, iconColor: "text-purple-500" },
    { title: pt ? "Privacidade" : "Privacy", url: "/privacy", icon: Shield, iconColor: "text-gray-400" },
    { title: pt ? "Perfil" : "Profile", url: "/profile", icon: User, iconColor: "text-blue-600" },
  ];

  const adminItems: MenuItem[] = [
    { title: pt ? "Central de Operações" : "Operations", url: "/admin", icon: BarChart3, iconColor: "text-orange-500" },
    { title: pt ? "📊 Gráficos e Análises" : "📊 Analytics", url: "/admin/analytics", icon: BarChart3, iconColor: "text-amber-500", badge: "Novo", badgeColor: "bg-amber-500" },
    { title: pt ? "📲 Baixar Apps" : "📲 Download Apps", url: "/download", icon: Download, iconColor: "text-indigo-500", badge: "Instalar", badgeColor: "bg-indigo-500" },
    { title: pt ? "Corridas" : "Rides", url: "/admin/rides", icon: Activity, iconColor: "text-red-500" },
    { title: pt ? "Motoristas" : "Drivers", url: "/admin/drivers", icon: Users, iconColor: "text-blue-500" },
    { title: pt ? "Planos" : "Plans", url: "/admin/plans", icon: Crown, iconColor: "text-yellow-600" },
    { title: pt ? "Assinaturas" : "Subscriptions", url: "/admin/subscriptions", icon: CreditCard, iconColor: "text-purple-500" },
    { title: pt ? "Zonas" : "Zones", url: "/admin/zones", icon: MapPin, iconColor: "text-green-500" },
    { title: pt ? "Faturamento" : "Revenue", url: "/admin/revenue", icon: DollarSign, iconColor: "text-emerald-500" },
    { title: pt ? "Modo Turbo" : "Turbo Mode", url: "/admin/turbo", icon: Zap, iconColor: "text-yellow-500" },
    { title: pt ? "Anúncios" : "Ads", url: "/admin/ads", icon: Megaphone, iconColor: "text-pink-500" },
    { title: pt ? "Franqueados" : "Franchisees", url: "/admin/franchisees", icon: Building2, iconColor: "text-teal-500" },
    { title: pt ? "Portal Franqueado" : "Franchisee Portal", url: "/franchise", icon: Globe, iconColor: "text-cyan-500" },
    { title: pt ? "Segurança" : "Security", url: "/admin/security", icon: Shield, iconColor: "text-red-500", badge: "Novo", badgeColor: "bg-red-500" },
    { title: pt ? "Infraestrutura" : "Infrastructure", url: "/admin/infra", icon: Server, iconColor: "text-amber-500" },
    { title: pt ? "Pagamentos" : "Payments", url: "/admin/payments", icon: DollarSign, iconColor: "text-green-500" },
    { title: pt ? "Configurações" : "Settings", url: "/admin/settings", icon: Settings, iconColor: "text-gray-500" },
  ];

  const items = isAdmin ? adminItems : isDriver ? driverItems : passengerItems;
  const roleLabel = isAdmin ? (pt ? "Administrador" : "Admin") : isDriver ? (pt ? "Motorista" : "Driver") : (pt ? "Passageiro" : "Passenger");

  const handleNavigate = (url: string) => {
    navigate(url);
    if (isMobile) setOpenMobile(false);
  };

  return (
    <Sidebar>
      <SidebarHeader className="p-0 border-b-0">
        <div className="bg-gradient-to-br from-green-500 via-emerald-500 to-green-600 px-5 pt-10 pb-5">
          <div className="flex items-start justify-between mb-4">
            <div className="flex-1">
              <h2 className="text-white text-xl font-bold leading-tight">
                {currentUser?.name || "Zupp"}
              </h2>
              <button
                onClick={() => handleNavigate("/profile")}
                className="flex items-center gap-1 mt-1 group"
                data-testid="nav-edit-profile"
              >
                <span className="text-white/70 text-xs">{pt ? "Editar minhas informações" : "Edit my info"}</span>
                <ChevronRight className="w-3 h-3 text-white/50 group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>
            <Avatar className="w-14 h-14 border-2 border-white/30 shadow-lg">
              <AvatarFallback className="bg-white/20 text-white text-lg font-bold backdrop-blur-sm">
                {currentUser?.name?.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase() || "MO"}
              </AvatarFallback>
            </Avatar>
          </div>

          <button
            onClick={() => handleNavigate(isAdmin ? "/admin/turbo" : "/turbo")}
            className="w-full bg-yellow-300/90 hover:bg-yellow-300 rounded-xl px-4 py-2.5 flex items-center gap-3 transition-colors"
            data-testid="nav-turbo-banner"
          >
            <div className="flex items-center gap-1">
              <span className="text-green-800 font-extrabold text-sm">Movi</span>
              <span className="bg-green-700 text-yellow-300 text-[10px] font-bold px-1 py-0.5 rounded">ON</span>
            </div>
            <div className="flex-1 text-left">
              <span className="text-green-800 text-xs font-medium">
                {pt ? "Modo Turbo ativo" : "Turbo Mode active"}
              </span>
            </div>
            <Badge className="bg-green-600 text-white text-[10px] px-2 hover:bg-green-700">{pt ? "Ver" : "View"}</Badge>
          </button>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-2 py-2">
        <div className="space-y-0.5">
          {items.map((item) => {
            const isActive = location === item.url;
            return (
              <button
                key={item.title + item.url}
                onClick={() => handleNavigate(item.url)}
                className={`w-full flex items-center gap-3.5 px-3 py-3 rounded-xl transition-colors ${
                  isActive
                    ? "bg-green-500/10"
                    : "hover:bg-muted/50"
                }`}
                data-testid={`nav-${item.title.toLowerCase().replace(/\s+/g, '-')}`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${isActive ? "bg-green-500/10" : "bg-muted/60"}`}>
                  <item.icon className={`w-[18px] h-[18px] ${isActive ? "text-green-600" : item.iconColor || "text-muted-foreground"}`} />
                </div>
                <span className={`flex-1 text-left text-sm ${isActive ? "font-bold text-green-700" : "font-medium text-foreground"}`}>
                  {item.title}
                </span>
                {item.badge && (
                  <Badge className={`text-[10px] px-2 py-0 h-5 ${item.badgeColor || "bg-green-500"} text-white border-0`}>
                    {item.badge}
                  </Badge>
                )}
              </button>
            );
          })}
        </div>
      </SidebarContent>

      <SidebarFooter className="px-3 py-3 border-t border-border">
        <button
          onClick={() => setLanguage(language === "pt" ? "en" : "pt")}
          className="w-full flex items-center gap-3.5 px-3 py-2.5 rounded-xl hover:bg-muted/50 transition-colors"
          data-testid="button-toggle-language"
        >
          <div className="w-8 h-8 rounded-lg bg-muted/60 flex items-center justify-center">
            <Globe className="w-[18px] h-[18px] text-indigo-500" />
          </div>
          <span className="flex-1 text-left text-sm font-medium text-foreground">
            {language === "pt" ? "English" : "Português"}
          </span>
          <Badge variant="outline" className="text-[10px] h-5 px-2">{language.toUpperCase()}</Badge>
        </button>

        <div className="flex items-center gap-2 px-3 py-2 mt-1">
          <div className={`w-2 h-2 rounded-full ${isAdmin ? "bg-purple-500" : isDriver ? "bg-blue-500" : "bg-green-500"}`} />
          <span className="text-[11px] text-muted-foreground font-medium">{roleLabel}</span>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
