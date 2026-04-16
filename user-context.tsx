import { createContext, useContext, useState, useEffect } from "react";
import type { User } from "@shared/schema";

interface UserContextType {
  currentUser: User | null;
  setCurrentUser: (user: User | null) => void;
  currentUserId: string;
  setCurrentUserId: (id: string) => void;
  isDriver: boolean;
}

const UserContext = createContext<UserContextType>({
  currentUser: null,
  setCurrentUser: () => {},
  currentUserId: "",
  setCurrentUserId: () => {},
  isDriver: false,
});

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [currentUserId, setCurrentUserIdState] = useState<string>(
    () => localStorage.getItem("zupp_user_id") || ""
  );
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const setCurrentUserId = (id: string) => {
    localStorage.setItem("zupp_user_id", id);
    setCurrentUserIdState(id);
  };

  const isDriver = currentUser?.role === "driver";

  return (
    <UserContext.Provider value={{ currentUser, setCurrentUser, currentUserId, setCurrentUserId, isDriver }}>
      {children}
    </UserContext.Provider>
  );
}

export const useUser = () => useContext(UserContext);
