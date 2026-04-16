import { createContext, useContext, useState, ReactNode } from "react";
import type { Franchisee } from "@shared/schema";

const LS_KEY = "zupp_franchisee";

interface FranchiseeContextType {
  franchisee: Franchisee | null;
  setFranchisee: (f: Franchisee | null) => void;
  logout: () => void;
}

const FranchiseeContext = createContext<FranchiseeContextType>({
  franchisee: null,
  setFranchisee: () => {},
  logout: () => {},
});

export function FranchiseeProvider({ children }: { children: ReactNode }) {
  const [franchisee, setFranchiseeState] = useState<Franchisee | null>(() => {
    try {
      const s = localStorage.getItem(LS_KEY);
      return s ? JSON.parse(s) : null;
    } catch { return null; }
  });

  function setFranchisee(f: Franchisee | null) {
    setFranchiseeState(f);
    if (f) localStorage.setItem(LS_KEY, JSON.stringify(f));
    else localStorage.removeItem(LS_KEY);
  }

  function logout() { setFranchisee(null); }

  return (
    <FranchiseeContext.Provider value={{ franchisee, setFranchisee, logout }}>
      {children}
    </FranchiseeContext.Provider>
  );
}

export function useFranchisee() { return useContext(FranchiseeContext); }
