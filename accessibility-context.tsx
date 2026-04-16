import { createContext, useContext, useState, useEffect } from "react";

type Language = "pt" | "en" | "es";
type FontSize = "normal" | "large" | "extra-large";

interface AccessibilityContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  fontSize: FontSize;
  setFontSize: (size: FontSize) => void;
  highContrast: boolean;
  setHighContrast: (on: boolean) => void;
  t: (key: string) => string;
}

const translations: Record<string, Record<Language, string>> = {
  "app.greeting":           { pt: "Olá,",               en: "Hello,",             es: "Hola," },
  "app.passenger":          { pt: "Passageiro",          en: "Passenger",          es: "Pasajero" },
  "app.driver":             { pt: "Motorista",           en: "Driver",             es: "Conductor" },
  "app.admin":              { pt: "Administrador",       en: "Administrator",      es: "Administrador" },

  // Home tab
  "home.greeting":          { pt: "Boa tarde",           en: "Good afternoon",     es: "Buenas tardes" },
  "home.where":             { pt: "Para onde vai?",      en: "Where to?",          es: "¿A dónde vas?" },
  "home.origin":            { pt: "Localização atual",   en: "Current location",   es: "Ubicación actual" },
  "home.destination":       { pt: "Digite o destino...", en: "Enter destination...",es: "Ingresa el destino..." },
  "home.gps_active":        { pt: "GPS Ativo",           en: "GPS Active",         es: "GPS Activo" },
  "home.request_ride":      { pt: "Solicitar corrida",   en: "Request ride",       es: "Solicitar viaje" },
  "home.saved":             { pt: "Endereços salvos",    en: "Saved addresses",    es: "Direcciones guardadas" },
  "home.vehicle_select":    { pt: "Tipo de veículo",     en: "Vehicle type",       es: "Tipo de vehículo" },
  "home.payment":           { pt: "Pagamento",           en: "Payment",            es: "Pago" },
  "home.cash":              { pt: "Dinheiro",            en: "Cash",               es: "Efectivo" },
  "home.card":              { pt: "Cartão",              en: "Card",               es: "Tarjeta" },
  "home.pix":               { pt: "PIX",                 en: "PIX",                es: "PIX" },
  "home.active_ride":       { pt: "Corrida em andamento",en: "Ride in progress",   es: "Viaje en curso" },
  "home.view_active":       { pt: "Ver corrida ativa",   en: "View active ride",   es: "Ver viaje activo" },
  "home.outside_zone":      { pt: "Fora da cobertura",   en: "Outside service area",es: "Fuera de cobertura" },
  "home.estimated":         { pt: "estimado",            en: "estimated",          es: "estimado" },
  "home.sos":               { pt: "SOS Emergência",      en: "SOS Emergency",      es: "SOS Emergencia" },

  // Quick actions
  "quick.home":             { pt: "Casa",                en: "Home",               es: "Casa" },
  "quick.work":             { pt: "Trabalho",            en: "Work",               es: "Trabajo" },
  "quick.favorites":        { pt: "Favoritos",           en: "Favorites",          es: "Favoritos" },
  "quick.negotiate":        { pt: "Negocia",             en: "Negotiate",          es: "Negociar" },

  // Negotiate screen
  "neg.title":              { pt: "Negociar Corrida 🤝", en: "Negotiate Ride 🤝",  es: "Negociar Viaje 🤝" },
  "neg.subtitle":           { pt: "Proponha seu preço — motorista aceita ou contra-oferece", en: "Propose your price — driver accepts or counter-offers", es: "Propone tu precio — el conductor acepta o hace contraoferta" },
  "neg.your_price":         { pt: "💰 Sua proposta de preço", en: "💰 Your price proposal", es: "💰 Tu propuesta de precio" },
  "neg.destination":        { pt: "Para onde vai? (obrigatório)", en: "Where to? (required)", es: "¿A dónde vas? (obligatorio)" },
  "neg.origin":             { pt: "Origem (opcional — usa seu GPS)", en: "Origin (optional — uses your GPS)", es: "Origen (opcional — usa tu GPS)" },
  "neg.send":               { pt: "Propor R$",           en: "Propose R$",         es: "Proponer R$" },
  "neg.fill":               { pt: "Preencha os campos acima", en: "Fill the fields above", es: "Completa los campos arriba" },
  "neg.active_counter":     { pt: "⚡ Contra-proposta recebida!", en: "⚡ Counter-offer received!", es: "⚡ ¡Contraoferta recibida!" },
  "neg.active_sent":        { pt: "⏳ Proposta enviada…", en: "⏳ Proposal sent…",  es: "⏳ Propuesta enviada…" },
  "neg.accept":             { pt: "Aceitar R$",          en: "Accept R$",          es: "Aceptar R$" },
  "neg.cancel":             { pt: "Cancelar",            en: "Cancel",             es: "Cancelar" },
  "neg.view_counter":       { pt: "Ver contra-proposta do motorista →", en: "View driver counter-offer →", es: "Ver contraoferta del conductor →" },
  "neg.mode_active":        { pt: "Modo Negocia ativo",  en: "Negotiate mode on",  es: "Modo negociar activo" },

  // Vehicle types
  "vehicle.economy":        { pt: "Economy",             en: "Economy",            es: "Económico" },
  "vehicle.economy_desc":   { pt: "Econômico",           en: "Economic",           es: "Económico" },
  "vehicle.comfort":        { pt: "Comfort",             en: "Comfort",            es: "Confort" },
  "vehicle.comfort_desc":   { pt: "Mais conforto",       en: "More comfort",       es: "Más confort" },
  "vehicle.premium":        { pt: "Premium",             en: "Premium",            es: "Premium" },
  "vehicle.premium_desc":   { pt: "Categoria luxo",      en: "Luxury class",       es: "Categoría lujo" },

  // Ride
  "ride.tracking":          { pt: "Acompanhar corrida",  en: "Track ride",         es: "Seguir viaje" },
  "ride.cancel":            { pt: "Cancelar corrida",    en: "Cancel ride",        es: "Cancelar viaje" },
  "ride.sos":               { pt: "SOS Emergência",      en: "SOS Emergency",      es: "SOS Emergencia" },
  "ride.share":             { pt: "Compartilhar",        en: "Share",              es: "Compartir" },
  "ride.rate":              { pt: "Avaliar viagem",      en: "Rate trip",          es: "Calificar viaje" },
  "ride.new":               { pt: "Nova corrida",        en: "New ride",           es: "Nuevo viaje" },
  "ride.searching":         { pt: "Buscando motorista",  en: "Finding driver",     es: "Buscando conductor" },
  "ride.matched":           { pt: "Motorista confirmado",en: "Driver confirmed",   es: "Conductor confirmado" },
  "ride.arriving":          { pt: "Motorista chegando",  en: "Driver arriving",    es: "Conductor en camino" },
  "ride.in_progress":       { pt: "Em viagem",           en: "In progress",        es: "En viaje" },
  "ride.completed":         { pt: "Viagem concluída",    en: "Trip completed",     es: "Viaje completado" },
  "ride.cancelled":         { pt: "Viagem cancelada",    en: "Trip cancelled",     es: "Viaje cancelado" },
  "ride.call_vehicle":      { pt: "Chamar",              en: "Call",               es: "Llamar" },
  "ride.enter_destination": { pt: "Digite o destino",    en: "Enter destination",  es: "Ingresa el destino" },

  // Bottom nav
  "nav.home":               { pt: "Início",              en: "Home",               es: "Inicio" },
  "nav.activity":           { pt: "Atividade",           en: "Activity",           es: "Actividad" },
  "nav.wallet":             { pt: "Carteira",            en: "Wallet",             es: "Billetera" },
  "nav.account":            { pt: "Perfil",              en: "Profile",            es: "Perfil" },
  "nav.history":            { pt: "Histórico",           en: "History",            es: "Historial" },
  "nav.profile":            { pt: "Perfil",              en: "Profile",            es: "Perfil" },
  "nav.support":            { pt: "Suporte",             en: "Support",            es: "Soporte" },
  "nav.privacy":            { pt: "Privacidade",         en: "Privacy",            es: "Privacidad" },
  "nav.dashboard":          { pt: "Dashboard",           en: "Dashboard",          es: "Panel" },
  "nav.rides":              { pt: "Corridas",            en: "Rides",              es: "Viajes" },
  "nav.drivers":            { pt: "Motoristas",          en: "Drivers",            es: "Conductores" },
  "nav.zones":              { pt: "Zonas",               en: "Zones",              es: "Zonas" },
  "nav.settings":           { pt: "Preços",              en: "Pricing",            es: "Precios" },
  "nav.revenue":            { pt: "Faturamento",         en: "Revenue",            es: "Ingresos" },
  "nav.earnings":           { pt: "Ganhos",              en: "Earnings",           es: "Ganancias" },
  "nav.subscriptions":      { pt: "Mensalidades",        en: "Subscriptions",      es: "Suscripciones" },
  "nav.plans":              { pt: "Meu Plano",           en: "My Plan",            es: "Mi Plan" },

  // Profile / Account
  "profile.title":          { pt: "Meu Perfil",          en: "My Profile",         es: "Mi Perfil" },
  "profile.info":           { pt: "Informações",         en: "Information",        es: "Información" },
  "profile.switch":         { pt: "Trocar Perfil",       en: "Switch Profile",     es: "Cambiar Perfil" },
  "profile.accessibility":  { pt: "Acessibilidade",      en: "Accessibility",      es: "Accesibilidad" },
  "profile.font_size":      { pt: "Tamanho da fonte",    en: "Font size",          es: "Tamaño de fuente" },
  "profile.font_normal":    { pt: "Normal",              en: "Normal",             es: "Normal" },
  "profile.font_large":     { pt: "Grande",              en: "Large",              es: "Grande" },
  "profile.font_xl":        { pt: "Extra grande",        en: "Extra large",        es: "Extra grande" },
  "profile.language":       { pt: "Idioma",              en: "Language",           es: "Idioma" },
  "profile.high_contrast":  { pt: "Alto contraste",      en: "High contrast",      es: "Alto contraste" },
  "profile.security":       { pt: "Segurança e privacidade", en: "Security & privacy", es: "Seguridad y privacidad" },
  "profile.rating":         { pt: "Minha avaliação",     en: "My rating",          es: "Mi calificación" },
  "profile.refer":          { pt: "Indique amigos",      en: "Refer friends",      es: "Recomendar amigos" },
  "profile.refer_sub":      { pt: "Ganhe créditos grátis", en: "Earn free credits", es: "Gana créditos gratis" },
  "profile.notifications":  { pt: "Notificações",        en: "Notifications",      es: "Notificaciones" },
  "profile.notif_sub":      { pt: "Alertas ativos",      en: "Active alerts",      es: "Alertas activas" },
  "profile.notif_off":      { pt: "Alertas desativados", en: "Alerts off",         es: "Alertas desactivadas" },
  "profile.language_sub":   { pt: "Português (BR)",      en: "English",            es: "Español (PY)" },
  "profile.support_sub":    { pt: "Central de ajuda 24/7", en: "Help center 24/7", es: "Centro de ayuda 24/7" },
  "profile.terms":          { pt: "Termos de uso",       en: "Terms of use",       es: "Términos de uso" },
  "profile.terms_sub":      { pt: "Zupp Tecnologia · CNPJ 34.930.538/0001-17", en: "Zupp Technology · CNPJ 34.930.538/0001-17", es: "Zupp Tecnología · CNPJ 34.930.538/0001-17" },
  "profile.logout":         { pt: "Sair da conta",       en: "Sign out",           es: "Cerrar sesión" },
  "profile.verified":       { pt: "Passageiro verificado", en: "Verified passenger", es: "Pasajero verificado" },

  // Support
  "support.title":          { pt: "Suporte 24/7",        en: "24/7 Support",       es: "Soporte 24/7" },
  "support.subtitle":       { pt: "Estamos aqui para ajudar", en: "We're here to help", es: "Estamos aquí para ayudar" },
  "support.emergency":      { pt: "Emergência",          en: "Emergency",          es: "Emergencia" },
  "support.emergency_desc": { pt: "Ligue 190 (Polícia) ou 192 (SAMU)", en: "Call 190 (Police) or 192 (SAMU)", es: "Llame al 911 (Policía) o 132 (Ambulancia)" },
  "support.faq":            { pt: "Perguntas Frequentes", en: "FAQ",               es: "Preguntas Frecuentes" },
  "support.contact":        { pt: "Fale Conosco",        en: "Contact Us",         es: "Contáctenos" },
  "support.chat":           { pt: "Chat ao vivo",        en: "Live chat",          es: "Chat en vivo" },
  "support.email":          { pt: "E-mail",              en: "Email",              es: "Correo" },
  "support.phone":          { pt: "Telefone",            en: "Phone",              es: "Teléfono" },
  "support.report":         { pt: "Reportar problema",   en: "Report issue",       es: "Reportar problema" },
  "support.safety":         { pt: "Segurança",           en: "Safety",             es: "Seguridad" },

  // Privacy
  "privacy.title":          { pt: "Privacidade e LGPD",  en: "Privacy & LGPD",    es: "Privacidad y datos" },
  "privacy.subtitle":       { pt: "Seus dados estão protegidos", en: "Your data is protected", es: "Tus datos están protegidos" },
  "privacy.rights":         { pt: "Seus Direitos",       en: "Your Rights",        es: "Tus Derechos" },
  "privacy.data_collected": { pt: "Dados Coletados",     en: "Data Collected",     es: "Datos Recopilados" },
  "privacy.how_we_use":     { pt: "Como Usamos",         en: "How We Use",         es: "Cómo los Usamos" },
  "privacy.consent":        { pt: "Consentimento",       en: "Consent",            es: "Consentimiento" },
  "privacy.delete_data":    { pt: "Solicitar exclusão dos dados", en: "Request data deletion", es: "Solicitar eliminación de datos" },
  "privacy.download_data":  { pt: "Baixar meus dados",   en: "Download my data",   es: "Descargar mis datos" },
  "privacy.terms":          { pt: "Termos de Uso",       en: "Terms of Use",       es: "Términos de Uso" },

  // Language names
  "lang.pt":                { pt: "Português (BR)",      en: "Portuguese (BR)",    es: "Portugués (BR)" },
  "lang.en":                { pt: "Inglês",              en: "English",            es: "Inglés" },
  "lang.es":                { pt: "Espanhol (PY)",       en: "Spanish (PY)",       es: "Español (PY)" },
};

