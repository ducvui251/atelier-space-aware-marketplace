"use client";

import * as React from "react";
import type { AccountProfile, Artist, Artwork } from "@/types";
import { usePathname, useRouter } from "next/navigation";
import { apiFetch, ApiError } from "./api";
import { createDeferredClear, signOut } from "./sign-out";
import { rememberArtwork } from "./taste-signals";

type ActionResult = { success: true; role?: string } | { error: string };

export interface AppContextValue {
  ready: boolean;
  currentUser: AccountProfile | null;
  currentArtist: Artist | null;
  login(email: string, password: string): Promise<ActionResult>;
  logout(): Promise<void>;
  updateProfile(input: { fullName: string; phone?: string; bio?: string; portfolioUrl?: string; imageUrl?: string; originPostalCode?: string; originCountry?: string; originPhone?: string; originEmail?: string; originState?: string }): Promise<ActionResult>;
  refreshUser(): Promise<void>;

  cartItems: Artwork[];
  cartArtworkIds: string[];
  cartTotal: number;
  cartLoading: boolean;
  addToCart(artworkId: string): Promise<ActionResult>;
  removeFromCart(artworkId: string): Promise<void>;
  refreshCart(): Promise<void>;

  savedItems: Artwork[];
  savedArtworkIds: string[];
  savedLoading: boolean;
  isSaved(artworkId: string): boolean;
  toggleSaved(artworkId: string): Promise<void>;

  followedArtistIds: string[];
  followsLoaded: boolean;
  isFollowing(artistId: string): boolean;
  toggleFollow(artistId: string): Promise<void>;
}

const AppContext = React.createContext<AppContextValue | null>(null);

export function useAppState(): AppContextValue {
  const value = React.useContext(AppContext);
  if (!value) throw new Error("useAppState must be used within AppProvider");
  return value;
}

interface MeResponse {
  user: AccountProfile | null;
  artistProfile: Artist | null;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = React.useState(false);
  const [currentUser, setCurrentUser] = React.useState<AccountProfile | null>(null);
  const [currentArtist, setCurrentArtist] = React.useState<Artist | null>(null);

  const [cartItems, setCartItems] = React.useState<Artwork[]>([]);
  // Loading from the start (until the account is known and the lists fetched, or there is no account): an empty list
  // before that is "not here yet", not "empty", and pages must not paint their empty state first.
  const [cartLoading, setCartLoading] = React.useState(true);
  const [savedItems, setSavedItems] = React.useState<Artwork[]>([]);
  const [savedLoading, setSavedLoading] = React.useState(true);
  const [followedArtistIds, setFollowedArtistIds] = React.useState<string[]>([]);
  const [followsLoaded, setFollowsLoaded] = React.useState(false);

  const refreshUser = React.useCallback(async () => {
    try {
      const result = await apiFetch<MeResponse>("/api/account/me");
      setCurrentUser(result.user);
      setCurrentArtist(result.artistProfile);
    } catch {
      setCurrentUser(null);
      setCurrentArtist(null);
    }
  }, []);

  const refreshCart = React.useCallback(async () => {
    if (currentUser?.role !== "buyer") {
      setCartItems([]);
      setCartLoading(false);
      return;
    }
    setCartLoading(true);
    try {
      const result = await apiFetch<{ items: Artwork[]; total: number }>("/api/cart");
      setCartItems(result.items);
    } catch {
      setCartItems([]);
    } finally {
      setCartLoading(false);
    }
  }, [currentUser?.role]);

  const refreshSaved = React.useCallback(async () => {
    setSavedLoading(true);
    try {
      const result = await apiFetch<{ items: Artwork[]; total: number }>("/api/saved");
      setSavedItems(result.items);
    } catch {
      setSavedItems([]);
    } finally {
      setSavedLoading(false);
    }
  }, []);

  const refreshFollows = React.useCallback(async () => {
    try {
      const result = await apiFetch<{ artistIds: string[]; total: number }>("/api/follows");
      setFollowedArtistIds(result.artistIds);
    } catch {
      setFollowedArtistIds([]);
    } finally {
      setFollowsLoaded(true);
    }
  }, []);

  React.useEffect(() => {
    refreshUser().finally(() => setReady(true));
  }, [refreshUser]);

