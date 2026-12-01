import { create } from "zustand";
export const useUI = create<{
  collapsed: boolean;
  mobileOpen: boolean;
  searchOpen: boolean;
  toggle: () => void;
  setMobile: (open: boolean) => void;
  setSearch: (open: boolean) => void;
}>((set) => ({
  collapsed: false,
  mobileOpen: false,
  searchOpen: false,
  toggle: () => set((s) => ({ collapsed: !s.collapsed })),
  setMobile: (mobileOpen) => set({ mobileOpen }),
  setSearch: (searchOpen) => set({ searchOpen }),
}));