const AccessibilityContext = createContext<AccessibilityContextType>({
  language: "pt",
  setLanguage: () => {},
  fontSize: "normal",
  setFontSize: () => {},
  highContrast: false,
  setHighContrast: () => {},
  t: (key: string) => key,
});

export function AccessibilityProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>(
    () => (localStorage.getItem("zupp_lang") as Language) || "pt"
  );
  const [fontSize, setFontSizeState] = useState<FontSize>(
    () => (localStorage.getItem("zupp_font") as FontSize) || "normal"
  );
  const [highContrast, setHighContrastState] = useState<boolean>(
    () => localStorage.getItem("zupp_contrast") === "true"
  );

  const setLanguage = (lang: Language) => {
    localStorage.setItem("zupp_lang", lang);
    setLanguageState(lang);
  };

  const setFontSize = (size: FontSize) => {
    localStorage.setItem("zupp_font", size);
    setFontSizeState(size);
  };

  const setHighContrast = (on: boolean) => {
    localStorage.setItem("zupp_contrast", String(on));
    setHighContrastState(on);
  };

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove("font-normal", "font-large", "font-extra-large", "high-contrast");
    if (fontSize === "large") root.classList.add("font-large");
    if (fontSize === "extra-large") root.classList.add("font-extra-large");
    if (highContrast) root.classList.add("high-contrast");
  }, [fontSize, highContrast]);

  const t = (key: string): string => {
    return translations[key]?.[language] || translations[key]?.["pt"] || key;
  };

  return (
    <AccessibilityContext.Provider value={{ language, setLanguage, fontSize, setFontSize, highContrast, setHighContrast, t }}>
      {children}
    </AccessibilityContext.Provider>
  );
}

export const useAccessibility = () => useContext(AccessibilityContext);