  React.useEffect(() => {
    if (!ready) return;
    if (!currentUser) {
      setCartItems([]);
      setSavedItems([]);
      setCartLoading(false);
      setSavedLoading(false);
      setFollowedArtistIds([]);
      setFollowsLoaded(false);
      return;
    }
    refreshCart();
    refreshSaved();
    refreshFollows();
    // Only re-run when the signed-in user actually changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, currentUser?.id, currentUser?.role]);

  const login = React.useCallback(
    async (email: string, password: string): Promise<ActionResult> => {
      try {
        const { user } = await apiFetch<{ user?: { role?: string } }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
        await refreshUser();
        return { success: true, role: user?.role };
      } catch (error) {
        return { error: error instanceof ApiError ? error.message : "Incorrect email or password." };
      }
    },
    [refreshUser],
  );

  // The signed-in screens stay up until /login has actually arrived (see createDeferredClear), so signing out never
  // flashes the "Sign in required" gate of the page being left.
  const sessionClear = React.useRef<ReturnType<typeof createDeferredClear> | null>(null);
  if (!sessionClear.current) {
    sessionClear.current = createDeferredClear(() => {
      setCurrentUser(null);
      setCurrentArtist(null);
      setCartItems([]);
      setSavedItems([]);
      setFollowedArtistIds([]);
      setFollowsLoaded(false);
    });
  }
  const pathname = usePathname();
  React.useLayoutEffect(() => sessionClear.current?.onPath(pathname), [pathname]);

  const logout = React.useCallback(
    () => signOut(() => apiFetch("/api/auth/logout", { method: "POST" }), (href) => {
      sessionClear.current?.start();
      router.replace(href);
    }),
    [router],
  );

  const updateProfile = React.useCallback(
    async (input: { fullName: string; phone?: string; bio?: string; portfolioUrl?: string; imageUrl?: string; originPostalCode?: string; originCountry?: string; originPhone?: string; originEmail?: string; originState?: string }): Promise<ActionResult> => {
      try {
        const result = await apiFetch<MeResponse>("/api/account/me", { method: "PATCH", body: JSON.stringify(input) });
        setCurrentUser(result.user);
        setCurrentArtist(result.artistProfile);
        return { success: true };
      } catch (error) {
        return { error: error instanceof ApiError ? error.message : "Couldn't save changes." };
      }
    },
    [],
  );

  const addToCart = React.useCallback(
    async (artworkId: string): Promise<ActionResult> => {
      try {
        await apiFetch("/api/cart", { method: "POST", body: JSON.stringify({ artworkId }) });
        rememberArtwork("cart", artworkId);
        await refreshCart();
        return { success: true };
      } catch (error) {
        return { error: error instanceof ApiError ? error.message : "Couldn't add to cart." };
      }
    },
    [refreshCart],
  );

  const removeFromCart = React.useCallback(
    async (artworkId: string) => {
      await apiFetch(`/api/cart/${encodeURIComponent(artworkId)}`, { method: "DELETE" });
      await refreshCart();
    },
    [refreshCart],
  );

  const savedArtworkIds = React.useMemo(() => savedItems.map((item) => item.id), [savedItems]);
  const isSaved = React.useCallback((artworkId: string) => savedArtworkIds.includes(artworkId), [savedArtworkIds]);

  const toggleSaved = React.useCallback(
    async (artworkId: string) => {
      if (!currentUser) return;
      const result = await apiFetch<{ saved?: boolean }>(`/api/saved/${encodeURIComponent(artworkId)}`, { method: "POST" });
      if (result?.saved) rememberArtwork("save", artworkId);
      await refreshSaved();
    },
    [currentUser, refreshSaved],
  );

  const isFollowing = React.useCallback((artistId: string) => followedArtistIds.includes(artistId), [followedArtistIds]);

  const toggleFollow = React.useCallback(
    async (artistId: string) => {
      if (!currentUser) return;
      const result = await apiFetch<{ following: boolean }>(`/api/follows/${encodeURIComponent(artistId)}`, { method: "POST" });
      setFollowedArtistIds((prev) => (result.following ? [...prev, artistId] : prev.filter((id) => id !== artistId)));
    },
    [currentUser],
  );

  const cartTotal = React.useMemo(() => cartItems.reduce((sum, item) => sum + item.price, 0), [cartItems]);
  const cartArtworkIds = React.useMemo(() => cartItems.map((item) => item.id), [cartItems]);

  const value: AppContextValue = {
    ready,
    currentUser,
    currentArtist,
    login,
    logout,
    updateProfile,
    refreshUser,
    cartItems,
    cartArtworkIds,
    cartTotal,
    cartLoading,
    addToCart,
    removeFromCart,
    refreshCart,
    savedItems,
    savedArtworkIds,
    savedLoading,
    isSaved,
    toggleSaved,
    followedArtistIds,
    followsLoaded,
    isFollowing,
    toggleFollow,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
