import { createContext, useContext, useState, type ReactNode } from "react";
import type { TruckItem } from "@/data/mock";

type AppStateValue = {
  checkedIn: boolean;
  delivered: string[];
  cash: number;
  checkIn: (load: TruckItem[]) => void;
  reset: () => void;
};

const AppState = createContext<AppStateValue | undefined>(undefined);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [checkedIn, setCheckedIn] = useState(false);
  const [delivered, setDelivered] = useState<string[]>([]);
  const [cash, setCash] = useState(0);

  return (
    <AppState.Provider
      value={{
        checkedIn,
        delivered,
        cash,
        checkIn: () => setCheckedIn(true),
        reset: () => {
          setCheckedIn(false);
          setDelivered([]);
          setCash(0);
        },
      }}
    >
      {children}
    </AppState.Provider>
  );
}

export function useAppState() {
  const value = useContext(AppState);
  if (!value) throw new Error("useAppState must be used inside AppStateProvider");
  return value;
}
